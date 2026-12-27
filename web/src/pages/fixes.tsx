import type { Client } from "../client.ts";
import { Link, useTitle } from "../router.tsx";
import { Failed, FixResult, longDate, useLoad } from "../ui.tsx";

/** The example's last day, so its fixes have time to show a result. */
const LAST = "2017-03-14";

export function Fixes({ client }: { client: Client }) {
  useTitle("Fixes");
  const { data, error, reload } = useLoad(() => client.overview(client.base === "/example" ? LAST : undefined), `${client.base} fixes`);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <p className="loading">Reading messages…</p>;
  return (
    <>
      <header className="page-head">
        <h1>Fixes</h1>
        <p>Did the messages stop? They count as fallen when they come less often and also make up a smaller share of everything, because all feedback dies down after a bad week.</p>
      </header>
      {data.decisions.length === 0 && <div className="empty"><p>No fixes yet. Open a signal and log one there.</p><Link className="button" to={client.base}>See signals</Link></div>}
      <ul className="fixes">
        {data.decisions.map((d) => (
          <li key={d.id}>
            <h2><Link to={`${client.base}/signals/${encodeURIComponent(d.signalId)}?week=${d.asOf}`}>{d.label}</Link></h2>
            <p>{d.note}</p>
            <p className="meta">Out {longDate(d.fixedAt)}</p>
            <FixResult outcome={d.outcome} />
            <button onClick={() => void client.removeDecision(d.id).then(reload)}>Remove</button>
          </li>
        ))}
      </ul>
    </>
  );
}
