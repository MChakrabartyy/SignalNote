import { Hono, type Context } from "hono";
import { z } from "zod";
import { UserError } from "../core/errors.ts";
import { day, newBrief, newDecision, newMessages, newRelease, newSource } from "../core/schemas.ts";
import type { Workspace } from "../core/workspace.ts";
import { hash, newId, newKey } from "./keys.ts";
import { serveMcp } from "./mcp.ts";
import type { KeyRow, SqlStore } from "./store.ts";

export const MAX_BODY = 1_500_000;
const MAX_KEYS = 10;

export function failure(error: unknown): Response {
  if (error instanceof UserError) {
    const headers: Record<string, string> = error.retryAfter ? { "retry-after": String(error.retryAfter) } : {};
    return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
  }
  console.error(error);
  return Response.json({ error: { code: "internal", message: "Something went wrong on our side. Nothing was changed." } }, { status: 500 });
}

/** Reads at most `limit` bytes, whatever the length header claims. */
export async function readBody(request: Request, limit = MAX_BODY): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > limit) {
      await reader.cancel();
      throw new UserError(413, "too_large", "That request is too large. Send up to 500 messages at a time.");
    }
    parts.push(value);
  }
  return new Blob(parts as BlobPart[]).text();
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const first = result.error.issues[0]!;
  throw new UserError(400, "invalid", `${first.path.length ? `${first.path.join(".")}: ` : ""}${first.message}`);
}

const body = async <T extends z.ZodType>(c: Context, schema: T) => {
  const text = await readBody(c.req.raw);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new UserError(400, "not_json", "The request body has to be JSON.");
  }
  return parse(schema, value);
};

export interface Room {
  store: SqlStore;
  workspace: Workspace;
  id: string;
  key: KeyRow;
  /** Counts new messages against the day's shared limit. */
  spend: (messages: number) => Promise<void>;
  destroy: () => Promise<void>;
}

type App = { Bindings: { room: Room }; Variables: { room: Room } };

/** The API of one workspace. The caller's key has already been checked. */
export const api = new Hono<App>();
api.use(async (c, next) => {
  c.set("room", c.env.room);
  await next();
});
api.onError((error) => failure(error));
api.notFound(() => failure(new UserError(404, "no_such_route", "There is no such address in the API. See /developers.")));

const ownerOnly = (c: Context<App>) => {
  if (c.var.room.key.kind !== "owner") throw new UserError(403, "owner_only", "Only the workspace's main key can do this.");
};
const asOf = (c: Context) => {
  const value = c.req.query("as_of");
  return value === undefined ? undefined : parse(day, value);
};
const w = (c: Context<App>) => c.var.room.workspace;

api.get("/api/v1/overview", (c) => c.json(w(c).overview(asOf(c))));
api.get("/api/v1/signals/:id", (c) => c.json(w(c).signal(c.req.param("id"), asOf(c))));

const page = z.object({ q: z.string().max(200).default(""), limit: z.coerce.number().int().min(1).max(200).default(50), before: z.coerce.number().optional() });
api.get("/api/v1/messages", (c) => {
  const { q, limit, before } = parse(page, c.req.query());
  return c.json(w(c).search(q, limit, before));
});
api.post("/api/v1/messages", async (c) => {
  const { messages } = await body(c, newMessages);
  await c.var.room.spend(messages.length);
  return c.json(w(c).add(messages), 201);
});

api.get("/api/v1/sources", (c) => c.json(w(c).sources()));
api.delete("/api/v1/sources/:name", (c) => (w(c).removeSource(c.req.param("name")), c.body(null, 204)));
api.post("/api/v1/repos", async (c) => (w(c).followRepo((await body(c, newSource)).repo), c.body(null, 204)));

api.post("/api/v1/releases", async (c) => c.json(w(c).addRelease(await body(c, newRelease)), 201));
api.delete("/api/v1/releases/:id", (c) => (w(c).removeRelease(c.req.param("id")), c.body(null, 204)));
api.post("/api/v1/decisions", async (c) => c.json(w(c).decide(await body(c, newDecision)), 201));
api.delete("/api/v1/decisions/:id", (c) => (w(c).removeDecision(c.req.param("id")), c.body(null, 204)));
api.post("/api/v1/briefs", async (c) => c.json(w(c).saveBrief(await body(c, newBrief)), 201));
api.delete("/api/v1/briefs/:id", (c) => (w(c).removeBrief(c.req.param("id")), c.body(null, 204)));

api.get("/api/v1/export", (c) => c.json(w(c).export(), 200, { "content-disposition": 'attachment; filename="signalnote.json"' }));

api.get("/api/v1/keys", (c) => {
  ownerOnly(c);
  return c.json({ keys: c.var.room.store.keys().filter((k) => k.kind === "api").map(({ id, name, created }) => ({ id, name, created })) });
});
api.post("/api/v1/keys", async (c) => {
  ownerOnly(c);
  const { name } = await body(c, z.object({ name: z.string().trim().min(1).max(60) }));
  const { store, id } = c.var.room;
  if (store.keys().length > MAX_KEYS) throw new UserError(413, "too_many", `A workspace can have ${MAX_KEYS} keys. Remove one first.`);
  const { key } = newKey(id);
  const row = { id: newId(), name, hash: await hash(key), kind: "api" as const, created: Date.now() };
  store.addKey(row);
  return c.json({ id: row.id, name, key }, 201);
});
api.delete("/api/v1/keys/:id", (c) => {
  ownerOnly(c);
  if (!c.var.room.store.removeKey(c.req.param("id"))) throw new UserError(404, "no_such_key", "There is no such key.");
  return c.body(null, 204);
});
api.delete("/api/v1/workspace", async (c) => {
  ownerOnly(c);
  await c.var.room.destroy();
  return c.body(null, 204);
});

api.all("/mcp", (c) => serveMcp(c.req.raw, c.var.room));
