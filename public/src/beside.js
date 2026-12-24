// The bones next to a placed upper arm or thigh bone: shoulder blade and collarbone, or the pelvis.
// match(head, mirror, options) runs fitJoint in a worker. settle fits a placed bone to the edges beside it.
import { frame } from './longbones.js';

// Film point of the centre of the round head, and where it would be were the bone the mirror image.
function heads(bone, p, mirror, mm) {
  const f = frame(bone, p, mirror, mm), [x, y] = bone.head, at = (x) => [f.ax * x + f.bx * y + f.tx, f.ay * x + f.by * y + f.ty], a = at(x), m = at(10); return [a, [2 * m[0] - a[0], 2 * m[1] - a[1]]];
}

// The arm alone does not always tell left from right, but the shoulder blade does: it lies on the side of the chest.
// Returns { r, beside }, where r is the upper arm bone, placed again if it was the wrong way round.
export async function besideArm({ r, bone, settle, match }) {
  const ok = (q) => q && q.s >= 0.3 && q.fit.clavicle.s >= 0.12 && q.fit.clavicle.on >= 0.4 && q.fit.scapula.on >= 0.5, [a, b] = heads(bone, r.placements.humerus, r.mirror, r.mmPerPx), k = 1 / r.mmPerPx;
  const same = await match(a, r.mirror, { k }), other = await match(b, -r.mirror, { k, slide: 18 });
  // A shoulder film shows the chest side of the arm, so a shoulder blade that would lie off the film is on the wrong side.
  const off = same && other && same.fit.scapula.on < 0.4 && same.fit.clavicle.on < 0.15 && other.fit.scapula.on >= 0.75 && other.fit.clavicle.on >= 0.75 && other.fit.clavicle.s >= 0.3;
  if (off || ok(other) && other.s > (same?.s ?? 0) + 0.1) {
    // The shaft was found, only its two sides were mixed up: the bone is turned over about its shaft and settles onto the edges again.
    const f = frame(bone, r.placements.humerus, r.mirror, r.mmPerPx), over = ([x, y]) => [f.ax * (20 - x) + f.bx * y + f.tx, f.ay * (20 - x) + f.by * y + f.ty], q = await settle({ P: over(bone.p), D: over(bone.d), w: 1 }, -r.mirror, r.mmPerPx);
    return q ? { r: { ...r, mirror: -r.mirror, placements: { humerus: q.placement }, weak: true }, beside: ok(other) ? other : null } : { r, beside: null };
  }
  return { r, beside: ok(same) && same.s > (other?.s ?? 0) + 0.05 ? same : null };
}

// People's pelvises differ in size more than their thigh bones suggest, so the size is searched too.
export async function besideThigh({ r, bone, match }) {
  const [a, b] = heads(bone, r.placements.femur, r.mirror, r.mmPerPx), o = { k: 1 / r.mmPerPx, sizes: [0.9, 1, 1.1, 1.2, 1.3], tilt: 15, slide: 10.5, wide: 0.12, weight: { sacrum: 0.4 } };
  const same = await match(a, r.mirror, o), other = await match(b, -r.mirror, o); return same && same.s >= 0.36 && same.fit.hipR.on >= 0.5 && same.s > (other?.s ?? 0) + 0.1 ? same : null;
}
