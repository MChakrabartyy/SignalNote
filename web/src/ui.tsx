import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DAY, reading, type Outcome } from "../../core/detect.ts";
import { dayOf, type Release } from "../../core/workspace.ts";
import type { Message } from "../../core/text.ts";
import { ApiError } from "./client.ts";

const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options });
const short = format({ day: "numeric", month: "short" });
const long = format({ day: "numeric", month: "short", year: "numeric" });
export const shortDate = (at: number) => short.format(at);
export const longDate = (at: number) => long.format(at);
export const readDay = (day: string) => long.format(Date.parse(day));
export const number = (n: number) => n.toLocaleString("en", { maximumFractionDigits: n < 10 ? 1 : 0 });
export const plural = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;

/** Loads something, and again after `reload`. Keeps the old answer on screen while the new one loads. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ data?: T; error?: Error; key?: string }>({});
  const [turn, setTurn] = useState(0);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    let current = true;
    latest.current().then(
      (data) => current && setState({ data, key }),
      (error: Error) => current && setState({ error, key }),
    );
    return () => void (current = false);
  }, [key, turn]);
  return { ...state, stale: state.key !== key, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

/** Runs one action at a time and keeps its error to show beside the button. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export const Problem = ({ children }: { children: ReactNode }) => (children ? <p className="problem" role="alert">{children}</p> : null);

export function Failed({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className="empty">
      <Problem>{error.message}</Problem>
      {!(error instanceof ApiError && error.code.startsWith("no_")) && <button onClick={retry}>Try again</button>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function Copy({ text, children }: { text: string | (() => string); children: string }) {
  const [state, setState] = useState<"copied" | "failed">();
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(typeof text === "string" ? text : text()).then(() => setState("copied"), () => setState("failed"));
        setTimeout(() => setState(undefined), 2000);
      }}
    >
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : children}</span>
    </button>
  );
}

/** Every message on one theme as a square, stacked by day. Coloured squares are in the week being looked at. */
export function Dots({ points, from, to, recentFrom, releases = [], tall = false, label }: { points: { at: number; text?: string }[]; from: number; to: number; recentFrom: number; releases?: Release[]; tall?: boolean; label: string }) {
  const start = Math.floor(from / DAY);
  const days = Math.max(1, Math.round(to / DAY) - start);
  const stacks = new Map<number, { at: number; text?: string }[]>();
  for (const m of points) {
    const day = Math.floor(m.at / DAY) - start;
    if (day >= 0 && day < days) stacks.set(day, [...(stacks.get(day) ?? []), m]);
  }
  const highest = Math.max(tall ? 6 : 4, ...[...stacks.values()].map((s) => s.length));
  const top = tall && releases.length ? 3 : 0;
  const height = highest + top + 0.4;
  const recentDay = recentFrom / DAY - start;
  // Leave out a name that would run into the one before it.
  let lastLabel = -Infinity;
  const named = new Set(releases.filter((r) => {
    const x = r.at / DAY - start;
    if (x - lastLabel < 6) return false;
    lastLabel = x;
    return true;
  }));
  return (
    <svg className="dots" viewBox={`0 0 ${days} ${height}`} role="img" aria-label={label}>
      <rect className="dots-week" x={recentDay} width={days - recentDay} y={top} height={highest + 0.2} />
      <line className="dots-base" x1="0" x2={days} y1={height - 0.15} y2={height - 0.15} />
      {tall && releases.map((r) => {
        const x = Math.floor(r.at / DAY) - start + 0.5;
        const right = x > 6;
        return (
          <g key={r.id} className="dots-release">
            <line x1={x} x2={x} y1={named.has(r) ? 0.4 : top} y2={height - 0.15} />
            {named.has(r) && <text x={right ? x - 0.5 : x + 0.5} y="2" textAnchor={right ? "end" : "start"}>{r.name}</text>}
            <title>{`${r.name}, ${shortDate(r.at)}`}</title>
          </g>
        );
      })}
      {[...stacks].flatMap(([day, stack]) =>
        stack.map((m, i) => (
          <rect key={`${day} ${i}`} className={m.at >= recentFrom ? "dot now" : "dot"} x={day + 0.1} y={height - 0.3 - (i + 1) * 0.98} width="0.8" height="0.8">
            {m.text && <title>{`${shortDate(m.at)}: ${m.text.slice(0, 140)}`}</title>}
          </rect>
        )),
      )}
    </svg>
  );
}

const Stars = ({ value }: { value: number }) => <span aria-label={`${number(value)} out of 5 stars`}>{number(value)}★</span>;

/** A message, with the words that put it in the signal in bold and any checked quotes highlighted. */
export function MessageItem({ message, terms = [], quotes = [], active = false }: { message: Message; terms?: string[]; quotes?: string[]; active?: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [active]);
  return (
    <li ref={ref} className={active ? "message active" : "message"}>
      <p>{marked(message, terms, quotes)}</p>
      <p className="meta">
        {longDate(message.at)}
        {message.rating !== null && <Stars value={message.rating} />}
        <span>{message.source}</span>
        {message.url && <a href={message.url} target="_blank" rel="noreferrer">Open original</a>}
      </p>
    </li>
  );
}

function marked(message: Message, terms: string[], quotes: string[]): ReactNode[] {
  const { text } = message;
  const lower = text.toLowerCase();
  const style = new Uint8Array(text.length);
  const own = reading(message).terms;
  for (const term of terms) {
    const words = own.get(term)?.toLowerCase();
    if (!words) continue;
    for (let i = lower.indexOf(words); i >= 0; i = lower.indexOf(words, i + words.length)) style.fill(1, i, i + words.length);
  }
  // A space between two bold words is bold too.
  for (let i = 1; i < text.length - 1; i++) if (text[i] === " " && style[i - 1] && style[i + 1]) style[i] = 1;
  for (const quote of quotes) {
    const i = lower.indexOf(quote.toLowerCase());
    if (i >= 0) for (let j = i; j < i + quote.length; j++) style[j]! |= 2;
  }
  const out: ReactNode[] = [];
  for (let i = 0; i < text.length;) {
    let j = i;
    while (j < text.length && style[j] === style[i]) j++;
    const part = text.slice(i, j);
    const kind = style[i]!;
    out.push(kind & 2 ? <mark key={i}>{kind & 1 ? <b>{part}</b> : part}</mark> : kind ? <b key={i}>{part}</b> : part);
    i = j;
  }
  return out;
}

const VERDICT = { fell: "Messages fell", rose: "Messages rose", unclear: "Not clear yet", too_soon: "Too soon to tell" } as const;
const percent = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : "none");

export function FixResult({ outcome }: { outcome: Outcome }) {
  const { before, after, verdict } = outcome;
  const pace = (side: Outcome["before"]) => number((side.count / Math.max(1, side.days)) * 7);
  return (
    <div className={`fix-result ${verdict}`}>
      <strong>{VERDICT[verdict]}</strong>
      <table>
        <thead><tr><th scope="col"><span className="hidden">Period</span></th><th scope="col">Messages</th><th scope="col">A week</th><th scope="col">Share of all</th></tr></thead>
        <tbody>
          <tr><th scope="row">{plural(Math.round(before.days), "day")} before</th><td>{before.count}</td><td>{pace(before)}</td><td>{percent(before.count, before.total)}</td></tr>
          <tr><th scope="row">{plural(Math.round(after.days), "day")} after</th><td>{after.count}</td><td>{pace(after)}</td><td>{percent(after.count, after.total)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

export const today = () => dayOf(Date.now());
