import { example, EXAMPLE_DAY } from "../client.ts";
import { Link, useTitle } from "../router.tsx";
import { number, useLoad } from "../ui.tsx";
import { Row } from "./signals.tsx";

export function Home() {
  useTitle("SignalNote");
  const { data, error } = useLoad(() => example.overview(EXAMPLE_DAY), "home");
  return (
    <div className="home">
      <section className="hero">
        <h1>See which complaint is new this week</h1>
        <p>SignalNote reads your app reviews, support tickets or GitHub issues, finds what people mention more than they usually do, and shows you every message behind it.</p>
        <div className="actions"><Link className="button primary" to="/example">Try it on real reviews</Link><Link className="button" to="/app">Use your own</Link></div>
      </section>

      <section className="proof" aria-labelledby="proof">
        <h2 id="proof">K-9 Mail, first week of January 2017</h2>
        <p>The open source email app released version 5.200 on 26 December 2016. {data ? `In the week ending 7 January, its Google Play page got ${data.recentTotal} reviews instead of the usual ${number(data.volume.expected)}.` : ""} These are the themes SignalNote finds in them. Each square is one review.</p>
        {error ? <p className="problem">{error.message}</p> : <ul className="signals">{data?.signals.map((s) => <Row key={s.id} signal={s} base="/example" data={data} />) ?? <li className="loading">Reading 1,560 reviews…</li>}</ul>}
      </section>

      <section aria-labelledby="check">
        <h2 id="check">What the developers wrote afterwards</h2>
        <p>SignalNote only saw the reviews. K-9 Mail's own changelog says what was really going on.</p>
        <div className="scroll">
          <table>
            <thead><tr><th scope="col">Found in reviews</th><th scope="col">In the changelog</th></tr></thead>
            <tbody>
              <tr><th scope="row">Upgrading database</th><td>5.201: “Fixed crash during database upgrade”</td></tr>
              <tr><th scope="row">Mark all as read</th><td>5.200: “Ask for confirmation on ‘mark all as read’”<br />5.203: “Added setting for disabling ‘mark all as read’ confirmation dialog”</td></tr>
              <tr><th scope="row">Zooming</th><td>5.203: “Fixed bug with pinch to zoom gesture”</td></tr>
              <tr><th scope="row">Authentication failed</th><td>Nothing that names it</td></tr>
            </tbody>
          </table>
        </div>
        <p>The database reviews kept coming after 5.201, the release meant to fix them. <Link to="/example/signals/databas?week=2017-01-07">Read them</Link></p>
      </section>

      <section className="split" aria-label="What it does">
        <div>
          <h2>What it does</h2>
          <ul>
            <li>Compares the last 7 days with the 12 weeks before, and only speaks up when a rise is unlikely to be chance.</li>
            <li>Checks every quote in an AI summary against the real message, and removes claims it can't back up.</li>
            <li>Watches what happens after you log a fix, and tells you if the messages stopped.</li>
            <li>Works from Claude Code and other assistants over MCP, and from your own code over an API.</li>
          </ul>
        </div>
        <div>
          <h2>What it doesn't</h2>
          <ul>
            <li>It can't tell you why something broke. It shows who said what, and when it began.</li>
            <li>It needs a few weeks of messages before it knows what's normal for you.</li>
            <li>It groups messages by the words in them. Two people who describe one bug in different words can end up apart.</li>
            <li>It works best in English.</li>
            <li>It sends no alerts. You open it, or your assistant asks it.</li>
          </ul>
        </div>
      </section>

      <section aria-labelledby="ai">
        <h2 id="ai">AI is optional, and it's yours</h2>
        <p>Finding signals uses no AI. For a written brief, paste a prompt into the assistant you already use, or enter your own Claude or OpenAI key. The key goes from your browser to that company and never reaches SignalNote.</p>
        <p><Link to="/method">How it decides, and how often it's wrong</Link></p>
      </section>
    </div>
  );
}
