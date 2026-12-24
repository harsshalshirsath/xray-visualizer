import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';

// A stand-in for the Cloudflare database, so the owner's sign-in runs its real SQL.
const db = new DatabaseSync(':memory:'), cloud = createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; b = b && JSON.parse(b); let result = [{ name: 'xray-visualizer-notes', uuid: 'u' }];
  if (q.url.includes('/query')) { const s = db.prepare(b.sql), p = b.params ?? []; result = [/^SELECT/.test(b.sql) ? { results: s.all(...p) } : { results: [], meta: { changes: Number(s.run(...p).changes) } }]; }
  r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ success: true, result }));
});
await new Promise((ok) => cloud.listen(0, '127.0.0.1', ok));
Object.assign(process.env, { CLOUDFLARE_API: `http://127.0.0.1:${cloud.address().port}`, CLOUDFLARE_ACCOUNT_ID: 'id', CLOUDFLARE_API_TOKEN: 'token', OWNER_KEY: 'short1' });
const { GET, POST } = await import('../api/guide.js'); test.after(() => { cloud.closeAllConnections(); cloud.close(); });
let ip = 0; const from = (key) => ({ 'x-real-ip': `10.0.0.${ip++}`, ...(key && { 'x-owner-key': key }) }); // a new address each time, as an attacker would use
const list = (key) => GET(new Request('http://x/api/guide?want=notes', { headers: from(key) })), post = (body, key) => POST(new Request('http://x/api/guide', { method: 'POST', headers: from(key), body: JSON.stringify(body) }));

test('a short password works, and right sign-ins are not counted as wrong ones', async () => {
  assert.equal((await post({ do: 'note', text: 'It is the ulna.' }, 'short1')).status, 200);
  for (let i = 0; i < 25; i++) assert.equal((await list('short1')).status, 200);
  const [n] = (await (await list('short1')).json()).notes; assert.equal(n.status, 'approved');
  assert.equal((await post({ do: 'decide', id: n.id, status: 'rejected', text: n.text })).status, 401);
  assert.equal((await post({ do: 'decide', id: n.id, status: 'rejected', text: n.text }, 'short1')).status, 200);
});
test('wrong passwords lock the sign-in, also when sent at once from many addresses', async () => {
  db.exec('DELETE FROM tries'); const got = await Promise.all(Array.from({ length: 40 }, (_, i) => i % 2 ? list(`wrong${i}`) : post({ do: 'note', text: 'A guess.' }, `wrong${i}`)));
  assert.equal(got.filter((r) => r.status !== 429).length, 20); assert.equal((await list('short1')).status, 429);
  db.prepare('UPDATE tries SET at = ?').run(new Date(Date.now() - 864e5 - 1000).toISOString()); assert.equal((await list('short1')).status, 200);
});
test('visitors cannot save anything', async () => {
  const count = () => db.prepare('SELECT COUNT(*) AS n FROM notes').get().n, before = count();
  assert.equal((await post({ do: 'note', text: 'It is the ulna.' })).status, 401); assert.equal((await list()).status, 401); assert.equal(count(), before);
});
