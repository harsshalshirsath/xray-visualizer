// CT and MRI: named 3D parts made from the scan, linked to the slices, plus opening your own scan.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { RoomEnvironment } from '../vendor/three/RoomEnvironment.js';

export const SCANS = [
  { id: 'chest', shell: ['Ribs and breastbone', 'Lungs and airway', 'Shoulder and hip', 'Organs'], kind: 'CT', name: 'Chest after an accident', sub: 'CT, man, 38. Ribs, lungs, spine, vessels', vol: 1, parts: 1, soft: ['Lungs and airway'], fade: ['Lungs and airway', 'Organs'], win: 'soft', note: 'The dataset lists a chest injury for this patient but not where it is. This app does not look for it.' },
  { id: 'heart-ct', shell: ['Lungs and airway'], kind: 'CT', name: 'Heart and great vessels', sub: 'CT with contrast, man, 42', vol: 1, parts: 1, off: ['Spine', 'Ribs and breastbone'], fade: ['Lungs and airway'], win: 'vessel', note: 'The heart is one part here. Its chambers and valves are in “Inside the heart” below.' },
  { id: 'spine', kind: 'CT', name: 'Whole spine', sub: 'CT, woman, 73. Skull to pelvis', vol: 1, parts: 1, off: ['Ribs and breastbone'], win: 'bone', note: '' },
  { id: 'head', kind: 'CT', name: 'Head and neck', sub: 'CT, man, 38. Skull, brain, upper neck', vol: 1, parts: 1, shell: ['Head'], win: 'brain', note: 'CT shows the brain as one part. For its named regions, open “Brain regions” below.' },
  { id: 'brain-mri', kind: 'MRI', name: 'Brain MRI', sub: 'T1 scan of a healthy volunteer', vol: 1, win: 'mri', note: 'This scan has no named parts. The 3D view is drawn straight from the scan. Named regions are in “Brain regions” below.' },
  { id: 'brain', ref: 1, shell: ['Frontal lobe', 'Parietal lobe', 'Temporal lobe', 'Occipital lobe'], name: 'Brain regions', sub: 'Lobes, gyri, deep nuclei, brainstem', parts: 1, note: 'A reference adult, not a patient’s scan.' },
  { id: 'heart', ref: 1, shell: ['Chambers', 'Great vessels', 'Blood inside the chambers'], name: 'Inside the heart', sub: 'Chambers, valves, coronary arteries', parts: 1, note: 'A reference adult, not a patient’s scan.' },
  { id: 'teeth', ref: 1, name: 'Teeth and jaws', sub: '28 teeth with FDI numbers', parts: 1, shell: ['Jaw bones', 'Gums'], note: 'A reference adult without wisdom teeth. No dental scan small enough and free to publish was found, but you can open your own cone beam CT.' },
];
const WIN = { bone: ['Bone', -400, 1600], soft: ['Soft tissue', -160, 240], lung: ['Lung', -1350, 150], brain: ['Brain', -10, 90], vessel: ['Vessels', -50, 550], teeth: ['Teeth', 200, 3000] };
const SOLID = { bone: ['Bone', 130, 650, 'ct_bones'], vessel: ['Vessels and bone', 130, 700, 'ct_cardiac'], soft: ['Skin', -300, 200, 'ct_skin'] };

const NOTES = [
  [/^C1 v/, 'The atlas. A ring with no body. It carries the skull, and nodding happens here.'], [/^C2 v/, 'The axis. Its upward peg, the dens, is the pivot for turning the head.'], [/^C7 v/, 'Its long spinous process is usually the first bump you can feel at the base of the neck.'],
  [/^C\d v/, 'Neck vertebra. The vertebral arteries run through holes in its side processes, except usually at C7.'], [/^T\d+ v/, 'Chest vertebra. It carries a pair of ribs.'], [/^L\d v/, 'Low back vertebra. Large body, because it carries most of the weight above it.'], [/^S1 v|Sacrum/, 'Five fused vertebrae that join the spine to the pelvis.'],
  [/Spinal cord/, 'Ends at about L1 to L2 in adults. Below that the canal holds nerve roots. This part follows the canal, so it can run lower than the cord itself.'],
  [/rib [1-7]$/, 'True rib. Its own cartilage reaches the breastbone.'], [/rib (8|9|10)$/, 'False rib. Its cartilage joins the one above.'], [/rib 1[12]$/, 'Floating rib. No attachment at the front.'], [/Sternum/, 'Manubrium, body and xiphoid. Rib 2 joins at the angle between the first two, which is how ribs are counted by hand.'], [/clavicle/, 'Most often breaks in its middle third.'], [/scapula/, 'Broken only by large forces, so look for other chest injuries with it.'],
  [/Right lung, middle/, 'Only the right lung has a middle lobe.'], [/lung,/, 'The right lung has three lobes and the left has two.'], [/Trachea/, 'Splits into the two main bronchi at about T4 to T5.'], [/^Aorta/, 'Carries blood from the left ventricle to the body.'], [/Pulmonary veins|pulmonary vein/, 'Bring oxygen-rich blood back to the left atrium.'], [/pulmonary artery|Pulmonary arterial/, 'Carries oxygen-poor blood to the lungs.'], [/vena cava/, 'Returns blood from the body to the right atrium.'], [/Left atrial appendage/, 'A small pouch where clots can form in atrial fibrillation.'],
  [/precentral/, 'Primary motor cortex. Moves the opposite side of the body.'], [/postcentral/, 'Primary touch cortex for the opposite side of the body.'], [/inferior frontal/, 'On the dominant side, usually the left, it holds Broca’s area for producing speech.'], [/osterior part of (left|right) superior temporal/, 'On the dominant side it holds Wernicke’s area for understanding speech.'], [/superior frontal/, 'Planning, working memory and movement preparation.'], [/middle frontal/, 'Attention and working memory.'], [/orbital/, 'Decisions, reward and social behaviour.'], [/angular/, 'Reading, numbers and linking the senses.'], [/supramarginal/, 'Language sounds and knowing where the body is.'], [/superior parietal/, 'Position in space.'], [/occipital/, 'Vision.'], [/fusiform/, 'Recognising faces and words.'], [/hippocampus/i, 'Forms new memories.'], [/amygdala/i, 'Fear and emotional memory.'], [/cingulate/, 'Emotion, attention and pain.'], [/insula/, 'Taste and sensing the inside of the body.'], [/caudate|putamen|pallidus/, 'Basal ganglia. Helps start and smooth movement.'], [/(Left|Right) thalamus/, 'Relay for nearly all senses on the way to the cortex.'], [/hypothalamus/, 'Controls temperature, hunger, sleep and hormones.'], [/Pituitary/, 'Master hormone gland.'], [/Corpus callosum/, 'Joins the two halves of the brain.'], [/internal capsule/, 'Carries the main motor and sensory fibres. A small stroke here can weaken half the body.'], [/cerebellum/i, 'Balance and coordination.'], [/midbrain/, 'Eye movements and pupil reflexes.'], [/pons/, 'Relays between brain and cerebellum.'], [/medulla/, 'Breathing, heart rate and blood pressure.'], [/ventricle$|aqueduct/, 'Filled with cerebrospinal fluid.'], [/Optic chiasm/, 'Fibres from the inner half of each retina cross here.'],
  [/Wall of ventricle/, 'Muscle around both ventricles. The left side is thicker because it pumps to the whole body.'], [/mitral/, 'Between left atrium and left ventricle. The only heart valve with two leaflets.'], [/tricuspid/, 'Between right atrium and right ventricle.'], [/aortic valve/, 'Between left ventricle and aorta. The coronary arteries start just above it.'], [/pulmonary valve/, 'Between right ventricle and pulmonary trunk.'], [/papillary/, 'Holds the valve leaflets through fine cords so they do not flip back.'], [/anterior interventricular branch/, 'Part of the left anterior descending artery (LAD), which feeds the front of the heart and most of the septum.'], [/ircumflex/, 'Runs around the left side of the heart.'], [/right coronary/, 'Usually feeds the right ventricle and the lower wall.'],
  [/incisor/, 'One root. For cutting.'], [/canine/, 'One long root. For tearing.'], [/Upper .* first premolar/, 'Usually two roots.'], [/premolar/, 'Usually one root.'], [/Upper .* molar/, 'Usually three roots.'], [/Lower .* molar/, 'Usually two roots.'], [/Mandible/, 'The lower jaw. It often breaks in two places, so check the opposite side.'],
];
export const noteFor = (name) => NOTES.find(([r]) => r.test(name))?.[1] ?? '';
const short = (n) => n.replace(/anterior (interventricular|descending) branch of left coronary artery/, 'LAD').replace('Trunk of LAD', 'LAD (left anterior descending)').replace('right coronary artery', 'RCA').replace('left coronary artery', 'LCA').replace(/ \(.*(blade|bone)\)/, '');
const $h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- 3D view of named parts ----------

export class PartsView {
  constructor(host, onPick) {
    this.host = host; this.onPick = onPick; this.parts = []; this.sel = -1; this.names = true; this.fadeRest = true; this.explode = 0; this.isolate = false;
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.setClearColor(0x0b0d10); r.toneMapping = THREE.ACESFilmicToneMapping; host.append(r.domElement);
    this.tags = $h('<div class="tags"></div>'); host.append(this.tags);
    this.scene = new THREE.Scene(); const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.45;
    this.cam = new THREE.PerspectiveCamera(28, 1, 5, 8000); this.cam.up.set(0, 0, 1); const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-0.5, 0.7, 1); this.cam.add(key); this.scene.add(this.cam);
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.ctl = new OrbitControls(this.cam, r.domElement); this.ctl.enableDamping = true; this.ctl.dampingFactor = 0.12; this.ctl.addEventListener('change', () => { this.dirty = true; });
    let down; r.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; }); r.domElement.addEventListener('pointerup', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.pick(e); });
    new ResizeObserver(() => this.size()).observe(host); this.size();
    const loop = () => { requestAnimationFrame(loop); if (!host.offsetParent) return; this.ctl.update(); if (this.dirty) { this.dirty = false; this.moved = performance.now(); r.render(this.scene, this.cam); this.label(); } else if (this.moved && performance.now() - this.moved > 180) { this.moved = 0; this.anchor(); this.label(); } }; loop();
  }
  size() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.dirty = true; }
  clear() { for (const p of this.parts) { p.mesh.geometry.dispose(); p.mesh.material.dispose(); } this.group.clear(); this.parts = []; this.sel = -1; this.tags.replaceChildren(); this.dirty = true; }
  load(meta, buf, scan) {
    this.clear(); const q = new Uint16Array(buf, 0, meta.nv * 3), idx = new Uint32Array(buf, meta.nv * 6, meta.nf * 3), [lo, hi] = meta.box;
    this.parts = meta.parts.map((p, i) => {
      const v = new Float32Array(p.v[1] * 3); for (let k = 0; k < v.length; k++) v[k] = lo[k % 3] + q[p.v[0] * 3 + k] / 65535 * (hi[k % 3] - lo[k % 3]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setIndex(new THREE.BufferAttribute(idx.slice(p.f[0] * 3, (p.f[0] + p.f[1]) * 3), 1)); g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.62, side: p.cut ? THREE.DoubleSide : THREE.FrontSide })); m.userData.i = i; this.group.add(m);
      const tag = $h(`<button type="button" class="tag">${esc(p.tag ?? short(p.name))}</button>`); tag.onclick = () => this.onPick(i); this.tags.append(tag);
      const soft = (scan.fade ?? []).some((s) => s === p.group || s === p.name);
      return { ...p, mesh: m, tagEl: tag, on: !p.off && !(scan.off ?? []).includes(p.group), alpha: soft ? 0.28 : 1, base: soft ? 0.28 : 1 };
    });
    this.apply(); this.view('front');
  }
  apply() {
    const c = new THREE.Vector3(); this.box().getCenter(c);
    this.parts.forEach((p, i) => {
      const m = p.mesh.material, s = i === this.sel, dim = this.sel >= 0 && !s && this.fadeRest; let a = p.alpha; if (dim) a = Math.min(a, 0.16); if (s) a = 1;
      p.mesh.visible = this.isolate && this.sel >= 0 ? s : p.on || s; m.transparent = a < 1; m.opacity = a; m.depthWrite = a > 0.9; p.mesh.renderOrder = a < 1 ? 2 : 1; m.color.set(s ? '#4da6ff' : p.color); m.needsUpdate = true;
      p.mesh.position.set(p.c[0] - c.x, p.c[1] - c.y, p.c[2] - c.z).multiplyScalar(this.explode);
    });
    this.dirty = true;
  }
  box(sel) { const b = new THREE.Box3(); for (const [i, p] of this.parts.entries()) if (sel ? i === sel - 1 : p.on) { p.mesh.geometry.computeBoundingBox(); b.union(p.mesh.geometry.boundingBox); } return b.isEmpty() ? new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)) : b; }
  view(name, sel) {
    const d = { front: [0, 1, 0], back: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 0.001, 1], below: [0, 0.001, -1] }[name] ?? this.cam.position.clone().sub(this.ctl.target).toArray();
    const b = this.box(sel), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), dir = new THREE.Vector3(...d).normalize();
    const f = Math.tan(this.cam.fov * Math.PI / 360), wide = Math.abs(dir.x) > 0.7 ? s.y : s.x, tall = Math.abs(dir.z) > 0.7 ? s.y : s.z, deep = Math.abs(dir.x) > 0.7 ? s.x : Math.abs(dir.z) > 0.7 ? s.z : s.y;
    const dist = Math.max(tall / f, wide / f / this.cam.aspect) / 2 * (sel ? 1.8 : 1.12) + deep / 2; this.ctl.target.copy(c); this.cam.position.copy(c).addScaledVector(dir, dist); this.cam.near = dist / 100; this.cam.far = dist * 10; this.cam.updateProjectionMatrix(); this.ctl.update(); this.dirty = true;
  }
  pick(e) {
    const r = this.r.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.cam);
    const hit = ray.intersectObjects(this.group.children.filter((m) => m.visible), false), solid = hit.find((h) => h.object.material.opacity > 0.9) ?? hit[0]; this.onPick(solid ? solid.object.userData.i : -1, solid?.point);
  }
  // Where each name sits: on the part's visible surface. Parts hidden behind solid ones get no name.
  anchor() {
    const ray = new THREE.Raycaster(), ms = this.group.children.filter((m) => m.visible), o = this.cam.position, c = new THREE.Vector3(), d = new THREE.Vector3(); this.group.updateMatrixWorld();
    for (const [i, p] of this.parts.entries()) {
      p.at = null; if (!p.mesh.visible) continue; const pos = p.mesh.geometry.attributes.position; p.near ??= (() => { let b = 1e9, k = 0; for (let j = 0; j < pos.count; j++) { const q = (pos.getX(j) - p.c[0]) ** 2 + (pos.getY(j) - p.c[1]) ** 2 + (pos.getZ(j) - p.c[2]) ** 2; if (q < b) { b = q; k = j; } } return [pos.getX(k), pos.getY(k), pos.getZ(k)]; })();
      for (const a of [p.c, p.near]) { c.fromArray(a).add(p.mesh.position); ray.set(o, d.copy(c).sub(o).normalize()); const hit = ray.intersectObjects(ms, false), k = hit.findIndex((h) => h.object.material.opacity > 0.9 || h.object === p.mesh); if (k >= 0 && hit[k].object === p.mesh) { p.at = hit[k].point.clone().sub(p.mesh.position); break; } }
      if (!p.at && i === this.sel) p.at = new THREE.Vector3(...p.c);
    }
  }
  label() {
    const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3(), used = [], rank = this.parts.map((p, i) => [i, i === this.sel ? 1e9 : p.mesh.geometry.boundingSphere.radius]).sort((a, b) => b[1] - a[1]);
    for (const [i] of rank) {
      const p = this.parts[i], el = p.tagEl; let ok = p.mesh.visible && (i === this.sel || (this.names && !(this.sel >= 0 && this.fadeRest))) && !!p.at;
      if (ok) { v.copy(p.at).add(p.mesh.position).project(this.cam); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h, tw = el._w ??= (el.style.display = '', el.offsetWidth), a = [x - tw / 2 - 3, y - 11, x + tw / 2 + 3, y + 11]; ok = v.z < 1 && a[0] > 0 && a[2] < w && a[1] > 0 && a[3] < h && (i === this.sel || !used.some((u) => a[0] < u[2] && a[2] > u[0] && a[1] < u[3] && a[3] > u[1])); if (ok) { used.push(a); el.style.transform = `translate(${Math.round(x - tw / 2)}px,${Math.round(y - 9)}px)`; } }
      el.style.display = ok ? '' : 'none'; el.classList.toggle('sel', i === this.sel);
    }
  }
}

// ---------- the tab ----------

export class ScanView {
  constructor(root) {
    this.mode = 'basic'; this.root = root; this.cur = null; this.show = 'both';
    root.innerHTML = `<aside class="scan-side" id="sc-list"></aside>
      <section class="pane"><div class="bar"><div class="seg" id="sc-show"><button type="button" data-v="both">Both</button><button type="button" data-v="parts">3D</button><button type="button" data-v="slices">Slices</button></div>
        <select class="adv" id="sc-turn" aria-label="Turn the 3D view"><option value="front">From the front</option><option value="back">From the back</option><option value="left">Patient’s left</option><option value="right">Patient’s right</option><option value="top">From above</option><option value="below">From below</option></select>
        <div class="grow"></div><button type="button" class="btn quiet" id="sc-in" aria-pressed="false">See inside</button><button type="button" class="btn quiet" id="sc-names" aria-pressed="true">Names</button><button type="button" class="btn quiet" id="sc-whole">Reset view</button></div>
        <div class="msg" id="sc-msg" hidden></div>
        <div id="sc-stage"><div class="stage" id="sc-3d"></div><div class="stage" id="sc-r"><canvas id="sc-rgl"></canvas></div><div class="stage" id="sc-2d"><canvas id="sc-gl"></canvas></div></div>
        <div id="sc-card"></div></section>
      <aside class="scan-side adv" id="sc-panel"></aside>`;
    const $ = this.$ = (s) => root.querySelector(s);
    $('#sc-list').innerHTML = `<label class="btn primary" for="sc-files">Open your own scan</label><input class="sr" type="file" id="sc-files" multiple><label class="btn" for="sc-folder" style="margin-top:8px">Open a DICOM folder</label><input class="sr" type="file" id="sc-folder" webkitdirectory>
      <p class="src" style="margin-top:8px">CT, MRI or cone beam CT, as DICOM or NIfTI. It stays on this device.</p>
      <div class="scan-list"><h3>Real scans</h3>${SCANS.filter((s) => !s.ref).map(btn).join('')}<h3>Reference anatomy</h3>${SCANS.filter((s) => s.ref).map(btn).join('')}</div>`;
    function btn(s) { return `<button type="button" data-id="${s.id}" aria-pressed="false">${s.name}<small>${s.sub}</small></button>`; }
    root.querySelectorAll('[data-id]').forEach((b) => b.onclick = () => this.open(b.dataset.id));
    root.querySelectorAll('#sc-show button').forEach((b) => b.onclick = () => { this.show = b.dataset.v; this.layout(); });
    $('#sc-in').onclick = () => { this.inside(!this.in); this.panel(true); };
    $('#sc-names').onclick = (e) => { this.pv.names = !this.pv.names; e.currentTarget.setAttribute('aria-pressed', this.pv.names); this.pv.dirty = true; };
    $('#sc-whole').onclick = () => { this.pv.isolate = false; this.select(-1); this.pv.explode = 0; this.pv.apply(); this.pv.view('front'); $('#sc-turn').value = 'front'; if (this.nv) this.nv.setPan2Dxyzmm([0, 0, 0, 1]); this.nvR?.setRenderAzimuthElevation(...(this.scan.kind === 'MRI' ? [235, 12] : [180, 8])); this.panel(); };
    $('#sc-turn').onchange = (e) => { this.pv.view(e.target.value); if (this.nvR) { const a = { front: [180, 0], back: [0, 0], left: [90, 0], right: [270, 0], top: [0, 90], below: [0, -90] }[e.target.value]; this.nvR.setRenderAzimuthElevation(a[0], a[1]); } };
    for (const id of ['#sc-files', '#sc-folder']) $(id).onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) this.own(f); };
    const p = $('#sc-panel'); p.addEventListener('input', (e) => this.input(e.target)); p.addEventListener('click', (e) => this.click(e.target.closest('button')));
    this.pv = new PartsView($('#sc-3d'), (i, pt) => this.select(i, pt)); this.open('chest');
  }
  setMode(m) { this.mode = m; if (m === 'basic') { this.pv.isolate = false; this.pv.explode = 0; this.pv.apply(); if (this.solid && this.scan?.parts) { this.solid = false; this.layout(); } } this.panel(); }
  say(t, warn, acts = []) { const m = this.$('#sc-msg'); m.hidden = !t; m.classList.toggle('warn', !!warn); m.innerHTML = t ? `<p>${t}</p>${acts.length || warn ? '<div class="row"></div>' : ''}` : ''; if (warn && !acts.length) acts = [['Close', () => this.say('')]]; for (const [l, f] of acts) { const b = $h(`<button type="button" class="btn">${esc(l)}</button>`); b.onclick = f; m.querySelector('.row').append(b); } }

  async niivue() {
    if (this.nv) return this.nv;
    const N = await import('../vendor/niivue/niivue.js'); this.N = N;
    const nv = new N.Niivue({ backColor: [0.043, 0.051, 0.063, 1], show3Dcrosshair: false, crosshairColor: [0.49, 0.75, 1, 0.9], crosshairWidth: 1, dragAndDropEnabled: false, isRadiologicalConvention: true, fontColor: [0.75, 0.78, 0.82, 1], fontMinPx: 11, multiplanarShowRender: 0, logLevel: 'error', loadingText: '' });
    await nv.attachToCanvas(this.$('#sc-gl')); nv.opts.dragMode = N.DRAG_MODE.pan;
    nv.onLocationChange = (l) => { if (this.quiet || !this.scan) return; const at = l.values ?? []; this.at = { mm: l.mm, hu: at[0]?.value }; const lab = Math.round(at[1]?.value ?? 0); const i = this.scan.parts && lab ? this.pv.parts.findIndex((p) => p.label === lab) : -1; if (this.scan.parts && i !== this.pv.sel) this.select(i, null, true); else this.card(); };
    return (this.nv = nv);
  }

  inside(on) { this.in = on; const sh = this.scan?.shell ?? []; for (const p of this.pv.parts) if (sh.includes(p.group) && p.name !== 'Brain') p.alpha = on ? 0.13 : p.base; this.pv.apply(); this.$('#sc-in').setAttribute('aria-pressed', on); }
  // A second view for the scan drawn as a solid, so the slices keep their grey scale.
  async solidView() {
    if (!this.nvR) { const N = this.N; this.nvR = new N.Niivue({ backColor: [0.043, 0.051, 0.063, 1], show3Dcrosshair: false, dragAndDropEnabled: false, isOrientationTextVisible: false, logLevel: 'error', loadingText: '', sliceType: 4, clipPlaneColor: [0, 0, 0, 0] }); await this.nvR.attachToCanvas(this.$('#sc-rgl')); }
    const src = this.nv.volumes[0]; if (this.nvR.src !== src) { this.nvR.src = src; this.nvR.volumes = []; this.nvR.addVolume(src.clone()); this.nvR.setSliceType(4); this.nvR.setRenderAzimuthElevation(...(this.scan.kind === 'MRI' ? [235, 12] : [180, 8])); this.nvR.setScale(1.25); this.clip = 0; this.side_ = this.scan.kind === 'MRI'; this.clip = this.side_ ? 50 : 0; this.cut(); await this.nvR.setVolumeRenderIllumination(0.6).catch(() => {}); }
    const k = this.preset, w = SOLID[k], v = this.nvR.volumes[0]; if (w) { v.colormap = this.nvR.colormaps().includes(w[3]) ? w[3] : 'gray'; [v.cal_min, v.cal_max] = [w[1], w[2]]; } else { v.colormap = 'gray'; [v.cal_min, v.cal_max] = [v.robust_min ?? v.global_min, v.robust_max ?? v.global_max]; v.cal_min += (v.cal_max - v.cal_min) * 0.12; }
    this.nvR.updateGLVolume();
  }
  async open(id) {
    this.stopNaming(); const s = SCANS.find((x) => x.id === id), run = this.run = {}; this.scan = null; this.solid = !s.parts; this.win = s.win; this.at = null; this.own_ = false; this.overlay = 0.35; this.clip = 0; this.preset = null;
    this.root.querySelectorAll('[data-id]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === id)); this.say('Loading the scan.'); this.pv.clear(); this.$('#sc-card').innerHTML = ''; this.pv.isolate = false; this.pv.explode = 0;
    try {
      if (s.parts) { const [m, b] = await Promise.all([fetch(`scans/${id}.json`).then(okay).then((r) => r.json()), fetch(`scans/${id}.bin`).then(okay).then((r) => r.arrayBuffer())]); if (run !== this.run) return; this.scan = s; this.layout(); this.pv.load(m, b, s); this.inside(id === 'head' || id === 'teeth'); this.card(); this.panel(); }
      if (s.vol) {
        this.scan = s; this.layout(); const nv = await this.niivue(); this.quiet = true; nv.volumes = [];
        await nv.loadVolumes([{ url: `scans/${id}.nii.gz` }, ...(s.parts ? [{ url: `scans/${id}-parts.nii.gz`, opacity: this.overlay }] : [])]); if (run !== this.run) return;
        if (s.parts) this.labels(); this.window(s.win); this.layout(); if (this.solid) await this.solidView(); this.quiet = false;
      }
      this.say(''); this.card(); this.panel();
    } catch (e) { if (run === this.run) { console.error(e); this.quiet = false; this.say(`This scan could not be loaded. ${esc(e.message)}`, true); } }
    function okay(r) { if (!r.ok) throw Error(`The file is missing (${r.status}).`); return r; }
  }
  // Colours for the parts drawn over the slices. The selected part is drawn stronger.
  labels() {
    const nv = this.nv, v = nv?.volumes[1]; if (!v || !this.scan?.parts) return; const c = { R: [0], G: [0], B: [0], A: [0], I: [0], labels: [''] }, t = new THREE.Color();
    for (const [i, p] of [...this.pv.parts.entries()].sort((a, b) => a[1].label - b[1].label)) { t.set(i === this.pv.sel ? '#4da6ff' : p.color); const g = t.getRGB({}, THREE.SRGBColorSpace); c.R.push(g.r * 255 | 0); c.G.push(g.g * 255 | 0); c.B.push(g.b * 255 | 0); c.A.push(i === this.pv.sel ? 255 : this.pv.sel >= 0 ? 90 : p.on ? 255 : 0); c.I.push(p.label); c.labels.push(p.name); }
    v.setColormapLabel(c); v.opacity = this.overlay; nv.updateGLVolume();
  }
  window(k) {
    const v = this.nv?.volumes[0]; if (!v) return; this.win = k; const w = WIN[k];
    if (w) [v.cal_min, v.cal_max] = [w[1], w[2]]; else if (k === 'mri') [v.cal_min, v.cal_max] = [v.robust_min ?? v.global_min, v.robust_max ?? v.global_max]; this.nv.updateGLVolume();
  }
  cut() { const v = this.clip; this.nvR.setClipPlane(v ? [0.5 - v / 100, this.side_ ? 90 : 180, 0] : [2, 0, 0]); }
  solidPreset(k) { this.preset = k; return this.solidView(); }
  layout() {
    const s = this.scan, st = this.$('#sc-stage'), hasV = !!s?.vol, a = !!s?.parts && !this.solid && (!hasV || this.show !== 'slices'), b = hasV && this.show !== 'parts', r = hasV && this.solid && this.show !== 'slices';
    this.$('#sc-3d').hidden = !a; this.$('#sc-r').hidden = !r; this.$('#sc-2d').hidden = !b; st.className = (a || r) && b ? 'two' : ''; this.$('#sc-show').hidden = !hasV; this.$('#sc-names').hidden = !a; this.$('#sc-in').hidden = !a || !s.shell;
    this.root.querySelectorAll('#sc-show button').forEach((x) => x.setAttribute('aria-pressed', x.dataset.v === this.show)); this.pv.size();
    const nv = this.nv; if (nv && hasV && nv.volumes.length) { nv.opts.multiplanarLayout = (a || r) && b && st.clientWidth > 640 ? 1 : 0; nv.setSliceType(3); nv.resizeListener?.(); nv.updateGLVolume(); }
  }
  select(i, pt, fromSlice) {
    this.pv.sel = i; if (i < 0) this.pv.isolate = false; this.pv.apply(); this.labels();
    if (i >= 0 && !fromSlice && this.nv && this.scan.vol) { this.quiet = true; const p = this.pv.parts[i]; this.nv.scene.crosshairPos = this.nv.mm2frac(pt ? pt.clone().sub(p.mesh.position).toArray() : p.near ?? p.c); this.nv.drawScene(); this.quiet = false; }
    this.card(); this.panel(true);
  }
  card() {
    const s = this.scan, c = this.$('#sc-card'); if (!s) return; const p = this.pv.parts[this.pv.sel]; let f = [];
    if (p) {
      const note = noteFor(p.name); if (p.tag) f.push(['FDI number', p.tag]);
      if (p.ml) f.push(['Volume in this scan', p.cut ? 'Not shown, part is cut off' : `${p.ml >= 100 ? Math.round(p.ml) : p.ml} ml`]);
      if (!p.cut) f.push(['Size, side × front to back × height', p.size.join(' × ') + ' mm']);
      c.innerHTML = `<h2>${esc(p.name)}</h2><p class="soft">${esc(p.group)}</p>${note ? `<p>${note}</p>` : ''}<dl class="facts">${f.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
    } else c.innerHTML = `<h2>${esc(s.name)}</h2><p>${s.parts ? `${this.pv.parts.length} named parts. Click one in 3D${s.vol ? ' or on a slice' : ''} to see its name and notes.` : 'Click or drag on a slice to move through the scan.'} ${s.note ?? ''}</p>${this.at && s.kind === 'CT' && Number.isFinite(this.at.hu) ? `<dl class="facts"><div><dt>At the crosshair</dt><dd>${Math.round(this.at.hu)} HU</dd></div></dl>` : ''}`;
  }
  panel(soft) {
    const el = this.$('#sc-panel'), s = this.scan; if (this.mode !== 'advanced' || !s) { el.innerHTML = ''; return; } const top = el.scrollTop, pv = this.pv, vol = this.nv?.volumes[0];
    const slide = (k, l, a, b, st, v, u) => `<label class="field"><span>${l}</span><output>${v}${u}</output><input type="range" data-s="${k}" data-u="${u}" min="${a}" max="${b}" step="${st}" value="${v}"></label>`; let h = '';
    if (s.vol && vol) {
      const ct = s.kind === 'CT'; h += `<h3>Slices</h3>`; if (ct) h += `<div class="row">${Object.entries(WIN).filter(([k]) => k !== 'teeth' || this.own_).map(([k, w]) => `<button type="button" class="btn" data-win="${k}" aria-pressed="${this.win === k}">${w[0]}</button>`).join('')}</div>`;
      const lo = vol.global_min, hi = vol.global_max, w = Math.round(vol.cal_max - vol.cal_min), l = Math.round((vol.cal_max + vol.cal_min) / 2), span = Math.ceil(hi - lo);
      h += slide('level', ct ? 'Level (HU)' : 'Brightness level', Math.floor(lo), Math.ceil(hi), 1, l, '') + slide('width', ct ? 'Width (HU)' : 'Contrast width', 1, span, 1, Math.min(w, span), '');
      if (s.parts) h += slide('overlay', 'Colour of the parts on the slices', 0, 100, 5, Math.round(this.overlay * 100), '%');
      h += `<div class="row"><button type="button" class="btn" data-do="measure" aria-pressed="${this.tool === 'measure'}">Measure distance</button><button type="button" class="btn" data-do="angle" aria-pressed="${this.tool === 'angle'}">Measure angle</button>${this.tool ? '<button type="button" class="btn" data-do="wipe">Clear</button>' : ''}</div>${this.tool ? '<p class="src">Drag on a slice with the right button or two fingers. For an angle, draw two lines.</p>' : ''}`;
      if (s.parts) h += `<h3>What the 3D shows</h3><div class="seg"><button type="button" data-solid="0" aria-pressed="${!this.solid}">Named parts</button><button type="button" data-solid="1" aria-pressed="${this.solid}">The scan itself</button></div>`;
      if (this.solid) { h += s.parts ? '' : '<h3>3D view</h3>'; if (ct) h += `<div class="row" style="margin-top:10px">${Object.entries(SOLID).map(([k, w2]) => `<button type="button" class="btn" data-preset="${k}" aria-pressed="${this.preset === k}">${w2[0]}</button>`).join('')}</div>`; h += slide('clip', this.side_ ? 'Cut into the scan from the side' : 'Cut into the scan from the front', 0, 100, 1, this.clip, '%'); }
    }
    if (s.parts && !this.solid) {
      h += `<h3>3D parts</h3>${slide('explode', 'Spread the parts', 0, 100, 1, Math.round(pv.explode * 100), '%')}<label class="check"><input type="checkbox" data-s="fade" ${pv.fadeRest ? 'checked' : ''}>Fade the rest when one is picked</label><div class="row"><button type="button" class="btn" data-do="iso" aria-pressed="${pv.isolate}" ${pv.sel < 0 ? 'disabled' : ''}>Only this part</button><button type="button" class="btn" data-do="zoom" ${pv.sel < 0 ? 'disabled' : ''}>Zoom to it</button></div>
        <input type="search" id="sc-q" data-s="q" placeholder="Find a part" value="${esc(this.q ?? '')}" aria-label="Find a part">`;
      const gs = [...new Set(pv.parts.map((p) => p.group))], q = (this.q ?? '').toLowerCase();
      for (const g of gs) { const ps = pv.parts.map((p, i) => [p, i]).filter(([p]) => p.group === g && (!q || (p.name + ' ' + (p.tag ?? '')).toLowerCase().includes(q))); if (!ps.length) continue; const on = pv.parts.some((p) => p.group === g && p.on), al = pv.parts.find((p) => p.group === g).alpha; h += `<div class="grp"><b>${g}</b><button type="button" class="link" data-ghost="${g}">${al < 1 ? 'Solid' : 'See-through'}</button><button type="button" class="link" data-grp="${g}">${on ? 'Hide' : 'Show'}</button></div><ul class="list">${ps.map(([p, i]) => `<li class="${i === pv.sel ? 'sel' : ''} ${p.on ? '' : 'off'}"><button type="button" class="pick" data-i="${i}">${p.tag ? p.tag + '  ' : ''}${esc(p.name)}</button><button type="button" class="eye" data-eye="${i}">${p.on ? 'Hide' : 'Show'}</button></li>`).join('')}</ul>`; }
    }
    h += `<h3>Save</h3><div class="row"><button type="button" class="btn" data-do="png">Picture of this view</button></div>`; el.innerHTML = h; if (soft) { el.scrollTop = top; if (pv.sel >= 0) el.querySelector('li.sel')?.scrollIntoView({ block: 'nearest' }); } else el.scrollTop = top;
  }
  input(t) {
    const k = t.dataset.s; if (!k) return; const v = +t.value, out = t.previousElementSibling; if (t.type === 'range') out.textContent = v + t.dataset.u; const nv = this.nv, vol = nv?.volumes[0];
    if (k === 'level' || k === 'width') { const w = k === 'width' ? v : vol.cal_max - vol.cal_min, l = k === 'level' ? v : (vol.cal_max + vol.cal_min) / 2; vol.cal_min = l - w / 2; vol.cal_max = l + w / 2; this.win = ''; nv.updateGLVolume(); }
    if (k === 'overlay') { this.overlay = v / 100; nv.volumes[1].opacity = this.overlay; nv.updateGLVolume(); } if (k === 'clip') { this.clip = v; this.cut(); }
    if (k === 'explode') { this.pv.explode = v / 100; this.pv.apply(); } if (k === 'fade') { this.pv.fadeRest = t.checked; this.pv.apply(); } if (k === 'q') { this.q = t.value; const at = t.selectionStart; this.panel(true); const n = this.$('#sc-q'); n.focus(); n.setSelectionRange(at, at); }
  }
  click(b) {
    if (!b) return; const d = b.dataset, pv = this.pv, nv = this.nv, D = this.N?.DRAG_MODE;
    if (d.win) this.window(d.win); if (d.preset) this.solidPreset(d.preset); if (d.solid) { this.solid = d.solid === '1'; if (this.solid) this.solidPreset(this.scan.id === 'heart-ct' ? 'vessel' : 'bone'); this.layout(); }
    if (d.i) return this.select(+d.i === pv.sel ? -1 : +d.i); if (d.eye) { const p = pv.parts[+d.eye]; p.on = !p.on; } if (d.grp) { const ps = pv.parts.filter((p) => p.group === d.grp), on = ps.some((p) => p.on); ps.forEach((p) => { p.on = !on; }); } if (d.ghost) { const ps = pv.parts.filter((p) => p.group === d.ghost), a = ps[0].alpha < 1 ? 1 : 0.28; ps.forEach((p) => { p.alpha = a; }); }
    if (d.eye || d.grp || d.ghost) { pv.apply(); this.labels(); }
    if (d.do === 'iso') { pv.isolate = !pv.isolate; pv.apply(); } if (d.do === 'zoom') pv.view('same', pv.sel + 1);
    if (d.do === 'measure' || d.do === 'angle') { this.tool = this.tool === d.do ? null : d.do; nv.opts.dragMode = this.tool === 'measure' ? D.measurement : this.tool === 'angle' ? D.angle : D.pan; } if (d.do === 'wipe') { nv.clearMeasurements(); nv.clearAngles?.(); nv.drawScene(); }
    if (d.do === 'png') { const c = this.solid && this.show !== 'slices' ? this.$('#sc-rgl') : this.show === 'slices' ? this.$('#sc-gl') : pv.r.domElement; (c === this.$('#sc-rgl') ? this.nvR : c === this.$('#sc-gl') ? nv : null)?.drawScene(); const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'scan-view.png'; a.click(); }
    this.panel(true);
  }

  // ---------- a scan of your own ----------
  async own(files) {
    this.stopNaming(); const run = this.run = {}; this.ownFiles = files; this.root.querySelectorAll('[data-id]').forEach((b) => b.setAttribute('aria-pressed', false));
    try {
      const nii = files.find((f) => /\.(nii(\.gz)?|nrrd|mha|mgz|mgh)$/i.test(f.name)); if (nii) return await this.showOwn(nii, nii.name, null, run);
      if (this.onPictures && files.every((f) => /\.(jpe?g|png|webp|pdf)$/i.test(f.name))) return this.onPictures(files[0]);
      if (files.every((f) => /\.(jpe?g|png|webp|gif|bmp|pdf|zip)$/i.test(f.name))) throw Error('These are pictures or archives, not a CT or MRI scan. Use the X-ray tab for an X-ray picture, and unzip a scan before opening it.');
      this.say(`Reading ${files.length} DICOM file${files.length > 1 ? 's' : ''}.`); const { convert } = await import('../vendor/dcm2niix/index.jpeg.js'); const r = await convert(files, { args: ['-z', 'n', '-b', 'y', '-ba', 'y'], timeoutMs: 240000 }); if (run !== this.run) return;
      const list = r.series.filter((s) => s.image).sort((a, b) => b.image.size - a.image.size); if (!list.length) throw Error('No image series was found in these files. Choose the whole folder of the scan.');
      const label = (s) => `${s.json?.SeriesDescription || s.stem} (${Math.round(s.image.size / 1e6)} MB)`; const show = (s) => this.showOwn(s.image, s.json?.SeriesDescription || 'Your scan', s.json?.Modality, run);
      if (list.length === 1) return await show(list[0]); this.say(`This folder holds ${list.length} series. Pick one.`, false, list.slice(0, 12).map((s) => [label(s), () => show(s).catch((e) => this.fail(e))]));
    } catch (e) { if (run === this.run) this.fail(e); }
  }
  fail(e) { console.warn(e); this.quiet = false; this.say(`${esc(e.message || 'That scan could not be read.')}`, true); }
  async showOwn(file, name, mod, run) {
    this.say('Opening the scan.'); const nv = await this.niivue(); this.quiet = true; const { NVImage } = this.N; const img = await NVImage.loadFromFile({ file, name: file.name }); if (run !== this.run) return; const n = img.dims ?? img.hdr.dims;
    if ((n[3] ?? 1) < 4) { this.quiet = false; throw Error('This is a single picture, not a stack of slices. A 3D view needs the whole series. For one X-ray, use the X-ray tab.'); }
    nv.volumes = []; nv.addVolume(img); const ct = mod ? mod === 'CT' : img.global_min < -500; this.pv.clear(); this.own_ = true; this.solid = true; this.preset = null; this.at = null; this.clip = 0;
    this.scan = { id: 'own', kind: ct ? 'CT' : 'MRI', name, vol: 1, note: ct ? '' : 'Bones and organs can be named on CT only, so this MRI has no named parts.' };
    this.window(ct ? 'bone' : 'mri'); this.show = 'both'; this.layout(); await this.solidPreset(ct ? 'bone' : null); this.quiet = false; this.say(''); this.card(); this.panel(); if (!ct) return;
    // A phone may not have the memory for this, so there it starts only when asked.
    if (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700) this.say('The app can name the bones and organs in this CT. It needs about 50 MB of download and a lot of memory, so a phone may close the page.', false, [['Name the parts', () => this.nameParts(img, run)], ['Not now', () => this.say('')]]); else this.nameParts(img, run);
  }
  stopNaming() { this.ctw?.terminate(); this.ctw = null; }
  // Names the parts of your own CT in the background, then shows them in 3D and on the slices.
  nameParts(img, run) {
    this.stopNaming(); const w = this.ctw = new Worker(new URL('./ct.worker.js', import.meta.url), { type: 'module' }), h = img.hdr, t0 = performance.now(), stop = [['Stop', () => { this.stopNaming(); this.say('The parts were not named.', false, [['Name the parts', () => this.nameParts(img, run)], ['Close', () => this.say('')]]); }]];
    const bad = (m) => { if (w !== this.ctw) return; this.stopNaming(); console.warn(m); this.say(`The parts of this scan could not be named. ${esc(m)} The slices and the 3D view still work.`, true, [['Try again', () => this.nameParts(img, run)], ['Close', () => this.say('')]]); };
    this.say('Finding the bones and organs. The first time takes longer, because the part finder has to load. You can use the slices meanwhile.', false, stop); w.onerror = (e) => bad(e.message || 'The browser ran out of memory.');
    w.onmessage = async ({ data: d }) => {
      if (w !== this.ctw || run !== this.run) return; if (d.error) return bad(d.error); if (d.build) return this.say('Building the 3D parts.');
      if (d.total) { const left = d.done ? Math.ceil((performance.now() - (this.t1 ??= t0)) / d.done * (d.total - d.done) / 60000) : 0; if (!d.done) this.t1 = performance.now(); return this.say(`Finding the bones and organs, ${Math.round(d.done / d.total * 100)}% done${left ? `, about ${left} minute${left > 1 ? 's' : ''} left` : ''}. You can use the slices meanwhile.<progress max="${d.total}" value="${d.done}"></progress>`, false, stop); }
      this.stopNaming(); if (!d.out) return this.say('No bones or organs were recognised in this scan. Hands, forearms, lower legs and feet are not covered.', true);
      try {
        const N = this.N, s = this.scan, r = d.affine.slice(0, 3), px = [0, 1, 2].map((j) => Math.hypot(r[0][j], r[1][j], r[2][j])), f = new File([N.NVImage.createNiftiArray(d.dims, px, d.affine.flat(), 2, d.labels)], 'parts.nii'), over = await N.NVImage.loadFromFile({ file: f, name: 'parts.nii' }); if (run !== this.run) return;
        Object.assign(s, { parts: 1, shell: ['Ribs and breastbone', 'Lungs and airway', 'Shoulder and hip', 'Organs'], fade: ['Lungs and airway', 'Organs'], off: ['Muscles'], note: 'The names were found by a computer model and can be wrong, so check them against the slices. The skull is one part. Hands, forearms, lower legs and feet are not covered.' });
        this.quiet = true; this.nv.addVolume(over); this.solid = false; this.layout(); this.pv.load(d.out.meta, d.out.buf, s); this.inside(false); this.labels(); this.quiet = false; this.say(''); this.card(); this.panel();
      } catch (e) { this.quiet = false; console.error(e); this.say(`The parts were found but could not be shown. ${esc(e.message)}`, true); }
    };
    const A = h.affine; w.postMessage({ volume: { data: img.img, dims: h.dims.slice(1, 4), affine: A, slope: h.scl_slope || 1, inter: h.scl_inter || 0 } });
  }
}
