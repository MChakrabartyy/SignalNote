import { useState } from "react";
import { remote } from "../client.ts";
import { go, Link, useTitle } from "../router.tsx";
import week from "../home-week.json";
import { DAY } from "../../../core/detect.ts";
import { Copy, Field, number, Problem, Squares, useAction } from "../ui.tsx";

export function Start({ entered }: { entered: () => void }) {
  useTitle("Start a workspace");
  const [made, setMade] = useState<string>();
  const [key, setKey] = useState("");
  const create = useAction();
  const enter = useAction();
  if (made) {
    return (
      <div className="narrow">
        <h1>Save your key</h1>
        <p>This key is the only way back into your workspace from another browser. There is no email or password to recover it with.</p>
        <code className="key">{made}</code>
        <div className="actions"><Copy text={made}>Copy key</Copy><button className="primary" onClick={() => { entered(); go("/app/add"); }}>I've saved it</button></div>
      </div>
    );
  }
  return (
    <div className="start">
      <div className="narrow">
        <h1>Start a workspace</h1>
        <p>Free, with no account. You get a key instead of a password, and nobody else can open what you add.</p>
        <Problem>{create.error}</Problem>
        <button className="primary" disabled={create.busy} onClick={() => void create.run(async () => setMade((await remote.create()).key))}>{create.busy ? "Making it…" : "Make my workspace"}</button>
        <h2>Already have a key?</h2>
        <form onSubmit={(e) => { e.preventDefault(); void enter.run(async () => { await remote.enter(key.trim()); entered(); go("/app"); }); }}>
          <Field label="Workspace key">{(id) => <input id={id} type="password" autoComplete="current-password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sn_..." required />}</Field>
          <Problem>{enter.error}</Problem>
          <button disabled={enter.busy}>Open workspace</button>
        </form>
        <p className="hint">Only looking? <Link to="/example">Try the example</Link>, which needs nothing.</p>
      </div>
      <div className="preview">
        <h2>What you can bring</h2>
        <dl>
          <dt>GitHub issues</dt><dd>Type the name of a public repository.</dd>
          <dt>CSV file</dt><dd>One row per review or ticket, with a text and a date column. Titles and star ratings are read too.</dd>
          <dt>API or MCP</dt><dd>Send new messages from your own code or assistant.</dd>
        </dl>
        <h2>What you get back</h2>
        <p>This is the K-9 Mail example, week ending 7 January 2017.</p>
        <ul className="signals">
          {week.themes.map((t) => (
            <li key={t.id}><Link to={`/example/signals/${t.id}?week=${week.day}`}>
              <span className="signal-name">{t.label}</span>
              <span className="signal-count"><b>{t.recent}</b> this week, usually {number(t.expected)}</span>
              <Squares points={t.times.map((at) => ({ at }))} from={week.recentFrom - 14 * DAY} to={week.recentFrom + 7 * DAY} recentFrom={week.recentFrom} label={`${t.recent} messages this week`} />
            </Link></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
