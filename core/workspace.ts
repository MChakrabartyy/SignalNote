import type { z } from "zod";
import { check, type Checked } from "./brief.ts";
import { DAY, detect, outcome, type Outcome, type Report, type Signal } from "./detect.ts";
import { UserError } from "./errors.ts";
import type { newBrief, newDecision, newMessage, newRelease } from "./schemas.ts";
import { clean, type Message } from "./text.ts";

export const MAX_MESSAGES = 5000;
const MAX_RECORDS = 200;

export interface Release { id: string; name: string; at: number }
export interface Decision { id: string; label: string; terms: string[]; note: string; from: number; fixedAt: number; signalId: string; asOf: string }
export interface Brief extends Checked { id: string; label: string; signalId: string; asOf: string; writtenBy: string; savedAt: number }
export interface Source { id: string; repo: string; checkedAt: number }
interface Kinds { release: Release; decision: Decision; brief: Brief; source: Source }

/** Where a workspace keeps its data: SQLite on the server, plain memory for the example in the browser. */
export interface Store {
  messages(): Message[];
  addMessages(messages: Message[]): void;
  removeMessages(source: string): void;
  list<K extends keyof Kinds>(kind: K): Kinds[K][];
  put<K extends keyof Kinds>(kind: K, record: Kinds[K]): void;
  remove(kind: keyof Kinds, id: string): void;
}

export interface Overview extends Report { today: string; first: string | null; last: string | null; total: number;
  /** Messages on each day, counted in days since 1970. */
  byDay: Record<string, number>;
  releases: Release[]; decisions: (Decision & { outcome: Outcome })[] }
export interface SignalDetail { signal: Signal; asOf: string; messages: Message[]; earlier: Message[]; releases: Release[]; brief: Brief | null; decisions: (Decision & { outcome: Outcome })[]; usualFrom: number; recentFrom: number }

export const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);
const endOf = (day: string) => Date.parse(day) + DAY;

/** A short id that depends only on the content, so sending the same message twice adds it once. */
export function contentId(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, "0");
}

/** The brief with only the quotes whose messages are in `ids`, and only the claims that still have one. */
function supported(brief: Brief | undefined, ids: Set<string>): Brief | null {
  if (!brief || brief.claims.every((c) => c.quotes.every((q) => ids.has(q.message_id)))) return brief ?? null;
  const claims = brief.claims.map((c) => ({ ...c, quotes: c.quotes.filter((q) => ids.has(q.message_id)) })).filter((c) => c.quotes.length);
  return claims.length ? { ...brief, claims } : null;
}

export class Workspace {
  readonly #store: Store;
  readonly #now: () => number;
  constructor(store: Store, now: () => number = Date.now) {
    this.#store = store;
    this.#now = now;
  }

  #all = () => this.#store.messages();

  /** Reports already worked out for this exact set of messages. Adding or removing messages makes a new set. */
  #reports: { of: Message[]; byDay: Map<string, Report> } | undefined;
  #report(all: Message[], day: string): Report {
    if (this.#reports?.of !== all || this.#reports.byDay.size > 60) this.#reports = { of: all, byDay: new Map() };
    let report = this.#reports.byDay.get(day);
    if (!report) this.#reports.byDay.set(day, (report = detect(all, endOf(day))));
    return report;
  }

  /** Today, unless the newest message is over two weeks old. Then the day of that message, or an old file would look empty. */
  #latest(all: Message[]): string {
    const newest = all.reduce((most, m) => Math.max(most, m.at), 0);
    return newest && newest < this.#now() - 14 * DAY ? dayOf(newest) : dayOf(this.#now());
  }

  overview(asOf?: string): Overview {
    const all = this.#all();
    const today = asOf ?? this.#latest(all);
    let first = Infinity;
    let last = -Infinity;
    const byDay: Record<string, number> = {};
    for (const m of all) {
      const key = String(Math.floor(m.at / DAY));
      byDay[key] = (byDay[key] ?? 0) + 1;
      first = Math.min(first, m.at);
      last = Math.max(last, m.at);
    }
    return {
      ...this.#report(all, today),
      today, byDay,
      total: all.length,
      first: all.length ? dayOf(first) : null,
      last: all.length ? dayOf(last) : null,
      releases: this.releases(),
      decisions: this.decisions(today),
    };
  }

  #find(id: string, asOf: string | undefined) {
    const all = this.#all();
    const day = asOf ?? this.#latest(all);
    const report = this.#report(all, day);
    const signal = report.signals.find((s) => s.id === id);
    if (!signal) throw new UserError(404, "no_such_signal", `There is no signal "${id}" for the week ending ${day}.`);
    const byId = new Map(all.map((m) => [m.id, m]));
    const pick = (ids: string[]) => ids.map((key) => byId.get(key)!);
    return { all, day, report, signal, messages: pick(signal.messageIds), earlier: pick(signal.earlierIds) };
  }

  signal(id: string, asOf?: string): SignalDetail {
    const { day, report, signal, messages, earlier } = this.#find(id, asOf);
    return {
      signal, asOf: day, messages, earlier, usualFrom: report.usualFrom, recentFrom: report.recentFrom,
      releases: this.releases().filter((r) => r.at >= report.usualFrom && r.at < report.asOf),
      // Later imports can move a quoted message out of this signal, so look again each time.
      brief: supported(this.#store.list("brief").find((b) => b.id === contentId(`${signal.id} ${day}`)), new Set(signal.messageIds)),
      decisions: this.decisions().filter((d) => d.terms.some((t) => signal.terms.includes(t))),
    };
  }

  /** Every word must appear. Newest first. For the next page, give the last message's ID as `after`. */
  search(query: string, limit = 50, after?: string): { total: number; messages: Message[] } {
    const wanted = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10);
    const found = this.#all()
      .filter((m) => wanted.every((word) => m.text.toLowerCase().includes(word)))
      .sort((x, y) => y.at - x.at || (x.id < y.id ? -1 : 1));
    const from = after === undefined ? 0 : found.findIndex((m) => m.id === after) + 1;
    if (after !== undefined && !from) throw new UserError(404, "no_such_message", "The message in `after` isn't in these results. Start again without it.");
    return { total: found.length, messages: found.slice(from, from + limit) };
  }

  /** The messages in a batch that aren't here yet. Refuses the batch if they don't fit. */
  #fresh(incoming: z.output<typeof newMessage>[]) {
    const known = new Set(this.#all().map((m) => m.id));
    const before = known.size;
    const fresh: Message[] = [];
    let empty = 0;
    for (const item of incoming) {
      const text = clean(item.text);
      if (!text) {
        empty++;
        continue;
      }
      const id = contentId(item.ref ? `${item.source}\n${item.ref}` : `${item.source}\n${item.at}\n${text}`);
      if (known.has(id)) continue;
      known.add(id);
      fresh.push({ id, source: item.source, text, at: item.at, rating: item.rating ?? null, url: item.url ?? null });
    }
    if (before + fresh.length > MAX_MESSAGES) {
      throw new UserError(413, "workspace_full", `A workspace holds ${MAX_MESSAGES.toLocaleString("en")} messages. This one has ${before.toLocaleString("en")}, so these ${fresh.length} don't fit. Import a shorter period, or remove a source in Settings.`);
    }
    return { fresh, empty };
  }
  /** Adds a batch. `allow` is asked first, with the number of messages that are new, and can refuse by throwing. */
  async import(incoming: z.output<typeof newMessage>[], allow: (count: number) => Promise<void>) {
    const { fresh } = this.#fresh(incoming);
    if (fresh.length) await allow(fresh.length);
    return this.add(incoming);
  }
  add(incoming: z.output<typeof newMessage>[]): { added: number; already_here: number; empty: number } {
    // Worked out again, because another request may have added some of them while `import` waited.
    const { fresh, empty } = this.#fresh(incoming);
    this.#store.addMessages(fresh);
    return { added: fresh.length, already_here: incoming.length - fresh.length - empty, empty };
  }

  sources() {
    const counts = new Map<string, { source: string; count: number; last: number }>();
    for (const m of this.#all()) {
      const row = counts.get(m.source) ?? { source: m.source, count: 0, last: 0 };
      row.count++;
      row.last = Math.max(row.last, m.at);
      counts.set(m.source, row);
    }
    return { total: this.#all().length, limit: MAX_MESSAGES, sources: [...counts.values()], repos: this.#store.list("source") };
  }
  removeSource(source: string) {
    this.#store.removeMessages(source);
    for (const repo of this.#store.list("source")) if (`GitHub ${repo.repo}` === source) this.#store.remove("source", repo.id);
    // A brief may only quote messages that are still here.
    const here = new Set(this.#all().map((m) => m.id));
    for (const brief of this.#store.list("brief")) {
      const left = supported(brief, here);
      if (!left) this.#store.remove("brief", brief.id);
      else if (left !== brief) this.#store.put("brief", left);
    }
  }
  followRepo(repo: string) {
    this.#store.put("source", { id: contentId(repo.toLowerCase()), repo, checkedAt: this.#now() });
  }

  #room(kind: keyof Kinds) {
    if (this.#store.list(kind).length >= MAX_RECORDS) throw new UserError(413, "too_many", `A workspace holds ${MAX_RECORDS} of these. Remove some first.`);
  }

  releases = () => this.#store.list("release").sort((x, y) => x.at - y.at);
  addRelease(input: z.output<typeof newRelease>): Release {
    this.#room("release");
    const release = { id: contentId(`${input.name} ${input.at}`), ...input };
    this.#store.put("release", release);
    return release;
  }
  removeRelease = (id: string) => this.#store.remove("release", id);

  /** Each fix with a fresh verdict, measured up to `asOf`. A fix after that day is listed too, as too soon to tell. */
  decisions(asOf?: string) {
    const all = this.#all();
    const end = endOf(asOf ?? this.#latest(all));
    return this.#store.list("decision")
      .sort((x, y) => y.fixedAt - x.fixedAt)
      .map((d) => ({ ...d, outcome: outcome(all, d.terms, d.from, d.fixedAt, Math.min(end, d.fixedAt + 56 * DAY)) }));
  }
  decide(input: z.output<typeof newDecision>): Decision {
    this.#room("decision");
    const { signal } = this.#find(input.signal_id, input.as_of);
    const fixedAt = Date.parse(input.fixed_on);
    const from = Math.floor(signal.firstAt / DAY) * DAY;
    if (fixedAt <= from) throw new UserError(422, "fixed_too_early", `The first message in this signal is from ${dayOf(from)}, so the fix has to be later than that.`);
    if (fixedAt > this.#now()) throw new UserError(422, "not_yet", "That date hasn't come yet. Log the fix once it's out.");
    const decision = { id: contentId(`${signal.id} ${input.fixed_on} ${input.note}`), label: signal.label, terms: signal.terms, note: input.note, from, fixedAt, signalId: signal.id, asOf: input.as_of };
    this.#store.put("decision", decision);
    return decision;
  }
  removeDecision = (id: string) => this.#store.remove("decision", id);

  saveBrief(input: z.output<typeof newBrief>): Brief {
    this.#room("brief");
    const { signal, messages, day } = this.#find(input.signal_id, input.as_of);
    const checked = check(input.draft, messages);
    if (!checked.claims.length) {
      throw new UserError(422, "no_real_quotes", `Not saved. None of the ${checked.dropped.length} claims had a quote that could be found in the messages. ${checked.dropped[0]?.reason ?? ""}`);
    }
    const brief = { ...checked, id: contentId(`${signal.id} ${day}`), label: signal.label, signalId: signal.id, asOf: day, writtenBy: input.written_by, savedAt: this.#now() };
    this.#store.put("brief", brief);
    return brief;
  }
  removeBrief = (id: string) => this.#store.remove("brief", id);

  export() {
    return { exported_at: new Date(this.#now()).toISOString(), messages: this.#all(), releases: this.releases(), decisions: this.#store.list("decision"), briefs: this.#store.list("brief") };
  }
}

export class MemoryStore implements Store {
  #messages: Message[] = [];
  #records = new Map<string, Map<string, unknown>>();
  messages = () => this.#messages;
  addMessages(messages: Message[]) {
    this.#messages = [...this.#messages, ...messages];
  }
  removeMessages(source: string) {
    this.#messages = this.#messages.filter((m) => m.source !== source);
  }
  list<K extends keyof Kinds>(kind: K) {
    return [...(this.#records.get(kind)?.values() ?? [])] as Kinds[K][];
  }
  put<K extends keyof Kinds>(kind: K, record: Kinds[K]) {
    if (!this.#records.has(kind)) this.#records.set(kind, new Map());
    this.#records.get(kind)!.set(record.id, record);
  }
  remove(kind: keyof Kinds, id: string) {
    this.#records.get(kind)?.delete(id);
  }
}
