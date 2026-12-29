const express = require('express');
const { query } = require('../db');
const router = express.Router();
const { emit } = require('../socketBus');

router.get('/', async (req, res, next) => {
  try {
    const r = await query(`
      SELECT g.*,
        (SELECT COUNT(*) FROM matches m WHERE m.guild_id=g.guild_id) AS match_count
      FROM guilds g ORDER BY g.total_glory DESC
    `);
    res.json(r.rows);
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  try {
    const { guild_id, name, description, member_count } = req.body;
    if (!guild_id?.trim()) return res.status(400).json({ error: 'guild_id is required' });
    const r = await query(
      `INSERT INTO guilds (guild_id,name,description,member_count)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [guild_id.trim(), name || null, description || null, member_count || 0]
    );
    await query('INSERT INTO activity_logs (level,type,message) VALUES ($1,$2,$3)',
      ['info', 'guild', `Guild tracking started: ${guild_id}`]);
    emit('activity', { level: 'info', type: 'guild', message: `Guild tracking started: ${guild_id}` });
    res.status(201).json(r.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Guild ID already exists' });
    next(e);
  }
});

router.patch('/:guild_id', async (req, res, next) => {
  try {
    const { name, description, member_count } = req.body;
    const r = await query(
      `UPDATE guilds SET name=COALESCE($1,name), description=COALESCE($2,description),
       member_count=COALESCE($3,member_count) WHERE guild_id=$4 RETURNING *`,
      [name ?? null, description ?? null, member_count ?? null, req.params.guild_id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'Guild not found' });
    res.json(r.rows[0]);
  } catch (e) { next(e); }
});

router.delete('/:guild_id', async (req, res, next) => {
  try {
    const r = await query('DELETE FROM guilds WHERE guild_id=$1 RETURNING guild_id', [req.params.guild_id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Guild not found' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
