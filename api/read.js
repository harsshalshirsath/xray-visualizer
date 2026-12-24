// POST /api/read?want=part|breaks&w=..&h=.. with the film as one grey byte per pixel.
import { readPart, readBreaks } from '../server/read.js';
const MAX = 1600, READ = { part: readPart, breaks: readBreaks };
const answer = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request) {
  // Only this site's own pages may use the reader, so others do not spend its free hours.
  if (!['same-origin', null].includes(request.headers.get('sec-fetch-site'))) return answer({ error: 'Not allowed.' }, 403);
  const q = new URL(request.url, 'http://localhost').searchParams, read = Object.hasOwn(READ, q.get('want')) && READ[q.get('want')], w = Number(q.get('w')), h = Number(q.get('h'));
  if (!read || ![w, h].every((n) => Number.isInteger(n) && n >= 8 && n <= MAX)) return answer({ error: 'Bad request.' }, 400);
  if (Number(request.headers.get('content-length')) > w * h) return answer({ error: 'Bad request.' }, 400);
  const gray = new Uint8Array(await request.arrayBuffer()); if (gray.length !== w * h) return answer({ error: 'Bad request.' }, 400);
  try { return answer(await (q.get('want') === 'part' ? read(gray, w, h, undefined, q.get('as')) : read(gray, w, h, q.get('as')))); } catch (e) { console.error(e?.message); return answer({ error: 'The X-ray could not be read.' }, 500); }
}
