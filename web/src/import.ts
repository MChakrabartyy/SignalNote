import type { NewMessage } from "../../core/schemas.ts";
import { realDay } from "../../core/text.ts";

/** Reads a CSV file, including quoted cells with commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  // The first row without its quoted cells, which can hold any of these characters and line breaks too.
  const head = source.slice(0, 20_000).replace(/"[^"]*("|$)/g, "").split(/[\r\n]/, 1)[0]!;
  const separator = [",", ";", "\t"].toSorted((a, b) => head.split(b).length - head.split(a).length)[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') cell += source[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && source[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((cells) => cells.some((value) => value.trim()));
}

export type DateOrder = "dmy" | "mdy";
/** For dates such as "Feb 31, 2026" or "2026-2-31": false when the day isn't in that month. */
function namedDayExists(value: string): boolean {
  const date = value.replace(/\s*\d{1,2}:\d.*$/, "").replace(/,$/, "");
  const numbers = date.match(/(?<!\d)\d{1,2}(?!\d)/g) ?? [];
  const day = /^\d{4}-\d/.test(date) ? numbers[1] : /\d{4}/.test(date) ? numbers[0] : undefined;
  const at = Date.parse(`${date} 12:00 UTC`);
  return !day || !Number.isFinite(at) || new Date(at).getUTCDate() === Number(day);
}

/** Reads a date cell. Returns milliseconds, or undefined. */
export function parseDate(cell: string, order: DateOrder): number | undefined {
  const value = cell.trim();
  const slashed = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(value);
  let time: number;
  if (slashed) {
    const [, a, b, y] = slashed;
    const [d, m] = order === "dmy" ? [Number(a), Number(b)] : [Number(b), Number(a)];
    const year = Number(y) + (y!.length === 2 ? 2000 : 0);
    time = Date.UTC(year, m - 1, d, 12);
    if (new Date(time).getUTCMonth() !== m - 1 || new Date(time).getUTCDate() !== d) return undefined;
  } else if (/^\d{4}-\d{2}-\d{2}/.test(value) && !realDay(value)) return undefined;
  else if (/^\d{10}(\d{3})?$/.test(value)) time = Number(value) * (value.length === 10 ? 1000 : 1);
  else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) time = Date.parse(`${value}T12:00:00Z`);
  else if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)) time = Date.parse(`${value.replace(" ", "T")}Z`);
  else if (/\d{4}/.test(value) && !namedDayExists(value)) return undefined;
  else if (/\d{4}/.test(value) && /[a-z]{3}|^\d{4}-/i.test(value)) time = Date.parse(/\d:\d/.test(value) ? value : `${value} 12:00 UTC`);
  else return undefined;
  return Number.isFinite(time) && time > Date.UTC(1995, 0) && time < Date.now() + 2 * 86_400_000 ? time : undefined;
}

export interface Columns { text: number; title: number; date: number; rating: number }

export function guessColumns(rows: string[][]): Columns {
  const names = (rows[0] ?? []).map((name) => name.toLowerCase().trim());
  const find = (...patterns: RegExp[]) => {
    for (const pattern of patterns) {
      const at = names.findIndex((name) => pattern.test(name));
      if (at >= 0) return at;
    }
    return -1;
  };
  const sample = rows.slice(1, 40);
  const longest = names.map((_, i) => sample.reduce((sum, row) => sum + (row[i]?.length ?? 0), 0));
  const date = find(/^(date|created|created.?at|submitted|timestamp|time)$/, /date|created|submitted|time/);
  const named = find(/^(review|text|body|message|comment|content|description|feedback|review text)$/, /review text|text|body|message|comment|content|description|feedback/);
  return {
    text: named >= 0 && named !== date ? named : longest.indexOf(Math.max(...longest)),
    title: find(/^(title|subject|summary|headline|review title)$/),
    date: date >= 0 ? date : names.findIndex((_, i) => sample.length > 0 && sample.every((row) => parseDate(row[i] ?? "", "mdy") ?? parseDate(row[i] ?? "", "dmy"))),
    rating: find(/^(star|rating|score)s?$|star rating/),
  };
}

/** Which of day or month comes first, when the file itself settles it. */
export function dateOrder(rows: string[][], column: number): DateOrder | "either" | "not_slashed" {
  let slashed = false;
  for (const row of rows.slice(1)) {
    const found = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(row[column]?.trim() ?? "");
    if (!found) continue;
    slashed = true;
    if (Number(found[1]) > 12) return "dmy";
    if (Number(found[2]) > 12) return "mdy";
  }
  return slashed ? "either" : "not_slashed";
}

export function toMessages(rows: string[][], columns: Columns, order: DateOrder, source: string): { messages: NewMessage[]; skipped: number } {
  const messages: NewMessage[] = [];
  let skipped = 0;
  for (const row of rows.slice(1)) {
    const text = [columns.title >= 0 && columns.title !== columns.text ? row[columns.title]?.trim() : "", row[columns.text]?.trim()].filter(Boolean).join(". ");
    const time = parseDate(row[columns.date] ?? "", order);
    if (!text || time === undefined) {
      skipped++;
      continue;
    }
    const stars = Number(row[columns.rating] || NaN);
    messages.push({ text: text.slice(0, 20_000), at: new Date(time).toISOString(), source, rating: stars >= 1 && stars <= 5 ? stars : null });
  }
  return { messages, skipped };
}

interface Issue { number: number; title: string; body: string | null; created_at: string; html_url: string }

/**
 * Reads a public repository's issues from GitHub, newest first. The browser asks GitHub itself,
 * so it uses the visitor's own free allowance.
 */
export async function githubIssues(repo: string, since: string, fetcher: typeof fetch = fetch): Promise<{ messages: NewMessage[]; total: number }> {
  const messages: NewMessage[] = [];
  // GitHub ignores capitals in names. One spelling keeps an issue from being added twice.
  const source = `GitHub ${repo.toLowerCase()}`;
  let total = 0;
  for (let page = 1; page <= 10; page++) {
    const query = new URLSearchParams({ q: `repo:${repo} is:issue created:>=${since}`, sort: "created", order: "desc", per_page: "100", page: String(page) });
    let response: Response;
    try {
      response = await fetcher(`https://api.github.com/search/issues?${query}`, { headers: { accept: "application/vnd.github+json" } });
    } catch {
      throw new Error("Couldn't reach GitHub. Check your connection and try again.");
    }
    if (response.status === 422) throw new Error(`GitHub has no public repository called ${repo}.`);
    if (response.status === 403 || response.status === 429) throw new Error("GitHub allows about ten of these searches a minute without an account. Wait a minute and try again.");
    if (!response.ok) throw new Error(`GitHub answered with an error (${response.status}). Try again in a minute.`);
    const answer = (await response.json()) as { total_count: number; items: Issue[] };
    total = answer.total_count;
    for (const issue of answer.items) {
      messages.push({ text: `${issue.title}. ${issue.body ?? ""}`.slice(0, 20_000), at: issue.created_at, source, ref: String(issue.number), url: issue.html_url });
    }
    if (answer.items.length < 100) break;
  }
  return { messages, total };
}

/** Splits messages into parts the server accepts: at most 500 messages, and safely under its 1.5 MB limit once sent. */
export function batches(messages: NewMessage[]): NewMessage[][] {
  const parts: NewMessage[][] = [];
  const encoder = new TextEncoder();
  let size = Infinity;
  for (const message of messages) {
    const bytes = encoder.encode(JSON.stringify(message)).length + 1;
    if (size + bytes > 1_400_000 || parts.at(-1)!.length === 500) parts.push([]), (size = 0);
    parts.at(-1)!.push(message);
    size += bytes;
  }
  return parts;
}
