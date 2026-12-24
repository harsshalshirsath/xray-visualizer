import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

// A stand-in for the AI service that gets stuck or fails. Each entry of plan is one request: 'ok', 'stuck' or a status.
let plan = [], asked = 0; const reply = JSON.stringify({ choices: [{ message: { content: '{"say":"Here.","do":[]}' } }] });
const cloud = createServer((q, r) => { q.resume(); if (!q.url.includes('chat')) return; asked++; const p = plan.shift() ?? 'ok'; if (p === 'stuck') return; r.writeHead(p === 'ok' ? 200 : p, { 'Content-Type': 'application/json' }); r.end(p === 'ok' ? reply : '{"success":false}'); }); // the database never answers
await new Promise((ok) => cloud.listen(0, '127.0.0.1', ok));
Object.assign(process.env, { CLOUDFLARE_API: `http://127.0.0.1:${cloud.address().port}`, CLOUDFLARE_ACCOUNT_ID: 'id', CLOUDFLARE_API_TOKEN: 'token', GUIDE_LATE: '200', GUIDE_LAST: '700' });
const { POST } = await import('../api/guide.js'); test.after(() => { cloud.closeAllConnections(); cloud.close(); });
const ask = async (...p) => { plan = p; asked = 0; const r = await POST(new Request('http://x/api/guide', { method: 'POST', body: JSON.stringify({ do: 'ask', question: 'Why?' }) })); return [r.status, asked, await r.json()]; };

test('a slow database does not hold up an answer', async () => { const t = Date.now(), [s, n] = await ask('ok'); assert.deepEqual([s, n], [200, 1]); assert.ok(Date.now() - t < 2500); });
test('a stuck or failed request is asked once more', async () => { for (const p of ['stuck', 500]) { const [s, n, j] = await ask(p, 'ok'); assert.deepEqual([s, n, j.say], [200, 2, 'Here.']); } });
test('when nothing answers, a clear message comes in time', async () => {
  const [s, n, j] = await ask('stuck', 'stuck'); assert.deepEqual([s, n], [504, 2]); assert.match(j.error, /slow/); assert.deepEqual((await ask(500, 500)).slice(0, 2), [502, 2]);
});
test('used up answers are not asked for twice', async () => { assert.deepEqual((await ask(429)).slice(0, 2), [429, 1]); });
