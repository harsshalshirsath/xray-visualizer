// The 3D views that the guide can talk about and move. Every view has the same small set of functions, so a new
// one, such as another anatomy section, only has to call guide.add(place). See "The talking guide" in the README.
//   on()            is this view on the screen?
//   title()         a few words for what is open
//   parts()         [{ id, name, also }]
//   chosen()        id of the selected part, or null
//   note(id)        one or two sentences about a part, or ''
//   facts()         plain lines of text for the AI: what is open, what is known about it
//   show(id), only(id), hide(id), all(), view(to), break(), names(on), spread(on), reset(), open(id), tips   may be missing
//   camera()        { cam, target, moved() } for turning and zooming
import * as THREE from 'three';
import { boneInfo } from './info.js';
import { SCANS, noteFor } from './scans.js';

const text = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent.replace(/\s+/g, ' ').trim(); };
const tab = () => document.body.dataset.tab;
const line = (facts, name) => facts.split('\n').find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2);

export function xrayPlace(xv) {
  const v = xv.viewer, S = xv.S, dir = () => v.camera.position.clone().sub(v.controls.target).toArray(), info = (k) => v.bones.has(k) || S.placements?.[k] ? boneInfo(k) : null;
  const broken = () => S.fractures.length && S.placements ? xv.facts(null) : '';
  return {
    id: 'xray', on: () => tab() === 'xray',
    title: () => S.sample ? `Sample X-ray: ${S.sample.title}` : S.film ? 'An X-ray opened by the visitor' : 'No X-ray is open',
    parts: () => [...v.bones.values()].map((b) => ({ id: b.key, name: S.standard?.[b.key] ?? boneInfo(b.key).name, also: b.name })),
    chosen: () => S.selected,
    note: (k) => { const i = !S.standard && info(k); return i ? `${i.what} What to look for: ${i.watch}` : ''; },
    facts() {
      const out = [this.title()], b = broken(); if (S.standard || S.preview) out.push('The 3D shows standard bones. They are not matched to this film.');
      const seen = text(xv.findText()); if (seen) out.push(`Break finder: ${seen}`); if (S.sample?.alert) out.push(`Warning about this sample: ${S.sample.alert}`); if (S.sample?.note) out.push(`About this sample: ${S.sample.note}`);
      if (b) out.push(b); else if (!seen) out.push('No break is marked, and the film was not checked for breaks.');
      if (S.selected && S.selected !== S.fractures[S.active]?.bone && info(S.selected)) out.push(`The visitor has selected: ${info(S.selected).name}. ${this.note(S.selected)}`); return out.join('\n');
    },
    // Spoken answers from the same facts, for when no AI service answers.
    problem() {
      const b = broken(), seen = text(xv.findText()); if (!S.film) return 'No X-ray is open yet. Open one, or pick a sample above the film.';
      if (!b) return seen || (S.opened ? 'This X-ray has not been read yet. Press Process X-ray first.' : 'No break is marked on this film. That does not mean the bone is whole.');
      return `${line(b, 'Bone')}: ${line(b, 'Break')}. ${/^a computer/.test(line(b, 'Found by') ?? '') ? 'A computer model marked it, and it can be wrong.' : S.sample ? 'The line was drawn by eye for this sample, not by a radiologist.' : 'It was marked by hand.'}${S.fractures.length > 1 ? ` ${S.fractures.length} break lines are marked in all.` : ''}${S.sample?.alert ? ` ${S.sample.alert}` : ''}`;
    },
    healing() { const b = broken(); return b ? `For an adult, this kind of break usually takes ${line(b, 'Usual healing time, adult').replace(/^A/, 'a')}. That is a published range, not a forecast for one patient.` : 'No break is marked on this film, so there is no healing time to give.'; },
    show(k) { xv.select(k); v.look(dir(), v.camera.up.toArray(), [k], 1.9); }, only(k) { if (document.body.dataset.mode !== 'advanced') xv.setMode('advanced'); xv.select(k); v.isolate = true; v.apply(); v.look(dir(), v.camera.up.toArray(), [k], 1.3); xv.ui(); },
    hide(k) { if (document.body.dataset.mode !== 'advanced') xv.setMode('advanced'); v.hidden.add(k); v.apply(); xv.ui(); }, all() { v.hidden.clear(); v.isolate = false; v.explode = 0; v.apply(); xv.setView('film'); xv.ui(); },
    view(to) { if (!S.placements && !S.preview) v.look({ front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0.001], top: [0, 1, 0.001], below: [0, -1, 0.001] }[to] ?? [1, 0, 0.001], to === 'top' ? [0, 0, -1] : to === 'below' ? [0, 0, 1] : [0, 1, 0]); else if (to === 'left' || to === 'right') v.look([to === 'left' ? -1 : 1, 0, 0.001]); else xv.setView({ front: 'film' }[to] ?? to); },
    break() { if (!S.fractures.length || !S.placements) return false; xv.select(S.fractures[S.active].bone); xv.setView('break'); xv.ui(); },
    names(on) { v.names = on ? 'all' : 'selected'; document.querySelector('#names').setAttribute('aria-pressed', on); v.dirty = true; }, spread(on) { if (on && document.body.dataset.mode !== 'advanced') xv.setMode('advanced'); v.explode = on ? 0.6 : 0; v.apply(); v.look(dir(), v.camera.up.toArray()); xv.ui(); },
    reset: () => xv.resetView(), camera: () => ({ cam: v.camera, target: v.controls.target, moved() { v.dirty = true; } })
  };
}

// Named parts of a scan, and the whole body, share one kind of 3D view.
function partsPlace({ id, on, title, pv, pick, facts, reset, names, turned }) {
  const at = (i) => pv()?.parts[i], ready = () => !!pv()?.parts.length;
  return {
    id, on, title, parts: () => (pv()?.parts ?? []).map((p, i) => ({ id: i, name: p.name, also: p.tag })), chosen: () => ready() && pv().sel >= 0 ? pv().sel : null,
    note: (i) => { const p = at(i); if (!p) return ''; const b = p.key && boneInfo(p.key); return b ? `${b.what} What to look for: ${b.watch}` : noteFor(p.name); },
    facts() { const i = this.chosen(), p = i !== null && at(i); return [`Open now: ${title()}`, facts(), p ? `The visitor has selected: ${p.name}, in the group ${p.group}. ${this.note(i)}` : ''].filter(Boolean).join('\n'); },
    problem: () => id === 'body' ? 'Click a numbered mark to see that injury. Nothing is marked by the app itself on this skeleton.' : 'The app does not look for injuries or disease on CT and MRI scans. It only names the parts. For breaks, open an X-ray.',
    healing: () => 'Healing times are shown for breaks on an X-ray. Open one in the X-ray tab first.',
    show(i) { pv().isolate = false; at(i).on = true; pick(i); pv().view('same', i + 1); }, only(i) { at(i).on = true; pick(i); pv().isolate = true; pv().apply(); pv().view('same', i + 1); }, hide(i) { at(i).on = false; if (pv().sel === i) pick(-1); pv().apply(); },
    all() { pv().parts.forEach((p) => { p.on = !p.off; }); pv().isolate = false; pick(-1); pv().apply(); pv().view('front'); }, view(to) { to = to === 'side' ? 'left' : to; pv().view(to); turned(to); },
    names, spread(on) { pv().explode = on ? 0.5 : 0; pv().apply(); pv().view('same'); }, reset, camera: () => ({ cam: pv().cam, target: pv().ctl.target, moved() { pv().dirty = true; } })
  };
}
const press = (sel, on) => { const b = document.querySelector(sel); if (b && (b.getAttribute('aria-pressed') === 'true') !== on) b.click(); }, choose = (sel, v) => { const s = document.querySelector(sel); if (s) s.value = v; };
export const scanPlace = (xv) => partsPlace({ id: 'scan', on: () => tab() === 'scan' && !!xv.scan, title: () => { const s = xv.scan?.scan; return s ? `${s.name}. ${s.sub ?? ''}` : 'A scan that is still loading'; }, pv: () => xv.scan?.pv, pick: (i) => xv.scan.select(i), facts: () => `${xv.scan?.scan?.note ?? ''} The app names the parts of scans. It does not look for injuries or disease on them.`.trim(), reset: () => document.querySelector('#sc-whole').click(), names: (on) => press('#sc-names', on), turned: (to) => choose('#sc-turn', to) });
export const bodyPlace = (xv) => partsPlace({ id: 'body', on: () => tab() === 'body' && !!xv.body, title: () => 'Whole body: a standard adult skeleton, not a patient', pv: () => xv.body?.pv, pick: (i) => xv.body.pick(i), facts: () => (xv.body?.list ?? []).map((j, i) => `Injury ${i + 1} marked by the visitor: ${j.title}. ${j.detail}`).join('\n'), reset: () => document.querySelector('#wb-whole').click(), names: (on) => press('#wb-names', on), turned: (to) => choose('#wb-turn', to) });

// Opens a view by its short name: xray, body, or the id of a scan.
export async function openPlace(xv, id) {
  if (id === 'xray') return xv.setTab('xray'); if (id === 'body') { if (document.body.dataset.mode !== 'advanced') xv.setMode('advanced'); await xv.setTab('body'); for (let i = 0; i < 100 && !xv.body; i++) await new Promise((r) => setTimeout(r, 100)); await xv.body?.ready; return; }
  if (!SCANS.some((s) => s.id === id)) return false; await xv.setTab('scan'); if (xv.scan.scan?.id !== id) xv.scan.open(id);
  for (let i = 0; i < 100 && !(xv.scan.scan?.id === id && (!xv.scan.scan.parts || xv.scan.pv.parts.length)); i++) await new Promise((r) => setTimeout(r, 100));
}
// Named parts that are not in the open view, so that "show the mitral valve" works from anywhere.
let index; export const elsewhere = () => index ??= Promise.all([['heart', 'scans/heart.json'], ['brain', 'scans/brain.json'], ['teeth', 'scans/teeth.json'], ['body', 'body/body.json']].map(async ([place, u]) => (await (await fetch(new URL(`../${u}`, import.meta.url))).json()).parts.map((p, i) => ({ id: `${place}:${i}`, place, at: i, name: p.name, also: p.tag })))).then((l) => l.flat()).catch(() => { index = null; return []; });

// ---------- moving any of the cameras ----------

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches; let job = 0, spinning = false;
function orbit({ cam, target, moved }, az, el, k = 1) {
  const o = cam.position.clone().sub(target), up = cam.up.clone().normalize(), flat = new THREE.Vector3().crossVectors(up, o).normalize(), now = o.angleTo(up), to = Math.min(Math.PI - 0.05, Math.max(0.05, now - el));
  o.applyAxisAngle(flat, to - now).applyAxisAngle(up, az).multiplyScalar(k); cam.position.copy(target).add(o); cam.lookAt(target); moved();
}
export function glide(camera, az, el, k = 1) {
  spinning = false; const id = ++job; if (still()) return orbit(camera, az, el, k); const n = 24; let i = 0;
  const step = () => { if (id !== job) return; orbit(camera, az / n, el / n, k ** (1 / n)); if (++i < n) requestAnimationFrame(step); }; step();
}
export function spin(camera) { const id = ++job; spinning = true; let last = performance.now(); const step = (t) => { if (id !== job || !spinning) return; orbit(camera(), Math.min(50, Math.max(0, t - last)) * 0.0006, 0); last = t; requestAnimationFrame(step); }; requestAnimationFrame(step); }
export function halt() { job++; spinning = false; }
