async function chat(messages) {
  const key = process.env.AI_API_KEY;
  const url = process.env.AI_API_URL || 'https://api.openai.com/v1/chat/completions';
  const model = process.env.AI_MODEL || 'gpt-4o-mini';
  if (!key) {
    const err = new Error('AI_API_KEY is not configured on the server');
    err.status = 503;
    throw err;
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, temperature: 0.4 }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `AI API ${res.status}`);
    err.status = 502;
    throw err;
  }
  return data.choices?.[0]?.message?.content ?? '';
}

module.exports = { chat };
