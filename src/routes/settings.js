const express = require('express');
const { query } = require('../db');
const renderApi = require('../renderApi');
const ai = require('../aiService');
const router = express.Router();
const { emit } = require('../socketBus');

// Return ONLY which keys are configured — never their values
router.get('/render', (req, res) => {
  res.json({
    configured: renderApi.isConfigured(),
    service_id_set: Boolean(process.env.RENDER_SERVICE_ID),
    api_key_set: Boolean(process.env.RENDER_API_KEY),
    note: 'Credentials are stored in server environment variables and never exposed to the frontend.',
  });
});

router.get('/render/status', async (req, res, next) => {
  try {
    if (!renderApi.isConfigured()) {
      return res.status(400).json({ error: 'Render API not configured. Set RENDER_API_KEY and RENDER_SERVICE_ID on the server.' });
    }
    const svc = await renderApi.getService();
    const metrics = await renderApi.getMetrics().catch(() => null);
    res.json({ service: svc, metrics });
  } catch (e) { next(e); }
});

router.get('/render/deploys', async (req, res, next) => {
  try {
    if (!renderApi.isConfigured()) return res.status(400).json({ error: 'Render API not configured' });
    res.json(await renderApi.getServiceDeploys());
  } catch (e) { next(e); }
});

async function renderAction(fn, label) {
  if (!renderApi.isConfigured()) {
    throw Object.assign(new Error('Render API not configured'), { status: 400 });
  }
  const out = await fn();
  await query('INSERT INTO activity_logs (level,type,message) VALUES ($1,$2,$3)',
    ['info', 'render', `Render action: ${label}`]);
  emit('activity', { level: 'info', type: 'render', message: `Render action: ${label}` });
  return out;
}

router.post('/render/suspend', async (req, res, next) => {
  try { res.json(await renderAction(renderApi.suspendService, 'stop service')); } catch (e) { next(e); }
});
router.post('/render/resume', async (req, res, next) => {
  try { res.json(await renderAction(renderApi.resumeService, 'start service')); } catch (e) { next(e); }
});
router.post('/render/restart', async (req, res, next) => {
  try { res.json(await renderAction(renderApi.restartService, 'restart service')); } catch (e) { next(e); }
});
router.post('/render/deploy', async (req, res, next) => {
  try { res.json(await renderAction(renderApi.triggerDeploy, 'deploy service')); } catch (e) { next(e); }
});

// AI endpoint
router.post('/ai/chat', async (req, res, next) => {
  try {
    const { messages, action } = req.body;
    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({ error: 'messages array is required' });
    }

    // Build grounded system context from real DB data
    const [guilds, recentMatches, totals] = await Promise.all([
      query('SELECT guild_id, name, total_glory, member_count FROM guilds ORDER BY total_glory DESC LIMIT 20'),
      query('SELECT * FROM matches ORDER BY played_at DESC LIMIT 20'),
      query(`SELECT
          COALESCE(SUM(glory_earned),0) AS total_glory,
          COUNT(*) AS total_matches,
          COUNT(*) FILTER (WHERE played_at::date = CURRENT_DATE) AS daily_matches,
          COUNT(*) FILTER (WHERE played_at >= NOW() - INTERVAL '7 days') AS weekly_matches
        FROM matches`),
    ]);

    const system = {
      role: 'system',
      content: `You are the GTR Glory Bot AI Assistant for a Free Fire guild management system.
Only use the real data below. Never invent values. If data is missing, say so.
Action requested: ${action || 'general'}.
Real data:
- Totals: ${JSON.stringify(totals.rows[0])}
- Guilds: ${JSON.stringify(guilds.rows)}
- Recent matches (last 20): ${JSON.stringify(recentMatches.rows)}`
    };

    const reply = await ai.chat([system, ...messages]);
    await query('INSERT INTO activity_logs (level,type,message) VALUES ($1,$2,$3)',
      ['info', 'ai', `AI analysis completed: ${action || 'chat'}`]);
    emit('activity', { level: 'info', type: 'ai', message: `AI analysis completed: ${action || 'chat'}` });
    res.json({ reply });
  } catch (e) { next(e); }
});

// Generic key-value settings
router.get('/kv', async (req, res, next) => {
  try {
    const r = await query('SELECT key,value FROM settings');
    res.json(Object.fromEntries(r.rows.map(x => [x.key, x.value])));
  } catch (e) { next(e); }
});

router.put('/kv', async (req, res, next) => {
  try {
    const entries = Object.entries(req.body || {});
    for (const [key, value] of entries) {
      await query(
        `INSERT INTO settings (key,value) VALUES ($1,$2)
         ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`,
        [key, String(value ?? '')]
      );
    }
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
