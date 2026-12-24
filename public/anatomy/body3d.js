// The 3D stage: loads the models, builds the growing skeleton, and shows any age from birth to old age.
// The bones are one adult (BodyParts3D). Younger and older bodies are that adult resized, cut and bent, so they illustrate, they do not measure.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';
import { at, HEIGHT, SITTING, CRANIUM, FACE, ARM, HAND, FOOT, HEART, BRAIN, CENTRES, ROUND, TEETH, SWAP, WEAK } from './ages.js';

const V = (...a) => new THREE.Vector3(...a), smooth = THREE.MathUtils.smoothstep;
const BONE = '#dcc89c', PICK = '#2f6fb3', PLATE = '#0f8f9c', WEAKC = new THREE.Color('#e0672c');
const ADULT = 1714, NECK = [0, -30, 1558], NOSE = 1590, HIP = [88, -22, 889], ANKLE = [72, -22, 78], SHOULDER = [163, -25, 1392], WRIST = [255, 15, 886], BASE = [0, -30, 830];
/** A circle on the screen, in device pixels. While its radius is above 0, parts are only drawn inside it (see lens.js). */
export const CUT = { value: V(0, 0, 0) };
const cutRound = (sh) => { sh.uniforms.cut = CUT; sh.fragmentShader = `uniform vec3 cut;\n${sh.fragmentShader}`.replace('void main() {', 'void main() { if (cut.z > 0. && distance(gl_FragCoord.xy, cut.xy) > cut.z) discard;'); };
const pad = (n) => Math.ceil(n / 4) * 4;

// ---------- cutting a mesh with a plane, keeping the side where n·p >= d, and closing the cut ----------
function clip(g, n, d) {
  const { p, m, i } = g, count = p.length / 3, side = new Float32Array(count), P = [], M = [], I = [], map = new Int32Array(count).fill(-1), edge = new Map(), pts = [], ids = new Map(), next = new Map();
  for (let k = 0; k < count; k++) side[k] = p[k * 3] * n[0] + p[k * 3 + 1] * n[1] + p[k * 3 + 2] * n[2] - d || 1e-6;
  const keep = (k) => { if (map[k] < 0) { map[k] = P.length / 3; P.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); M.push(m[k * 3], m[k * 3 + 1], m[k * 3 + 2]); } return map[k]; };
  const cross = (a, b) => { if (a > b) [a, b] = [b, a]; const key = a * count + b; let r = edge.get(key); if (r === undefined) { const t = side[a] / (side[a] - side[b]); r = P.length / 3; for (let c = 0; c < 3; c++) { P.push(p[a * 3 + c] + t * (p[b * 3 + c] - p[a * 3 + c])); M.push(m[a * 3 + c] + t * (m[b * 3 + c] - m[a * 3 + c])); } edge.set(key, r); } return r; };
  const id = (v) => { const q = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], key = q.map((x) => Math.round(x * 500)).join(); let r = ids.get(key); if (r === undefined) { r = pts.length; pts.push(q); ids.set(key, r); } return r; };
  for (let t = 0; t < i.length; t += 3) {
    const tri = [i[t], i[t + 1], i[t + 2]], poly = [], cut = [];
    for (let k = 0; k < 3; k++) { const a = tri[k], b = tri[(k + 1) % 3]; if (side[a] > 0) poly.push(keep(a)); if (side[a] > 0 !== side[b] > 0) { const c = cross(a, b); poly.push(c); cut.push(c); } }
    for (let k = 2; k < poly.length; k++) I.push(poly[0], poly[k - 1], poly[k]);
    if (cut.length === 2) { const a = id(cut[0]), b = id(cut[1]); if (a !== b) { (next.get(a) ?? next.set(a, []).get(a)).push(b); (next.get(b) ?? next.set(b, []).get(b)).push(a); } }
  }
  const u = Math.abs(n[2]) < .9 ? V(0, 0, 1) : V(1, 0, 0), N = V(...n), e1 = u.cross(N).normalize(), e2 = N.clone().cross(e1), seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue; const loop = []; let c = start; while (c !== undefined && !seen.has(c)) { seen.add(c); loop.push(c); c = next.get(c).find((x) => !seen.has(x)); }
    if (loop.length < 3) continue; const flat = loop.map((k) => { const q = V(...pts[k]); return new THREE.Vector2(q.dot(e1), q.dot(e2)); }), o = P.length / 3;
    if (THREE.ShapeUtils.isClockWise(flat)) { flat.reverse(); loop.reverse(); }
    for (const k of loop) { P.push(...pts[k]); M.push(-n[0], -n[1], -n[2]); } for (const [a, b, c2] of THREE.ShapeUtils.triangulateShape(flat, [])) I.push(o + a, o + c2, o + b);
  }
  return { p: P, m: M, i: I };
}
const flip = (n) => n.map((x) => -x);

/** Long direction of a bone, and its reach along that direction. */
function axis(p) {
  const c = [0, 0, 0], n = p.length / 3; for (let k = 0; k < p.length; k++) c[k % 3] += p[k] / n; const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let k = 0; k < p.length; k += 3) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) m[a * 3 + b] += (p[k + a] - c[a]) * (p[k + b] - c[b]);
  let v = [.3, .5, .8]; for (let k = 0; k < 40; k++) { const w = [0, 1, 2].map((a) => m[a * 3] * v[0] + m[a * 3 + 1] * v[1] + m[a * 3 + 2] * v[2]), l = Math.hypot(...w); v = w.map((x) => x / l); }
  return { c, v };
}
const reach = (p, v) => { let lo = 1e9, hi = -1e9; for (let k = 0; k < p.length; k += 3) { const s = p[k] * v[0] + p[k + 1] * v[1] + p[k + 2] * v[2]; if (s < lo) lo = s; if (s > hi) hi = s; } return [lo, hi]; };

function toGeometry(g) { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.p), 3)); if (g.m) o.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.m), 3)); o.setIndex(new THREE.BufferAttribute(new Uint32Array(g.i), 1)); if (!g.m) o.computeVertexNormals(); return o; }

export class Body3D {
  constructor(host, on) {
    this.host = host; this.on = on; this.models = {}; this.model = null; this.age = 30; this.group = 'adult'; this.picked = null; this.show = null; this.inside = false; this.area = { l: 0, r: 0, t: 92, b: 84 };
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1; host.prepend(r.domElement);
    this.scene = new THREE.Scene(); this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; this.scene.environmentIntensity = .36;
    this.cam = new THREE.PerspectiveCamera(26, 1, 5, 20000); this.cam.up.set(0, 0, 1); const key = new THREE.DirectionalLight(0xfff6e8, 2.2), rim = new THREE.DirectionalLight(0xbfd6e6, 1.1); key.position.set(-.6, .8, 1); rim.position.set(1, .2, -1); this.cam.add(key, rim); this.scene.add(this.cam);
    this.root = new THREE.Group(); this.scene.add(this.root);
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64); grad.addColorStop(0, 'rgba(40,56,68,.42)'); grad.addColorStop(1, 'rgba(40,56,68,0)'); g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(760, 460), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })); this.floor.position.set(0, 20, -2); this.floor.visible = false; this.scene.add(this.floor);
    this.ctl = new OrbitControls(this.cam, r.domElement); this.ctl.enableDamping = true; this.ctl.dampingFactor = .1; this.ctl.enablePan = true; this.ctl.zoomToCursor = true; this.ctl.addEventListener('change', () => { this.dirty = true; }); this.ctl.addEventListener('start', () => { this.fly = null; });
    this.tag = document.createElement('div'); this.tag.className = 'tag3d'; this.tag.hidden = true; host.append(this.tag);
    let down; r.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; }); r.domElement.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) this.on.pick?.(this.hit(e)); });
    new ResizeObserver(() => this.size()).observe(host); this.size();
    const loop = (t) => { requestAnimationFrame(loop); if (this.fly) this.step(t); this.ctl.update(); if (this.dirty) { this.dirty = false; r.render(this.scene, this.cam); this.lens?.draw(); this.label(); this.names?.moved(); } }; requestAnimationFrame(loop);
  }
  get busy() { return !!this.fly; }
  size() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.r.setSize(w, h); this.cam.aspect = w / h; const { l, r, t, b } = this.area; this.free = Math.max(.3, (h - t - b) / h); this.freeW = Math.max(.3, (w - l - r - (w > 1000 ? 340 : 0)) / w); this.cam.setViewOffset(w, h, (r - l) / 2, (b - t) / 2, w, h); this.cam.updateProjectionMatrix(); this.dirty = true; }

  // ---------- loading ----------
  async load(name) {
    const get = (u, k) => fetch(u).then((r) => { if (!r.ok) throw Error(`${u} did not load`); return r[k](); });
    if (name === 'organs') { await this.load('skeleton'); return (this.lungs ??= this.scanned(get).catch((e) => { this.lungs = null; throw e; })); }
    if (this.models[name]) return;
    this.wait ??= {}; return (this.wait[name] ??= (async () => {
      const base = name === 'skeleton' ? '../body/body' : `../scans/${name}`, [meta, buf, bones, bin] = await Promise.all([get(`${base}.json`, 'json'), get(`${base}.bin`, 'arrayBuffer'), ...(name === 'skeleton' ? [get('../bones/bones.json', 'json'), get('../bones/bones.bin', 'arrayBuffer')] : [])]);
      const q = new Uint16Array(buf, 0, meta.nv * 3), idx = new Uint32Array(buf, meta.nv * 6, meta.nf * 3), [lo, hi] = meta.box, group = new THREE.Group();
      const parts = meta.parts.map((p) => {
        const fine = bones && this.fine(p, bones, bin); let g = fine;
        if (!g) { const v = new Float32Array(p.v[1] * 3); for (let k = 0; k < v.length; k++) v[k] = lo[k % 3] + q[p.v[0] * 3 + k] / 65535 * (hi[k % 3] - lo[k % 3]); g = { p: v, i: idx.slice(p.f[0] * 3, (p.f[0] + p.f[1]) * 3) }; }
        const geo = toGeometry(g), bone = name === 'skeleton' && p.group !== 'Organs', part = { name: p.name, tag: p.tag, set: p.group, side: p.side, key: p.key ?? (/hip bone/.test(p.name) ? 'hip' : undefined), color: bone ? p.group === 'Teeth' ? '#efe6d0' : p.group === 'Rib cartilage' ? '#a9c4c9' : BONE : p.color, base: g.p, idx: g.i, normals: geo.attributes.normal.array.slice(), pieces: [], model: bone || name !== 'skeleton' ? name : 'organs' };
        part.place = part.model !== 'skeleton' && name !== 'skeleton' ? 'whole' : /Skull|Teeth/.test(p.group) || p.name === 'Brain' ? 'head' : /hand and wrist/.test(p.group) ? 'hand' : /foot and ankle/.test(p.group) ? 'foot' : /leg$/.test(p.group) ? 'leg' : /humerus|radius|ulna/.test(p.name) ? 'arm' : 'trunk';
        part.whole = this.mesh(geo, part, 'bone'); group.add(part.whole); return part;
      });
      this.root.add(group); group.visible = false; this.models[name] = { group, parts };
    })());
  }
  /** Lungs, windpipe and liver from the chest CT, sized to fit the ribs of this skeleton. The skeleton's own lungs are only their airways. */
  async scanned(get) {
    const [meta, buf] = await Promise.all([get('../scans/chest.json', 'json'), get('../scans/chest.bin', 'arrayBuffer')]), q = new Uint16Array(buf, 0, meta.nv * 3), idx = new Uint32Array(buf, meta.nv * 6, meta.nf * 3), [lo, hi] = meta.box, { parts, group } = this.models.skeleton;
    const use = meta.parts.filter((p) => /lung,|Trachea|^Liver/.test(p.name)).map((p) => { const v = new Float32Array(p.v[1] * 3); for (let k = 0; k < v.length; k++) v[k] = lo[k % 3] + q[p.v[0] * 3 + k] / 65535 * (hi[k % 3] - lo[k % 3]); return { p, v, i: idx.slice(p.f[0] * 3, (p.f[0] + p.f[1]) * 3) }; });
    const box = new THREE.Box3(), at0 = new THREE.Vector3(); for (const u of use) if (/lung,/.test(u.p.name)) for (let k = 0; k < u.v.length; k += 3) box.expandByPoint(at0.fromArray(u.v, k));
    const to = [[-129, 121], [-84, 82], [1192, 1440]], a = box.min.toArray(), b = box.max.toArray();
    for (const n of ['Left lung', 'Right lung', 'Liver']) { const p = parts.find((x) => x.name === n); if (p) p.name = n === 'Liver' ? 'Vessels in the liver' : `Airways in the ${n.toLowerCase()}`; }
    for (const u of use) {
      for (let k = 0; k < u.v.length; k++) { const c = k % 3; u.v[k] = to[c][0] + (u.v[k] - a[c]) / (b[c] - a[c]) * (to[c][1] - to[c][0]); }
      const geo = toGeometry({ p: u.v, i: u.i }), clear = !/Trachea/.test(u.p.name), part = { name: u.p.name, tag: u.p.tag, set: 'Organs', color: /Liver/.test(u.p.name) ? '#9a4d3c' : clear ? '#cf8f8c' : '#d8c3a5', clear, base: u.v, idx: u.i, normals: geo.attributes.normal.array.slice(), pieces: [], model: 'organs', place: 'trunk' };
      part.whole = this.mesh(geo, part, 'bone'); group.add(part.whole); parts.push(part);
    }
  }
  /** The detailed shape of a limb, shoulder or hip bone, set into the standing body. */
  fine(p, bones, bin) {
    const side = p.side === 'L' ? -1 : 1; let key = p.key, fit = p.fit;
    if (/hip bone/.test(p.name)) { key = side < 0 ? 'hipL' : 'hipR'; fit = [[1, 0, 0, 0], [0, 0, 1, -29.95], [0, -1, 0, 933.1]]; }
    else if (p.name === 'Sacrum') { key = 'sacrum'; fit = [[1, 0, 0, 0], [0, 0, 1, -29.95], [0, -1, 0, 933.1]]; }
    else if (/scapula/.test(p.name)) { key = 'scapula'; fit = [[side, 0, 0, side * 164.4], [0, 0, 1, -24.4], [0, -1, 0, 1392.7]]; }
    const b = bones[key]; if (!b || !fit) return null;
    const raw = new Int16Array(bin, b.o, b.v * 3), at0 = b.o + pad(b.v * 6) * 2, id = new Uint16Array(bin, at0, b.t * 3), v = new Float32Array(b.v * 3), i = new Uint32Array(id);
    for (let k = 0; k < v.length; k += 3) for (let r = 0; r < 3; r++) v[k + r] = (fit[r][0] * raw[k] + fit[r][1] * raw[k + 1] + fit[r][2] * raw[k + 2]) / 100 + fit[r][3];
    const [a, c, d] = fit, det = a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0]);
    if (det < 0) for (let k = 0; k < i.length; k += 3) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
    return { p: v, i };
  }
  mesh(geo, part, kind, centre) {
    const soft = kind === 'cartilage', m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: soft ? '#6fb4c4' : kind === 'plate' ? PLATE : part.color, roughness: soft ? .25 : .58, transparent: soft, opacity: soft ? .34 : 1, depthWrite: !soft })); m.material.onBeforeCompile = cutRound;
    m.userData = { part, kind, centre }; m.renderOrder = soft ? 3 : 1; return m;
  }

  // ---------- the growing bones ----------
  /** Cuts every limb and hip bone at its growth plates. Done once, the first time a child is shown. */
  grow() {
    if (this.grown) return; this.grown = true; const { parts, group } = this.models.skeleton;
    const hand = V(255, 20, 872), foot = V(70, -20, 62);
    for (const part of parts) {
      const s = part.side === 'L' ? -1 : 1, whole = { p: part.base, m: part.normals, i: part.idx }, put = (g, kind, centre) => { if (!g.i.length) return; const geo = toGeometry(g); geo.computeBoundingBox(); const mesh = this.mesh(geo, part, kind, centre); mesh.userData.mid = geo.boundingBox.getCenter(V()); mesh.visible = false; group.add(mesh); part.pieces.push(mesh); };
      if (ROUND[part.key]) { const c = { from: ROUND[part.key][0], to: ROUND[part.key][1], name: part.name, round: 1 }; put(whole, 'centre', c); put(whole, 'cartilage', c); continue; }
      if (/^Frontal|parietal/.test(part.name)) { this.softSpot(part, whole, put); continue; }
      const list = CENTRES[part.key]; if (!list) continue;
      const { v } = axis(part.base), home = part.place === 'hand' ? hand : part.place === 'foot' ? foot : null; let rest = whole;
      for (const c of list) {
        let n, d; const [lo, hi] = reach(part.base, v);
        if (c.point) { n = [c.normal[0] * s, c.normal[1], c.normal[2]]; d = c.point[0] * s * n[0] + c.point[1] * n[1] + c.point[2] * n[2]; }
        else {
          let up = v[2] > 0 ? 1 : -1; if (home) { const h = V(home.x * s, home.y, home.z).dot(V(...v)); up = Math.abs(h - hi) < Math.abs(h - lo) ? 1 : -1; } // which end is nearer the body
          let to = c.end === 'near' ? up : -up; if (c.end === 'mid') to = v[0] * s > 0 ? -1 : 1; if (c.end === 'back') to = v[1] > 0 ? -1 : 1;
          n = v.map((x) => x * to); d = (to > 0 ? hi : -lo) - c.cut * (hi - lo);
        }
        const [a, b] = reach(part.base, n), gap = c.point ? 3.2 : Math.min(4, Math.max(.9, (b - a) * .02));
        const end = clip(rest, n, d), layer = clip(clip(rest, n, d - gap), flip(n), -d); rest = clip(rest, flip(n), -(d - gap));
        put(layer, 'plate', c);
        if (c.split) { const [x0, x1] = reach(end.p, [s, 0, 0]); let from = 0, left = end; for (const [k, z] of c.split.entries()) { from += z.share; const x = x0 + from * (x1 - x0), last = k === c.split.length - 1, bit = last ? left : clip(left, [-s, 0, 0], -x); if (!last) left = clip(left, [s, 0, 0], x); put(bit, 'centre', z); put(bit, 'cartilage', z); } }
        else { put(end, 'centre', c); put(end, 'cartilage', c); }
      }
      put(rest, 'shaft');
    }
  }
  /** The gap on top of a baby's head, where the forehead bone meets the two side bones. */
  softSpot(part, whole, put) {
    const b = this.bregma ??= (() => { const f = this.models.skeleton.parts.find((p) => p.name === 'Frontal bone').base; let best = [0, 1e9, 0]; for (let k = 0; k < f.length; k += 3) if (Math.abs(f[k]) < 8 && f[k + 2] > 1670 && f[k + 1] < best[1]) best = [f[k], f[k + 1], f[k + 2]]; return best; })();
    let left = whole; const c = { from: 1.2, to: 1.5, name: 'Soft spot (anterior fontanelle)', soft: 1 }, w = .64, l = .77;
    for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const n = [x * l, y * w, 0], d = b[0] * n[0] + b[1] * n[1] + 17; put(clip(left, n, d), 'shaft'); left = clip(left, flip(n), -d); }
    put(left, 'centre', c); put(left, 'cartilage', c);
  }

  // ---------- body shape at an age ----------
  shape() {
    const a = Math.min(this.age, 18), H = at(HEIGHT, a) * 10, sc = at(CRANIUM, a), sf = at(FACE, a), sit = at(SITTING, a), grown = a >= 18, bend = this.group === 'older' ? 1 : 0;
    const head = 124 * sc + 90 * sf, trunk = grown ? 1 : (sit * H - head) / (.516 * ADULT - 214), leg = grown ? 1 : (1 - sit) * H / BASE[2], arm = grown ? 1 : H / ADULT * at(ARM, a), hand = at(HAND, a), foot = at(FOOT, a);
    // An older back: the chest part of the spine curves forward and the neck lifts the head again.
    const path = []; if (bend) { let y = NECK[1], z = 1090; for (let s = 1090; s <= NECK[2]; s += 2) { const t = .4 * smooth(s, 1090, 1430) - .3 * smooth(s, 1440, NECK[2]); path.push([y, z, t]); y += Math.sin(t) * 2; z += Math.cos(t) * 2 * .985; } }
    const curve = (p, lock) => { if (!bend || (!lock && p[2] <= 1090)) return p; const k = lock ? path.length - 1 : Math.min(path.length - 1, (p[2] - 1090) / 2 | 0), [y, z, t] = path[k], up = p[2] - 1090 - k * 2, fwd = p[1] - NECK[1]; return [p[0], y + fwd * Math.cos(t) + up * Math.sin(t), z - fwd * Math.sin(t) + up * Math.cos(t)]; };
    const lift = leg * (BASE[2] - ANKLE[2]) + foot * ANKLE[2] + (HIP[2] - BASE[2]) * (leg - trunk), T = (p) => [p[0] * trunk, (p[1] - BASE[1]) * trunk + BASE[1], (p[2] - BASE[2]) * trunk + lift];
    const N = T(NECK), warp = (z) => (z > NOSE ? (z - NOSE) * sc : (z - NOSE) * sf), z0 = warp(NECK[2]);
    const headAt = (p) => { const f = smooth(p[2], 1555, 1625), w = (sf * .55 + sc * .45) * (1 - f) + sc * f; return [p[0] * w, N[1] + (p[1] - NECK[1]) * w, N[2] + warp(p[2]) - z0]; };
    return { H, trunk, bend, grown, T: (p) => T(curve(p)), head: (p) => headAt(curve(p, true)), headBent: (p) => curve(p, true), limb(place, s) { // scale and shift for a limb part
      const m = (v) => [v[0] * s, v[1], v[2]], join = (o, k, to) => ({ k, t: to.map((x, i) => x - k * o[i]) }), go = (A, v) => v.map((x, i) => x * A.k + A.t[i]);
      if (place === 'leg' || place === 'foot') { const L = join(m(HIP), leg, T(m(HIP))); return place === 'leg' ? L : join(m(ANKLE), foot, go(L, m(ANKLE))); }
      const A = join(m(SHOULDER), arm, T(curve(m(SHOULDER)))); return place === 'arm' ? A : join(m(WRIST), hand, go(A, m(WRIST)));
    } };
  }
  /** Moves every part to where it belongs at this age and shows the right pieces. */
  update() {
    const m = this.current(); if (!m) return; const child = this.group === 'child';
    for (const [k, x] of Object.entries(this.models)) x.group.visible = x === m;
    if (this.model === 'heart' || this.model === 'brain') { m.group.scale.setScalar(this.group === 'child' ? at(this.model === 'heart' ? HEART : BRAIN, this.age) : this.model === 'brain' && this.group === 'older' ? .97 : 1); this.paint(); return; }
    if (child) this.grow(); const S = this.S = this.shape(), v = [0, 0, 0], state = `${S.trunk}|${S.bend}|${this.age < 18 ? this.age : 18}`;
    for (const p of m.parts) {
      const limb = ['arm', 'hand', 'leg', 'foot'].includes(p.place) ? S.limb(p.place, p.side === 'L' ? -1 : 1) : null, all = [p.whole, ...p.pieces];
      for (const mesh of all) {
        const u = mesh.userData, k = this.scaleOf(u); let t, s;
        if (limb) { s = limb.k; t = limb.t; } else if (!S.bend && p.place === 'trunk') { s = S.trunk; t = S.T([0, 0, 0]); } else { s = 1; t = [0, 0, 0]; }
        const bent = !limb && (S.bend || p.place === 'head'); if (bent ? u.state !== state : u.state) { this.bendMesh(mesh, bent ? p.place === 'head' ? S.bend ? S.headBent : S.head : S.T : null); u.state = bent ? state : null; }
        const mid = k < 1 ? u.mid.toArray() : v; mesh.scale.setScalar(s * k); mesh.position.set(...t.map((x, i) => x + s * mid[i] * (1 - k)));
      }
    }
    this.paint();
  }
  bendMesh(mesh, f) { const g = mesh.geometry, a = g.attributes.position, b = mesh.userData.flat ??= a.array.slice(); if (!f) a.array.set(b); else for (let k = 0; k < b.length; k += 3) { const q = f([b[k], b[k + 1], b[k + 2]]); a.array[k] = q[0]; a.array[k + 1] = q[1]; a.array[k + 2] = q[2]; } a.needsUpdate = true; if (mesh.userData.kind === 'bone') g.computeVertexNormals(); g.boundingSphere = null; g.boundingBox = null; }
  /** 0 to 1: how much of a growth centre has turned to bone. */
  filled(c) { return this.age < c.from ? 0 : this.age >= c.to ? 1 : Math.min(1, .35 + .65 * (this.age - Math.max(0, c.from)) / Math.max(.5, .62 * (c.to - Math.max(0, c.from)))); }
  scaleOf(u) { return u.kind === 'centre' && !u.centre.soft ? Math.max(.01, u.centre.from < 0 && !u.centre.round && u.centre.to < 15 ? 1 : this.filled(u.centre)) : 1; }
  current() { return this.model === 'organs' ? this.models.skeleton : this.models[this.model]; }

  /** Colours, fading and which pieces are visible. */
  paint() {
    const m = this.current(); if (!m) return; const child = this.group === 'child' && m === this.models.skeleton, show = this.show, test = (p) => show?.bones?.test(p.name) || (show?.weak && this.weakOf(p, show.weak)), focus = show && (show.bones || show.weak || show.plates);
    for (const p of m.parts) {
      const split = child && p.pieces.length, on = this.model === 'organs' ? p.model === 'organs' && p.name !== 'Brain' || /Ribs|Rib cart|Spine|Pelvis/.test(p.set) : p.model !== 'organs', no = p.set === 'Teeth' && child && this.age < TEETH[+p.tag % 10];
      let a = 1; if (this.model === 'organs' && p.model !== 'organs') a = .13; if (this.inside && /Chambers|lobe$/.test(p.set)) a = .14; if (this.model === 'brain' && this.inside && p.set === 'Cerebellum') a = .3; if (p.clear) a = .42;
      const hot = focus && !show.plates && test(p), picked = this.picked?.part === p; if (focus && !show.plates && !hot && !picked) a = Math.min(a, this.inside ? .07 : .2); if (hot || picked) a = p.clear && !picked ? .72 : 1;
      for (const mesh of [p.whole, ...p.pieces]) {
        const u = mesh.userData, mat = mesh.material, c = u.centre; let vis = on && !no && (u.kind === 'bone' ? !split : split), o = a, color = p.color;
        if (vis && u.kind !== 'bone' && c) { const f = c.split ? this.age >= c.to ? 1 : .7 : this.filled(c); if (u.kind === 'centre') vis = f > 0; if (u.kind === 'cartilage') { vis = f < .985 && !(c.from < 0 && c.to < 15 && !c.round); o = (c.soft ? .85 : .34) * (a < 1 ? .5 : 1); color = '#6fb4c4'; } if (u.kind === 'plate') { color = this.age >= c.to ? p.color : PLATE; if (this.age < c.from && !c.split) { color = '#6fb4c4'; o = .34 * (a < 1 ? .5 : 1); } } }
        const heat = this.group === 'older' && this.model === 'skeleton' && u.kind === 'bone' && this.heat(p, mesh);
        if (picked && (u.kind !== 'plate' && u.kind !== 'cartilage') && (!this.picked.centre || this.picked.centre === c || u.kind === 'bone')) color = PICK; else if (hot && this.model !== 'skeleton') color = new THREE.Color(p.color).lerp(new THREE.Color('#ffffff'), .06);
        mesh.visible = !!vis; mat.color.set(heat && color !== PICK ? '#ffffff' : color); if (mat.vertexColors !== !!heat) { mat.vertexColors = !!heat; mat.needsUpdate = true; } const clear = o < 1; if (mat.transparent !== clear) { mat.transparent = clear; mat.needsUpdate = true; } mat.opacity = o; mat.depthWrite = !clear; mesh.renderOrder = clear ? 3 : 1;
      }
    }
    this.floor.visible = this.model === 'skeleton'; if (this.S) this.floor.scale.setScalar(this.S.H / ADULT);
    this.mark(); this.dirty = true; this.names?.later();
  }
  weakOf(p, id) { return WEAK.some((w) => (id === true || w.id === id) && (w.key ? w.key === p.key : w.tags.includes(p.tag))); }
  /** Orange where older bones break most, on the detailed adult mesh. */
  heat(p, mesh) {
    const w = WEAK.find((x) => (x.key ? x.key === p.key : x.tags.includes(p.tag))); if (!w) return false; if (mesh.geometry.attributes.color) return true;
    const b = p.base, col = new Float32Array(b.length), base = new THREE.Color(p.color), c = new THREE.Color(), s = p.side === 'L' ? -1 : 1;
    for (let k = 0; k < b.length; k += 3) { const f = w.point ? 1 - smooth(Math.hypot(b[k] * s - w.point[0], b[k + 1] - w.point[1], b[k + 2] - w.point[2]), w.size * .45, w.size) : .8; c.copy(base).lerp(WEAKC, f).toArray(col, k); }
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); return true;
  }

  // ---------- pointing, picking, camera ----------
  mark() {
    let p = null, text = ''; const s = this.show, m = this.current(), byName = (re) => m.parts.find((x) => re.test(x.name));
    if (this.picked) { const b = this.boxOf([this.picked.part]); p = b.getCenter(V()); text = this.picked.centre?.name ?? this.picked.part.name; }
    else if (s?.spot) { if (s.spot === 'ductus') { const a = byName(/Arch of aorta/), l = byName(/Left pulmonary artery/); let best = 1e9; for (let i = 0; i < a.base.length; i += 9) for (let j = 0; j < l.base.length; j += 9) { const d = Math.hypot(a.base[i] - l.base[j], a.base[i + 1] - l.base[j + 1], a.base[i + 2] - l.base[j + 2]); if (d < best) { best = d; p = V((a.base[i] + l.base[j]) / 2, (a.base[i + 1] + l.base[j + 1]) / 2, (a.base[i + 2] + l.base[j + 2]) / 2); } } } else p = V(...s.spot); p.multiplyScalar(m.group.scale.x); text = s.label; }
    this.pin = p; this.tag.textContent = text; this.tag.classList.toggle('dot', !!(s?.spot && !this.picked));
  }
  label() { const el = this.tag; if (!this.pin || (this.picked && this.names?.on)) { el.hidden = true; return; } const v = this.pin.clone().project(this.cam); el.hidden = v.z > 1; const w = this.host.clientWidth, x = Math.min(w - el.offsetWidth / 2 - 8, Math.max(el.offsetWidth / 2 + 8, (v.x + 1) / 2 * w)); el.style.transform = `translate(${x.toFixed(1)}px,${((1 - v.y) / 2 * this.host.clientHeight).toFixed(1)}px) translate(-50%,-50%)`; }
  hit(e) {
    const r = this.r.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam);
    const all = this.current()?.group.children.filter((m) => m.visible) ?? [], hits = ray.intersectObjects(all, false), h = hits.find((x) => x.object.material.opacity > .3) ?? null; return h && { part: h.object.userData.part, centre: h.object.userData.centre };
  }
  boxOf(parts) { this.root.updateMatrixWorld(true); const b = new THREE.Box3(); for (const p of parts) for (const m of [p.whole, ...p.pieces]) if (m.visible) b.union(new THREE.Box3().setFromObject(m)); return b; }
  /** A box around a place given in adult millimetres on the right arm or leg, moved to where it is at this age. */
  nearBox([x, y, z], size) { const S = this.S, place = x > 215 && z < 900 ? 'hand' : x > 135 && z > 880 ? 'arm' : 'leg', L = S.limb(place, 1), c = V(x * L.k + L.t[0], y * L.k + L.t[1], z * L.k + L.t[2]), h = V(1, 1, 1).multiplyScalar(size * L.k / 2); return new THREE.Box3(c.clone().sub(h), c.add(h)); }
  /** Turns the camera to a side ('front', 'back', 'left', 'right', 'top') and frames the given parts, or everything. */
  frame(side, parts, room = 1.04, box) {
    const m = this.current(); if (!m) return; const b = box ?? this.boxOf(parts?.length ? parts : m.parts); if (b.isEmpty()) return;
    const d = { front: V(0, 1, .06), back: V(0, -1, .06), left: V(-1, 0, .06), right: V(1, 0, .06), top: V(0, .5, 1) }[side] ?? this.cam.position.clone().sub(this.ctl.target), c = b.getCenter(V()), s = b.getSize(V()); d.normalize();
    const f = Math.tan(this.cam.fov * Math.PI / 360), wide = Math.abs(d.x) > .7 ? s.y : s.x, tall = Math.abs(d.z) > .7 ? s.y : s.z, deep = Math.abs(d.x) > .7 ? s.x : s.y; let dist = Math.max(tall / f / this.free, wide / f / this.cam.aspect / this.freeW, 40 / f) / 2 * room + deep / 2;
    if ((this.model === 'heart' || this.model === 'brain') && !parts) { dist /= m.group.scale.x; } // keep the adult distance, so a child's organ looks smaller
    this.go(c, c.clone().addScaledVector(d, dist));
  }
  go(target, pos) { this.cam.near = 5; this.cam.far = 30000; if (matchMedia('(prefers-reduced-motion: reduce)').matches || !this.seen) { this.seen = true; this.ctl.target.copy(target); this.cam.position.copy(pos); this.cam.updateProjectionMatrix(); this.dirty = true; return; } this.fly = { t0: performance.now(), a: this.ctl.target.clone(), b: target, p: this.cam.position.clone().sub(this.ctl.target), q: pos.clone().sub(target) }; }
  step(t) { const { t0, a, b, p, q } = this.fly, k = Math.min(1, (t - t0) / 700), e = 1 - (1 - k) ** 3, S0 = new THREE.Spherical().setFromVector3(V(p.x, p.z, -p.y)), S1 = new THREE.Spherical().setFromVector3(V(q.x, q.z, -q.y)); let dt = S1.theta - S0.theta; if (dt > Math.PI) dt -= 2 * Math.PI; if (dt < -Math.PI) dt += 2 * Math.PI; const r = V().setFromSphericalCoords(S0.radius * (S1.radius / S0.radius) ** e, S0.phi + (S1.phi - S0.phi) * e, S0.theta + dt * e); this.ctl.target.lerpVectors(a, b, e); this.cam.position.copy(this.ctl.target).add(V(r.x, -r.z, r.y)); this.dirty = true; if (k >= 1) this.fly = null; }
  turn(deg) { const p = this.cam.position.clone().sub(this.ctl.target).applyAxisAngle(V(0, 0, 1), -deg * Math.PI / 180); this.go(this.ctl.target.clone(), this.ctl.target.clone().add(p)); }
  zoom(by) { const p = this.cam.position.clone().sub(this.ctl.target).divideScalar(by); this.go(this.ctl.target.clone(), this.ctl.target.clone().add(p)); }
}
export { SWAP };
