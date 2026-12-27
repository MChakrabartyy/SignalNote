import type { z } from "zod";
import type { newRelease, NewBrief, NewDecision, NewMessage } from "../../core/schemas.ts";
import { MemoryStore, Workspace, type Brief, type Decision, type Overview, type Release, type SignalDetail } from "../../core/workspace.ts";
import type { Message } from "../../core/text.ts";
import { asMessages, BRIEF, FIXES, RELEASES, type Row } from "./example.ts";

export type Sources = ReturnType<Workspace["sources"]>;
export interface Added { added: number; already_here: number; empty: number }
type ReleaseInput = z.infer<typeof newRelease>;

/** What every page needs. The example answers from memory in this browser, a workspace answers from the server. */
export interface Client {
  /** Where this workspace's pages live. */
  base: "/example" | "/app";
  overview(asOf?: string): Promise<Overview>;
  signal(id: string, asOf?: string): Promise<SignalDetail>;
  search(q: string, limit: number): Promise<{ total: number; messages: Message[] }>;
  decide(input: NewDecision): Promise<Decision>;
  removeDecision(id: string): Promise<void>;
  saveBrief(input: NewBrief): Promise<Brief>;
  removeBrief(id: string): Promise<void>;
  addRelease(input: ReleaseInput): Promise<Release>;
  removeRelease(id: string): Promise<void>;
}

export class ApiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, { method, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
  } catch {
    throw new ApiError("offline", "Couldn't reach SignalNote. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;
  const value = (await response.json().catch(() => undefined)) as { error?: { code: string; message: string } } | undefined;
  if (!response.ok) throw new ApiError(value?.error?.code ?? "failed", value?.error?.message ?? `The server answered with an error (${response.status}). Try again in a minute.`);
  return value as T;
}

const at = (asOf?: string) => (asOf ? `?as_of=${asOf}` : "");
const e = encodeURIComponent;

export const remote = {
  base: "/app" as const,
  overview: (asOf?: string) => call<Overview>("GET", `/overview${at(asOf)}`),
  signal: (id: string, asOf?: string) => call<SignalDetail>("GET", `/signals/${e(id)}${at(asOf)}`),
  search: (q: string, limit: number) => call<{ total: number; messages: Message[] }>("GET", `/messages?limit=${limit}&q=${e(q)}`),
  decide: (input: NewDecision) => call<Decision>("POST", "/decisions", input),
  removeDecision: (id: string) => call<void>("DELETE", `/decisions/${e(id)}`),
  saveBrief: (input: NewBrief) => call<Brief>("POST", "/briefs", input),
  removeBrief: (id: string) => call<void>("DELETE", `/briefs/${e(id)}`),
  addRelease: ({ name, at: time }: ReleaseInput) => call<Release>("POST", "/releases", { name, at: new Date(time).toISOString() }),
  removeRelease: (id: string) => call<void>("DELETE", `/releases/${e(id)}`),

  add: (messages: NewMessage[]) => call<Added>("POST", "/messages", { messages }),
  sources: () => call<Sources>("GET", "/sources"),
  removeSource: (name: string) => call<void>("DELETE", `/sources/${e(name)}`),
  followRepo: (repo: string) => call<void>("POST", "/repos", { repo }),
  create: () => call<{ key: string }>("POST", "/workspaces"),
  enter: (key: string) => call<void>("POST", "/session", key),
  leave: () => call<void>("DELETE", "/session"),
  destroy: () => call<void>("DELETE", "/workspace"),
  keys: () => call<{ keys: { id: string; name: string; created: number }[] }>("GET", "/keys"),
  newKey: (name: string) => call<{ key: string }>("POST", "/keys", { name }),
  removeKey: (id: string) => call<void>("DELETE", `/keys/${e(id)}`),
} satisfies Client & Record<string, unknown>;

let loading: Promise<Workspace> | undefined;
function exampleWorkspace(): Promise<Workspace> {
  return (loading ??= (async () => {
    const response = await fetch("/example/k9.json");
    if (!response.ok) throw new Error("The example didn't load. Refresh the page to try again.");
    const store = new MemoryStore();
    store.addMessages(asMessages((await response.json()) as Row[]));
    const workspace = new Workspace(store);
    RELEASES.forEach((r) => workspace.addRelease(r));
    FIXES.forEach((f) => workspace.decide(f));
    workspace.saveBrief(BRIEF(store.messages()));
    return workspace;
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  }));
}
const inExample = async <T,>(work: (workspace: Workspace) => T) => work(await exampleWorkspace());

export const EXAMPLE_DAY = "2017-01-07";
export const example: Client = {
  base: "/example",
  overview: (asOf = EXAMPLE_DAY) => inExample((w) => w.overview(asOf)),
  signal: (id, asOf = EXAMPLE_DAY) => inExample((w) => w.signal(id, asOf)),
  search: (q, limit) => inExample((w) => w.search(q, limit)),
  decide: (input) => inExample((w) => w.decide(input)),
  removeDecision: (id) => inExample((w) => w.removeDecision(id)),
  saveBrief: (input) => inExample((w) => w.saveBrief(input)),
  removeBrief: (id) => inExample((w) => w.removeBrief(id)),
  addRelease: (input) => inExample((w) => w.addRelease(input)),
  removeRelease: (id) => inExample((w) => w.removeRelease(id)),
};
