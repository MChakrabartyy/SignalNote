import { Copy } from "../ui.tsx";
import { Link, useTitle } from "../router.tsx";

export function Method() {
  useTitle("How it works");
  return (
    <article className="prose">
      <h1>How it works</h1>
      <p>A phrase has to pass two tests before SignalNote calls it a signal, and neither one involves AI.</p>
      <h2>1. Is it coming more often?</h2>
      <p>SignalNote counts the messages that use a phrase in the last 7 days and in the 84 days before. If nothing had changed, the last week would hold about one message in thirteen. An exact binomial test gives the chance of seeing this many or more.</p>
      <h2>2. Is it a bigger part of what people say?</h2>
      <p>In a busy week every word goes up. So the phrase also has to make up a larger share of all messages than before, by Fisher's exact test. The weaker of the two results counts.</p>
      <h2>3. Would chance alone have found something?</h2>
      <p>Check a hundred phrases and a few will look odd by luck. SignalNote adjusts its bar to how many it checked, using the Benjamini-Hochberg method, and ignores phrases that fewer than 5 people used. A signal from the last few days has an easier bar to stay on the list, so it doesn't blink on and off.</p>
      <h2>4. Which messages belong together?</h2>
      <p>It takes the strongest phrase, adds phrases that mostly appear in the same messages, sets those messages aside, and repeats. Each message lands in one signal at most. “Upgrade”, “upgraded” and “upgrading” count as one word. Words such as “update”, “bug” and “terrible” can't make a signal alone, because they say that people are unhappy and not what about.</p>

      <h2>How often is it wrong?</h2>
      <p>To find out, take the 1,560 K-9 Mail reviews and shuffle their dates. Now nothing really changes from week to week, so every alarm is false. Over 400 days and 5 shuffles:</p>
      <div className="scroll">
        <table>
          <thead><tr><th scope="col">Rule</th><th scope="col">Days with a false alarm</th><th scope="col">Days with an alarm, real dates</th></tr></thead>
          <tbody>
            <tr><th scope="row">SignalNote</th><td>6.9%</td><td>11.5%</td></tr>
            <tr><th scope="row">“At least 5, and twice the usual”</th><td>22.8%</td><td>26.8%</td></tr>
          </tbody>
        </table>
      </div>
      <p>The second rule is what SignalNote's first version did, applied here to phrases over the same week. This is one app's reviews, so expect other numbers on yours. Some of what's left is vague: around the same release it also raises “Messages” and “Clear”, which are common words in an email app.</p>

      <h2>What it can't do</h2>
      <ul>
        <li>It can't tell you why something broke. It shows who said what, and when it began.</li>
        <li>It needs at least two weeks and 20 messages of history, and works better with twelve weeks.</li>
        <li>It groups messages by their words. Two people who describe one bug differently can end up apart, and a message that only shares the word can slip in.</li>
        <li>It works best in English.</li>
        <li>It sends no alerts. You open it, or your assistant asks it.</li>
      </ul>

      <h2>Did the fix work?</h2>
      <p>SignalNote compares messages about the theme before and after the date you give, for up to 56 days. It says messages fell only when the 95% range for the change in pace stays below one and the share of all messages fell too. Otherwise it says it isn't clear yet. A fall after a fix doesn't prove the fix caused it.</p>

      <h2>The example data</h2>
      <p>The reviews come from <a href="https://github.com/sealuzh/user_quality" rel="noreferrer" target="_blank">Android Apps and User Feedback</a>, a research dataset by Giovanni Grano and colleagues at the University of Zurich. It has no reviewer names. Release dates and changelog lines come from the <a href="https://github.com/k9mail/k-9" rel="noreferrer" target="_blank">K-9 Mail repository</a>. SignalNote has no connection to either.</p>

      <h2>What is stored</h2>
      <p>Each workspace has its own database. Email addresses, phone numbers, links and code are removed from messages as they come in, but names people type into their text stay, so treat a workspace as you would your help desk. Download or delete everything in Settings. Unused workspaces are deleted after 90 days.</p>
    </article>
  );
}

const origin = location.origin;
const Code = ({ children }: { children: string }) => <div className="code"><pre tabIndex={0}><code>{children}</code></pre><Copy text={children}>Copy</Copy></div>;

export function Developers() {
  useTitle("Developers");
  return (
    <article className="prose">
      <h1>API and MCP</h1>
      <p>Make a key in <Link to="/app/settings">Settings</Link> and use it in place of YOUR_KEY.</p>

      <h2>Connect an assistant</h2>
      <p>For Claude Code, run this once:</p>
      <Code>{`claude mcp add --transport http signalnote ${origin}/mcp --header "Authorization: Bearer YOUR_KEY"`}</Code>
      <p>Other assistants need the same address and an Authorization header. Ones that only accept sign-in with OAuth can't connect yet.</p>
      <p>Then ask something like “What's new in our feedback this week? Save a brief for the biggest one.” The assistant runs on your own plan.</p>
      <div className="scroll">
        <table>
          <thead><tr><th scope="col">Tool</th><th scope="col">What it does</th></tr></thead>
          <tbody>
            <tr><th scope="row"><code>list_signals</code></th><td>Themes that rose in a week, with counts</td></tr>
            <tr><th scope="row"><code>get_signal</code></th><td>The messages behind one theme</td></tr>
            <tr><th scope="row"><code>search_messages</code></th><td>Messages containing every word</td></tr>
            <tr><th scope="row"><code>add_messages</code></th><td>Adds up to 100 messages</td></tr>
            <tr><th scope="row"><code>save_brief</code></th><td>Saves a brief after checking its quotes. It is refused if no quote is real</td></tr>
            <tr><th scope="row"><code>check_fixes</code></th><td>Whether messages fell after each fix</td></tr>
          </tbody>
        </table>
      </div>

      <h2>Send messages from your code</h2>
      <Code>{`curl ${origin}/api/v1/messages \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"messages":[{
    "text": "Stuck on the loading screen since yesterday",
    "at": "2026-12-24T09:30:00Z",
    "source": "Help desk",
    "ref": "ticket-1042",
    "rating": 2
  }]}'`}</Code>
      <p>Only <code>text</code> and <code>at</code> are required. With a <code>ref</code>, sending the same message again changes nothing. Up to 500 messages fit in one request.</p>

      <h2>Every address</h2>
      <div className="scroll">
        <table>
          <thead><tr><th scope="col">Request</th><th scope="col">Answer</th></tr></thead>
          <tbody>
            {[
              ["GET /api/v1/overview", "Signals, counts, releases and fixes. Add ?as_of=2026-12-24 for the week ending that day"],
              ["GET /api/v1/signals/{id}", "One signal with all its messages. Also takes as_of"],
              ["GET /api/v1/messages", "Search with q and limit. For the next page, add after with the last message's id"],
              ["POST /api/v1/messages", "Add messages"],
              ["POST /api/v1/releases", "Mark a release: name, at"],
              ["POST /api/v1/decisions", "Log a fix: signal_id, as_of, note, fixed_on"],
              ["POST /api/v1/briefs", "Save a brief: signal_id, as_of, written_by, draft"],
              ["GET /api/v1/sources", "Where messages came from, and how full the workspace is"],
              ["GET /api/v1/export", "Everything, as JSON"],
            ].map(([request, what]) => <tr key={request}><th scope="row"><code>{request}</code></th><td>{what}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h2>Limits</h2>
      <p>A workspace holds 5,000 messages. One network can add 6,000 messages a day and make 60 changes a minute. Everyone together can add 20,000 a day, because the site runs on a free plan. Errors look like <code>{`{"error":{"code":"…","message":"…"}}`}</code>, and a 429 answer says in Retry-After how many seconds to wait.</p>
    </article>
  );
}
