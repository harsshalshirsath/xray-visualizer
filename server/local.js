// Runs the whole app on this computer, the server part too: npm install, then npm start.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import * as read from '../api/read.js';
import * as guide from '../api/guide.js';
const ROOT = decodeURIComponent(new URL('../public/', import.meta.url).pathname), PORT = process.env.PORT || 8765, API = { '/api/read': read, '/api/guide': guide };
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.csv': 'text/csv', '.txt': 'text/plain' };
createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const api = Object.hasOwn(API, url.pathname) && API[url.pathname];
  if (api) {
    const run = ['GET', 'POST'].includes(req.method) && api[req.method]; if (!run) { res.writeHead(405).end(); return; }
    const parts = []; for await (const p of req) parts.push(p);
    const r = await run(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(parts) : undefined })); res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer())); return;
  }
  if (url.pathname === '/') { res.writeHead(307, { Location: '/about/' }).end(); return; } // the same two rules as in vercel.json
  if (url.pathname === '/app') url.pathname = '/index.html';
  const path = normalize(decodeURIComponent(url.pathname)); try { const b = await readFile(join(ROOT, path.endsWith('/') ? `${path}index.html` : path)); res.writeHead(200, { 'Content-Type': TYPE[extname(path) || '.html'] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }).end(b); } catch { res.writeHead(404).end('Not found'); }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
