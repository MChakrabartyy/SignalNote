---
title: REST API
layer: server
files: [server/api.ts, core/schemas.ts, core/errors.ts]
---
# REST API

The routes under `/api/v1`, written with Hono. Each one checks its input against a schema, calls the [workspace rules](workspace-rules.md) and answers in JSON. The site's Developers page lists them.

There are two kinds of key. The main key can do everything. An API key can read and change the workspace's content, but it can't manage keys or delete the workspace.

## How it fails

- **The input is wrong.** A 400 names the field and what it should look like.
- **The body is too big.** Reading stops at 1.5 MB, whatever length the request claims.
- **Something unexpected breaks.** The caller gets a plain 500. The details go to the log only.
