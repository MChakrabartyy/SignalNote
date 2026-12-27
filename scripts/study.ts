/**
 * Measures how often the detector cries wolf, and what it finds in a week whose causes are known.
 * Run with: npm run study
 */
import { readFileSync } from "node:fs";
import { DAY, DEFAULTS, detect, reading } from "../core/detect.ts";
import { isTopic, type Message } from "../core/text.ts";
import { asMessages, type Row } from "../web/src/example.ts";

const messages = asMessages(JSON.parse(readFileSync(new URL("../web/public/example/k9.json", import.meta.url), "utf8")) as Row[]);

let seed = 7;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
/** The same messages on the same dates, but which message falls on which date is random. No real change is left to find. */
function shuffled(): Message[] {
  const dates = messages.map((m) => m.at);
  for (let i = dates.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [dates[i], dates[j]] = [dates[j]!, dates[i]!];
  }
  return messages.map((m, i) => ({ ...m, at: dates[i]! }));
}

/** The first version's rule, for each word: at least 5 messages and twice the daily average. */
function twiceTheUsual(all: Message[], asOf: number): boolean {
  const from = asOf - DEFAULTS.recentDays * DAY;
  const now = new Map<string, number>();
  const then = new Map<string, number>();
  for (const m of all) {
    const counts = m.at >= from && m.at < asOf ? now : m.at >= from - DEFAULTS.usualDays * DAY && m.at < from ? then : undefined;
    if (counts) for (const term of reading(m).terms.keys()) if (isTopic(term)) counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  return [...now].some(([term, n]) => n >= 5 && n >= (2 * (then.get(term) ?? 0) * DEFAULTS.recentDays) / DEFAULTS.usualDays);
}

const from = Date.parse("2016-03-15");
const days = 400;
const share = (all: Message[], alarm: (all: Message[], asOf: number) => boolean) => {
  let hit = 0;
  for (let d = 0; d < days; d++) if (alarm(all, from + d * DAY)) hit++;
  return hit / days;
};
const signalNote = (all: Message[], asOf: number) => detect(all, asOf).signals.length > 0;
const mean = (values: number[]) => `${((100 * values.reduce((a, b) => a + b, 0)) / values.length).toFixed(1)}%`;

const nulls = Array.from({ length: 5 }, shuffled);
console.log(`${messages.length} reviews, ${days} days checked, 5 random shuffles\n`);
console.log("Days with an alarm when nothing changed (shuffled dates)");
console.log("  SignalNote            ", mean(nulls.map((all) => share(all, signalNote))));
console.log("  Twice the usual count ", mean(nulls.map((all) => share(all, twiceTheUsual))));
console.log("Days with an alarm on the real dates");
console.log("  SignalNote            ", mean([share(messages, signalNote)]));
console.log("  Twice the usual count ", mean([share(messages, twiceTheUsual)]));

console.log("\nFirst day each theme shows up around the 5.200 release");
const seen = new Set<string>();
for (let d = Date.parse("2016-12-20"); d < Date.parse("2017-01-25"); d += DAY) {
  for (const s of detect(messages, d + DAY).signals) {
    if (s.terms.some((t) => seen.has(t))) continue;
    s.terms.forEach((t) => seen.add(t));
    console.log(`  ${new Date(d).toISOString().slice(0, 10)}  ${s.label} (${s.recent} messages, usually ${s.expected.toFixed(1)} a week)`);
  }
}
