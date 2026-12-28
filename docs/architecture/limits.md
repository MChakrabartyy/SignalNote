---
title: Limits
layer: edge
files: [server/worker.ts, test/worker.test.ts]
---
# Limits

Two small Durable Objects count use, so that nobody can use up the free plan for everyone.

| Object | One for each | Counts | Limit |
| --- | --- | --- | --- |
| `Gate` | network | requests a minute | 180 reads, 60 changes |
| `Ledger` | site | new workspaces a day | 5 a network, 100 in all |
| `Ledger` | site | new messages a day | 6,000 a network, 20,000 in all |

The [entrance](entrance.md) asks the gate about every request that will reach storage. The [workspace](workspace.md) asks the ledger before it adds messages, and counts only the ones it doesn't have yet. A network is one IPv4 address or one IPv6 /64.

[Why Cloudflare's limiter isn't enough](decisions/count-requests-exactly.md)

## How it fails

- **A network is over its limit.** It gets a 429 with a `Retry-After` header. The Worker remembers the refusal for the rest of that minute, so most of a flood stops before it reaches the gate.
- **The gate restarts.** It saves its count every 20 requests, so it forgets fewer than 20.
- **The whole site reaches a daily limit.** New messages pause until midnight UTC. Reading still works.
