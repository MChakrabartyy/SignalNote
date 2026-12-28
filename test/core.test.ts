import { day, when } from "../core/schemas.ts";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { check, evidence, type Draft } from "../core/brief.ts";
import { DAY, detect, outcome } from "../core/detect.ts";
import { binomialAtLeast, falseDiscoveryCutoff, hypergeometricAtLeast, rateRatio } from "../core/stats.ts";
import { clean, isTopic, read, stem, type Message } from "../core/text.ts";
import { dayOf, MAX_MESSAGES, MemoryStore, Workspace } from "../core/workspace.ts";
import { asMessages, BRIEF, FIXES, RELEASES, type Row } from "../web/src/example.ts";

const START = Date.parse("2026-01-01T12:00:00Z");
const message = (text: string, day: number, id = `${text} ${day}`): Message => ({ id, source: "test", text, at: START + day * DAY, rating: null, url: null });
const k9 = asMessages(JSON.parse(readFileSync("web/public/example/k9.json", "utf8")) as Row[]);

describe("statistics", () => {
  it("matches values worked out by hand", () => {
    expect(binomialAtLeast(8, 10, 0.5)).toBeCloseTo(56 / 1024, 10);
    expect(binomialAtLeast(0, 10, 0.5)).toBe(1);
    // Fisher's tea tasting: all four cups right by chance is 1 in 70.
    expect(hypergeometricAtLeast(4, 4, 4, 8)).toBeCloseTo(1 / 70, 10);
    expect(hypergeometricAtLeast(3, 4, 4, 8)).toBeCloseTo(17 / 70, 10);
  });
  it("applies the Benjamini-Hochberg example from their 1995 paper", () => {
    const p = [0.0001, 0.0004, 0.0019, 0.0095, 0.0201, 0.0278, 0.0298, 0.0344, 0.0459, 0.324, 0.4262, 0.5719, 0.6528, 0.759, 1];
    expect(falseDiscoveryCutoff(p, 0.05)).toBe(0.0095);
    expect(falseDiscoveryCutoff([0.5, 0.9], 0.05)).toBe(0);
  });
  it("gives a range around a rate that is open when nothing came before", () => {
    const same = rateRatio(10, 10, 10, 10);
    expect(same.ratio).toBe(1);
    expect(same.low * same.high!).toBeCloseTo(1, 5);
    expect(rateRatio(5, 7, 0, 84)).toMatchObject({ ratio: null, high: null });
    expect(rateRatio(0, 7, 5, 7).low).toBe(0);
  });
});

describe("reading text", () => {
  it("joins forms of a word", () => {
    expect(new Set(["upgrade", "upgraded", "upgrading", "upgrades"].map(stem)).size).toBe(1);
    expect(stem("speed")).toBe("speed");
    expect(stem("crashes")).toBe(stem("crashing"));
  });
  it("keeps the phrase the person wrote", () => {
    expect(read("Asks me to Mark all as read every time").terms.get("mark read")).toBe("Mark all as read");
  });
  it("doesn't join words across sentences", () => {
    expect(read("I like email. Battery drains").terms.has("email battery")).toBe(false);
  });
  it("doesn't take complaints without a subject for a topic", () => {
    for (const term of ["updat", "terribl", "5.201", "new version"]) expect(isTopic(term)).toBe(false);
    expect(isTopic("battery")).toBe(true);
  });
  it("removes addresses, links and code, and keeps versions and dates", () => {
    const text = clean("Mail me at a.b@example.com or +44 20 7946 0958\n```\nsecret()\n```\nsee https://x.test/a since 5.201 on 2026-01-04");
    expect(text).toBe("Mail me at [email] or [number] see since 5.201 on 2026-01-04");
  });
});

describe("detection", () => {
  const calm = Array.from({ length: 90 }, (_, i) => message(["Lovely colours", "Search is slow", "Please add tablets", "Nice sound"][i % 4]!, i));
  it("stays quiet when nothing changes", () => {
    expect(detect(calm, START + 90 * DAY).signals).toEqual([]);
  });
  it("finds a new complaint, with its messages and first day", () => {
    const news = Array.from({ length: 8 }, (_, i) => message(`Login code never arrives ${i}`, 85 + (i % 4)));
    const report = detect([...calm, ...news], START + 90 * DAY);
    expect(report.signals).toHaveLength(1);
    expect(report.signals[0]).toMatchObject({ recent: 8, earlier: 0 });
    expect(new Set(report.signals[0]!.messageIds)).toEqual(new Set(news.map((m) => m.id)));
    expect(dayOf(report.signals[0]!.firstAt)).toBe(dayOf(START + 85 * DAY));
  });
  it("doesn't call a busier week a new complaint", () => {
    const busy = Array.from({ length: 40 }, (_, i) => message(calm[i % 4]!.text, 84 + (i % 6), `busy ${i}`));
    const report = detect([...calm, ...busy], START + 90 * DAY);
    expect(report.volume.pValue).toBeLessThan(1e-6);
    expect(report.signals).toEqual([]);
  });
  it("says when there is too little history", () => {
    expect(detect([], START).status).toBe("empty");
    expect(detect(calm.slice(0, 15), START + 15 * DAY).status).toBe("short_history");
  });
  it("puts a message in one signal at most", () => {
    for (const day of ["2017-01-03", "2017-01-07", "2017-01-12"]) {
      const ids = detect(k9, Date.parse(day) + DAY).signals.flatMap((s) => s.messageIds);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it("finds what K-9 Mail's changelog later confirmed", () => {
    const labels = detect(k9, Date.parse("2017-01-08")).signals.map((s) => s.label);
    expect(labels).toEqual(["Mark all as read", "Upgrading database", "Zooming", "Authentication failed"]);
  });
});

it("doesn't call a theme new when its phrases only used to come apart", () => {
  const words = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"];
  const all = [
    ...Array.from({ length: 840 }, (_, i) => message(words[i % 6]!, i % 84, `old${i}`)),
    ...Array.from({ length: 100 }, (_, i) => message(i < 30 ? words.join(" ") : "Lovely colours", 84 + (i % 7), `new${i}`)),
  ];
  const { signals } = detect(all, START + 90.5 * DAY);
  expect(signals.length).toBeGreaterThan(0);
  for (const s of signals) expect(s.recent).toBeGreaterThan(s.expected);
});

describe("checking a fix", () => {
  const about = (days: number[], text = "Login fails") => days.map((d, i) => message(text, d, `${text} ${d} ${i}`));
  const rest = about(Array.from({ length: 60 }, (_, i) => i), "Lovely colours");
  const run = (days: number[], to: number) => outcome([...rest, ...about(days)], ["login"], START, START + 10 * DAY, START + to * DAY).verdict;
  const before = [0, 1, 1, 2, 3, 3, 4, 5, 6, 7, 8, 9];
  it("sees the messages stop", () => expect(run(before, 40)).toBe("fell"));
  it("waits before deciding", () => expect(run(before, 13)).toBe("too_soon"));
  it("doesn't claim a fall it can't show", () => expect(run([1, 5, 9, 14, 20], 25)).toBe("unclear"));
  it("sees it get worse", () => expect(run([5, ...Array.from({ length: 30 }, (_, i) => 11 + (i % 20))], 31)).toBe("rose"));
  it("doesn't credit a fix when all feedback died down", () => {
    const all = [...about(Array.from({ length: 40 }, (_, i) => i % 10), "Lovely colours"), ...about(before), ...about([12, 20, 25], "Lovely colours"), ...about([15], "Login fails")];
    expect(outcome(all, ["login"], START, START + 10 * DAY, START + 30 * DAY).verdict).toBe("unclear");
  });
});

describe("checking a brief", () => {
  const messages = [message("The app’s “upgrading database” screen never ends", 1, "a"), message("Lost all my mail", 2, "b")];
  const draft = (message_id: string, quote: string): Draft => ({ claims: [{ text: "Claim", quotes: [{ message_id, quote }] }], cannot_tell: "x", next_step: "y" });
  it("accepts a real quote whatever the quote marks or capitals", () => {
    expect(check(draft("a", 'the app\'s "upgrading DATABASE" screen'), messages).claims).toHaveLength(1);
  });
  it.each([
    ["a quote nobody wrote", "a", "it deleted everything I had"],
    ["a real quote pinned on the wrong message", "b", "upgrading database"],
    ["a message that isn't there", "zzz", "Lost all my mail"],
    ["a quote too short to mean anything", "a", "the"],
  ])("removes %s", (_, id, quote) => {
    const result = check(draft(id, quote), messages);
    expect(result.claims).toEqual([]);
    expect(result.dropped).toHaveLength(1);
  });
  it("limits what is sent to an assistant", () => {
    const many = Array.from({ length: 100 }, (_, i) => message("x".repeat(2000), 1, String(i)));
    const signal = detect(k9, Date.parse("2017-01-08")).signals[0]!;
    expect(evidence(signal, many).length).toBeLessThan(35_000);
  });
});

describe("workspace", () => {
  const make = () => new Workspace(new MemoryStore(), () => START + 200 * DAY);
  const item = (text: string, ref?: string) => ({ text, at: START, source: "api", ref });
  it("adds the same message once", () => {
    const w = make();
    expect(w.add([item("One"), item("One"), item("Two", "t1")])).toEqual({ added: 2, already_here: 1, empty: 0 });
    expect(w.add([item("Two, edited", "t1"), item("   ")])).toEqual({ added: 0, already_here: 1, empty: 1 });
  });
  it("pages through messages that share a date", () => {
    const w = make();
    w.add(Array.from({ length: 60 }, (_, i) => item(`Same day ${i}`, String(i))));
    const first = w.search("same", 50).messages;
    const rest = w.search("same", 50, first.at(-1)!.id);
    expect(rest).toMatchObject({ total: 60 });
    expect(new Set([...first, ...rest.messages].map((m) => m.id)).size).toBe(60);
    expect(() => w.search("same", 50, "gone")).toThrow(/Start again/);
  });
  it("counts only new messages against the daily limit", async () => {
    const w = make();
    const asked: number[] = [];
    const allow = async (count: number) => void asked.push(count);
    await w.import([item("One"), item("Two"), item(" ")], allow);
    expect(await w.import([item("One"), item("Two")], allow)).toEqual({ added: 0, already_here: 2, empty: 0 });
    await w.import([item("Two"), item("Three")], allow);
    expect(asked).toEqual([2, 1]);
    await expect(w.import([item("Four")], async () => { throw new Error("limit"); })).rejects.toThrow("limit");
    expect(w.sources().total).toBe(3);
  });
  it("adds nothing when a batch doesn't fit", () => {
    const w = make();
    w.add(Array.from({ length: MAX_MESSAGES }, (_, i) => item("Hi", String(i))));
    expect(() => w.add([item("Hi", "extra")])).toThrow(/holds 5,000/);
    expect(w.sources().total).toBe(MAX_MESSAGES);
  });
  it("opens an old file at its last day", () => {
    const w = make();
    w.add([item("Old")]);
    expect(w.overview().today).toBe("2026-01-01");
  });
  it("accepts everything the example loads, and every quote in its brief is real", () => {
    const store = new MemoryStore();
    store.addMessages(k9);
    const w = new Workspace(store);
    RELEASES.forEach((r) => w.addRelease(r));
    FIXES.forEach((f) => w.decide(f));
    const input = BRIEF(k9);
    const brief = w.saveBrief(input);
    expect(brief.dropped).toEqual([]);
    expect(brief.claims.flatMap((c) => c.quotes)).toEqual(input.draft.claims.flatMap((c) => c.quotes));
    expect(w.decisions("2017-03-14").map((d) => d.outcome.verdict)).toEqual(expect.arrayContaining(["fell", "unclear"]));
  });
  it("shows only quotes from messages still in the signal", () => {
    const w = make();
    const day = (n: number) => START + n * DAY;
    const item = (text: string, n: number, ref: string) => ({ text, at: day(n), source: "api", ref });
    w.add(Array.from({ length: 60 }, (_, i) => item("Lovely colours", i, `old${i}`)));
    const both = Array.from({ length: 9 }, (_, i) => item("Alpha beta", 85 + (i % 5), `both${i}`));
    w.add([...both, ...Array.from({ length: 8 }, (_, i) => item("Alpha", 85 + (i % 5), `alpha${i}`))]);
    const as_of = dayOf(day(90));
    const [before] = w.overview(as_of).signals;
    const about = w.signal(before!.id, as_of).messages;
    const claims = ["Alpha beta", "Alpha"].map((text) => ({ text, quotes: [{ message_id: about.find((m) => m.text === text)!.id, quote: text }] }));
    w.saveBrief({ signal_id: before!.id, as_of, written_by: "test", draft: { claims, cannot_tell: "x", next_step: "y" } });
    w.add(Array.from({ length: 40 }, (_, i) => item("Beta", 85 + (i % 5), `beta${i}`)));
    const after = w.signal(before!.id, as_of);
    const now = new Set(after.messages.map((m) => m.id));
    expect(claims.filter((c) => !now.has(c.quotes[0]!.message_id))).toHaveLength(1);
    expect(after.brief!.claims.map((c) => c.text)).toEqual(["Alpha"]);
  });
  it("lists a fix logged after the last message", () => {
    const store = new MemoryStore();
    store.addMessages(k9);
    const w = new Workspace(store);
    const [signal] = w.overview("2017-01-07").signals;
    w.decide({ signal_id: signal!.id, as_of: "2017-01-07", note: "Fixed", fixed_on: "2026-12-01" });
    expect(w.overview().decisions.map((d) => d.outcome.verdict)).toEqual(["too_soon"]);
    expect(w.signal(signal!.id, "2017-01-07").decisions).toHaveLength(1);
  });
  it("takes quotes out of briefs when their messages are removed", () => {
    const quotes = BRIEF(k9).draft.claims.flatMap((c) => c.quotes);
    const after = (moved: Set<string>) => {
      const store = new MemoryStore();
      store.addMessages(k9.map((m) => (moved.has(m.id) ? { ...m, source: "Other" } : m)));
      const w = new Workspace(store);
      w.saveBrief(BRIEF(k9));
      w.removeSource("Other");
      return w.export().briefs;
    };
    const gone = quotes[0]!.message_id;
    const [brief] = after(new Set([gone]));
    expect(brief!.claims.flatMap((c) => c.quotes)).toEqual(quotes.filter((q) => q.message_id !== gone));
    expect(brief!.claims.every((c) => c.quotes.length)).toBe(true);
    expect(after(new Set(quotes.map((q) => q.message_id)))).toEqual([]);
  });
  it("refuses a brief with no real quote", () => {
    const store = new MemoryStore();
    store.addMessages(k9);
    const input = BRIEF(k9);
    input.draft.claims.forEach((c) => c.quotes.forEach((q) => (q.quote = "this was never written")));
    expect(() => new Workspace(store).saveBrief(input)).toThrow(/Not saved/);
  });
});

it("refuses days that don't exist", () => {
  for (const bad of ["2026-02-31", "2026-02-31T10:00:00Z"]) expect(when.safeParse(bad).success).toBe(false);
  expect(day.safeParse("2026-02-31").success).toBe(false);
  expect(when.parse("2026-02-28")).toBe(Date.parse("2026-02-28T12:00:00Z"));
});
