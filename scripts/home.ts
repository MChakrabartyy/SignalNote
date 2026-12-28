import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DAY } from "../core/detect.ts";
import { MemoryStore, Workspace } from "../core/workspace.ts";
import { asMessages, BRIEF, FIXES, RELEASES, type Row } from "../web/src/example.ts";

/** Works out what the home page shows, so it can appear at once and not wait for all 1,560 reviews. */
export function homeWeek() {
  const day = "2017-01-07";
  const file = fileURLToPath(new URL("../web/public/example/k9.json", import.meta.url));
  const store = new MemoryStore();
  store.addMessages(asMessages(JSON.parse(readFileSync(file, "utf8")) as Row[]));
  const workspace = new Workspace(store);
  RELEASES.forEach((r) => workspace.addRelease(r));
  FIXES.forEach((f) => workspace.decide(f));
  workspace.saveBrief(BRIEF(store.messages()));
  const { signals, recentFrom, usualFrom, recentTotal, volume } = workspace.overview(day);
  const themes = signals.map((s) => ({ id: s.id, label: s.label, terms: s.terms, recent: s.recent, expected: s.expected, times: s.times, ids: workspace.signal(s.id, day).messages.map((m) => m.id) }));
  const reviews = store.messages().filter((m) => m.at >= recentFrom && m.at < recentFrom + 7 * DAY).map((m) => ({ id: m.id, at: m.at, rating: m.rating, text: m.text }));
  const claim = workspace.signal("databas", day).brief!.claims[0]!;
  const fixes = workspace.overview("2017-03-14").decisions.map((d) => ({ id: d.signalId, label: d.label, note: d.note, at: d.fixedAt, outcome: d.outcome }));
  return { day, recentFrom, usualFrom, recentTotal, usual: volume.expected, themes, reviews, claim, fixes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const week = homeWeek();
  writeFileSync(new URL("../web/src/home-week.json", import.meta.url), `${JSON.stringify(week, null, 1)}\n`);
  console.log(`${week.reviews.length} reviews, ${week.themes.map((t) => `${t.label} ${t.recent}`).join(", ")}`);
}
