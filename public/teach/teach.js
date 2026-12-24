// The admin's page: sign in, add instructions, look through what was saved, download X-ray readings for training.
const $ = (s) => document.querySelector(s), box = { get: () => sessionStorage.getItem('guide-owner') ?? localStorage.getItem('guide-owner'), clear() { sessionStorage.removeItem('guide-owner'); localStorage.removeItem('guide-owner'); } };
let notes = []; const say = (t) => { $('#msg').textContent = t; };
async function api(body, key = box.get()) { const r = await fetch(`/api/guide${body ? '' : '?want=notes'}`, { method: body ? 'POST' : 'GET', headers: { 'x-owner-key': key ?? '', ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) }), j = await r.json().catch(() => ({ error: 'The server did not answer.' })); if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status }); return j; }
const run = async (f) => { try { await f(); } catch (e) { say(e.message); if (e.status === 401) { box.clear(); show(false); } } };
function show(on) { $('#key').hidden = on; $('#in').hidden = !on; }
async function load() { notes = (await api()).notes; show(true); draw(); }

function draw() {
  const list = $('#list'); list.replaceChildren();
  for (const [status, title, none] of [['new', 'To check', 'Nothing is waiting.'], ['approved', 'In use', 'Nothing yet.'], ['rejected', 'Taken out', 'Nothing yet.']]) {
    const L = notes.filter((n) => n.status === status), h = document.createElement('h2'); h.textContent = `${title} (${L.length})`; list.append(h); if (!L.length) { const p = document.createElement('p'); p.className = 'soft'; p.textContent = none; list.append(p); }
    for (const n of L) {
      const d = document.createElement('div'); d.className = 'card'; d.innerHTML = `<p class="soft"></p><label>Correction<textarea rows="3" maxlength="600"></textarea></label><details><summary>What it is about</summary><pre></pre></details><div class="row"></div>`;
      d.querySelector('p').textContent = `${n.kind === 'film' ? n.about.film?.verdict === 'right' ? 'X-ray reading, right' : 'X-ray reading, wrong' : 'About an answer'}, ${new Date(n.at).toLocaleString()}`; const t = d.querySelector('textarea'); t.value = n.text;
      const a = n.about, x = [a.asked && `Asked: ${a.asked}`, a.answered && `Answered: ${a.answered}`, a.facts && `Facts at the time:\n${a.facts}`, a.film && `Film: ${JSON.stringify(a.film)}`].filter(Boolean).join('\n\n'); if (x) d.querySelector('pre').textContent = x; else d.querySelector('details').remove();
      for (const [to, label] of [['approved', status === 'approved' ? 'Save changes' : 'Approve'], ['rejected', 'Take out']]) { if (to === 'rejected' && status === 'rejected') continue; const b = document.createElement('button'); b.type = 'button'; b.className = `btn${to === 'approved' ? ' primary' : ''}`; b.textContent = label; b.onclick = () => run(async () => { b.disabled = true; try { await api({ do: 'decide', id: n.id, status: to, text: t.value }); say('Saved.'); await load(); } finally { b.disabled = false; } }); d.querySelector('.row').append(b); }
      list.append(d);
    }
  }
}
$('#key').onsubmit = (e) => { e.preventDefault(); run(async () => { const k = $('#key input').value.trim(); say('Opening.'); await api(null, k); ($('#key [type=checkbox]').checked ? localStorage : sessionStorage).setItem('guide-owner', k); $('#key').reset(); await load(); say(''); }); };
$('#add').onsubmit = (e) => { e.preventDefault(); run(async () => { await api({ do: 'note', kind: 'answer', text: $('#add textarea').value }); $('#add').reset(); say('Saved. The guide uses it within about a minute.'); await load(); }); };
$('#out').onclick = () => { box.clear(); notes = []; $('#list').replaceChildren(); show(false); say('Signed out.'); };
$('#down').onclick = () => { const L = notes.filter((n) => n.kind === 'film' && n.status === 'approved'); if (!L.length) return say('No approved X-ray readings yet.'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(L.map(({ id, at, text, about }) => ({ id, at, text, ...about.film, facts: about.facts })), null, 1)], { type: 'application/json' })); a.download = 'xray-readings.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
if (box.get()) run(load);
