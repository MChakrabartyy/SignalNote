# SignalNote

SignalNote finds sudden changes in product feedback and turns each one into a decision a product manager can act on, with the evidence beside it.

It was first built for a **Cloudflare PM Intern Assignment**, on Workers, D1, KV and Workers AI. This version is a static page, so nobody can use the owner's AI allowance or database.

## Who pays for the AI

Each visitor enters their own Claude API key. Their browser sends the feedback and the key straight to Claude, and Claude bills them. The key stays in the page's memory until they reload or close it. SignalNote has no server, database or AI account behind it.

Without a key, the page still detects the spike and shows a sample explanation that is marked as a sample.

## How it works

1. The page loads 65 made-up messages, dated relative to now. Visitors can add their own, which stay in the page.
2. For each product area, it compares the last 24 hours with the daily average of the six days before. Five or more messages at twice the average or higher counts as a spike.
3. With a key, Claude (`claude-haiku-5-5`) explains each spike: what changed, why now, who is affected, likely causes, one decision and a confidence level.

| Product area | Six days before | Last 24 hours | Total |
|--------------|-----------------|---------------|-------|
| billing | 8 | 15 | 23 |
| onboarding | 10 | 2 | 12 |
| security | 13 | 2 | 15 |
| performance | 13 | 2 | 15 |

## Run it

```bash
npm install
npm run dev      # http://localhost:8787
npm test
npm run deploy
```

Don't add an AI, database or KV binding to `wrangler.toml`. Visitors would then be using your account, and a test fails if one appears.

## Files

```
public/index.html     The page
public/app.js         What the page does
public/signals.js     Sample feedback, detection and the Claude request
public/_headers       Lets the page connect to Claude and nowhere else
test/                 Tests
```

## Notes from the first version

The rest of this page, and [FRICTION_LOG.md](./FRICTION_LOG.md), describe the original build on D1, KV and Workers AI.

### Summary of Key Friction Points

1. **D1 Local vs Remote Sync**: Local D1 development requires separate migrations
2. **Workers AI Response Parsing**: Responses may be wrapped in markdown code blocks
3. **KV Type Inference**: TypeScript requires explicit generic types for KV.get()
4. **Binding Verification**: No built-in way to verify bindings at deploy time

## Product Insights

### Insight 1: D1 Migration Workflow Needs Streamlining

**Problem:** Running migrations requires separate commands for local and production, and there's no automatic sync. First-time developers often forget to run migrations in both environments, leading to confusing "table not found" errors.

**Suggestion:** Add a `wrangler d1 migrate` command that automatically detects environment (local vs remote) and applies pending migrations. Include a `--sync` flag to apply to both simultaneously.

---

### Insight 2: Workers AI Response Format Inconsistency

**Problem:** The Workers AI sometimes returns JSON wrapped in markdown code blocks (```json...```), sometimes plain JSON. This requires defensive parsing in every application that uses structured output.

**Suggestion:** Add a `response_format: "json"` option to the AI binding that guarantees clean JSON output, similar to OpenAI's JSON mode. This would eliminate boilerplate parsing code.

---

### Insight 3: KV + D1 Binding Setup Could Be More Guided

**Problem:** Setting up multiple bindings requires multiple CLI commands, manual ID copying, and wrangler.toml editing. Easy to miss a step or copy the wrong ID.

**Suggestion:** Add an interactive `wrangler init` mode that asks "Do you need a database? KV storage? AI?" and automatically creates resources and updates wrangler.toml.

---

### Insight 4: Local Development Type Safety Gap

**Problem:** TypeScript types for `Env` bindings are manually maintained. If wrangler.toml changes, the types can drift. No compile-time verification that bindings match.

**Suggestion:** Generate `Env` types automatically from wrangler.toml. A `wrangler types` command could output a TypeScript definition file that stays in sync with configuration.

---

### Insight 5: Dashboard Could Surface Binding Health

**Problem:** When a Worker fails due to a missing or misconfigured binding, you have to check logs. The dashboard doesn't show binding health or configuration status.

**Suggestion:** Add a "Bindings" tab in the Worker dashboard showing each binding's status, last accessed time, and configuration. Flag any bindings that haven't been used or appear misconfigured.

## License

MIT
