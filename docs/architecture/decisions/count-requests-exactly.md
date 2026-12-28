---
title: Count requests exactly
layer: decision
---
# Requests are counted exactly

**Context.** Cloudflare's built-in limiter is fast but approximate. In another project on the same account it let 100 requests through where 30 were allowed.

**Choice.** It stays as a cheap first check at the [entrance](../entrance.md). An object for each network then keeps the exact count that the [limits](../limits.md) rely on.

**Rejected.** Saving every request in the database. The free plan counts rows written.

**Cost.** Each request that reaches storage uses two Durable Object requests instead of one.
