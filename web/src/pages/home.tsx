import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { DAY } from "../../../core/detect.ts";
import week from "../home-week.json";
import { Link, useTitle } from "../router.tsx";
import { MessageItem, number, shortDate, Squares } from "../ui.tsx";

type Theme = (typeof week.themes)[number];

/** What K-9 Mail's own changelog says about each theme. SignalNote never saw this. */
const LATER: Record<string, string[]> = {
  databas: ["5.201, 30 Dec: “Fixed crash during database upgrade”"],
  "mark-read": ["5.200, 26 Dec: “Ask for confirmation on ‘mark all as read’”", "5.203, 17 Jan: “Added setting for disabling ‘mark all as read’ confirmation dialog”"],
  zoom: ["5.203, 17 Jan: “Fixed bug with pinch to zoom gesture”"],
  authentic: [],
};
/** The verdicts come from the example's fixes, and a test keeps these words in step with them. */
const ANSWER: Record<string, string> = {
  databas: "Not clear yet. Only two days of reviews came before the fix, too few to compare with.",
  "mark-read": "Not clear yet. Fewer people brought it up afterwards, but reviews of every kind fell by about as much.",
  zoom: "It looks that way. These reviews fell by more than reviews in general.",
};
const FIRST = { theme: "databas", review: "18mcsfwvtmc" };
const message = (id: string) => ({ ...week.reviews.find((r) => r.id === id)!, source: "Google Play", url: null });
const days = Array.from({ length: 7 }, (_, i) => {
  const from = week.recentFrom + i * DAY;
  return { from, reviews: week.reviews.filter((r) => r.at >= from && r.at < from + DAY) };
});
const order = days.flatMap((d) => d.reviews.map((r) => r.id));
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const example = (theme: string) => `/example/signals/${theme}?week=${week.day}`;

export function Home() {
  useTitle("SignalNote");
  const zoom = week.fixes.find((f) => f.id === "zoom")!;
  const pace = (side: { count: number; days: number }) => (side.count / side.days) * 7;
  return (
    <div className="home">
      <Stand />

      <section className="evidence" aria-labelledby="brief">
        <div>
          <h2 id="brief">Can I trust the summary?</h2>
          <p>SignalNote looks up every quote in the review it cites, and throws out any claim it can't find there. Claude wrote this one ahead of time for the example.</p>
          <p>The summary runs on your own assistant or key. Your key never reaches SignalNote, and finding the themes takes no AI.</p>
          <p><Link to={example("databas")}>Read the whole brief</Link></p>
        </div>
        <figure>
          <blockquote>{week.claim.text}</blockquote>
          <ul className="messages">
            {week.claim.quotes.map((q) => <MessageItem key={q.message_id} message={message(q.message_id)} quotes={[q.quote]} />)}
          </ul>
        </figure>
      </section>

      <section className="worked" aria-labelledby="after">
        <h2 id="after">And when a fix does work?</h2>
        <dl>
          {([["Before 5.203", zoom.outcome.before], ["After 5.203", zoom.outcome.after]] as const).map(([name, side]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd><Cards raised={Math.round(pace(side))} /></dd>
              <dd>{number(pace(side))} reviews a week about zooming. {side.count} of {side.total} in {Math.round(side.days)} days.</dd>
            </div>
          ))}
        </dl>
        <p>K-9 Mail 5.203 “Fixed bug with pinch to zoom gesture”. Give SignalNote that date and it compares both sides. These reviews fell, and by more than reviews in general. <Link to="/example/fixes">See all three fixes</Link></p>
      </section>

      <section className="stand wrong" aria-labelledby="wrong">
        <h2 id="wrong">How often is it wrong?</h2>
        <p>Shuffle the review dates and nothing really changes from week to week, so every alarm is false. Out of 100 such days:</p>
        <div>
          <figure><Cards raised={7} of={100} /><figcaption><b>SignalNote</b> raises 7 false alarms</figcaption></figure>
          <figure><Cards raised={23} of={100} /><figcaption><b>“At least 5, and twice the usual”</b> raises 23</figcaption></figure>
        </div>
        <p><Link to="/method">How it decides, and what it can't do</Link></p>
      </section>

      <section className="yours" aria-labelledby="yours">
        <h2 id="yours">What can I bring?</h2>
        <ul>
          <li><b>GitHub issues</b><span>Any public repository, by name</span></li>
          <li><b>A CSV file</b><span>Reviews or tickets, with a text and a date column</span></li>
          <li><b>Your own code</b><span>Over an <Link to="/developers">API</Link></span></li>
          <li><b>Your assistant</b><span>Claude Code and others, over MCP</span></li>
        </ul>
        <div>
          <p>A few weeks of messages are enough to start. It's free, and there's no account to make.</p>
          <Link className="button primary" to="/app">Use your own feedback</Link>
        </div>
      </section>
    </div>
  );
}

/** A row of cards, with some of them raised. The sentence beside it says the same in words. */
const Cards = ({ raised, of = raised }: { raised: number; of?: number }) => (
  <span className="cards" aria-hidden="true">{Array.from({ length: of }, (_, i) => <i key={i} className={i < raised ? "square now" : "square"} />)}</span>
);

/** All 149 reviews of one real week, as a crowd holding cards. Pick a theme and its cards turn over. Pick a card to read it. */
function Stand() {
  const [themeId, setTheme] = useState(FIRST.theme);
  const [open, setOpen] = useState(FIRST.review);
  const wall = useRef<HTMLDivElement>(null);
  const theme = week.themes.find((t) => t.id === themeId)!;
  const inTheme = useMemo(() => new Set(theme.ids), [theme]);
  const show = (id: string, focus = false) => {
    setOpen(id);
    if (focus) wall.current?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus();
  };
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    show(order[(order.indexOf(open) + step + order.length) % order.length]!, true);
  };
  const step = (by: number) => show(theme.ids[(theme.ids.indexOf(open) + by + theme.ids.length) % theme.ids.length]!);
  const place = theme.ids.indexOf(open);
  return (
    <>
      <section className="stand" aria-label="One real week of reviews">
        <div className="intro">
          <h1>Did the fix work?</h1>
          <div>
            <p>K-9 Mail released a fix for its database upgrade. The next week, 13 of {week.recentTotal} reviews still brought it up.</p>
            <Link className="button primary" to="/app">Use your own feedback</Link>
          </div>
        </div>
        <div className="themes" role="group" aria-label="Themes that rose this week">
          {week.themes.map((t) => (
            <button key={t.id} aria-pressed={t.id === themeId} onClick={() => { setTheme(t.id); setOpen(t.id === FIRST.theme ? FIRST.review : t.ids[0]!); }}>
              <b>{t.recent}</b> {t.label}
            </button>
          ))}
        </div>
        <div className="wall" ref={wall} onKeyDown={keys} role="group" aria-label={`${week.recentTotal} reviews by day. Use the arrow keys to move between them.`}>
          {days.map((d) => (
            <div key={d.from} className="wall-day">
              <span>{weekday.format(d.from)}</span>
              <div>
                {d.reviews.map((r, i) => (
                  <button key={r.id} data-id={r.id} className={inTheme.has(r.id) ? "square now" : "square"} style={{ "--i": i } as CSSProperties} aria-pressed={r.id === open} tabIndex={r.id === open ? 0 : -1} onClick={() => show(r.id)}
                    aria-label={`${r.rating} stars, ${shortDate(r.at)}${inTheme.has(r.id) ? `, ${theme.label}` : ""}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <div className="reading">
        <div className="open" aria-live="polite">
          <ul><MessageItem message={message(open)} terms={inTheme.has(open) ? theme.terms : []} /></ul>
          <div className="actions">
            {place >= 0 ? <><button onClick={() => step(-1)} aria-label="Previous review">←</button><button onClick={() => step(1)} aria-label="Next review">→</button><span className="hint">{place + 1} of {theme.ids.length} on this theme</span></>
              : <><button onClick={() => show(theme.ids[0]!)}>Back to {theme.label}</button><span className="hint">Not part of a rise in “{theme.label}”</span></>}
          </div>
        </div>
        <Facts theme={theme} />
      </div>
    </>
  );
}

function Facts({ theme }: { theme: Theme }) {
  const later = LATER[theme.id]!;
  const fix = week.fixes.find((f) => f.id === theme.id);
  return (
    <div className="facts">
      <Squares points={theme.times.map((at) => ({ at }))} from={week.recentFrom - 21 * DAY} to={week.recentFrom + 7 * DAY} recentFrom={week.recentFrom} label={`${theme.recent} reviews this week on ${theme.label}, usually ${number(theme.expected)}`} />
      <p><b>{theme.recent} this week.</b> The twelve weeks before averaged {number(theme.expected)}.</p>
      <p><b>What the developers wrote.</b> {later.length ? later.join(" ") : "Nothing in the changelog names it."}</p>
      {fix && <p><b>Did it work?</b> {ANSWER[fix.id]}</p>}
      {theme.id === "databas" && <p><b>One doesn't belong.</b> A five-star review asks for addresses to be saved in a database. SignalNote matches words, which is why it always shows you the messages.</p>}
      <p><Link to={example(theme.id)}>Read all {theme.recent}</Link></p>
    </div>
  );
}
