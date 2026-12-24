// What each part is, what it joins and what to know about it. Written in our own words from the pages named in src,
// which were read on 24 December 2026. A part without a checked fact gets only its region, never a guess.
const O = (page, t) => [`OpenStax Anatomy, ${t}`, `https://openstax.org/books/anatomy-and-physiology-2e/pages/${page}`], A = (page, t) => [`AAOS, ${t}`, `https://orthoinfo.aaos.org/en/diseases--conditions/${page}/`];
export const SRC = {
  skull: O('7-2-the-skull', 'skull'), spine: O('7-3-the-vertebral-column', 'spine'), chest: O('7-4-the-thoracic-cage', 'chest'), baby: O('7-5-embryonic-development-of-the-axial-skeleton', 'skull growth'), girdle: O('8-1-the-pectoral-girdle', 'shoulder'), arm: O('8-2-bones-of-the-upper-limb', 'arm'), pelvis: O('8-3-the-pelvic-girdle-and-pelvis', 'pelvis'), leg: O('8-4-bones-of-the-lower-limb', 'leg'),
  heart: O('19-1-heart-anatomy', 'heart'), brain: O('13-2-the-central-nervous-system', 'brain'), senses: O('14-2-central-processing', 'senses'), lungs: O('22-2-the-lungs', 'lungs'), airway: O('22-1-organs-and-structures-of-the-respiratory-system', 'airways'), liver: O('23-6-accessory-organs-in-digestion-the-liver-pancreas-and-gallbladder', 'liver'), spleen: O('21-1-anatomy-of-the-lymphatic-and-immune-systems', 'spleen'), kidney: O('25-3-gross-anatomy-of-the-kidney', 'kidney'), bladder: O('25-2-gross-anatomy-of-urine-transport', 'bladder'), teeth: O('23-3-the-mouth-pharynx-and-esophagus', 'teeth'),
  hip: A('hip-fractures', 'hip fractures'), wrist: A('distal-radius-fractures-broken-wrist', 'broken wrist'), scaphoid: A('scaphoid-fracture-of-the-wrist', 'scaphoid fracture'), collar: A('clavicle-fracture-broken-collarbone', 'broken collarbone'), forefoot: A('toe-and-forefoot-fractures', 'forefoot fractures'), heel: A('calcaneus-heel-bone-fractures', 'heel fractures')
};
const S = SRC, B = 'If it breaks', K = 'Good to know', Y = 'With age';

/* [test on the part name, what it is, what it joins, label, extra, sources]. The first match is used. */
const FACTS = [
  // skull and face
  [/^Frontal bone/, 'The forehead, and the upper edge of both eye sockets.', 'The two parietal bones behind it.', Y, 'A baby’s frontal bone starts as two halves, which join in early childhood.', [S.skull, S.baby]],
  [/parietal bone/, 'The upper side and top of the skull. There is one on each side.', 'Its twin along the top, the frontal bone in front, the temporal bone below and the occipital bone behind.', B, 'A strong blow most often leaves a straight crack, a linear fracture, that spreads from the point of impact.', [S.skull]],
  [/temporal bone/, 'The lower side of the skull. The middle and inner ear sit inside it.', 'The lower jaw, at the joint in front of the ear, and the cheekbone.', K, 'The bump you can feel just behind your earlobe is part of it, the mastoid process.', [S.skull]],
  [/^Occipital bone/, 'The back and the rear base of the skull.', 'The first neck vertebra, C1, below it.', K, 'The spinal cord leaves the skull through its large opening, the foramen magnum.', [S.skull, S.spine]],
  [/^Sphenoid/, 'A single, complex bone in the middle of the skull. It forms much of the base.', 'Most of the other bones around the brain.', K, 'A small hollow in it holds the pituitary gland, which is about the size of a pea.', [S.skull]],
  [/^Ethmoid/, 'It forms the roof of the nose and the upper part of the wall between the nostrils.', 'The frontal bone and the vomer.', K, 'The nerves of smell pass through its many tiny holes to reach the brain.', [S.skull]],
  [/maxilla/, 'The upper jaw. It holds the upper teeth and forms most of the hard palate.', 'Its twin in the middle, and the floor of the eye socket.', Y, 'It is small in a newborn, because it has no teeth yet.', [S.skull, S.baby]],
  [/^Mandible/, 'The lower jaw. It holds the lower teeth.', 'The temporal bones, just in front of the ears.', K, 'It is the only bone of the skull that moves. It starts as two halves, which join in early childhood.', [S.skull, S.baby]],
  [/zygomatic/, 'The cheekbone.', 'The temporal bone. Together they form the arch at the side of the face.', K, 'One of the main muscles for biting starts from that arch.', [S.skull]],
  [/nasal bone/, 'One of two small bones that form the bridge of the nose.', 'Its twin beside it.', K, 'The rest of the nose you can feel is cartilage, so it does not show as bone.', [S.skull, S.airway]],
  [/lacrimal/, 'A small, rectangular bone in the inner wall of the eye socket.', 'The bones around the inner corner of the eye.', K, 'Tears drain through a canal that starts here and leads into the nose.', [S.skull]],
  [/palatine/, 'It forms the back quarter of the hard palate.', 'The upper jaw in front of it.', K, 'It also forms small parts of the nose wall and the eye socket.', [S.skull]],
  [/^Vomer/, 'A thin bone that forms the lower part of the wall between the nostrils.', 'The ethmoid above it.', '', '', [S.skull]],
  [/nasal concha/, 'A curled bone that sticks out from the side wall of the nose.', 'The side wall of the nose.', K, 'There are three such ridges on each side. This is the largest, and the only one that is a bone of its own.', [S.skull]],
  [/^Hyoid/, 'A small bone in the neck.', 'No other bone. Muscles and ligaments hold it in place.', '', '', [S.skull]],
  [/incisor/, 'A sharp front tooth, used to bite into food.', '', K, 'Enamel, its outer layer, is the hardest substance in the body.', [S.teeth]],
  [/canine/, 'A pointed tooth beside the incisors, used to tear food.', '', K, 'Enamel, its outer layer, is the hardest substance in the body.', [S.teeth]],
  [/premolar/, 'A flatter tooth with two rounded points, used to mash food.', '', K, 'An adult has eight of these.', [S.teeth]],
  [/molar/, 'A broad back tooth, used to crush and grind food.', '', K, 'Enamel, its outer layer, is the hardest substance in the body.', [S.teeth]],
  // spine and chest
  [/^C1 /, 'The first neck vertebra. It carries the skull.', 'The occipital bone above and C2 below.', K, 'It is called the atlas.', [S.spine]],
  [/^C2 /, 'The second neck vertebra, called the axis. The head turns left and right around it.', 'C1 above and C3 below.', K, 'A peg of bone, the dens, points up from it and is held against C1 by a ligament.', [S.spine]],
  [/^C\d /, 'A neck vertebra. There are seven.', 'Its neighbours, through a disc and small joints at the back.', K, 'Neck vertebrae are the smallest, because they carry the least weight. Almost all mammals have seven.', [S.spine]],
  [/^T\d+ /, 'A chest vertebra. There are twelve, and each carries a pair of ribs.', 'Its neighbours, through a disc and small joints, and its ribs.', Y, 'With osteoporosis the front can slowly collapse, and the upper back curves forward.', [S.spine]],
  [/^L\d /, 'A lower back vertebra. There are five.', 'Its neighbours, through a disc and small joints at the back.', K, 'These have the largest and thickest bodies, because they carry the most weight.', [S.spine]],
  [/^Sacrum/, 'Five vertebrae grown together at the base of the spine.', 'L5 above and a hip bone on each side.', Y, 'Its parts start to join at about 20 and finish only in middle age.', [S.spine, S.pelvis]],
  [/^Manubrium/, 'The wide upper part of the breastbone.', 'Both collarbones and the first ribs.', '', '', [S.chest]],
  [/^Body of the sternum/, 'The long middle part of the breastbone.', 'The ribs, through their cartilages.', K, 'It starts as two strips of cartilage that join in the middle before they turn to bone.', [S.chest, S.baby]],
  [/^Xiphoid/, 'The small lower tip of the breastbone.', 'The body of the breastbone above it.', Y, 'It is cartilage early in life and slowly turns to bone from middle age.', [S.chest]],
  [/rib (11|12)$/, 'A floating rib. Its front end is free.', 'Only the spine, at the back.', K, 'The last two pairs are the only ribs that do not reach the breastbone, even through cartilage.', [S.chest]],
  [/rib (8|9|10)$/, 'A false rib. It reaches the breastbone only through the cartilage of the rib above.', 'The spine at the back.', K, 'Together the ribs guard the heart and lungs.', [S.chest]],
  [/rib \d$/, 'A true rib. Its own cartilage reaches the breastbone.', 'The spine at the back and the breastbone in front.', K, 'Together the ribs guard the heart and lungs.', [S.chest]],
  [/costal cartilage/, 'The bendable end of a rib.', 'The rib and the breastbone.', K, 'It is cartilage, not bone. That is why it disappears in the X-ray lens.', [S.chest]],
  // shoulder and arm
  [/clavicle/, 'The collarbone, an S-shaped strut that holds the shoulder out to the side.', 'The breastbone and the shoulder blade.', B, 'It is the most often broken bone in the body. Most breaks are in the middle, after a fall on the shoulder or an outstretched arm.', [S.girdle, S.collar]],
  [/scapula/, 'The shoulder blade, a flat triangle behind the ribs.', 'The collarbone and the humerus. It does not touch the ribs.', K, 'Its socket for the arm is shallow. That lets the arm move widely, and is why shoulders slip out.', [S.girdle, O('9-6-anatomy-of-selected-synovial-joints', 'joints')]],
  [/humerus/, 'The only bone of the upper arm.', 'The shoulder blade above, the radius and ulna at the elbow.', B, 'A common place is the surgical neck, just below the head. A fall can drive the lower piece into the upper one.', [S.arm]],
  [/radius$/, 'The forearm bone on the thumb side.', 'The humerus and ulna at the elbow, the scaphoid and lunate at the wrist.', B, 'Its lower end breaks when you fall on an outstretched hand. Over 60, a fall from standing height is often enough.', [S.arm, S.wrist]],
  [/ulna$/, 'The forearm bone on the little finger side.', 'The humerus, in a C-shaped notch, and the radius.', K, 'Its top end is the bony tip of your elbow, the olecranon.', [S.arm]],
  [/scaphoid/, 'A boat-shaped wrist bone at the base of the thumb.', 'The radius, the lunate and the bones toward the thumb.', B, 'It heals slowly. Blood enters at the end near the thumb, so a break can cut off the other end and part of the bone can die.', [S.arm, S.scaphoid]],
  [/lunate/, 'A moon-shaped wrist bone in the middle of the first row.', 'The radius, the scaphoid and the triquetrum.', '', '', [S.arm]],
  [/triquetrum/, 'A three-cornered wrist bone on the little finger side.', 'The lunate, the pisiform and a pad of cartilage over the ulna.', '', '', [S.arm]],
  [/pisiform/, 'A pea-shaped bone on the palm side of the wrist.', 'The triquetrum behind it.', K, 'It is the bump you can feel at the base of your palm, on the little finger side.', [S.arm]],
  [/trapezium/, 'The wrist bone that carries the thumb.', 'The thumb metacarpal, the scaphoid and the trapezoid.', K, 'With the scaphoid, it holds one end of the band that covers the carpal tunnel.', [S.arm]],
  [/trapezoid/, 'A small wrist bone in the second row, between the trapezium and the capitate.', 'The metacarpal of the index finger.', '', '', [S.arm]],
  [/capitate/, 'The “head-shaped” wrist bone in the middle of the second row.', 'The metacarpals in front, the lunate and scaphoid behind.', '', '', [S.arm]],
  [/hamate/, 'A wrist bone with a hook on the palm side.', 'The metacarpals of the ring and little fingers.', K, 'With the pisiform, it holds one end of the band that covers the carpal tunnel.', [S.arm]],
  [/1st metacarpal/, 'The palm bone of the thumb.', 'The trapezium and the first bone of the thumb.', K, 'It is not tied to the palm bone beside it, so the thumb can reach across to the other fingers.', [S.arm]],
  [/metacarpal/, 'One of the five long bones of the palm.', 'A wrist bone at one end and a finger bone at the knuckle.', '', '', [S.arm]],
  [/phalanx of the (right|left) thumb/, 'A bone of the thumb.', 'The next bone of the thumb.', K, 'The thumb has two bones. Every other finger has three.', [S.arm]],
  [/phalanx of the (right|left) (index|middle|ring|little) finger/, 'A finger bone. Each finger has three: proximal, middle and distal.', 'The next bone of the finger.', K, 'One hand has 14 finger bones, counting the thumb.', [S.arm]],
  // pelvis and leg
  [/hip bone/, 'One half of the pelvis. It carries the body’s weight from the spine to the leg.', 'The sacrum, the femur and the other hip bone.', Y, 'It starts as three bones, the ilium, ischium and pubis, which join in the late teens.', [S.pelvis]],
  [/femur/, 'The thigh bone, the longest and strongest bone in the body. It makes up about a quarter of your height.', 'The hip bone, the tibia and the kneecap.', B, 'In people over 65 it usually breaks near the hip after a fall, because osteoporosis has weakened it.', [S.leg, S.hip]],
  [/patella/, 'The kneecap. It sits inside the tendon of the large thigh muscle.', 'Only the femur.', K, 'It holds the tendon away from the joint, which gives the muscle more leverage.', [S.leg]],
  [/tibia/, 'The shin bone. It carries the weight between knee and ankle, and is the second longest bone.', 'The femur, the fibula and the talus.', K, 'The bump on the inside of your ankle is its lower end.', [S.leg]],
  [/fibula/, 'The thin outer bone of the lower leg. It does not carry weight.', 'The tibia and the talus.', K, 'The bump on the outside of your ankle is its lower end.', [S.leg]],
  [/talus/, 'The ankle bone. It passes the body’s weight from the shin to the heel.', 'The tibia, the fibula, the heel bone and the navicular.', '', '', [S.leg]],
  [/calcaneus/, 'The heel bone, the largest bone of the foot.', 'The talus above and the cuboid in front.', B, 'It is usually crushed by a fall from a height or a car crash.', [S.leg, S.heel]],
  [/navicular/, 'A foot bone on the inner side, in front of the talus.', 'The talus behind and the three cuneiforms in front.', '', '', [S.leg]],
  [/cuboid/, 'A foot bone on the outer side.', 'The heel bone behind and two metatarsals in front.', K, 'A groove underneath guides the tendon of a leg muscle.', [S.leg]],
  [/cuneiform/, 'One of three wedge-shaped bones in the middle of the foot.', 'The navicular behind and a metatarsal in front.', '', '', [S.leg]],
  [/1st metatarsal/, 'The long bone behind the big toe. It is shorter and thicker than the others.', 'The medial cuneiform and the big toe.', '', '', [S.leg]],
  [/metatarsal/, 'One of five long bones in the middle of the foot.', 'A tarsal bone behind and a toe in front.', B, 'Running and other repeated impact can cause a stress fracture. It may not show on the first X-ray.', [S.leg, S.forefoot]],
  [/phalanx of the (right|left) big toe/, 'A bone of the big toe.', 'The next bone of the toe.', K, 'The big toe has two bones. The other toes have three.', [S.leg]],
  [/toe$/, 'A toe bone.', 'The next bone of the toe.', K, 'One foot has 14 toe bones.', [S.leg]],
  [/sesamoid/, 'A small bone inside a tendon.', 'The bone it glides on.', K, 'It keeps the tendon from rubbing against the joint. The kneecap is the largest of this kind.', [S.leg]],
  // heart
  [/avity of right atrium/, 'The blood inside the right atrium, the chamber that collects blood from the body.', 'The two venae cavae bring blood in. It leaves to the right ventricle.', '', '', [S.heart]],
  [/avity of left atrium/, 'The blood inside the left atrium, the chamber that collects blood from the lungs.', 'The pulmonary veins bring blood in. It leaves to the left ventricle.', '', '', [S.heart]],
  [/avity of right ventricle/, 'The blood inside the right ventricle, the chamber that pumps to the lungs.', 'It fills from the right atrium and empties into the pulmonary trunk.', '', '', [S.heart]],
  [/avity of left ventricle/, 'The blood inside the left ventricle, the chamber that pumps to the whole body.', 'It fills from the left atrium and empties into the aorta.', '', '', [S.heart]],
  [/Wall of right atrium/, 'The muscle of the right atrium. It pushes blood into the right ventricle.', 'The venae cavae and the coronary sinus open into it.', '', '', [S.heart]],
  [/Wall of left atrium/, 'The muscle of the left atrium. It pushes blood into the left ventricle.', 'The pulmonary veins open into it.', '', '', [S.heart]],
  [/Wall of ventricle/, 'The muscle of both ventricles, the pumps of the heart.', 'The atria above, the aorta and the pulmonary trunk.', K, 'Both sides pump the same amount of blood. The left wall is much thicker, because it has to push blood around the whole body.', [S.heart]],
  [/tricuspid/, 'A flap of the tricuspid valve, between the right atrium and right ventricle.', 'Thin cords tie it to the papillary muscles.', K, 'It stops blood from flowing back when the ventricle squeezes.', [S.heart]],
  [/mitral/, 'A flap of the mitral valve, between the left atrium and left ventricle.', 'Thin cords tie it to the papillary muscles.', K, 'It has two flaps, so it is also called the bicuspid valve.', [S.heart]],
  [/pulmonary valve/, 'A flap of the pulmonary valve, at the exit of the right ventricle.', 'The base of the pulmonary trunk.', K, 'It stops blood from flowing back into the heart.', [S.heart]],
  [/aortic valve/, 'A flap of the aortic valve, at the exit of the left ventricle.', 'The base of the aorta.', K, 'The heart’s own arteries start just above it.', [S.heart]],
  [/papillary muscle/, 'A small muscle inside a ventricle.', 'Thin cords, sometimes called heart strings, tie it to a valve.', K, 'It tightens with each beat, so the valve cannot flip back.', [S.heart]],
  [/^Trunk of anterior interventricular/, 'The main artery on the front of the heart, also called the LAD.', 'It branches from the left coronary artery.', K, 'It runs in the groove between the two ventricles.', [S.heart]],
  [/^Circumflex/, 'The artery that follows the groove around the left side of the heart.', 'It branches from the left coronary artery.', '', '', [S.heart]],
  [/^Trunk of left coronary/, 'The start of the left coronary artery. It feeds the left side of the heart and the wall between the ventricles.', 'The first part of the aorta.', '', '', [S.heart]],
  [/^Trunk of right coronary/, 'The right coronary artery, one of the two main arteries of the heart muscle.', 'The first part of the aorta.', '', '', [S.heart]],
  [/coronary artery|interventricular artery/, 'A branch of the coronary arteries, which feed the heart muscle.', 'A larger coronary artery.', '', '', [S.heart]],
  [/^Coronary sinus/, 'The large vein at the back of the heart. It collects used blood from the heart muscle.', 'It empties into the right atrium.', '', '', [S.heart]],
  [/^Anterior interventricular vein|^Posterior vein/, 'A vein that drains the heart muscle.', 'It leads toward the coronary sinus.', '', '', [S.heart]],
  [/aorta/i, 'The largest artery of the body. It carries blood from the left ventricle.', 'The left ventricle. Its branches reach the whole body.', K, 'Its first branches feed the heart itself.', [S.heart]],
  [/pulmonary vein/, 'A vein that brings blood from a lung.', 'The left atrium.', K, 'After birth, the pulmonary veins are the only veins that carry blood rich in oxygen.', [S.heart]],
  [/ulmonary arter/, 'It carries blood low in oxygen to the lungs.', 'The right ventricle and the lungs.', K, 'After birth, these are the only arteries that carry blood low in oxygen.', [S.heart]],
  [/vena cava/, 'The large vein from the head, neck, arms and chest.', 'The right atrium.', '', '', [S.heart]],
  // brain
  [/precentral gyrus/, 'The strip that sends commands to move, the primary motor cortex.', 'It lies in the frontal lobe, just in front of the central groove.', '', '', [S.brain]],
  [/postcentral gyrus/, 'The strip that receives touch from the body.', 'It lies in the parietal lobe, just behind the central groove.', '', '', [S.brain]],
  [/inferior frontal gyrus/, 'The lower fold of the frontal lobe.', '', K, 'Broca’s area, which produces speech, is in the frontal lobe. In most people it is only on the left.', [S.brain]],
  [/frontal gyrus|orbital gyrus/, 'A fold of the frontal lobe.', '', K, 'The front of this lobe takes part in personality, short-term memory and awareness.', [S.brain]],
  [/superior temporal gyrus/, 'The top fold of the temporal lobe. Hearing reaches the brain’s surface here.', '', '', '', [S.brain]],
  [/temporal gyrus|fusiform/, 'A fold of the temporal lobe.', '', K, 'This lobe is linked with hearing and memory.', [S.brain]],
  [/occipital lobe/, 'The back of the brain, where sight is processed first.', '', '', '', [S.brain]],
  [/angular gyrus|parietal lobule|supramarginal/, 'A part of the parietal lobe.', '', K, 'This lobe handles sensations from the body.', [S.brain]],
  [/hippocampus|amygdala/, 'A deep part of the temporal lobe. It takes part in long-term memory and emotion.', '', '', '', [S.brain]],
  [/caudate|putamen|globus/, 'Part of the basal ganglia, deep in the brain. They help plan movement and hold back movement you do not want.', 'The surface of the brain and the thalamus.', '', '', [S.brain]],
  [/^(Left|Right) thalamus/, 'The relay station deep in the brain.', 'The surface of the brain, the brainstem and the spinal cord.', K, 'All senses except smell pass through it.', [S.brain]],
  [/ypothalamus/, 'A small area that keeps the body in balance.', 'The pituitary gland below it.', K, 'It controls the pituitary gland and the automatic part of the nervous system.', [S.brain]],
  [/^Pituitary/, 'A pea-sized hormone gland under the brain.', 'The hypothalamus above it. It sits in a hollow of the sphenoid bone.', K, 'If it grows, it can press on the optic chiasm and disturb sight.', [S.brain, S.skull, S.senses]],
  [/lateral geniculate/, 'The stop for sight on the way from the eyes to the back of the brain.', 'The optic tract.', '', '', [S.senses]],
  [/medial geniculate/, 'The stop for hearing on the way to the temporal lobe.', 'The inferior colliculus.', '', '', [S.senses]],
  [/^Corpus callosum/, 'The thick bridge of nerve fibres between the two halves of the brain.', 'The left and right hemisphere.', '', '', [S.brain]],
  [/superior colliculus/, 'A small bump on the midbrain. It helps turn the head and neck toward a sound.', '', '', '', [S.senses]],
  [/inferior colliculus/, 'A small bump on the midbrain that handles sound.', 'The thalamus and the superior colliculus.', '', '', [S.senses]],
  [/midbrain/, 'The top of the brainstem. It brings sight, sound and touch together.', 'The thalamus above and the pons below.', '', '', [S.brain]],
  [/pons/, 'The middle of the brainstem. It helps control breathing and heart rate.', 'It is the main link to the cerebellum.', '', '', [S.brain]],
  [/medulla oblongata/, 'The bottom of the brainstem. It helps control breathing and heart rate.', 'The pons above and the spinal cord below.', '', '', [S.brain]],
  [/cerebellum/, 'The part at the back, below the main brain. It compares the movement you planned with the one you made.', 'The brainstem, mainly through the pons.', '', '', [S.brain]],
  [/^Optic chiasm/, 'The crossing of the two optic nerves.', 'The optic nerves in front and the optic tracts behind.', K, 'Fibres from the inner half of each retina change sides here.', [S.senses]],
  [/optic nerve/, 'It carries sight from the eye to the crossing.', 'The eye and the optic chiasm.', '', '', [S.senses]],
  [/optic tract/, 'It carries sight from the crossing into the brain.', 'The optic chiasm and the thalamus.', '', '', [S.senses]],
  // organs
  [/lung,/, 'A lobe of the lung. The right lung has three lobes and the left has two.', 'The airways that branch from the windpipe.', K, 'The left lung has a notch that leaves room for the heart.', [S.lungs]],
  [/^Trachea/, 'The windpipe.', 'The voice box above and the lungs below.', K, 'When you swallow, a flap of cartilage closes the way into it.', [S.airway]],
  [/^Liver/, 'The largest gland in the body, about three pounds or 1.4 kg in an adult.', 'It lies under the diaphragm, on the right, behind the ribs.', K, 'It makes bile, which helps digest fat.', [S.liver]],
  [/^Spleen/, 'The filter of the blood. It removes microbes and dying red blood cells.', 'It is attached to the stomach.', K, 'It is fragile and full of blood.', [S.spleen]],
  [/kidney/, 'It filters the blood and makes urine. It is about as big as your fist.', 'It lies beside the spine, at the back.', K, 'The right one sits a little lower, because the liver takes up room.', [S.kidney]],
  [/bladder/, 'It collects urine from both kidneys.', 'A ureter from each kidney, and the urethra below.', K, 'You start to feel the need to go at about 150 mL. It can hold 500 to 600 mL.', [S.bladder]],
  [/^Heart/, 'The pump of the body, about as big as a fist.', 'The aorta, the pulmonary trunk and the large veins.', K, 'Open the Heart model to see inside.', [S.heart]]
];
/** Facts about a part by its name, or null. */
export function partFacts(name) { const f = FACTS.find((x) => x[0].test(name)); return f ? { is: f[1], joins: f[2], label: f[3], more: f[4], src: f[5] } : null; }

const ORD = { 1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'little' };
/** A short name for a label on the model, with the everyday word where there is one. */
export function shortName(name) {
  let s = name.replace(/^(Left|Right) half of the /, '').replace(/^(Left|Right) /, '').replace(/ of the (left|right) (.*)$/i, (_, a, b) => `, ${b}`).replace(/^(Upper|Lower) (left|right) /, '').replace(/ vertebra( \(.*)?$/, '').replace(/ of forebrain$/, '');
  s = s.replace(/^Trunk of anterior interventricular.*/, 'LAD artery').replace(/^Trunk of (left|right) coronary artery/, (_, a) => `${a === 'left' ? 'Left' : 'Right'} coronary artery`).replace(/^Circumflex.*/, 'Circumflex artery').replace(/^.*(septal|conus|diagonal|marginal|ventricular|anterior) branch.*$/i, 'Coronary branch').replace(/^Septal branch.*|^Posterior interventricular branch.*/, 'Coronary branch').replace(/^(\w+ )*(cusp|leaflet) of (\w+) valve$/, (_, a, b, v) => `${v[0].toUpperCase()}${v.slice(1)} valve`).replace(/^.*papillary muscle.*$/, 'Papillary muscle').replace(/^Pulmonary arterial trunk/, 'Pulmonary trunk');
  s = s.replace(/^(Anterior|Posterior) part of (left|right) superior temporal gyrus$/, (_, a) => `Superior temporal gyrus, ${a === 'Anterior' ? 'front' : 'back'}`);
  const m = s.match(/^(.*?) \((.*)\)$/), t = m ? { main: m[1], also: m[2] } : { main: s, also: '' }; t.main = t.main[0].toUpperCase() + t.main.slice(1); return t;
}
/** Parts of one kind share a class, so the whole body shows one name for the ribs, not twelve. */
export const kindOf = (name) => { const s = shortName(name).main; return /^[CTL]\d+$/.test(s) ? s[0] + ' vertebra' : s.replace(/^\d(st|nd|rd|th) /, '').replace(/ \d+$/, '').replace(/phalanx, .*(finger|thumb)$/, 'phalanx finger').replace(/phalanx, .*toe$/, 'phalanx toe').replace(/^(Proximal|Middle|Distal) phalanx/, 'phalanx').replace(/^(Central|Lateral|First|Second) (incisor|premolar|molar)/, '$2'); };
