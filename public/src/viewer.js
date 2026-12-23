// The 3D view: real bone meshes, broken pieces, names, picking and camera.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';
import { applyMoves } from './fracture.js';

const NOISE = `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return vn(p)*.5+vn(p*2.1)*.27+vn(p*4.3)*.15+vn(p*8.7)*.08;}
`;

function boneMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, color: 0xffffff, roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.6, sheen: 0.25, sheenRoughness: 0.7, sheenColor: 0xffe8c8 });
  m.userData.tint = { value: new THREE.Color(0, 0, 0) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTint = m.userData.tint;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCut; varying vec2 vCut; varying vec3 vP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut=aCut; vP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCut; varying vec3 vP; uniform vec3 uTint;\n${NOISE}`)
      .replace('#include <color_fragment>', `
        float n1=fbm(vP*.16), n2=fbm(vP*.9+7.), pits=smoothstep(.70,.80,vn(vP*2.6));
        vec3 outer=mix(vec3(.80,.69,.50),vec3(.93,.87,.74),smoothstep(.25,.62,n1));
        outer*=mix(.86,1.05,n2); outer=mix(outer,vec3(.52,.38,.25),pits*.22);
        float cell=vn(vP*2.3)*.6+vn(vP*4.9)*.4, strut=smoothstep(.40,.56,cell);
        vec3 inner=mix(vec3(.30,.09,.06),vec3(.80,.58,.42),strut);
        float cortex=1.-smoothstep(1.0,1.7,vCut.y+(n2-.5)*.9);
        vec3 cut=mix(inner,vec3(.95,.90,.79),cortex);
        diffuseColor.rgb=mix(outer,cut,step(.5,vCut.x))+uTint*(1.-step(.5,vCut.x));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float k=vCut.x>.5?.55:.10, f=vCut.x>.5?2.3:1.1, e=.12; float b0=fbm(vP*f);
          vec3 g=vec3(fbm((vP+vec3(e,0,0))*f)-b0,fbm((vP+vec3(0,e,0))*f)-b0,fbm((vP+vec3(0,0,e))*f)-b0)/e;
          g=(viewMatrix*vec4(g,0.)).xyz; normal=normalize(normal-k*(g-dot(g,normal)*normal)); }`);
  };
  return m;
}

function pieceGeometry(mesh, moves) {
  const map = new Map(), pos = [], cut = [], idx = [];
  const capV = new Set(), src = [];
  for (let i = 0; i < mesh.tri.length; i++) {
    const T = mesh.tag[(i / 3) | 0], v = mesh.tri[i], k = v * 128 + Math.min(T, 127);
    let j = map.get(k);
    if (j === undefined) {
      j = pos.length / 3; map.set(k, j); src.push(v);
      const p = applyMoves(moves, [mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2]]);
      pos.push(...p); cut.push(T ? 1 : 0, 0); if (T) capV.add(j);
    }
    idx.push(j);
  }
  // depth from the rim, on broken faces, so cortex and marrow can be told apart
  if (capV.size) {
    const edges = new Map();
    for (let i = 0; i < idx.length; i += 3) if (mesh.tag[i / 3]) for (let q = 0; q < 3; q++) {
      const a = idx[i + q], b = idx[i + (q + 1) % 3], k = a < b ? a * 1e6 + b : b * 1e6 + a; edges.set(k, (edges.get(k) ?? 0) + 1);
    }
    const rim = [];
    for (const [k, n] of edges) if (n === 1) { rim.push(Math.floor(k / 1e6), k % 1e6); }
    for (const v of capV) {
      let d = 1e9; const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
      for (const r of rim) d = Math.min(d, (pos[r * 3] - x) ** 2 + (pos[r * 3 + 1] - y) ** 2 + (pos[r * 3 + 2] - z) ** 2);
      cut[v * 2 + 1] = Math.sqrt(d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCut', new THREE.Float32BufferAttribute(cut, 2));
  g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export class Viewer {
  constructor(host, { onPick, onHover } = {}) {
    this.host = host; this.onPick = onPick; this.onHover = onHover;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    host.append(r.domElement);
    this.lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.lines.classList.add('leaders'); host.append(this.lines);
    this.tags = document.createElement('div'); this.tags.className = 'tags'; host.append(this.tags);
    const s = this.scene = new THREE.Scene();
    s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.45;
    this.camera = new THREE.PerspectiveCamera(20, 1, 1, 5000);
    this.rig = new THREE.Group(); this.camera.add(this.rig); s.add(this.camera);
    const key = this.key = new THREE.DirectionalLight(0xfff3e2, 2.1); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.25; key.shadow.radius = 4;
    s.add(key, key.target);
    const rim = this.rimLight = new THREE.DirectionalLight(0xbfd4ff, 0.8); s.add(rim, rim.target);
    this.controls = new OrbitControls(this.camera, r.domElement); this.controls.enableDamping = true; this.controls.dampingFactor = 0.12; this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => this.dirty = true);
    this.root = new THREE.Group(); s.add(this.root);
    this.bones = new Map(); this.hidden = new Set(); this.names = 'all'; this.explode = 0; this.isolate = false; this.selected = null; this.xray = 0; this.showSeams = true; this.open = 0; this.mesh = false;
    this.wire = new THREE.MeshBasicMaterial({ color: 0x3a6ea5, wireframe: true, transparent: true, opacity: 0.55, toneMapped: false });
    this.ray = new THREE.Raycaster();
    let down = null;
    r.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    r.domElement.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.onPick?.(this.hit(e)); down = null; });
    r.domElement.addEventListener('pointermove', (e) => { if (!down && e.pointerType === 'mouse') { const k = this.hit(e); r.domElement.style.cursor = k ? 'pointer' : 'grab'; this.onHover?.(k); } });
    new ResizeObserver(() => this.resize()).observe(host); this.resize();
    const loop = () => { requestAnimationFrame(loop); if (this.host.offsetParent === null) return; this.controls.update(); if (this.dirty) { this.dirty = false; this.render(); } };
    loop();
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.dirty = true;
  }

  hit(e) {
    const b = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), this.camera);
    const list = []; for (const b2 of this.bones.values()) if (b2.group.visible && !b2.ghost) list.push(...b2.meshes);
    return this.ray.intersectObjects(list, false)[0]?.object.userData.key ?? null;
  }

  // broken: { key, name, pieces, seams }
  setBone(key, name, broken, follow = [0, 0, 0]) {
    this.removeBone(key);
    const group = new THREE.Group(), mat = boneMaterial(), meshes = [];
    for (const p of broken.pieces) {
      const m = new THREE.Mesh(pieceGeometry(p.mesh, p.moves), mat); m.castShadow = m.receiveShadow = true; m.userData.key = key; m.userData.away = p.away ?? [0, 0]; m.wire = new THREE.Mesh(m.geometry, this.wire); m.wire.raycast = () => {}; m.add(m.wire); group.add(m); meshes.push(m);
    }
    const seamGroup = new THREE.Group();
    const lm = new THREE.LineBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0.95 });
    for (const s of broken.seams) for (const l of s.loops) for (const mv of [s.fixed, s.loose]) {
      const c = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(l.map((p) => new THREE.Vector3(...applyMoves(mv, p)))), lm); c.userData.away = mv === s.loose ? s.away : [0, 0]; seamGroup.add(c);
    }
    group.add(seamGroup);
    const box = new THREE.Box3(); meshes.forEach((m) => box.union(m.geometry.boundingBox));
    const base = new THREE.Vector3(...follow);
    const el = document.createElement('button'); el.className = 'tag'; el.type = 'button'; el.textContent = name; el.addEventListener('click', () => this.onPick?.(key)); this.tags.append(el);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); this.lines.append(line);
    group.position.copy(base); this.root.add(group);
    this.bones.set(key, { key, name, group, meshes, mat, seamGroup, box, base, centre: box.getCenter(new THREE.Vector3()).add(base), broken: broken.seams.length > 0, el, line });
    this.apply();
  }

  removeBone(key) {
    const b = this.bones.get(key); if (!b) return;
    this.root.remove(b.group); b.meshes.forEach((m) => m.geometry.dispose()); b.mat.dispose(); b.el.remove(); b.line.remove(); this.bones.delete(key); this.dirty = true;
  }

  clear() { [...this.bones.keys()].forEach((k) => this.removeBone(k)); if (this.plane) { this.scene.remove(this.plane); this.plane = null; } this.selected = null; this.hidden.clear(); }

  setFilm(canvas, film, z) {
    if (this.plane) this.scene.remove(this.plane);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; this.filmTex = tex;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(film.width * film.mmPerPx, film.height * film.mmPerPx), m); this.plane.position.z = z; this.plane.renderOrder = -1; this.scene.add(this.plane); this.apply();
  }

  ball([x, y, z], r) { return new THREE.Box3(new THREE.Vector3(x - r, y - r, z - r * 0.4), new THREE.Vector3(x + r, y + r, z + r * 0.4)); }

  bounds(keys) {
    const b = new THREE.Box3(); for (const k of keys ?? this.bones.keys()) { const x = this.bones.get(k); if (x) b.union(x.box.clone().translate(x.group.position)); } return b;
  }

  apply() {
    const all = this.bounds(), c = all.getCenter(new THREE.Vector3());
    for (const b of this.bones.values()) {
      const only = this.isolate && this.selected;
      b.group.visible = !this.hidden.has(b.key); b.ghost = !!(only && b.key !== this.selected);
      b.mat.transparent = b.ghost; b.mat.opacity = b.ghost ? 0.10 : 1; b.mat.depthWrite = !b.ghost;
      b.meshes.forEach((m) => { m.castShadow = !b.ghost; m.wire.visible = this.mesh && !b.ghost; });
      const sel = b.key === this.selected; b.mat.userData.tint.value.setRGB(...(sel && !only ? [-0.13, -0.02, 0.06] : [0, 0, 0]));
      const d = b.centre.clone().sub(c); b.group.position.copy(b.base).add(new THREE.Vector3(d.x, d.y * 0.7, d.z * 1.5).multiplyScalar(this.explode));
      for (const m of [...b.meshes, ...b.seamGroup.children]) m.position.set(m.userData.away[0] * this.open, m.userData.away[1] * this.open, 0);
      b.seamGroup.visible = this.showSeams && !b.ghost;
      b.el.classList.toggle('sel', sel); b.el.classList.toggle('broken', b.broken);
    }
    if (this.plane) { this.plane.visible = this.xray > 0; this.plane.material.opacity = this.xray; }
    this.dirty = true;
  }

  // How many other bones stand between the camera and a point, seen from this direction.
  blocked(key, [x, y, z], dir) {
    const d = new THREE.Vector3(...dir).normalize(), c = new THREE.Vector3(x, y, z); this.ray.set(c.clone().addScaledVector(d, 1500), d.clone().negate()); this.root.updateMatrixWorld(true);
    const list = [...this.bones.values()].filter((b) => b.key !== key && b.group.visible && !b.ghost).flatMap((b) => b.meshes); return new Set(this.ray.intersectObjects(list, false).filter((q) => q.distance < 1500).map((q) => q.object.userData.key)).size;
  }

  select(key) { this.selected = key; this.apply(); }

  // dir: direction from the target to the camera; up: screen up
  look(dir, up = [0, 1, 0], keys, pad = 1.1) {
    const b = keys?.isBox3 ? keys : this.bounds(keys); if (b.isEmpty()) return;
    const c = b.getCenter(new THREE.Vector3()), d = new THREE.Vector3(...dir).normalize();
    const U = new THREE.Vector3(...up).normalize(), R = new THREE.Vector3().crossVectors(U, d).normalize(), V = new THREE.Vector3().crossVectors(d, R);
    let w = 0, h = 0, dep = 0;
    for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c); w = Math.max(w, Math.abs(p.dot(R))); h = Math.max(h, Math.abs(p.dot(V))); dep = Math.max(dep, Math.abs(p.dot(d))); }
    const t = Math.tan(this.camera.fov * Math.PI / 360), dist = Math.max(h / t, w / t / this.camera.aspect) * pad + dep;
    this.camera.up.copy(V); this.controls.dispose();
    this.camera.position.copy(c).addScaledVector(d, dist);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true; this.controls.dampingFactor = 0.12; this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => this.dirty = true);
    this.controls.target.copy(c); this.controls.update(); this.dirty = true;
  }

  render() {
    const cam = this.camera, t = this.controls.target, size = this.bounds().getSize(new THREE.Vector3()).length() || 200;
    const off = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(cam.quaternion).multiplyScalar(size).add(t);
    this.key.position.copy(off(-0.7, 0.9, 1.1)); this.key.target.position.copy(t);
    const c = this.key.shadow.camera, q = Math.min(size * 0.55, cam.position.distanceTo(t) * 0.3); c.left = c.bottom = -q; c.right = c.top = q; c.far = size * 3; c.updateProjectionMatrix();
    this.rimLight.position.copy(off(1, -0.2, -0.5)); this.rimLight.target.position.copy(t);
    this.renderer.render(this.scene, cam); this.label();
  }

  label() {
    const w = this.host.clientWidth, h = this.host.clientHeight, L = [];
    for (const b of this.bones.values()) {
      const show = this.names !== 'none' && b.group.visible && !b.ghost && (this.names === 'all' || b.key === this.selected || b.key === this.hover);
      let p = null;
      if (show) { p = b.centre.clone().sub(b.base).add(b.group.position).project(this.camera); if (p.z > 1 || Math.abs(p.x) > 1.02 || Math.abs(p.y) > 1.02) p = null; }
      b.el.style.display = p ? '' : 'none'; b.line.style.display = p ? '' : 'none'; if (!p) continue;
      const x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h; b.tw ??= b.el.offsetWidth; b.th ??= b.el.offsetHeight;
      L.push({ b, ax: x, ay: y, x, y, w: b.tw + 4, h: b.th + 2 });
    }
    const mx = L.reduce((a, l) => a + l.ax, 0) / (L.length || 1);
    if (L.length > 1) for (const l of L) l.x += Math.sign(l.ax - mx || 1) * (l.w / 2 + 12);
    for (let it = 0; it < 60; it++) {
      let moved = false;
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i], c = L[j], ox = (a.w + c.w) / 2 - Math.abs(a.x - c.x), oy = (a.h + c.h) / 2 - Math.abs(a.y - c.y);
        if (ox <= 0 || oy <= 0) continue; moved = true;
        if (oy < ox) { const s = (a.y < c.y ? -1 : 1) * oy / 2; a.y += s; c.y -= s; } else { const s = (a.x < c.x ? -1 : 1) * ox / 2; a.x += s; c.x -= s; }
      }
      if (!moved) break;
    }
    for (const l of L) { l.x = Math.min(w - l.w / 2, Math.max(l.w / 2, l.x)); l.y = Math.min(h - l.h / 2, Math.max(l.h / 2, l.y)); }
    // Too crowded, as on a hand or foot: two tidy columns beside the bones, in the order of the bones.
    const clash = L.some((a, i) => L.some((c, j) => j > i && (a.w + c.w) / 2 - Math.abs(a.x - c.x) > 1 && (a.h + c.h) / 2 - Math.abs(a.y - c.y) > 1));
    if (clash) {
      const x0 = Math.min(...L.map((l) => l.ax)), x1 = Math.max(...L.map((l) => l.ax)), by = [...L].sort((a, c) => a.ax - c.ax), room = Math.floor((h - 8) / L[0].h), cut = by.length >> 1;
      for (const [side, C] of [[-1, by.slice(0, cut)], [1, by.slice(cut)]]) {
        const keep = [...C].sort((a, c) => (c.b.key === this.selected) - (a.b.key === this.selected) || c.b.box.getSize(new THREE.Vector3()).length() - a.b.box.getSize(new THREE.Vector3()).length()).slice(0, room); for (const l of C) if (!keep.includes(l)) { l.off = true; l.b.el.style.display = l.b.line.style.display = 'none'; }
        keep.sort((a, c) => a.ay - c.ay); let y = 4; for (const l of keep) { l.y = Math.max(y + l.h / 2, l.ay); y = l.y + l.h / 2; } let top = h - 4; for (const l of [...keep].reverse()) { l.y = Math.min(l.y, top - l.h / 2); top = l.y - l.h / 2; }
        for (const l of keep) l.x = side < 0 ? Math.max(l.w / 2, x0 - 24 - l.w / 2) : Math.min(w - l.w / 2, x1 + 24 + l.w / 2);
      }
    }
    for (const l of L) {
      if (l.off) continue;
      l.b.el.style.transform = `translate(${(l.x - l.b.tw / 2).toFixed(1)}px,${(l.y - l.b.th / 2).toFixed(1)}px)`;
      const a = l.b.line; a.setAttribute('x1', l.ax); a.setAttribute('y1', l.ay); a.setAttribute('x2', l.x + (l.ax < l.x ? -1 : 1) * Math.min(l.b.tw / 2, Math.abs(l.ax - l.x))); a.setAttribute('y2', l.y);
    }
  }
}
