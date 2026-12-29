/* GTR GLORY BOT — Frontend */
(function () {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  let socket = null;

  // ---------- TOAST ----------
  let toastTimer;
  function toast(msg, type = '') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show ' + type;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast ' + type; }, 3000);
  }

  // ---------- API ----------
  async function api(path, opts = {}) {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) { showLogin(); }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // ---------- AUTH ----------
  function showLogin() {
    $('#shell').classList.add('hidden');
    $('#login').classList.remove('hidden');
  }
  function showApp() {
    $('#login').classList.add('hidden');
    $('#shell').classList.remove('hidden');
    initSocket();
    loadDashboard();
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    $('#login-error').textContent = '';
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: { username: fd.get('username'), password: fd.get('password') },
      });
      showApp();
    } catch (err) {
      $('#login-error').textContent = err.message;
    } finally { btn.disabled = false; }
  });

  $('#logout').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    showLogin();
    if (socket) socket.disconnect();
  });

  // ---------- NAV ----------
  const pageLoaders = {};
  const pageTitles = {};

  $$('.nav-btn').forEach(b => {
    b.addEventListener('click', () => {
      const p = b.dataset.page;
      $$('.nav-btn').forEach(x => x.classList.toggle('active', x === b));
      $$('.page').forEach(s => s.classList.toggle('active', s.id === 'page-' + p));
      $('#page-title').textContent = pageTitles[p] || p;
      $('.sidebar').classList.remove('open');
      if (pageLoaders[p]) pageLoaders[p]();
    });
  });
  $('#menu-toggle').addEventListener('click', () => $('.sidebar').classList.toggle('open'));

  // ---------- SOCKET ----------
  function initSocket() {
    if (socket) return;
    socket = io();
    socket.on('activity', (data) => {
      prependActivity(data);
      if (data.level === 'error') toast(data.message, 'error');
    });
    socket.on('glory', () => { if ($('#page-dashboard').classList.contains('active')) loadDashboard(); });
    socket.on('connect', () => toast('Live connection established', 'success'));
  }

  // ---------- FORMAT ----------
  function fmt(num) { return Number(num || 0).toLocaleString(); }
  function timeAgo(iso) {
    const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }
  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  }

  // ---------- DASHBOARD ----------
  async function loadDashboard() {
    try {
      const d = await api('/api/dashboard');
      $('#d-bot-name').textContent = d.bot.name;
      $('#d-bot-status').innerHTML = d.bot.status === 'online'
        ? '<span class="badge badge-online">● Online</span>'
        : '<span class="badge badge-offline">● Offline</span>';
      $('#d-total-glory').textContent = fmt(d.glory.total);
      $('#d-weekly-glory').textContent = fmt(d.glory.weekly);
      $('#d-monthly-glory').textContent = fmt(d.glory.monthly);
      $('#d-total-matches').textContent = fmt(d.matches.total_matches);
      $('#d-daily-matches').textContent = fmt(d.matches.daily_matches);
      $('#d-guild-count').textContent = fmt(d.guilds.count);
      $('#d-server-status').textContent = '🟢 Online';
      $('#d-uptime').textContent = formatUptime(d.server.uptime);
      $('#d-ai-status').innerHTML = d.ai.configured
        ? '<span class="badge badge-online">Configured</span>'
        : '<span class="badge badge-offline">Not Set</span>';
      $('#d-render-status').innerHTML = d.render.configured
        ? '<span class="badge badge-online">Connected</span>'
        : '<span class="badge badge-offline">Not Set</span>';

      const feed = $('#d-activity');
      if (!d.recent_activity.length) {
        feed.innerHTML = '<div class="empty">No activity yet. Start a bot or record a match.</div>';
      } else {
        feed.innerHTML = d.recent_activity.map(a => `
          <div class="activity-item ${a.level}">
            <span>${escapeHtml(a.message)}</span>
            <span class="time">${timeAgo(a.created_at)}</span>
          </div>`).join('');
      }
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.dashboard = loadDashboard;
  pageTitles.dashboard = 'Dashboard';

  function formatUptime(s) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m ${Math.floor(s % 60)}s`;
  }

  // ---------- BOTS ----------
  async function loadBots() {
    try {
      const bots = await api('/api/bots');
      const el = $('#bots-list');
      if (!bots.length) { el.innerHTML = '<div class="empty">No bots yet. Create one above.</div>'; return; }
      el.innerHTML = bots.map(b => `
        <div class="item">
          <div class="item-info">
            <div class="item-title">
              ${b.avatar_url ? `<img src="${escapeHtml(b.avatar_url)}" style="width:24px;height:24px;border-radius:50%;vertical-align:middle;margin-right:6px">` : ''}
              ${escapeHtml(b.name)}
              <span class="badge badge-${b.status}">${b.status}</span>
            </div>
            <div class="item-sub">Last seen: ${b.last_seen ? timeAgo(b.last_seen) : 'Never'}</div>
          </div>
          <div class="item-actions">
            <button class="btn btn-sm" data-bot-action="start" data-id="${b.id}">Start</button>
            <button class="btn btn-sm" data-bot-action="stop" data-id="${b.id}">Stop</button>
            <button class="btn btn-sm" data-bot-action="restart" data-id="${b.id}">Restart</button>
            <button class="btn btn-sm btn-danger" data-bot-action="delete" data-id="${b.id}">Delete</button>
          </div>
        </div>`).join('');
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.bots = loadBots;
  pageTitles.bots = 'Bot Management';

  $('#bot-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/api/bots', { method: 'POST', body: Object.fromEntries(fd) });
      e.target.reset();
      toast('Bot created', 'success');
      loadBots();
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#bots-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-bot-action]');
    if (!btn) return;
    const { botAction, id } = btn.dataset;
    btn.disabled = true;
    try {
      if (botAction === 'delete') {
        await api(`/api/bots/${id}`, { method: 'DELETE' });
        toast('Bot deleted', 'success');
      } else {
        await api(`/api/bots/${id}/${botAction}`, { method: 'POST' });
        toast(`Bot ${botAction}`, 'success');
      }
      loadBots();
    } catch (err) { toast(err.message, 'error'); }
    finally { btn.disabled = false; }
  });

  // ---------- GUILDS ----------
  async function loadGuilds() {
    try {
      const guilds = await api('/api/guilds');
      const el = $('#guilds-list');
      if (!guilds.length) { el.innerHTML = '<div class="empty">No guilds yet.</div>'; return; }
      el.innerHTML = guilds.map(g => `
        <div class="item">
          <div class="item-info">
            <div class="item-title">${escapeHtml(g.name || g.guild_id)}</div>
            <div class="item-sub">ID: ${escapeHtml(g.guild_id)} · ${fmt(g.member_count)} members · ${fmt(g.total_glory)} glory · ${g.match_count} matches</div>
          </div>
          <div class="item-actions">
            <button class="btn btn-sm btn-danger" data-guild-del="${escapeHtml(g.guild_id)}">Delete</button>
          </div>
        </div>`).join('');
      // Refresh match-form select
      const sel = $('#match-guild-select');
      sel.innerHTML = '<option value="">Select Guild</option>' +
        guilds.map(g => `<option value="${escapeHtml(g.guild_id)}">${escapeHtml(g.name || g.guild_id)}</option>`).join('');
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.guilds = loadGuilds;
  pageTitles.guilds = 'Guild Management';

  $('#guild-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd);
    if (body.member_count === '') delete body.member_count;
    try {
      await api('/api/guilds', { method: 'POST', body });
      e.target.reset();
      toast('Guild added', 'success');
      loadGuilds();
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#guilds-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-guild-del]');
    if (!btn) return;
    if (!confirm('Delete this guild and all its matches?')) return;
    try {
      await api(`/api/guilds/${encodeURIComponent(btn.dataset.guildDel)}`, { method: 'DELETE' });
      toast('Guild deleted', 'success');
      loadGuilds();
    } catch (err) { toast(err.message, 'error'); }
  });

  // ---------- MATCHES ----------
  async function loadMatches() {
    try {
      const matches = await api('/api/matches?limit=100');
      const el = $('#matches-list');
      if (!matches.length) { el.innerHTML = '<div class="empty">No matches recorded yet.</div>'; return; }
      el.innerHTML = matches.map(m => `
        <div class="item">
          <div class="item-info">
            <div class="item-title">${escapeHtml(m.guild_id)} · ${escapeHtml(m.map_name || 'Unknown map')} · ${m.placement ? '#' + m.placement : '—'}</div>
            <div class="item-sub">${m.kills} kills · +${fmt(m.glory_earned)} glory · ${new Date(m.played_at).toLocaleString()}</div>
          </div>
          <div class="item-actions">
            <button class="btn btn-sm btn-danger" data-match-del="${m.id}">Delete</button>
          </div>
        </div>`).join('');
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.matches = loadMatches;
  pageTitles.matches = 'Match History';

  $('#match-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd);
    if (body.placement === '') delete body.placement;
    if (body.kills === '') delete body.kills;
    if (body.glory_earned === '') delete body.glory_earned;
    try {
      await api('/api/matches', { method: 'POST', body });
      e.target.reset();
      toast('Match recorded', 'success');
      loadMatches();
      if ($('#page-dashboard').classList.contains('active')) loadDashboard();
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#matches-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-match-del]');
    if (!btn) return;
    try {
      await api(`/api/matches/${btn.dataset.matchDel}`, { method: 'DELETE' });
      toast('Match deleted', 'success');
      loadMatches();
    } catch (err) { toast(err.message, 'error'); }
  });

  // ---------- GLORY STATS ----------
  async function loadGlory() {
    try {
      const [guilds, history, matches] = await Promise.all([
        api('/api/guilds'),
        api('/api/matches?limit=500'),
      ]);

      // Leaderboard
      const lb = $('#leaderboard');
      if (!guilds.length) {
        lb.innerHTML = '<div class="empty">No guilds yet.</div>';
      } else {
        lb.innerHTML = guilds.map((g, i) => `
          <div class="item">
            <div class="item-info">
              <div class="item-title">#${i + 1} ${escapeHtml(g.name || g.guild_id)}</div>
              <div class="item-sub">${fmt(g.total_glory)} glory · ${g.match_count} matches</div>
            </div>
          </div>`).join('');
      }

      // Chart: glory per day (last 14 days)
      const chart = $('#glory-chart');
      if (!matches.length) {
        chart.innerHTML = '<div class="empty">Record matches to see the glory trend graph.</div>';
        return;
      }
      const bucket = {};
      matches.forEach(m => {
        const d = new Date(m.played_at).toISOString().slice(0, 10);
        bucket[d] = (bucket[d] || 0) + (m.glory_earned || 0);
      });
      const days = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        days.push({ day: key, value: bucket[key] || 0 });
      }
      const max = Math.max(...days.map(d => d.value), 1);
      const w = 600, h = 200, pad = 24;
      const bw = (w - pad * 2) / days.length;
      const bars = days.map((d, i) => {
        const bh = (d.value / max) * (h - pad * 2);
        const x = pad + i * bw + 4;
        const y = h - pad - bh;
        return `<rect x="${x}" y="${y}" width="${bw - 8}" height="${bh}" rx="4" fill="url(#grad)"><title>${d.day}: ${d.value}</title></rect>`;
      }).join('');
      chart.innerHTML = `
        <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#a855f7"/>
              <stop offset="100%" stop-color="#38bdf8"/>
            </linearGradient>
          </defs>
          ${bars}
        </svg>
        <div class="hint" style="text-align:center">Glory earned per day (last 14 days)</div>`;
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.glory = loadGlory;
  pageTitles.glory = 'Glory Statistics';

  // ---------- AI ----------
  const chatHistory = [];
  function renderChat() {
    const el = $('#ai-chat');
    if (!chatHistory.length) { el.innerHTML = '<div class="empty">Ask the AI about your guild performance.</div>'; return; }
    el.innerHTML = chatHistory.map(m => `<div class="msg ${m.role}">${escapeHtml(m.content)}</div>`).join('');
    el.scrollTop = el.scrollHeight;
  }

  async function sendAI(prompt) {
    if (!prompt.trim()) return;
    chatHistory.push({ role: 'user', content: prompt });
    renderChat();
    const btn = $('#ai-form button');
    btn.disabled = true;
    try {
      const data = await api('/api/settings/ai/chat', {
        method: 'POST',
        body: { messages: chatHistory.slice(-10), action: 'chat' },
      });
      chatHistory.push({ role: 'ai', content: data.reply });
      renderChat();
    } catch (err) {
      chatHistory.push({ role: 'ai', content: '⚠️ ' + err.message });
      renderChat();
    } finally { btn.disabled = false; }
  }

  $('#ai-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = e.target.querySelector('input');
    const v = inp.value;
    inp.value = '';
    sendAI(v);
  });

  $$('[data-ai]').forEach(b => {
    b.addEventListener('click', () => sendAI(b.dataset.ai));
  });
  pageLoaders.ai = () => renderChat();
  pageTitles.ai = 'AI Command Center';

  // ---------- RENDER ----------
  async function loadRender() {
    try {
      const status = await api('/api/settings/render');
      const box = $('#render-status');
      if (!status.configured) {
        box.innerHTML = `⚠️ Render API not configured.<br>
          Set <code>RENDER_API_KEY</code> and <code>RENDER_SERVICE_ID</code> in the Render dashboard environment variables.`;
        $('#render-metrics').textContent = '—';
        $('#render-deploys').innerHTML = '<div class="empty">Configure the API first.</div>';
        return;
      }
      box.innerHTML = '⏳ Fetching service status…';
      try {
        const data = await api('/api/settings/render/status');
        box.innerHTML = `✅ Service <b>${escapeHtml(data.service?.name || 'Unknown')}</b> · Status: <b>${escapeHtml(data.service?.suspended ? 'Suspended' : 'Active')}</b>`;
        $('#render-metrics').textContent = JSON.stringify(data.metrics || {}, null, 2);
      } catch (e) {
        box.innerHTML = `⚠️ ${escapeHtml(e.message)}`;
      }
      try {
        const deploys = await api('/api/settings/render/deploys');
        const el = $('#render-deploys');
        if (!Array.isArray(deploys) || !deploys.length) { el.innerHTML = '<div class="empty">No deploys found.</div>'; }
        else {
          el.innerHTML = deploys.slice(0, 10).map(d => `
            <div class="item">
              <div class="item-info">
                <div class="item-title">${escapeHtml(d.deploy?.id?.slice(0, 12) || d.id?.slice(0, 12))}</div>
                <div class="item-sub">${escapeHtml(d.deploy?.status || d.status || '—')} · ${new Date(d.deploy?.createdAt || d.createdAt).toLocaleString()}</div>
              </div>
            </div>`).join('');
        }
      } catch (e) { $('#render-deploys').innerHTML = `<div class="empty">${escapeHtml(e.message)}</div>`; }
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.render = loadRender;
  pageTitles.render = 'Render API';

  const renderActions = {
    'r-start': 'resume',
    'r-stop': 'suspend',
    'r-restart': 'restart',
    'r-deploy': 'deploy',
  };
  Object.entries(renderActions).forEach(([id, action]) => {
    $('#' + id).addEventListener('click', async () => {
      if (!confirm(`Confirm: ${action} service?`)) return;
      const btn = $('#' + id);
      btn.disabled = true;
      try {
        await api(`/api/settings/render/${action}`, { method: 'POST' });
        toast(`Service ${action} triggered`, 'success');
        loadRender();
      } catch (err) { toast(err.message, 'error'); }
      finally { btn.disabled = false; }
    });
  });
  $('#r-refresh').addEventListener('click', loadRender);

  // ---------- ACTIVITY ----------
  function prependActivity(a) {
    const feed = $('#activity-feed');
    if (!feed) return;
    const div = document.createElement('div');
    div.className = 'activity-item ' + (a.level || 'info');
    div.innerHTML = `<span>${escapeHtml(a.message)}</span><span class="time">${timeAgo(a.created_at || a.ts || Date.now())}</span>`;
    feed.prepend(div);
  }

  async function loadActivity() {
    try {
      const logs = await api('/api/admin/logs?limit=200');
      const feed = $('#activity-feed');
      if (!logs.length) { feed.innerHTML = '<div class="empty">No activity logs yet.</div>'; return; }
      feed.innerHTML = logs.map(a => `
        <div class="activity-item ${a.level}">
          <span>${escapeHtml(a.message)}</span>
          <span class="time">${timeAgo(a.created_at)}</span>
        </div>`).join('');
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.activity = loadActivity;
  pageTitles.activity = 'Live Activity';

  $('#a-refresh').addEventListener('click', loadActivity);
  $('#a-clear').addEventListener('click', async () => {
    if (!confirm('Clear all activity logs?')) return;
    try {
      await api('/api/admin/db/reset-activity', { method: 'POST' });
      toast('Activity logs cleared', 'success');
      loadActivity();
    } catch (err) { toast(err.message, 'error'); }
  });

  // ---------- ADMIN ----------
  async function loadAdmin() {
    try {
      const data = await api('/api/admin/overview');
      $('#admin-overview').textContent = JSON.stringify(data, null, 2);
      const logs = await api('/api/admin/logs?limit=50');
      const el = $('#admin-logs');
      if (!logs.length) { el.innerHTML = '<div class="empty">No logs.</div>'; return; }
      el.innerHTML = logs.map(a => `
        <div class="item">
          <div class="item-info">
            <div class="item-title">[${escapeHtml(a.level.toUpperCase())}] ${escapeHtml(a.message)}</div>
            <div class="item-sub">${new Date(a.created_at).toLocaleString()}</div>
          </div>
        </div>`).join('');
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.admin = loadAdmin;
  pageTitles.admin = 'Admin Panel';

  $('#admin-backup').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/admin/backup', { method: 'POST', credentials: 'same-origin' });
      if (!res.ok) throw new Error('Backup failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `gtr-glory-backup-${Date.now()}.json`;
      a.click(); URL.revokeObjectURL(url);
      toast('Backup downloaded', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#admin-clear-logs').addEventListener('click', async () => {
    if (!confirm('Clear all activity logs?')) return;
    try {
      await api('/api/admin/db/reset-activity', { method: 'POST' });
      toast('Logs cleared', 'success');
      loadAdmin();
    } catch (err) { toast(err.message, 'error'); }
  });

  // ---------- SETTINGS ----------
  async function loadSettings() {
    try {
      const kv = await api('/api/settings/kv');
      const form = $('#settings-form');
      if (kv.default_bot_name) form.default_bot_name.value = kv.default_bot_name;
      if (kv.auto_backup) form.auto_backup.value = kv.auto_backup;
      const info = await api('/api/dashboard');
      $('#server-info').textContent = JSON.stringify({
        node_version: 'v18+',
        uptime_seconds: Math.floor(info.server.uptime),
        ai_configured: info.ai.configured,
        render_configured: info.render.configured,
        database: 'PostgreSQL (connected)',
      }, null, 2);
    } catch (e) { toast(e.message, 'error'); }
  }
  pageLoaders.settings = loadSettings;
  pageTitles.settings = 'System Settings';

  $('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('/api/settings/kv', { method: 'PUT', body: Object.fromEntries(fd) });
      toast('Settings saved', 'success');
      loadSettings();
    } catch (err) { toast(err.message, 'error'); }
  });

  // ---------- BOOT ----------
  (async () => {
    try {
      const me = await api('/api/auth/me');
      if (me.user) showApp(); else showLogin();
    } catch { showLogin(); }
  })();
})();
