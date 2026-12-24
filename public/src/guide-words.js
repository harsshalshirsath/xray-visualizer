// Understands what a visitor says to the guide without any AI service: which part is meant, what to do
// with the 3D view, and which plain question is asked. No page code in here, so it can be tested in Node.

const SAME = [['shin ?bones?|shins?', 'tibia'], ['calf bones?', 'fibula'], ['thigh ?bones?', 'femur'], ['knee ?caps?', 'patella'], ['upper arm bones?', 'humerus'], ['heel bones?|heels?', 'calcaneus'], ['collar ?bones?', 'clavicle'], ['shoulder ?blades?', 'scapula'],
  ['breast ?bones?', 'sternum'], ['wind ?pipe', 'trachea'], ['cheek ?bones?', 'zygomatic'], ['tail ?bone', 'coccyx'], ['lower jaw|jaw ?bone', 'mandible'], ['upper jaw', 'maxilla'], ['pinky', 'little finger'], ['food ?pipe|esophagus', 'oesophagus'], ['first', '1st'], ['second', '2nd'], ['third', '3rd'], ['fourth', '4th'], ['fifth', '5th']].map(([a, b]) => [RegExp(`\\b(?:${a})\\b`, 'g'), b]);
const stem = (w) => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const setOf = (t) => new Set(t.split(' ').map(stem));
const FILLER = setOf('put a an the of to in on at is are was it its this that these those there here and or me my i we you your please can could would will do does did show see find highlight select point where what which who tell about explain look go take give let us want need have has get now just only hide isolate remove zoom into onto closer close view part called named bone bones side with for from again also some name');
const COMMAND = setOf('turn rotate spin tilt move zoom reset stop start open back front up down top above below under behind around whole everything other all out in away more bigger smaller label inside apart together spread explode pull break fracture view camera slowly bit');
export const plain = (t) => { t = ` ${String(t).toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ')} `; for (const [r, b] of SAME) t = t.replace(r, b); return t.trim().replace(/ +/g, ' '); };
const words = (t) => plain(t).split(' ').filter(Boolean).map(stem);
const core = (t) => words(t).filter((w) => !FILLER.has(w));

// The part that is meant, or null. parts: [{ id, name, also?, side? }]. Without a side, the chosen side wins, then the right one.
export function findPart(text, parts, side = 'right') {
  const said = words(text), all = new Set(said), want = core(text).filter((w) => !COMMAND.has(w)); let best = null, top = 0;
  const wantSide = all.has('left') ? 'left' : all.has('right') ? 'right' : null;
  for (const p of parts) for (const alias of [p.name.replace(/ *\(.*?\)/g, ''), ...[...p.name.matchAll(/\((.*?)\)/g)].map((m) => m[1]), p.also].filter(Boolean)) {
    const has = core(alias), own = has.filter((w) => w !== 'left' && w !== 'right'), at = /\bleft\b/i.test(p.name) ? 'left' : /\bright\b/i.test(p.name) ? 'right' : null; if (!own.length) continue;
    if (wantSide && at && at !== wantSide) continue;
    const ask = want.filter((w) => w !== 'left' && w !== 'right'); let score = 0;
    if (own.every((w) => all.has(w))) score = 10 * own.length;                                            // the whole name was said
    else if (ask.length && ask.every((w) => own.includes(w))) score = 10 * ask.length - own.length * 0.3 - 3; // only some of its words were said
    if (!score) continue; score += at ? (at === (wantSide ?? side) ? 1 : 0) : 0.5; if (score > top) { top = score; best = p; }
  }
  return best;
}

const PLACES = [[/\b(brain mri|mri)\b/, 'brain-mri'], [/\bbrain\b/, 'brain'], [/\b(heart ct|great vessels)\b/, 'heart-ct'], [/\bheart\b/, 'heart'], [/\b(teeth|tooth|dental|jaws)\b/, 'teeth'], [/\b(spine|backbone)\b/, 'spine'], [/\b(head|skull)\b/, 'head'], [/\b(chest|ribs|lungs)\b/, 'chest'], [/\b(whole body|full body|skeleton|body)\b/, 'body'], [/\b(x ?ray|film)\b/, 'xray']];
export const placeIn = (t) => PLACES.find(([r]) => r.test(plain(t)))?.[1] ?? null;

const URGENT = /\b(cant|cannot|can not|hard to|trouble|difficulty) breath|\bchest pain\b|\bbone (is )?(sticking|coming|poking) out|\bbleeding (a lot|heavily|badly)|\b(hand|foot|arm|leg|fingers|toes) (is|are|has gone|have gone|went|turned) (cold|blue|numb|white)|\bunconscious\b|\bpassed out\b/;
const OWN = /\b(my|mine|i have|ive|i broke|i fell|i am|im|should i|can i|do i)\b.*\b(pain|hurt|hurts|broke|broken|fracture|swollen|swelling|medicine|tablet|painkiller|surgery|operation|cast|plaster|splint|walk|run|play|drive|work|doctor|hospital|injury|injured|x ?ray|heal|remove|stop taking)\b/;

// { acts: [{ act, part?, to? }], ask, part, sure, find }. sure: nothing else was said, so no AI is needed to understand it.
// find: a part was asked for that is not in this view.
export function understand(text, parts = [], side) {
  text = String(text).replace(/\ba (little|bit)\b/gi, ' '); const t = plain(text), acts = [], has = (r) => r.test(t); let ask = null, part = findPart(text, parts, side);
  if (has(URGENT)) return { acts, ask: 'urgent', part: null, sure: true };
  if (has(OWN) && !has(/\b(this|the) (film|x ?ray|picture|sample)\b/)) return { acts, ask: 'own', part: null, sure: true };
  if (has(/^(stop|quiet|be quiet|silence|shut up|stop talking|ok stop|pause)( please)?$/)) return { acts: [{ act: 'hush' }], ask: null, part: null, sure: true };
  if (has(/\b(thats|that is|this is|you are|youre|its|it is) (wrong|incorrect|not right|not correct|not true)\b|^(wrong|correction)\b|^remember (that|this)\b|^you (missed|(got|read|guessed) (it|this|that) wrong|were wrong)\b/)) return { acts, ask: 'correct', part: null, sure: true };
  if (has(/\byou (have |were |are )?((guessed|got|marked|found|read)( it| this| that| the break| the fracture)? )?(right|correct|correctly)\b|^youre (right|correct)\b|^(this|the|that) reading (is|was) (right|correct)\b/) && !has(/^(are|were|is|how|why|what|did|do|can)\b/)) return { acts, ask: 'confirm', part: null, sure: true };

  const turn = has(/\b(turn|rotate|spin|tilt|move)\b/), dir = /\b(left|right|up|down)\b/.exec(t)?.[1];
  if (has(/\bstop (spinning|turning|rotating|moving)\b/)) acts.push({ act: 'spin', to: 'off' });
  else if (turn && dir && !part) acts.push({ act: 'turn', to: dir });
  else if (has(/\b(spin|keep turning|keep rotating|(turn|rotate) (it |this |around|slowly)*$)/) || (turn && has(/\baround\b/))) acts.push({ act: 'spin', to: 'on' });
  if (has(/\b(zoom out|further away|farther away|move away|smaller)\b/)) acts.push({ act: 'zoom', to: 'out' });
  else if (has(/\b(zoom|closer|bigger|enlarge)\b/) && !part && !has(/\b(break|fracture)\b/)) acts.push({ act: 'zoom', to: 'in' });
  if (has(/\b(reset|start over|start again|normal view)\b/)) acts.push({ act: 'reset' });
  const view = has(/\b(from|the|other|view|see|look|show)\b/) && !turn && !has(/\bopen\b/) && !part;
  if (view && has(/\b(from (the )?(back|behind)|(the )?back view|back side|other side|show (me )?the back)\b/)) acts.push({ act: 'view', to: 'back' });
  else if (view && has(/\b(from (the )?front|front view|as (the )?x ?ray)\b/)) acts.push({ act: 'view', to: 'front' });
  else if (view && has(/\bfrom (the )?left( side)?\b/)) acts.push({ act: 'view', to: 'left' });
  else if (view && has(/\bfrom (the )?right( side)?\b/)) acts.push({ act: 'view', to: 'right' });
  else if (view && has(/\b(from (the )?side|side view)\b/)) acts.push({ act: 'view', to: 'side' });
  else if (view && has(/\b(from (above|(the )?top)|top view)\b/)) acts.push({ act: 'view', to: 'top' });
  else if (view && has(/\bfrom (below|under|underneath|(the )?bottom)\b/)) acts.push({ act: 'view', to: 'below' });
  if (has(/\b(hide|remove|no|without|turn off) (the |all )*(names|labels)\b/)) acts.push({ act: 'names', to: 'off' });
  else if (has(/\b(show|turn on|with) (me )?(the |all )*(names|labels)\b/)) acts.push({ act: 'names', to: 'on' });
  if (has(/\b(spread|explode|pull|take)\b.*\b(apart|out)\b|\bexplode\b|\bspread (the |them |it )?(bones|parts|out)?/)) acts.push({ act: 'spread', to: 'on' });
  else if (has(/\b(back together|put (it |them )?together)\b/)) acts.push({ act: 'spread', to: 'off' });
  if (has(/\bshow (me )?(all|everything|the others|the rest|all (the )?(bones|parts))\b/) && !acts.length) acts.push({ act: 'all' });
  const question = has(/\b(what|why|how|when|which|who|explain|tell|describe|is (it|this|there))\b/);
  if (has(/\b(show|zoom|see|go to|take me to|look at|open|closer)\b.*\b(break|fracture|crack)\b/) && !acts.some((a) => a.act !== 'zoom')) { acts.length = 0; acts.push({ act: 'break' }); part = null; }
  if (part && !acts.length) {
    if (has(/\b(hide|remove|take away|without)\b/)) acts.push({ act: 'hide', part: part.id });
    else if (has(/\b(only|isolate|just|alone|by itself)\b/)) acts.push({ act: 'only', part: part.id });
    else acts.push({ act: 'show', part: part.id });
  }
  const place = placeIn(text);
  if (place && !question && has(/\b(open|show|go to|take me to|switch to|load|see|inside)\b/) && (!part || has(/\b(open|go to|switch to|load|inside)\b/)) && !acts.some((a) => ['view', 'names', 'turn', 'break'].includes(a.act))) { acts.length = 0; acts.push({ act: 'open', to: place }); part = null; }

  if (has(/\bhow (long|much time|many (weeks|months))\b|\b(heal|healing|recover|recovery)\b/)) ask = 'healing';
  else if (has(/\b(problem|wrong|the matter|happened|broken|fractured?|result|diagnosis|injury|injured|cracks?)\b/) && question) ask = 'problem';
  else if (has(/\b(how|what) (many|bones|parts)\b|\b(list|name) (all |the )*(bones|parts)\b/)) ask = 'parts';
  else if (has(/\bwhat (can|do) you do\b|^(help|hi|hello|hey|namaste)\b|\bhow (do|can) i use\b/)) ask = 'help';
  else if (question && (part || has(/\b(this|it|that|selected)\b/))) ask = 'about';
  // What is left once the parts, the commands and the small words are taken away.
  const named = new Set(part ? words(`${part.name} ${part.also ?? ''}`) : []), rest = core(text).filter((w) => !COMMAND.has(w) && !named.has(w) && !['left', 'right', 'side', 'xray', 'ray', 'together', 'underneath', 'bottom', 'spinning', 'turning', 'rotating', 'crack', 'load', 'switch', 'part', 'please'].includes(w));
  return { acts, ask, part, find: !question && !part && !acts.length && rest.length > 0 && has(/\b(show|find|see|go to|take me to)\b/), sure: !question && acts.length > 0 && (rest.length === 0 || acts[0].act === 'open' && rest.length <= 2) };
}
