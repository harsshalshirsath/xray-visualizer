// Standard adult bones of one body part, for films that cannot be matched bone by bone.
// They come from the same named skeleton as the whole body view and are never fitted to a film.
const HAND = /^Right (\d\w\w metacarpal|capitate|hamate|lunate|pisiform|scaphoid|trapezium|trapezoid|triquetrum)$|phalanx of the right .*(finger|thumb)$/, FOOT = /^Right (\d\w\w metatarsal|calcaneus|cuboid|.* cuneiform|navicular|talus)|phalanx of the right .*toe$/;
const SETS = {
  shoulder: /^Right (clavicle|humerus|scapula)/, elbow: /^Right (humerus|radius|ulna)/, forearm: /^Right (radius|ulna)$/, hand: HAND, leg: /^Right (femur|patella|tibia|fibula)/, foot: FOOT,
  hip: /hip bone$|^Sacrum$|femur/, chest: /rib \d|costal cartilage|sternum|Xiphoid|clavicle|^T\d+ vertebra/, neck: /^C\d vertebra|^T1 vertebra/, spine: /^(T\d+|L\d) vertebra|^Sacrum/, skull: /^(Frontal|Mandible|Occipital|Sphenoid|Ethmoid|Vomer|(Left|Right) (maxilla|nasal|palatine|parietal|temporal|zygomatic|lacrimal))|^(Upper|Lower) /
};
let data;
const load = () => (data ??= (async () => {
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw Error('The standard bones could not be loaded.'); return r; };
  const [m, b] = await Promise.all([get('body/body.json').then((r) => r.json()), get('body/body.bin').then((r) => r.arrayBuffer())]); return { m, q: new Uint16Array(b, 0, m.nv * 3), idx: new Uint32Array(b, m.nv * 6, m.nf * 3) };
})().catch((e) => { data = null; throw e; }));

export async function standardBones(kind) {
  const { m, q, idx } = await load(), [lo, hi] = m.box, also = kind === 'foot' ? /^Right (tibia|fibula)/ : kind === 'hand' ? /^Right (radius|ulna)$/ : null;
  return m.parts.filter((p) => SETS[kind].test(p.name) || also?.test(p.name)).map((p) => {
    const at = (k, a) => lo[a] + q[(p.v[0] + k) * 3 + a] / 65535 * (hi[a] - lo[a]), pos = new Float32Array(p.v[1] * 3), tri = idx.slice(p.f[0] * 3, (p.f[0] + p.f[1]) * 3);
    for (let k = 0; k < p.v[1]; k++) { pos[k * 3] = at(k, 0); pos[k * 3 + 1] = at(k, 2); pos[k * 3 + 2] = -at(k, 1); }
    return { name: p.name.replace(/^Right (?!hip)/, '').replace(' right ', ' ').replace(/^./, (c) => c.toUpperCase()), tag: p.tag, mesh: { pos, tri, tag: new Uint8Array(tri.length / 3) } };
  });
}
