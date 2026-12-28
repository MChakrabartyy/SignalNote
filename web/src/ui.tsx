import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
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

const small = matchMedia("(max-width: 34rem)");
const useSmall = () => useSyncExternalStore((changed) => {
  small.addEventListener("change", changed);
  return () => small.removeEventListener("change", changed);
}, () => small.matches);

interface Point { at: number; id?: string }

/** Messages on one theme as squares, stacked by day. Marked squares are in the week being looked at. With `pick`, a square opens its message. Phones show the last two weeks, so a square is big enough to tap. */
export function Squares({ points, from, to, recentFrom, releases = [], label, pick }: { points: Point[]; from: number; to: number; recentFrom: number; releases?: Release[]; label: string; pick?: (id: string) => void }) {
  const [at, setAt] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const last = Math.round(to / DAY);
  const start = Math.max(Math.floor(from / DAY), useSmall() ? last - 14 : 0);
  const days = Array.from({ length: Math.max(1, last - start) }, (_, i) => {
    const day = (start + i) * DAY;
    const here = (m: { at: number }) => m.at >= day && m.at < day + DAY;
    return { day, points: points.filter(here), releases: releases.filter(here) };
  });
  const order = days.flatMap((d) => d.points.map((m) => m.id!));
  const current = at && order.includes(at) ? at : days.find((d) => d.day >= recentFrom && d.points.length)?.points[0]?.id ?? order[0];
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!step || !current) return;
    event.preventDefault();
    const next = order[(order.indexOf(current) + step + order.length) % order.length]!;
    setAt(next);
    box.current?.querySelector<HTMLElement>(`[data-id="${next}"]`)?.focus();
  };
  return (
    <div className="squares" ref={box} role={pick ? "group" : "img"} aria-label={label} onKeyDown={pick && keys}>
      {days.map((d, i) => {
        const now = d.day >= recentFrom;
        return (
          <span key={d.day} className={`squares-day${now ? " now" : ""}`}>
            {(days.length - 1 - i) % 7 === 0 && <span className="squares-date" aria-hidden="true">{shortDate(d.day)}</span>}
            {d.points.map((m, n) => pick
              ? <button key={m.id} data-id={m.id} className={now ? "square now" : "square"} tabIndex={m.id === current ? 0 : -1} aria-label={`Read message from ${shortDate(m.at)}`} onClick={() => { setAt(m.id); pick(m.id!); }} />
              : <i key={n} className={now ? "square now" : "square"} />)}
            {d.releases.length > 0 && <span className="squares-release">{d.releases.map((r) => r.name).join(", ")}</span>}
          </span>
        );
      })}
    </div>
  );
}

const Stars = ({ value }: { value: number }) => <span aria-label={`${number(value)} out of 5 stars`}>{number(value)}★</span>;

/** A message, with the words that put it in the signal highlighted and any checked quotes underlined. */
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
  // A space between two highlighted words is highlighted too.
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
    out.push(kind ? <mark key={i} className={["", "", "cited", "cited both"][kind]}>{part}</mark> : part);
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
