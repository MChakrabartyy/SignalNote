import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { mkdirSync } from "node:fs";
import { unstable_startWorker } from "wrangler";
import { afterAll, beforeAll, expect, it } from "vitest";
import { DAY } from "../core/detect.ts";
import { dayOf } from "../core/workspace.ts";

// The real Worker, Durable Objects and SQLite, running locally.
let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
let base: string;
let owner: string;
let apiKey: string;

const now = Date.now();
const history = Array.from({ length: 100 }, (_, i) => ({ text: ["Lovely colours", "Search is slow", "Please add tablets", "Nice sound"][i % 4]!, at: new Date(now - (100 - i) * DAY).toISOString(), ref: `old-${i}` }));
const news = Array.from({ length: 9 }, (_, i) => ({ text: `Login code never arrives on my phone, attempt ${i}`, at: new Date(now - (i % 4) * DAY - 60_000).toISOString(), ref: `new-${i}`, source: "Help desk", rating: 1 }));

const ask = (method: string, path: string, key?: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers }, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
const code = async (response: Response) => [response.status, ((await response.json()) as { error: { code: string } }).error.code];
const newWorkspace = () => ask("POST", "/api/v1/workspaces", undefined, undefined, { origin: base });

beforeAll(async () => {
  mkdirSync("dist", { recursive: true });
  worker = await unstable_startWorker({ config: "wrangler.jsonc", dev: { server: { port: 0 }, inspector: false, persist: false, logLevel: "error" } });
  base = (await worker.url).origin;
  const made = await newWorkspace();
  expect(made.status).toBe(201);
  expect(made.headers.get("set-cookie")).toMatch(/^__Host-signalnote=sn_.*HttpOnly; Secure; SameSite=Strict$/);
  owner = ((await made.json()) as { key: string }).key;
}, 60_000);
afterAll(() => worker?.dispose());

it("refuses strangers", async () => {
  expect(await code(await ask("GET", "/api/v1/overview"))).toEqual([401, "no_key"]);
  expect(await code(await ask("GET", "/api/v1/overview", "guess"))).toEqual([401, "wrong_key"]);
  expect(await code(await ask("GET", "/api/v1/overview", `sn_${"0".repeat(16)}_${"0".repeat(32)}`))).toEqual([401, "wrong_key"]);
  expect(await code(await ask("GET", "/api/v1/overview", owner.slice(0, -4) + "0000"))).toEqual([401, "wrong_key"]);
  expect(await code(await ask("POST", "/mcp", undefined, {}))).toEqual([403, "other_site"]);
});

it("refuses a change another site makes with the visitor's cookie", async () => {
  const cookie = `__Host-signalnote=${owner}`;
  expect((await ask("GET", "/api/v1/sources", undefined, undefined, { cookie })).status).toBe(200);
  expect(await code(await ask("DELETE", "/api/v1/workspace", undefined, undefined, { cookie, origin: "https://evil.test" }))).toEqual([403, "other_site"]);
  expect(await code(await ask("DELETE", "/api/v1/workspace", undefined, undefined, { cookie }))).toEqual([403, "other_site"]);
});

it("ignores internal headers sent from outside", async () => {
  expect((await ask("GET", "/api/v1/overview", undefined, undefined, { "x-signalnote-key": owner })).status).toBe(401);
});

it("takes messages, finds the signal and keeps each message once", async () => {
  expect(await (await ask("POST", "/api/v1/messages", owner, { messages: history })).json()).toEqual({ added: 100, already_here: 0, empty: 0 });
  expect((await ask("POST", "/api/v1/messages", owner, { messages: news })).status).toBe(201);
  expect(await (await ask("POST", "/api/v1/messages", owner, { messages: news })).json()).toMatchObject({ added: 0, already_here: 9 });
  const overview = (await (await ask("GET", "/api/v1/overview", owner)).json()) as { signals: { id: string; recent: number }[]; total: number };
  expect(overview.total).toBe(109);
  expect(overview.signals).toHaveLength(1);
  expect(overview.signals[0]!.recent).toBe(9);
});

it("explains bad requests", async () => {
  const send = (body: unknown) => ask("POST", "/api/v1/messages", owner, body).then(code);
  expect(await send("nope")).toEqual([400, "not_json"]);
  expect(await send({ messages: [{ text: "x", at: "2026-02-31" }] })).toEqual([400, "invalid"]);
  expect(await send({ messages: [{ text: "x", at: "2026-02-01", url: "javascript:alert(1)" }] })).toEqual([400, "invalid"]);
  expect(await send(`{"messages":"${"x".repeat(1_600_000)}"}`)).toEqual([413, "too_large"]);
  expect(await code(await ask("GET", "/api/v1/overview?as_of=soon", owner))).toEqual([400, "invalid"]);
  expect(await code(await ask("GET", "/api/v1/nothing", owner))).toEqual([404, "no_such_route"]);
});

it("keeps workspaces apart", async () => {
  const other = ((await (await newWorkspace()).json()) as { key: string }).key;
  expect(await (await ask("GET", "/api/v1/sources", other)).json()).toMatchObject({ total: 0 });
  const mixed = `${other.slice(0, 20)}${owner.slice(20)}`;
  expect((await ask("GET", "/api/v1/sources", mixed)).status).toBe(401);
});

it("limits what an API key can do, and lets it be removed", async () => {
  const made = (await (await ask("POST", "/api/v1/keys", owner, { name: "Claude" })).json()) as { id: string; key: string };
  apiKey = made.key;
  expect((await ask("GET", "/api/v1/overview", apiKey)).status).toBe(200);
  expect(await code(await ask("DELETE", "/api/v1/workspace", apiKey))).toEqual([403, "owner_only"]);
  expect(await code(await ask("POST", "/api/v1/keys", apiKey, { name: "More" }))).toEqual([403, "owner_only"]);
  expect(await (await ask("GET", "/api/v1/keys", owner)).text()).not.toContain(apiKey);
  const spare = (await (await ask("POST", "/api/v1/keys", owner, { name: "Spare" })).json()) as { id: string; key: string };
  expect((await ask("DELETE", `/api/v1/keys/${spare.id}`, owner)).status).toBe(204);
  expect((await ask("GET", "/api/v1/overview", spare.key)).status).toBe(401);
});

it("works for an assistant over MCP, and refuses its invented quotes", async () => {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${apiKey}` } } }));
  const use = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as { text: string }[])[0]!.text;
    return { error: result.isError ?? false, text, value: result.isError ? undefined : JSON.parse(text) };
  };
  expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(["add_messages", "check_fixes", "get_signal", "list_signals", "save_brief", "search_messages"]);
  const list = (await use("list_signals")).value;
  const signal = (await use("get_signal", { signal_id: list.signals[0].id })).value;
  expect(signal.messages).toHaveLength(9);
  const real = { text: "Codes don't arrive", quotes: [{ message_id: signal.messages[0].id, quote: "Login code never arrives" }] };
  const fake = { text: "SMS provider is down", quotes: [{ message_id: signal.messages[0].id, quote: "the SMS provider told me it is down" }] };
  const save = (claims: unknown[]) => use("save_brief", { signal_id: signal.id, as_of: signal.week_ending, written_by: "test", draft: { claims, cannot_tell: "x", next_step: "y" } });
  expect((await save([fake])).text).toMatch(/Not saved/);
  const saved = await save([real, fake]);
  expect(saved.value.claims).toEqual([real]);
  expect(saved.value.dropped).toHaveLength(1);
  expect((await use("get_signal", { signal_id: "nothing" })).error).toBe(true);
  await client.close();
});

it("logs a fix and follows it", async () => {
  const { signals, today } = (await (await ask("GET", "/api/v1/overview", owner)).json()) as { signals: { id: string }[]; today: string };
  const input = { signal_id: signals[0]!.id, as_of: today, note: "Changed SMS provider" };
  expect(await code(await ask("POST", "/api/v1/decisions", owner, { ...input, fixed_on: dayOf(now - 30 * DAY) }))).toEqual([422, "fixed_too_early"]);
  expect((await ask("POST", "/api/v1/decisions", owner, { ...input, fixed_on: today })).status).toBe(201);
  const after = (await (await ask("GET", "/api/v1/overview", owner)).json()) as { decisions: { outcome: { verdict: string } }[] };
  expect(after.decisions[0]!.outcome.verdict).toBe("too_soon");
});

it("deletes everything", async () => {
  expect((await ask("DELETE", "/api/v1/workspace", owner)).status).toBe(204);
  expect((await ask("GET", "/api/v1/export", owner)).status).toBe(401);
  expect((await ask("GET", "/api/v1/overview", apiKey)).status).toBe(401);
});

it("stops one network from making workspaces all day", async () => {
  // All at once, which is how a script would try to get past the limit.
  const statuses = await Promise.all(Array.from({ length: 5 }, async () => (await newWorkspace()).status));
  expect(statuses.toSorted()).toEqual([201, 201, 201, 429, 429]);
});

it("holds one network to its requests a minute, even all at once", async () => {
  // Start early in a minute, so that the count doesn't begin again halfway.
  if (Date.now() % 60_000 > 45_000) await new Promise((done) => setTimeout(done, 60_500 - (Date.now() % 60_000)));
  const key = `sn_${"0".repeat(16)}_${"0".repeat(32)}`;
  const statuses = await Promise.all(Array.from({ length: 260 }, async () => (await ask("GET", "/api/v1/sources", key)).status));
  const answered = statuses.filter((s) => s === 401).length;
  expect(answered).toBeGreaterThan(100); // The tests above used some of the 180.
  expect(answered).toBeLessThanOrEqual(180);
  expect(statuses.filter((s) => s === 429)).toHaveLength(260 - answered);
}, 30_000);
