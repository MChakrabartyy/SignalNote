import { afterEach, describe, expect, it, vi } from "vitest";
import { detect } from "../core/detect.ts";
import { connection, readDraft, write } from "../web/src/ai.ts";
import { asMessages } from "../web/src/example.ts";
import { newSource } from "../core/schemas.ts";
import { batches, dateOrder, githubIssues, guessColumns, parseCsv, parseDate, toMessages } from "../web/src/import.ts";

describe("CSV files", () => {
  it("reads quotes, line breaks, semicolons and a byte order mark", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",2\r\n\r\n')).toEqual([["a", "b"], ['x, "y"\nz', "2"]]);
    expect(parseCsv("a;b\n1,5;2")).toEqual([["a", "b"], ["1,5", "2"]]);
  });
  it("guesses columns", () => {
    const rows = parseCsv("Review ID,Submitted at,Star Rating,Review Title,Review Text\n9,2026-01-04,2,Bad,It crashed");
    const columns = guessColumns(rows);
    expect(columns).toEqual({ date: 1, rating: 2, title: 3, text: 4 });
    expect(toMessages(rows, columns, "dmy", "Shop").messages[0]).toEqual({ text: "Bad. It crashed", at: "2026-01-04T12:00:00.000Z", source: "Shop", rating: 2 });
  });
  it("asks about day and month only when the file doesn't settle it", () => {
    const file = (...dates: string[]) => [["d"], ...dates.map((d) => [d])];
    expect(dateOrder(file("01/02/2026", "13/02/2026"), 0)).toBe("dmy");
    expect(dateOrder(file("01/02/2026", "02/13/2026"), 0)).toBe("mdy");
    expect(dateOrder(file("01/02/2026"), 0)).toBe("either");
    expect(dateOrder(file("2026-02-01"), 0)).toBe("not_slashed");
  });
  it("reads common dates and refuses impossible ones", () => {
    const iso = (value: string, order: "dmy" | "mdy" = "dmy") => { const t = parseDate(value, order); return t === undefined ? undefined : new Date(t).toISOString().slice(0, 10); };
    expect(iso("03/04/2026")).toBe("2026-04-03");
    expect(iso("03/04/2026", "mdy")).toBe("2026-03-04");
    expect(iso("October 12 2016")).toBe("2016-10-12");
    expect(iso("1767528000")).toBe("2026-01-04");
    expect(iso("2026-01-04 23:59:10")).toBe("2026-01-04");
    expect(iso("2024-02-29")).toBe("2024-02-29");
    expect(iso("2026-1-4")).toBe("2026-01-04");
    expect(iso("Tue, 06 Jan 2026 10:00:00 +0000")).toBe("2026-01-06");
    expect(iso("Jan 6, 2026, 10:00 AM")).toBe("2026-01-06");
    expect(iso("Tue Jan 06 10:00:00 2026")).toBe("2026-01-06");
    expect(iso("2026-01-04T23:59:10Z")).toBe("2026-01-04");
    const missing = ["31/02/2026", "2026-02-31", "2026-02-31 10:00", "2026-02-31T10:00:00Z", "2026-2-31", "Feb 31, 2026", "Tue, 31 Feb 2026 10:00:00 +0000"];
    for (const bad of [...missing, "soon", "", "5"]) expect(iso(bad)).toBeUndefined();
  });
  it("finds the separator whatever is inside quotes", () => {
    expect(parseCsv('Date;"Review title, text"\n2026-01-04;Bad')).toEqual([["Date", "Review title, text"], ["2026-01-04", "Bad"]]);
    expect(parseCsv('"Say ""a;b;c""\nor; not",Date\nHi,2026-01-04')).toEqual([['Say "a;b;c"\nor; not', "Date"], ["Hi", "2026-01-04"]]);
  });
  it("splits imports by the size they have once sent", () => {
    const one = (text: string) => ({ text, at: "2026-01-04T12:00:00.000Z", source: "Shop", rating: null });
    for (const text of ["電".repeat(2_000), "\u0001".repeat(20_000), "short"]) {
      const messages = Array.from({ length: 1_201 }, () => one(text));
      const parts = batches(messages);
      expect(parts.flat()).toEqual(messages);
      for (const part of parts) {
        expect(part.length).toBeLessThanOrEqual(500);
        expect(new TextEncoder().encode(JSON.stringify({ messages: part })).length).toBeLessThanOrEqual(1_500_000);
      }
    }
    expect(batches([])).toEqual([]);
  });
  it("counts rows it can't use", () => {
    expect(toMessages([["t", "d"], ["", "2026-01-01"], ["Hi", "?"]], { text: 0, date: 1, title: -1, rating: -1 }, "dmy", "x")).toEqual({ messages: [], skipped: 2 });
  });
});

describe("GitHub", () => {
  it("reads page after page and names each issue", async () => {
    const page = (n: number, from: number) => Array.from({ length: n }, (_, i) => ({ number: from + i, title: "T", body: null, created_at: "2026-01-04T00:00:00Z", html_url: "https://github.com/a/b/issues/1" }));
    const fetcher = vi.fn(async (url: string | URL | Request) => Response.json({ total_count: 130, items: String(url).includes("page=1&") || String(url).endsWith("page=1") ? page(100, 1) : page(30, 101) }));
    const found = await githubIssues("a/b", "2025-12-01", fetcher as typeof fetch);
    expect(found.messages).toHaveLength(130);
    expect(new Set(found.messages.map((m) => m.ref)).size).toBe(130);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("knows a repository whatever capitals are typed", async () => {
    const issue = { number: 1, title: "T", body: null, created_at: "2026-01-04T00:00:00Z", html_url: "https://github.com/a/b/issues/1" };
    const read = async (repo: string) => (await githubIssues(repo, "2025-12-01", (async () => Response.json({ total_count: 1, items: [issue] })) as typeof fetch)).messages;
    expect(await read("Owner/Repo")).toEqual(await read("owner/repo"));
    expect(newSource.parse({ repo: "Owner/Repo" })).toEqual({ repo: "owner/repo" });
  });
  it("explains refusals", async () => {
    const status = (code: number) => githubIssues("a/b", "2025-12-01", (async () => new Response("{}", { status: code })) as typeof fetch);
    await expect(status(422)).rejects.toThrow(/no public repository/);
    await expect(status(403)).rejects.toThrow(/Wait a minute/);
  });
});

describe("asking an assistant", () => {
  const messages = asMessages(Array.from({ length: 120 }, (_, i) => [new Date(Date.UTC(2026, 0, 1 + Math.min(i, 88))).toISOString().slice(0, 10), 3, i > 105 ? "Login code never arrives" : `Fine ${i % 7}`]));
  const signal = detect(messages, Date.UTC(2026, 2, 31)).signals[0]!;
  const draft = { claims: [{ text: "c", quotes: [{ message_id: "a", quote: "q" }] }], cannot_tell: "x", next_step: "y" };
  afterEach(() => Object.assign(connection, { provider: "anthropic", key: "", model: "m" }));

  it("sends a Claude key only to Anthropic", async () => {
    Object.assign(connection, { provider: "anthropic", key: "secret-a" });
    const fetcher = vi.fn(async () => Response.json({ stop_reason: "end_turn", content: [{ type: "thinking", text: "" }, { type: "text", text: JSON.stringify(draft) }] }));
    expect(await write(signal, messages, fetcher as unknown as typeof fetch)).toEqual(draft);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("secret-a");
    expect(String(init.body)).not.toContain("secret-a");
  });
  it("sends an OpenAI key only to OpenAI, and asks it not to store the messages", async () => {
    Object.assign(connection, { provider: "openai", key: "secret-o" });
    const fetcher = vi.fn(async () => Response.json({ status: "completed", output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(draft) }] }] }));
    expect(await write(signal, messages, fetcher as unknown as typeof fetch)).toEqual(draft);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(JSON.parse(String(init.body)).store).toBe(false);
  });
  it.each([[401, /didn't accept/], [404, /no model called/], [429, /over its limit/], [500, /refused/]])("explains a %i", async (status, expected) => {
    await expect(write(signal, messages, (async () => new Response("{}", { status })) as typeof fetch)).rejects.toThrow(expected);
  });
  it("won't use half an answer", async () => {
    await expect(write(signal, messages, (async () => Response.json({ stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] })) as unknown as typeof fetch)).rejects.toThrow(/cut short/);
  });
  it("reads a pasted answer with chat around it", () => {
    expect(readDraft(`Here you go:\n\`\`\`json\n${JSON.stringify(draft)}\n\`\`\`\nAnything else?`)).toEqual(draft);
    expect(() => readDraft("Sorry, no")).toThrow(/isn't the JSON/);
    expect(() => readDraft('{"claims":[]}')).toThrow(/missing something/);
  });
});

it("shows on the home page what the workspace finds in the same reviews", async () => {
  const { homeWeek } = await import("../scripts/home.ts");
  const { default: shown } = await import("../web/src/home-week.json");
  expect(JSON.parse(JSON.stringify(homeWeek()))).toEqual(shown);
  // The home page puts these three verdicts into words.
  expect(Object.fromEntries(shown.fixes.map((f) => [f.id, f.outcome.verdict]))).toEqual({ databas: "unclear", "mark-read": "unclear", zoom: "fell" });
});
