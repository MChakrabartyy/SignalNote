import { useState } from "react";
import { remote } from "../client.ts";
import { go, Link, useTitle } from "../router.tsx";
import { Copy, Field, Problem, useAction } from "../ui.tsx";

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
  );
}
