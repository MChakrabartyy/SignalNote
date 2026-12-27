import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AREAS, detect, explainSpike, sampleFeedback } from '../public/signals.js';

const now = Date.parse('2026-12-26T12:00:00Z');
const spike = () => detect(sampleFeedback(now), 'billing', now);
const reply = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });

test('only billing spikes in the sample feedback', () => {
  const feedback = sampleFeedback(now);
  assert.equal(feedback.length, 65);
  assert.deepEqual(AREAS.filter((a) => detect(feedback, a, now).detected), ['billing']);
  assert.deepEqual(spike().metrics, { count_24h: 15, avg_7d_daily: 1.3, spike_ratio: 11.25 });
});

test('the request goes to Claude with the key it was given', async () => {
  let sent;
  const answer = { decision: 'x' };
  const result = await explainSpike('visitor-key', spike(), async (url, init) => {
    sent = { url, ...init };
    return reply(200, { stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: JSON.stringify(answer) }] })();
  });
  assert.deepEqual(result, answer);
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.headers['x-api-key'], 'visitor-key');
});

test('refused keys and cut-off answers give a clear message', async () => {
  await assert.rejects(explainSpike('k', spike(), reply(401, {})), /did not accept/);
  await assert.rejects(explainSpike('k', spike(), reply(400, {})), /credit balance/);
  await assert.rejects(explainSpike('k', spike(), reply(200, { stop_reason: 'max_tokens', content: [] })), /complete answer/);
  await assert.rejects(explainSpike('k', spike(), async () => { throw new TypeError(); }), /Could not reach/);
});

test('the site is static files, with nothing of the owner’s attached', () => {
  const config = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.doesNotMatch(config, /^\s*(main\b|\[ai\]|\[\[|\[vars\])/m);
});
