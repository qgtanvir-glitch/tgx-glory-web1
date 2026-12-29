const express = require('express');
const { query } = require('../db');
const router = express.Router();
const { emit } = require('../socketBus');

router.get('/', async (req, res, next) => {
  try {
    const r = await query('SELECT * FROM bots ORDER BY id DESC');
    res.json(r.rows);
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  try {
    const { name, avatar_url } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Bot name is required' });
    const r = await query(
      'INSERT INTO bots (name, avatar_url) VALUES ($1,$2) RETURNING *',
      [name.trim(), avatar_url || null]
    );
    await query(
      'INSERT INTO activity_logs (level,type,message,meta) VALUES ($1,$2,$3,$4)',
      ['info', 'bot', `Bot "${name}" created`, { id: r.rows[0].id }]
    );
    emit('activity', { level: 'info', type: 'bot', message: `Bot "${name}" created` });
    res.status(201).json(r.rows[0]);
  } catch (e) { next(e); }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const { name, avatar_url } = req.body;
    const r = await query(
      'UPDATE bots SET name=COALESCE($1,name), avatar_url=COALESCE($2,avatar_url) WHERE id=$3 RETURNING *',
      [name ?? null, avatar_url ?? null, req.params.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'Bot not found' });
    res.json(r.rows[0]);
  } catch (e) { next(e); }
});

async function setStatus(id, status) {
  const r = await query(
    'UPDATE bots SET status=$1, last_seen=NOW() WHERE id=$2 RETURNING *',
    [status, id]
  );
  if (!r.rows[0]) throw Object.assign(new Error('Bot not found'), { status: 404 });
  const msg = `Bot "${r.rows[0].name}" ${status}`;
  await query('INSERT INTO activity_logs (level,type,message) VALUES ($1,$2,$3)',
    [status === 'online' ? 'info' : 'warn', 'bot', msg]);
  emit('activity', { level: status === 'online' ? 'info' : 'warn', type: 'bot', message: msg });
  return r.rows[0];
}

router.post('/:id/start', async (req, res, next) => {
  try { res.json(await setStatus(req.params.id, 'online')); } catch (e) { next(e); }
});
router.post('/:id/stop', async (req, res, next) => {
  try { res.json(await setStatus(req.params.id, 'offline')); } catch (e) { next(e); }
});
router.post('/:id/restart', async (req, res, next) => {
  try {
    await setStatus(req.params.id, 'offline');
    setTimeout(() => setStatus(req.params.id, 'online').catch(() => {}), 500);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const r = await query('DELETE FROM bots WHERE id=$1 RETURNING id', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Bot not found' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
