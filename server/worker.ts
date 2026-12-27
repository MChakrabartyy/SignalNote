import { DurableObject } from "cloudflare:workers";
import { UserError } from "../core/errors.ts";
import { DAY } from "../core/detect.ts";
import { Workspace } from "../core/workspace.ts";
import { api, failure, readBody, type Room as Access } from "./api.ts";
import { hash, network, newId, newKey, workspaceOf } from "./keys.ts";
import { SqlStore } from "./store.ts";

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  LEDGER: DurableObjectNamespace<Ledger>;
  GATES: DurableObjectNamespace<Gate>;
  REQUESTS: RateLimit;
  WRITES: RateLimit;
}

/**
 * Limits for everyone together, each day. They keep the whole site inside Cloudflare's free allowance
 * of 100,000 rows written a day, which other projects on the account share.
 */
export const DAILY = { workspaces: 100, messages: 20_000 } as const;
const PER_NETWORK = { workspaces: 5, messages: 6_000 } as const;
const IDLE_DAYS = 90;

/** Counts the day's use. There is one for the whole site. */
export class Ledger extends DurableObject<Env> {
  async spend(what: keyof typeof DAILY, amount: number, who: string): Promise<"ok" | "yours" | "all"> {
    const today = Math.floor(Date.now() / DAY);
    // Hash first. Waiting on it between the read and the write would let another request read the same counts.
    const mine = `${what} ${(await hash(`${today} ${who}`)).slice(0, 16)}`;
    const counts = (await this.ctx.storage.get<{ day: number; all: Record<string, number>; each: Record<string, number> }>("counts")) ?? { day: 0, all: {}, each: {} };
    if (counts.day !== today) Object.assign(counts, { day: today, all: {}, each: {} });
    if ((counts.each[mine] ?? 0) + amount > PER_NETWORK[what]) return "yours";
    if ((counts.all[what] ?? 0) + amount > DAILY[what]) return "all";
    counts.each[mine] = (counts.each[mine] ?? 0) + amount;
    counts.all[what] = (counts.all[what] ?? 0) + amount;
    await this.ctx.storage.put("counts", counts);
    return "ok";
  }
}

async function spend(env: Env, what: keyof typeof DAILY, amount: number, who: string) {
  const result = await env.LEDGER.get(env.LEDGER.idFromName("site")).spend(what, amount, who);
  if (result === "ok") return;
  const wait = Math.ceil((DAY - (Date.now() % DAY)) / 1000);
  const name = what === "workspaces" ? "new workspaces" : "new messages";
  throw new UserError(429, "daily_limit", result === "yours" ? `You've reached today's limit for ${name}. It resets at midnight UTC.` : `SignalNote has reached its free limit for ${name} today. It resets at midnight UTC.`, wait);
}

/** How many requests that reach storage one network can make in a minute. */
export const PER_MINUTE = { reads: 180, writes: 60 } as const;
const MINUTE = 60_000;
/** Counts are saved every this many requests, so a restart forgets fewer than this without a row written each time. */
const SAVE_EVERY = 20;
type Minute = { minute: number; reads: number; writes: number };

/** Counts one network's requests exactly. Cloudflare's own limiter is approximate and lets bursts through. */
export class Gate extends DurableObject<Env> {
  #count: Minute = this.ctx.storage.kv.get<Minute>("count") ?? { minute: 0, reads: 0, writes: 0 };

  enter(kind: keyof typeof PER_MINUTE): boolean {
    const minute = Math.floor(Date.now() / MINUTE);
    if (this.#count.minute !== minute) this.#count = { minute, reads: 0, writes: 0 };
    if (this.#count[kind] >= PER_MINUTE[kind]) return false;
    this.#count[kind]++;
    if ((this.#count.reads + this.#count.writes) % SAVE_EVERY === 0) {
      this.ctx.storage.kv.put("count", this.#count);
      if (this.#count.reads + this.#count.writes === SAVE_EVERY) void this.ctx.storage.setAlarm((minute + 2) * MINUTE);
    }
    return true;
  }
  /** Nothing about a network is kept once its minute has passed. */
  override async alarm() {
    const minute = Math.floor(Date.now() / MINUTE);
    if (this.#count.minute < minute) await this.ctx.storage.deleteAll();
    else await this.ctx.storage.setAlarm((minute + 2) * MINUTE);
  }
}

const tooFast = () => new UserError(429, "too_fast", "That's too many requests at once. Wait a minute and try again.", 60);
/** Networks already refused this minute, so that a flood stops here and doesn't use up the Durable Object allowance. */
const refused = new Set<string>();
let refusedIn = 0;

async function pass(env: Env, kind: keyof typeof PER_MINUTE, who: string) {
  const minute = Math.floor(Date.now() / MINUTE);
  if (refusedIn !== minute) refused.clear(), (refusedIn = minute);
  const entry = `${kind} ${who}`;
  if (refused.has(entry)) throw tooFast();
  if (await env.GATES.get(env.GATES.idFromName(who)).enter(kind)) return;
  if (refusedIn === minute) refused.add(entry);
  throw tooFast();
}

const KEY_HEADER = "x-signalnote-key";
const WHO_HEADER = "x-signalnote-network";

/** One workspace. All its work runs here, because an ordinary free Worker only gets 10 ms of processor time. */
export class Room extends DurableObject<Env> {
  #workspace: { store: SqlStore; workspace: Workspace } | undefined;

  async create(id: string, keyHash: string) {
    if (await this.ctx.storage.get("id")) throw new Error("This workspace already exists");
    SqlStore.create(this.ctx.storage.sql);
    new SqlStore(this.ctx.storage.sql).addKey({ id: newId(), name: "Main key", hash: keyHash, kind: "owner", created: Date.now() });
    await this.ctx.storage.put({ id, seen: Date.now() });
    await this.ctx.storage.setAlarm(Date.now() + IDLE_DAYS * DAY);
  }

  override async fetch(request: Request): Promise<Response> {
    try {
      const id = await this.ctx.storage.get<string>("id");
      const wrong = new UserError(401, "wrong_key", "That key doesn't open a workspace. It may have been removed, or the workspace deleted.");
      if (!id) throw wrong;
      this.#workspace ??= (() => {
        const store = new SqlStore(this.ctx.storage.sql);
        return { store, workspace: new Workspace(store) };
      })();
      const given = await hash(request.headers.get(KEY_HEADER) ?? "");
      const key = this.#workspace.store.keys().find((k) => k.hash === given);
      if (!key) throw wrong;
      if (((await this.ctx.storage.get<number>("seen")) ?? 0) < Date.now() - DAY) {
        await this.ctx.storage.put("seen", Date.now());
        await this.ctx.storage.setAlarm(Date.now() + IDLE_DAYS * DAY);
      }
      const access: Access = {
        ...this.#workspace, id, key,
        spend: (messages) => spend(this.env, "messages", messages, request.headers.get(WHO_HEADER) ?? "unknown"),
        destroy: () => this.#destroy(),
      };
      return await api.fetch(request, { room: access });
    } catch (error) {
      return failure(error);
    }
  }

  async #destroy() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.#workspace = undefined;
  }
  /** Nobody has opened this workspace for 90 days. */
  override alarm = () => this.#destroy();
}

const COOKIE = "__Host-signalnote";
const cookie = (value: string, seconds: number) => `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`;
const fromCookie = (request: Request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(request.headers.get("cookie") ?? "")?.[1];
const room = (env: Env, id: string) => env.ROOMS.get(env.ROOMS.idFromName(id));

async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  // Cloudflare writes this header itself and discards one sent by the visitor.
  const who = network(request.headers.get("cf-connecting-ip") ?? "unknown");
  const reading = request.method === "GET" || request.method === "HEAD";
  const kind = reading ? "reads" : "writes";
  const limit = reading ? env.REQUESTS : env.WRITES;
  if (!(await limit.limit({ key: who })).success) throw tooFast();

  if (url.pathname === "/api/v1/health") return Response.json({ ok: true });
  if (request.headers.has("upgrade")) throw new UserError(400, "no_sockets", "This API doesn't use web sockets.");

  const bearer = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  // A browser sends the cookie by itself, so a change made with it has to come from our own pages.
  if (!bearer && !reading && request.headers.get("origin") !== url.origin) throw new UserError(403, "other_site", "Send a key in the Authorization header.");

  if (url.pathname === "/api/v1/workspaces" && request.method === "POST") {
    await pass(env, kind, who);
    await spend(env, "workspaces", 1, who);
    const { id, key } = newKey();
    await room(env, id).create(id, await hash(key));
    return Response.json({ key }, { status: 201, headers: { "set-cookie": cookie(key, 34_560_000) } });
  }

  const entering = url.pathname === "/api/v1/session" && request.method === "POST";
  if (url.pathname === "/api/v1/session" && request.method === "DELETE") return new Response(null, { status: 204, headers: { "set-cookie": cookie("", 0) } });

  const key = entering ? (await readBody(request, 200)).trim() : (bearer ?? fromCookie(request));
  if (!key) throw new UserError(401, "no_key", "This needs a workspace key.");
  const id = workspaceOf(key);
  if (!id) throw new UserError(401, "wrong_key", "That isn't a SignalNote key. Keys start with sn_ and have two parts after it.");
  await pass(env, kind, who);

  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  headers.set(KEY_HEADER, key);
  headers.set(WHO_HEADER, who);
  if (entering) {
    const response = await room(env, id).fetch(new Request(`${url.origin}/api/v1/sources`, { headers }));
    if (!response.ok) return response;
    await response.body?.cancel();
    return new Response(null, { status: 204, headers: { "set-cookie": cookie(key, 34_560_000) } });
  }
  return room(env, id).fetch(new Request(request.url, { method: request.method, headers, body: reading ? null : request.body }));
}

export default {
  async fetch(request, env) {
    const response = await handle(request, env).catch(failure);
    const safe = new Response(response.body, response);
    safe.headers.set("cache-control", "no-store");
    safe.headers.set("x-content-type-options", "nosniff");
    return safe;
  },
} satisfies ExportedHandler<Env>;
