import { Ask } from './ask.js';
import { loadBones } from './bones.js';
import { bakeBone, breakBone, trimAtFilm, applyMoves } from './fracture.js';
import { filmToScene, placedAffine, applyAffine, bendAt, sceneToFilm } from './geometry.js';
import { Viewer } from './viewer.js';
import { FilmView, distalDir, localLine, dorsalTilt, shaftStep } from './film.js';
import { RAYS, TARSALS } from './foot.js';
import { boneInfo, readBone, LIKELY, mayShatter, GROUPS, describeBreak, healing, rangeText, SOURCES } from './info.js';
import { openFile, openUrl, findSplit, crop, panels } from './images.js';
import { sideOf } from './longbones.js';
import { findPart } from './part.js';
import { ABOUT } from './about.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PARTS = { hand: ['Hand and wrist', null], forearm: ['Forearm', ['radius', 'ulna']], leg: ['Lower leg', ['tibia', 'fibula']], thigh: ['Thigh', ['femur']], upper: ['Upper arm', ['humerus']], elbow: ['Elbow', ['humerus', 'radius', 'ulna']], foot: ['Foot', [...TARSALS, ...RAYS.flat()]], limb: ['Leg', ['femur', 'tibia', 'fibula']] };
const S = { panel: 'bones', part: 'hand', fractures: [], active: 0, selected: null, placements: null, side: null, measure: [], person: { age: '', region: '', activity: '', smoker: false, diabetes: false, open: false } };

const B = await loadBones();
// For a whole forearm film the handles sit at the two ends of each bone.
const wholeForearm = Object.fromEntries(['radius', 'ulna'].map((k) => {
  const b = B.meta[k], lo = b.bounds[0][1], e = b.outline.filter((p) => p[1] < lo + 12); return [k, { ...b, p: [e.reduce((a, p) => a + p[0], 0) / e.length, lo] }];
}));
// On an elbow film all bones must be drawn from the same side. The forearm is drawn from the back, so the upper arm bone is turned round to match.
const turnedHumerus = (() => { const b = B.meta.humerus, [lo, hi] = b.bounds, x = ([a, y]) => [-a, y]; return { ...b, turned: true, p: x(b.p), d: x(b.d), outline: b.outline.map(x).reverse(), bounds: [[-hi[0], lo[1], -hi[2]], [-lo[0], hi[1], -lo[2]]] }; })();
// The shoulder blade, collarbone and pelvis are stored in place beside their joint, and turned the way the body was turned on the film.
// The collarbone lies crosswise, so it is spun until it runs downwards from the breastbone: every break is cut across the long axis.
const isBeside = (k) => ['girdle', 'pelvis'].includes(B.meta[k]?.region), besides = new Map();
function besideBone(key, view) {
  const id = `${key} ${view}`; if (besides.has(id)) return besides.get(id);
  const m = B.meta[key], v = m.views[view], g = B.geometry(key), [a, b] = view.split(',').map((x) => x * Math.PI / 180), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); let R = [[ca, 0, sa], [sb * sa, cb, -sb * ca], [-cb * sa, sb, cb * ca]], u = [0, 1];
  if (key === 'clavicle') { const o = v.outline, x0 = Math.min(...o.map((p) => p[0])), x1 = Math.max(...o.map((p) => p[0])), end = (t) => { const q = o.filter(t); return [0, 1].map((i) => q.reduce((s, p) => s + p[i], 0) / q.length); }, p = end((q) => q[0] < x0 + 15), d = end((q) => q[0] > x1 - 15), l = Math.hypot(d[0] - p[0], d[1] - p[1]); u = [(d[0] - p[0]) / l, (d[1] - p[1]) / l]; }
  R = [[0, 1, 2].map((i) => u[1] * R[0][i] - u[0] * R[1][i]), [0, 1, 2].map((i) => u[0] * R[0][i] + u[1] * R[1][i]), R[2]];
  const pos = new Float32Array(g.pos.length), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let j = 0; j < 3; j++) { const x = pos[i + j] = R[j][0] * g.pos[i] + R[j][1] * g.pos[i + 1] + R[j][2] * g.pos[i + 2]; lo[j] = Math.min(lo[j], x); hi[j] = Math.max(hi[j], x); }
  const outline = v.outline.map(([x, y]) => [u[1] * x - u[0] * y, u[0] * x + u[1] * y]), mid = (t) => { const q = outline.filter(t); return q.reduce((s, p) => s + p[0], 0) / q.length; };
  const r = { geo: { ...g, pos }, R, u, at: v.at, meta: { ...m, views: undefined, outline, bounds: [lo, hi], p: [mid((q) => q[1] < lo[1] + 8), lo[1]], d: [mid((q) => q[1] > hi[1] - 8), hi[1]] } }; besides.set(id, r); return r;
}
// Placements of these bones from the maps that carry each bone's own mm to film pixels.
function placeBeside(q, mm) {
  return Object.fromEntries(Object.entries(q.maps).map(([k, f]) => { const { u, meta: b } = besideBone(k, q.view), put = ([X, Y]) => { const x = u[1] * X + u[0] * Y, y = u[1] * Y - u[0] * X; return [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty]; }, o = put([0, 0]), e = put([1, 0]); return [k, { P: put(b.p), D: put(b.d), w: Math.hypot(e[0] - o[0], e[1] - o[1]) * mm }]; }));
}
// They were matched for one side of the body, so they go when the other side is chosen.
function dropBeside() { if (!S.turned || S.part === 'elbow') return; for (const k of Object.keys(S.placements).filter(isBeside)) { delete S.placements[k]; delete S.broken[k]; viewer.removeBone(k); S.fractures = S.fractures.filter((f) => f.bone !== k); if (S.selected === k) S.selected = null; } S.turned = null; S.active = 0; }
// A bent elbow is seen from the side. view: turn of the upper arm bone | turns of the forearm. Each bone is carried into a frame with the hinge at 0.
const isBent = (key, view = S.turned) => !!view?.includes('|') && !!B.meta[key]?.side;
function sideBone(key, view) {
  const v = view.split('|')[key === 'humerus' ? 0 : 1], id = `${key} side ${v}`; if (besides.has(id)) return besides.get(id);
  const { side, ...m } = B.meta[key], q = side[v], M = q.m, g = B.geometry(key), pos = new Float32Array(g.pos.length), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i += 3) for (let j = 0; j < 3; j++) { const x = pos[i + j] = M[j * 4] * g.pos[i] + M[j * 4 + 1] * g.pos[i + 1] + M[j * 4 + 2] * g.pos[i + 2] + M[j * 4 + 3]; lo[j] = Math.min(lo[j], x); hi[j] = Math.max(hi[j], x); }
  const mid = (t) => { const a = q.outline.filter(t); return a.reduce((s, p) => s + p[0], 0) / a.length; }, r = { geo: { ...g, pos }, at: [M[3], M[7], M[11]], R: [0, 1, 2].map((j) => M.slice(j * 4, j * 4 + 3)), meta: { ...m, outline: q.outline, bounds: [lo, hi], p: [mid((a) => a[1] < lo[1] + 8), lo[1]], d: [mid((a) => a[1] > hi[1] - 8), hi[1]] } }; besides.set(id, r); return r;
}
const bentMeta = (view) => Object.fromEntries(PARTS.elbow[1].map((k) => [k, sideBone(k, view).meta]));
let turnedShape = null; const shapeOf = (key) => { if (isBent(key)) return sideBone(key, S.turned).geo; if (isBeside(key)) return besideBone(key, S.turned).geo; if (S.part === 'foot') return S.roll ? turnFoot(key, S.roll) : B.geometry(key); const g = B.geometry(key); return S.part === 'elbow' && key === 'humerus' ? turnedShape ??= { ...g, pos: g.pos.map((v, i) => i % 3 === 1 ? v : -v) } : g; };
// The foot's bones keep their places in one foot. Turned about its length, each has another outline.
const footViews = {}, footMeta = (roll) => footViews[roll] ??= Object.fromEntries(PARTS.foot[1].map((k) => { const { views, ...b } = B.meta[k]; return [k, { ...b, ...views[roll] }]; }));
const turnedFeet = new Map(), turnFoot = (key, roll) => { const id = `${key}${roll}`; if (!turnedFeet.has(id)) { const g = B.geometry(key), c = Math.cos(roll * Math.PI / 180), s = Math.sin(roll * Math.PI / 180), pos = new Float32Array(g.pos.length); for (let i = 0; i < pos.length; i += 3) { pos[i] = c * g.pos[i] - s * g.pos[i + 2]; pos[i + 1] = g.pos[i + 1]; pos[i + 2] = s * g.pos[i] + c * g.pos[i + 2]; } turnedFeet.set(id, { ...g, pos }); } return turnedFeet.get(id); };
const metaFor = (part = S.part, turned = S.turned) => turned && (part === 'upper' || part === 'thigh') ? { ...B.meta, ...Object.fromEntries(Object.keys(B.meta).filter((k) => isBeside(k) && B.meta[k].region === (part === 'upper' ? 'girdle' : 'pelvis')).map((k) => [k, besideBone(k, turned).meta])) } : part === 'foot' ? { ...B.meta, ...footMeta(S.roll ?? 0) } : part === 'elbow' && turned ? { ...B.meta, ...bentMeta(turned) } : part === 'elbow' ? { ...B.meta, ...wholeForearm, humerus: turnedHumerus } : part === 'forearm' ? { ...B.meta, ...wholeForearm } : B.meta;

const viewer = new Viewer($('#three'), { onPick: (k) => S.placements && select(k), onHover: (k) => { if (viewer.hover !== k) { viewer.hover = k; if (viewer.names !== 'all') viewer.dirty = true; } } });
const film = new FilmView($('#film'), {
  pick: (k) => select(k), hover() {}, trace: addBreak, ends: onTap, window: () => { if (viewer.filmTex) { viewer.filmTex.needsUpdate = true; viewer.dirty = true; } },
  edit: onEdit, editEnd: () => { if (!S.pendingEdit) return; S.pendingEdit = null; if (S.byHand && turnRound()) rebuild(); else rebuild(S.editKeys); ui(); }, measure: onMeasure
});

// ---------- depth: how far each bone sits in front of or behind the wrist ----------

const facing = () => S.part === 'elbow' && !S.turned ? -1 : S.part === 'hand' || S.part === 'forearm' || S.part === 'foot' ? S.mirror * (S.hand === 'L' ? -1 : 1) : 1;
function depth(key) {
  const b = metaFor()[key], r = b.rest, at = (y) => r[0][2] + (r[1][2] - r[0][2]) * (y - b.bounds[0][1]) / (b.bounds[1][1] - b.bounds[0][1]);
  if (S.part === 'foot' || isBent(key)) return [0, 0];
  if (key === 'patella') { const z = depth('femur')[0] + b.on[2] * S.placements.patella.w; return [z, z]; }
  if (isBeside(key)) { const z = B.meta[S.part === 'upper' ? 'humerus' : 'femur'].head[2] - besideBone(key, S.turned).at[2] * (S.placements[key].w ?? 1); return [z, z]; } // level with the round head of the joint
  if (S.part === 'elbow') return key === 'humerus' ? [-3, -3] : key === 'radius' ? [-2, -2] : [-4, -4];
  // Depths are counted from the middle of the limb, so the bones stand close to the film.
  if (b.region !== 'hand') { const mid = (k) => { const q = metaFor()[k].rest; return (q[0][2] + q[1][2]) / 2; }, all = PARTS[S.part]?.[1] ?? [key]; const z = mid(key) - all.reduce((a, k) => a + mid(k), 0) / all.length; return [z, z]; }
  if (/^(radius|ulna)$/.test(key)) return [r[1][2] - 1.5, r[1][2]];
  if (key.startsWith('mc') || key[2] === '1') return [at(b.p[1]), at(b.d[1])];
  if (/^[pmd]p/.test(key)) { const z = B.meta[`mc${key[2]}`].rest[1][2], n = { pp: 0, mp: 1, dp: 2 }[key.slice(0, 2)]; return [z - n * 1.2, z - (n + 1) * 1.2]; }
  return [r[0][2], r[1][2]];
}

const DISTAL = (k) => {
  if (S.part === 'foot') return /^mt/.test(k) ? RAYS[k[2] - 1].slice(1).filter((x) => S.placements[x]) : [];
  if (k === 'radius') return Object.keys(S.placements).filter((x) => !['radius', 'ulna'].includes(x));
  const n = k[2]; return { mc: [`pp${n}`, `mp${n}`, `dp${n}`], pp: [`mp${n}`, `dp${n}`], mp: [`dp${n}`] }[k.slice(0, 2)]?.filter((x) => S.placements[x]) ?? [];
};

// The kneecap hardly shows from the front, so it is not matched to the film. It sits where it does on the standard
// thigh bone, and goes along with the lower piece if that bone is broken. Off the film it is left out.
function seatKneecap(first) {
  const F = S.placements?.femur; if (S.part !== 'limb' || !F || !(first || S.placements.patella)) return false; const b = metaFor(), k = b.patella, a = placedAffine(b.femur, F, S.film, S.mirror), [, z] = depth('femur'), loose = S.broken.femur?.seams.at(-1)?.loose, f = facing();
  const put = (y) => { const Y = k.on[1] + y, [c, w] = bendAt(F.bend, Y), q = [...applyAffine(a, k.on[0] * w + c, Y), f * z]; return sceneToFilm(S.film, loose && S.fractures.some((x) => x.bone === 'femur') ? applyMoves(loose, q) : q); };
  const P = put(k.p[1]), D = put(k.d[1]), x = (P[0] + D[0]) / 2, y = (P[1] + D[1]) / 2; if (!(x > 0 && y > 0 && x < S.film.width && y < S.film.height)) { if (S.placements.patella) { delete S.placements.patella; delete S.broken.patella; viewer.removeBone('patella'); } return false; }
  S.placements.patella = { P, D, w: F.w ?? 1 }; return true;
}

function rebuild(keys) {
  if (!S.placements) return; const meta = metaFor(), f = facing(), all = Object.keys(S.placements); keys = keys ? [...keys] : all; const follow = {};
  for (const key of all) {
    const own = S.fractures.filter((x) => x.bone === key); if (!keys.includes(key) && !own.length) continue;
    const b = meta[key], p = S.placements[key], [zP, zD] = depth(key), whole = trimAtFilm(bakeBone(b, shapeOf(key), p, S.film, S.mirror, f, zP, zD), S.film, p.below);
    if (!whole) { viewer.removeBone(key); continue; }
    const broken = breakBone(whole, own, S.film, distalDir(p), f); S.broken[key] = broken;
    if (own.length) {
      const last = broken.seams.at(-1); let dz = 0;
      if (last) { const q = [...filmToScene(S.film, p.D), f * zD]; dz = applyMoves(last.loose, q)[2] - q[2]; }
      for (const d of DISTAL(key)) follow[d] = (follow[d] ?? 0) + dz;
    }
    if (keys.includes(key)) viewer.setBone(key, boneInfo(key).short, broken, [0, 0, 0]);
  }
  if (all.includes('femur') && keys.includes('femur') && seatKneecap()) { rebuild(['patella']); film.draw(); }
  for (const [k, b] of viewer.bones) { const z = follow[k] ?? 0; b.centre.z += z - b.base.z; b.base.z = z; }
  viewer.apply();
}

// ---------- opening films ----------

const SAMPLES = await fetch('samples/index.json').then((r) => r.json()).catch(() => []);
$('#samples').innerHTML = SAMPLES.map((s, i) => `<button type="button" data-i="${i}" aria-pressed="false" title="${esc(s.title)}" aria-label="Sample: ${esc(s.title)}"><img src="samples/${s.thumb}" alt=""></button>`).join('');
$('#samples').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) openSample(+b.dataset.i); });

function reset(img) {
  Object.assign(S, { film: { width: img.width, height: img.height, mmPerPx: 0.25 }, gray: img.gray, spacing: img.spacing ?? null, fractures: [], active: 0, selected: null, placements: null, turned: null, side: null, measure: [], broken: {}, sample: null, mirror: 1, hand: 'R', fitScore: null, focus: null, filmId: null, byHand: false, preview: null, standard: null, opened: null, finds: null, sideFinds: null, sought: null });
  guide(null); viewer.clear(); viewer.open = 0; film.side = false; film.focus = null; film.level = 0; film.width = 1; film.invert = film.even = film.shaft = false; film.tint = null; $('#look').value = ''; film.setMode('view'); film.setImage(img.gray, img.width, img.height); sync();
}

async function openSample(i) {
  const s = SAMPLES[i], token = S.token = {}; say(null); const [c, img] = await Promise.all([fetch(`samples/${s.file}`).then((r) => r.json()), openUrl(`samples/${s.image}`)]);
  const side = c.sideImage ? await openUrl(`samples/${c.sideImage}`) : null; if (S.token !== token) return;
  reset(img); loadCase(c); S.sample = s; if (side) S.side = side; S.measure = c.measure ?? [];
  focusFilm(); $$('#samples button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  rebuild(); setView('film'); select(S.fractures[0]?.bone ?? null);
}

// Show the part of the film that has the bones on it.
function focusFilm() { const q = Object.values(S.placements).flatMap((p) => [p.P, p.D]), W = S.film.width, H = S.film.height, m = 14 / S.film.mmPerPx, lim = (v, a) => Math.min(a, Math.max(0, v)); film.focus = [lim(Math.min(...q.map((p) => p[0])) - m * 1.6, W), S.part === 'hand' ? lim(Math.min(...q.map((p) => p[1])) - m, H) : 0, lim(Math.max(...q.map((p) => p[0])) + m * 1.6, W), S.part === 'hand' ? lim(Math.max(...q.map((p) => p[1])) + m, H) : H]; film.fit(); }

function loadCase(c) { Object.assign(S, structuredClone({ part: c.part, roll: c.roll ?? 0, turned: c.turned ?? null, mirror: c.mirror, hand: c.hand, placements: c.placements, fractures: c.fractures ?? [], active: 0 })); S.film.mmPerPx = c.mmPerPx; if (c.person) Object.assign(S.person, c.person); sync(); }

// One X-ray, or two of the same part: the first is the front view until the app has looked.
export async function openUpload(file, second) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return openSheet(file);
  let img; try { img = await openFile(file); } catch (e) { say(esc(e.message), [['Close', () => say(null)]], true); return; }
  let two = null; if (second) try { two = await openFile(second); } catch (e) { say(esc(e.message), [['Close', () => say(null)]], true); return; }
  const many = two ? [] : panels(img.gray, img.width, img.height); if (many.length > 2 && many.length <= 16) { S.token = {}; reset(img); S.opened = { img, file, panels: many.map((at) => ({ at, view: crop(img, at[0], at[2], at[1], at[3]) })) }; $$('#samples button').forEach((b) => b.setAttribute('aria-pressed', false)); sync(); ui(); say(`This picture holds ${many.length} X-rays. Each one is read on its own.`, [['Process X-ray', autoProcess, true], ['It is one film', () => { S.token = {}; reset(img); S.opened = { img, file, cut: null, views: [img] }; ui(); autoProcess(); }]]); guide('<b>Ready.</b> Press the button to read every X-ray.', [['Process X-ray', autoProcess]]); return; }
  S.token = {}; const cut = !two && findSplit(img.gray, img.width, img.height), views = two ? [img, two] : cut ? [crop(img, 0, cut), crop(img, cut, img.width)] : [img];
  reset(views[0]); if (views[1]) { S.side = views[1]; S.side.sameScale = !two; } S.opened = { img, file, cut, views, two }; $$('#samples button').forEach((b) => b.setAttribute('aria-pressed', false)); ui();
  say(views[1] ? 'Two views of the same part are open.' : 'The X-ray is open.', [['Process X-ray', autoProcess, true]]); guide('<b>Ready.</b> Press the button to see the bones in 3D.', [['Process X-ray', autoProcess]]);
}
// Two views in one picture: one is used as the front view, the other is kept as the side view.
function useSplit(img, cut, file, left) {
  const a = crop(img, 0, cut), b = crop(img, cut, img.width), front = left ? a : b, side = left ? b : a; S.token = {}; reset(front); S.side = side; side.sameScale = true; ui();
  askPart(null, file, `This picture holds two views. The <b>${left ? 'left' : 'right'} one</b> is used as the front view. `, [[`Use the ${left ? 'right' : 'left'} one`, () => useSplit(img, cut, file, !left)], ['It is one film', () => { S.token = {}; reset(img); ui(); askPart(img, file); }]]);
}
function askPart(img, file, note = '', more = []) {
  import('./scout.js').then(({ known }) => { known.region = null; });
  const parts = Object.entries(PARTS).filter(([k]) => k !== 'limb').map(([k, [n]]) => [n, () => startPart(k), true]);
  say(`${note}Which part of the body is this?`, [...parts, ...more, ...(img ? [['Two views in one picture', () => useSplit(img, Math.round(img.width / 2), file, true)]] : []), ['Photo of printed CT or MRI films', () => openSheet(file)]]);
  guide('<b>Which part of the body is this?</b> Choose it to see the bones in 3D.', parts);
}
// A message on the 3D side. With buttons it stands in the middle, without them at the top.
function guide(html, buttons = []) {
  const g = $('#guide'); g.hidden = !html; g.classList.toggle('mid', buttons.length > 0); g.innerHTML = html ? `<p>${html}</p>${buttons.length ? '<div class="row"></div>' : ''}` : '';
  for (const [t, fn] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn primary'; b.textContent = t; b.onclick = fn; g.querySelector('.row').append(b); }
}
// The standard bones of a limb, shown before they are matched to the film. They stay out of
// S.placements, so nothing can be marked, measured or saved on them.
function preview(part) {
  viewer.clear(); S.preview = part; const film = { ...S.film }, at = standing(part, film), f = facing();
  for (const [key, p] of Object.entries(at)) viewer.setBone(key, boneInfo(key).short, breakBone(bakeBone(metaFor()[key], B.geometry(key), p, film, 1, f, ...depth(key)), [], film, [0, -1], f), [0, 0, 0]);
  viewer.apply(); setView('film');
}
// Upright bones in the middle of the film, at a size that fills it. Sets the scale of that film.
function standing(part, film) {
  const m = metaFor(part), W = film.width, H = film.height, keys = PARTS[part][1], out = {}, len = Math.max(...keys.map((q) => m[q].d[1] - m[q].p[1])); film.mmPerPx = S.spacing ?? len / (0.86 * H);
  keys.forEach((q, i) => { const L = (m[q].d[1] - m[q].p[1]) / film.mmPerPx, x = W / 2 + (i - (keys.length - 1) / 2) * 30 / film.mmPerPx; out[q] = { P: [x, H / 2 - L / 2], D: [x + (m[q].d[0] - m[q].p[0]) / film.mmPerPx, H / 2 + L / 2], w: 1 }; });
  return out;
}
// ---------- finding everything without questions ----------

const PART_WORD = { hip: 'hip or pelvis', shoulder: 'shoulder or upper arm', chest: 'chest', other: 'skull or spine' }, FINE_WORD = { neck: 'neck', spine: 'back or spine', skull: 'skull or teeth' }, REGION_WORD = { ...PART_WORD, arm: 'arm or hand', leg: 'leg or foot' };
const topOf = (o, keys = Object.keys(o)) => keys.sort((a, b) => o[b] - o[a])[0];
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
async function autoProcess() {
  const at = S.token; try { S.opened?.panels ? await processMany() : await processOne(); } catch (e) { console.error(e); if (S.token !== at || S.opened) say('Something went wrong while reading this X-ray.', [['Try again', autoProcess, true]], true); }
}
const REGIONS = ['arm', 'leg', 'hip', 'shoulder'], LIMB_JOINTS = { arm: ['elbow', 'wrist'], leg: ['knee', 'ankle'] };
// What a film shows, in one or two words.
function partName({ part, fine }) {
  if (!fine) return { ...REGION_WORD }[part]; if (part === 'other') return FINE_WORD[topOf(fine, ['neck', 'spine', 'skull'])];
  if (part === 'arm') return fine.elbow > fine.hand ? 'elbow or forearm' : 'hand, wrist or forearm'; if (part === 'leg') return fine.foot > fine.leg ? 'ankle or foot' : 'leg or knee'; return REGION_WORD[part];
}
const unmatched = (t) => S.lost?.n ? 'The X-ray reader stopped answering before the bones could be matched' : t, again = () => S.lost?.n ? [['Try again', autoProcess, true]] : [];
async function readPart(v) {
  let part; const small = findPart(v.gray, v.width, v.height);
  // The trained reader decides. The small one only gives the way up: its guess of the part is too weak to stand in, so without the reader this fails and the user can try again.
  small.catch(() => {}); const { scout } = await import('./scout.js'), { readTwice } = await import('./leg.js'), eye = await within(readTwice(scout, v), 120, 'The body part reader');
  try { part = await within(small, 60, 'The part finder'); } catch (e) { console.error(e); part = { turn: 0 }; }
  part = { ...part, all: eye.all, part: eye.region, sure: eye.sure, fine: eye.parts }; return { part, eye };
}
// Several films on one picture: each one is read on its own, and any of them can then be opened in 3D.
async function processMany() {
  const O = S.opened, token = S.token = {}, live = () => S.token === token, P = O.panels, all = []; S.finds = []; let failed = 0;
  for (const [i, p] of P.entries()) {
    say(`Reading X-ray ${i + 1} of ${P.length}.`, [], false, i / P.length); const { part } = await readPart(p.view); if (!live()) return; Object.assign(p, { part, name: cap(partName(part)), found: null }); sync();
    if (REGIONS.includes(part.part)) try { p.found = await within(findBreaks(p.view), 120, 'The break finder'); } catch (e) { console.error(e); failed++; } if (!live()) return;
    const right = p.found?.[0]?.region; if (right && right !== part.part) { Object.assign(part, { part: right, sure: 0.7 }); p.name = cap(partName(part)); }
    for (const q of p.found ?? []) all.push({ ...q, x0: q.x0 + p.at[0], x1: q.x1 + p.at[0], y0: q.y0 + p.at[1], y1: q.y1 + p.at[1] }); S.finds = [...all]; sync();
  }
  showMany(failed);
}
function showMany(failed = 0) {
  const O = S.opened, P = O.panels, count = (p) => { const n = p.found?.filter((q) => q.sure >= LIKELY).length ?? 0, m = (p.found?.length ?? 0) - n; return !p.found ? 'not checked for breaks' : n ? `${n} likely break${n > 1 ? 's' : ''}` : m ? `${m} possible break${m > 1 ? 's' : ''}` : 'no break detected'; };
  say(`This picture holds <b>${P.length} X-rays</b>. ${P.map((p, i) => `<br>${i + 1}. ${esc(p.name)}: ${count(p)}`).join('')}<br>The finder can be wrong and can miss breaks.${failed ? ' It did not run on every film.' : ''} Open one to see its bones in 3D.`, P.map((p, i) => [`Open ${i + 1}`, () => openPanel(O, i), true]), true); guide('<b>Pick one of the X-rays</b> to see its bones in 3D.', P.map((p, i) => [`${i + 1}. ${p.name}`, () => openPanel(O, i)])); ui();
}
function openPanel(O, i) { S.token = {}; reset(O.panels[i].view); S.opened = { ...O, panels: null, all: O, views: [O.panels[i].view], cut: null }; ui(); return autoProcess(); }
function backToAll() { const O = S.opened.all; S.token = {}; reset(O.img); S.opened = O; S.finds = O.panels.flatMap((p) => (p.found ?? []).map((q) => ({ ...q, x0: q.x0 + p.at[0], x1: q.x1 + p.at[0], y0: q.y0 + p.at[1], y1: q.y1 + p.at[1] }))); sync(); showMany(); }

async function processOne() {
  if (!S.gray) { $('#file').click(); return; } const O = S.opened ?? { views: [{ gray: S.gray, width: S.film.width, height: S.film.height, spacing: S.spacing }] }, token = S.token = {}, live = () => S.token === token;
  const { lost, known } = await import('./scout.js'); if (!live()) return; lost.n = 0; S.lost = lost;
  let step = 0; const show = (t) => { if (!live()) return; say(t, [], false, step); guide(t); }, prog = (a, b) => (p) => live() && progress(step = a + (b - a) * p);
  known.region = null; film.setMode('view'); show('Looking at the X-ray to see which part of the body it shows. The first time takes longer, because the reader has to load.');
  // Breaks are looked for from the start, while the part is read.
  const views = O.views.map((v) => { const q = { v, hand: null, found: within(findBreaks(v), 120, 'The break finder').catch((e) => { console.error(e); return null; }) }; return q; });
  try { await Promise.all(views.map(async (q) => Object.assign(q, await readPart(q.v)))); if (!live()) return; } catch (e) { console.error(e); if (live()) say('The X-ray reader did not answer, so this X-ray was not read. Check the connection and try again.', [['Try again', autoProcess, true]], true); return; }
  const readHand = async (q, i) => { if (q.asked) return; q.asked = true; try { const { findHand } = await import('./landmarks.js'), hand = await within(findHand(q.v.gray, q.v.width, q.v.height, prog(0.3 + i * 0.1, 0.4 + i * 0.1)), 120, 'The hand finder'); q.hand = hand?.votes < 8 ? null : hand; } catch (e) { console.error(e); } };
  // A half that is not clearly read is taken for the part that the whole picture shows. Its joints and bones are then read as that part.
  if (O.cut && views.length > 1 && views.some((q) => q.part.all && q.part.sure < 0.8)) {
    try {
      const { part: w } = await readPart(O.img), weak = views.filter((q) => q.part.sure < 0.8), wrong = weak.filter((q) => q.part.part !== w.part); if (!live()) return;
      if (w.all && REGIONS.includes(w.part)) {
        if (wrong.length && views.every((q) => weak.includes(q) || q.part.part === w.part)) { known.region = w.part; for (const q of wrong) { q.found = within(findBreaks(q.v, w.part), 120, 'The break finder').catch((e) => { console.error(e); return null; }); Object.assign(q, await readPart(q.v)); } }
        for (const q of weak) Object.assign(q.part, { all: w.all, part: w.part, sure: w.sure, fine: w.fine });
      }
    } catch (e) { console.error(e); } if (!live()) return;
  }
  // One picture cut in two must show the same part twice. If not, it was one film after all.
  if (O.cut && views.length > 1 && views[0].part.part !== views[1].part.part) { for (const [i, q] of views.entries()) await readHand(q, i); if (!live()) return; if (!views.every((q) => q.hand)) { S.opened = { ...O, cut: null, views: [O.img] }; reset(O.img); S.opened = { ...O, cut: null, views: [O.img] }; return processOne(); } }
  const votes = {}; for (const q of views) for (const [k, p] of Object.entries(q.part.all)) votes[k] = (votes[k] ?? 0) + p / views.length;
  let best = topOf({ ...votes }); S.partSure = votes[best];
  // The broken bones can show that the part was read wrongly. The joints of the right part are then looked for.
  if (REGIONS.includes(best)) {
    step = 0.1; show('Looking for breaks.'); for (const q of views) q.breaks = await q.found; if (!live()) return; const right = views.map((q) => q.breaks?.[0]?.region).find(Boolean);
    if (right && right !== best) { known.region = best = right; S.partSure = 0.7; for (const k of Object.keys(votes)) votes[k] = k === right ? 0.7 : 0; try { for (const q of views) Object.assign(q, await readPart(q.v)), Object.assign(q.part, { part: right, sure: 0.7, all: { ...votes } }); } catch (e) { console.error(e); } if (!live()) return; }
  }
  const looked = REGIONS.includes(best), kindName = partName({ ...views[0].part, part: best });
  // The part and the breaks are shown first. Placing the bones takes longer.
  if (looked) {
    step = 0.15; 
    S.finds = views[0].breaks; S.sideFinds = views[1]?.breaks ?? null; S.sought = views.some((q) => q.breaks) ? 'yes' : 'failed'; sync(); second(); step = 0.3; show(`This ${S.partSure >= 0.6 ? 'is' : 'may be'} a film of the <b>${kindName}</b>. ${findText()} Now placing the bones in 3D.`); guide('Placing the bones in 3D.');
  }
  for (const [i, q] of views.entries()) if (q.part.part === 'arm' || q.part.sure < 0.6) { await readHand(q, i); if (!live()) return; }
  // The front view of an arm is the one with the hand spread widest.
  const spread = (q) => q.hand ? hyp(q.hand.landmarks[5], q.hand.landmarks[17]) / hyp(q.hand.landmarks[0], q.hand.landmarks[9]) : 0;
  if (views.length > 1 && (views.some((q) => q.hand) ? spread(views[1]) > spread(views[0]) : views[0].eye?.view === 'side' && views[1].eye?.view === 'front')) views.reverse();
  const [f, s] = views, arm = views.some((q) => q.hand) || best === 'arm'; if (arm) best = 'arm'; const sought = S.sought;
  reset(f.v); if (s) S.side = s.v; S.opened = O; if (looked) { S.finds = f.breaks; S.sideFinds = s?.breaks ?? null; S.sought = sought; } sync(); second(); ui();
  const finds = async () => { if (live()) guide(null); };
  // The bones on the other side of the shoulder or hip joint. Without a good match the first bone stays on its own.
  const matchBeside = (region) => (head, mirror, o) => { const K = Object.keys(B.meta).filter((k) => B.meta[k].region === region), V = Object.fromEntries(Object.keys(B.meta[K[0]].views).map((v) => [v, Object.fromEntries(K.map((k) => [k, { c: B.meta[k].views[v].c, at: B.meta[k].views[v].at }]))])); return work({ job: 'joint', views: V, gray: f.v.gray, w: f.v.width, h: f.v.height, joint: { head, mirror, ...o } }); };
  const search = (k, nearK, mm, lane) => work({ job: 'long', near: nearK, bones: Object.fromEntries(PARTS[k][1].map((q) => [q, slim(metaFor(k)[q])])), keys: PARTS[k][1], gray: f.v.gray, w: f.v.width, h: f.v.height, spacing: mm }, null, lane).catch((e) => { console.error(e); return null; });
  // A thigh bone in three or more pieces often looks like another part. It is known by its pieces.
  const hurt = (f.breaks ?? []).filter((q) => q.sure >= LIKELY);
  if (hurt.length > 1 && hurt.some((q) => q.bone === 'femur' || q.second === 'femur') && !views.some((q) => q.hand)) {
    let r = null; try { r = await within(work({ job: 'pieces', bone: slim(metaFor('thigh').femur), boxes: hurt, gray: f.v.gray, w: f.v.width, h: f.v.height, spacing: f.v.spacing ?? null }), 60, 'The search for pieces'); } catch (e) { console.error(e); } if (!live()) return;
    if (r && r.score >= 0.75 && Math.min(...r.end) >= 0.5) {
      S.part = 'thigh'; Object.assign(S, { placements: { femur: r.placement }, mirror: r.mirror, read: { votes, joints: [], pieces: r.cuts.length + 1, score: r.score } }); legSide(); S.film.mmPerPx = f.v.spacing ?? r.mmPerPx; film.focus = null; film.fit(); sync();
      for (const [i, c] of r.cuts.entries()) { const fr = { bone: 'femur', line: c.line, across: 0, apart: 0, depth: 0, turn: +c.turn.toFixed(1), tilt: 0, slope: 0, seed: 3 + i, auto: true, read: true }, k = basis(fr); fr.across = +(c.shift[0] * k.t[0] + c.shift[1] * k.t[1]).toFixed(1); fr.apart = +(c.shift[0] * k.n[0] + c.shift[1] * k.n[1]).toFixed(1); S.fractures.push(fr); }
      for (const q of hurt) q.cut = 'femur'; S.active = 0; sync(); rebuild(); S.read.pieces = S.broken.femur?.pieces.length ?? 1; select('femur'); S.panel = 'break'; setView('film'); ui(); await finds(); if (live()) report(S.fractures, false, false, true); return;
    }
  }
  if (best === 'hip' && f.eye) {
    show('This is a hip film. Placing the thigh bone.'); let r = null; try { const { hipThigh } = await import('./leg.js'), { scout } = await import('./scout.js'); r = await within(hipThigh({ scout, view: f.v, joints: f.eye.joints, finds: f.breaks ?? [], run: search }), 120, 'The hip fit'); } catch (e) { console.error(e); } if (!live()) return;
    let more = null; if (r?.good) { show('This is a hip film. Placing the pelvis.'); try { const { besideThigh } = await import('./beside.js'); more = await within(besideThigh({ r, bone: B.meta.femur, match: matchBeside('pelvis') }), 90, 'The pelvis fit'); } catch (e) { console.error(e); } if (!live()) return; }
    if (r?.good) { S.part = 'thigh'; S.turned = more?.view ?? null; Object.assign(S, { placements: { ...r.placements, ...(more ? placeBeside(more, r.mmPerPx) : {}) }, mirror: r.mirror, read: { votes, joints: f.eye.joints, hip: true, score: r.score, fit: r.fit } }); legSide(); S.film.mmPerPx = f.v.spacing ?? r.mmPerPx; film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui(); await finds(); const cut = await cutFinds(); if (live()) report(cut, false, false, r.weak || r.score < 1.5); return; }
  }
  if (best === 'shoulder' && f.eye) {
    show('This is a shoulder or upper arm film. Placing the upper arm bone.'); let r = null; try { const { upperArm } = await import('./arm.js'); r = await within(upperArm({ view: f.v, joints: f.eye.joints, bones: metaFor('upper'), run: search }), 120, 'The upper arm fit'); } catch (e) { console.error(e); } if (!live()) return;
    let more = null; if (r?.good) { show('This is a shoulder or upper arm film. Placing the shoulder blade and collarbone.'); try { const { besideArm } = await import('./beside.js'); ({ r, beside: more } = await within(besideArm({ r, bone: B.meta.humerus, settle: (placement, mirror, mm) => work({ job: 'settle', bone: slim(B.meta.humerus), placement, mirror, mm, cutAt: null, gray: f.v.gray, w: f.v.width, h: f.v.height }), match: matchBeside('girdle') }), 90, 'The shoulder blade fit')); } catch (e) { console.error(e); } if (!live()) return; }
    if (r?.good) { S.part = 'upper'; S.turned = more?.view ?? null; Object.assign(S, { placements: { ...r.placements, ...(more ? placeBeside(more, r.mmPerPx) : {}) }, mirror: r.mirror, read: { votes, joints: f.eye.joints, shoulder: true, score: r.score, fit: r.fit } }); legSide(); S.film.mmPerPx = f.v.spacing ?? r.mmPerPx; film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui(); await finds(); const cut = [...await brokenCollar(), ...await cutFinds()]; if (live()) report(cut, false, false, r.weak); return; }
  }
  if (PART_WORD[best]) return noMatch(best, votes, f.part.fine);
  // Direction of the limb, from the hand if there is one, else from the way up the film is.
  const L = f.hand?.landmarks, near = { spread: 0.6, angle: [Math.PI / 2, Math.PI, -Math.PI / 2, 0][f.part.turn] };
  if (L) {
    const u = [L[9][0] - L[0][0], L[9][1] - L[0][1]], t = [L[4][0] - L[0][0], L[4][1] - L[0][1]], W = f.v.width, H = f.v.height, len = hyp(L[0], L[9]); let far = 0; while (far < 1e4) { const x = L[0][0] - u[0] / len * far, y = L[0][1] - u[1] / len * far; if (x < 0 || y < 0 || x > W || y > H) break; far += 2; }
    if (far < 4.2 * len) { S.part = 'hand'; show('This is a hand. Placing its 29 bones.'); await fitTheHand(f.hand, prog(0.4, 0.95)); if (!live()) return; if (!S.placements || film.mode === 'adjust') return; await finds(); if (!live()) return; if (S.fitScore < 0.45) { S.placements = null; viewer.clear(); film.focus = null; film.fit(); return noFit('a hand', 'hand', 'hand'); } const cut = await cutFinds(); if (live()) report(cut, S.fitScore >= 0.92); return; }
    Object.assign(near, { angle: Math.atan2(u[1], u[0]), far: L[0], inset: 18, reach: 18, spread: 0.45, hand: true, mirror: u[0] * t[1] - u[1] * t[0] > 0 ? -1 : 1 });
    if (L.every(([x, y]) => x > W * 0.04 && y > H * 0.04 && x < W * 0.96 && y < H * 0.96)) near.scale = len / 95;
  }
  // Joints the trained reader saw. Two that lie close together cannot be the two ends of one limb.
  const J = (f.eye?.joints ?? []).filter((q) => q.sure >= 0.5), seen = (n) => J.find((q) => q.joint === n), xy = (q) => q && [q.x, q.y];
  let [top, end] = [seen('elbow'), seen('wrist')]; if (top && end && hyp(xy(top), xy(end)) < 0.3 * Math.max(f.v.width, f.v.height)) { if (top.sure > end.sure) end = null; else top = null; }
  if (top && end && Math.max(top.sure, end.sure) > 0.85 && Math.min(top.sure, end.sure) < 0.7) { if (top.sure > end.sure) end = null; else top = null; }
  if (top && end && !L) Object.assign(near, { angle: Math.atan2(end.y - top.y, end.x - top.x), spread: 0.3 });
  if (top) Object.assign(near, { body: xy(top), bodyReach: 28 }); if (end && !L) Object.assign(near, { far: xy(end), reach: 24 });
  if (!arm) {
    // A foot film: its 26 bones, unless a likely break lies on the leg above the foot.
    { const mean = (k) => views.reduce((t, q) => t + (q.part.fine?.[k] ?? 0), 0) / views.length; if (mean('foot') > 0.6) {
      show('This is a foot or ankle. Placing the bones of the foot.'); let r = null; const a = f.eye?.joints.find((q) => q.joint === 'ankle' && q.sure >= 0.5), all = Object.fromEntries([-20, 0, 20, 40, 90].map((n) => [n, Object.fromEntries(Object.entries(footMeta(n)).map(([k, b]) => [k, b.outline]))]));
      try { r = await within(work({ job: 'foot', views: all, gray: f.v.gray, w: f.v.width, h: f.v.height, spacing: f.v.spacing ?? null, side: f.eye?.viewSure > 0.7 ? f.eye.view === 'side' : null, ankle: a ? [a.x, a.y] : null }, prog(0.35, 0.9)), 120, 'The foot fit'); } catch (e) { console.error(e); } if (!live()) return;
      if (r?.good) {
        const m = footMeta(r.r), mm = 1 / r.X[3], put = (q, [x, y]) => [q.ax * x + q.bx * y + q.tx, q.ay * x + q.by * y + q.ty], P = Object.fromEntries(Object.entries(r.maps).map(([k, q]) => [k, { P: put(q, m[k].p), D: put(q, m[k].d), w: Math.hypot(q.ax, q.ay) * mm }]));
        const reach = (q) => Math.min(...Object.values(P).flatMap((p) => [0, 0.25, 0.5, 0.75, 1].map((t) => Math.hypot(p.P[0] + (p.D[0] - p.P[0]) * t - (q.x0 + q.x1) / 2, p.P[1] + (p.D[1] - p.P[1]) * t - (q.y0 + q.y1) / 2)))) * mm, high = (f.breaks ?? []).filter((q) => q.sure >= LIKELY && reach(q) > 30);
        if (!high.length) {
          Object.assign(S, { part: 'foot', roll: r.r, placements: P, mirror: r.mirror, read: { votes, joints: f.eye?.joints, foot: true, score: r.s, long: r.long, toes: r.toes, roll: r.r } }); legSide(); S.film.mmPerPx = f.v.spacing ?? mm; film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui();
          await finds(); const cut = await cutFinds(); if (live()) report(cut, false, false, true); return;
        }
      } } }
    show('This is a leg. Placing the thigh, shin and calf bone.'); const { wholeLeg, starts, legView } = await import('./leg.js'); let at = f.eye?.joints ?? [], n = 0, tries = [at];
    // Both views show the same part, so both have a say in whether this is an ankle or foot.
    const mean = (k) => views.reduce((t, q) => t + (q.part.fine?.[k] ?? 0), 0) / views.length, foot = mean('foot') > 0.6 && mean('leg') < 0.2;
    if (f.eye) { const { scout } = await import('./scout.js'); tries = await within(starts(scout, f.v, at, foot), 120, 'The joint finder').catch((e) => { console.error(e); return []; }); if (!live()) return; }
    const run = (...a) => search(...a).then((q) => { if (live()) progress(0.4 + 0.55 * (1 - 0.6 ** ++n)); return q; });
    let r = null; for (const J of tries) { const q = await wholeLeg({ view: f.v, joints: J, bones: metaFor('limb'), run }); if (!live()) return; if (q && (!r || q.rank > r.rank)) { r = q; at = J; } } S.read = { votes, joints: at, whole: true, score: r?.score, low: r?.low, parts: r?.parts, fit: r?.fit};
    const weak = !!at[0]?.weak; if (r && r.score >= (weak ? 1.4 : 1.1) && r.on >= 0.2 && r.low >= 0.7) {
      if (r.placements.femur) { const { scout } = await import('./scout.js'); S.read.view = await within(legView(scout, f.v, f.eye), 40, 'The view reader').catch(() => 'unsure'); if (!live()) return; }
      S.part = r.placements.femur ? 'limb' : 'leg'; Object.assign(S, { placements: r.placements, mirror: r.mirror }); legSide(); S.film.mmPerPx = f.v.spacing ?? r.mmPerPx; if (S.read.view === 'front') seatKneecap(true); film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui(); await finds(); const cut = [...await slidThigh(), ...await cutFinds()]; const sure = !weak && r.score >= 1.35 && r.low >= 1.1; if (live()) report(cut, sure, false, !sure); return;
    }
    await finds(); if (!live()) return; const fine = f.part.fine ?? {}, saw = (n) => at.some((q) => q.joint === n && q.sure >= 0.5), knee = saw('knee') && !foot, low = !knee && (foot || saw('ankle') || fine.foot > fine.leg); noFit(knee ? 'a knee' : low ? 'an ankle or foot' : 'a leg', 'leg', low ? 'foot' : 'leg'); return;
  }
  // A bent elbow from the side: the joint is a hinge, so all three bones are placed about it.
  if (!L && f.eye && f.eye.view === 'side') {
    const big = Math.max(f.v.width, f.v.height), J = f.eye.joints, e = J.filter((q) => q.joint === 'elbow' && q.sure >= 0.12)[0], wr = e?.sure >= 0.4 && J.filter((q) => q.joint === 'wrist' && q.sure >= 0.3 && Math.hypot(q.x - e.x, q.y - e.y) > 0.2 * big)[0];
    if (e) {
      show('This is an elbow from the side. Placing the upper arm bone, radius and ulna.'); let r = null; const { elbowOk, closeOk, CLOSE, layElbow } = await import('./elbow.js'), side = (k) => B.meta[k].side, at = Object.fromEntries(Object.entries(side('ulna')).map(([v, q]) => [v, [...q.c, ...side('radius')[v].c]]));
      const views = { humerus: Object.fromEntries(Object.entries(side('humerus')).map(([v, q]) => [v, q.c])), fore: at }, fit = (span) => within(work({ job: 'elbow', views, joint: { at: [e.x, e.y], wrist: wr ? [wr.x, wr.y] : null, mm: f.v.spacing ?? null, span }, gray: f.v.gray, w: f.v.width, h: f.v.height }), 90, 'The elbow fit');
      let good = false; try { if (!wr) { r = await fit(CLOSE); good = closeOk(r); } if (!good && e.sure >= 0.4) { r = await fit(); good = elbowOk(r, !!wr); } } catch (x) { console.error(x); } if (!live()) return;
      if (good) {
        S.part = 'elbow'; S.turned = `${r.vh}|${r.vf}`; Object.assign(S, { placements: layElbow(r, bentMeta(S.turned)), mirror: -r.m, read: { votes, joints: J, elbow: true, bent: r.bent, score: r.s, fit: r.fit } });
        legSide(); S.film.mmPerPx = f.v.spacing ?? 1 / r.k; film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui(); await finds(); const cut = await cutFinds(); if (live()) report(cut, false, false, true); return;
      }
    }
  }
  // A straight elbow from the front: all three bones. Otherwise the forearm is tried on its own.
  if (!L && !(top && end) && f.eye && (f.part.fine?.elbow ?? 0) > (f.part.fine?.hand ?? 0)) {
    show('This is an elbow. Placing the upper arm bone, radius and ulna.'); let r = null; const M = { ...metaFor('forearm') }; try { const { straightElbow } = await import('./arm.js'); r = await within(straightElbow({ view: f.v, joints: f.eye.joints, bones: M, run: search }), 120, 'The elbow fit'); } catch (e) { console.error(e); } if (!live()) return;
    if (r?.good) {
      const h = r.placements.humerus, b = h.bend; S.part = 'elbow'; Object.assign(S, { placements: { humerus: { ...h, bend: b && { ...b, c: b.c.map((v) => -v) } }, ...r.fore.placements }, mirror: r.fore.mirror, read: { votes, joints: f.eye.joints, elbow: true, score: r.score, fit: { ...r.fit, ...r.fore.fit } } });
      legSide(); S.film.mmPerPx = f.v.spacing ?? r.mmPerPx; film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui(); await finds(); const cut = await cutFinds(); if (live()) report(cut, false, false, true); return;
    }
  }
  // A wrist or elbow alone does not say which way the arm runs, so both ways are tried and the better fit wins.
  if (!L && !!top !== !!end) near.spread = Math.PI;
  // One joint and no hand: a close-up. The bones then run past the edge of the film.
  if (!L && !!top !== !!end) { near.close = true; }
  show('This is a forearm. Placing the radius and ulna.');
  let r = await work({ job: 'long', near, bones: Object.fromEntries(PARTS.forearm[1].map((q) => [q, slim(metaFor('forearm')[q])])), keys: PARTS.forearm[1], gray: f.v.gray, w: f.v.width, h: f.v.height, spacing: f.v.spacing }, prog(0.4, 0.95)).catch((e) => { console.error(e); return null; });
  if (!live()) return; 
  // Bones are shown only on good evidence: the hand, both joints, or one joint with a close fit. Lower fits were mostly wrong on the test films.
  S.read = { votes, joints: J, hand: !!L, close: !!near.close, score: r?.score, lead: r?.lead, fit: r?.fit}; let good = r && ((L && r.score >= 1.2) || (top && end) || (near.close && r.score >= 1.5));
  // Not matched: the film is read again turned all four ways, which shows the wrist more surely. The whole bones are tried
  // from there, then, if a break has moved, each piece on its own. The limits come from films with displaced breaks.
  if (!good && !L && f.eye) {
    show('This is a forearm. Looking for the wrist and for pieces that have moved.'); try {
      const { jointsAround, merge } = await import('./apart.js'), { scout } = await import('./scout.js'), W = (await within(jointsAround(scout, f.v), 60, 'The joint finder')).find((q) => q.joint === 'wrist' && q.sum >= 1.5 && q.sure >= 0.7), M = { bones: Object.fromEntries(PARTS.forearm[1].map((q) => [q, slim(metaFor('forearm')[q])])), keys: PARTS.forearm[1], gray: f.v.gray, w: f.v.width, h: f.v.height, spacing: f.v.spacing }, B = hurt.filter((q) => /radius|ulna/.test(`${q.bone} ${q.second}`)); if (!live()) return;
      if (W) {
        const [a, b] = await Promise.all([work({ job: 'long', near: { spread: Math.PI, angle: 0, far: xy(W), reach: 24, close: true, breaks: merge(B).map((q) => [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, 14]) }, ...M }), B.length ? work({ job: 'apart', joint: xy(W), boxes: B, ...M }, null, 1) : null]); if (!live()) return;
        if (a?.score >= 1.5) { r = a; good = true; Object.assign(S.read, { wrist: W.sum, score: a.score, lead: a.lead, fit: a.fit }); }
        else if (b?.good) {
          S.part = 'forearm'; Object.assign(S, { placements: b.placements, mirror: b.mirror }); Object.assign(S.read, { wrist: W.sum, score: b.score, apart: true }); legSide(); S.film.mmPerPx = f.v.spacing ?? b.mmPerPx; film.focus = null; film.fit(); sync();
          for (const [bone, c] of Object.entries(b.cuts)) movedBreak(bone, c);
          for (const q of B) { const mid = (c, i) => c.line.reduce((t, p) => t + p[i], 0) / c.line.length, far = (c) => Math.hypot(mid(c, 0) - (q.x0 + q.x1) / 2, mid(c, 1) - (q.y0 + q.y1) / 2); q.cut = Object.entries(b.cuts).sort((m, n) => far(m[1]) - far(n[1]))[0][0]; const fr = S.fractures.find((x) => x.bone === q.cut); fr.zone = Math.max(fr.zone ?? 0, 0.8 * Math.max(q.x1 - q.x0, q.y1 - q.y0) * S.film.mmPerPx); fr.hint ||= mayShatter(q); } S.active = 0; sync(); rebuild(); select(S.fractures[0].bone); S.panel = 'break'; setView('film'); ui(); await finds(); if (live()) report(S.fractures, false, false, true); return;
        }
      }
    } catch (e) { console.error(e); if (!live()) return; }
  }
  if (!good) { await finds(); if (live()) { const fine = f.part.fine ?? {}, elbow = top || (!end && fine.elbow > fine.hand);
    noFit(L ? 'a forearm' : elbow ? 'an elbow' : end ? 'a wrist or hand' : 'an arm or hand', 'forearm', elbow ? 'elbow' : L || !(fine.hand > 0.5) ? 'forearm' : 'hand'); } return; }
  S.part = 'forearm'; Object.assign(S, { placements: r.placements, mirror: r.mirror }); legSide(); S.film.mmPerPx = f.v.spacing ?? r.mmPerPx; film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui();
  // Below this the outlines were off the bones on the test films, so no break is read from them.
  const weak = !!L && (r.fit?.radius?.shaft ?? 1) < 1; await finds(); if (!live()) return; const cut = weak ? [] : await cutFinds(r.possible); if (live()) report(cut, !!L || !!(top && end), weak);
}
// The part is known, but the bones do not lie on the film. Wrong bones would mislead, so none are shown.
function noFit(what, part, kind) {
  const O = S.opened; S.part = part; sync(); say(`This ${S.partSure >= 0.6 ? 'is' : 'may be'} <b>${what}</b> film. ${findText()} ${unmatched('The bones could not be matched to it closely enough')}, so the 3D shows standard bones of this part.`, [...again(), [part === 'hand' ? 'Place by hand' : 'Tap the bone ends', () => part === 'hand' ? manual(part) : askEnds(part)], ['It is another part', () => askPart(O?.img, O?.file)], ...backButton()], true);
  standard(kind); ui();
}
const backButton = () => S.opened?.all ? [['Back to all X-rays', backToAll]] : [];
// Standard bones of the part, clearly named as such. The break is not drawn on them, because its bone is not known.
async function standard(kind) {
  const token = S.token; guide('Loading the standard bones.'); try {
    const { standardBones } = await import('./standard.js'), list = await standardBones(kind); if (S.token !== token) return; viewer.clear(); S.preview = kind; S.standard = {};
    for (const b of list) { S.standard[b.tag] = b.name; viewer.setBone(b.tag, b.tag, { pieces: [{ mesh: b.mesh, moves: [] }], seams: [] }); }
    guide('<b>Standard bones, not matched to your film.</b> The break is marked on the X-ray only.'); setView('film'); ui();
  } catch (e) { console.error(e); if (S.token === token) guide('The standard bones could not be loaded.'); }
}
// A step that never answers must not leave the page waiting for ever.
const within = (p, s, what) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(Error(`${what} took too long.`)), s * 1000); })]).finally(() => clearTimeout(t)); };
let seeker = null, sid = 0;
function findBreaks(v, as = null) {
  const w = seeker ??= new Worker(new URL('./fracture.worker.js', import.meta.url), { type: 'module' }), id = ++sid;
  return new Promise((ok, no) => { const h = ({ data }) => { if (data.id !== id) return; w.removeEventListener('message', h); data.error ? no(Error(data.error)) : ok(data.found); }; w.addEventListener('message', h); w.addEventListener('error', (e) => { seeker = null; no(Error(e.message || 'The break finder stopped.')); }, { once: true }); w.postMessage({ id, gray: v.gray, w: v.width, h: v.height, as }); });
}
// What the finder saw, in words. It misses breaks, so an empty result is never called "no fracture".
function findText() {
  if (S.sought === 'failed') return 'The break finder could not be loaded, so this film was <b>not checked for breaks</b>.'; if (S.sought !== 'yes') return '';
  const all = [...(S.finds ?? []), ...(S.sideFinds ?? [])], a = all.filter((q) => q.sure >= LIKELY).length, b = all.length - a, n = (k, w) => `${k} ${w} break${k > 1 ? 's' : ''}`;
  if (!all.length) return '<b>No break was detected, but this misses many breaks</b>, above all in the hip, pelvis and foot. It does not mean the bone is whole.';
  return `<b>${[a && n(a, 'likely'), b && n(b, 'possible')].filter(Boolean).join(' and ')}</b> ${all.length > 1 ? 'are' : 'is'} marked on the film${S.sideFinds?.length ? ', both views counted' : ''}. ${boneText(all.filter((q) => q.sure >= LIKELY))} The finder can be wrong and can miss breaks, so check the film yourself.${all.some((q) => /^(finger|toe)$/.test(q.bone)) ? ' <b>On fingers and toes it often marks breaks that are not there.</b>' : S.part === 'elbow' ? ' It often marks unbroken elbows.' : S.part === 'hand' ? ' It often marks unbroken fingertips of children.' : ''}`;
}
// Arm or leg, once the body part is read for certain.
function limbOf() { return S.partSure >= 0.6 ? { hand: 'arm', forearm: 'arm', upper: 'arm', elbow: 'arm', leg: 'leg', limb: 'leg', thigh: 'leg', foot: 'leg' }[S.part] : null; }
// Which bones look broken, and a hint when a long bone may be in many pieces.
function boneText(L) {
  let N = [...new Set(L.map((q) => readBone(q, limbOf())).filter(Boolean))]; N = N.filter((n) => !n.includes(' or ') || !n.split(' or ').some((b) => N.includes(b))); if (!N.length) return '';
  const many = L.filter(mayShatter).length;
  return ` The broken bone${N.length > 1 ? 's look' : ' looks'} like the <b>${N.length > 1 ? `${N.slice(0, -1).join(', the ')} and the ${N.at(-1)}` : N[0]}</b>.${many ? ` <b>${L.length === 1 ? 'It' : many === 1 ? 'One of the breaks' : `${many} of the breaks`} may be shattered</b>, but that is a guess.` : ''}`;
}
// The bone that fills most of the middle of a box, long bones only.
function boneUnder(q) {
  const n = {}, P = film.polys().filter(({ key }) => /^(radius|ulna|tibia|fibula|femur|humerus|clavicle|mc\d|[pmd]p|mt|f[pmd])/.test(key) && (key !== 'clavicle' || q.bone === key || q.second === key)), X = (q.x0 + q.x1) / 2, Y = (q.y0 + q.y1) / 2, W = (q.x1 - q.x0) * 0.35, H = (q.y1 - q.y0) * 0.35;
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) for (const { key, parts } of P) if (parts.some((p) => inside(p.rest, [X + W * i / 5, Y + H * j / 5]))) n[key] = (n[key] ?? 0) + 1;
  const [key, c] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] ?? []; return c >= 18 ? key : null;
}
// A break of the neck or the top of the thigh bone runs in ways that a cut across the shaft would show wrongly.
function nearHip(q) { const b = metaFor().femur; return localLine(b, S.placements.femur, [[(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2]], S.film, S.mirror)[0][1] < b.bounds[0][1] + 100; }
// The same for the head of the upper arm bone.
function nearShoulder(q) { const b = metaFor().humerus; return localLine(b, S.placements.humerus, [[(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2]], S.film, S.mirror)[0][1] < b.bounds[0][1] + 45; }
// Where a point of the bone lies on the film once the breaks above it have moved it, and the way back.
function moved(key, pt, back = false) {
  const D = distalDir(S.placements[key]), L = S.fractures.filter((f) => f.bone === key).map((f) => { const l = f.line.map((q) => filmToScene(S.film, q)), o = [0, 1].map((i) => (l[0][i] + l.at(-1)[i]) / 2); return { f, o, at: o[0] * D[0] + o[1] * D[1], k: basis(f) }; }).sort((a, b) => b.at - a.at); let p = filmToScene(S.film, pt);
  for (const { f, o, at, k } of back ? L.reverse() : L) {
    const sh = [0, 1].map((i) => k.t[i] * f.across + k.n[i] * f.apart), a = f.turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), past = (q) => q[0] * D[0] + q[1] * D[1] > at;
    if (back) { const x = p[0] - o[0] - sh[0], y = p[1] - o[1] - sh[1], q = [o[0] + x * c + y * s, o[1] - x * s + y * c]; if (past(q)) p = q; } else if (past(p)) { const x = p[0] - o[0], y = p[1] - o[1]; p = [o[0] + x * c - y * s + sh[0], o[1] + x * s + y * c + sh[1]]; }
  }
  return sceneToFilm(S.film, p);
}
// A break whose two pieces were each placed on the film. c: line, turn in degrees and shift in mm.
function movedBreak(bone, c) {
  const fr = { bone, line: c.line, across: 0, apart: 0, depth: 0, turn: +c.turn.toFixed(1), tilt: 0, slope: 0, seed: 3 + S.fractures.length, auto: true, read: false }, k = basis(fr); fr.across = +(c.shift[0] * k.t[0] + c.shift[1] * k.t[1]).toFixed(1); fr.apart = +(c.shift[0] * k.n[0] + c.shift[1] * k.n[1]).toFixed(1); S.fractures.push(fr); return fr;
}
// A thigh bone broken above the knee, with the knee end turned away and slid past the shaft. Used only when turning
// the knee end fits the film clearly better.
async function slidThigh() {
  const key = 'femur', p = S.placements[key], L = (S.finds ?? []).filter((q) => q.sure >= LIKELY && boneUnder(q) === key && !nearHip(q)), token = S.token; if (!p || L.length !== 1) return [];
  const r = await within(work({ job: 'slid', bone: slim(metaFor()[key]), placement: { P: p.P, D: p.D, w: 1 }, boxes: L, mirror: S.mirror, mm: S.film.mmPerPx, gray: S.gray, w: S.film.width, h: S.film.height }), 60, 'The search for moved pieces').catch((e) => { console.error(e); return null; }); if (S.token !== token) return [];
  S.read.slid = r && [r.low.was, r.low.s, r.up.s, r.up.turn].map((v) => +v.toFixed(2)); if (!r || r.low.s < 0.9 || r.low.s - r.low.was < 0.35 || r.up.s < 1.3) return [];
  S.read.view = 'unsure'; S.placements[key] = { ...r.up.placement, below: Math.max(0, r.up.placement.D[1] - r.low.placement.D[1]) }; const fr = movedBreak(key, r.up); fr.zone = Math.max(L[0].x1 - L[0].x0, L[0].y1 - L[0].y0) * S.film.mmPerPx; fr.hint = mayShatter(L[0]); L[0].cut = key; sync(); rebuild([key]); S.active = 0; select(key); S.panel = 'break'; setView('film'); ui(); return [fr];
}
// How well both pieces of a broken collarbone must follow the film before they are shown.
const COLLAR = 1;
// A broken collarbone on a shoulder film. Its two pieces are placed on their own, because they rarely stay in line.
async function brokenCollar() {
  const key = 'clavicle', hum = S.placements.humerus, L = (S.finds ?? []).filter((q) => q.sure >= LIKELY && q.bone === key), token = S.token; if (!hum || L.length !== 1) return [];
  const [{ map }, { frame }] = await Promise.all([import('./foot.js'), import('./longbones.js')]), mm = S.film.mmPerPx, b = B.meta.humerus, f = frame(b, hum, S.mirror, mm), [x, y] = b.head, head = [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty], views = {}, lies = {};
  // A view from 45 degrees shortens the bone so much that it fits anything.
  for (const v of S.turned ? [S.turned] : Object.keys(B.meta[key].views).filter((v) => !v.startsWith('45'))) { const q = besideBone(key, v), m = map([0, 0, Math.PI / 2, 1 / mm, 1], S.mirror), [X, Y] = q.at; views[v] = slim(q.meta); lies[v] = placeBeside({ view: v, maps: { [key]: { ...m, tx: head[0] - m.ax * X - m.bx * Y, ty: head[1] - m.ay * X - m.by * Y } } }, mm)[key]; }
  const [l] = Object.values(lies); if ((l.P[0] - l.D[0]) * ((L[0].x0 + L[0].x1) / 2 - head[0]) <= 0) return [];
  const r = await within(work({ job: 'collar', views, placement: lies, boxes: L, mirror: S.mirror, mm, joint: { head, ...(S.turned ? { sizes: [1, 1.1] } : {}) }, gray: S.gray, w: S.film.width, h: S.film.height }), 60, 'The collarbone fit').catch((e) => { console.error(e); return null; }); if (S.token !== token) return [];
  S.read.collar = r && { view: r.view, s: [r.s, r.inner, r.outer].map((v) => +v.toFixed(2)), size: r.size, off: Math.round(r.off), turn: r.turn, shift: r.shift.map(Math.round) }; if (!r || Math.min(r.inner, r.outer) < COLLAR) return [];
  S.turned = r.view; S.placements[key] = r.placement; const fr = movedBreak(key, r); fr.zone = Math.max(L[0].x1 - L[0].x0, L[0].y1 - L[0].y0) * mm; fr.hint = mayShatter(L[0]); L[0].cut = key; sync(); rebuild(); S.active = S.fractures.length - 1; select(key); S.panel = 'break'; setView('film'); ui(); return [fr];
}
// Likely breaks are cut into the 3D bones. Marks that overlap along one bone are one break. A sideways step seen in the shaft sets the place more exactly.
async function cutFinds(step) {
  if (S.part === 'foot' && S.roll === 90) return []; // from the side the long bones of the foot lie over each other
  const token = S.token, out = []; showFilm('front');
  const list = []; for (const q of (S.finds ?? []).filter((x) => x.sure >= LIKELY && !x.cut).slice(0, 8)) {
    const g = 6 / S.film.mmPerPx, hit = step && step.at[0] > q.x0 - g && step.at[0] < q.x1 + g && step.at[1] > q.y0 - g && step.at[1] < q.y1 + g, key = hit ? step.bone : boneUnder(q);
    if (!key || (key === 'femur' && nearHip(q)) || (key === 'humerus' && nearShoulder(q))) continue;
    const at = hit ? step.at : [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2], p = S.placements[key], v = [p.D[0] - p.P[0], p.D[1] - p.P[1]], l = Math.hypot(...v), along = ((at[0] - p.P[0]) * v[0] + (at[1] - p.P[1]) * v[1]) / l, half = ((q.x1 - q.x0) * Math.abs(v[0]) + (q.y1 - q.y0) * Math.abs(v[1])) / l / 2;
    const same = list.find((o) => o.key === key && Math.abs(o.along - along) < o.half + half); if (same) { same.also.push(q); continue; } list.push({ key, q, at, along, half, also: [] });
  }
  // From the body end down, so that a lower break is looked for where the upper one has moved it.
  for (const { key, q, at, also, along } of list.sort((a, b) => a.along - b.along)) { const was = S.placements[key], fr = await autoBreak({ bone: key, at, box: q }); if (S.token !== token) return [];
    if (!fr) continue; out.push(fr); for (const x of [q, ...also]) x.cut = key;
    // The next mark further down shows where the bone runs. A shift that would take the bone away from it was read wrongly.
    if ((fr.turn || fr.across) && list.some((o) => o.key === key && o.along > along && hyp(moved(key, o.at, true), o.at) * S.film.mmPerPx > 10)) { fr.turn = fr.across = fr.apart = 0; S.placements[key] = was; sync(); rebuild([key]); }
  }
  if (out.length) { S.active = 0; select(out[0].bone); S.panel = 'break'; setView('film'); ui(); } return out;
}
// How long the shattered zone is drawn, in mm: most of the marked box, but not out of proportion to the width of the bone.
const zoneOf = (box, wide) => +Math.min(3 * wide, Math.max(0.9 * wide, 0.7 * box)).toFixed(1);
// Shows a break as a shattered zone with loose pieces, or as one cut again.
function loosen(fr, on) {
  const l = localLine(metaFor()[fr.bone], S.placements[fr.bone], fr.line, S.film, S.mirror), was = fr.shatter ?? 0; fr.shatter = on ? zoneOf(fr.zone ?? 0, Math.max(6, Math.abs(l[0][0] - l.at(-1)[0]) - 6)) : 0; if (was !== fr.shatter) rebuild([fr.bone]); ui();
}
// Cuts the bone along the break line read from the film, or straight across if no line stands out there.
// Then it looks for how far the far piece has moved.
async function autoBreak({ bone: key, at, box }) {
  const more = S.fractures.some((f) => f.bone === key); if (more) at = moved(key, at, true);
  const b = metaFor()[key], p = S.placements[key], a = placedAffine(b, p, S.film, S.mirror), v = [p.D[0] - p.P[0], p.D[1] - p.P[1]], end = Math.min(5, (b.bounds[1][1] - b.bounds[0][1]) / 5), y = Math.min(b.bounds[1][1] - end, Math.max(b.bounds[0][1] + end, b.p[1] + (b.d[1] - b.p[1]) * ((at[0] - p.P[0]) * v[0] + (at[1] - p.P[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2))), [c, wd] = bendAt(p.bend, y), xs = []; b.outline.forEach((q, i) => { const n = b.outline[(i + 1) % b.outline.length]; if ((q[1] > y) !== (n[1] > y)) xs.push(q[0] + (n[0] - q[0]) * (y - q[1]) / (n[1] - q[1])); }); if (xs.length < 2) return null;
  const x0 = Math.min(...xs) * wd + c - 3, x1 = Math.max(...xs) * wd + c + 3, on = (x, t) => sceneToFilm(S.film, applyAffine(a, x, t)); let line = [x0, x1].map((x) => on(x, y)), read = false, zone = 0, hint = false;
  if (box) {
    // The box in the directions of the bone, in mm.
    const u = [a.b, a.e], l = Math.hypot(...u), h = S.film.mmPerPx * ((box.x1 - box.x0) / 2 * Math.abs(u[0]) + (box.y1 - box.y0) / 2 * Math.abs(u[1])) / l / l, t = localLine(b, p, [more ? at : [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2]], S.film, S.mirror)[0][1], lo = b.bounds[0][1] + end, hi = b.bounds[1][1] - end;
    const { traceBreak } = await import('./trace.js'), f = traceBreak({ gray: S.gray, width: S.film.width, height: S.film.height }, more ? (x, y) => moved(key, on(x, y)) : on, [x0 + 3, x1 - 3], [Math.max(lo, t - h), Math.min(hi, t + h)], { min: 1.6 });
    if (f?.line) { const q = f.line, e = (i, j, d) => { const s = (q[i][1] - q[j][1]) / (q[i][0] - q[j][0]); return [q[i][0] + d, q[i][1] + s * d]; }; line = [e(0, 1, -3), ...q, e(q.length - 1, q.length - 2, 3)].map((v) => on(...v)); read = true; }
    zone = 2 * h; hint = mayShatter(box);
  }
  const fr = { bone: key, line, across: 0, apart: 0, depth: 0, turn: 0, tilt: 0, slope: 0, seed: 3 + S.fractures.length, auto: true, read, zone, hint }; S.fractures.push(fr); S.active = S.fractures.length - 1; if (!more && (p.bend || (S.part === 'foot' && /^mt/.test(key)))) await matchPiece(fr); if (!S.fractures.includes(fr)) return null;
  sync(); rebuild([key]); if (S.broken[key]?.seams.length) return fr; S.fractures = S.fractures.filter((x) => x !== fr); S.active = 0; sync(); rebuild([key]); return null;
}
function report(cut, sure, weak = false, rough = false) {
  const part = { hand: 'hand and wrist', forearm: 'forearm', leg: 'lower leg', thigh: S.read?.hip ? 'hip' : 'thigh', limb: 'leg', upper: 'shoulder or upper arm', elbow: 'elbow', foot: 'foot' }[S.part], names = [...new Set(cut.map((f) => `the ${esc(boneInfo(f.bone).name.toLowerCase())}`))].join(' and ');
  if (weak) { say(`This was read as a <b>${part}</b>, but <b>the bones do not fit this film well</b>. Tap the ends of the bones to place them properly. ${findText()}`, [['Tap the ends', () => askEnds(S.part), true], ['Correct something', correct]], true); return; }
  const likely = S.finds?.filter((q) => q.sure >= LIKELY).length ?? 0, rest = likely - (S.read?.pieces > 1 ? likely : S.finds.filter((q) => q.sure >= LIKELY && q.cut).length);
  const added = S.read?.pieces > 1 ? ` In 3D, the thigh bone is in <b>${S.read.pieces} pieces</b>, each shifted and turned as on the film. Loose chips, if there are any, are not shown.` : cut.length ? ` In 3D, ${names} ${cut.length > 1 ? 'are' : 'is'} ${cut.every((f) => f.read) ? 'cut along the break line the app read from the film. Check it against the film' : cut.some((f) => f.read) ? 'cut. Where the break line could not be read, the cut is straight across' : 'cut straight across, because the break line could not be read'}.${rest > 0 ? ` ${rest === 1 ? 'One other mark is' : `${rest} other marks are`} on the film only.` : ''}` : likely ? S.read?.hip ? ' It is not cut into the 3D bone, because the app cannot show breaks close to the hip joint correctly yet.' : S.read?.shoulder ? ' It is not cut into the 3D bone, because it is outside the shaft of the upper arm bone or too close to the shoulder joint.' : S.part === 'foot' && S.roll === 90 ? ' It is not cut into the 3D bones, because on a side view the bones of the foot lie over each other.' : ' It could not be matched to one long bone, so it is not in 3D.' : '', only = S.turned ? '' : S.read?.shoulder ? ' Only the upper arm bone is matched to the film. The collarbone and shoulder blade are not in 3D.' : S.read?.hip ? ' Only the thigh bone is matched to the film. The pelvis is not in 3D.' : '';
  say(`This was read as ${S.part === 'elbow' ? 'an' : 'a'} <b>${part}</b>. ${findText()}${added}${only}${S.read?.whole && S.read.view === 'side' ? ' <b>This looks like a side view, but the leg bones are drawn as seen from the front</b>, so their shape does not match the film. The kneecap is left out.' : ''}${S.placements.patella ? ' The kneecap is not read from the film. It is shown where it normally sits.' : ''}${rough ? ' <b>The bones are placed roughly</b>, so their size and position can be off.' : ''}${sure ? '' : ' Check that this is the right body part and that the bone outlines follow the film.'}`, [...(cut.length ? [['See the break', () => { setView('break'); ui(); }, true], ...(cut.some((f) => f.hint) ? [['Show loose pieces', () => { const L = cut.filter((x) => x.hint); for (const f of L) loosen(f, true); S.active = S.fractures.indexOf(L[0]); select(L[0].bone); setView('break'); say('The bone is now shown in <b>loose pieces</b>. Their number, size and place are <b>an illustration</b>, not read from the film.', [['Show one cut again', () => { for (const f of cut) loosen(f, false); report(cut, sure, weak, rough); }], ['Close', () => say(null)]]); ui(); }]] : []), ['Show on whole body', toBody], ['Remove it from 3D', () => { const k = S.fractures.map((f) => f.bone); S.fractures = []; S.active = 0; sync(); rebuild(k); setView('film'); say(null); ui(); }]] : [['Mark a break', () => { say(null); startTrace(); }]]), ...(S.part === 'hand' ? SIDES() : []), ['Correct something', correct], ...backButton()], !sure);
}
function correct() {
  const O = S.opened; say('What should be changed?', [...SIDES(), ...(S.part === 'hand' || S.part === 'foot' ? [] : [['Bones are off, tap their ends', () => askEnds(S.part)]]), ['Wrong body part', () => askPart(O?.img, O?.file)], ...(O?.views[1] ? [['Swap the two views', () => { S.token = {}; const a = S.side, b = { gray: S.gray, width: S.film.width, height: S.film.height, spacing: S.spacing, sameScale: a.sameScale }, o = S.opened, part = S.part; reset(a); S.side = b; S.opened = o; ui(); part === 'hand' ? startPart(part) : askEnds(part); }]] : []), ...(O?.cut ? [['It is one film', () => { S.token = {}; reset(O.img); S.opened = { ...O, cut: null, views: [O.img] }; ui(); autoProcess(); }]] : []), ['Close', () => say(null)]]);
}
// Parts that one X-ray cannot be matched to in 3D: say so, and open named anatomy instead.
function noMatch(part, votes, fine) {
  const sure = votes[part], next = topOf(votes, Object.keys(votes).filter((k) => k !== part)), word = (k) => k === 'other' && fine ? FINE_WORD[topOf(fine, ['neck', 'spine', 'skull'])] : REGION_WORD[k];
  const to = part === 'chest' ? [['Open a named chest in 3D', async () => { await setTab('scan'); scan.open('chest'); }]] : [['Open the named skeleton in 3D', () => { setMode('advanced'); setTab('body'); }]];
  say(`This ${sure > 0.7 ? 'looks' : 'may look'} like a <b>${word(part)}</b> film${sure < 0.6 && next ? `, or a ${word(next)} film` : ''}. ${findText()} ${part === 'hip' || part === 'shoulder' ? unmatched('The bones could not be matched to this film') : 'The app cannot match this part to a film yet'}, so the 3D shows standard bones.`, [...again(), ...to, ['It is another part', () => askPart(S.opened?.img, S.opened?.file)], ...backButton()], true); standard(part === 'other' ? topOf(fine ?? { skull: 1 }, ['neck', 'spine', 'skull']) : part); ui();
}

// ---------- the Process buttons ----------

let want = null; const pickScan = async (id) => { await setTab('scan'); $(id).click(); };
$('#process').addEventListener('click', (e) => {
  const k = e.target.dataset.process; if (!k) return;
  if (k === 'xray') { if (S.sample || !S.gray) $('#file').click(); else autoProcess(); return; }
  if (k === 'print') { if (S.opened && !S.sample) openSheet(S.opened.file); else { want = 'print'; $('#file').click(); } return; }
  pickScan('#sc-files');
});

let sheet = null;
async function openSheet(file) {
  const { SheetView } = await import('./sheet.js'); sheet ??= new SheetView($('#sheet'), { back: () => setTab('xray'), go: async (id) => { await setTab('scan'); scan.open(id); } });
  const was = document.body.dataset.tab; await setTab('sheet'); say(null);
  try { await sheet.open(file); } catch (e) { await setTab(was === 'scan' ? 'scan' : 'xray'); if (was === 'scan') scan.say(esc(e.message), true); else say(esc(e.message), [['Close', () => say(null)]], true); }
}

async function startPart(part) {
  const token = S.token; S.part = part;
  if (part !== 'hand') return askEnds(part);
  guide('Finding the hand and placing its 29 bones. The 3D view appears here in a moment.');
  say('Finding the hand on the film.', [], false, 0);
  let hand; try { const { findHand } = await import('./landmarks.js'); hand = await findHand(S.gray, S.film.width, S.film.height, (p) => S.token === token && progress(p * 0.5)); } catch (e) { console.error(e); }
  if (S.token !== token) return; if (!hand || hand.votes < 3) { manual('hand'); return; }
  say('Fitting 29 bones to the outlines on the film.', [], false, 0.5);
  return fitTheHand(hand, (p) => S.token === token && progress(0.5 + p * 0.5));
}
async function fitTheHand(hand, onProgress) {
  const token = S.token;
  const r = await work({ job: 'fit', bones: strip(B.meta), template: B.template, landmarks: hand.landmarks, gray: S.gray, w: S.film.width, h: S.film.height }, onProgress).catch((e) => { console.error(e); return null; });
  if (S.token !== token) return; if (!r) return manual('hand');
  S.placements = r.placements; S.mirror = r.mirror; S.film.mmPerPx = S.spacing ?? r.mmPerPx; S.fitScore = r.score; afterPlace(r.score >= 0.92);
}

const ENDS = { forearm: ['elbow', 'wrist'], leg: ['knee', 'ankle'], thigh: ['hip', 'knee'], upper: ['shoulder', 'elbow'] };
const HINT = { radius: 'the bone on the thumb side, wide at the wrist', ulna: 'the bone on the little finger side, big at the elbow', tibia: 'the thick shin bone', fibula: 'the thin outer bone', femur: 'the thigh bone', humerus: 'the upper arm bone' };
const slim = (b) => ({ p: b.p, d: b.d, rest: b.rest, outline: b.outline, bounds: b.bounds, region: b.region });
function askEnds(part, n = 0) {
  if (part === 'limb') part = 'leg'; if (part === 'elbow') part = 'forearm';
  const keys = PARTS[part][1], k = keys[n >> 1]; S.part = part; S.turned = null; S.placements = null; S.fractures = []; if (!n) { S.mirror = 1; preview(part); film.setMode('ends'); }
  guide(`These are standard bones, not matched to your film yet. <b>Tap ${n + 1} of ${keys.length * 2}</b> on the film to match them.`);
  sync(); ui(); say(`<b>Tap ${n + 1} of ${keys.length * 2}.</b> Tap the middle of the <b>${ENDS[part][n % 2]} end of the ${k}</b>, ${HINT[k]}.`, [...(n ? [['Start again', () => askEnds(part)]] : []), ['Place by hand', () => manual(part)], ...(part === 'thigh' || part === 'upper' ? [] : [['Let the app guess', () => placeLong(part)]])]);
}
function onTap(taps) { const keys = PARTS[S.part][1]; if (taps.length < keys.length * 2) askEnds(S.part, taps.length); else placeLong(S.part, Object.fromEntries(keys.map((k, i) => [k, [taps[i * 2], taps[i * 2 + 1]]]))); }
async function placeLong(part, taps) {
  const token = S.token, keys = PARTS[part][1], m = metaFor(); film.setMode('view'); say(`Looking for the ${keys.join(' and ')} on the film.`, [], false, 0);
  const r = await work({ job: taps ? 'taps' : 'long', taps, bones: Object.fromEntries(keys.map((k) => [k, slim(m[k])])), keys, gray: S.gray, w: S.film.width, h: S.film.height, spacing: S.spacing }, (p) => S.token === token && progress(p)).catch((e) => { console.error(e); return null; });
  if (S.token !== token) return; if (!r) return manual(part);
  Object.assign(S, { placements: r.placements, mirror: r.mirror, fractures: [], active: 0, selected: null, byHand: false }); legSide(); S.film.mmPerPx = S.spacing ?? r.mmPerPx; if (viewer.plane) { viewer.scene.remove(viewer.plane); viewer.plane = null; }
  film.focus = null; film.fit(); sync(); rebuild(); setView('film'); ui();
  const sure = !!taps, tap = ['Tap the ends again', () => askEnds(part)];
  const read = limb() ? ` It reads as a <b>${S.hand === 'L' ? 'left' : 'right'} ${S.part === 'upper' ? 'arm' : 'leg'}</b> filmed from the front. Check this against the marker.` : '';
  say((sure ? 'The bones are placed. Check that the outlines follow the film from end to end. If they do not, tap the ends again.' : 'This is a best guess and is often wrong on a displaced break. Check that both outlines follow the film and are the right way up. If they are off, tap the two ends.') + read, [...SIDES(), tap, ['Place by hand', () => manual(part)], ['Mark the break', () => { say(null); startTrace(); }, true]], !sure);
}

// Bones placed by hand: read from where the two bones lie whether they must be mirrored.
function turnRound() {
  const keys = PARTS[S.part][1]; if (keys?.length !== 2) return false; const m = sideOf(metaFor(), keys, Object.fromEntries(keys.map((k) => [k, [S.placements[k].P, S.placements[k].D]])));
  const turned = m !== S.mirror; S.mirror = m; legSide(); return turned;
}
// A leg is filmed from the front, so a mirrored bone means a left leg.
function legSide() { if (S.part === 'foot') S.hand = S.mirror < 0 ? 'L' : 'R'; if (S.part === 'elbow') S.hand = S.mirror < 0 ? 'R' : 'L'; if (limb()) S.hand = S.mirror < 0 ? 'L' : 'R'; }
const SIDES = () => S.part === 'foot' ? [['Right foot', () => hand('R')], ['Left foot', () => hand('L')]] : S.part === 'hand' || S.part === 'forearm' ? [['Right hand', () => hand('R')], ['Left hand', () => hand('L')]] : S.part === 'upper' || S.part === 'elbow' ? [['Right arm', () => hand('R')], ['Left arm', () => hand('L')]] : [['Right leg', () => hand('R')], ['Left leg', () => hand('L')]];

function manual(part) {
  S.part = part; S.turned = null; const m = metaFor(), W = S.film.width, H = S.film.height; S.mirror = 1; S.placements = {};
  if (part === 'hand') {
    const T = B.template.bones, k = S.film.mmPerPx = S.spacing ?? 190 / (0.8 * Math.max(W, H)), all = Object.values(T).flatMap((t) => [t.P, t.D]).filter((p) => p[1] > -40);
    const mid = [0, 1].map((i) => (Math.min(...all.map((p) => p[i])) + Math.max(...all.map((p) => p[i]))) / 2), at = (p) => [W / 2 + (p[0] - mid[0]) / k, H / 2 - (p[1] - mid[1]) / k];
    for (const [key, t] of Object.entries(T)) S.placements[key] = { P: at(t.P), D: at(t.D), w: t.w };
  } else {
    S.placements = standing(part, S.film);
  }
  S.byHand = part !== 'hand'; if (S.byHand) turnRound(); legSide();
  setMode('advanced'); sync(); rebuild(); setView('film'); select(part === 'hand' ? 'mc3' : PARTS[part][1][0]); film.setMode('adjust'); ui();
  say(part === 'hand' ? 'The hand was not found automatically. Pick a bone, then drag its blue dots onto the two ends of that bone on the film. The yellow dot sets the width.' : 'Drag the blue dots onto the two ends of each bone on the film. The yellow dot sets the width. A bone may run past the edge of the film.', [...(part === 'thigh' || part === 'upper' ? SIDES() : []), ['Done, mark the break', () => { say(null); startTrace(); }]]);
}

function afterPlace(good) {
  focusFilm(); sync(); rebuild(); setView('film'); ui();
  say(good ? 'All 29 bones are placed. Check the outlines, choose which hand it is, then draw along the break.' : 'The bones are placed, but some outlines do not sit well on this film. Check them, and drag any that are off with “Adjust a bone” in Advanced.',
    [['Right hand', () => hand('R')], ['Left hand', () => hand('L')], ['Mark the break', () => { say(null); startTrace(); }, true]], !good);
}
function hand(h) { if (h !== S.hand) dropBeside(); S.hand = h; if (['thigh', 'limb', 'upper'].includes(S.part)) S.mirror = h === 'L' ? -1 : 1; if (S.part === 'elbow' && !S.turned) S.mirror = h === 'L' ? 1 : -1; rebuild(); setView('film'); ui(); $$('#film-msg button').forEach((b) => b.classList.toggle('primary', b.textContent.startsWith(h === 'R' ? 'Right' : 'Left'))); }

const workers = []; let wid = 0; const strip = (m) => Object.fromEntries(Object.entries(m).filter(([, b]) => b.region === 'hand').map(([k, b]) => [k, { p: b.p, d: b.d, rest: b.rest, outline: b.outline, bounds: b.bounds, region: b.region }]));
function work(msg, onProgress, lane = 0, again = true) {
  const worker = workers[lane] ??= new Worker(new URL('./fit.worker.js', import.meta.url), { type: 'module' }), id = ++wid;
  return new Promise((ok, no) => {
    const end = () => { worker.removeEventListener('message', h); worker.removeEventListener('error', bad); };
    const h = ({ data }) => { if (data.id !== id) return; if (data.progress !== undefined) return onProgress?.(data.progress); end(); data.error ? no(new Error(data.error)) : ok(data.result); };
    // A worker whose file did not load never answers. It is started once more.
    const bad = (e) => { end(); if (workers[lane] === worker) workers[lane] = undefined; worker.terminate(); again && !e.message ? ok(work(msg, onProgress, lane, false)) : no(e); };
    worker.addEventListener('message', h); worker.addEventListener('error', bad); worker.postMessage({ id, ...msg });
  });
}

// ---------- the break ----------

function startTrace() { showFilm('front'); film.setMode('trace'); say('Drag along the break from one edge of the bone to the other, or tap both ends of it.', [['Cancel', () => { film.setMode('view'); say(null); ui(); }]]); ui(); }

// Once a shaft break is marked, find how far the far piece has moved on this film.
async function matchPiece(fr) {
  const key = fr.bone, b = metaFor()[key], p = S.placements[key], token = S.token, l = localLine(b, p, fr.line, S.film, S.mirror), cutAt = l.reduce((a, q) => a + q[1], 0) / l.length, img = { gray: S.gray, w: S.film.width, h: S.film.height };
  const r = await work({ job: 'settle', bone: slim(b), placement: { P: p.P, D: p.D, w: 1 }, mirror: S.mirror, mm: S.film.mmPerPx, cutAt, ...img }).catch(() => null);
  // A piece that has moved a long way is found by a wider search, used only when it fits clearly better.
  if (r?.far && r.far.s >= 0.9 && r.far.s > r.far.was + 0.4) Object.assign(r, { step: r.far.step, placement: r.far.placement });
  if (!r?.step || S.token !== token || !S.fractures.includes(fr)) return false;
  const a = placedAffine(b, { ...p, w: 1 }, S.film, S.mirror), k = basis(fr), { side, turn } = r.step, v = [side * a.a, side * a.d], u = [a.b, a.e], g = Math.tan(turn * Math.PI / 180), w = [u[0] + g * a.a, u[1] + g * a.d];
  S.placements[key] = r.placement; if (Math.abs(side) < 1.5 && Math.abs(turn) < 4) return false;
  fr.across = +(v[0] * k.t[0] + v[1] * k.t[1]).toFixed(1); fr.apart = +(v[0] * k.n[0] + v[1] * k.n[1]).toFixed(1); fr.turn = +(Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1]) * 180 / Math.PI).toFixed(1); return true;
}

async function addBreak(line) {
  const polys = film.polys(); let key = null, best = 0;
  for (const { key: k, parts } of polys) {
    let n = 0; const all = parts.map((p) => p.rest);
    for (let i = 0; i <= 20; i++) { const t = i / 20 * (line.length - 1), a = Math.min(line.length - 2, Math.floor(t)), f = t - a, q = [line[a][0] + (line[a + 1][0] - line[a][0]) * f, line[a][1] + (line[a + 1][1] - line[a][1]) * f]; if (all.some((p) => inside(p, q))) n++; }
    if (n > best || (n === best && n && k === S.selected)) { best = n; key = k; }
  }
  if (!key || best < 4) { say('That line does not cross a bone. Draw it across the broken bone.', [['Try again', startTrace], ['Cancel', () => { film.setMode('view'); say(null); ui(); }]], true); return; }
  S.fractures.push({ bone: key, line, across: 0, apart: 0, depth: 0, turn: 0, tilt: 0, slope: 0, seed: 3 + S.fractures.length }); S.active = S.fractures.length - 1;
  film.setMode('view'); const fr = S.fractures[S.active], matched = S.placements[key].bend && S.fractures.filter((f) => f.bone === key).length === 1 && await matchPiece(fr); if (!S.fractures.includes(fr)) return; rebuild([key]); select(key); S.panel = 'break'; setView('break');
  if (!S.broken[key]?.seams.length) { S.fractures.pop(); S.active = 0; rebuild([key]); say('The bone could not be cut along that line. Draw it from one edge of the bone to the other.', [['Try again', startTrace]], true); ui(); return; }
  if (matched) { say(`Break added to the ${esc(boneInfo(key).name.toLowerCase())}. The loose piece was matched to the edges on the film. Check the orange outline, and drag it if it is off or if the ends overlap.`, [['Move the loose piece', () => { say(null); moveMode(); }], ['It fits', () => { say(null); ui(); }], ['Add another line', startTrace]]); ui(); return; }
  say(`Break added to the ${esc(boneInfo(key).name.toLowerCase())}. If the pieces have moved apart, drag the orange piece until it matches the film.`, [['Move the loose piece', () => { say(null); moveMode(); }], ['It has not moved', () => { say(null); ui(); }], ['Add another line', startTrace]]); ui();
}
const inside = (poly, [x, y]) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < (poly[j][0] - poly[i][0]) * (y - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; };
function moveMode() { film.setMode(film.mode === 'move' ? 'view' : 'move'); if (film.mode === 'move') say('Drag the orange piece to move it. Drag its orange dot to turn it.', [['Done', () => { film.setMode('view'); say(null); ui(); }]]); else say(null); ui(); }

let editTimer = 0;
function onEdit(D, d, p) {
  const fr = S.fractures[S.active], pl = S.placements[S.selected], mm = S.film.mmPerPx;
  if (D.kind === 'bone') { pl.P = [pl.P[0] + d[0], pl.P[1] + d[1]]; pl.D = [pl.D[0] + d[0], pl.D[1] + d[1]]; S.editKeys = [S.selected]; }
  else if (D.kind === 'handle') {
    if (D.h === 'w') { const a = placedAffine(metaFor()[S.selected], pl, S.film, S.mirror), q = filmToScene(S.film, p), c = applyAffine(a, 0, 0), v = [pl.D[0] - pl.P[0], pl.P[1] - pl.D[1]], L = Math.hypot(...v), r = Math.abs((q[0] - c[0]) * v[1] - (q[1] - c[1]) * v[0]) / L; const b = metaFor()[S.selected], half = b.outline.reduce((z, [x, y]) => (Math.abs(y) < Math.abs(z[1]) && x > 0 ? [x, y] : z), [1, 1e9])[0]; pl.w = Math.min(1.8, Math.max(0.5, r / half)); }
    else pl[D.h] = p; S.editKeys = [S.selected];
  } else if (fr) {
    const k = basis(fr); if (D.kind === 'loose') { const v = [d[0] * mm, -d[1] * mm]; fr.across += v[0] * k.t[0] + v[1] * k.t[1]; fr.apart += v[0] * k.n[0] + v[1] * k.n[1]; }
    else { const o = k.o, q = filmToScene(S.film, p), h = film.looseHandle(), g = filmToScene(S.film, h), sx = o[0] + k.t[0] * fr.across + k.n[0] * fr.apart, sy = o[1] + k.t[1] * fr.across + k.n[1] * fr.apart; let a = (Math.atan2(q[1] - sy, q[0] - sx) - Math.atan2(g[1] - sy, g[0] - sx)) * 180 / Math.PI; a = (a + 540) % 360 - 180; if (Math.abs(a) < 20) fr.turn = Math.max(-60, Math.min(60, fr.turn + a)); }
    S.editKeys = [fr.bone];
  }
  S.pendingEdit = true; if (!editTimer) editTimer = setTimeout(() => { editTimer = 0; if (S.pendingEdit) { rebuild(S.editKeys); } }, 90);
}
function basis(fr) { const a = filmToScene(S.film, fr.line[0]), b = filmToScene(S.film, fr.line.at(-1)), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], d = distalDir(S.placements[fr.bone]); let n = [-t[1], t[0]]; if (n[0] * d[0] + n[1] * d[1] < 0) n = [-n[0], -n[1]]; return { t, n, o: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; }

const wristBreak = (fr) => fr?.bone === 'radius' && breakOf(fr).seg === 3, limb = () => ['leg', 'thigh', 'limb', 'upper'].includes(S.part);
function measureShaft(fr) {
  const r = shaftStep(S.measure), s = (S.backRight ? 1 : -1) * (r.right ? 1 : -1) * (limb() ? -1 : 1), mm = S.side.spacing ?? S.film.mmPerPx * (S.side.sameScale ? 1 : S.film.height / S.side.height);
  fr.tilt = Math.round(s * r.turn); fr.depth = +(s * r.step * mm).toFixed(1); rebuild([fr.bone]);
}
function onMeasure(m, done) { S.measure = m; if (film.shaft) { if (m.length === 4 && done) measureShaft(S.fractures[S.active]); if (done) ui(); return; } if (m.length === 4 && done) { const fr = S.fractures.find((f) => f.bone === 'radius'); if (fr) { fr.tilt = Math.round(dorsalTilt(m) + 11); rebuild(['radius']); } ui(); } else if (done) ui(); }

// ---------- views and selection ----------

function setView(v) {
  if (!S.placements && !S.preview) return; const f = 1, keys = null; if (v === 'break' && !S.placements) v = 'film';
  if (v === 'film') viewer.look([0, 0, f], [0, 1, 0], keys); if (v === 'back') viewer.look([0, 0, -f], [0, 1, 0], keys); if (v === 'side') viewer.look([facing() * S.mirror * -1 || 1, 0, 0.001], [0, 1, 0], keys);
  if (v === 'top') viewer.look([0, 1, 0.001], [0, 0, -1], keys); if (v === 'below') viewer.look([0, -1, 0.001], [0, 0, 1], keys);
  if (v === 'break') {
    const fr = S.fractures[S.active], d = distalDir(S.placements[fr.bone]), L = Math.hypot(...d), u = [d[0] / L, d[1] / L], l = S.broken[fr.bone]?.seams.find((q) => q.index === S.fractures.filter((x) => x.bone === fr.bone).indexOf(fr))?.loops.flat(); if (!l) return;
    const c = [0, 1, 2].map((q) => l.reduce((t, x) => t + x[q], 0) / l.length), r = Math.max(9, Math.max(...l.map((x) => Math.hypot(x[0] - c[0], x[1] - c[1], x[2] - c[2]))) * 1.55), dors = facing();
    // From the side, unless another bone is in the way there.
    const z = 0.62 * (S.part === 'hand' || S.part === 'forearm' ? dors : 1), dirs = [[0.75, z], [-0.75, z], [0, z], [0.75, -z], [-0.75, -z], [0, -z]].map(([k, q]) => [k * u[1] + 0.12 * u[0], -k * u[0] + 0.12 * u[1], q]);
    viewer.look(dirs.map((q) => [viewer.blocked(fr.bone, c, q), q]).reduce((a, q) => q[0] < a[0] ? q : a)[1], [0, 1, 0], viewer.ball(c, r), 1.05);
    if (!film.side) { const q = fr.line.reduce((a, x) => [a[0] + x[0] / fr.line.length, a[1] + x[1] / fr.line.length], [0, 0]), k = r * 1.7 / S.film.mmPerPx; film.fit([q[0] - k, q[1] - k, q[0] + k, q[1] + k]); }
  } else if (S.view === 'break' && !film.side) film.fit();
  $$('#views button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === v)); S.view = v;
}
// Back to the starting view: everything shown, together, seen as on the film.
function resetView() { viewer.open = 0; viewer.explode = 0; viewer.isolate = false; viewer.hidden.clear(); viewer.apply(); S.wholeFilm = false; $('#film-fit').textContent = 'Whole film'; film.fit(film.focus ?? [0, 0, film.w, film.h]); setView('film'); ui(); }
function select(k) { S.selected = k; const i = S.fractures.findIndex((f) => f.bone === k); if (i >= 0 && S.fractures[S.active]?.bone !== k) S.active = i; if (!k && viewer.isolate) viewer.isolate = false; viewer.select(k); sync(); ui(); }
function sync() { film.model = { film: S.film, bones: metaFor(), mirror: S.mirror, placements: S.placements, fractures: S.fractures, active: S.active, selected: S.selected, finds: S.finds, sideFinds: S.sideFinds, limb: limbOf(), panels: S.opened?.panels }; film.draw(); }
const sideBox = () => { const m = S.measure ?? []; if (m.length < 4) return null; const x = m.map((p) => p[0]), y = m.map((p) => p[1]), cx = (Math.min(...x) + Math.max(...x)) / 2, cy = (Math.min(...y) + Math.max(...y)) / 2, r = Math.max(Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)) * 1.1; return [cx - r, cy - r, cx + r, cy + r]; };
function showFilm(w) { if (w === 'side' && !S.side) return; const side = w === 'side'; if (film.side === side) return; film.side = side; if (!side && film.mode === 'measure') say(null); film.keep = film.keep ?? {}; const img = side ? S.side : { gray: S.gray, width: S.film.width, height: S.film.height }; const f = film.focus; film.focus = side ? sideBox() : S.sampleFocus ?? f ?? null; if (side) S.sampleFocus = f; film.measure = S.measure; film.setImage(img.gray, img.width, img.height); film.setMode(side && document.body.dataset.mode === 'advanced' ? 'measure' : 'view'); ui(); }

function say(html, buttons = [], warn = false, prog) {
  const m = $('#film-msg'); if (!html) { m.hidden = true; return; } m.hidden = false; m.classList.toggle('warn', warn);
  m.innerHTML = `<p>${html}</p>${prog !== undefined ? '<div class="prog"><i></i></div>' : ''}${buttons.length ? '<div class="row"></div>' : ''}`; if (prog !== undefined) progress(prog);
  for (const [t, fn, pri] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = `btn${pri ? ' primary' : ''}`; b.textContent = t; b.onclick = fn; m.querySelector('.row').append(b); }
}
const progress = (p) => { const i = $('#film-msg i'); if (i) i.style.width = `${Math.round(p * 100)}%`; };

// ---------- panels ----------

const breakOf = (fr) => describeBreak(fr.bone, metaFor()[fr.bone], localLine(metaFor()[fr.bone], S.placements[fr.bone], fr.line, S.film, S.mirror), S.fractures.filter((f) => f.bone === fr.bone).length, fr);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

const ask = new Ask($('#ask'));
// The same facts as on the card, as plain lines of text for the explanation.
function facts(k = S.selected) {
  if (!S.placements) return ''; const fr = S.fractures[S.active];
  if (fr && (!k || k === fr.bone)) {
    const d = breakOf(fr), h = healing(fr.bone, d, S.person), i = boneInfo(fr.bone);
    return [`Bone: ${i.name}, ${d.place}`, `Break: ${d.words}${d.named ? `, ${d.named}` : ''}`, `AO/OTA location code: ${d.code}`, `Shift on the film: ${d.shift < 0.5 ? 'none' : `about ${d.shift.toFixed(0)} mm`}`, `Found by: ${fr.auto ? 'a computer model, not confirmed. ' + (fr.read ? 'Its line was read from the film by a program and can be wrong' : 'It is drawn as a straight cut, so the real pattern is not known') : 'marked by hand'}`, `Usual healing time, adult: ${rangeText(h.range)}`, `About the bone: ${i.what}`, `Look for: ${i.watch}`].join('\n');
  }
  if (!k) return ''; const i = boneInfo(k); return [`Bone: ${i.name}, ${i.group}`, `About it: ${i.what}`, `Look for: ${i.watch}`, 'No break is marked on this bone.'].join('\n');
}
function card() { cardText(); ask.show(facts()); }
function cardText() {
  const el = $('#card'), flag = S.sample?.alert ? `<p class="flag">${esc(S.sample.alert)}</p>` : ''; if (S.standard) { el.innerHTML = S.selected && S.standard[S.selected] ? `<h2>${esc(S.standard[S.selected])}</h2><p class="soft">Standard adult bone, not matched to your film.</p>` : '<p class="soft">Standard bones of this body part. Click one to see its name. They are not matched to your film.</p>'; return; } if (!S.placements) { el.innerHTML = `<p class="soft">${S.preview ? 'Standard bones of this body part. Press Process X-ray to fit them to your film.' : 'Upload an X-ray and press Process X-ray. The bones then appear here in 3D.'}</p>`; return; }
  const fr = S.fractures[S.active], k = S.selected;
  if (fr && (!k || k === fr.bone)) {
    const d = breakOf(fr), h = healing(fr.bone, d, S.person), i = boneInfo(fr.bone);
    el.innerHTML = `${flag}<h2>${esc(i.name)}, ${esc(d.place)}</h2><p>${esc(cap(d.words))}${d.named ? `. ${esc(d.named)}` : ''}</p>
      <dl class="facts"><div><dt>Usual healing time, adult</dt><dd>${rangeText(h.range)}</dd></div>
      <div><dt>AO/OTA location code</dt><dd>${esc(d.code)}</dd></div>
      <div><dt>Line angle across the bone</dt><dd>${d.unread && !fr.read ? 'Not read' : `${fr.read ? 'About ' : ''}${d.angle}°`}</dd></div>
      <div><dt>Shift shown</dt><dd>${d.shift < 0.5 ? 'None' : `About ${d.shift.toFixed(0)} mm`}${Math.abs(fr.tilt) >= 1 ? `, tilted ${Math.round(Math.abs(fr.tilt))}°` : ''}</dd></div></dl>
      ${S.sample ? `<p class="src" style="margin-top:10px">${esc(S.sample.note)}</p>` : ''}`; return;
  }
  if (k) { const i = boneInfo(k); el.innerHTML = `${flag}<h2>${esc(i.name)}</h2><p class="soft">${esc(i.group)}</p><p style="margin-top:6px">${esc(i.what)}</p><p style="margin-top:6px"><b>Look for:</b> ${esc(i.watch)}</p>`; return; }
  el.innerHTML = `${flag}<h2>${S.part === 'hand' ? 'Hand and wrist, 29 bones' : PARTS[S.part][0]}</h2><p class="soft">Click any bone in either view to see its name and notes. Drag to turn the 3D view, scroll to zoom.</p>`;
}

const slider = (id, label, min, max, step, val, unit) => `<label class="field"><span>${label}</span><output>${(+val).toFixed(step < 1 ? 1 : 0)}${unit}</output><input type="range" data-s="${id}" data-u="${unit}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;

function panel() {
  $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.panel === S.panel)); const el = $('#panel-body'), top = el.scrollTop; if (document.body.dataset.mode !== 'advanced') return;
  let h = ''; if (!S.placements && S.panel !== 'image') h = '<p class="soft">Open an X-ray first.</p>';
  else if (S.panel === 'bones') {
    h = `<div class="row"><button class="btn" data-a="isolate" aria-pressed="${viewer.isolate}" ${S.selected ? '' : 'disabled'}>${viewer.isolate ? 'Show the others' : 'Only this bone'}</button><button class="btn" data-a="showall">Show all</button><button class="btn" data-a="zoom" ${S.selected ? '' : 'disabled'}>Zoom to it</button></div>${slider('explode', 'Spread the bones apart', 0, 1.2, 0.05, viewer.explode, '')}`;
    for (const g of GROUPS) { const ks = Object.keys(S.placements).filter((k) => boneInfo(k).group === g).sort((a, b) => /\d/.test(a) ? a.localeCompare(b) : 0); if (!ks.length) continue; h += `<h3>${g}</h3><ul class="list">${ks.map((k) => `<li class="${k === S.selected ? 'sel' : ''}"><button class="pick ${viewer.hidden.has(k) ? 'off' : ''} ${S.fractures.some((f) => f.bone === k) ? 'hit' : ''}" data-k="${k}">${esc(boneInfo(k).name)}</button><button class="eye" data-e="${k}" aria-label="${viewer.hidden.has(k) ? 'Show' : 'Hide'} ${esc(boneInfo(k).name)}">${viewer.hidden.has(k) ? 'Show' : 'Hide'}</button></li>`).join('')}</ul>`; }
  } else if (S.panel === 'break') {
    const fr = S.fractures[S.active];
    h = `<div class="row"><button class="btn" data-a="trace">${S.fractures.length ? 'Add a line' : 'Mark the break'}</button>${fr ? '<button class="btn" data-a="redraw">Redraw</button><button class="btn" data-a="delete">Remove</button>' : ''}</div>`;
    if (S.fractures.length > 1) h += `<div class="field"><span>Fracture line</span><select data-c="active">${S.fractures.map((f, i) => `<option value="${i}" ${i === S.active ? 'selected' : ''}>${i + 1}. ${esc(boneInfo(f.bone).short)}</option>`).join('')}</select></div>`;
    if (!fr) h += '<p class="soft" style="margin-top:12px">No break marked yet. Two lines on one bone make a third fragment.</p>';
    else {
      h += `<label class="field" style="margin-top:14px"><span>Pattern</span><select data-c="pattern">${[['', fr.auto ? 'Not read' : 'From the line'], ['transverse', 'Transverse'], ['oblique', 'Oblique'], ['spiral', 'Spiral'], ['multifragmentary (comminuted)', 'Comminuted'], ['avulsion', 'Avulsion'], ['greenstick', 'Greenstick'], ['impacted', 'Impacted']].map(([v, l]) => `<option value="${v}" ${v === (fr.pattern ?? '') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${metaFor()[fr.bone].region === 'hand' ? '' : `<label class="check"><input type="checkbox" data-c="loose" ${fr.shatter ? 'checked' : ''}>Show this break in loose pieces</label>`}${fr.hint && !fr.shatter ? '<p class="note"><b>This break may be shattered</b>That is a guess from the film. Look for more than one break line, then tick the box above if you agree.</p>' : ''}${fr.shatter ? '<p class="note"><b>The loose pieces are an illustration</b>Their number, size and place are not read from the film.</p>' : ''}<h3>Seen on the front view</h3>${slider('across', 'Shift sideways', -40, 40, 0.5, fr.across, ' mm')}${slider('apart', 'Gap (+) or overlap (−)', -40, 40, 0.5, fr.apart, ' mm')}${slider('turn', 'Angle', -60, 60, 1, fr.turn, '°')}
      <h3>Needs a side view</h3><p class="soft">A front view cannot show these. ${S.side ? 'Open the side view and place four points to measure them.' : 'Add the side view, or leave them at zero.'}</p>
      <div class="row"><label class="btn" for="side-file">${S.side ? 'Replace side view' : 'Add side view'}</label><input id="side-file" type="file" accept="image/*,.dcm" class="sr">${S.side ? '<button class="btn" data-a="measure">Measure on side view</button>' : ''}</div>${S.side && !wristBreak(fr) ? `<label class="field"><span>On the side view, the back of the ${S.part === 'upper' ? 'arm' : limb() ? 'leg' : 'hand and arm'} is on the</span><select data-c="back"><option value="L" ${S.backRight ? '' : 'selected'}>left</option><option value="R" ${S.backRight ? 'selected' : ''}>right</option></select></label>` : ''}
      ${slider('depth', limb() ? 'Shift: back (−) to front (+)' : S.part === 'foot' ? 'Shift: sole (−) to top (+)' : 'Shift: palm (−) to back (+)', -40, 40, 0.5, fr.depth, ' mm')}${slider('tilt', limb() ? 'Tilt: back (−) to front (+)' : S.part === 'foot' ? 'Tilt: sole (−) to top (+)' : 'Tilt: palm (−) to back (+)', -60, 60, 1, fr.tilt, '°')}${slider('slope', 'Slant of the break through the bone', -60, 60, 1, fr.slope, '°')}`;
      if (S.measure.length === 4 && wristBreak(fr)) { const t = Math.round(dorsalTilt(S.measure)); h += `<p class="note"><b>Joint surface tipped ${Math.abs(t)}° ${t > 0 ? 'towards the back of the hand' : 'towards the palm'}</b>Normal is about 11° towards the palm, so the loose piece has turned ${Math.abs(t + 11)}°.</p>`; }
      h += `${slider('open', 'Pull the pieces apart to look inside', 0, 30, 1, viewer.open, ' mm')}<label class="check"><input type="checkbox" data-c="seams" ${viewer.showSeams ? 'checked' : ''}>Outline the broken edges in red</label>`;
    }
  } else if (S.panel === 'healing') {
    const p = S.person, fr = S.fractures[S.active], opt = (v, l, c) => `<option value="${v}" ${v === c ? 'selected' : ''}>${l}</option>`;
    h = `<label class="field"><span>Age</span><input type="number" min="0" max="110" data-p="age" value="${p.age}" placeholder="Years"></label>
    <label class="field"><span>Region</span><select data-p="region">${opt('', 'Not set', p.region)}${opt('south-asia', 'South Asia', p.region)}${opt('low-sun', 'High latitude, low sun', p.region)}${opt('other', 'Elsewhere', p.region)}</select></label>
    <label class="field"><span>Physical activity</span><select data-p="activity">${opt('', 'Not set', p.activity)}${opt('low', 'Low mobility', p.activity)}${opt('mid', 'Everyday', p.activity)}${opt('high', 'Sport or heavy work', p.activity)}</select></label>
    ${[['smoker', 'Smokes'], ['diabetes', 'Has diabetes'], ['open', 'Open fracture (skin broken)']].map(([k, l]) => `<label class="check"><input type="checkbox" data-p="${k}" ${p[k] ? 'checked' : ''}>${l}</label>`).join('')}`;
    if (!fr) h += '<p class="soft" style="margin-top:14px">Mark a break to see healing times.</p>';
    else {
      const d = breakOf(fr), r = healing(fr.bone, d, p), links = new Set(r.src);
      h += `<h3>${esc(boneInfo(fr.bone).name)}, ${esc(d.place)}</h3><p class="big">${rangeText(r.range)}</p><p>${esc(r.note)}</p>`;
      if (r.extra) h += `<p>Plus about ${r.extra.from} to ${r.extra.to} weeks for a smoker.</p>`;
      for (const [t, x, s] of r.mods) { h += `<p class="note"><b>${esc(t)}</b>${esc(x)}</p>`; if (s) links.add(s); }
      h += `<h3>Sources</h3><p class="src">${[...links].map((s) => `<a href="${SOURCES[s][1]}" target="_blank" rel="noopener">${esc(SOURCES[s][0])}</a>`).join('<br>') || 'None'}</p><p class="src">These are typical ranges from published guidance, not a prediction for one patient. Healing is judged by examination and repeat X-rays.</p>`;
    }
  } else {
    h = `${slider('level', 'Brightness', -0.5, 0.5, 0.01, film.level, '')}${slider('width', 'Contrast', 0.4, 3, 0.05, film.width, '')}<p class="soft">Inverted, red and yellow, and even-brightness views are in the menu on the film. They change how the film looks, not what it holds.</p>${slider('xray', 'X-ray behind the 3D bones', 0, 1, 0.05, viewer.xray, '')}`;
    if (S.placements) h += `${S.part === 'hand' || S.part === 'forearm' ? `<div class="field"><span>Which hand</span><select data-c="hand"><option value="R" ${S.hand === 'R' ? 'selected' : ''}>Right</option><option value="L" ${S.hand === 'L' ? 'selected' : ''}>Left</option></select></div><p class="soft">One film cannot tell a right hand seen from behind from a left hand seen from the palm. Read the marker on the film.</p>` : ''}
      <p class="soft">Scale: ${S.film.mmPerPx.toFixed(3)} mm per pixel, ${S.spacing ? 'read from the DICOM file.' : 'estimated from average adult bone sizes.'}${S.fitScore ? ` Outline match: ${Math.min(100, Math.round(S.fitScore / 1.15 * 100))}%.` : ''}</p>
      <div class="row">${!['thigh', 'upper'].includes(S.part) ? '<button class="btn" data-a="snap">Snap bone to film</button>' : ''}<button class="btn" data-a="flip">Mirror the bones</button></div><h3>Save</h3><div class="row"><button class="btn" data-a="png">3D picture</button><button class="btn" data-a="json">Case file</button><label class="btn" for="case-file">Open case file</label><input id="case-file" type="file" accept=".json" class="sr"></div>`;
  }
  el.innerHTML = h; el.scrollTop = top;
}

function ui() {
  sync(); card(); panel(); const has = !!S.placements, fr = S.fractures[S.active]; if (has) { S.preview = null; guide(null); }
  $('#trace').disabled = !has; $('#trace').classList.toggle('on', film.mode === 'trace'); $('#trace').textContent = S.fractures.length ? 'Add a break line' : 'Mark the break';
  $('#move').hidden = !fr || film.side; $('#move').classList.toggle('on', film.mode === 'move'); $('#adjust').disabled = !has || film.side; $('#adjust').classList.toggle('on', film.mode === 'adjust');
  second(); $('#film-tabs').hidden = !S.side; $$('#film-tabs button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.film === 'side') === film.side));
  $('#open-break').hidden = !fr; $('#open-break').setAttribute('aria-pressed', viewer.open > 0); $('#view-break').disabled = !fr; $('#view-break').hidden = !fr; $('#mesh').setAttribute('aria-pressed', viewer.mesh); $('#backdrop').setAttribute('aria-pressed', viewer.xray > 0);
  if (has && !viewer.plane) viewer.setFilm(film.shown, S.film, Math.min(-22, viewer.bounds().min.z - 6));
  if (!has && viewer.plane) viewer.setFilm(film.shown, S.film, -30);
}

// The other X-ray of the pair, next to the one being worked on.
function second() {
  const b = $('#second'), v = S.side && (film.side ? { gray: S.gray, width: S.film.width, height: S.film.height } : S.side), found = film.side ? S.finds : S.sideFinds; b.hidden = !v; if (!v || (b.gray === v.gray && b.found === found)) return; b.gray = v.gray; b.found = found;
  const c = b.querySelector('canvas'), x = c.getContext('2d'); c.width = v.width; c.height = v.height; const d = x.createImageData(v.width, v.height); for (let i = 0; i < v.gray.length; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v.gray[i]; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0); for (const q of found ?? []) { x.lineWidth = Math.max(v.width, v.height) / 180; x.strokeStyle = q.sure >= 0.3 ? '#ffb347' : '#ffe08a'; x.setLineDash(q.sure >= 0.3 ? [] : [x.lineWidth * 3, x.lineWidth * 2]); x.strokeRect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0); }
  const t = film.side ? 'Front view' : 'Side view'; b.querySelector('span').textContent = t; b.setAttribute('aria-label', `Work on the ${t.toLowerCase()}`);
}

// ---------- wiring ----------

function setMode(m) { document.body.dataset.mode = m; $$('[data-mode-to]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.modeTo === m)); try { localStorage.setItem('mode', m); } catch {} if (m === 'basic') { if (film.mode === 'adjust' || film.mode === 'measure') film.setMode('view'); viewer.isolate = false; viewer.explode = 0; viewer.hidden.clear(); viewer.apply(); } ui(); scan?.setMode(m); if (m === 'basic' && document.body.dataset.tab === 'body') setTab('xray'); }
let scan = null;
async function setTab(t) { document.body.dataset.tab = t; $$('[data-tab-to]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tabTo === t)); $('#xray').hidden = t !== 'xray'; $('#scan').hidden = t !== 'scan'; $('#sheet').hidden = t !== 'sheet'; $('#body-map').hidden = t !== 'body'; if (t === 'body') openBody(); if (t === 'scan' && !scan) { const { ScanView } = await import('./scans.js'); scan = new ScanView($('#scan')); scan.onPictures = openSheet; scan.setMode(document.body.dataset.mode); } }

// ---------- whole body: one skeleton with the injuries from every film and scan ----------

let body = null, filmId = 0;
// The X-ray that is open now, kept whole so that it can be opened again later. brief: only what a label needs.
function snapshot(brief) {
  if (!S.placements) return null; const name = S.sample?.title ?? 'your X-ray'; if (brief) return { name, breaks: S.fractures.length };
  S.filmId ??= S.sample ? `sample:${S.sample.file}` : `film:${++filmId}:${Date.now()}`;
  return { id: S.filmId, name, sample: S.sample, case: structuredClone(caseFile()), gray: S.gray, width: S.film.width, height: S.film.height, spacing: S.spacing, side: S.side };
}
function restoreFilm(f, bone) {
  S.token = {}; say(null); reset({ gray: f.gray, width: f.width, height: f.height, spacing: f.spacing }); loadCase(f.case); Object.assign(S, { sample: f.sample ?? null, side: f.side ?? null, measure: structuredClone(f.case.measure ?? []), filmId: f.id });
  focusFilm(); $$('#samples button').forEach((b, i) => b.setAttribute('aria-pressed', SAMPLES[i].file === f.sample?.file)); rebuild(); setView('film'); select(bone ?? null);
}
async function openBody() {
  if (body) { await body.ready; body.refresh(); return; }
  const { BodyMap } = await import('./body.js');
  body ??= new BodyMap($('#body-map'), { metaFor, spunFor: (k, view) => !view ? null : isBeside(k) ? besideBone(k, view).R : isBent(k, view) ? Object.assign([...sideBone(k, view).R], { at: sideBone(k, view).at }) : null, samples: SAMPLES, person: () => S.person, snapshot, restore: restoreFilm, openTab: setTab, scan: () => scan }); await body.ready;
}
// Puts the break on the open X-ray onto the whole skeleton.
async function toBody() { setMode('advanced'); await setTab('body'); await openBody(); $('#body-map [data-do=current]')?.click(); }

$$('[data-mode-to]').forEach((b) => b.onclick = () => setMode(b.dataset.modeTo)); $$('[data-tab-to]').forEach((b) => b.onclick = () => setTab(b.dataset.tabTo));
$$('.tabs button').forEach((b) => b.onclick = () => { S.panel = b.dataset.panel; $('#panel-body').scrollTop = 0; panel(); });
$$('#views button').forEach((b) => b.onclick = () => setView(b.dataset.view)); $$('#film-tabs button').forEach((b) => b.onclick = () => showFilm(b.dataset.film));
$('#trace').onclick = () => { if (film.mode === 'trace') { film.setMode('view'); say(null); ui(); } else startTrace(); }; $('#move').onclick = moveMode;
$('#adjust').onclick = () => { film.setMode(film.mode === 'adjust' ? 'view' : 'adjust'); say(film.mode === 'adjust' ? 'Pick a bone in the list, then drag it, its two blue ends, or the yellow width dot.' : null, film.mode === 'adjust' ? [['Done', () => { film.setMode('view'); say(null); ui(); }]] : []); S.panel = 'bones'; ui(); };
$('#names').onclick = (e) => { viewer.names = viewer.names === 'all' ? 'selected' : 'all'; e.currentTarget.setAttribute('aria-pressed', viewer.names === 'all'); viewer.dirty = true; };
$('#mesh').onclick = () => { viewer.mesh = !viewer.mesh; viewer.apply(); ui(); };
$('#backdrop').onclick = () => { viewer.xray = viewer.xray ? 0 : 0.75; viewer.apply(); ui(); }; $('#outlines').onclick = (e) => { film.outlines = !film.outlines; e.currentTarget.setAttribute('aria-pressed', film.outlines); film.draw(); }; $('#film-fit').onclick = (e) => { const whole = S.wholeFilm = !S.wholeFilm; film.fit(whole ? [0, 0, film.w, film.h] : undefined); e.currentTarget.textContent = whole ? 'Closer' : 'Whole film'; };
function setLook(v) { $('#look').value = v; film.invert = v.includes('invert'); film.even = v.includes('even'); film.tint = v.includes('warm') ? 'warm' : null; film.window(); }
$('#look').onchange = (e) => setLook(e.target.value);
$('#reset-view').onclick = resetView;
$('#open-break').onclick = () => { viewer.open = viewer.open ? 0 : 12; viewer.apply(); ui(); };
$('#file').onchange = (e) => { const f = [...e.target.files], w = want; want = null; e.target.value = ''; if (!f.length) return; if (w === 'print') openSheet(f[0]); else openAny(f); };
// One place for every kind of file: it looks at the files and opens the view they need.
const XRAY = ['CR', 'DX', 'DR', 'RF', 'XA', 'MG', 'IO', 'PX', 'RG'];
async function modality(file) {
  const b = new Uint8Array(await file.slice(0, 8192).arrayBuffer()); if (String.fromCharCode(...b.slice(128, 132)) !== 'DICM') return null;
  for (let i = 132; i < b.length - 10; i++) if (b[i] === 8 && !b[i + 1] && b[i + 2] === 0x60 && !b[i + 3]) return String.fromCharCode(b[i + 8], b[i + 9]).trim();
  return null;
}
async function openAny(f) {
  if (f.length > 2 || f.some((q) => /\.(nii(\.gz)?|nrrd|mha|mgz|mgh|zip)$/i.test(q.name))) return toScan(f);
  const kinds = await Promise.all(f.map(modality)); if (kinds.some((k) => k && !XRAY.includes(k))) return toScan(f);
  if (document.body.dataset.tab !== 'xray') await setTab('xray'); return openUpload(...f);
}
const toScan = async (f) => { await setTab('scan'); scan.own(f); };
$('#second').onclick = () => { showFilm(film.side ? 'front' : 'side'); ui(); };
// ---------- the settings dashboard ----------

const LOOKS = [...$('#look').options].map((o) => [o.value, o.textContent]);
const { Dashboard } = await import('./settings.js');
const dash = new Dashboard($('#dash'), () => {
  const has = !!S.placements, fr = S.fractures[S.active], p = S.person, inScan = document.body.dataset.tab === 'scan';
  const toggle = (id, get) => ({ get, set: () => $(id).click() }), personal = (k) => ({ get: () => p[k], set: (v) => { p[k] = v; ui(); } });
  const mode = { name: 'Detail', rows: [{ kind: 'buttons', options: [['basic', 'Basic'], ['advanced', 'Advanced']], get: () => document.body.dataset.mode, run: setMode }] };
  if (document.body.dataset.tab === 'sheet') return [{ ...mode, note: 'Brightness, contrast and invert for printed slices are next to the slice.' }];
  if (document.body.dataset.tab === 'body') return [mode, { name: 'Whole body view', note: 'Direction, organs, names and Whole body, which resets the view, are above the skeleton.', rows: [] }];
  if (inScan) return [mode, { name: 'CT and MRI view', note: 'Slice brightness, measuring, cutting into the scan and the list of parts are in the panel on the right in Advanced.', rows: [
    { kind: 'select', name: 'Look from', options: [...scan.$('#sc-turn').options].map((o) => [o.value, o.textContent]), get: () => scan.$('#sc-turn').value, set: (v) => { const t = scan.$('#sc-turn'); t.value = v; t.onchange({ target: t }); } },
    { kind: 'select', name: 'Show', options: [['both', 'Both'], ['parts', '3D'], ['slices', 'Slices']], get: () => scan.show, set: (v) => { scan.show = v; scan.layout(); } },
    { kind: 'range', name: 'Spread the parts', min: 0, max: 1, step: 0.05, get: () => scan.pv.explode, set: (v) => { scan.pv.explode = v; scan.pv.apply(); } },
    { kind: 'check', name: 'Names on the parts', get: () => scan.pv.names, set: () => scan.$('#sc-names').click() }, { kind: 'check', name: 'See inside', off: !scan.scan?.shell, get: () => !!scan.in, set: () => scan.$('#sc-in').click() },
    { kind: 'buttons', options: [['r', 'Reset view']], run: () => scan.$('#sc-whole').click() }] }];
  return [mode,
    { name: '3D view', rows: [
      { kind: 'buttons', options: [['film', 'As X-ray', !has], ['back', 'Other side', !has], ['side', 'Side', !has], ['top', 'From above', !has], ['below', 'From below', !has], ['break', 'Break', !fr]], get: () => S.view, run: setView },
      { kind: 'check', name: 'Names of all bones', ...toggle('#names', () => viewer.names === 'all') }, { kind: 'check', name: 'Mesh lines on the bones', get: () => viewer.mesh, set: (v) => { viewer.mesh = v; viewer.apply(); ui(); } }, { kind: 'check', name: 'Red outline on broken edges', get: () => viewer.showSeams, set: (v) => { viewer.showSeams = v; viewer.apply(); ui(); } },
      { kind: 'range', name: 'X-ray behind the bones', min: 0, max: 1, step: 0.05, off: !has, get: () => viewer.xray, set: (v) => { viewer.xray = v; viewer.apply(); $('#backdrop').setAttribute('aria-pressed', v > 0); } },
      { kind: 'range', name: 'Spread the bones apart', min: 0, max: 1.2, step: 0.05, off: !has, get: () => viewer.explode, set: (v) => { viewer.explode = v; viewer.apply(); } },
      { kind: 'range', name: 'Open the break', min: 0, max: 30, step: 1, unit: ' mm', off: !fr, get: () => viewer.open, set: (v) => { viewer.open = v; viewer.apply(); $('#open-break').setAttribute('aria-pressed', v > 0); } },
      { kind: 'buttons', options: [['r', 'Reset view', !has]], run: resetView }] },
    { name: 'X-ray picture', rows: [
      { kind: 'select', name: 'Colours', options: LOOKS, get: () => $('#look').value, set: setLook },
      { kind: 'range', name: 'Brightness', min: -0.5, max: 0.5, step: 0.01, get: () => film.level, set: (v) => { film.level = v; film.window(); } }, { kind: 'range', name: 'Contrast', min: 0.4, max: 3, step: 0.05, get: () => film.width, set: (v) => { film.width = v; film.window(); } },
      { kind: 'check', name: 'Bone outlines', ...toggle('#outlines', () => film.outlines) },
      { kind: 'select', name: S.part === 'foot' ? 'Which foot' : S.part === 'upper' ? 'Which arm' : limb() ? 'Which leg' : 'Which hand', off: !has, options: [['R', 'Right'], ['L', 'Left']], get: () => S.hand, set: hand },
      { kind: 'buttons', options: [['r', 'Reset picture']], run: () => { film.level = 0; film.width = 1; setLook(''); ui(); } }] },
    { name: 'Person, for healing time', rows: [
      { kind: 'number', name: 'Age', min: 0, max: 110, hint: 'Years', ...personal('age') },
      { kind: 'select', name: 'Region', options: [['', 'Not set'], ['south-asia', 'South Asia'], ['low-sun', 'High latitude, low sun'], ['other', 'Elsewhere']], ...personal('region') },
      { kind: 'select', name: 'Physical activity', options: [['', 'Not set'], ['low', 'Low mobility'], ['mid', 'Everyday'], ['high', 'Sport or heavy work']], ...personal('activity') },
      ...[['smoker', 'Smokes'], ['diabetes', 'Has diabetes'], ['open', 'Open fracture (skin broken)']].map(([k, n]) => ({ kind: 'check', name: n, ...personal(k) }))] }];
});
$('#settings').onclick = () => dash.toggle();
$('#about').onclick = () => { $('#dlg-body').innerHTML = ABOUT; $('#dlg').showModal(); };

const P = $('#panel-body');
P.addEventListener('input', (e) => {
  const t = e.target, k = t.dataset.s; if (!k) return; const v = +t.value; t.previousElementSibling.textContent = `${v.toFixed(+t.step < 1 ? 1 : 0)}${t.dataset.u}`;
  if (k === 'explode') { viewer.explode = v; viewer.apply(); } else if (k === 'open') { viewer.open = v; viewer.apply(); } else if (k === 'xray') { viewer.xray = v; viewer.apply(); $('#backdrop').setAttribute('aria-pressed', v > 0); } else if (k === 'level' || k === 'width') { film[k] = v; film.window(); }
  else { const fr = S.fractures[S.active]; fr[k] = v; film.draw(); clearTimeout(editTimer); editTimer = setTimeout(() => { editTimer = 0; rebuild([fr.bone]); card(); }, 40); }
});
P.addEventListener('change', async (e) => {
  const t = e.target, c = t.dataset.c, p = t.dataset.p;
  if (p) { S.person[p] = t.type === 'checkbox' ? t.checked : p === 'age' ? (t.value === '' ? '' : +t.value) : t.value; ui(); }
  if (c === 'active') { S.active = +t.value; select(S.fractures[S.active].bone); } if (c === 'pattern') { const fr = S.fractures[S.active]; fr.pattern = t.value; loosen(fr, /comminuted/.test(t.value)); } if (c === 'loose') loosen(S.fractures[S.active], t.checked); if (c === 'seams') { viewer.showSeams = t.checked; viewer.apply(); } if (c === 'back') { S.backRight = t.value === 'R'; const fr = S.fractures[S.active]; if (fr && S.measure.length === 4) measureShaft(fr); ui(); } if (c === 'hand') { S.hand = t.value; rebuild(); setView(S.view); ui(); }
  if (t.id === 'side-file' && t.files[0]) { try { S.side = await openFile(t.files[0]); S.measure = []; showFilm('side'); } catch (x) { say(esc(x.message), [['Close', () => say(null)]], true); } ui(); }
  if (t.id === 'case-file' && t.files[0]) { try { const c2 = JSON.parse(await t.files[0].text()); loadCase(c2); rebuild(); setView('film'); ui(); } catch { say('That is not a case file from this app.', [['Close', () => say(null)]], true); } }
});
const save = (url, name) => { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); };
P.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const { k, e: eye, a } = b.dataset; const fr = S.fractures[S.active];
  if (k) select(k === S.selected ? null : k); if (eye) { viewer.hidden.has(eye) ? viewer.hidden.delete(eye) : viewer.hidden.add(eye); viewer.apply(); panel(); }
  if (a === 'isolate') { viewer.isolate = !viewer.isolate; viewer.apply(); if (viewer.isolate) viewer.look([0, 0, 1], [0, 1, 0], [S.selected]); else setView('film'); panel(); } if (a === 'showall') { viewer.hidden.clear(); viewer.isolate = false; viewer.explode = 0; viewer.apply(); setView('film'); panel(); } if (a === 'zoom') viewer.look([0, 0, 1], [0, 1, 0], [S.selected], 1.3);
  if (a === 'trace') startTrace(); if (a === 'delete' || a === 'redraw') { S.fractures.splice(S.active, 1); S.active = 0; rebuild(); ui(); if (a === 'redraw') startTrace(); }
  if (a === 'measure') { film.shaft = !wristBreak(fr); showFilm('side'); film.measure = S.measure = []; film.setMode('measure'); say(film.shaft ? 'Tap four points: two along the middle of the piece nearer the body, going towards the break, then two along the middle of the far piece, going away from the break.' : 'Tap four points: two along the middle of the shaft (the second nearer the wrist), then the palm-side rim and the back-of-hand rim of the joint surface.', [['Done', () => { say(null); showFilm('front'); }]]); }
  if (a === 'flip') { dropBeside(); S.mirror *= -1; S.byHand = false; legSide(); rebuild(); setView(S.view); ui(); }
  if (a === 'snap' && S.selected && S.selected !== 'patella' && S.part !== 'hand') { const q = S.placements[S.selected], r = await work({ job: 'settle', bone: slim(metaFor()[S.selected]), placement: { P: q.P, D: q.D, w: 1 }, mirror: S.mirror, mm: S.film.mmPerPx, cutAt: null, gray: S.gray, w: S.film.width, h: S.film.height }).catch(() => null); if (r) { S.placements[S.selected] = r.placement; rebuild([S.selected]); } ui(); return; }
  if (a === 'snap' && S.selected) { b.disabled = true; const r = await work({ job: 'snap', bones: strip(B.meta), template: B.template, state: { placements: S.placements, mirror: S.mirror, mmPerPx: S.film.mmPerPx }, keys: [S.selected], gray: S.gray, w: S.film.width, h: S.film.height }).catch(() => null); if (r) { S.placements[S.selected] = r.placements[S.selected]; rebuild([S.selected]); } ui(); }
  if (a === 'png') { viewer.render(); save(viewer.renderer.domElement.toDataURL('image/png'), 'bones-3d.png'); } if (a === 'json') save(URL.createObjectURL(new Blob([JSON.stringify(caseFile(), null, 1)], { type: 'application/json' })), 'case.json');
});
export function caseFile() { return { part: S.part, roll: S.roll, turned: S.turned, mirror: S.mirror, hand: S.hand, mmPerPx: S.film.mmPerPx, width: S.film.width, height: S.film.height, placements: S.placements, fractures: S.fractures, measure: S.measure }; }

let drags = 0; addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { drags++; $('#drop').hidden = false; } }); addEventListener('dragleave', () => { if (drags && --drags <= 0) $('#drop').hidden = true; }); addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); drags = 0; $('#drop').hidden = true; const f = [...e.dataTransfer.files]; if (f.length) openAny(f); });

window.xv = { ask, get scan() { return scan; }, get body() { return body; }, setTab, setMode, S, viewer, film, rebuild, setView, select, ui, caseFile, openUpload, openSample, facts, findText, resetView };
import('./guide.js').then(({ Guide }) => { window.xv.guide = new Guide(window.xv); }).catch((e) => console.error(e));
let m0 = 'basic'; try { m0 = localStorage.getItem('mode') ?? 'basic'; } catch {}
setMode(m0); if (window.early) { const f = window.early; window.early = null; openAny(f); } else if (SAMPLES.length && !S.token) openSample(0);
