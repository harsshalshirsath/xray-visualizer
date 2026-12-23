// Names, clinical notes, classification wording and healing times. Every figure in
// HEALING carries its source; nothing here is multiplied or invented.

const FINGER = ['', 'thumb', 'index finger', 'middle finger', 'ring finger', 'little finger'];
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th'];

const FIXED = {
  radius: ['Radius', 'Radius', 'Forearm', 'Thumb-side forearm bone. Its lower end carries most of the load across the wrist and is one of the most often broken places in the body.', 'Check dorsal or volar tilt, shortening, and whether the line enters the joint. Ask about numbness in the thumb, index and middle fingers (median nerve).'],
  ulna: ['Ulna', 'Ulna', 'Forearm', 'Little-finger-side forearm bone. Its lower end has the head and the styloid process.', 'A styloid fracture often comes with a distal radius fracture. With a shaft fracture, always look at the elbow and wrist joints too.'],
  scaphoid: ['Scaphoid', 'Scaphoid', 'Carpals, proximal row', 'Boat-shaped bone at the base of the thumb that bridges both carpal rows. The most often broken carpal bone.', 'Blood reaches it from the far end, so breaks near the forearm end heal slowly and can lose their blood supply. Early X-rays can look normal: tenderness in the anatomical snuffbox needs repeat imaging, CT or MRI.'],
  lunate: ['Lunate', 'Lunate', 'Carpals, proximal row', 'Moon-shaped bone in the middle of the proximal row, sitting in its own facet of the radius.', 'The carpal bone most often dislocated. On the lateral film it should sit cupped between radius and capitate. Loss of blood supply is Kienböck disease.'],
  triquetrum: ['Triquetrum', 'Triquetrum', 'Carpals, proximal row', 'Pyramid-shaped bone on the little-finger side, behind the pisiform.', 'Dorsal chip fractures show best on the lateral film.'],
  pisiform: ['Pisiform', 'Pisiform', 'Carpals, proximal row', 'Pea-shaped sesamoid bone inside the flexor carpi ulnaris tendon, in front of the triquetrum.', 'Forms one side of Guyon’s canal, so check ulnar nerve function.'],
  trapezium: ['Trapezium', 'Trapezium', 'Carpals, distal row', 'Saddle-shaped bone that carries the thumb metacarpal.', 'Its joint with the thumb is a common place for arthritis.'],
  trapezoid: ['Trapezoid', 'Trapezoid', 'Carpals, distal row', 'Small wedge locked against the index metacarpal. The least often broken carpal bone.', 'Isolated fractures are rare and usually need CT to see.'],
  capitate: ['Capitate', 'Capitate', 'Carpals, distal row', 'The largest carpal bone, in the centre of the wrist, in line with the middle finger.', 'A neck fracture can cut off blood to its head. Look for an accompanying scaphoid fracture.'],
  hamate: ['Hamate', 'Hamate', 'Carpals, distal row', 'Wedge-shaped bone with a hook (hamulus) on the palm side.', 'Hook fractures come from bat, club or racquet grips and need a carpal tunnel view or CT.'],
  tibia: ['Tibia', 'Tibia', 'Lower leg', 'The shin bone, which carries most of the body weight between knee and ankle.', 'Close to the skin, so open fractures are common. Watch for compartment syndrome.'],
  fibula: ['Fibula', 'Fibula', 'Lower leg', 'Slender outer bone of the lower leg. Its lower end is the lateral malleolus.', 'With an ankle injury, look for a break high up near the knee (Maisonneuve). The common peroneal nerve winds round its neck.'],
  femur: ['Femur', 'Femur', 'Thigh', 'The longest and strongest bone in the body.', 'A shaft fracture means a high-energy injury and serious blood loss. Always image the hip and knee as well.'],
  humerus: ['Humerus', 'Humerus', 'Upper arm', 'The upper arm bone, between shoulder and elbow.', 'With a shaft fracture, check the radial nerve, which runs close against the back of the shaft: can the wrist be lifted?']
};

export function boneInfo(key) {
  if (FIXED[key]) { const [name, short, group, what, watch] = FIXED[key]; return { name, short, group, what, watch }; }
  const n = +key[2], f = FINGER[n], kind = key.slice(0, 2);
  if (kind === 'mc') return {
    name: `${ORD[n]} metacarpal`, short: `Metacarpal ${n}`, group: 'Metacarpals',
    what: `Palm bone of the ${f}, running from the wrist to the knuckle.`,
    watch: n === 1 ? 'A base fracture that enters the joint is a Bennett (two-part) or Rolando (three-part) fracture and usually needs fixing. A line that stays clear of the joint usually does well in a cast.'
      : n === 5 ? 'A neck fracture here is the boxer’s fracture. Check finger rotation: all fingertips should point to the scaphoid in a fist.' : 'Check finger rotation: all fingertips should point to the scaphoid in a fist.'
  };
  const part = { pp: 'proximal', mp: 'middle', dp: 'distal' }[kind], P = part[0].toUpperCase() + part.slice(1);
  return {
    name: `${P} phalanx of the ${f}`, short: `${P} phalanx ${n}`, group: { pp: 'Proximal phalanges', mp: 'Middle phalanges', dp: 'Distal phalanges' }[kind],
    what: { pp: `First bone of the ${f}, from the knuckle outwards.`, mp: `Middle bone of the ${f}. The thumb has no middle phalanx.`, dp: `End bone of the ${f}. Its flared tip, the tuft, supports the nail.` }[kind],
    watch: { pp: 'Usually tips forwards at the break, because the small hand muscles bend the near piece. Check rotation.', mp: 'Check that both tendons still bend the finger.', dp: 'Look at the nail bed. A chip at the back of the base is a mallet injury (extensor tendon), at the front a jersey finger (flexor tendon).' }[kind]
  };
}

export const GROUPS = ['Upper arm', 'Forearm', 'Carpals, proximal row', 'Carpals, distal row', 'Metacarpals', 'Proximal phalanges', 'Middle phalanges', 'Distal phalanges', 'Lower leg', 'Thigh'];

// ---------- where the break is ----------

function endWidth(bone, distal) {
  const [lo, hi] = [bone.bounds[0][1], bone.bounds[1][1]], len = hi - lo; let a = 1e9, b = -1e9;
  for (const [x, y] of bone.outline) if (distal ? y > hi - len * 0.12 : y < lo + len * 0.12) { a = Math.min(a, x); b = Math.max(b, x); }
  return b - a;
}

export function describeBreak(key, bone, localLine, count, fr) {
  const c = [(localLine[0][0] + localLine.at(-1)[0]) / 2, (localLine[0][1] + localLine.at(-1)[1]) / 2];
  const lo = bone.bounds[0][1], hi = bone.bounds[1][1], f = (c[1] - lo) / (hi - lo);
  const carpal = boneInfo(key).group.startsWith('Carpals');
  let seg, place;
  if (carpal) { seg = null; place = f < 0.34 ? 'proximal third' : f < 0.67 ? 'middle third (waist)' : 'distal third'; if (key !== 'scaphoid') place = place.replace(' (waist)', ''); }
  else {
    seg = hi - c[1] < endWidth(bone, true) ? 3 : c[1] - lo < endWidth(bone, false) ? 1 : 2;
    const tube = /^(mc|pp|mp|dp)/.test(key);
    place = seg === 2 ? 'shaft' : tube ? (seg === 1 ? 'base' : key.startsWith('dp') ? 'tuft' : 'neck or head') : seg === 1 ? 'proximal end' : 'distal end';
  }
  const dx = localLine.at(-1)[0] - localLine[0][0], dy = localLine.at(-1)[1] - localLine[0][1];
  const angle = Math.round(Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI);
  // The line of a break cut in by the app is only an estimate, so no type is named from it.
  const unread = !!fr.auto && !fr.pattern, pattern = unread ? 'type not read from the film' : fr.pattern ? fr.pattern : count > 1 ? 'multifragmentary (comminuted)' : angle < 30 ? 'transverse' : angle < 65 ? 'oblique' : 'steep oblique or longitudinal';
  const shift = Math.hypot(fr.across ?? 0, fr.apart ?? 0, fr.depth ?? 0), bend = Math.hypot(fr.turn ?? 0, fr.tilt ?? 0);
  const displaced = shift >= 1 || bend >= 5;
  let named = '';
  if (key === 'radius' && seg === 3 && (fr.tilt || fr.depth)) named = (fr.tilt ?? 0) + (fr.depth ?? 0) * 3 > 0 ? 'Colles type (hand side tipped dorsally)' : 'Smith type (hand side tipped volarly)';
  if (key === 'mc5' && seg === 3) named = 'Boxer’s fracture';
  const moved = unread ? (displaced ? 'the pieces look displaced' : '') : displaced ? 'displaced' : 'not displaced', words = unread ? `likely fracture, ${pattern}${moved && `, ${moved}`}` : `${pattern} fracture, ${moved}`;
  return { seg, place, angle, pattern, unread, words, displaced, shift, bend, named, code: aoCode(key, seg), carpal };
}

// Location part of the AO/OTA 2018 code. The A/B/C type needs the joint surface judged by a person.
export function aoCode(key, seg) {
  const carp = { lunate: '71', scaphoid: '72', capitate: '73', hamate: '74', trapezium: '75', pisiform: '76', triquetrum: '76', trapezoid: '76' };
  if (carp[key]) return carp[key];
  const long = { radius: '2R', ulna: '2U', tibia: '4', fibula: '4F', femur: '3', humerus: '1' };
  if (long[key]) return `${long[key]}${seg}`;
  const n = key[2];
  return key.startsWith('mc') ? `77.${n}.${seg}` : `78.${n}.${{ pp: 1, mp: n === '1' ? 1 : 2, dp: n === '1' ? 2 : 3 }[key.slice(0, 2)]}.${seg}`;
}

// ---------- healing ----------

export const SOURCES = {
  wrist: ['AAOS OrthoInfo: distal radius fractures', 'https://orthoinfo.aaos.org/en/diseases--conditions/distal-radius-fractures-broken-wrist/'],
  forearm: ['AAOS OrthoInfo: adult forearm fractures', 'https://orthoinfo.aaos.org/en/diseases--conditions/adult-forearm-fractures/'],
  hand: ['AAOS OrthoInfo: hand fractures', 'https://orthoinfo.aaos.org/en/diseases--conditions/hand-fractures/'],
  metacarpal: ['Cleveland Clinic: metacarpal fracture', 'https://my.clevelandclinic.org/health/diseases/24623-metacarpal-fracture'],
  scaphoid: ['StatPearls: scaphoid wrist fracture', 'https://www.ncbi.nlm.nih.gov/books/NBK536907/'],
  tibia: ['AAOS OrthoInfo: tibia shaft fractures', 'https://orthoinfo.aaos.org/en/diseases--conditions/tibia-shinbone-shaft-fractures/'],
  femur: ['AAOS OrthoInfo: femur shaft fractures', 'https://orthoinfo.aaos.org/en/diseases--conditions/femur-shaft-fractures-broken-thighbone/'],
  child: ['Royal Children’s Hospital Melbourne: fracture healing', 'https://www.rch.org.au/fracture-education/fracture_healing/'],
  smoking: ['Pearson et al., BMJ Open 2016', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5129177/'],
  nonunion: ['Steenstrup Jensen et al. 2022, risk factors for nonunion', 'https://vbn.aau.dk/en/publications/risk-factors-for-nonunion-following-surgically-managed-traumatic-'],
  older: ['Meta-analysis 2020: nonunion in tibial fracture', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7469357/'],
  india: ['Vitamin D deficiency in India (review)', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3942730/'],
  vitd: ['Vitamin D deficiency in adult fracture patients', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4886150/'],
  ao: ['AO/OTA Fracture and Dislocation Classification 2018', 'https://www.aofoundation.org/trauma/clinical-library-and-tools/journals-and-publications/classification']
};

export function healing(key, d, person) {
  const wk = (a, b) => ({ from: a, to: b });
  let r = null, note = '', src = [];
  if (key === 'scaphoid') { r = d.place.startsWith('distal') ? wk(6, 8) : d.place.startsWith('middle') ? wk(8, 12) : wk(12, 24); src = ['scaphoid']; note = 'Depends strongly on which third is broken, because of the blood supply.'; }
  else if (key === 'radius' && d.seg === 3) { r = wk(12, 12); src = ['wrist']; note = 'Cast usually off at 4 to 6 weeks if no surgery is needed. About 3 months until the wrist can be used for everything.'; }
  else if (key === 'radius' || key === 'ulna') { r = wk(13, 26); src = ['forearm']; note = 'Forearm bones typically take 3 to 6 months to heal fully.'; }
  else if (key.startsWith('mc')) { r = wk(6, 8); src = ['hand', 'metacarpal']; note = 'Cast or splint for 3 to 6 weeks. Sport usually after about 8 weeks.'; }
  else if (/^[pmd]p/.test(key)) { r = wk(3, 6); src = ['hand']; note = 'This is the time in a splint or cast. Gentle finger movement can often start after 3 weeks, to stop stiffness.'; }
  else if (key === 'tibia') { r = wk(17, 26); src = ['tibia']; note = 'Most shaft fractures take 4 to 6 months to heal completely.'; }
  else if (key === 'femur') { r = wk(13, 26); src = ['femur']; note = 'Most shaft fractures take 3 to 6 months to heal completely.'; }
  else note = 'No reliable single figure was found for this bone, so none is shown.';

  const mods = [];
  let extra = null;
  if (person.age !== '' && person.age < 16) { mods.push(['Under 16', 'Heals faster than the adult range shown. Check whether the line touches a growth plate.', 'child']); }
  if (person.age >= 60) mods.push(['60 or older', 'Higher risk of slow healing or non-union (shown for tibia fractures). Ask about bone density.', 'older']);
  if (person.smoker) { extra = wk(2, 6); mods.push(['Smoker', 'On average 27.7 days longer to unite (95% range 14 to 41 days), pooled over several bones and operations.', 'smoking']); }
  if (person.diabetes) mods.push(['Diabetes', 'About 1.6 times the odds of non-union after surgery on a shaft fracture.', 'nonunion']);
  if (person.open) mods.push(['Open fracture', 'About 2.6 times the odds of non-union after surgery on a shaft fracture.', 'nonunion']);
  if (person.region === 'south-asia') mods.push(['South Asia', 'Low vitamin D is very common in India (40 to 99% across studies). Whether correcting it speeds healing is not settled, so the range is not changed.', 'india']);
  if (person.region === 'low-sun') mods.push(['High latitude', 'Low vitamin D is common in winter. The effect on healing in people is not settled, so the range is not changed.', 'vitd']);
  if (person.activity === 'low') mods.push(['Low mobility', 'No reliable number exists. Expect slower return of strength, and plan physiotherapy early.', null]);
  if (person.activity === 'high') mods.push(['Sport or heavy work', 'Bone heals at the same rate, but full loading comes later than the end of the cast.', null]);
  return { range: r, extra, note, src, mods };
}

export function rangeText(r) {
  if (!r) return 'No reliable figure';
  if (r.from === r.to) return `About ${r.from} weeks`;
  return r.to >= 24 && r.from >= 13 ? `${Math.round(r.from / 4.345)} to ${Math.round(r.to / 4.345)} months` : `${r.from} to ${r.to} weeks`;
}
