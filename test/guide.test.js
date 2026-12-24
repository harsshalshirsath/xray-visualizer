import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { understand, findPart } from '../public/src/guide-words.js';
import { boneInfo } from '../public/src/info.js';
import { readReply } from '../api/guide.js';

const hand = ['radius', 'ulna', 'scaphoid', 'lunate', 'mc1', 'mc2', 'mc5', 'pp1', 'pp2', 'mp2', 'dp2'].map((k) => ({ id: k, name: boneInfo(k).name, also: boneInfo(k).short }));
const load = (f) => JSON.parse(readFileSync(new URL(`../public/${f}.json`, import.meta.url))).parts.map((p, i) => ({ id: i, name: p.name, also: p.tag }));
const body = load('body/body'), heart = load('scans/heart'), chest = load('scans/chest'), brain = load('scans/brain');
const acts = (t, parts = hand) => understand(t, parts).acts.map((a) => [a.act, a.to ?? a.part].filter((x) => x !== undefined).join(' ')).join(', ');

test('commands', () => {
  for (const [said, does] of [['Turn it left', 'turn left'], ['rotate to the right please', 'turn right'], ['Turn it around', 'spin on'], ['stop spinning', 'spin off'], ['zoom in', 'zoom in'], ['Zoom out a little', 'zoom out'], ['show me the other side', 'view back'], ['view from above', 'view top'], ['look from the left side', 'view left'],
    ['hide the names', 'names off'], ['show names', 'names on'], ['pull the bones apart', 'spread on'], ['put it back together', 'spread off'], ['reset the view', 'reset'], ['show me the break', 'break'], ['zoom into the fracture', 'break'], ['open the heart', 'open heart'], ['show me the skeleton', 'open body'], ['open the brain', 'open brain'], ['show everything', 'all'], ['stop', 'hush'],
    ['Show the scaphoid', 'show scaphoid'], ['zoom in on the ulna', 'show ulna'], ['only the radius', 'only radius'], ['hide the lunate', 'hide lunate'], ['scaphoid', 'show scaphoid']]) { assert.equal(acts(said), does, said); assert.ok(understand(said, hand).sure, `${said} should need no AI`); }
});
test('questions go on to the model', () => {
  for (const [said, ask] of [['What is the problem here?', 'problem'], ['is this broken', 'problem'], ['How long does it take to heal?', 'healing'], ['What is the scaphoid?', 'about'], ['what is this', 'about'], ['how many bones are there', 'parts'], ['what can you do', 'help'], ['why does the scaphoid heal slowly', 'healing']]) { const u = understand(said, hand); assert.equal(u.ask, ask, said); assert.ok(!u.sure, said); }
  assert.ok(!understand('show me the scaphoid and explain why it heals slowly', hand).sure);
});
test('own injuries and emergencies are not answered by the model', () => {
  for (const t of ['my wrist hurts, what should I do', 'should I take off my cast', 'I broke my arm, can I play football']) assert.equal(understand(t, hand).ask, 'own', t);
  for (const t of ["I can't breathe", 'the bone is sticking out', 'my hand is cold and blue']) assert.equal(understand(t, hand).ask, 'urgent', t);
  for (const t of ['what is wrong on this x-ray', 'why is this fracture hard to heal']) assert.notEqual(understand(t, hand).ask, 'own', t);
});
test('corrections', () => { for (const t of ["that's wrong, it is the ulna", 'Correction: this is a left hand', 'remember that the scaphoid heals slowly']) assert.equal(understand(t, hand).ask, 'correct', t); });
test('confirming a reading', () => {
  for (const t of ['You guessed it right', 'there was a fracture and you guessed it right', 'you are right', "you're correct", 'you got it right', 'the reading is right']) assert.equal(understand(t, hand).ask, 'confirm', t);
  for (const t of ['you missed a break', 'you got it wrong']) assert.equal(understand(t, hand).ask, 'correct', t);
  for (const t of ['are you right about the break', 'are you right handed', 'how do you find the right bone', 'can you show the right side']) assert.notEqual(understand(t, hand).ask, 'confirm', t);
});
test('parts by everyday names, sides and part of a name', () => {
  for (const [said, L, name] of [['show the left femur', body, /^Left femur/], ['where is the shin bone', body, /^Right tibia/], ['show the heel bone', body, /calcaneus/i], ['the collarbone', body, /clavicle/], ['show rib 7', body, /rib 7$/], ['show left rib 1', body, /^Left rib 1$/], ['C2', body, /^C2/], ['mitral valve', heart, /mitral/], ['left ventricle', heart, /^Cavity of left ventricle/], ['aorta', chest, /^Aorta$/], ['show the heart', chest, /^Heart$/], ['hippocampus', brain, /hippocampus/], ['thumb', hand, /thumb/], ['fifth metacarpal', hand, /^5th/]]) assert.match(findPart(said, L)?.name ?? 'nothing', name, said);
  for (const t of ['what is the weather', 'turn left', 'hello there']) assert.equal(findPart(t, body), null, t);
});
test('the reply of the model is read safely', () => {
  assert.deepEqual(readReply('```json\n{"say":"Here it is.","do":[{"act":"show","part":"Ulna"}]}\n```'), { say: 'Here it is.', do: [{ act: 'show', part: 'Ulna', to: '' }] });
  assert.equal(readReply('Just **words**.').say, 'Just words.'); assert.equal(readReply('{"say":"Cut off here", "do":[{"act').say, 'Cut off here'); assert.deepEqual(readReply('{"do":[]}'), { say: '', do: [] }); assert.equal(readReply('{"say":"a","do":"x"}').do.length, 0);
});
