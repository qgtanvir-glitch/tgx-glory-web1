const express = require('express');
const { query } = require('../db');
const { calcGlory } = require('../glory');
const router = express.Router();
const { emit } = require('../socketBus');

router.get('/', async (req, res, next) => {
  try {
    const { guild_id, limit = 100 } = req.query;
    const params = [];
    let sql = 'SELECT * FROM matches';
    if (guild_id) { sql += ' WHERE guild_id=$1'; params.push(guild_id); }
    sql += ` ORDER BY played_at DESC LIMIT $${params.length + 1}`;
    params.push(Math.min(Number(limit) || 100, 500));
    const r = await query(sql, params);
    res.json(r.rows);
  } catch (e) { next(e); }
});

router.post('/', async (req, res, next) => {
  try {
    const { guild_id, map_name, placement, kills = 0, glory_earned, notes, played_at } = req.body;
    if (!guild_id) return res.status(400).json({ error: 'guild_id is required' });
    const guild = await query('SELECT guild_id FROM guilds WHERE guild_id=$1', [guild_id]);
    if (!guild.rowCount) return res.status(404).json({ error: 'Guild not found. Add it in Guild Management first.' });

    const finalGlory = glory_earned != null
      ? Number(glory_earned)
      : calcGlory({ placement: Number(placement) || 10, kills: Number(kills), map: map_name });

    if (Number.isNaN(finalGlory) || finalGlory < 0) {
      return res.status(400).json({ error: 'Invalid glory value' });
    }

    const m = await query(
      `INSERT INTO matches (guild_id,map_name,placement,kills,glory_earned,notes,played_at)
       VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz,NOW())) RETURNING *`,
      [guild_id, map_name || null, placement ?? null, kills, finalGlory, notes || null, played_at || null]
    );

    await query('UPDATE guilds SET total_glory = total_glory + $1 WHERE guild_id=$2',
      [finalGlory, guild_id]);

    const total = await query('SELECT total_glory FROM guilds WHERE guild_id=$1', [guild_id]);
    await query('INSERT INTO glory_history (guild_id, glory) VALUES ($1,$2)',
      [guild_id, total.rows[0].total_glory]);

    const msg = `Match recorded for ${guild_id}: +${finalGlory} glory`;
    await query('INSERT INTO activity_logs (level,type,message,meta) VALUES ($1,$2,$3,$4)',
      ['info', 'match', msg, { match_id: m.rows[0].id }]);
    emit('activity', { level: 'info', type: 'match', message: msg });
    emit('glory', { guild_id, total: total.rows[0].total_glory });

    res.status(201).json(m.rows[0]);
  } catch (e) { next(e); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const m = await query('DELETE FROM matches WHERE id=$1 RETURNING *', [req.params.id]);
    if (!m.rowCount) return res.status(404).json({ error: 'Match not found' });
    await query('UPDATE guilds SET total_glory = GREATEST(0, total_glory - $1) WHERE guild_id=$2',
      [m.rows[0].glory_earned, m.rows[0].guild_id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
