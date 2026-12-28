---
title: Workspace rules
layer: core
files: [core/workspace.ts, core/schemas.ts]
---
# Workspace rules

What a workspace can do, in plain TypeScript with no network or database: add messages, find signals, log fixes, save briefs, search and export.

It is given a `Store`. On the server that is SQLite, and in the [example](example.md) it is memory. That is why both behave the same, and why the tests don't need a server.

It asks [detection](detection.md) for signals, cleans new messages with [reading text](reading-text.md) and has [briefs](briefs.md) check every quote.

[Why the core has no I/O](decisions/one-core-two-places.md)

## How it fails

- **The same message arrives twice.** Its ID comes from its content, or from the caller's own reference, so it is stored once.
- **A batch doesn't fit in the 5,000 messages.** None of it is added.
- **A source is removed.** Quotes from its messages also leave saved briefs, so a brief never cites something that is gone.
- **New messages move a quote to another signal.** A saved brief is compared with its signal each time it is read, and leaves out what the signal no longer supports.
- **Many messages share one date.** Search continues after a message's ID, not its time, so none are skipped between pages.
