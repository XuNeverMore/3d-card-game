import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './store.mjs';
import { store } from './store.mjs';
import { buildPrompt, DEFAULT_RULES, detectAgents, generateWithCli, generateWithHttp } from './agent.mjs';
import { localGenerate } from './local-generator.mjs';
import { samples, sampleById } from './samples.mjs';

const PORT = Number(process.env.PORT || 5173);
const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

const app = express();
app.use(express.json({ limit: '12mb' }));

/* --------------------------------- 牌库 --------------------------------- */

app.get('/api/decks', (_req, res) => res.json(store.listDecks()));
app.get('/api/decks/:id', (req, res) => {
  const deck = store.getDeck(req.params.id);
  if (!deck) return res.status(404).json({ error: '牌组不存在' });
  res.json(deck);
});
app.post('/api/decks', (req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: '缺少 title' });
  res.json(store.saveDeck(req.body));
});
app.put('/api/decks/:id', (req, res) => {
  const existing = store.getDeck(req.params.id);
  if (!existing) return res.status(404).json({ error: '牌组不存在' });
  res.json(store.saveDeck({ ...existing, ...req.body, id: req.params.id }));
});
app.delete('/api/decks/:id', (req, res) => res.json({ ok: store.deleteDeck(req.params.id) }));

/* -------------------------------- 项目 -------------------------------- */

app.get('/api/projects', (_req, res) => res.json(store.listProjects()));
app.get('/api/projects/:id', (req, res) => {
  const project = store.getProject(req.params.id);
  if (!project) return res.status(404).json({ error: '项目不存在' });
  res.json(project);
});
app.post('/api/projects', (req, res) => {
  if (!req.body?.deck || !req.body?.script) return res.status(400).json({ error: '缺少 deck 或 script' });
  res.json(store.saveProject(req.body));
});
app.put('/api/projects/:id', (req, res) => {
  const existing = store.getProject(req.params.id);
  if (!existing) return res.status(404).json({ error: '项目不存在' });
  res.json(store.saveProject({ ...existing, ...req.body, id: req.params.id }));
});
app.delete('/api/projects/:id', (req, res) => res.json({ ok: store.deleteProject(req.params.id) }));

/* -------------------------------- 样例 -------------------------------- */

app.get('/api/samples', (_req, res) => res.json(samples.map((s) => ({ id: s.id, title: s.project.title, blurb: s.blurb, cards: s.project.deck.cards.length, beats: s.project.script.beats.length }))));
app.get('/api/samples/:id', (req, res) => {
  const s = sampleById(req.params.id);
  if (!s) return res.status(404).json({ error: '样例不存在' });
  res.json(s);
});

/* -------------------------------- Agent -------------------------------- */

app.get('/api/agent/status', async (_req, res) => {
  const detected = await detectAgents();
  const settings = store.getSettings();
  res.json({ candidates: detected, preferred: settings.agentProvider || 'auto', rules: settings.rules ?? DEFAULT_RULES });
});

app.post('/api/agent/generate', async (req, res) => {
  const { script, provider = 'auto', catalog = [], title, rules } = req.body ?? {};
  if (!script || String(script).trim().length < 20) {
    return res.status(400).json({ error: '脚本太短，至少给 agent 一段 20 字以上的历史叙述' });
  }
  const prompt = buildPrompt({ script, rules, catalog, title });
  const trace = [];
  const attempts = [];
  const detected = await detectAgents();
  const available = new Set(detected.filter((d) => d.available).map((d) => d.id));
  const order = provider === 'auto' ? ['codex', 'claude', 'custom', 'openai'] : [provider];

  for (const p of order) {
    if (!available.has(p)) {
      trace.push({ provider: p, status: 'skipped', message: '未安装或未配置' });
      continue;
    }
    const t0 = Date.now();
    const result = p === 'openai' ? await generateWithHttp(prompt) : await generateWithCli(p, prompt);
    trace.push({ provider: p, status: result.ok ? 'ok' : 'error', ms: Date.now() - t0, message: result.ok ? '' : result.stderr.slice(0, 400) });
    if (result.ok && result.stdout.trim()) {
      attempts.push({ provider: p, text: result.stdout });
      break;
    }
  }

  let payload = null;
  let source = 'local';
  for (const a of attempts) {
    const json = tryJson(a.text);
    if (json) {
      payload = json;
      source = a.provider;
      break;
    }
    trace.push({ provider: a.provider, status: 'invalid-json', message: a.text.slice(0, 300) });
  }
  if (!payload) {
    payload = localGenerate(script, { title });
    source = 'local';
  }
  res.json({ ok: true, source, payload, trace, prompt });
});

function tryJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

app.post('/api/settings', (req, res) => res.json(store.saveSettings(req.body ?? {})));
app.get('/api/settings', (_req, res) => res.json(store.getSettings()));

/* ------------------------------ 卡面预览 ------------------------------ */

app.get('/api/preview/card/:deckId/:cardId', async (req, res) => {
  // 先查牌库，再回落到内置样例（样例没有入库，也应能预览）
  let deck = store.getDeck(req.params.deckId);
  if (!deck) {
    const sample = samples.find((x) => x.project.deck.id === req.params.deckId || `deck-${x.id}` === req.params.deckId);
    deck = sample?.project.deck ?? null;
  }
  const card = deck?.cards?.find((c) => c.id === req.params.cardId);
  if (!card) return res.status(404).json({ error: '卡牌不存在' });
  try {
    const { renderCardPng } = await import('./card-render.mjs');
    const png = await renderCardPng(card, { palette: deck.stage?.palette, theme: deck.theme });
    res.type('png').set('Cache-Control', 'public, max-age=3600').send(png);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

/* -------------------------------- 静态资源 ------------------------------- */

app.use('/assets', express.static(path.join(ROOT, 'public/assets'), { maxAge: '1h' }));

if (isProd) {
  const dist = path.join(ROOT, 'dist');
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/.*/, (_req, res) => {
    const file = path.join(dist, 'index.html');
    if (fs.existsSync(file)) res.sendFile(file);
    else res.status(503).send('尚未构建，先运行 npm run build');
  });
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: ROOT,
    server: {
      middlewareMode: true,
      host: '0.0.0.0',
      allowedHosts: true,
      hmr: { protocol: 'wss', clientPort: 443 },
    },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  史卡 STAGECRAFT  →  http://localhost:${PORT}  (${isProd ? 'production' : 'dev'})\n`);
});
