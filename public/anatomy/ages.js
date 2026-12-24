// What changes with age: body size, when growth centres appear and close, and what affects each group.
// Ages are rounded middle values in years. Sources differ, children differ, and girls are usually ahead of boys.

/** Value at age x from [age, value] steps, straight lines between them. */
export const at = (steps, x) => {
  if (x <= steps[0][0]) return steps[0][1];
  for (let i = 1; i < steps.length; i++) if (x <= steps[i][0]) { const [a, u] = steps[i - 1], [b, v] = steps[i]; return u + (v - u) * (x - a) / (b - a); }
  return steps.at(-1)[1];
};

export const HEIGHT = [[0, 50], [1, 75], [2, 87], [4, 102], [6, 115], [8, 128], [10, 138], [12, 149], [14, 161], [16, 169], [18, 171.4]]; // cm, grown to this model's own height
export const SITTING = [[0, .66], [1, .62], [2, .59], [4, .565], [6, .55], [8, .535], [10, .525], [12, .515], [18, .516]];           // sitting height as a share of height
export const CRANIUM = [[0, .625], [1, .82], [2, .86], [6, .91], [12, .95], [18, 1]];
export const FACE = [[0, .42], [1, .55], [2, .62], [6, .77], [12, .9], [18, 1]];
export const ARM = [[0, .75], [1, .79], [2, .84], [4, .9], [6, .94], [10, .97], [14, 1]];                                             // times height
export const HAND = [[0, .33], [1, .5], [2, .55], [6, .7], [10, .83], [14, .96], [16, 1]];
export const FOOT = [[0, .3], [1, .46], [2, .53], [6, .7], [10, .85], [14, .98], [16, 1]];
export const HEART = [[0, .41], [1, .53], [2, .58], [6, .69], [10, .78], [15, .93], [18, 1]];
export const BRAIN = [[0, .63], [2, .91], [6, .98], [7, 1]];                                                                          // cube root of the share of adult weight

/* Growth centres, by bone key (see bones/bones.json).
   end: which end of the bone. cut: how much of its length. from: age the centre shows on an X-ray (-1: before birth). to: age it joins the shaft.
   split: the end is made of several centres, listed from the little finger side to the thumb side as shares of its width. */
const fingers = (o) => Object.assign({}, ...[1, 2, 3, 4, 5].map((i) => ({ ['pp' + i]: [{ ...o, name: 'Base of the finger bone' }], ['dp' + i]: [{ ...o, from: o.from + .5, name: 'Base of the finger tip bone' }], ...(i > 1 ? { ['mp' + i]: [{ ...o, from: o.from + .3, name: 'Base of the middle finger bone' }], ['mc' + i]: [{ end: 'far', cut: .2, from: 2, to: 16, name: 'Head of the metacarpal' }] } : { mc1: [{ end: 'near', cut: .16, from: 2.5, to: 16, name: 'Base of the thumb metacarpal' }] }) })));
const toes = Object.assign({}, ...[1, 2, 3, 4, 5].map((i) => ({ ['fp' + i]: [{ end: 'near', cut: .16, from: 2.5, to: 16, name: 'Base of the toe bone' }], ['fd' + i]: [{ end: 'near', cut: .2, from: 4, to: 16, name: 'Base of the toe tip bone' }], ['mt' + i]: [i === 1 ? { end: 'near', cut: .12, from: 3, to: 16, name: 'Base of the big toe metatarsal' } : { end: 'far', cut: .15, from: 3.5, to: 16, name: 'Head of the metatarsal' }] })));
export const CENTRES = {
  femur: [
    { point: [98, -22, 882], normal: [-.77, 0, .64], from: .5, to: 17, name: 'Head of the femur' },
    { point: [124, -26, 884], normal: [.6, 0, .8], from: 3.5, to: 16.5, name: 'Greater trochanter' },
    { end: 'far', cut: .07, from: -1, to: 17, name: 'Lower end of the femur' }],
  tibia: [{ end: 'near', cut: .045, from: 0, to: 17, name: 'Upper end of the tibia' }, { end: 'far', cut: .035, from: 1, to: 16, name: 'Lower end of the tibia' }],
  fibula: [{ end: 'near', cut: .055, from: 4, to: 17, name: 'Upper end of the fibula' }, { end: 'far', cut: .05, from: 1.5, to: 16, name: 'Lower end of the fibula' }],
  humerus: [{ end: 'near', cut: .1, from: .3, to: 18, name: 'Head of the humerus' },
    { end: 'far', cut: .065, name: 'Lower end of the humerus', to: 15, split: [
      { share: .2, from: 5, to: 16, name: 'Inner epicondyle' }, { share: .34, from: 8, to: 15, name: 'Trochlea' }, { share: .33, from: 1, to: 15, name: 'Capitellum' }, { share: .13, from: 11, to: 15, name: 'Outer epicondyle' }] }],
  radius: [{ end: 'near', cut: .035, from: 3.5, to: 15.5, name: 'Head of the radius' }, { end: 'far', cut: .04, from: 1, to: 17.5, name: 'Lower end of the radius' }],
  ulna: [{ end: 'near', cut: .035, from: 9, to: 16, name: 'Olecranon (tip of the elbow)' }, { end: 'far', cut: .035, from: 5.5, to: 17.5, name: 'Lower end of the ulna' }],
  clavicle: [{ end: 'mid', cut: .05, from: 15, to: 25, name: 'Inner end of the collarbone' }],
  calcaneus: [{ end: 'back', cut: .14, from: 8, to: 15, name: 'Back of the heel bone' }],
  hip: [{ point: [88, -22, 889], normal: [0, 0, 1], from: -1, to: 14, name: 'Ilium' }, { point: [88, -18, 889], normal: [0, 1, 0], from: -1, to: 14, name: 'Pubis' }],
  ...fingers({ end: 'near', cut: .15, from: 1.5, to: 16 }), ...toes
};
/** Small bones that start as cartilage and turn to bone from the middle: [first seen, full shape]. */
export const ROUND = {
  capitate: [.2, 11], hamate: [.25, 11], triquetrum: [2.5, 12], lunate: [3, 12], scaphoid: [5, 13], trapezium: [5, 13], trapezoid: [5, 13], pisiform: [10, 14],
  talus: [-1, 9], cuboid: [0, 10], lcun: [1, 10], mcun: [2.5, 11], icun: [3.5, 11], navicular: [4, 11], patella: [4, 12]
};
/** Milk teeth by place from the middle, then the first and second adult molars. */
export const TEETH = { 1: .7, 2: .9, 3: 1.5, 4: 1.2, 5: 2.2, 6: 6, 7: 12 };
export const SWAP = { 1: 7, 2: 8, 3: 11, 4: 10.5, 5: 11.5 };

/** Places that break most easily in older people, on the right side. size in millimetres. */
export const WEAK = [
  { id: 'hip', key: 'femur', point: [108, -24, 868], size: 34, name: 'Neck of the femur (hip)' },
  { id: 'wrist', key: 'radius', point: [262, 12, 897], size: 32, name: 'Lower end of the radius (wrist)' },
  { id: 'shoulder', key: 'humerus', point: [170, -25, 1370], size: 36, name: 'Neck of the humerus (shoulder)' },
  { id: 'spine', tags: ['T11', 'T12', 'L1'], name: 'Vertebrae T11 to L1' }
];

const S = {
  osBrain: ['OpenStax Anatomy, brain', 'https://openstax.org/books/anatomy-and-physiology-2e/pages/13-2-the-central-nervous-system'], osSenses: ['OpenStax Anatomy, senses', 'https://openstax.org/books/anatomy-and-physiology-2e/pages/14-2-central-processing'], osLungs: ['OpenStax Anatomy, lungs', 'https://openstax.org/books/anatomy-and-physiology-2e/pages/22-2-the-lungs'], osLiver: ['OpenStax Anatomy, liver', 'https://openstax.org/books/anatomy-and-physiology-2e/pages/23-6-accessory-organs-in-digestion-the-liver-pancreas-and-gallbladder'], osSpleen: ['OpenStax Anatomy, spleen', 'https://openstax.org/books/anatomy-and-physiology-2e/pages/21-1-anatomy-of-the-lymphatic-and-immune-systems'], osKidney: ['OpenStax Anatomy, kidney', 'https://openstax.org/books/anatomy-and-physiology-2e/pages/25-3-gross-anatomy-of-the-kidney'],
  wrist: ['Radiopaedia, wrist', 'https://radiopaedia.org/articles/12232'], foot: ['Radiopaedia, foot', 'https://radiopaedia.org/articles/40790'], elbow: ['Radiopaedia, elbow', 'https://radiopaedia.org/articles/elbow-ossification-centres'], girdle: ['Radiopaedia, shoulder', 'https://radiopaedia.org/articles/24673'],
  plates: ['UNSW Embryology, growth centres', 'https://embryology.med.unsw.edu.au/embryology/index.php/Musculoskeletal_System_-_Bone_Development_Timeline'],
  salter: ['StatPearls, growth plate injuries', 'https://www.ncbi.nlm.nih.gov/books/NBK560546/'], green: ['StatPearls, greenstick fracture', 'https://www.ncbi.nlm.nih.gov/books/NBK513279/'],
  soft: ['American Family Physician, fontanelles', 'https://www.aafp.org/afp/2003/0615/p2547'], patella: ['Patella study, 331 knees', 'https://www.auntminnieeurope.com/clinical-news/article/15650292/uk-team-determines-age-of-patella-ossification'], teeth: ['MSD Manual, tooth eruption', 'https://www.merckmanuals.com/professional/multimedia/table/tooth-eruption-times'],
  niams: ['NIAMS, osteoporosis', 'https://www.niams.nih.gov/health-topics/osteoporosis'], bones: ['MedlinePlus, ageing bones', 'https://medlineplus.gov/ency/article/004015.htm'], heart: ['MedlinePlus, ageing heart', 'https://medlineplus.gov/ency/article/004006.htm'], lungs: ['MedlinePlus, ageing lungs', 'https://medlineplus.gov/ency/article/004011.htm'], nerves: ['MedlinePlus, ageing nervous system', 'https://medlineplus.gov/ency/article/004023.htm'], kidney: ['MedlinePlus, ageing kidneys', 'https://medlineplus.gov/ency/article/004010.htm'],
  organs: ['MedlinePlus, ageing organs', 'https://medlineplus.gov/ency/article/004012.htm'], birth: ['University of British Columbia, heart at birth', 'https://learn.pediatrics.ubc.ca/body-systems/cardiology/normal-cardiac-physiology-transition-from-fetal-to-neonatal'], ductus: ['StatPearls, ductus arteriosus', 'https://www.ncbi.nlm.nih.gov/books/NBK430758/'], brain: ['University of Saskatchewan, brain development', 'https://openpress.usask.ca/lifespandevelopment/?p=251'], alveoli: ['Lung growth study, 2012', 'https://boris.unibe.ch/7381/1/Narayanan%20AmJRespirCritCareMed%202012.pdf']
};

/* What to show for each model and group. show: what the 3D view points at.
   {bones: test on the part name}, {plates: 1}, {weak: id}, {spot: [x, y, z], label} for places without their own part, age: move the child slider. */
export const TOPICS = {
  skeleton: {
    child: { intro: 'The ends of long bones, the wrist and the kneecap start as cartilage and turn to bone over years.', topics: [
      { t: 'Growth plates', d: 'A thin layer of cartilage near each end of a long bone makes new bone, so the bone gets longer. It shows as a gap on an X-ray and closes in the teens.', why: 'It is weaker than the ligaments around it. A twist that sprains an adult’s ankle can break a child’s growth plate.', show: { plates: 1 }, age: 10, src: [S.salter, S.plates] },
      { t: 'The wrist fills in', d: 'A newborn’s wrist is all cartilage. The capitate and hamate show within months. The pisiform comes last, at about 10.', why: 'Doctors compare a hand X-ray with an atlas to see how far a child’s bones have grown.', show: { bones: /^Right (capitate|hamate|lunate|scaphoid|trape|triq|pisi)/ }, age: 4, src: [S.wrist] },
      { t: 'The elbow, in order', d: 'Six centres appear in a set order: capitellum, radial head, inner epicondyle, trochlea, olecranon, outer epicondyle. Roughly at 1, 3, 5, 7, 9 and 11 years.', why: 'A centre in the wrong place, or missing from the order, can be a broken piece.', show: { bones: /^Right (humerus|radius|ulna)/, near: [210, -15, 1118], size: 95 }, age: 7, src: [S.elbow] },
      { t: 'The kneecap comes late', d: 'It starts as cartilage. Bone usually shows between 3 and 6 years.', why: 'A toddler’s knee X-ray with no kneecap is normal.', show: { bones: /patella/ }, age: 3, src: [S.patella] },
      { t: 'The soft spot', d: 'The skull bones of a baby have gaps between them. The largest, on top, closes at about 14 months. It is still open in 4 of 100 at two years.', why: 'The gaps let the head pass through birth and the brain grow.', show: { bones: /Frontal|parietal|Occipital|temporal bone/, view: 'top' }, age: .3, src: [S.soft] },
      { t: 'Bones that bend', d: 'A child’s bone is more flexible, and its outer skin, the periosteum, is thicker and stronger.', why: 'It can bend, buckle, or crack on one side only. That is a greenstick fracture.', show: { bones: /(radius|ulna)$/ }, age: 6, src: [S.green] }
    ] },
    adult: { intro: 'The growth plates have closed. Bone keeps being taken away and rebuilt for life, and what you do changes the balance.', topics: [
      { t: 'The last bone to finish', d: 'The inner end of the collarbone joins at about 25, after every other long bone.', why: 'A gap there on a young adult’s X-ray can be normal.', show: { bones: /clavicle/ }, src: [S.girdle, S.plates] },
      { t: 'Strongest bones', d: 'Bone mass reaches its peak in early adult life. Sources place it between the early twenties and about 30.', why: 'The more bone there is at the peak, the more is left in old age.', show: { bones: /femur|tibia|L\d vertebra|hip bone/ }, src: [S.niams] },
      { t: 'What makes bone stronger', d: 'Weight-bearing exercise, enough calcium and vitamin D.', why: 'Bone builds up where it is loaded, and calcium is what it is made of.', show: { bones: /femur|tibia|L\d vertebra|calcaneus/ }, src: [S.niams] },
      { t: 'What makes it weaker', d: 'Smoking, heavy drinking, long bed rest, low body weight, and some medicines such as long-term steroids.', why: 'They slow new bone or speed up its loss. Family history also matters.', show: { bones: /L\d vertebra|femur|radius/ }, src: [S.niams] }
    ] },
    older: { intro: 'Bone is lost faster than it is made. The orange areas are where weak bones break most often.', topics: [
      { t: 'Hip', d: 'The neck of the femur carries the body’s weight at an angle. When it is thin, a fall from standing height can break it.', why: 'Poor balance, weak muscles, poor sight and some medicines make falls more likely.', show: { weak: 'hip' }, src: [S.niams] },
      { t: 'Wrist', d: 'The lower end of the radius breaks when a hand is put out to stop a fall.', why: 'It can be the first sign that the bones have become thin.', show: { weak: 'wrist' }, src: [S.niams] },
      { t: 'Spine', d: 'Vertebrae lose mineral and get thinner. Some collapse at the front, often without a fall.', why: 'The back bends forward and the person gets shorter. The discs also lose fluid and thin.', show: { weak: 'spine', view: 'right' }, src: [S.bones, S.niams] },
      { t: 'Shoulder', d: 'The humerus breaks just below its head, usually after a fall on the arm.', why: 'The bone here is mostly spongy, and that kind thins early.', show: { weak: 'shoulder' }, src: [S.niams] },
      { t: 'What speeds up bone loss', d: 'Menopause, little movement, low calcium and vitamin D, smoking, and some medicines.', why: 'Oestrogen protects bone. Loss is quickest in the first years after menopause.', show: { bones: /vertebra|femur|hip bone/ }, src: [S.niams, S.bones] }
    ] }
  },
  heart: {
    child: { intro: 'All four chambers are there at birth, but the path of the blood changes with the first breaths.', topics: [
      { t: 'The opening between the atria', d: 'Before birth, blood skips the lungs through the foramen ovale. It starts to close within minutes of birth and seals over months.', why: 'Breathing raises the pressure on the left side, which pushes the flap shut. In some people it never seals fully.', show: { spot: [0, 111, 1236], label: 'Foramen ovale', bones: /avity of (left|right) atrium/ }, age: 0, src: [S.birth] },
      { t: 'The extra vessel', d: 'The ductus arteriosus joins the lung artery to the aorta before birth. It stops working in 12 to 24 hours and seals in 2 to 3 weeks.', why: 'It can stay open longer in babies born early.', show: { spot: 'ductus', label: 'Ductus arteriosus', bones: /Arch of aorta|Left pulmonary artery|Pulmonary arterial/ }, age: 0, src: [S.ductus] },
      { t: 'A faster beat', d: 'A newborn’s heart beats about 120 to 160 times a minute. It slows down as the child grows.', why: 'A small heart moves little blood with each beat, so it beats more often.', show: { bones: /Wall of ventricle/ }, age: 0, src: [S.birth] }
    ] },
    adult: { intro: 'About the size of a fist. The left side pumps to the whole body, so its wall is thicker.', topics: [
      { t: 'Its own arteries', d: 'The coronary arteries feed the heart muscle. They start just above the aortic valve.', why: 'Smoking, high blood pressure, high cholesterol and diabetes narrow them. A blocked one causes a heart attack.', show: { bones: /oronary artery|interventricular (branch|artery)/ }, src: [S.heart] },
      { t: 'Four valves', d: 'They keep the blood moving one way. The mitral valve has two leaflets, the others three.', why: 'Their closing makes the sound of the heartbeat.', show: { bones: /valve/ }, src: [S.heart] },
      { t: 'Four chambers', d: 'The right side sends blood to the lungs. The left side sends it to the body.', why: 'Regular exercise lets the heart move more blood with each beat.', show: { bones: /^Cavity/ }, src: [S.heart] }
    ] },
    older: { intro: 'A healthy older heart does its daily work well. It has less in reserve for illness, injury or hard effort.', topics: [
      { t: 'Stiffer valves', d: 'The valves thicken and get stiffer. This often causes a soft extra sound, a murmur.', why: 'Years of opening and closing, and calcium settling in the leaflets.', show: { bones: /valve/ }, src: [S.heart] },
      { t: 'Stiffer aorta', d: 'The largest artery gets thicker, stiffer and less stretchy.', why: 'Blood pressure rises, so the heart works harder and its wall thickens.', show: { bones: /aorta/i }, src: [S.heart] },
      { t: 'A slower pacemaker', d: 'The natural pacemaker in the right atrium loses some of its cells, so the heart may beat slightly slower.', why: 'Changes in the same paths make an uneven heartbeat more common.', show: { bones: /Wall of right atrium/ }, src: [S.heart] }
    ] }
  },
  brain: {
    child: { intro: 'The brain grows faster than any other part of the body at the start of life.', topics: [
      { t: 'Early growth', d: 'About 25% of adult weight at birth, 75% at two years and 95% at six.', why: 'New links between nerve cells form quickly, and the nerve fibres get their insulating coat.', show: { bones: /gyrus|lobe|lobule/ }, age: 0, src: [S.brain] },
      { t: 'Planning comes last', d: 'The front of the brain, used for planning and self-control, keeps maturing into the twenties.', why: 'Sleep, learning, food and safety all shape how it develops.', show: { bones: /frontal gyrus|orbital/ }, age: 14, src: [S.brain] }
    ] },
    adult: { intro: 'Each area has its own work, but they always act together.', topics: [
      { t: 'Movement and touch', d: 'Two strips side by side. The front one moves the opposite side of the body and the back one feels it.', why: 'Each body part has its own place on the strip. For touch, the feet and lower legs are on the inner side, in the gap between the two halves.', show: { bones: /precentral|postcentral/ }, src: [S.osBrain, S.osSenses] },
      { t: 'Memory', d: 'The hippocampus, deep in the temporal lobe, takes part in long-term memory.', why: 'It sits beside the amygdala. Both also take part in emotion.', show: { bones: /hippocampus$/, inside: 1 }, src: [S.osBrain] },
      { t: 'Balance', d: 'The cerebellum helps keep movement and balance on track.', why: 'It compares the movement you planned with the one your body made, so an error can be corrected.', show: { bones: /cerebellum/, view: 'back' }, src: [S.osBrain] }
    ] },
    older: { intro: 'Slightly slower thinking and recall are part of normal ageing. Dementia is not.', topics: [
      { t: 'The brain shrinks a little', d: 'It loses some nerve cells and weight, and messages can pass more slowly.', why: 'High blood pressure, inactivity and poor hearing add to the loss. Moving and staying social help.', show: { bones: /frontal gyrus|hippocampus$/ }, src: [S.nerves] },
      { t: 'Fluid spaces get larger', d: 'The ventricles take up the room that the brain gives back.', why: 'This is seen on many scans of healthy older people. The 3D shape here does not change.', show: { bones: /ventricle/, inside: 1 }, src: [S.nerves] }
    ] }
  },
  organs: {
    child: { intro: 'Every organ is in place at birth. The lungs still have most of their building to do.', topics: [
      { t: 'Lungs', d: 'A newborn has less than a fifth of an adult’s air sacs. Most are added in the first years, and growth may go on into the teens.', why: 'Smoke, infections and being born early can hold it back.', show: { bones: /lung/ }, age: 1, src: [S.alveoli] },
      { t: 'Liver', d: 'It takes up much more of the belly in a baby than in an adult. The 3D shape here is a scaled adult one and does not show that.', why: 'It is the reason a baby’s belly looks round, and why the liver’s edge can often be felt.', show: { bones: /Liver/ }, age: 0, src: [] }
    ] },
    adult: { intro: 'The main organs behind the ribs. The stomach and bowel are not in this model.', topics: [
      { t: 'Lungs', d: 'Three lobes on the right and two on the left, where the heart needs room.', why: 'The left lung has a notch for the heart, so it is the smaller one.', show: { bones: /lung/ }, src: [S.osLungs] },
      { t: 'Liver and spleen', d: 'The liver makes bile, which helps digest fat. The spleen filters the blood.', why: 'The ribs protect the liver. The spleen is fragile and full of blood.', show: { bones: /Liver|Spleen/ }, src: [S.osLiver, S.osSpleen] },
      { t: 'Kidneys', d: 'They filter the blood and make urine.', why: 'At rest they receive about a quarter of all the blood the heart pumps.', show: { bones: /kidney/, view: 'back' }, src: [S.osKidney] }
    ] },
    older: { intro: 'Organs keep working well into old age, but lose spare capacity, by about 1% a year after 30.', topics: [
      { t: 'Lungs', d: 'The air sacs lose their shape, the diaphragm weakens and the ribcage gets stiffer.', why: 'Infections are harder to clear, partly because the cough reflex is weaker.', show: { bones: /lung/ }, src: [S.lungs, S.organs] },
      { t: 'Kidneys and bladder', d: 'The kidneys have fewer filters. The bladder is less stretchy and holds less.', why: 'Medicines leave the body more slowly, so doses may need to change.', show: { bones: /kidney|bladder/, view: 'back' }, src: [S.kidney, S.organs] }
    ] }
  }
};
export const GROUPS = { child: { name: 'Child', age: 6 }, adult: { name: 'Adult', age: 30 }, older: { name: 'Elderly', age: 75 } };
