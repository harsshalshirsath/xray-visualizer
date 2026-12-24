// The 3D body page: ties the controls and texts to the 3D stage, and offers window.anatomy for the talking guide.
import { Body3D, SWAP } from './body3d.js';
import { GROUPS, TOPICS, HEIGHT, TEETH, WEAK, at } from './ages.js';

const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = { model: 'skeleton', group: 'child', age: 6, topic: -1, side: 'front' };
const view = new Body3D($('#stage'), { pick: (h) => pick(h) });
window.addEventListener('error', () => { if (!view.model) $('#load').textContent = 'The 3D view could not start in this browser.'; });

const years = (a) => (a === 0 ? 'Newborn' : a < 1 ? `${Math.round(a * 12)} months` : `${Number.isInteger(a) ? a : a.toFixed(1)} ${a === 1 ? 'year' : 'years'}`);
const topics = () => TOPICS[S.model][S.group].topics;
const partsOf = () => (view.current()?.parts ?? []).filter((p) => (S.model === 'organs') === (p.model === 'organs') && !(S.model === 'organs' && p.name === 'Brain'));

// ---------- drawing the panel ----------
function panel() {
  all('[data-model]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.model === S.model)); all('[data-group]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.group === S.group)); sides();
  $('#age-row').hidden = S.group !== 'child'; $('#age').value = S.age; ageText();
  $('#intro').textContent = TOPICS[S.model][S.group].intro; $('#inside').hidden = !['heart', 'brain'].includes(S.model); $('#inside').setAttribute('aria-pressed', view.inside);
  $('#topics').innerHTML = topics().map((t, i) => `<div class="topic"><button type="button" aria-expanded="${i === S.topic}" aria-controls="t${i}" data-topic="${i}">${esc(t.t)}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg></button><div id="t${i}" ${i === S.topic ? '' : 'hidden'}><p>${esc(t.d)}</p><p><b>Why:</b> ${esc(t.why)}</p>${t.src.length ? `<p class="fine">${t.src.map(([n, u]) => `<a href="${u}">${esc(n)}</a>`).join(' ')}</p>` : ''}</div></div>`).join('');
  $('#names').innerHTML = [...new Set(partsOf().map((p) => p.name))].sort().map((n) => `<option value="${esc(n)}">`).join('');
  const k = S.model !== 'skeleton' ? [] : S.group === 'child' && S.age < 18 ? [['#e3d4ae', 'Bone'], ['#9fcbd5', 'Cartilage'], ['#0f8f9c', 'Growth plate']] : S.group === 'older' ? [['#e0672c', 'Breaks most often']] : [];
  $('#key').innerHTML = k.map(([c, t]) => `<li><i style="background:${c}"></i>${t}</li>`).join('');
}
function ageText() { $('#age-out').textContent = S.model === 'skeleton' ? `${years(S.age)}, ${Math.round(at(HEIGHT, S.age))} cm` : years(S.age); $('#age').setAttribute('aria-valuetext', $('#age-out').textContent); }
function sides() { all('[data-side]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.side === S.side)); }

function card() {
  const c = $('#card'), h = view.picked; c.hidden = !h; if (!h) return; const { part: p, centre: z } = h, child = S.group === 'child', out = [];
  if (child && z && !z.soft) {
    if (z.round) out.push(z.from < 0 ? 'It has begun to turn to bone before birth.' : `It shows on an X-ray from about ${years(z.from)}.`, `It has its full bony shape at about ${years(z.to)}.`);
    else { if (z.from !== undefined) out.push(z.from < 0 ? 'It holds bone from birth.' : `Bone shows here from about ${z.from ? years(z.from) : 'birth'}.`); out.push(`It joins the rest of the bone at about ${years(z.to)}.`); }
    out.push(S.age < (z.from ?? 0) ? `At ${years(S.age)} it is still cartilage.` : S.age < z.to ? `At ${years(S.age)} it is still growing.` : `At ${years(S.age)} it has finished.`);
  } else if (child && z?.soft) out.push('A gap covered by a tough skin. It closes at about 14 months.');
  else if (child && p.set === 'Teeth') { const n = +p.tag % 10; out.push(n > 5 || S.age >= SWAP[n] ? 'An adult tooth.' : `A milk tooth, through at about ${years(TEETH[n])}. The adult tooth follows at about ${years(SWAP[n])}.`); }
  else if (S.group === 'older' && S.model === 'skeleton') { const w = WEAK.find((x) => (x.key ? x.key === p.key : x.tags.includes(p.tag))); if (w) out.push(`Weak bones often break here: ${w.name}.`); }
  c.innerHTML = `<h3>${esc(z?.name && !z.round ? z.name : p.name)}</h3>${z?.name && !z.round && z.name !== p.name ? `<p>Part of: ${esc(p.name)}</p>` : `<p>${esc(p.set)}</p>`}${out.length ? `<p>${esc(out.join(' '))}</p>` : ''}<button type="button" id="clear">Clear the selection</button>`;
  $('#clear').onclick = () => pick(null);
}

// ---------- actions ----------
let turnNo = 0;
async function show({ model = S.model, group = S.group, age, keep } = {}) {
  const my = ++turnNo, frame = model !== S.model || group !== S.group || !view.model || (age !== undefined && +age !== S.age);
  Object.assign(S, { model, group }); if (age !== undefined) S.age = Math.max(0, Math.min(18, +age || 0)); if (!keep) { S.topic = -1; view.show = null; view.inside = false; } view.picked = null;
  panel(); const need = model === 'organs' ? 'skeleton' : model; if (!view.models[need]) { $('#load').hidden = false; $('#load').textContent = 'Loading the 3D model'; }
  try { await view.load(model); } catch { if (my === turnNo) { $('#load').hidden = false; $('#load').textContent = 'The 3D model did not load. Check your connection and reload the page.'; } return false; }
  if (my !== turnNo) return false; $('#load').hidden = true; Object.assign(view, { model, group, age: group === 'child' ? S.age : GROUPS[group].age }); view.update(); panel(); card();
  if (frame && !keep) { S.side = 'front'; whole(); } link(); return true;
}
const stagePart = () => view.current().parts.filter((p) => p.model === 'organs' && p.name !== 'Brain' || /Ribs/.test(p.set));
function whole() { view.frame(S.side, S.model === 'organs' ? stagePart() : null); sides(); }
function setAge(a) { S.age = Math.max(0, Math.min(18, +a || 0)); view.age = S.age; view.update(); ageText(); card(); clearTimeout(setAge.t); setAge.t = setTimeout(() => { if (S.topic < 0 && !view.picked) whole(); panel(); link(); }, 250); }
function pick(h, go) {
  view.picked = h; view.paint(); card(); if (h && go) view.frame(null, [h.part], 2.2);
}
async function topic(i) {
  const t = topics()[i]; if (!t || i === S.topic) { S.topic = -1; view.show = null; view.inside = false; view.paint(); panel(); whole(); return !!t; }
  S.topic = i; view.show = t.show; view.inside = !!t.show.inside; view.picked = null; if (t.age !== undefined && S.group === 'child') { S.age = t.age; view.age = t.age; }
  view.update(); panel(); card(); const w = t.show, parts = w.weak ? partsOf().filter((p) => view.weakOf(p, w.weak)) : w.bones ? partsOf().filter((p) => w.bones.test(p.name)) : null; S.side = w.view && w.view !== 'top' ? w.view : 'front';
  if (w.near) { const b = view.nearBox(w.near, w.size); view.frame('front', null, 1.1, b); } else if (w.weak && WEAK.find((x) => x.id === w.weak).point) view.frame('front', null, 1.3, view.nearBox(WEAK.find((x) => x.id === w.weak).point, 130));
  else if (w.view === 'top') view.frame('top', partsOf().filter((p) => /Skull/.test(p.set)), 1.2);
  else view.frame(S.side, S.model === 'skeleton' && parts?.length ? parts : S.model === 'organs' ? stagePart() : view.current().parts, parts?.length && S.model === 'skeleton' ? 1.5 : 1.04);
  sides(); return true;
}
function find(text) {
  const q = String(text ?? '').trim().toLowerCase(); if (!q) return []; const ps = partsOf(), hit = (f) => ps.filter(f);
  const a = hit((p) => p.name.toLowerCase() === q); return a.length ? a : hit((p) => q.split(/\s+/).every((w) => p.name.toLowerCase().includes(w)));
}
function highlight(text) { const [p] = find(text); if (!p) return null; S.topic = -1; view.show = null; panel(); pick({ part: p }, true); return p.name; }
function link() { const q = new URLSearchParams({ model: S.model, group: S.group, ...(S.group === 'child' ? { age: S.age } : {}) }); history.replaceState(null, '', `?${q}`); }

$('#models').onclick = (e) => { const m = e.target.closest('button')?.dataset.model; if (m) show({ model: m }); };
$('#groups').onclick = (e) => { const g = e.target.closest('button')?.dataset.group; if (g) show({ group: g }); };
$('#age').oninput = (e) => setAge(e.target.value);
$('#topics').onclick = (e) => { const b = e.target.closest('[data-topic]'); if (b) { const i = +b.dataset.topic; topic(i); $(`[data-topic="${i}"]`)?.focus({ preventScroll: true }); if (innerWidth <= 860 && S.topic >= 0) scrollTo({ top: 0, behavior: 'smooth' }); } };
$('.tools').onclick = (e) => { const s = e.target.closest('button')?.dataset.side; if (s) { S.side = s; whole(); } };
$('#inside').onclick = () => { view.inside = !view.inside; view.paint(); $('#inside').setAttribute('aria-pressed', view.inside); };
$('#reset').onclick = () => { S.topic = -1; S.side = 'front'; view.show = null; view.inside = false; view.picked = null; view.paint(); card(); panel(); whole(); };
$('#find').onchange = (e) => { if (e.target.value && !highlight(e.target.value)) e.target.setCustomValidity('No part with that name in this model'); else e.target.setCustomValidity(''); e.target.reportValidity(); };
$('#find').oninput = (e) => e.target.setCustomValidity('');
$('#menu').onclick = (e) => { const o = $('#nav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o); };
{ const list = new Map(Object.values(TOPICS.skeleton.child.topics).flatMap((t) => t.src).map(([n, u]) => [u, n])); $('#sources').innerHTML = [...list].map(([u, n]) => `<a href="${u}">${esc(n)}</a>`).join(''); }

/** Everything the talking guide may do on this page. Each call can be made at any time and returns what happened. See README.md. */
window.anatomy = {
  options: { model: ['skeleton', 'heart', 'brain', 'organs'], group: ['child', 'adult', 'older'], age: '0 to 18, child only', side: ['front', 'back', 'left', 'right', 'top'] },
  show: (o) => show({ ...o, model: TOPICS[o?.model] ? o.model : S.model, group: GROUPS[o?.group] ? o.group : o?.age !== undefined ? 'child' : S.group }),
  topics: () => topics().map((t) => ({ title: t.t, text: t.d, why: t.why })),
  topic: async (title) => { const i = topics().findIndex((t) => t.t.toLowerCase() === String(title).toLowerCase()); return i < 0 ? false : i === S.topic || topic(i); },
  parts: () => partsOf().map((p) => p.name), highlight, clear: () => { $('#reset').click(); return true; },
  view: (side) => { S.side = side; whole(); return true; }, turn: (degrees) => { view.turn(+degrees || 0); return true; }, zoom: (times) => { view.zoom(Math.max(.2, Math.min(5, +times || 1))); return true; }, inside: (on) => { view.inside = !!on; view.paint(); panel(); return true; },
  state: () => ({ model: S.model, group: S.group, age: S.group === 'child' ? S.age : null, topic: topics()[S.topic]?.t ?? null, selected: view.picked?.part.name ?? null, facts: $('#card').hidden ? null : $('#card').innerText })
};
// The same page as one place for the guide (see the list at the top of src/guide-places.js).
anatomy.place = {
  id: 'anatomy', on: () => !!view.current(), title: () => `3D ${S.model} of ${S.group === 'child' ? `a child, ${years(S.age)}` : S.group === 'adult' ? 'an adult' : 'an elderly person'}`,
  parts: () => partsOf().map((p) => ({ id: p.name, name: p.name, also: p.tag })), chosen: () => view.picked?.part.name ?? null, note: (id) => { const t = topics().find((x) => x.show.bones?.test(id)); return t ? `${t.d} ${t.why}` : ''; },
  facts() { return [`Open now: ${this.title()}. An illustration made from one adult body, not a patient.`, TOPICS[S.model][S.group].intro, ...topics().map((t) => `${t.t}: ${t.d} Why: ${t.why}`), $('#card').hidden ? '' : `The visitor has selected: ${$('#card').innerText.replace(/\s*Clear the selection\s*/, '').replace(/\n+/g, '. ')}`].filter(Boolean).join('\n'); },
  problem: () => 'This page shows how a body changes with age. It does not look for injuries. For breaks, open the X-ray reader.', healing: () => 'Healing times are shown for breaks in the X-ray reader.',
  show: (id) => highlight(id), all: () => anatomy.clear(), view: (to) => anatomy.view(to === 'side' ? 'right' : to), reset: () => anatomy.clear(), camera: () => ({ cam: view.cam, target: view.ctl.target, moved() { view.dirty = true; } }),
  async open(id) {
    if (id === 'xray') { location.href = '/app'; return true; }
    const model = { body: 'skeleton', heart: 'heart', 'heart-ct': 'heart', brain: 'brain', 'brain-mri': 'brain', chest: 'organs' }[id]; if (!model) return false; await anatomy.show({ model }); return true;
  },
  get tips() { return S.model === 'skeleton' ? ['Show the left femur', 'Open the heart', 'Turn it around'] : ['Open the skeleton', S.model === 'heart' ? 'Open the brain' : 'Open the heart', 'Turn it around']; }
};
const q = new URLSearchParams(location.search); window.view3d = view;
show({ model: TOPICS[q.get('model')] ? q.get('model') : 'skeleton', group: GROUPS[q.get('group')] ? q.get('group') : 'child', age: q.has('age') ? q.get('age') : 6 }).then(() => dispatchEvent(new Event('anatomy-ready')));
