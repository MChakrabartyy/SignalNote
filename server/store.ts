import type { Message } from "../core/text.ts";
import type { Store } from "../core/workspace.ts";

export interface KeyRow { id: string; name: string; hash: string; kind: "owner" | "api"; created: number }

/** One workspace's own SQLite database, inside its Durable Object. */
export class SqlStore implements Store {
  readonly #sql: SqlStorage;
  /** Kept between requests while the object is awake. Parsing and counting words is the slow part. */
  #cached: Message[] | undefined;
  constructor(sql: SqlStorage) {
    this.#sql = sql;
  }

  static create(sql: SqlStorage) {
    // WITHOUT ROWID makes each message one row written, which is what the free plan counts.
    sql.exec(`
      CREATE TABLE messages (id TEXT PRIMARY KEY, source TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, rating REAL, url TEXT) WITHOUT ROWID;
      CREATE TABLE records (kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
      CREATE TABLE keys (id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL, kind TEXT NOT NULL, created INTEGER NOT NULL) WITHOUT ROWID;
    `);
  }

  messages(): Message[] {
    return (this.#cached ??= this.#sql.exec<Message & Record<string, SqlStorageValue>>("SELECT id, source, text, at, rating, url FROM messages").toArray());
  }
  addMessages(messages: Message[]) {
    for (const m of messages) this.#sql.exec("INSERT OR IGNORE INTO messages VALUES (?, ?, ?, ?, ?, ?)", m.id, m.source, m.text, m.at, m.rating, m.url);
    if (this.#cached) this.#cached = [...this.#cached, ...messages];
  }
  removeMessages(source: string) {
    this.#sql.exec("DELETE FROM messages WHERE source = ?", source);
    this.#cached = undefined;
  }

  list(kind: string) {
    return this.#sql.exec<{ body: string }>("SELECT body FROM records WHERE kind = ?", kind).toArray().map((row) => JSON.parse(row.body));
  }
  put(kind: string, record: { id: string }) {
    this.#sql.exec("INSERT OR REPLACE INTO records VALUES (?, ?, ?)", kind, record.id, JSON.stringify(record));
  }
  remove(kind: string, id: string) {
    this.#sql.exec("DELETE FROM records WHERE kind = ? AND id = ?", kind, id);
  }

  keys = () => this.#sql.exec<KeyRow & Record<string, SqlStorageValue>>("SELECT * FROM keys ORDER BY created").toArray();
  addKey(key: KeyRow) {
    this.#sql.exec("INSERT INTO keys VALUES (?, ?, ?, ?, ?)", key.id, key.name, key.hash, key.kind, key.created);
  }
  removeKey = (id: string) => this.#sql.exec("DELETE FROM keys WHERE id = ? AND kind = 'api'", id).rowsWritten > 0;
}
