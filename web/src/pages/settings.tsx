import { useState } from "react";
import { DAY } from "../../../core/detect.ts";
import { dayOf } from "../../../core/workspace.ts";
import { remote } from "../client.ts";
import { githubIssues } from "../import.ts";
import { go, Link, useTitle } from "../router.tsx";
import { Copy, Failed, Field, longDate, plural, Problem, today, useAction, useLoad } from "../ui.tsx";
import { send } from "./add.tsx";

export function Settings() {
  useTitle("Settings");
  return (
    <>
      <header className="page-head"><h1>Settings</h1></header>
      <div className="settings"><Sources /><Releases /><Keys /><Leave /></div>
    </>
  );
}

function Sources() {
  const { data, error, reload } = useLoad(remote.sources, "sources");
  const { busy, error: problem, run } = useAction();
  const [note, setNote] = useState("");
  if (error) return <section><h2>Sources</h2><Failed error={error} retry={reload} /></section>;
  return (
    <section>
      <h2>Sources</h2>
      {data && <p className="meta">{plural(data.total, "message")} of {data.limit.toLocaleString("en")} used</p>}
      <ul className="rows">
        {data?.sources.map((s) => {
          const repo = data.repos.find((r) => `GitHub ${r.repo}` === s.source);
          return (
            <li key={s.source}>
              <div><strong>{s.source}</strong><p className="meta">{plural(s.count, "message")}, newest {longDate(s.last)}</p></div>
              {repo && (
                <button disabled={busy} onClick={() => void run(async () => {
                  const { messages } = await githubIssues(repo.repo, dayOf(s.last - DAY));
                  const result = messages.length ? await send(messages, () => undefined) : { added: 0 };
                  setNote(result.added ? `${plural(result.added, "new issue")} added from ${repo.repo}.` : `No new issues in ${repo.repo}.`);
                  reload();
                })}>Check for new issues</button>
              )}
              <button disabled={busy} onClick={() => confirm(`Remove all ${s.count} messages from ${s.source}?`) && void run(async () => { await remote.removeSource(s.source); reload(); })}>Remove</button>
            </li>
          );
        })}
      </ul>
      {note && <p role="status">{note}</p>}
      <Problem>{problem}</Problem>
      <Link className="button" to="/app/add">Add messages</Link>
    </section>
  );
}

function Releases() {
  const { data, reload } = useLoad(() => remote.overview(), "releases");
  const [name, setName] = useState("");
  const [on, setOn] = useState(today());
  const { busy, error, run } = useAction();
  return (
    <section>
      <h2>Releases</h2>
      <p>Mark when you shipped, and each signal shows what went out just before it.</p>
      <ul className="rows">
        {data?.releases.toReversed().map((r) => (
          <li key={r.id}><div><strong>{r.name}</strong><p className="meta">{longDate(r.at)}</p></div><button onClick={() => void run(async () => { await remote.removeRelease(r.id); reload(); })}>Remove</button></li>
        ))}
      </ul>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(async () => { await remote.addRelease({ name: name.trim(), at: Date.parse(`${on}T12:00:00Z`) }); setName(""); reload(); }); }}>
        <Field label="Name">{(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="2.4.0" maxLength={60} required />}</Field>
        <Field label="Date">{(id) => <input id={id} type="date" value={on} max={today()} onChange={(e) => setOn(e.target.value)} required />}</Field>
        <button disabled={busy}>Add release</button>
      </form>
      <Problem>{error}</Problem>
    </section>
  );
}

function Keys() {
  const { data, error, reload } = useLoad(remote.keys, "keys");
  const [name, setName] = useState("");
  const [made, setMade] = useState<string>();
  const { busy, error: problem, run } = useAction();
  return (
    <section>
      <h2>Keys for the API and MCP</h2>
      <p>Each one can read and add messages, but can't delete the workspace or make more keys. <Link to="/developers">How to use them</Link></p>
      <Problem>{error?.message}</Problem>
      <ul className="rows">
        {data?.keys.map((k) => (
          <li key={k.id}><div><strong>{k.name}</strong><p className="meta">Made {longDate(k.created)}</p></div><button onClick={() => confirm(`Remove “${k.name}”? Anything using it stops working.`) && void run(async () => { await remote.removeKey(k.id); reload(); })}>Remove</button></li>
        ))}
      </ul>
      {made && <div className="done"><p>Copy it now. It won't be shown again.</p><code className="key">{made}</code><Copy text={made}>Copy key</Copy></div>}
      <form className="inline" onSubmit={(e) => { e.preventDefault(); void run(async () => { setMade((await remote.newKey(name)).key); setName(""); reload(); }); }}>
        <Field label="What it's for">{(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} placeholder="Help desk" maxLength={60} required />}</Field>
        <button disabled={busy}>Make a key</button>
      </form>
      <Problem>{problem}</Problem>
    </section>
  );
}

function Leave() {
  const { error, run } = useAction();
  return (
    <section>
      <h2>Your data</h2>
      <p>A workspace nobody opens for 90 days is deleted, with everything in it.</p>
      <div className="actions">
        <a className="button" href="/api/v1/export" download="signalnote.json">Download everything</a>
        <button onClick={() => void run(async () => { await remote.leave(); go("/"); })}>Sign out of this browser</button>
        <button className="danger" onClick={() => confirm("Delete this workspace and every message in it? This can't be undone.") && void run(async () => { await remote.destroy(); await remote.leave(); go("/"); })}>Delete workspace</button>
      </div>
      <p className="hint">Signing out needs your workspace key to get back in. Make sure you've saved it.</p>
      <Problem>{error}</Problem>
    </section>
  );
}
