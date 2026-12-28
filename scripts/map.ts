/**
 * Draws the architecture map from the links between the notes in docs/architecture, so it can't drift from them.
 * Run with: npm run map. With --check it changes nothing, and fails if the map, a link or a file path is out of date.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";

const ROOT = "docs/architecture";
const INDEX = join(ROOT, "README.md");
const WIDTH = 1200;
const HEIGHT = 720;
const LAYERS = {
  web: { name: "In the browser", light: "#0b7285", dark: "#66d9e8" },
  edge: { name: "At the edge", light: "#c92a2a", dark: "#ff8787" },
  server: { name: "In each workspace", light: "#5f3dc4", dark: "#b197fc" },
  core: { name: "Core, no I/O", light: "#2b8a3e", dark: "#8ce99a" },
  decision: { name: "Decisions", light: "#868e96", dark: "#868e96" },
} as const;
type Layer = keyof typeof LAYERS;
interface Node { path: string; title: string; layer: Layer; x: number; y: number; r: number; links: number }

const problems: string[] = [];
const notes = readdirSync(ROOT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".md")).map((f) => join(ROOT, f)).sort();
const field = (text: string, name: string) => new RegExp(`^${name}: (.+)$`, "m").exec(/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "")?.[1];

const nodes = new Map<string, Node>();
const linked = new Map<string, string[]>();
for (const path of notes) {
  const text = readFileSync(path, "utf8");
  const targets = [...text.matchAll(/\]\(([^)#\s]+)[^)]*\)/g)].map((m) => m[1]!).filter((to) => !/^https?:/.test(to)).map((to) => normalize(join(dirname(path), to)));
  for (const to of targets) if (!existsSync(to)) problems.push(`${path} links to ${to}, which doesn't exist`);
  linked.set(path, targets);
  for (const file of field(text, "files")?.slice(1, -1).split(", ") ?? []) if (!existsSync(file)) problems.push(`${path} names ${file}, which doesn't exist`);
  const layer = field(text, "layer");
  if (layer) nodes.set(path, { path, title: field(text, "title")!, layer: layer as Layer, x: 0, y: 0, r: 0, links: 0 });
}
const index = linked.get(INDEX) ?? [];
for (const path of notes) if (path !== INDEX && !index.includes(path)) problems.push(`${INDEX} doesn't link to ${path}`);

const edges = new Map<string, [Node, Node]>();
for (const [from, targets] of linked) {
  for (const to of targets) {
    const pair = [nodes.get(from), nodes.get(to)].sort((x, y) => ((x?.path ?? "") < (y?.path ?? "") ? -1 : 1));
    if (pair[0] && pair[1] && pair[0] !== pair[1]) edges.set(pair.map((n) => n!.path).join(" "), pair as [Node, Node]);
  }
}
for (const [a, b] of edges.values()) a.links++, b.links++;

/** Nodes push each other apart and links pull them together. It starts from a fixed circle, so the result is always the same. */
const all = [...nodes.values()];
all.forEach((n, i) => {
  n.r = (n.layer === "decision" ? 5 : 8) + 1.6 * n.links;
  n.x = Math.cos((2 * Math.PI * i) / all.length) * 200;
  n.y = Math.sin((2 * Math.PI * i) / all.length) * 200;
});
for (let step = 0; step < 1500; step++) {
  const heat = 12 * (1 - step / 1500);
  const force = new Map(all.map((n) => [n, { x: -n.x * 0.012, y: -n.y * 0.03 }]));
  const push = (a: Node, b: Node, size: number) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    const f = size * d;
    force.get(a)!.x += (dx / d) * f, (force.get(a)!.y += (dy / d) * f);
    force.get(b)!.x -= (dx / d) * f, (force.get(b)!.y -= (dy / d) * f);
  };
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => push(a, b, 26_000 / Math.max(400, (a.x - b.x) ** 2 + (a.y - b.y) ** 2) ** 1.5)));
  for (const [a, b] of edges.values()) push(a, b, -0.05);
  for (const n of all) {
    const f = force.get(n)!;
    const size = Math.hypot(f.x, f.y) || 1;
    n.x += (f.x / size) * Math.min(size, heat);
    n.y += (f.y / size) * Math.min(size, heat);
  }
}
const fit = (get: (n: Node) => number, from: number, to: number) => {
  const least = Math.min(...all.map(get));
  const most = Math.max(...all.map(get));
  return (n: Node) => Math.round(from + ((get(n) - least) / (most - least)) * (to - from));
};
const x = fit((n) => n.x, 110, WIDTH - 110);
const y = fit((n) => n.y, 50, HEIGHT - 110);

function draw(theme: "light" | "dark"): string {
  const ink = theme === "light" ? { back: "#ffffff", line: "#ced4da", text: "#212529", soft: "#5c636a" } : { back: "#1e1e1e", line: "#4a4a4a", text: "#dcddde", soft: "#a3a6aa" };
  const lines = [...edges.values()].map(([a, b]) => `<line x1="${x(a)}" y1="${y(a)}" x2="${x(b)}" y2="${y(b)}"/>`);
  const dots = all.map((n) => `<circle cx="${x(n)}" cy="${y(n)}" r="${n.r.toFixed(1)}" fill="${LAYERS[n.layer][theme]}"/>`);
  const labels = all.map((n) => `<text x="${x(n)}" y="${Math.round(y(n) + n.r + (n.layer === "decision" ? 15 : 19))}"${n.layer === "decision" ? ` font-size="13" fill="${ink.soft}"` : ` font-weight="600"`}>${n.title}</text>`);
  const key = Object.values(LAYERS).map((layer, i) => `<circle cx="${210 + i * 175}" cy="${HEIGHT - 28}" r="6" fill="${layer[theme]}"/><text x="${224 + i * 175}" y="${HEIGHT - 23}" text-anchor="start" font-size="14" fill="${ink.soft}">${layer.name}</text>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Map of SignalNote's parts and the decisions behind them" font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif">
<rect width="${WIDTH}" height="${HEIGHT}" rx="8" fill="${ink.back}"/>
<g stroke="${ink.line}" stroke-width="1.5">
${lines.join("\n")}
</g>
${dots.join("\n")}
<g font-size="16" fill="${ink.text}" text-anchor="middle" stroke="${ink.back}" stroke-width="4" paint-order="stroke" stroke-linejoin="round">
${labels.join("\n")}
</g>
${key.join("\n")}
</svg>
`;
}

const check = process.argv.includes("--check");
for (const theme of ["light", "dark"] as const) {
  const file = join(ROOT, `map-${theme}.svg`);
  if (!check) writeFileSync(file, draw(theme));
  else if (!existsSync(file) || readFileSync(file, "utf8") !== draw(theme)) problems.push(`${relative(".", file)} is out of date. Run npm run map.`);
}
problems.forEach((problem) => console.error(problem));
console.log(`${nodes.size} parts, ${edges.size} links`);
if (problems.length) process.exitCode = 1;
