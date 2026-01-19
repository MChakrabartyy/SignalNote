# SignalNote

AI-powered feedback analysis agent that aggregates noisy product feedback, detects meaningful volume changes, and generates decision-ready narratives with evidence so PMs can act quickly.

**Cloudflare PM Intern Assignment**

## Key Insight

PMs are drowning in scattered feedback. SignalNote doesn't just aggregate—it tells you **what changed**, **why it matters now**, and **what decision this forces**.

## Cloudflare Products Used

| Product | Purpose | Justification |
|---------|---------|---------------|
| **Workers** | Host API + serve UI | Serverless, instant deploy, single entry point |
| **D1** | Store feedback & narratives | Relational queries needed (joins, time ranges, aggregations) |
| **KV** | Store baselines & config | Fast reads for detection thresholds, eventually consistent is fine |
| **Workers AI** | Generate narratives | Native integration, no API keys, low latency |

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Cloudflare Workers                           │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │                   src/index.ts                            │ │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────────┐  │ │
│  │  │ GET /   │  │POST/api │  │POST/api │  │ GET/api     │  │ │
│  │  │  (UI)   │  │/feedback│  │/detect  │  │ /narratives │  │ │
│  │  └────┬────┘  └────┬────┘  └────┬────┘  └──────┬──────┘  │ │
│  └───────┼────────────┼───────────┼───────────────┼─────────┘ │
│          │            │           │               │            │
│  ┌───────▼────────────▼───────────▼───────────────▼─────────┐ │
│  │                    Bindings Layer                         │ │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────────────────────┐   │ │
│  │  │   D1    │  │   KV    │  │      Workers AI         │   │ │
│  │  │Database │  │ Store   │  │ (@cf/meta/llama-3.1-8b) │   │ │
│  │  └─────────┘  └─────────┘  └─────────────────────────┘   │ │
│  └───────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

## Quick Start

### 1. Install Dependencies

```bash
cd signalnote
npm install
```

### 2. Create Cloudflare Resources

```bash
# Create D1 database
npx wrangler d1 create signalnote-db
# Copy the database_id to wrangler.toml

# Create KV namespace
npx wrangler kv:namespace create SIGNALNOTE_KV
# Copy the id to wrangler.toml
```

### 3. Update wrangler.toml

Replace `YOUR_D1_DATABASE_ID` and `YOUR_KV_NAMESPACE_ID` with the actual IDs from step 2.

### 4. Run Migrations

```bash
# For local development
npx wrangler d1 execute signalnote-db --local --file=migrations/0001_init.sql

# For production
npx wrangler d1 execute signalnote-db --file=migrations/0001_init.sql
```

### 5. Local Development

```bash
npx wrangler dev
```

Visit `http://localhost:8787`

### 6. Deploy

```bash
npx wrangler deploy
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | UI page |
| `/api/health` | GET | Health check with binding status |
| `/api/seed` | POST | Seed mock data (65 feedback items) |
| `/api/feedback` | POST | Ingest single feedback item |
| `/api/detect` | POST | Run detection + generate narratives |
| `/api/narratives` | GET | List narratives with evidence |

### Example: Ingest Feedback

```bash
curl -X POST https://signalnote.YOUR_SUBDOMAIN.workers.dev/api/feedback \
  -H "Content-Type: application/json" \
  -d '{"source": "support", "product_area": "billing", "text": "I was charged twice!"}'
```

## How It Works

### 1. Data Ingestion
Feedback items are ingested via `/api/feedback` or seeded with mock data via `/api/seed`. Each item has:
- `source`: support, discord, github, twitter, email
- `product_area`: onboarding, billing, security, performance
- `text`: The actual feedback content

### 2. Change Detection
When `/api/detect` is called:
1. For each product area, count feedback in the last 24 hours
2. Compare to the 7-day average (baseline)
3. If count >= 5 AND ratio >= 2x baseline, it's a "spike"
4. Thresholds are configurable in KV (`config:thresholds`)

### 3. Narrative Generation
For detected changes:
1. Gather evidence (feedback items from the spike)
2. Send to Workers AI (Llama 3.1 8B) with a structured prompt
3. AI returns JSON with: what_changed, why_now, who_impacted, possible_causes, decision, confidence
4. Store in D1 with linked evidence

### 4. UI Display
The UI shows:
- Confidence-coded badges (high=red, medium=yellow, low=blue)
- Metrics (24h count, 7d avg, spike ratio)
- Expandable evidence section
- Actionable decision recommendation

## Database Schema

```sql
-- Feedback items from various sources
CREATE TABLE feedback (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    product_area TEXT NOT NULL,
    text TEXT NOT NULL,
    sentiment TEXT,
    created_at TEXT NOT NULL
);

-- Generated narratives
CREATE TABLE narratives (
    id TEXT PRIMARY KEY,
    product_area TEXT NOT NULL,
    window_start TEXT NOT NULL,
    window_end TEXT NOT NULL,
    change_type TEXT NOT NULL,
    narrative_json TEXT NOT NULL,
    narrative_text TEXT NOT NULL,
    confidence TEXT NOT NULL,
    metrics_json TEXT,
    created_at TEXT NOT NULL
);

-- Link narratives to evidence
CREATE TABLE narrative_evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    narrative_id TEXT NOT NULL,
    feedback_id TEXT NOT NULL
);
```

## Mock Data

The seed endpoint creates 65 feedback items distributed as:

| Product Area | Days 1-6 | Day 7 (spike) | Total |
|--------------|----------|---------------|-------|
| billing | 8 | 15 | 23 |
| onboarding | 10 | 2 | 12 |
| security | 12 | 3 | 15 |
| performance | 12 | 3 | 15 |

This ensures billing will be detected as a spike (15 items in 24h vs ~1.3/day baseline).

## Friction Log

See [FRICTION_LOG.md](./FRICTION_LOG.md) for detailed notes on issues encountered during development.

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

## File Structure

```
signalnote/
├── src/
│   └── index.ts          # Main Worker (all routes + UI)
├── migrations/
│   └── 0001_init.sql     # D1 schema
├── wrangler.toml         # Bindings config
├── package.json
├── tsconfig.json
├── README.md             # This file
└── FRICTION_LOG.md       # Development friction notes
```

## License

MIT
