const API_BASE = 'https://api.render.com/v1';

function key() {
  const k = process.env.RENDER_API_KEY;
  if (!k) throw new Error('RENDER_API_KEY not configured on server');
  return k;
}

async function renderFetch(path, opts = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${key()}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`Render API ${res.status}: ${data?.message || text}`);
  return data;
}

const serviceId = () => {
  const id = process.env.RENDER_SERVICE_ID;
  if (!id) throw new Error('RENDER_SERVICE_ID not configured');
  return id;
};

module.exports = {
  getService: () => renderFetch(`/services/${serviceId()}`),
  getServiceDeploys: () => renderFetch(`/services/${serviceId()}/deploys?limit=10`),
  suspendService: () => renderFetch(`/services/${serviceId()}/suspend`, { method: 'POST' }),
  resumeService: () => renderFetch(`/services/${serviceId()}/resume`, { method: 'POST' }),
  restartService: () => renderFetch(`/services/${serviceId()}/restart`, { method: 'POST' }),
  triggerDeploy: () => renderFetch(`/services/${serviceId()}/deploys`, {
    method: 'POST',
    body: JSON.stringify({ clearCache: 'do_not_clear' }),
  }),
  getMetrics: () => renderFetch(`/metrics?resource=${serviceId()}`),
  isConfigured: () => Boolean(process.env.RENDER_API_KEY && process.env.RENDER_SERVICE_ID),
};
