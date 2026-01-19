/**
 * SignalNote - AI-powered feedback analysis agent
 * Cloudflare PM Intern Assignment
 *
 * Uses: Workers, D1, KV, Workers AI
 */

export interface Env {
  DB: D1Database;
  KV: KVNamespace;
  AI: Ai;
}

// Type definitions
interface FeedbackItem {
  id: string;
  source: string;
  product_area: string;
  text: string;
  sentiment: string | null;
  created_at: string;
}

interface NarrativeData {
  what_changed: string;
  why_now: string;
  who_impacted: string;
  possible_causes: string[];
  decision: string;
  confidence: string;
}

interface DetectionMetrics {
  count_24h: number;
  avg_7d_daily: number;
  spike_ratio: number;
}

interface DetectionResult {
  detected: boolean;
  change_type: string | null;
  metrics: DetectionMetrics;
  evidence_ids: string[];
}

interface Thresholds {
  spike_multiplier: number;
  min_spike_count: number;
}

// AI Prompts
const NARRATIVE_SYSTEM_PROMPT = `You are a product analytics AI that generates actionable insights for product managers.

You will receive:
1. A product area where feedback volume has spiked
2. Metrics showing the change magnitude
3. Sample feedback items as evidence

Generate a structured analysis in JSON format with these exact fields:
- what_changed: One sentence describing the change factually
- why_now: Why this matters at this moment (timing, context)
- who_impacted: Which user segments are affected
- possible_causes: Array of 2-4 plausible root causes (be specific)
- decision: The single most important next action for the PM
- confidence: "low", "medium", or "high" based on evidence quality

Be concise. Be actionable. Avoid generic advice. Return ONLY valid JSON, no markdown.`;

function buildNarrativeUserPrompt(data: {
  product_area: string;
  metrics: DetectionMetrics;
  evidence: { text: string; source: string }[];
}): string {
  return `
Product Area: ${data.product_area}
Time Window: Last 24 hours vs 7-day average

Metrics:
- Feedback count (24h): ${data.metrics.count_24h}
- Average daily count (7d): ${data.metrics.avg_7d_daily}
- Spike ratio: ${data.metrics.spike_ratio}x normal

Evidence (${data.evidence.length} sample items):
${data.evidence.map((e, i) => `${i + 1}. [${e.source}] "${e.text}"`).join('\n')}

Generate your analysis as valid JSON:`;
}

// Fallback narrative when AI fails
function getFallbackNarrative(product_area: string): NarrativeData {
  return {
    what_changed: `Significant increase in ${product_area} feedback volume`,
    why_now: "Detected spike in last 24 hours compared to 7-day baseline",
    who_impacted: "Users of this feature area",
    possible_causes: ["Requires manual investigation of feedback items"],
    decision: "Review the evidence items below to determine root cause",
    confidence: "low"
  };
}

// Mock data for seeding
const MOCK_FEEDBACK = {
  billing: {
    spike_day: [
      { source: 'support', text: 'I was charged twice for my subscription this month. Please refund immediately.' },
      { source: 'twitter', text: 'Anyone else getting double-charged by @cloudflare? This is ridiculous.' },
      { source: 'discord', text: 'billing broken?? just saw 2 charges on my card' },
      { source: 'support', text: 'My invoice shows incorrect amount. It should be $50 but shows $100.' },
      { source: 'email', text: 'I need to speak to someone about my billing immediately. I was charged for services I cancelled.' },
      { source: 'support', text: 'Duplicate payment taken from my account on Jan 18th.' },
      { source: 'github', text: 'Bug: Billing API returns 500 when fetching invoice details #12345' },
      { source: 'twitter', text: 'Day 3 of trying to get my double charge refunded from @cloudflare support...' },
      { source: 'support', text: 'Please help - my credit card was charged $200 instead of $100 for Pro plan.' },
      { source: 'discord', text: 'heads up everyone, check your credit cards, cf billing seems broken' },
      { source: 'email', text: 'Formal complaint: Unauthorized duplicate charge on account #CF-12345' },
      { source: 'support', text: 'Why does my dashboard show I owe money when I already paid?' },
      { source: 'twitter', text: 'PSA: Double check your Cloudflare bills this month' },
      { source: 'support', text: 'Charge dispute - received two identical charges dated Jan 18' },
      { source: 'github', text: 'Webhook for payment events firing multiple times #12346' },
    ],
    normal_days: [
      { source: 'support', text: 'How do I update my payment method?' },
      { source: 'email', text: 'Question about upgrading from Free to Pro plan pricing' },
      { source: 'discord', text: 'what payment methods do you accept?' },
      { source: 'support', text: 'Can I get an invoice for tax purposes?' },
      { source: 'twitter', text: 'Love the new pricing tiers @cloudflare' },
      { source: 'support', text: 'Need to change billing email address on my account' },
      { source: 'email', text: 'Do you offer non-profit discounts?' },
      { source: 'support', text: 'Question about pro-rated charges when upgrading mid-cycle' },
    ]
  },
  onboarding: {
    normal: [
      { source: 'discord', text: 'First time setting up Workers, the docs are pretty good!' },
      { source: 'support', text: 'How do I verify my domain? The instructions are confusing.' },
      { source: 'twitter', text: 'Just deployed my first Worker in 5 minutes, amazing DX' },
      { source: 'github', text: 'Docs: Add example for D1 + Workers setup #789' },
      { source: 'support', text: 'DNS propagation taking forever, is this normal?' },
      { source: 'email', text: 'Need help connecting my existing domain to Cloudflare' },
      { source: 'discord', text: 'wrangler init wizard is nice, but got confused at the binding step' },
      { source: 'support', text: 'Where do I find my API token? Cant find it in dashboard' },
      { source: 'twitter', text: 'The Cloudflare onboarding flow is smooth, just migrated from Vercel' },
      { source: 'support', text: 'SSL certificate not working after setup, shows insecure' },
      { source: 'github', text: 'Feature request: guided setup wizard for new Workers projects #790' },
      { source: 'discord', text: 'anyone know how to set up Pages? docs seem outdated' },
    ]
  },
  security: {
    normal: [
      { source: 'support', text: 'How do I enable 2FA on my account?' },
      { source: 'email', text: 'Concerned about recent login from unknown location' },
      { source: 'github', text: 'Security: Rate limiting not working as expected #456' },
      { source: 'discord', text: 'best practices for securing Workers API endpoints?' },
      { source: 'support', text: 'Need to rotate my API tokens, whats the safest way?' },
      { source: 'twitter', text: 'Cloudflare WAF just blocked a massive attack on my site, love it' },
      { source: 'support', text: 'Firewall rules not applying to specific path' },
      { source: 'email', text: 'Audit log showing suspicious activity, need help investigating' },
      { source: 'github', text: 'Docs: Add security best practices section for D1 #457' },
      { source: 'discord', text: 'is there a way to restrict worker access by IP?' },
      { source: 'support', text: 'DDoS attack ongoing, need immediate assistance' },
      { source: 'support', text: 'How to set up mTLS for my API?' },
      { source: 'twitter', text: 'Zero Trust setup with Cloudflare was easier than expected' },
      { source: 'email', text: 'Compliance question about data residency options' },
      { source: 'support', text: 'Bot detection flagging legitimate users, how to tune?' },
    ]
  },
  performance: {
    normal: [
      { source: 'support', text: 'My Worker is timing out after 30 seconds, how to debug?' },
      { source: 'discord', text: 'seeing high latency on D1 queries, any tips?' },
      { source: 'github', text: 'Performance: KV reads slow in certain regions #234' },
      { source: 'twitter', text: 'Workers cold start times are impressive compared to Lambda' },
      { source: 'support', text: 'Cache not working, always hitting origin' },
      { source: 'email', text: 'Need help optimizing our Worker for high traffic' },
      { source: 'discord', text: 'whats the best way to monitor Worker performance?' },
      { source: 'support', text: 'TTFB increased after recent deployment' },
      { source: 'github', text: 'Bug: Wrangler tail shows delayed logs #235' },
      { source: 'support', text: 'Analytics showing different numbers than our internal tracking' },
      { source: 'twitter', text: 'Cloudflare R2 performance is solid for our use case' },
      { source: 'discord', text: 'anyone seeing issues with Durable Objects latency today?' },
      { source: 'email', text: 'Performance degradation in EU region, investigating' },
      { source: 'support', text: 'How to profile my Worker to find bottlenecks?' },
      { source: 'github', text: 'Feature: Add CPU time breakdown in dashboard #236' },
    ]
  }
};

// Helper functions
function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function getRandomDate(daysAgo: number): string {
  const now = new Date();
  const date = new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000);
  // Add some random hours
  date.setHours(Math.floor(Math.random() * 24));
  date.setMinutes(Math.floor(Math.random() * 60));
  return date.toISOString();
}

// Change detection algorithm
async function detectChange(
  db: D1Database,
  kv: KVNamespace,
  product_area: string
): Promise<DetectionResult> {
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  // Get 24h count and IDs
  const result24h = await db.prepare(`
    SELECT COUNT(*) as count FROM feedback
    WHERE product_area = ? AND created_at >= ?
  `).bind(product_area, oneDayAgo.toISOString()).first<{ count: number }>();

  const ids24h = await db.prepare(`
    SELECT id FROM feedback
    WHERE product_area = ? AND created_at >= ?
  `).bind(product_area, oneDayAgo.toISOString()).all<{ id: string }>();

  // Get 7d count (excluding last 24h)
  const result7d = await db.prepare(`
    SELECT COUNT(*) as count FROM feedback
    WHERE product_area = ? AND created_at >= ? AND created_at < ?
  `).bind(product_area, sevenDaysAgo.toISOString(), oneDayAgo.toISOString()).first<{ count: number }>();

  // Calculate baseline (6 days, excluding today)
  const count24h = result24h?.count || 0;
  const count7d = result7d?.count || 0;
  const avg7dDaily = count7d / 6;

  // Get thresholds from KV (with defaults)
  const thresholds = await kv.get<Thresholds>('config:thresholds', 'json') || {
    spike_multiplier: 2.0,
    min_spike_count: 5
  };

  const spikeRatio = avg7dDaily > 0 ? count24h / avg7dDaily : count24h;

  // Detection logic
  const isSpike = count24h >= thresholds.min_spike_count &&
    spikeRatio >= thresholds.spike_multiplier;

  return {
    detected: isSpike,
    change_type: isSpike ? 'volume_spike' : null,
    metrics: {
      count_24h: count24h,
      avg_7d_daily: Math.round(avg7dDaily * 10) / 10,
      spike_ratio: Math.round(spikeRatio * 100) / 100
    },
    evidence_ids: ids24h?.results?.map(r => r.id) || []
  };
}

// Generate narrative using Workers AI
async function generateNarrative(
  ai: Ai,
  product_area: string,
  metrics: DetectionMetrics,
  evidence: FeedbackItem[]
): Promise<NarrativeData> {
  try {
    const userPrompt = buildNarrativeUserPrompt({
      product_area,
      metrics,
      evidence: evidence.slice(0, 10).map(e => ({ text: e.text, source: e.source }))
    });

    const response = await ai.run('@cf/meta/llama-3.1-8b-instruct', {
      messages: [
        { role: 'system', content: NARRATIVE_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 1024,
    });

    // Extract response text
    let responseText = '';
    if (typeof response === 'object' && response !== null && 'response' in response) {
      responseText = (response as { response: string }).response;
    } else if (typeof response === 'string') {
      responseText = response;
    }

    // Strip markdown code blocks if present
    responseText = responseText.trim();
    if (responseText.startsWith('```json')) {
      responseText = responseText.slice(7);
    } else if (responseText.startsWith('```')) {
      responseText = responseText.slice(3);
    }
    if (responseText.endsWith('```')) {
      responseText = responseText.slice(0, -3);
    }
    responseText = responseText.trim();

    const narrative = JSON.parse(responseText) as NarrativeData;
    return narrative;
  } catch (error) {
    console.error('AI narrative generation failed:', error);
    return getFallbackNarrative(product_area);
  }
}

// Format narrative to human-readable text
function formatNarrativeText(narrative: NarrativeData): string {
  return `**What Changed:** ${narrative.what_changed}

**Why Now:** ${narrative.why_now}

**Who's Impacted:** ${narrative.who_impacted}

**Likely Causes:**
${narrative.possible_causes.map(c => `- ${c}`).join('\n')}

**Decision:** ${narrative.decision}`;
}

// API Handlers
async function handleSeed(env: Env): Promise<Response> {
  try {
    // Clear existing data
    await env.DB.prepare('DELETE FROM narrative_evidence').run();
    await env.DB.prepare('DELETE FROM narratives').run();
    await env.DB.prepare('DELETE FROM feedback').run();

    const now = new Date();
    let totalSeeded = 0;
    const summary: Record<string, number> = {};

    // Seed billing - spike on day 0 (today), normal on days 1-6
    for (const item of MOCK_FEEDBACK.billing.spike_day) {
      const id = generateId('fb');
      // Random time within last 24 hours
      const hoursAgo = Math.random() * 24;
      const createdAt = new Date(now.getTime() - hoursAgo * 60 * 60 * 1000).toISOString();
      await env.DB.prepare(
        'INSERT INTO feedback (id, source, product_area, text, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(id, item.source, 'billing', item.text, createdAt).run();
      totalSeeded++;
    }
    for (const item of MOCK_FEEDBACK.billing.normal_days) {
      const id = generateId('fb');
      const daysAgo = 1 + Math.floor(Math.random() * 6); // Days 1-6
      const createdAt = getRandomDate(daysAgo);
      await env.DB.prepare(
        'INSERT INTO feedback (id, source, product_area, text, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(id, item.source, 'billing', item.text, createdAt).run();
      totalSeeded++;
    }
    summary['billing'] = MOCK_FEEDBACK.billing.spike_day.length + MOCK_FEEDBACK.billing.normal_days.length;

    // Seed onboarding - spread across 7 days
    for (const item of MOCK_FEEDBACK.onboarding.normal) {
      const id = generateId('fb');
      const daysAgo = Math.floor(Math.random() * 7);
      const createdAt = getRandomDate(daysAgo);
      await env.DB.prepare(
        'INSERT INTO feedback (id, source, product_area, text, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(id, item.source, 'onboarding', item.text, createdAt).run();
      totalSeeded++;
    }
    summary['onboarding'] = MOCK_FEEDBACK.onboarding.normal.length;

    // Seed security - spread across 7 days
    for (const item of MOCK_FEEDBACK.security.normal) {
      const id = generateId('fb');
      const daysAgo = Math.floor(Math.random() * 7);
      const createdAt = getRandomDate(daysAgo);
      await env.DB.prepare(
        'INSERT INTO feedback (id, source, product_area, text, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(id, item.source, 'security', item.text, createdAt).run();
      totalSeeded++;
    }
    summary['security'] = MOCK_FEEDBACK.security.normal.length;

    // Seed performance - spread across 7 days
    for (const item of MOCK_FEEDBACK.performance.normal) {
      const id = generateId('fb');
      const daysAgo = Math.floor(Math.random() * 7);
      const createdAt = getRandomDate(daysAgo);
      await env.DB.prepare(
        'INSERT INTO feedback (id, source, product_area, text, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(id, item.source, 'performance', item.text, createdAt).run();
      totalSeeded++;
    }
    summary['performance'] = MOCK_FEEDBACK.performance.normal.length;

    // Set default thresholds in KV
    await env.KV.put('config:thresholds', JSON.stringify({
      spike_multiplier: 2.0,
      min_spike_count: 5
    }));

    return Response.json({
      success: true,
      message: `Seeded ${totalSeeded} feedback items`,
      summary
    });
  } catch (error) {
    console.error('Seed failed:', error);
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : 'Seed failed',
      code: 'DB_ERROR'
    }, { status: 500 });
  }
}

async function handleFeedback(request: Request, env: Env): Promise<Response> {
  try {
    const body = await request.json() as { source: string; product_area: string; text: string };

    if (!body.source || !body.product_area || !body.text) {
      return Response.json({
        success: false,
        error: 'Missing required fields: source, product_area, text',
        code: 'VALIDATION_ERROR'
      }, { status: 400 });
    }

    const id = generateId('fb');
    const createdAt = new Date().toISOString();

    await env.DB.prepare(
      'INSERT INTO feedback (id, source, product_area, text, created_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(id, body.source, body.product_area, body.text, createdAt).run();

    return Response.json({
      success: true,
      id,
      created_at: createdAt
    });
  } catch (error) {
    console.error('Feedback ingestion failed:', error);
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : 'Feedback ingestion failed',
      code: 'DB_ERROR'
    }, { status: 500 });
  }
}

async function handleDetect(env: Env): Promise<Response> {
  try {
    const productAreas = ['onboarding', 'billing', 'security', 'performance'];
    const detected: Array<{ product_area: string; change_type: string; narrative_id: string; confidence: string }> = [];
    const noChange: string[] = [];
    const runAt = new Date().toISOString();

    for (const area of productAreas) {
      const result = await detectChange(env.DB, env.KV, area);

      if (result.detected && result.change_type) {
        // Get evidence items
        const evidence = await env.DB.prepare(`
          SELECT * FROM feedback WHERE id IN (${result.evidence_ids.map(() => '?').join(',')})
        `).bind(...result.evidence_ids).all<FeedbackItem>();

        // Generate narrative using AI
        const narrative = await generateNarrative(
          env.AI,
          area,
          result.metrics,
          evidence.results || []
        );

        // Save narrative
        const narrativeId = generateId('nar');
        const windowEnd = new Date();
        const windowStart = new Date(windowEnd.getTime() - 24 * 60 * 60 * 1000);

        await env.DB.prepare(`
          INSERT INTO narratives (id, product_area, window_start, window_end, change_type, narrative_json, narrative_text, confidence, metrics_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          narrativeId,
          area,
          windowStart.toISOString(),
          windowEnd.toISOString(),
          result.change_type,
          JSON.stringify(narrative),
          formatNarrativeText(narrative),
          narrative.confidence,
          JSON.stringify(result.metrics),
          runAt
        ).run();

        // Link evidence to narrative
        for (const evidenceId of result.evidence_ids) {
          await env.DB.prepare(
            'INSERT INTO narrative_evidence (narrative_id, feedback_id) VALUES (?, ?)'
          ).bind(narrativeId, evidenceId).run();
        }

        detected.push({
          product_area: area,
          change_type: result.change_type,
          narrative_id: narrativeId,
          confidence: narrative.confidence
        });
      } else {
        noChange.push(area);
      }
    }

    // Update last detection run timestamp
    await env.KV.put('state:last_detection_run', runAt);

    return Response.json({
      success: true,
      detected,
      no_change: noChange,
      run_at: runAt
    });
  } catch (error) {
    console.error('Detection failed:', error);
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : 'Detection failed',
      code: 'INTERNAL_ERROR'
    }, { status: 500 });
  }
}

async function handleNarratives(request: Request, env: Env): Promise<Response> {
  try {
    const url = new URL(request.url);
    const limit = parseInt(url.searchParams.get('limit') || '10');

    const narratives = await env.DB.prepare(`
      SELECT * FROM narratives ORDER BY created_at DESC LIMIT ?
    `).bind(limit).all<{
      id: string;
      product_area: string;
      window_start: string;
      window_end: string;
      change_type: string;
      narrative_json: string;
      narrative_text: string;
      confidence: string;
      metrics_json: string;
      created_at: string;
    }>();

    const result = await Promise.all((narratives.results || []).map(async (n) => {
      // Get evidence for this narrative
      const evidence = await env.DB.prepare(`
        SELECT f.* FROM feedback f
        JOIN narrative_evidence ne ON f.id = ne.feedback_id
        WHERE ne.narrative_id = ?
        ORDER BY f.created_at DESC
      `).bind(n.id).all<FeedbackItem>();

      return {
        id: n.id,
        product_area: n.product_area,
        change_type: n.change_type,
        confidence: n.confidence,
        created_at: n.created_at,
        window_start: n.window_start,
        window_end: n.window_end,
        narrative: JSON.parse(n.narrative_json),
        metrics: JSON.parse(n.metrics_json || '{}'),
        evidence: evidence.results || []
      };
    }));

    return Response.json({ narratives: result });
  } catch (error) {
    console.error('Narratives fetch failed:', error);
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch narratives',
      code: 'DB_ERROR'
    }, { status: 500 });
  }
}

async function handleHealth(env: Env): Promise<Response> {
  const bindings = {
    d1: false,
    kv: false,
    ai: false
  };

  try {
    // Test D1
    await env.DB.prepare('SELECT 1').first();
    bindings.d1 = true;
  } catch { }

  try {
    // Test KV
    await env.KV.get('test');
    bindings.kv = true;
  } catch { }

  // AI binding check is simpler - just check if it exists
  bindings.ai = !!env.AI;

  return Response.json({
    status: bindings.d1 && bindings.kv && bindings.ai ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    bindings
  });
}

// UI HTML
function getUIHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SignalNote - AI Feedback Analysis</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: #f5f5f5;
      color: #333;
      line-height: 1.6;
    }

    .container {
      max-width: 900px;
      margin: 0 auto;
      padding: 20px;
    }

    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 20px 0;
      border-bottom: 1px solid #ddd;
      margin-bottom: 30px;
    }

    .logo {
      font-size: 24px;
      font-weight: 700;
      color: #1a1a1a;
    }

    .logo span {
      color: #f6821f;
    }

    .actions {
      display: flex;
      gap: 10px;
    }

    button {
      padding: 10px 20px;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      transition: all 0.2s;
    }

    .btn-primary {
      background: #f6821f;
      color: white;
    }

    .btn-primary:hover {
      background: #e5710e;
    }

    .btn-secondary {
      background: #e0e0e0;
      color: #333;
    }

    .btn-secondary:hover {
      background: #d0d0d0;
    }

    button:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .narrative-card {
      background: white;
      border-radius: 12px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
      margin-bottom: 20px;
      overflow: hidden;
    }

    .narrative-header {
      padding: 16px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #eee;
    }

    .confidence-badge {
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
    }

    .confidence-high {
      background: #fee2e2;
      color: #dc2626;
    }

    .confidence-medium {
      background: #fef3c7;
      color: #d97706;
    }

    .confidence-low {
      background: #e0e7ff;
      color: #4f46e5;
    }

    .narrative-meta {
      display: flex;
      gap: 15px;
      color: #666;
      font-size: 13px;
    }

    .narrative-body {
      padding: 20px;
    }

    .narrative-body p {
      margin-bottom: 12px;
    }

    .narrative-body strong {
      color: #1a1a1a;
    }

    .narrative-body ul {
      margin: 8px 0 12px 20px;
    }

    .narrative-body li {
      margin: 4px 0;
    }

    .decision-box {
      background: #f0f9ff;
      border-left: 4px solid #0ea5e9;
      padding: 12px 16px;
      margin-top: 16px;
      border-radius: 0 6px 6px 0;
    }

    .evidence-section {
      border-top: 1px solid #eee;
      padding: 16px 20px;
    }

    .evidence-toggle {
      display: flex;
      justify-content: space-between;
      align-items: center;
      cursor: pointer;
      user-select: none;
    }

    .evidence-toggle:hover {
      color: #f6821f;
    }

    .evidence-list {
      margin-top: 16px;
      display: none;
    }

    .evidence-list.expanded {
      display: block;
    }

    .evidence-item {
      background: #f9f9f9;
      padding: 12px;
      border-radius: 6px;
      margin-bottom: 8px;
      font-size: 14px;
    }

    .evidence-source {
      display: inline-block;
      padding: 2px 8px;
      background: #e0e0e0;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 500;
      margin-right: 8px;
      text-transform: uppercase;
    }

    .metrics {
      display: flex;
      gap: 20px;
      margin-top: 16px;
      padding: 12px;
      background: #f5f5f5;
      border-radius: 6px;
    }

    .metric {
      text-align: center;
    }

    .metric-value {
      font-size: 24px;
      font-weight: 700;
      color: #1a1a1a;
    }

    .metric-label {
      font-size: 12px;
      color: #666;
    }

    .empty-state {
      text-align: center;
      padding: 60px 20px;
      color: #666;
    }

    .empty-state h3 {
      margin-bottom: 10px;
      color: #333;
    }

    .status-bar {
      margin-top: 30px;
      padding: 16px;
      background: #fafafa;
      border-radius: 8px;
      font-size: 13px;
      color: #666;
    }

    .loading {
      display: none;
      align-items: center;
      justify-content: center;
      padding: 40px;
    }

    .loading.active {
      display: flex;
    }

    .spinner {
      width: 40px;
      height: 40px;
      border: 3px solid #e0e0e0;
      border-top-color: #f6821f;
      border-radius: 50%;
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .toast {
      position: fixed;
      bottom: 20px;
      right: 20px;
      padding: 16px 24px;
      border-radius: 8px;
      color: white;
      font-weight: 500;
      transform: translateY(100px);
      opacity: 0;
      transition: all 0.3s;
    }

    .toast.show {
      transform: translateY(0);
      opacity: 1;
    }

    .toast.success {
      background: #10b981;
    }

    .toast.error {
      background: #ef4444;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="logo">Signal<span>Note</span></div>
      <div class="actions">
        <button class="btn-secondary" onclick="seedData()">Seed Data</button>
        <button class="btn-primary" onclick="runDetection()">Run Detection</button>
      </div>
    </header>

    <main>
      <div id="loading" class="loading">
        <div class="spinner"></div>
      </div>

      <div id="narratives-container">
        <div class="empty-state">
          <h3>No Narratives Yet</h3>
          <p>Click "Seed Data" to add mock feedback, then "Run Detection" to generate insights.</p>
        </div>
      </div>

      <div id="status-bar" class="status-bar">
        <span>Status: Ready</span>
      </div>
    </main>
  </div>

  <div id="toast" class="toast"></div>

  <script>
    let isLoading = false;

    function setLoading(loading) {
      isLoading = loading;
      document.getElementById('loading').classList.toggle('active', loading);
      document.querySelectorAll('button').forEach(btn => btn.disabled = loading);
    }

    function showToast(message, type = 'success') {
      const toast = document.getElementById('toast');
      toast.textContent = message;
      toast.className = 'toast ' + type + ' show';
      setTimeout(() => toast.classList.remove('show'), 3000);
    }

    async function seedData() {
      if (isLoading) return;
      setLoading(true);

      try {
        const res = await fetch('/api/seed', { method: 'POST' });
        const data = await res.json();

        if (data.success) {
          showToast(data.message);
          updateStatus('Seeded ' + Object.values(data.summary).reduce((a, b) => a + b, 0) + ' items');
        } else {
          showToast(data.error, 'error');
        }
      } catch (err) {
        showToast('Failed to seed data', 'error');
      }

      setLoading(false);
    }

    async function runDetection() {
      if (isLoading) return;
      setLoading(true);

      try {
        const res = await fetch('/api/detect', { method: 'POST' });
        const data = await res.json();

        if (data.success) {
          const count = data.detected.length;
          showToast(count > 0 ? 'Detected ' + count + ' signal(s)!' : 'No significant changes detected');
          updateStatus('Last run: ' + new Date(data.run_at).toLocaleString());
          await loadNarratives();
        } else {
          showToast(data.error, 'error');
        }
      } catch (err) {
        showToast('Detection failed', 'error');
      }

      setLoading(false);
    }

    async function loadNarratives() {
      try {
        const res = await fetch('/api/narratives');
        const data = await res.json();

        renderNarratives(data.narratives);
      } catch (err) {
        console.error('Failed to load narratives:', err);
      }
    }

    function renderNarratives(narratives) {
      const container = document.getElementById('narratives-container');

      if (!narratives || narratives.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No Narratives Yet</h3><p>Click "Seed Data" to add mock feedback, then "Run Detection" to generate insights.</p></div>';
        return;
      }

      container.innerHTML = narratives.map((n, idx) => {
        const narrative = n.narrative;
        const confidenceClass = 'confidence-' + (narrative.confidence || 'low');

        return \`
          <div class="narrative-card">
            <div class="narrative-header">
              <div>
                <span class="confidence-badge \${confidenceClass}">\${narrative.confidence || 'Unknown'} Confidence</span>
              </div>
              <div class="narrative-meta">
                <span>\${n.product_area}</span>
                <span>\${n.change_type}</span>
                <span>\${new Date(n.created_at).toLocaleDateString()}</span>
              </div>
            </div>

            <div class="narrative-body">
              <p><strong>What Changed:</strong> \${narrative.what_changed}</p>
              <p><strong>Why Now:</strong> \${narrative.why_now}</p>
              <p><strong>Who's Impacted:</strong> \${narrative.who_impacted}</p>
              <p><strong>Likely Causes:</strong></p>
              <ul>
                \${(narrative.possible_causes || []).map(c => '<li>' + c + '</li>').join('')}
              </ul>
              <div class="decision-box">
                <strong>Decision:</strong> \${narrative.decision}
              </div>

              <div class="metrics">
                <div class="metric">
                  <div class="metric-value">\${n.metrics.count_24h || 0}</div>
                  <div class="metric-label">24h Count</div>
                </div>
                <div class="metric">
                  <div class="metric-value">\${n.metrics.avg_7d_daily || 0}</div>
                  <div class="metric-label">7d Avg/Day</div>
                </div>
                <div class="metric">
                  <div class="metric-value">\${n.metrics.spike_ratio || 0}x</div>
                  <div class="metric-label">Spike Ratio</div>
                </div>
              </div>
            </div>

            <div class="evidence-section">
              <div class="evidence-toggle" onclick="toggleEvidence(\${idx})">
                <span>Evidence (\${n.evidence.length} items)</span>
                <span id="arrow-\${idx}">&#9660;</span>
              </div>
              <div id="evidence-\${idx}" class="evidence-list">
                \${n.evidence.slice(0, 10).map(e => \`
                  <div class="evidence-item">
                    <span class="evidence-source">\${e.source}</span>
                    "\${e.text}"
                  </div>
                \`).join('')}
                \${n.evidence.length > 10 ? '<p style="color:#666;font-size:13px;">... and ' + (n.evidence.length - 10) + ' more</p>' : ''}
              </div>
            </div>
          </div>
        \`;
      }).join('');
    }

    function toggleEvidence(idx) {
      const list = document.getElementById('evidence-' + idx);
      const arrow = document.getElementById('arrow-' + idx);
      list.classList.toggle('expanded');
      arrow.innerHTML = list.classList.contains('expanded') ? '&#9650;' : '&#9660;';
    }

    function updateStatus(text) {
      document.getElementById('status-bar').innerHTML = '<span>Status: ' + text + '</span>';
    }

    // Load narratives on page load
    loadNarratives();
  </script>
</body>
</html>`;
}

// Main request handler
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    try {
      // Route handling
      if (path === '/' && method === 'GET') {
        return new Response(getUIHtml(), {
          headers: { 'Content-Type': 'text/html' }
        });
      }

      if (path === '/api/health' && method === 'GET') {
        return handleHealth(env);
      }

      if (path === '/api/seed' && method === 'POST') {
        return handleSeed(env);
      }

      if (path === '/api/feedback' && method === 'POST') {
        return handleFeedback(request, env);
      }

      if (path === '/api/detect' && method === 'POST') {
        return handleDetect(env);
      }

      if (path === '/api/narratives' && method === 'GET') {
        return handleNarratives(request, env);
      }

      // 404 for unknown routes
      return Response.json({
        success: false,
        error: 'Not found',
        code: 'NOT_FOUND'
      }, { status: 404 });

    } catch (error) {
      console.error('Request failed:', error);
      return Response.json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error',
        code: 'INTERNAL_ERROR'
      }, { status: 500 });
    }
  }
};
