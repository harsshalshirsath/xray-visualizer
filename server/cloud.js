// The two free Cloudflare services behind the guide: an open language model (Workers AI) and a small private
// database (D1) for corrections. Both use one token, kept in Vercel's settings and never sent to the page.
const { CLOUDFLARE_ACCOUNT_ID: ID, CLOUDFLARE_API_TOKEN: TOKEN } = process.env, API = process.env.CLOUDFLARE_API ?? 'https://api.cloudflare.com/client/v4';
const MODEL = process.env.GUIDE_MODEL ?? '@cf/google/gemma-4-26b-a4b-it', DB = 'xray-visualizer-notes';
export const ready = !!(ID && TOKEN);

async function call(path, body, ms = 10000, stop) {
  const r = await fetch(`${API}/accounts/${ID}/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: stop ? AbortSignal.any([stop, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms) });
  const j = await r.json().catch(() => null); if (r.ok && j && j.success !== false) return j;
  throw Object.assign(new Error(`Cloudflare answered ${r.status}: ${j?.errors?.map((e) => `${e.code} ${e.message}`).join('; ') ?? 'no reason given'}`), { status: r.status });
}

// Most answers take one to five seconds, but now and then one gets stuck. So a second request starts when the first has
// failed or is late, and the first answer counts. Used up free answers (429) are not asked for twice.
const LATE = Number(process.env.GUIDE_LATE ?? 4500), LAST = Number(process.env.GUIDE_LAST ?? 13000);
export function chat(messages) {
  const stop = new AbortController(); let running = 0, second = false, timer;
  return new Promise((ok, no) => {
    const start = (ms) => { running++; once(messages, ms, stop.signal).then(ok, (e) => { running--; if (e.status === 429) no(e); else if (!second) more(); else if (!running) no(e); }); };
    const more = () => { if (second) return; second = true; clearTimeout(timer); start(LAST - LATE); }; timer = setTimeout(more, LATE); start(LAST);
  }).finally(() => { clearTimeout(timer); stop.abort(); });
}
async function once(messages, ms, stop) {
  const j = await call('ai/v1/chat/completions', { model: MODEL, messages, max_completion_tokens: 500, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } }, ms, stop);
  const t = (j.choices ?? j.result?.choices)?.[0]?.message?.content; if (!t) throw new Error('The model sent an empty answer.'); return t;
}

// The database is made the first time it is needed.
let db; const open = () => db ??= (async () => {
  const found = (await call(`d1/database?name=${DB}`)).result.find((d) => d.name === DB) ?? (await call('d1/database', { name: DB })).result;
  await call(`d1/database/${found.uuid}/query`, { sql: 'CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, at TEXT NOT NULL, status TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, about TEXT NOT NULL)' });
  await call(`d1/database/${found.uuid}/query`, { sql: 'CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, at TEXT NOT NULL)' }); return found.uuid;
})().catch((e) => { db = null; throw e; });
export async function sql(q, ...params) { const r = (await call(`d1/database/${await open()}/query`, { sql: q, params: params.map(String) })).result[0]; return Object.assign(r.results ?? [], { changes: r.meta?.changes ?? 0 }); }
