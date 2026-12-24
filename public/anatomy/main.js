// The 3D body page: ties the controls and texts to the 3D stage, and offers window.anatomy for the talking guide.
import { Body3D, SWAP } from './body3d.js';
import { GROUPS, TOPICS, HEIGHT, TEETH, WEAK, ROUND, at } from './ages.js';
import { Lens } from './lens.js';
import { Names } from './names.js';
import { partFacts, shortName } from './parts.js';

const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = { model: 'skeleton', group: 'child', age: 6, topic: -1, side: 'front' };
const HEAD = { skeleton: { child: ['A child is not', 'a small adult.'], adult: ['Bone is alive.', 'It keeps rebuilding.'], older: ['Same bones,', 'less inside.'] }, heart: ['The pump', 'behind your ribs.'], brain: ['The brain,', 'part by part.'], organs: ['What sits', 'inside you.'] };
const view = new Body3D($('#stage'), { pick: (h) => pick(h) }), lens = new Lens(view, $('#lens')), names = new Names(view, { pick: (p) => pick({ part: p }), usable: (p) => partsOf().includes(p) });
/** Where the model may stand: beside the text on a wide screen, across the whole stage on a phone. */
function room() { const w = view.host.clientWidth, wide = innerWidth > 1000; view.area = wide ? { l: Math.min(540, w * .37), r: 24, t: 96, b: 112 } : { l: 0, r: 0, t: innerWidth > 700 ? 88 : 12, b: 16 }; view.size(); }
room(); new ResizeObserver(() => { room(); if (view.current() && S.topic < 0 && !view.picked) whole(); }).observe($('#stage'));
{ const wide = innerWidth > 1000; lens.move(wide ? .66 : .5, wide ? .6 : .62); }
window.addEventListener('error', () => { if (!view.model) $('#load').textContent = 'The 3D view could not start in this browser.'; });

const years = (a) => (a === 0 ? 'Newborn' : a < 1 ? `${Math.round(a * 12)} months` : `${Number.isInteger(a) ? a : a.toFixed(1)} ${a === 1 ? 'year' : 'years'}`);
const topics = () => TOPICS[S.model][S.group].topics;
const partsOf = () => (view.current()?.parts ?? []).filter((p) => (S.model === 'organs') === (p.model === 'organs') && !(S.model === 'organs' && p.name === 'Brain'));

// ---------- drawing the panel ----------
function panel() {
  all('[data-model]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.model === S.model)); all('[data-group]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.group === S.group)); sides();
  $('#age-row').hidden = S.group !== 'child'; $('#age').value = S.age; ageText();
  $('#intro').textContent = TOPICS[S.model][S.group].intro; $('#inside').hidden = !['heart', 'brain'].includes(S.model); $('#inside').setAttribute('aria-pressed', view.inside);
  const child = S.group === 'child', bones = S.model === 'skeleton', h = HEAD[S.model][S.group] ?? HEAD[S.model]; $('#head').innerHTML = `${esc(h[0])} <span>${esc(h[1])}</span>`; $('#grow').hidden = !(child && bones); $('#tour').className = `btn ${child && bones ? 'glass' : 'dark'}`;
  $('#topics-for').textContent = `${{ skeleton: 'The skeleton', heart: 'The heart', brain: 'The brain', organs: 'The organs' }[S.model]} of ${{ child: 'a child', adult: 'an adult', older: 'an elderly person' }[S.group]}. Change the model or the age group above to see the rest.`;
  $('#topics').innerHTML = topics().map((t, i) => `<article class="topic"><h3>${esc(t.t)}</h3><div><p>${esc(t.d)}</p><p><b>Why:</b> ${esc(t.why)}</p>${links(t.src)}</div><button type="button" class="btn glass" data-topic="${i}" aria-label="See it in 3D: ${esc(t.t)}">See it in 3D</button></article>`).join('');
  if (panel.of !== S.model) { panel.of = S.model; list(); }
  $('#names').innerHTML = [...new Set(partsOf().map((p) => p.name))].sort().map((n) => `<option value="${esc(n)}">`).join('');
  const k = S.model !== 'skeleton' ? [] : S.group === 'child' && S.age < 18 ? [['#e3d4ae', 'Bone'], ['#9fcbd5', 'Cartilage'], ['#0f8f9c', 'Growth plate']] : S.group === 'older' ? [['#e0672c', 'Breaks most often']] : [];
  $('#key').innerHTML = k.map(([c, t]) => `<li><i style="background:${c}"></i>${t}</li>`).join('');
}
const links = (src) => src?.length ? `<p class="fine">Source: ${src.map(([n, u]) => `<a href="${u}">${esc(n)}</a>`).join(', ')}</p>` : '';
/** Every part of the open model, by group. A left and right pair is one line. */
function list() {
  const sets = new Map(); for (const p of partsOf()) { const t = shortName(p.name), m = sets.get(p.set) ?? sets.set(p.set, new Map()).get(p.set); if (!m.has(t.main)) m.set(t.main, { t, p }); }
  if (!sets.size) { panel.of = null; return; }
  $('#part-list').innerHTML = [...sets].map(([n, m]) => `<details><summary>${esc(n)}<span>${m.size}</span></summary><ul>${[...m.values()].map(({ t, p }) => `<li><button type="button" data-part="${esc(p.name)}">${esc(t.main)}${t.also ? ` <span>${esc(t.also)}</span>` : ''}</button></li>`).join('')}</ul></details>`).join('');
}
function ageText() { $('#age-out').textContent = S.model === 'skeleton' ? `${years(S.age)}, ${Math.round(at(HEIGHT, S.age))} cm` : years(S.age); $('#age').setAttribute('aria-valuetext', $('#age-out').textContent); }
function sides() { all('[data-side]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.side === S.side)); }

function card() {
  const c = $('#card'), h = view.picked, t = topics()[S.topic]; const y = $('#stage').getBoundingClientRect().top; c.hidden = !h && !t; $('#hello').hidden = !c.hidden; $('#first').classList.toggle('reading', !c.hidden);
  { const d = $('#stage').getBoundingClientRect().top - y; if (d && scrollY) scrollBy({ top: d, behavior: 'instant' }); } // on a phone the text above the model changes height
  if (c.hidden) return;
  if (!h) {
    const n = topics().length; c.innerHTML = `<p class="fine">${S.topic + 1} of ${n}</p><h2>${esc(t.t)}</h2><p class="is">${esc(t.d)}</p><p><b>Why:</b> ${esc(t.why)}</p>${links(t.src)}<div class="actions">${n > 1 ? '<button type="button" class="btn dark" data-do="next">Next change</button>' : ''}<button type="button" class="btn glass" data-do="clear">Close</button></div>`; return;
  }
  const { part: p, centre: z } = h, child = S.group === 'child', out = [];
  if (child && z && !z.soft) {
    if (z.round) out.push(z.from < 0 ? 'It has begun to turn to bone before birth.' : `It shows on an X-ray from about ${years(z.from)}.`, `It has its full bony shape at about ${years(z.to)}.`);
    else { if (z.from !== undefined) out.push(z.from < 0 ? 'It holds bone from birth.' : `Bone shows here from about ${z.from ? years(z.from) : 'birth'}.`); out.push(`It joins the rest of the bone at about ${years(z.to)}.`); }
    out.push(S.age < (z.from ?? 0) ? `At ${years(S.age)} it is still cartilage.` : S.age < z.to ? `At ${years(S.age)} it is still growing.` : `At ${years(S.age)} it has finished.`);
  } else if (child && z?.soft) out.push('A gap covered by a tough skin. It closes at about 14 months.');
  else if (child && p.set === 'Teeth') { const n = +p.tag % 10; out.push(n > 5 || S.age >= SWAP[n] ? 'An adult tooth.' : `A milk tooth, through at about ${years(TEETH[n])}. The adult tooth follows at about ${years(SWAP[n])}.`); }
  else if (S.group === 'older' && S.model === 'skeleton') { const w = WEAK.find((x) => (x.key ? x.key === p.key : x.tags.includes(p.tag))); if (w) out.push(`Weak bones often break here: ${w.name}.`); }
  const f = partFacts(p.name), title = z?.name && !z.round ? z.name : p.name, m = title.match(/^(.*?) \((.*)\)$/);
  c.innerHTML = `<p class="fine">${title !== p.name ? `Part of: ${esc(p.name)}` : esc(p.set)}</p><h2>${esc(m ? m[1] : title)}</h2>${m ? `<p class="also">${esc(m[2])}</p>` : ''}${f ? `<p class="is">${esc(f.is)}</p>` : ''}<dl>${out.length ? `<div class="now"><dt>${child ? 'At this age' : 'In older people'}</dt><dd>${esc(out.join(' '))}</dd></div>` : ''}${f?.joins ? `<div><dt>Connects to</dt><dd>${esc(f.joins)}</dd></div>` : ''}${f?.more ? `<div><dt>${esc(f.label)}</dt><dd>${esc(f.more)}</dd></div>` : ''}</dl>${links(f?.src)}<div class="actions"><button type="button" class="btn dark" data-do="near">Zoom in</button><button type="button" class="btn glass" data-do="clear">Close</button></div>`;
}

// ---------- actions ----------
let turnNo = 0;
async function show({ model = S.model, group = S.group, age, keep } = {}) {
  const my = ++turnNo, frame = model !== S.model || group !== S.group || !view.model || (age !== undefined && +age !== S.age);
  Object.assign(S, { model, group }); if (age !== undefined) S.age = Math.max(0, Math.min(18, +age || 0)); if (!keep) { S.topic = -1; view.show = null; view.inside = false; } view.picked = null; stopGrow(); if (frame) names.clear();
  panel(); const need = model === 'organs' ? 'skeleton' : model; if (!view.models[need]) { $('#load').hidden = false; $('#load').textContent = 'Loading the 3D model'; }
  try { await view.load(model); } catch { if (my === turnNo) { $('#load').hidden = false; $('#load').textContent = 'The 3D model did not load. Check your connection and reload the page.'; } return false; }
  if (my !== turnNo) return false; $('#load').hidden = true; Object.assign(view, { model, group, age: group === 'child' ? S.age : GROUPS[group].age }); view.update(); panel(); card();
  if (frame && !keep) { S.side = 'front'; whole(); } names.later(); link(); return true;
}
const stagePart = () => view.current().parts.filter((p) => p.model === 'organs' && p.name !== 'Brain' || /Ribs/.test(p.set));
function whole() { view.frame(S.side, S.model === 'organs' ? stagePart() : null); sides(); }
function setAge(a) { S.age = Math.max(0, Math.min(18, +a || 0)); view.age = S.age; view.update(); ageText(); card(); clearTimeout(setAge.t); setAge.t = setTimeout(() => { if (S.topic < 0 && !view.picked) whole(); panel(); link(); }, 250); }
function pick(h, go) {
  stopGrow(); view.picked = h; if (h) { S.topic = -1; view.show = null; } view.paint(); card(); names.later(60); if (h && go) view.frame(null, [h.part], 2.2);
}
async function topic(i) {
  const t = topics()[i]; if (!t || i === S.topic) { S.topic = -1; view.show = null; view.inside = false; view.paint(); panel(); whole(); return !!t; }
  stopGrow(); S.topic = i; view.show = t.show; view.inside = !!t.show.inside; view.picked = null; if (t.age !== undefined && S.group === 'child') { S.age = t.age; view.age = t.age; }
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
$('#age').oninput = (e) => { stopGrow(); setAge(e.target.value); };
// Birth to 18 in about nine seconds, in a frame that fits the adult, so the child visibly grows into it.
let growing = 0;
function stopGrow() { if (!growing) return; cancelAnimationFrame(growing); growing = 0; names.show($('#b-names').getAttribute('aria-pressed') === 'true'); $('#grow').textContent = 'Watch a child grow'; }
$('#grow').onclick = () => {
  if (growing) { stopGrow(); setAge(S.age); return; } const on = names.on; names.show(false); names.on = false; $('#grow').textContent = 'Stop'; view.show = null; view.picked = null;
  view.age = 18; view.update(); S.side = 'front'; whole(); let t0, last = -1; const run = (t) => { t0 ??= t; const a = Math.min(18, Math.floor((t - t0) / 500 * 4) / 4); if (a !== last) { last = a; S.age = view.age = a; view.update(); $('#age').value = a; ageText(); } if (a < 18) growing = requestAnimationFrame(run); else { stopGrow(); panel(); link(); } }; growing = requestAnimationFrame(run);
};
$('#tour').onclick = () => topic(0);
const up = () => { if (scrollY > innerHeight * .25) scrollTo({ top: 0, behavior: 'smooth' }); };
$('#topics').onclick = (e) => { const b = e.target.closest('[data-topic]'); if (b) { const i = +b.dataset.topic; if (i !== S.topic) topic(i); up(); } };
$('#part-list').onclick = (e) => { const b = e.target.closest('[data-part]'); if (b) { highlight(b.dataset.part); up(); } };
$('#card').onclick = (e) => { const d = e.target.closest('[data-do]')?.dataset.do; if (d === 'clear') $('#reset').click(); else if (d === 'near') view.frame(null, [view.picked.part], 1.8); else if (d === 'next') topic((S.topic + 1) % topics().length); };
$('#b-names').onclick = (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', on); names.show(on); };
$('#b-lens').onclick = (e) => { lens.show(!lens.on); e.currentTarget.setAttribute('aria-pressed', lens.on); };
$('.tools').onclick = (e) => { const s = e.target.closest('button')?.dataset.side; if (s) { S.side = s; whole(); } };
$('#inside').onclick = () => { view.inside = !view.inside; view.paint(); $('#inside').setAttribute('aria-pressed', view.inside); };
$('#reset').onclick = () => { S.topic = -1; S.side = 'front'; view.show = null; view.inside = false; view.picked = null; view.paint(); card(); panel(); whole(); };
$('#find').onchange = (e) => { if (e.target.value && !(highlight(e.target.value) && (up(), true))) e.target.setCustomValidity('No part with that name in this model'); else e.target.setCustomValidity(''); e.target.reportValidity(); };
$('#find').oninput = (e) => e.target.setCustomValidity('');
$('#menu').onclick = (e) => { const o = $('#nav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o); };
{ const list = new Map([...Object.values(TOPICS).flatMap((m) => Object.values(m).flatMap((g) => g.topics))].flatMap((t) => t.src).map(([n, u]) => [u, n])); $('#sources').innerHTML = [...list].map(([u, n]) => `<a href="${u}">${esc(n)}</a>`).join(', '); }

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
  parts: () => partsOf().map((p) => ({ id: p.name, name: p.name, also: p.tag })), chosen: () => view.picked?.part.name ?? null, note: (id) => { const t = topics().find((x) => x.show.bones?.test(id)); const f = partFacts(id); return [f?.is, f?.joins && `Connects to: ${f.joins}`, f?.more && `${f.label}: ${f.more}`, t && `${t.d} ${t.why}`].filter(Boolean).join(' '); },
  facts() { return [`Open now: ${this.title()}. An illustration made from one adult body, not a patient.`, TOPICS[S.model][S.group].intro, ...topics().map((t) => `${t.t}: ${t.d} Why: ${t.why}`), $('#card').hidden ? '' : `The visitor has selected: ${$('#card').innerText.replace(/\s*(Zoom in|Next change)?\s*Close\s*$/, '').replace(/\n+/g, '. ')}`].filter(Boolean).join('\n'); },
  problem: () => 'This page shows how a body changes with age. It does not look for injuries. For breaks, open the X-ray reader.', healing: () => 'Healing times are shown for breaks in the X-ray reader.',
  show: (id) => highlight(id), all: () => anatomy.clear(), view: (to) => anatomy.view(to === 'side' ? 'right' : to), reset: () => anatomy.clear(), camera: () => ({ cam: view.cam, target: view.ctl.target, moved() { view.dirty = true; } }),
  async open(id) {
    if (id === 'xray') { location.href = '/app'; return true; }
    const model = { body: 'skeleton', heart: 'heart', 'heart-ct': 'heart', brain: 'brain', 'brain-mri': 'brain', chest: 'organs' }[id]; if (!model) return false; await anatomy.show({ model }); return true;
  },
  get tips() { return S.model === 'skeleton' ? ['Show the left femur', 'Open the heart', 'Turn it around'] : ['Open the skeleton', S.model === 'heart' ? 'Open the brain' : 'Open the heart', 'Turn it around']; }
};
// ---------- guess the age ----------
const HANDS = [2, 6, 1, 10, 4, 18, 8, 13]; let hand = 0, told = false; // the picture number is the place in this list, plus one
$('#guess-age').oninput = (e) => { $('#guess-out').textContent = e.target.value === '0' ? 'Newborn' : years(+e.target.value); };
$('#guess-go').onclick = () => {
  if (told) { told = false; hand = (hand + 1) % HANDS.length; $('#guess-img').src = `/anatomy/img/xray-${hand + 1}.webp`; $('#guess-go').textContent = 'Check my guess'; $('#guess-say').innerHTML = '<p>Here is a new hand.</p>'; return; }
  told = true; const a = HANDS[hand], off = Math.abs(+$('#guess-age').value - a), wrist = Object.entries(ROUND).slice(0, 8), seen = wrist.filter(([, r]) => r[0] <= a).map(([n]) => n);
  $('#guess-say').innerHTML = `<strong>${years(a)}</strong><p>${off === 0 ? 'Exactly right.' : off === 1 ? 'Very close, one year off.' : `You were ${off} years off.`} ${seen.length === 8 ? a >= 16 ? 'All eight wrist bones show, and the gaps in the fingers have closed.' : 'All eight wrist bones show, but the fingers still have gaps where they grow.' : `${seen.length} of 8 wrist bones show${seen.length ? `: ${seen.join(', ')}` : ''}.`}</p>`; $('#guess-go').textContent = 'Try another hand';
};
const q = new URLSearchParams(location.search); window.view3d = view;
show({ model: TOPICS[q.get('model')] ? q.get('model') : 'skeleton', group: GROUPS[q.get('group')] ? q.get('group') : 'child', age: q.has('age') ? q.get('age') : 6 }).then(() => dispatchEvent(new Event('anatomy-ready')));
