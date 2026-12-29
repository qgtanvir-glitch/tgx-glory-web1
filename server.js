require('dotenv').config();
const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');

const { migrate, query } = require('./src/db');
const { setIO, emit } = require('./src/socketBus');

const app = express();
const server = http.createServer(app);

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(compression());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(session({
  secret: process.env.SESSION_SECRET || 'dev_secret_change_me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 8 },
}));

// Rate limit API
app.use('/api/', rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
}));

// Login rate limit
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 });

// Auth middleware — every /api route except /api/health and /api/auth/* requires login
function requireAuth(req, res, next) {
  if (req.session?.user) return next();
  return res.status(401).json({ error: 'Not authenticated' });
}

app.get('/health', (req, res) => res.json({ ok: true, ts: Date.now() }));

// Auth
app.post('/api/auth/login', loginLimit, async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    const expectedU = process.env.ADMIN_USERNAME || 'admin';
    const expectedP = process.env.ADMIN_PASSWORD;
    if (!expectedP) return res.status(500).json({ error: 'ADMIN_PASSWORD not configured on server' });
    if (username !== expectedU || password !== expectedP) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    req.session.user = { username };
    await query('INSERT INTO activity_logs (level,type,message) VALUES ($1,$2,$3)',
      ['info', 'auth', `Admin login: ${username}`]);
    emit('activity', { level: 'info', type: 'auth', message: `Admin login: ${username}` });
    res.json({ ok: true, user: { username } });
  } catch (e) { next(e); }
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.session?.user || null });
});

// Protected API
app.use('/api/bots', requireAuth, require('./src/routes/bots'));
app.use('/api/guilds', requireAuth, require('./src/routes/guilds'));
app.use('/api/matches', requireAuth, require('./src/routes/matches'));
app.use('/api/settings', requireAuth, require('./src/routes/settings'));
app.use('/api/admin', requireAuth, require('./src/routes/admin'));

// Dashboard summary (aggregates from real DB)
app.get('/api/dashboard', requireAuth, async (req, res, next) => {
  try {
    const [bots, guilds, matches, totals, activity] = await Promise.all([
      query('SELECT * FROM bots ORDER BY id ASC'),
      query('SELECT * FROM guilds ORDER BY total_glory DESC'),
      query(`SELECT
          COUNT(*)::int AS total_matches,
          COUNT(*) FILTER (WHERE played_at::date = CURRENT_DATE)::int AS daily_matches,
          COUNT(*) FILTER (WHERE played_at >= NOW() - INTERVAL '7 days')::int AS weekly_matches,
          COUNT(*) FILTER (WHERE played_at >= date_trunc('month', NOW()))::int AS monthly_matches,
          COALESCE(SUM(glory_earned),0)::bigint AS total_glory,
          COALESCE(SUM(glory_earned) FILTER (WHERE played_at >= NOW() - INTERVAL '7 days'),0)::bigint AS weekly_glory,
          COALESCE(SUM(glory_earned) FILTER (WHERE played_at >= date_trunc('month', NOW())),0)::bigint AS monthly_glory
        FROM matches`),
      query('SELECT COALESCE(SUM(total_glory),0)::bigint AS guild_glory, COUNT(*)::int AS guild_count FROM guilds'),
      query('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 20'),
    ]);

    const onlineBot = bots.rows.find(b => b.status === 'online');

    res.json({
      bot: {
        name: onlineBot?.name || bots.rows[0]?.name || 'No bot configured',
        status: onlineBot ? 'online' : 'offline',
        bot_count: bots.rows.length,
      },
      glory: {
        total: Number(matches.rows[0].total_glory),
        weekly: Number(matches.rows[0].weekly_glory),
        monthly: Number(matches.rows[0].monthly_glory),
        guild_total: Number(totals.rows[0].guild_glory),
      },
      matches: matches.rows[0],
      guilds: {
        count: totals.rows[0].guild_count,
        top: guilds.rows[0] || null,
        all: guilds.rows,
      },
      server: { status: 'online', uptime: process.uptime() },
      ai: { configured: Boolean(process.env.AI_API_KEY) },
      render: { configured: Boolean(process.env.RENDER_API_KEY && process.env.RENDER_SERVICE_ID) },
      recent_activity: activity.rows,
    });
  } catch (e) { next(e); }
});

// Static frontend
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handler
app.use((err, req, res, next) => {
  console.error('[ERR]', err);
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Server error' });
});

// Socket.IO
setIO(server);

// Boot
const PORT = process.env.PORT || 10000;
(async () => {
  try {
    await migrate();
    server.listen(PORT, () => console.log(`[GTR] GTR GLORY BOT running on :${PORT}`));
  } catch (e) {
    console.error('Startup failed:', e);
    process.exit(1);
  }
})();
