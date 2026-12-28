import { binomialAtLeast, falseDiscoveryCutoff, hypergeometricAtLeast, rateRatio } from "./stats.ts";
import { isTopic, isVersion, read, type Message, type Reading } from "./text.ts";

export const DAY = 86_400_000;

export interface Options {
  /** Days that count as "now". */
  recentDays: number;
  /** Days before that, which show what is normal. */
  usualDays: number;
  /** Fewest messages that can make a signal. */
  minMessages: number;
  /** Share of signals allowed to be flukes. */
  flukeRate: number;
}
export const DEFAULTS: Options = { recentDays: 7, usualDays: 84, minMessages: 5, flukeRate: 0.05 };

export interface Signal {
  /** Stays the same while the leading phrase does, so links and decisions keep working. */
  id: string;
  label: string;
  terms: string[];
  /** Messages in the recent window. Those that use more of the theme's phrases come first, then the newest. */
  messageIds: string[];
  /** Matching messages before the recent window. */
  earlierIds: string[];
  /** When each of them all came, for drawing. */
  times: number[];
  recent: number;
  earlier: number;
  /** How many the usual pace would have brought in the recent window. */
  expected: number;
  ratio: { ratio: number | null; low: number; high: number | null };
  /** Chance of a rise this large if nothing had changed. */
  pValue: number;
  /** The first message of this run, which can be a few days before the recent window. */
  firstAt: number;
  /** Version numbers and other words these messages share. */
  mentions: { text: string; count: number }[];
  averageRating: number | null;
}

export interface Report {
  asOf: number;
  status: "ok" | "empty" | "short_history";
  recentFrom: number;
  usualFrom: number;
  recentTotal: number;
  usualTotal: number;
  /** All messages, whatever they are about. */
  volume: { expected: number; pValue: number };
  signals: Signal[];
  tested: number;
}

const cache = new WeakMap<Message, Reading>();
export function reading(message: Message): Reading {
  let found = cache.get(message);
  if (!found) cache.set(message, (found = read(message.text)));
  return found;
}

export const matches = (message: Message, terms: string[]) => {
  const own = reading(message).terms;
  return terms.some((term) => own.has(term));
};

/** Messages further apart than this don't belong to the same run. */
const RUN_GAP = 4 * DAY;

const slug = (term: string) => term.replace(/[^\p{L}\p{N}.]+/gu, "-");

/** A phrase that was a signal in the last few days stays one down to this chance, so signals don't blink on and off. */
const STAY = 0.03;

/** Finds what people mention more now than they usually do. `asOf` is the end of the recent window. */
export function detect(all: Message[], asOf: number, options: Options = DEFAULTS): Report {
  const held = new Set<string>();
  for (let back = options.recentDays - 1; back > 0; back--) for (const term of measure(all, asOf - back * DAY, options).passed) held.add(term);
  return measure(all, asOf, options, held).report;
}

function measure(all: Message[], asOf: number, options: Options, held?: Set<string>): { report: Report; passed: string[] } {
  const recentFrom = asOf - options.recentDays * DAY;
  const oldest = all.reduce((least, m) => Math.min(least, m.at), Infinity);
  // With less history than asked for, count only the days that exist, or the usual pace would look too low.
  const usualFrom = Math.max(recentFrom - options.usualDays * DAY, Math.floor(oldest / DAY) * DAY);
  const recent = all.filter((m) => m.at >= recentFrom && m.at < asOf);
  const usual = all.filter((m) => m.at >= usualFrom && m.at < recentFrom);
  const usualDays = Math.max(0, (recentFrom - usualFrom) / DAY);
  const recentShare = options.recentDays / (options.recentDays + usualDays);
  const report: Report = {
    asOf, recentFrom, usualFrom, recentTotal: recent.length, usualTotal: usual.length, tested: 0, signals: [], status: "ok",
    volume: {
      expected: usualDays ? (usual.length / usualDays) * options.recentDays : 0,
      pValue: binomialAtLeast(recent.length, recent.length + usual.length, recentShare),
    },
  };
  if (!all.length) return { report: { ...report, status: "empty" }, passed: [] };
  if (usualDays < 14 || usual.length < 20) return { report: { ...report, status: "short_history" }, passed: [] };

  const count = (messages: Message[]) => {
    const found = new Map<string, Set<Message>>();
    for (const message of messages) {
      for (const term of reading(message).terms.keys()) {
        const set = found.get(term);
        if (set) set.add(message);
        else found.set(term, new Set([message]));
      }
    }
    return found;
  };
  const now = count(recent);
  const then = count(usual);

  /** Both must be unlikely: more messages a day, and a larger share of all messages. Otherwise any busy week looks like news. */
  const surprise = (a: number, b: number, drawn: number) =>
    Math.max(binomialAtLeast(a, a + b, recentShare), hypergeometricAtLeast(a, drawn, a + b, drawn + usual.length));

  const candidates = [...now]
    .filter(([term, set]) => set.size >= options.minMessages && isTopic(term))
    .map(([term, set]) => ({ term, set, earlier: then.get(term)?.size ?? 0, p: surprise(set.size, then.get(term)?.size ?? 0, recent.length) }));
  report.tested = candidates.length;
  const cutoff = falseDiscoveryCutoff(candidates.map((c) => c.p), options.flukeRate);
  const passes = (term: string, p: number) => p <= cutoff || (held !== undefined && held.has(term) && p <= STAY);
  let open = candidates.filter((c) => passes(c.term, c.p));
  // Earlier days only need to say which phrases passed.
  if (!held) return { report, passed: open.map((c) => c.term) };
  const taken = new Set<Message>();

  // Take the most surprising phrase, gather the phrases that mostly occur in the same messages, then set those messages aside.
  while (open.length) {
    const left = open
      .map((c) => {
        const set = new Set([...c.set].filter((m) => !taken.has(m)));
        return { ...c, set, p: surprise(set.size, c.earlier, recent.length - taken.size) };
      })
      .filter((c) => c.set.size >= options.minMessages && passes(c.term, c.p))
      .sort((x, y) => x.p - y.p || y.set.size - x.set.size || (x.term < y.term ? -1 : 1));
    const lead = left[0];
    if (!lead) break;
    let messages = lead.set;
    let earlier = then.get(lead.term) ?? new Set<Message>();
    let p = lead.p;
    const group = [lead];
    for (const other of left.slice(1)) {
      const shared = [...other.set].filter((m) => messages.has(m)).length;
      if (shared / other.set.size < 0.6) continue;
      // Phrases that come together now may have come apart before, so the whole theme has to be a rise too.
      const joined = new Set([...messages, ...other.set]);
      const joinedEarlier = new Set([...earlier, ...(then.get(other.term) ?? [])]);
      const joinedP = surprise(joined.size, joinedEarlier.size, recent.length - taken.size);
      if (!passes(lead.term, joinedP)) continue;
      group.push(other);
      [messages, earlier, p] = [joined, joinedEarlier, joinedP];
    }
    messages.forEach((m) => taken.add(m));
    report.signals.push(describe(group.map((g) => g.term), lead.term, [...messages], usual, options, usualDays, p));
    open = left.filter((c) => !group.includes(c));
  }
  report.signals.sort((x, y) => y.recent - x.recent || x.pValue - y.pValue);
  return { report, passed: [] };
}

function describe(terms: string[], lead: string, messages: Message[], usual: Message[], options: Options, usualDays: number, pValue: number): Signal {
  const strength = new Map(messages.map((m) => [m, Math.min(3, terms.filter((t) => reading(m).terms.has(t)).length)]));
  messages.sort((x, y) => strength.get(y)! - strength.get(x)! || y.at - x.at || (x.id < y.id ? -1 : 1));
  const earlier = usual.filter((m) => matches(m, terms)).sort((x, y) => y.at - x.at);
  let firstAt = Math.min(...messages.map((m) => m.at));
  for (const m of earlier) if (firstAt - m.at <= RUN_GAP) firstAt = m.at;
  const rated = messages.filter((m) => m.rating !== null);
  // A pair of words reads better than a single one, if enough of the messages use it.
  const grouped = new Set(terms.flatMap((term) => term.split(" ")));
  const pairs = new Map<string, number>();
  for (const message of messages) {
    for (const term of reading(message).terms.keys()) {
      const parts = term.split(" ");
      if (parts.length === 2 && isTopic(term) && !parts.some(isVersion)) pairs.set(term, (pairs.get(term) ?? 0) + 1);
    }
  }
  const [pair] = [...pairs]
    .filter(([term, uses]) => uses >= Math.max(3, messages.length * (term.split(" ").some((part) => grouped.has(part)) ? 0.3 : 0.5)))
    .sort((x, y) => y[1] - x[1])[0] ?? [lead];
  const title = lead.includes(" ") ? lead : pair;

  const mentions = new Map<string, number>();
  for (const message of messages) for (const term of reading(message).terms.keys()) if (isVersion(term)) mentions.set(term, (mentions.get(term) ?? 0) + 1);

  return {
    id: slug(lead),
    label: surface(title, messages),
    terms,
    messageIds: messages.map((m) => m.id),
    earlierIds: earlier.map((m) => m.id),
    times: [...earlier, ...messages].map((m) => m.at),
    recent: messages.length,
    earlier: earlier.length,
    expected: (earlier.length / usualDays) * options.recentDays,
    ratio: rateRatio(messages.length, options.recentDays, earlier.length, usualDays),
    pValue,
    firstAt,
    mentions: [...mentions].filter(([, n]) => n > 1).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([text, n]) => ({ text, count: n })),
    averageRating: rated.length ? rated.reduce((sum, m) => sum + m.rating!, 0) / rated.length : null,
  };
}

/** The way people most often wrote the phrase, such as "mark all as read" for "mark read". */
function surface(term: string, messages: Message[]): string {
  const forms = new Map<string, number>();
  for (const message of messages) {
    const form = reading(message).terms.get(term)?.toLowerCase();
    if (form) forms.set(form, (forms.get(form) ?? 0) + 1);
  }
  const best = [...forms].sort((x, y) => y[1] - x[1] || x[0].length - y[0].length)[0]?.[0] ?? term;
  return best[0]!.toUpperCase() + best.slice(1);
}

export interface Outcome {
  verdict: "fell" | "rose" | "unclear" | "too_soon";
  before: { count: number; days: number; total: number };
  after: { count: number; days: number; total: number };
  /** The rate after, divided by the rate before. */
  ratio: { ratio: number | null; low: number; high: number | null };
}

/**
 * Did a fix work? Compares the messages about a theme before and after it. "Fell" needs a lower rate and a
 * smaller share of all messages, because feedback in general also dies down after a bad week.
 */
export function outcome(all: Message[], terms: string[], from: number, fixedAt: number, asOf: number): Outcome {
  const side = (start: number, end: number) => {
    const within = all.filter((m) => m.at >= start && m.at < end);
    return { count: within.filter((m) => matches(m, terms)).length, days: Math.max(0, (end - start) / DAY), total: within.length };
  };
  const before = side(from, fixedAt);
  const after = side(fixedAt, asOf);
  if (after.days < 1 || before.days <= 0) return { verdict: "too_soon", before, after, ratio: { ratio: null, low: 0, high: null } };
  const ratio = rateRatio(after.count, after.days, before.count, before.days);
  const shareFell = hypergeometricAtLeast(before.count, before.total, before.count + after.count, before.total + after.total) < 0.025;
  const shareRose = hypergeometricAtLeast(after.count, after.total, before.count + after.count, before.total + after.total) < 0.025;
  let verdict: Outcome["verdict"] = after.days < 7 ? "too_soon" : "unclear";
  if (ratio.high !== null && ratio.high < 1 && shareFell) verdict = "fell";
  else if (ratio.low > 1 && shareRose) verdict = "rose";
  return { verdict, before, after, ratio };
}
