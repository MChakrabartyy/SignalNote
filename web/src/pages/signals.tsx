import { useState } from "react";
import { DAY, DEFAULTS, type Signal } from "../../../core/detect.ts";
import { dayOf, type Overview } from "../../../core/workspace.ts";
import type { Client } from "../client.ts";
import { go, Link, useLocation, useTitle } from "../router.tsx";
import { Failed, number, plural, readDay, shortDate, Squares, useLoad } from "../ui.tsx";

export function Signals({ client }: { client: Client }) {
  useTitle(client.base === "/example" ? "Example" : "Signals");
  const asOf = useLocation().searchParams.get("week") ?? undefined;
  const { data, error, reload, stale } = useLoad(() => client.overview(asOf), `${client.base} ${asOf}`);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <p className="loading">Reading messages…</p>;
  if (data.status === "empty") {
    return (
      <div className="empty">
        <h1>No messages yet</h1>
        <p>Add reviews, tickets or issues that go back a few months. SignalNote compares the last week with the twelve before it, so it needs some history to know what's normal for you.</p>
        <Link className="button primary" to="/app/add">Add messages</Link>
      </div>
    );
  }
  return <Week client={client} data={data} stale={stale} />;
}

function Week({ client, data, stale }: { client: Client; data: Overview; stale: boolean }) {
  const { volume, recentTotal, signals, status } = data;
  const busier = volume.pValue < 0.001;
  const choose = (day: string) => go(`${client.base}?week=${day}`, true);
  return (
    <div aria-busy={stale}>
      <header className="page-head">
        <h1>Week ending {readDay(data.today)}</h1>
        <p>
          {plural(recentTotal, "message")}
          {status === "ok" && (busier ? `, against the usual ${number(volume.expected)}. A much busier week than normal.` : `. ${number(volume.expected)} is usual.`)}
        </p>
      </header>
      <WeekPicker data={data} choose={choose} />
      {status === "short_history" ? (
        <div className="empty">
          <h2>Not enough history to compare</h2>
          <p>There has to be at least two weeks and {plural(20, "message")} before the week you're looking at. This one has {plural(data.usualTotal, "earlier message")}. Pick a later week, or add older messages.</p>
        </div>
      ) : signals.length ? (
        <>
          <h2 className="list-head">{signals.length === 1 ? "One theme is" : `${signals.length} themes are`} up this week</h2>
          <ul className="signals">{signals.map((s) => <Row key={s.id} signal={s} base={client.base} data={data} />)}</ul>
        </>
      ) : (
        <div className="empty">
          <h2>Nothing new this week</h2>
          <p>No phrase is being mentioned clearly more than usual. SignalNote checked {plural(data.tested, "phrase")} that at least {DEFAULTS.minMessages} people used.</p>
        </div>
      )}
    </div>
  );
}

const FIX = { fell: "Messages fell after it.", rose: "Messages rose after it.", unclear: "Not clear yet if it worked.", too_soon: "Too soon to tell if it worked." } as const;

function Row({ signal, base, data }: { signal: Signal; base: string; data: Overview }) {
  const rating = signal.averageRating;
  const fixes = data.decisions.filter((d) => d.signalId === signal.id);
  return (
    <li>
      <Link to={`${base}/signals/${encodeURIComponent(signal.id)}?week=${data.today}`}>
        <span className="signal-name">{signal.label}</span>
        <span className="signal-count"><b>{signal.recent}</b> this week, {signal.earlier ? `usually ${number(signal.expected)}` : "never before"}</span>
        <Squares points={signal.times.map((at) => ({ at }))} from={data.recentFrom - 21 * DAY} to={data.recentFrom + 7 * DAY} recentFrom={data.recentFrom} label={`${signal.recent} messages this week and ${signal.earlier} in the weeks before`} />
        <span className="signal-more">
          Since {shortDate(signal.firstAt)}
          {signal.mentions[0] && `. ${signal.mentions[0].count} mention ${signal.mentions[0].text}`}
          {rating !== null && `. ${number(rating)}★ on average`}
        </span>
        {fixes.map((d) => <span key={d.id} className="signal-fix">{d.note}. {d.fixedAt >= data.asOf ? `Came out later, on ${shortDate(d.fixedAt)}.` : FIX[d.outcome.verdict]}</span>)}
      </Link>
    </li>
  );
}

/** All messages by day. Drag or use the arrow keys to look at another week. */
function WeekPicker({ data, choose }: { data: Overview; choose: (day: string) => void }) {
  const first = Math.floor(Date.parse(data.first!) / DAY);
  const last = Math.max(Math.floor(Date.parse(data.last!) / DAY), Math.floor(Date.parse(data.today) / DAY));
  const current = Math.floor(Date.parse(data.today) / DAY);
  const [held, setHeld] = useState<number>();
  const shown = held ?? current;
  if (last - first < 21) return null;
  const at = (day: number) => ((day + 1 - first) / (last + 1 - first)) * 100;
  const width = (DEFAULTS.recentDays / (last + 1 - first)) * 100;
  const move = (days: number) => choose(dayOf(Math.min(last, Math.max(first + 7, current + days)) * DAY));
  const settle = () => {
    if (held !== undefined && held !== current) choose(dayOf(held * DAY));
    setHeld(undefined);
  };
  return (
    <div className="picker">
      <button onClick={() => move(-7)} disabled={current - 7 < first + 7} aria-label="One week earlier">←</button>
      <div className="picker-track">
        <Volume counts={data.byDay} first={first} last={last} />
        <span className="picker-week" style={{ left: `${Math.max(0, at(shown) - width)}%`, width: `${width}%` }} />
        {data.releases.map((r) => {
          const x = at(Math.floor(r.at / DAY) - 0.5);
          return x > 0 && x < 100 ? <i key={r.id} title={`${r.name}, ${shortDate(r.at)}`} style={{ left: `${x}%` }} /> : null;
        })}
        <input
          type="range" min={first} max={last} value={shown} aria-label="Last day of the week" aria-valuetext={readDay(dayOf(shown * DAY))}
          onChange={(e) => setHeld(Math.max(first + 7, Number(e.target.value)))} onPointerUp={settle} onKeyUp={settle} onBlur={settle}
        />
        <span className="picker-from">{readDay(dayOf(first * DAY))}</span>
        <span className="picker-to">{held === undefined ? readDay(dayOf(last * DAY)) : `Week ending ${readDay(dayOf(held * DAY))}`}</span>
      </div>
      <button onClick={() => move(7)} disabled={current >= last} aria-label="One week later">→</button>
    </div>
  );
}

function Volume({ counts, first, last }: { counts: Record<string, number>; first: number; last: number }) {
  const days = last + 1 - first;
  const highest = Math.max(1, ...Object.values(counts));
  const path = Object.entries(counts).map(([day, n]) => `M${Number(day) - first + 0.5} 1V${1 - n / highest}`).join("");
  return <svg className="volume" viewBox={`0 0 ${days} 1`} preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>;
}
