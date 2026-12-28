import { useState, type FormEvent } from "react";
import { DAY } from "../../../core/detect.ts";
import { promptToPaste } from "../../../core/brief.ts";
import { dayOf, type Brief, type SignalDetail } from "../../../core/workspace.ts";
import { connection, PROVIDERS, readDraft, write, type Provider } from "../ai.ts";
import type { Client } from "../client.ts";
import { Link, useLocation, useTitle } from "../router.tsx";
import { Copy, Failed, Field, FixResult, longDate, MessageItem, number, plural, Problem, readDay, shortDate, Squares, useAction, useLoad } from "../ui.tsx";

export function SignalPage({ client, id }: { client: Client; id: string }) {
  const week = useLocation().searchParams.get("week") ?? undefined;
  const { data, error, reload } = useLoad(() => client.signal(id, week), `${client.base} ${id} ${week}`);
  useTitle(data?.signal.label ?? "Signal");
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <p className="loading">Reading messages…</p>;
  return <Detail key={`${id} ${data.asOf}`} client={client} data={data} reload={reload} />;
}

function Detail({ client, data, reload }: { client: Client; data: SignalDetail; reload: () => void }) {
  const { signal, messages, earlier, releases, brief } = data;
  const [active, setActive] = useState<string>();
  const [showEarlier, setShowEarlier] = useState(false);
  const { low, ratio } = signal.ratio;
  const before = releases.filter((r) => r.at <= signal.firstAt + DAY).at(-1);
  const gap = before ? Math.max(0, Math.round((signal.firstAt - before.at) / DAY)) : 0;
  const chartFrom = data.recentFrom - 28 * DAY;
  const unseen = earlier.filter((m) => m.at < chartFrom).length;
  const open = (id: string) => {
    if (earlier.some((m) => m.id === id)) setShowEarlier(true);
    setActive(undefined);
    requestAnimationFrame(() => setActive(id));
  };
  const quotesIn = (id: string) => brief?.claims.flatMap((c) => c.quotes).filter((q) => q.message_id === id).map((q) => q.quote) ?? [];

  return (
    <>
      <p className="back"><Link to={`${client.base}?week=${data.asOf}`}>← Week ending {readDay(data.asOf)}</Link></p>
      <header className="page-head">
        <h1>{signal.label}</h1>
        <p>
          {plural(signal.recent, "message")} this week. {signal.earlier ? `The usual pace is ${number(signal.expected)} a week` : `None in the ${number((data.recentFrom - data.usualFrom) / DAY)} days before`}
          {ratio === null ? "." : `, so this is about ${number(ratio)} times that, and at least ${number(low)} times.`}
          {" "}The first came on {longDate(signal.firstAt)}{before && gap <= 14 ? `, ${gap ? `${plural(gap, "day")} after` : "the day of"} ${before.name}` : ""}.
        </p>
      </header>
      <Squares points={[...earlier, ...messages]} from={chartFrom} to={data.recentFrom + 7 * DAY} recentFrom={data.recentFrom} releases={releases} pick={open} label={`Messages on this theme by day from ${longDate(chartFrom)}. Use the arrow keys to move between them.`} />
      <p className="hint">Each square is one message. Pick one to read it.{unseen > 0 && ` ${plural(unseen, "older message")} came before ${shortDate(chartFrom)}.`}</p>

      <div className="columns">
        <section aria-labelledby="messages">
          <h2 id="messages">The messages</h2>
          <ul className="messages">{messages.map((m) => <MessageItem key={m.id} message={m} terms={signal.terms} quotes={quotesIn(m.id)} active={active === m.id} />)}</ul>
          {earlier.length > 0 && (showEarlier
            ? <><h3>Before this week</h3><ul className="messages">{earlier.toSorted((a, b) => b.at - a.at).map((m) => <MessageItem key={m.id} message={m} terms={signal.terms} active={active === m.id} />)}</ul></>
            : <button onClick={() => setShowEarlier(true)}>Show {plural(earlier.length, "earlier message")}</button>)}
        </section>
        <div>
          <section aria-labelledby="brief" className="brief">
            <h2 id="brief">Brief</h2>
            {brief ? <BriefView brief={brief} data={data} show={open} remove={() => client.removeBrief(brief.id).then(reload)} /> : <BriefForm client={client} data={data} done={reload} />}
          </section>
          <section aria-labelledby="fix">
            <h2 id="fix">Fix</h2>
            {data.decisions.map((d) => (
              <div key={d.id} className="fix"><p>{d.note}</p><p className="meta">Out {longDate(d.fixedAt)}</p><FixResult outcome={d.outcome} /></div>
            ))}
            <FixForm client={client} data={data} done={reload} />
          </section>
        </div>
      </div>
    </>
  );
}

function BriefView({ brief, data, show, remove }: { brief: Brief; data: SignalDetail; show: (id: string) => void; remove: () => void }) {
  const byId = new Map(data.messages.map((m) => [m.id, m]));
  return (
    <>
      <ol className="claims">
        {brief.claims.map((claim) => (
          <li key={claim.text}>
            <p>{claim.text}</p>
            {claim.quotes.map((q) => (
              <button key={q.message_id + q.quote} className="quote" onClick={() => show(q.message_id)}>
                <mark className="cited">{q.quote}</mark> <span>{byId.has(q.message_id) && shortDate(byId.get(q.message_id)!.at)}</span>
              </button>
            ))}
          </li>
        ))}
      </ol>
      <dl>
        <dt>What the messages don't show</dt><dd>{brief.cannot_tell}</dd>
        <dt>Suggested first step</dt><dd>{brief.next_step}</dd>
      </dl>
      {brief.dropped.length > 0 && (
        <details>
          <summary>{plural(brief.dropped.length, "claim")} removed</summary>
          <ul>{brief.dropped.map((d) => <li key={d.text}>{d.text} <em>{d.reason}</em></li>)}</ul>
        </details>
      )}
      <p className="hint">Written by {brief.writtenBy}. Every quote was found word for word in the message it cites. The wording around it is the assistant's.</p>
      <button onClick={remove}>Remove and write another</button>
    </>
  );
}

function BriefForm({ client, data, done }: { client: Client; data: SignalDetail; done: () => void }) {
  const [way, setWay] = useState<"paste" | "key">("paste");
  const [answer, setAnswer] = useState("");
  const [provider, setProvider] = useState<Provider>(connection.provider);
  const [key, setKey] = useState(connection.key);
  const [model, setModel] = useState(connection.model);
  const { busy, error, run, setError } = useAction();
  const save = async (draft: ReturnType<typeof readDraft>, by: string) => {
    await client.saveBrief({ signal_id: data.signal.id, as_of: data.asOf, written_by: by, draft });
    done();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (way === "paste") return run(() => save(readDraft(answer), "your assistant"));
    Object.assign(connection, { provider, key: key.trim(), model: model.trim() });
    return run(async () => save(await write(data.signal, data.messages), connection.model));
  };
  const chosen = PROVIDERS[provider];
  return (
    <form onSubmit={submit}>
      <p>Have your own AI assistant sum up these messages. SignalNote checks every quote and removes any claim it can't find in the messages.</p>
      <div className="switch" role="group" aria-label="How to ask">
        <button type="button" aria-pressed={way === "paste"} onClick={() => { setWay("paste"); setError(undefined); }}>Copy and paste</button>
        <button type="button" aria-pressed={way === "key"} onClick={() => { setWay("key"); setError(undefined); }}>Use an API key</button>
      </div>
      {way === "paste" ? (
        <>
          <p className="step"><Copy text={() => promptToPaste(data.signal, data.messages)}>Copy the prompt</Copy> Paste it into ChatGPT, Claude or any other assistant.</p>
          <Field label="Paste its answer here">{(id) => <textarea id={id} rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} required />}</Field>
        </>
      ) : (
        <>
          <Field label="Assistant">
            {(id) => (
              <select id={id} value={provider} onChange={(e) => { const next = e.target.value as Provider; setProvider(next); setModel(PROVIDERS[next].model); setKey(""); }}>
                {Object.entries(PROVIDERS).map(([value, p]) => <option key={value} value={value}>{p.name} ({p.company})</option>)}
              </select>
            )}
          </Field>
          <Field label="API key" hint={<>Goes straight from this browser to {chosen.company}, and is forgotten when you close the tab. {chosen.company} bills your account. <a href={chosen.keys} target="_blank" rel="noreferrer">Get a key</a></>}>
            {(id) => <input id={id} type="password" autoComplete="off" spellCheck={false} placeholder={chosen.hint} value={key} onChange={(e) => setKey(e.target.value)} required />}
          </Field>
          <Field label="Model">{(id) => <input id={id} value={model} spellCheck={false} onChange={(e) => setModel(e.target.value)} required maxLength={60} />}</Field>
        </>
      )}
      <Problem>{error}</Problem>
      <button className="primary" disabled={busy}>{busy ? (way === "key" ? `Waiting for ${chosen.name}…` : "Checking…") : way === "key" ? "Write the brief" : "Check and save"}</button>
    </form>
  );
}

function FixForm({ client, data, done }: { client: Client; data: SignalDetail; done: () => void }) {
  const earliest = dayOf(Math.floor(data.signal.firstAt / DAY) * DAY + DAY);
  const [note, setNote] = useState("");
  const [on, setOn] = useState(data.asOf > earliest ? data.asOf : earliest);
  const { busy, error, run } = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await client.decide({ signal_id: data.signal.id, as_of: data.asOf, note, fixed_on: on });
          setNote("");
          done();
        });
      }}
    >
      <p>Log the fix once it's out. SignalNote then checks whether these messages stop.</p>
      <Field label="What changed">{(id) => <input id={id} value={note} onChange={(e) => setNote(e.target.value)} required maxLength={500} />}</Field>
      <Field label="Out since">{(id) => <input id={id} type="date" value={on} min={earliest} onChange={(e) => setOn(e.target.value)} required />}</Field>
      <Problem>{error}</Problem>
      <button disabled={busy}>Log the fix</button>
    </form>
  );
}
