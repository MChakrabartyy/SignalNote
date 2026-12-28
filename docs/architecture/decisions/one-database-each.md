---
title: One database each
layer: decision
---
# Each workspace has its own database

**Context.** Customer messages are private. Detection also needs more processor time than a free Worker gets.

**Choice.** Each [workspace](../workspace.md) is one Durable Object with its own SQLite database. The data and the work are in the same place.

**Rejected.** One shared database with a workspace column. One forgotten filter would show a customer somebody else's messages.

**Cost.** There is no way to ask a question across all workspaces, and a change to the tables has to happen in each one.
