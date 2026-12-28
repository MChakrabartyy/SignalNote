---
title: Workspace
layer: server
files: [server/worker.ts, server/store.ts]
---
# Workspace

One Durable Object for each workspace, called `Room` in the code. It holds that workspace's own SQLite database and does all of its work.

It checks the key's hash, then hands the request to the [REST API](rest-api.md) or the [MCP server](mcp-server.md). Both use the [workspace rules](workspace-rules.md) on top of the database in `store.ts`. Messages it doesn't have yet are counted against the daily [limits](limits.md) before they are stored.

| Table | Holds |
| --- | --- |
| `messages` | Cleaned text, date, source, stars, link |
| `records` | Releases, fixes, briefs and followed repositories, as JSON |
| `keys` | A hash of each key, its name and its kind |

[Why each workspace has its own database](decisions/one-database-each.md)

## How it fails

- **Nobody opens it for 90 days.** It deletes itself, and the key stops working.
- **It is put to sleep.** Only the cached messages are lost. The next request reads them again.
- **The main key is lost.** There is no account and no email address, so nobody can recover it.
