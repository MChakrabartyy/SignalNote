---
title: Entrance
layer: edge
files: [server/worker.ts, server/keys.ts, wrangler.jsonc]
---
# Entrance

The Cloudflare Worker. It decides whether a request may come in and which workspace it is for, and leaves the work to others. A free Worker gets 10 ms of processor time, so it does almost nothing itself.

In order, it:

1. refuses obvious floods with Cloudflare's own approximate limiter;
2. refuses a change made with a cookie unless it came from this site;
3. reads the workspace's ID out of the key;
4. asks the [limits](limits.md) for an exact count;
5. passes the request to that [workspace](workspace.md).

The [website](website.md) calls it with a cookie, and scripts call it with a key in the `Authorization` header.

## How it fails

- **The key has the wrong shape.** Refused here, without touching storage.
- **The key has the right shape but opens nothing.** The workspace refuses it. The answer is the same whether the workspace never existed or the secret is wrong.
