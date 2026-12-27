import { AREAS, MODEL, SAMPLE_NARRATIVE, SOURCES, detect, explainSpike, sampleFeedback } from '/signals.js';

const $ = (id) => document.getElementById(id);
let feedback = sampleFeedback();
let added = 0;

// Builds elements with textContent, so feedback and AI answers can never run as code beside the key.
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function line(label, text) {
  return el('p', '', el('strong', '', `${label}: `), text);
}

function status(text) {
  $('status').textContent = text;
}

function countText() {
  return `${feedback.length} messages loaded, ${added} added by you`;
}

function card(signal, narrative, note) {
  const { metrics, evidence } = signal;
  const header = el('div', 'narrative-header', el('strong', '', `${signal.product_area} spike`));
  if (narrative) header.append(el('span', `confidence-badge confidence-${narrative.confidence}`, `${narrative.confidence} confidence`));

  const body = el('div', 'narrative-body');
  if (narrative) {
    body.append(
      line('What changed', narrative.what_changed),
      line('Why now', narrative.why_now),
      line('Who is affected', narrative.who_impacted),
      line('Likely causes', ''),
      el('ul', '', ...narrative.possible_causes.map((cause) => el('li', '', cause))),
      el('div', 'decision-box', el('strong', '', 'Decision: '), narrative.decision)
    );
  }
  body.append(el('p', 'note', note));

  const metric = (value, label) => el('div', 'metric', el('div', 'metric-value', value), el('div', 'metric-label', label));
  body.append(
    el('div', 'metrics',
      metric(String(metrics.count_24h), 'Last 24 hours'),
      metric(String(metrics.avg_7d_daily), 'Daily average before'),
      metric(`${metrics.spike_ratio}x`, 'Increase'))
  );

  const details = el('details', 'evidence-section', el('summary', '', `Evidence (${evidence.length} messages)`));
  details.append(...evidence.map((f) => el('div', 'evidence-item', el('span', 'evidence-source', f.source), ` “${f.text}”`)));
  return el('article', 'narrative-card', header, body, details);
}

async function run() {
  const key = $('key').value.trim();
  const signals = AREAS.map((area) => detect(feedback, area)).filter((s) => s.detected);
  if (!signals.length) {
    $('signals').replaceChildren(el('div', 'empty-state', el('h3', '', 'No sudden changes found')));
    return;
  }
  const cards = await Promise.all(signals.map(async (signal) => {
    if (!key) {
      const isSample = signal.product_area === 'billing' && !added;
      return isSample
        ? card(signal, SAMPLE_NARRATIVE, 'Sample explanation, written in advance. Add your own Claude API key for a live one.')
        : card(signal, null, 'Add your own Claude API key to have this spike explained.');
    }
    try {
      return card(signal, await explainSpike(key, signal), `Explained by ${MODEL}, paid for by your key.`);
    } catch (error) {
      return card(signal, null, error.message);
    }
  }));
  $('signals').replaceChildren(...cards);
}

$('detect').addEventListener('click', async () => {
  $('loading').classList.add('active');
  $('detect').disabled = true;
  try {
    await run();
    status(`${countText()}. Last run ${new Date().toLocaleTimeString()}`);
  } finally {
    $('loading').classList.remove('active');
    $('detect').disabled = false;
  }
});

$('reset').addEventListener('click', () => {
  feedback = sampleFeedback();
  added = 0;
  $('signals').replaceChildren(el('div', 'empty-state', el('h3', '', 'No signals yet'), el('p', '', 'Run detection to compare the last 24 hours with the week before.')));
  status(countText());
});

$('add').addEventListener('submit', (event) => {
  event.preventDefault();
  const text = $('text').value.trim();
  if (!text) return;
  feedback.push({ product_area: $('area').value, source: $('source').value, text, created_at: Date.now() });
  added += 1;
  $('text').value = '';
  status(countText());
});

$('area').append(...AREAS.map((a) => new Option(a, a)));
$('source').append(...SOURCES.map((s) => new Option(s, s)));
status(countText());
