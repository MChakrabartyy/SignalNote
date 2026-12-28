import { useEffect, useState } from "react";
import type { Client } from "../client.ts";
import { useTitle } from "../router.tsx";
import { Failed, Field, MessageItem, plural, useLoad } from "../ui.tsx";

export function Messages({ client }: { client: Client }) {
  useTitle("Messages");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);
  // Search once typing pauses, so a workspace isn't asked for every letter.
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), client.base === "/app" ? 250 : 0);
    return () => clearTimeout(timer);
  }, [query, client]);
  const { data, error, reload } = useLoad(() => client.search(q, limit), `${client.base} ${limit} ${q}`);
  return (
    <>
      <header className="page-head"><h1>Messages</h1></header>
      <div className="search"><Field label="Search">{(id) => <input id={id} type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(50); }} placeholder="Every word has to match" />}</Field></div>
      {error ? <Failed error={error} retry={reload} /> : !data ? <p className="loading">Reading messages…</p> : (
        <>
          <p aria-live="polite" className="meta">{data.total ? plural(data.total, "message") : q ? `No message contains “${q}”.` : "No messages yet."}</p>
          <ul className="messages wide">{data.messages.map((m) => <MessageItem key={m.id} message={m} quotes={q.split(/\s+/).filter(Boolean)} />)}</ul>
          {data.total > data.messages.length && limit < 200 && <button onClick={() => setLimit(200)}>Show more</button>}
          {data.total > 200 && limit === 200 && <p className="meta">Showing the newest 200. Add a word to narrow it down.</p>}
        </>
      )}
    </>
  );
}
