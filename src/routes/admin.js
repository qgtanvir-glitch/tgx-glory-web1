const express = require('express');
const { query, pool } = require('../db');
const router = express.Router();
const { emit } = require('../socketBus');

router.get('/overview', async (req, res, next) => {
  try {
    const [bots, guilds, matches, totals] = await Promise.all([
      query('SELECT status, COUNT(*) FROM bots GROUP BY status'),
      query('SELECT COUNT(*)::int AS n, COALESCE(SUM(total_glory),0)::bigint AS glory FROM guilds'),
      query(`SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE played_at::date = CURRENT_DATE)::int AS daily,
          COUNT(*) FILTER (WHERE played_at >= NOW() - INTERVAL '7 days')::int AS weekly,
          COUNT(*) FILTER (WHERE played_at >= date_trunc('month', NOW()))::int AS monthly
        FROM matches`),
      query('SELECT COALESCE(SUM(glory_earned),0)::bigint AS total FROM matches'),
    ]);
    res.json({
      bots: bots.rows,
      guilds: guilds.rows[0],
      matches: matches.rows[0],
      total_glory: totals.rows[0].total,
    });
  } catch (e) { next(e); }
});

router.get('/logs', async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const r = await query('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT $1', [limit]);
    res.json(r.rows);
  } catch (e) { next(e); }
});

router.post('/backup', async (req, res, next) => {
  try {
    const tables = ['bots', 'guilds', 'matches', 'glory_history', 'activity_logs', 'settings'];
    const dump = {};
    for (const t of tables) {
      dump[t] = (await query(`SELECT * FROM ${t}`)).rows;
    }
    dump.exported_at = new Date().toISOString();
    await query('INSERT INTO activity_logs (level,type,message) VALUES ($1,$2,$3)',
      ['info', 'backup', 'Manual database backup exported']);
    emit('activity', { level: 'info', type: 'backup', message: 'Manual database backup exported' });
    res.setHeader('Content-Disposition', `attachment; filename="gtr-glory-backup-${Date.now()}.json"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(dump, null, 2));
  } catch (e) { next(e); }
});

router.post('/db/reset-activity', async (req, res, next) => {
  try {
    await query('DELETE FROM activity_logs');
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
