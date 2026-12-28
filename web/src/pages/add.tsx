import { useEffect, useMemo, useState } from "react";
import { DAY } from "../../../core/detect.ts";
import type { NewMessage } from "../../../core/schemas.ts";
import { remote, type Added } from "../client.ts";
import { batches, dateOrder, githubIssues, guessColumns, parseCsv, toMessages, type Columns, type DateOrder } from "../import.ts";
import { Link, useTitle } from "../router.tsx";
import { dayOf } from "../../../core/workspace.ts";
import { Field, longDate, plural, Problem, useAction } from "../ui.tsx";

/** Sends messages in parts the server accepts, and adds up the answers. */
export async function send(messages: NewMessage[], progress: (done: number) => void): Promise<Added> {
  const total: Added = { added: 0, already_here: 0, empty: 0 };
  let done = 0;
  for (const part of batches(messages)) {
    const result = await remote.add(part);
    total.added += result.added;
    total.already_here += result.already_here;
    total.empty += result.empty;
    progress((done += part.length));
  }
  return total;
}

function Result({ added }: { added: Added }) {
  return (
    <div className="done" role="status">
      <p>
        <strong>{plural(added.added, "message")} added.</strong>
        {added.already_here > 0 && ` ${plural(added.already_here, "was", "were")} already here.`}
        {added.empty > 0 && ` ${plural(added.empty, "was", "were")} empty.`}
      </p>
      <Link className="button primary" to="/app">See signals</Link>
    </div>
  );
}

export function Add() {
  useTitle("Add messages");
  return (
    <>
      <header className="page-head">
        <h1>Add messages</h1>
        <p>Bring at least three months if you can. Email addresses, phone numbers, links and code are taken out before anything is stored.</p>
      </header>
      <div className="add">
        <GitHub />
        <Csv />
        <section>
          <h2>From your own systems</h2>
          <p>Send new tickets as they arrive with the API, or let an AI assistant add them over MCP. Make a key in <Link to="/app/settings">Settings</Link>, then follow the <Link to="/developers">developer guide</Link>.</p>
        </section>
      </div>
    </>
  );
}

function GitHub() {
  const [repo, setRepo] = useState("");
  const [since, setSince] = useState(dayOf(Date.now() - 180 * DAY));
  const [state, setState] = useState<string>();
  const [result, setResult] = useState<{ added: Added; total: number; read: number }>();
  const { busy, error, run } = useAction();
  return (
    <section>
      <h2>Issues from GitHub</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setResult(undefined);
          void run(async () => {
            const name = repo.trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//, "").split("/").slice(0, 2).join("/").replace(/\.git$/, "");
            if (!/^[\w.-]+\/[\w.-]+$/.test(name)) throw new Error("Type a repository as owner/name.");
            setState("Reading issues from GitHub…");
            const found = await githubIssues(name, since);
            if (!found.messages.length) throw new Error(`${name} has no issues since ${longDate(Date.parse(since))}.`);
            const added = await send(found.messages, (n) => setState(`Adding ${n} of ${found.messages.length}…`));
            await remote.followRepo(name);
            setResult({ added, total: found.total, read: found.messages.length });
          });
        }}
      >
        <Field label="Public repository">{(id) => <input id={id} value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" spellCheck={false} autoCapitalize="none" required />}</Field>
        <Field label="Opened since">{(id) => <input id={id} type="date" value={since} max={dayOf(Date.now() - 21 * DAY)} onChange={(e) => setSince(e.target.value)} required />}</Field>
        <Problem>{error}</Problem>
        <button className="primary" disabled={busy}>{busy ? state : "Import issues"}</button>
      </form>
      {result && <><Result added={result.added} />{result.total > result.read && <p className="hint">GitHub only hands out the newest {result.read} of these {result.total} issues.</p>}</>}
    </section>
  );
}

const NONE = -1;

function Csv() {
  const [file, setFile] = useState<{ name: string; rows: string[][] }>();
  const [columns, setColumns] = useState<Columns>({ text: 0, title: NONE, date: NONE, rating: NONE });
  const [order, setOrder] = useState<DateOrder>();
  const [source, setSource] = useState("");
  const [state, setState] = useState("");
  const [result, setResult] = useState<Added>();
  const { busy, error, run, setError } = useAction();
  const [over, setOver] = useState(false);
  // A file dropped beside the box would otherwise open in the browser and lose the page.
  useEffect(() => {
    const stop = (event: DragEvent) => event.preventDefault();
    addEventListener("dragover", stop);
    addEventListener("drop", stop);
    return () => { removeEventListener("dragover", stop); removeEventListener("drop", stop); };
  }, []);
  const found = useMemo(() => (file && columns.date >= 0 ? dateOrder(file.rows, columns.date) : "not_slashed"), [file, columns.date]);
  const settled = found === "either" ? order : found === "not_slashed" ? "dmy" : found;
  const ready = useMemo(() => (file && settled && columns.date >= 0 ? toMessages(file.rows, columns, settled, source.trim() || "CSV") : undefined), [file, columns, settled, source]);

  const open = async (chosen: File | undefined) => {
    setResult(undefined);
    setFile(undefined);
    setOrder(undefined);
    setError(undefined);
    if (!chosen) return;
    if (!/\.(csv|tsv|txt)$/i.test(chosen.name)) return setError("That isn't a CSV file. Export the spreadsheet as CSV first.");
    if (chosen.size > 20_000_000) return setError("That file is over 20 MB. Export a shorter period.");
    const rows = parseCsv(await chosen.text());
    if (rows.length < 2) return setError("That file has no rows under its header.");
    setFile({ name: chosen.name, rows });
    setColumns(guessColumns(rows));
    setSource(chosen.name.replace(/\.\w+$/, "").slice(0, 60));
  };
  const pick = (label: string, key: keyof Columns, optional: boolean) => (
    <Field label={label}>
      {(id) => (
        <select id={id} value={columns[key]} onChange={(e) => setColumns({ ...columns, [key]: Number(e.target.value) })}>
          {(optional || columns[key] === NONE) && <option value={NONE}>{optional ? "None" : "Choose a column"}</option>}
          {file!.rows[0]!.map((name, i) => <option key={i} value={i}>{name || `Column ${i + 1}`}</option>)}
        </select>
      )}
    </Field>
  );
  const sample = ready?.messages[0];
  return (
    <section>
      <h2>A spreadsheet</h2>
      <p>Export reviews or tickets as a CSV file with one message in each row and a date.</p>
      <div
        className={over ? "drop over" : "drop"}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]); }}
      >
        <Field label="CSV file" hint={over ? "Let go to read this file" : file ? `${file.name}, ${plural(file.rows.length - 1, "row")}` : "Choose a file or drop it here. CSV or TSV, up to 20 MB."}>
          {(id) => <input id={id} type="file" accept=".csv,.tsv,.txt,text/csv" onChange={(e) => void open(e.target.files?.[0])} />}
        </Field>
      </div>
      {file && !result && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) void run(async () => setResult(await send(ready.messages, (n) => setState(`Adding ${n} of ${ready.messages.length}…`))));
          }}
        >
          <div className="pair">{pick("Message", "text", false)}{pick("Date", "date", false)}{pick("Title", "title", true)}{pick("Stars", "rating", true)}</div>
          {found === "either" && (
            <Field label={`Is ${file.rows[1]![columns.date]} day first or month first?`} hint="Nothing in this file settles it.">
              {(id) => (
                <select id={id} value={order ?? ""} onChange={(e) => setOrder(e.target.value as DateOrder)} required>
                  <option value="" disabled>Choose</option><option value="dmy">Day first</option><option value="mdy">Month first</option>
                </select>
              )}
            </Field>
          )}
          <Field label="Name for this source">{(id) => <input id={id} value={source} onChange={(e) => setSource(e.target.value)} maxLength={60} required />}</Field>
          {ready && (sample
            ? <p className="sample">First row: {longDate(Date.parse(sample.at))}{sample.rating ? `, ${sample.rating}★` : ""}. “{sample.text.slice(0, 160)}”</p>
            : <Problem>No row has both a message and a date that can be read. Check the two columns above.</Problem>)}
          {ready && ready.skipped > 0 && sample && <p className="hint">{plural(ready.skipped, "row")} will be left out, because the message is empty or the date can't be read.</p>}
          <Problem>{error}</Problem>
          <button className="primary" disabled={busy || !sample}>{busy ? state || "Adding…" : `Add ${plural(ready?.messages.length ?? 0, "message")}`}</button>
        </form>
      )}
      {!file && <Problem>{error}</Problem>}
      {result && <Result added={result} />}
    </section>
  );
}
