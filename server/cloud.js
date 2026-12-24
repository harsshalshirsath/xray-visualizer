// The two free Cloudflare services behind the guide: an open language model (Workers AI) and a small private
// database (D1) for corrections. Both use one token, kept in Vercel's settings and never sent to the page.
const { CLOUDFLARE_ACCOUNT_ID: ID, CLOUDFLARE_API_TOKEN: TOKEN } = process.env, API = process.env.CLOUDFLARE_API ?? 'https://api.cloudflare.com/client/v4';
const MODEL = process.env.GUIDE_MODEL ?? '@cf/google/gemma-4-26b-a4b-it', DB = 'xray-visualizer-notes';
export const ready = !!(ID && TOKEN);

async function call(path, body, ms = 10000) {
  const r = await fetch(`${API}/accounts/${ID}/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const j = await r.json().catch(() => null); if (r.ok && j && j.success !== false) return j;
  throw Object.assign(new Error(`Cloudflare answered ${r.status}: ${j?.errors?.map((e) => `${e.code} ${e.message}`).join('; ') ?? 'no reason given'}`), { status: r.status });
}

export async function chat(messages) {
  const j = await call('ai/v1/chat/completions', { model: MODEL, messages, max_completion_tokens: 500, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } }, 25000);
  const t = (j.choices ?? j.result?.choices)?.[0]?.message?.content; if (!t) throw new Error('The model sent an empty answer.'); return t;
}

// The database is made the first time it is needed.
let db; const open = () => db ??= (async () => {
  const found = (await call(`d1/database?name=${DB}`)).result.find((d) => d.name === DB) ?? (await call('d1/database', { name: DB })).result;
  await call(`d1/database/${found.uuid}/query`, { sql: 'CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, at TEXT NOT NULL, status TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, about TEXT NOT NULL)' });
  await call(`d1/database/${found.uuid}/query`, { sql: 'CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, at TEXT NOT NULL)' }); return found.uuid;
})().catch((e) => { db = null; throw e; });
export async function sql(q, ...params) { const r = (await call(`d1/database/${await open()}/query`, { sql: q, params: params.map(String) })).result[0]; return Object.assign(r.results ?? [], { changes: r.meta?.changes ?? 0 }); }
