// Runs the whole app on this computer, the server part too: npm install, then npm start.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { POST } from '../api/read.js';
const ROOT = decodeURIComponent(new URL('../public/', import.meta.url).pathname), PORT = process.env.PORT || 8765;
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.csv': 'text/csv', '.txt': 'text/plain' };
createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/api/read') {
    if (req.method !== 'POST') { res.writeHead(405).end(); return; }
    const parts = []; for await (const p of req) parts.push(p);
    const r = await POST(new Request(url, { method: 'POST', headers: req.headers, body: Buffer.concat(parts) })); res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer())); return;
  }
  if (url.pathname === '/') { res.writeHead(307, { Location: '/about/' }).end(); return; } // the same two rules as in vercel.json
  if (url.pathname === '/app') url.pathname = '/index.html';
  const path = normalize(decodeURIComponent(url.pathname)); try { const b = await readFile(join(ROOT, path.endsWith('/') ? `${path}index.html` : path)); res.writeHead(200, { 'Content-Type': TYPE[extname(path) || '.html'] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }).end(b); } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
