// The glass lens on the 3D view. Over bones it shows an X-ray look of the same model, where cartilage disappears.
// Over the heart and brain it takes away the outer wall. The X-ray look is drawn from the 3D shapes, it is not a film.
import * as THREE from 'three';
import { CUT } from './body3d.js';

const ROUND = 'uniform vec3 disc; float rim() { return smoothstep(disc.z, disc.z - 1.5, distance(gl_FragCoord.xy, disc.xy)); }';
const film = (disc, power) => new THREE.ShaderMaterial({
  uniforms: { disc, power: { value: power } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: 'varying vec3 n; varying vec3 v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: `${ROUND} uniform float power; varying vec3 n; varying vec3 v; void main() { float f = 1. - abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(vec3(.86, .94, 1.) * power * (.17 + .62 * f * f * f) * rim(), 0.); }`
});

export class Lens {
  constructor(view, el) {
    this.view = view; this.el = el; this.on = !el.hidden; this.at = [.5, .5]; view.lens = this; const disc = this.disc = { value: new THREE.Vector3() };
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { disc, dark: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `${ROUND} uniform float dark; void main() { float d = distance(gl_FragCoord.xy, disc.xy) / disc.z; gl_FragColor = vec4(mix(vec3(.93, .95, .96), mix(vec3(.085, .1, .115), vec3(.03, .036, .042), d), dark), rim()); }` }));
    this.back.frustumCulled = false; this.paper = new THREE.Scene(); this.paper.add(this.back); this.cam = new THREE.Camera(); this.films = [1, .32, .12].map((p) => film(disc, p));
    // Drag it, move it with the arrow keys, or tap it to pick the part underneath.
    let from = null; const gl = view.r.domElement;
    el.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY, at: [...this.at], moved: false }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (!from) return; const dx = e.clientX - from.x, dy = e.clientY - from.y; if (Math.hypot(dx, dy) > 5) from.moved = true; if (from.moved) this.move(from.at[0] + dx / gl.clientWidth, from.at[1] + dy / gl.clientHeight); });
    el.addEventListener('pointerup', (e) => { if (from && !from.moved) view.on.pick?.(view.hit(e)); from = null; }); el.addEventListener('pointercancel', () => { from = null; });
    el.addEventListener('wheel', (e) => { e.preventDefault(); gl.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });
    el.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); this.move(this.at[0] + d[0] * .02, this.at[1] + d[1] * .02); } });
  }
  show(on) { this.on = on; this.el.hidden = !on; this.move(...this.at); }
  move(x, y) { this.at = [Math.min(.98, Math.max(.02, x)), Math.min(.95, Math.max(.08, y))]; this.el.style.left = `${this.at[0] * 100}%`; this.el.style.top = `${this.at[1] * 100}%`; this.view.dirty = true; }
  /** What stays visible in the lens and how dense it is: 0 bone, 1 soft organ, 2 lung. Null: not drawn. */
  dense(m) {
    const u = m.userData, p = u.part, v = this.view; if (!m.visible) return null;
    if (u.kind === 'cartilage' || (u.kind === 'plate' && v.age < u.centre.to) || p.set === 'Rib cartilage') return null; if (p.model === 'organs') return p.clear ? 2 : 1; return 0;
  }
  draw(force) {
    if (!this.on && !force) return; const v = this.view, r = v.r, m = v.current(); if (!m) return; const w = v.host.clientWidth, h = v.host.clientHeight, k = r.getPixelRatio(), R = this.el.offsetWidth / 2 - 2;
    if (force) this.disc.value.set(0, 0, 1e6); else this.disc.value.set(this.at[0] * w * k, (1 - this.at[1]) * h * k, R * k);
    const inner = v.model === 'heart' || v.model === 'brain', list = m.group.children, was = list.map((x) => [x.visible, x.material]), floor = v.floor.visible; v.floor.visible = false; this.back.material.uniforms.dark.value = inner ? 0 : 1;
    for (const x of list) { if (inner) { if (/Chambers|lobe$/.test(x.userData.part.set)) x.visible = false; } else { const d = this.dense(x); if (d === null) x.visible = false; else x.material = this.films[d]; } }
    r.autoClear = false; if (!force) { r.setScissorTest(true); r.setScissor(this.at[0] * w - R, h - this.at[1] * h - R, R * 2, R * 2); }
    r.render(this.paper, this.cam); r.clearDepth(); if (inner) CUT.value.copy(this.disc.value); r.render(v.scene, v.cam); CUT.value.z = 0;
    r.setScissorTest(false); r.autoClear = true; list.forEach((x, i) => { [x.visible, x.material] = was[i]; }); v.floor.visible = floor;
  }
}
