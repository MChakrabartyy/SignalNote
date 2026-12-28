---
title: One core, two places
layer: decision
---
# One core runs in two places

**Context.** The [example](../example.md) should show the real product, and visitors shouldn't use up the server to try it.

**Choice.** The [workspace rules](../workspace-rules.md) do no I/O, so the browser and the server run the same code.

**Rejected.** A demo account on the server, which strangers could fill or empty. Saved screenshots, which prove nothing.

**Cost.** The detection code is part of what the browser downloads.
