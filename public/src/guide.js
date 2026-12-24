// The talking guide: understands typed or spoken questions, answers aloud, and moves the 3D view.
// Plain commands are handled on this device. Questions go to the language model behind /api/guide, with the
// facts on the page as text and never a film or scan. Without that service the guide answers from the app's own facts.
import { understand, findPart } from './guide-words.js';
import { xrayPlace, scanPlace, bodyPlace, openPlace, elsewhere, glide, spin, halt } from './guide-places.js';

const $ = (s) => document.querySelector(s), Hear = window.SpeechRecognition ?? window.webkitSpeechRecognition, voice = window.speechSynthesis;
const keep = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// The admin signs in on /teach/. The server checks the password again on every save, so this only decides what is shown.
const admin = { get key() { try { return sessionStorage.getItem('guide-owner') ?? localStorage.getItem('guide-owner'); } catch { return null; } }, out() { try { sessionStorage.removeItem('guide-owner'); localStorage.removeItem('guide-owner'); } catch {} } };
const VERDICTS = [['right', 'The reading is right'], ['missed', 'It missed a break'], ['false', 'It marked a break that is not there'], ['place', 'The break is there, but the mark is in the wrong place'], ['bones', 'The body part or a bone is wrong'], ['answer', 'The guide’s words are wrong']];
const ICON = { mic: '<path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15Z"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>', send: '<path d="M12 19V5M6 11l6-6 6 6"/>' }, icon = (n) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
const OWN = 'I can’t advise on your own injury or treatment. Please have a doctor look at it. I can explain how this kind of bone or break works in general.', URGENT = 'That can be an emergency. Please call your local emergency number or go to the nearest emergency department now.';
const HELP = 'You can ask me about any bone or part you see, or what is wrong on this X-ray. You can also tell me what to do with the 3D view. For example: turn it left, show the ulna, zoom in, or open the heart.';

export class Guide {
  // xv: the app. Left out on a page of its own, such as the anatomy page, which only adds its place (see guide-alone.js).
  constructor(xv = null) {
    this.xv = xv; this.places = xv ? [xrayPlace(xv), scanPlace(xv), bodyPlace(xv)] : []; this.past = []; this.sound = keep.get('guide-sound') !== 'off'; this.has = { ai: false, notes: false };
    this.box = $('#talk-panel'); this.button = $('#talk'); this.button.hidden = false; this.button.onclick = () => this.toggle(); this.build();
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.box.hidden && !document.querySelector('dialog[open]') && ($('#dash')?.hidden ?? true)) this.toggle(false); });
    for (const t of ['pointerdown', 'wheel']) addEventListener(t, (e) => { if (e.target.closest?.('.stage')) halt(); }, { passive: true, capture: true }); // the visitor's own hand wins over a turning view
    addEventListener('pagehide', () => this.hush());
  }
  // Other 3D sections add themselves here. The newest one that is on the screen is used.
  add(place) { this.places.unshift(place); }
  get teaches() { return this.has.notes && !!admin.key; }
  get reading() { const S = this.xv?.S; return this.place?.id === 'xray' && !!S?.film && (S.sought === 'yes' || S.fractures.length > 0); }
  get place() { return this.places.find((p) => p.on()); }

  build() {
    this.box.innerHTML = `<div class="g-top"><h2>Guide</h2><div class="grow"></div>${voice ? '<button type="button" class="btn quiet" data-g="sound"></button>' : ''}<button type="button" class="btn quiet" data-g="close">Close</button></div>
      <div class="g-log" role="log" aria-label="Conversation" tabindex="0"></div><div class="g-tips"></div>
      <form class="g-ask">${Hear ? `<button type="button" class="g-round" data-g="mic" aria-pressed="false" aria-label="Talk to the guide">${icon('mic')}</button>` : ''}<input type="text" maxlength="400" autocomplete="off" enterkeyhint="send" aria-label="Ask the guide" placeholder="Ask or give a command"><button class="g-round dark" aria-label="Send">${icon('send')}</button></form>
      <p class="src">For learning only, not medical advice. Do not say names or patient details.${Hear ? ' If you talk, your browser may send the sound to its maker to turn it into text.' : ''}</p>`;
    this.log = this.box.querySelector('.g-log'); this.input = this.box.querySelector('input'); this.mic = this.box.querySelector('[data-g=mic]');
    this.box.querySelector('form').onsubmit = (e) => { e.preventDefault(); const t = this.input.value.trim(); if (!t) return this.input.focus(); this.input.value = ''; this.listen(false); this.hear(t); };
    this.box.addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (!b) return; const g = b.dataset.g; if (g === 'close') this.toggle(false); if (g === 'sound') this.setSound(!this.sound); if (g === 'mic') this.listen(!this.talking); if (g === 'tip') { this.listen(false); this.hear(b.textContent); } if (g === 'fix') this.correct('', b.closest('.g-msg')); if (g === 'right') this.correct('', null, 'right'); if (g === 'wrong') this.correct('', null, 'missed'); });
    this.setSound(this.sound);
  }
  setSound(on) { this.sound = on; keep.set('guide-sound', on ? 'on' : 'off'); if (!on) this.hush(); const b = this.box.querySelector('[data-g=sound]'); if (b) { b.textContent = on ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', on); } }
  async toggle(on = this.box.hidden) {
    this.box.hidden = !on; document.body.classList.toggle('talking', on); this.button.setAttribute('aria-expanded', on); if (!on) { this.listen(false); this.hush(); halt(); this.stop?.abort(); this.button.focus(); return; }
    if (matchMedia('(pointer: fine)').matches) this.input.focus(); elsewhere(); this.asked ??= fetch('/api/guide?want=status').then((r) => r.ok ? r.json() : {}).then((s) => { this.has = { ai: !!s.ai, notes: !!s.notes }; }).catch(() => { this.asked = null; });
    if (!this.log.children.length) { await this.asked; this.write('guide', `Hello. ${HELP}`); if (!this.has.ai) this.write('note', 'The AI part of the guide is not switched on. It can move the 3D view and answer from the app’s own facts.'); } this.tips();
  }
  tips() {
    const p = this.place, id = p?.id, L = id === 'xray' ? ['What is the problem here?', 'How long does it take to heal?', 'Turn it around', 'Open the heart'] : id === 'scan' ? ['What is this?', 'Spread the parts apart', 'Turn it around', 'Show the mitral valve'] : id === 'body' ? ['Show the left femur', 'Show the heel bone', 'Turn it around'] : p?.tips ?? ['Open the heart', 'Open the skeleton'];
    this.box.querySelector('.g-tips').innerHTML = L.map((t) => `<button type="button" class="btn" data-g="tip">${t}</button>`).join('') + (this.teaches ? `${this.reading ? '<button type="button" class="btn" data-g="right">Reading is right</button><button type="button" class="btn" data-g="wrong">Reading is wrong</button>' : ''}<a class="btn" href="/teach/">Admin page</a>` : '');
  }
  // who: you, guide or note
  write(who, text, fix) { const d = document.createElement('div'); d.className = `g-msg ${who}`; const p = document.createElement('p'); p.textContent = text; d.append(p); if (fix && this.teaches) { d.insertAdjacentHTML('beforeend', '<button type="button" class="link" data-g="fix">Correct this</button>'); Object.assign(d, { fix }); } this.log.append(d); this.log.scrollTop = this.log.scrollHeight; return d; }

  // ---------- one turn of the conversation ----------

  async hear(said) {
    this.stop?.abort(); const stop = this.stop = new AbortController(); this.hush(); this.said = said; this.write('you', said); const u = this.read(said);
    if (u.acts[0]?.act === 'hush') { halt(); return; }
    if (u.ask === 'correct') { const last = [...this.log.querySelectorAll('.g-msg.guide')].findLast((d) => d.fix); if (this.teaches) this.correct(said, last, this.reading ? /\bmissed\b/i.test(said) ? 'missed' : 'answer' : null); else this.tell(said, 'Thank you for telling me. I can be wrong, so please check with your teacher or a book. Only the owner of this website can correct me.'); return; }
    if (u.ask === 'confirm') { if (this.teaches && this.reading) this.correct('', null, 'right'); else this.tell(said, this.teaches ? 'Open an X-ray and let it be read first. Then you can confirm the reading.' : 'Thank you.'); return; }
    if (u.ask === 'urgent' || u.ask === 'own') return this.tell(said, u.ask === 'own' ? OWN : URGENT);
    if (u.sure) { const r = await this.act(u.acts); if (!stop.signal.aborted) this.tell(said, r.say); return; }
    if (u.find && !this.busy()) { const t = await this.far(said); if (stop.signal.aborted) return; if (t) return this.tell(said, t); }
    if (this.has.ai) {
      const wait = this.write('note', 'Thinking'); wait.classList.add('wait'); const slow = setTimeout(() => { wait.firstChild.textContent = 'Still thinking'; }, 5000), end = new AbortController(); let late = false; const last = setTimeout(() => { late = true; end.abort(); }, 18000); stop.signal.addEventListener('abort', () => end.abort());
      try { const p = this.place, r = await fetch('/api/guide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: end.signal, body: JSON.stringify({ do: 'ask', question: said.slice(0, 400), facts: (p?.facts() ?? '').slice(0, 3000), parts: (p?.parts() ?? []).slice(0, 260).map((x) => x.name.slice(0, 90)), past: this.past.slice(-6) }) }), j = await r.json(); wait.remove(); if (!r.ok) throw Object.assign(new Error(j.error), { shown: true, status: r.status });
        const done = await this.act(j.do ?? []); if (stop.signal.aborted) return; this.tell(said, done.missed && !done.did ? `${j.say} ${done.say}` : j.say, true); return;
      } catch (e) {
        wait.remove(); if (stop.signal.aborted) return; if (!e.shown) console.error(e); const own = await this.alone(u), why = e.shown ? e.message : late ? 'The AI is slow right now.' : 'The AI service could not be reached.'; if (stop.signal.aborted) return;
        if (own) { this.write('note', `${why} This answer comes from the app’s own facts.`); return this.tell(said, own, true); }
        this.tell(said, e.status === 429 ? why : `${why} Please ask again in a moment.`); if (e.status !== 429) { const b = document.createElement('button'); Object.assign(b, { type: 'button', className: 'link', textContent: 'Ask again', onclick: () => { b.remove(); this.hear(said); } }); this.log.lastChild.append(b); this.log.scrollTop = this.log.scrollHeight; } return;
      } finally { clearTimeout(slow); clearTimeout(last); }
    }
    const own = await this.alone(u) ?? (u.ask === 'about' ? 'Click a part first, or say its name.' : 'I can’t answer that from the app’s own facts. Try naming a part, or ask what the problem is.'); if (!stop.signal.aborted) this.tell(said, own, true);
  }
  read(said) { const p = this.place, parts = p?.parts() ?? [], c = p?.chosen(), name = c !== null && c !== undefined ? parts.find((x) => x.id === c)?.name ?? '' : ''; return understand(said, parts, /\bleft\b/i.test(name) ? 'left' : 'right'); }

  // Without the language model: the app's own facts and notes, or null.
  async alone(u) {
    const p = this.place, r = await this.act(u.acts); if (u.ask === 'help') return HELP; if (u.ask === 'healing' && p) return p.healing?.() ?? 'The app has no healing time for this view.'; if (u.ask === 'problem' && p) return p.problem?.() ?? 'Nothing is marked in this view.';
    if (u.ask === 'parts' && p) { const n = p.parts(); return n.length ? `${n.length} named parts are shown, for example ${n.slice(0, 3).map((x) => x.name).join(', ')}.` : 'Nothing is open in 3D yet.'; }
    const at = this.place, id = u.part?.id ?? (u.ask === 'about' ? at?.chosen() : null), part = at?.parts().find((x) => x.id === id); if (part) return `${part.name}. ${at.note(part.id) || 'The app has no notes on this part.'}`;
    if (r.did || r.missed) return r.say; const far = await this.far(this.said); return far;
  }
  // A part that is only in another view: open that view and show it there.
  async far(name) {
    const all = await elsewhere(), here = this.place?.id === 'scan' ? this.xv?.scan?.scan?.id : this.place?.id, p = findPart(name ?? '', all.filter((x) => x.place !== here)); if (!p) return null;
    if (await this.goTo(p.place) === false) return null; const at = this.place, L = at?.parts() ?? [], q = L[p.at]?.name === p.name ? L[p.at] : findPart(p.name, L); if (!q) return null; at.show(q.id); this.tips(); this.inView(); return `This is the ${low(q.name)}. ${brief(at.note(q.id))}`.trim();
  }

  // Without the app, the page's own place opens what it can and gives back false for the rest.
  async goTo(id) { return this.xv ? openPlace(this.xv, id) : await this.place?.open?.(id) ?? false; }

  // Does what was asked. Gives back what to say about it.
  async act(acts) {
    const say = []; let did = 0, missed = 0; const no = (t) => { missed++; say.push(t); }, ok = (t) => { did++; say.push(t); };
    for (const a of acts) {
      if (a.act === 'open') { if (this.busy()) { no('A scan or X-ray is still being read. Please wait for it to finish.'); continue; } const r = await this.goTo(a.to); this.tips(); r === false ? no('I can’t open that view.') : ok(`Here is the ${{ xray: 'X-ray', body: 'whole skeleton', chest: 'chest', spine: 'spine', head: 'head and neck', heart: 'inside of the heart', 'heart-ct': 'heart and its vessels', brain: 'brain, with its regions', 'brain-mri': 'brain MRI', teeth: 'teeth and jaws' }[a.to]}.`); continue; }
      // The model names parts in words. A part of another view is shown there.
      const p = this.place, L = p?.parts() ?? [], q = a.part !== undefined && a.part !== '' ? L.find((x) => x.id === a.part || x.name === a.part) ?? findPart(String(a.part), L) : null, name = q?.name;
      if (['show', 'only', 'hide'].includes(a.act) && !q) { const f = a.act !== 'hide' && a.part && !this.busy() && await this.far(String(a.part)); f ? ok(f) : no(`I can’t find ${a.part || 'that part'} in the 3D views.`); continue; }
      if (!L.length) { no('Nothing is open in 3D yet. Open an X-ray, or say “open the heart”.'); continue; }
      const can = (f) => typeof p[f] === 'function', cam = () => p.camera(), side = { left: [0.8, 0], right: [-0.8, 0], up: [0, -0.5], down: [0, 0.5] }[a.to];
      if (a.act === 'show') { halt(); p.show(q.id); ok(`This is the ${low(name)}. ${brief(p.note(q.id))}`.trim()); }
      else if (a.act === 'only' && can('only')) { halt(); p.only(q.id); ok(`Only the ${low(name)} is shown.`); } else if (a.act === 'hide' && can('hide')) { p.hide(q.id); ok(`The ${low(name)} is hidden.`); }
      else if (a.act === 'all' && can('all')) { p.all(); ok('Everything is shown again.'); } else if (a.act === 'reset' && can('reset')) { halt(); p.reset(); ok('Back to the start.'); }
      else if (a.act === 'view' && can('view') && ['front', 'back', 'left', 'right', 'side', 'top', 'below'].includes(a.to)) { halt(); p.view(a.to); ok({ front: 'From the front.', back: 'From the back.', left: 'From the left.', right: 'From the right.', side: 'From the side.', top: 'From above.', below: 'From below.' }[a.to]); }
      else if (a.act === 'turn' && side) { glide(cam(), ...side); ok('Turning.'); } else if (a.act === 'zoom') { glide(cam(), 0, 0, a.to === 'out' ? 1.6 : 0.6); ok(a.to === 'out' ? 'Further away.' : 'Closer.'); }
      else if (a.act === 'spin') { if (a.to === 'off') { halt(); ok('Stopped.'); } else { spin(() => this.place?.camera() ?? cam()); ok('Turning slowly. Say stop, or touch the view, to end it.'); } }
      else if (a.act === 'break') { halt(); can('break') && p.break() !== false ? ok(`Here is the break. ${p.problem?.() ?? ''}`.trim()) : no('No break is marked in 3D here.'); }
      else if (a.act === 'spread' && can('spread')) { halt(); p.spread(a.to !== 'off'); ok(a.to === 'off' ? 'Back together.' : 'Spread apart.'); } else if (a.act === 'names' && can('names')) { p.names(a.to !== 'off'); ok(a.to === 'off' ? 'Names are hidden.' : 'Names are shown.'); } else no('I can’t do that in this view.');
    }
    if (did) this.inView();
    return { say: say.join(' '), did, missed };
  }
  // On a phone the 3D view can be off the screen.
  inView() { if (matchMedia('(max-width: 900px)').matches) [...document.querySelectorAll('#three, #sc-3d, #wb-3d, [data-guide-view]')].find((v) => v.offsetParent)?.scrollIntoView({ block: 'start' }); }
  busy() { return !!document.querySelector('#film-msg:not([hidden]) .prog'); }
  // answer: more than a carried out command, so it can be corrected.
  tell(said, text, answer = false) { this.past.push({ role: 'user', content: said }, { role: 'assistant', content: text }); this.past = this.past.slice(-8); const p = this.place; this.write('guide', text, answer && { said, text, place: p?.id, facts: p?.facts().slice(0, 1800) }); this.tips(); this.speak(text); }

  // ---------- voice ----------

  speak(text) {
    if (!voice || !this.sound) return this.again(); this.hush(); const all = voice.getVoices(), lang = (navigator.languages ?? []).find((l) => l.startsWith('en')) ?? 'en-US', en = all.filter((v) => v.lang.replace('_', '-').startsWith('en')), pick = en.find((v) => v.lang.replace('_', '-') === lang && /natural|enhanced|premium|google|siri/i.test(v.name)) ?? en.find((v) => v.lang.replace('_', '-') === lang) ?? en[0];
    // Sentence by sentence, because some browsers go silent in the middle of a long one.
    const id = this.saying = {}, L = text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|\.(?=\S)|$)+/g)?.map((s) => s.trim()).filter(Boolean) ?? [text]; this.mute(); L.forEach((s, i) => { const u = new SpeechSynthesisUtterance(s); u.lang = pick?.lang ?? lang; if (pick) u.voice = pick; if (i === L.length - 1) u.onend = u.onerror = () => { if (this.saying === id) { this.saying = null; this.again(); } }; (id.all ??= []).push(u); voice.speak(u); });
  }
  hush() { this.saying = null; voice?.cancel(); }
  // While the guide speaks it does not listen, or it would hear itself.
  mute() { const h = this.hearing; this.hearing = null; h?.abort(); if (this.talking) this.state('Speaking'); }
  again() { if (this.talking && !this.hearing) this.open(); }
  state(t) { this.mic?.setAttribute('aria-pressed', this.talking); if (this.mic) this.mic.setAttribute('aria-label', this.talking ? 'Stop talking to the guide' : 'Talk to the guide'); this.input.placeholder = this.talking ? t : 'Ask or give a command'; }
  listen(on) { if (!Hear || on === !!this.talking) return; this.talking = on; this.quiet = 0; if (on) { this.hush(); this.open(); } else { const h = this.hearing; this.hearing = null; h?.abort(); this.input.value = ''; this.state(); } }
  open() {
    const h = this.hearing = new Hear(); let final = ''; h.lang = (navigator.languages ?? []).find((l) => /^en-/.test(l)) ?? 'en-US'; h.interimResults = true; h.maxAlternatives = 1; this.state('Listening');
    h.onresult = (e) => { if (this.hearing !== h) return; final = [...e.results].filter((r) => r.isFinal).map((r) => r[0].transcript).join(' ').trim(); this.input.value = [...e.results].map((r) => r[0].transcript).join(' ').trim(); };
    h.onerror = (e) => { if (this.hearing !== h) return; const t = { 'not-allowed': 'The microphone is blocked. Allow it for this site in your browser, or type your question.', 'service-not-allowed': 'This browser does not allow speech here. Please type your question.', 'audio-capture': 'No microphone was found. Please type your question.', network: 'Speech could not be turned into text. This browser may not support it. Please type your question.' }[e.error]; if (t) { this.listen(false); this.write('note', t); } };
    h.onend = () => { if (this.hearing !== h) return; this.hearing = null; this.input.value = ''; if (final) { this.quiet = 0; this.state('One moment'); this.hear(final).catch((e) => console.error(e)).finally(() => { if (!this.saying) this.again(); }); } else if (this.talking && ++this.quiet < 3) this.open(); else this.listen(false); };
    try { h.start(); } catch (e) { console.error(e); this.listen(false); }
  }

  // ---------- corrections ----------

  // Only for the admin. verdict: what is chosen first when it can be about the X-ray reading.
  correct(said, msg, verdict) {
    this.listen(false); this.log.querySelector('form')?.remove(); const f = document.createElement('form'), film = this.reading; f.className = 'g-fix';
    f.innerHTML = `${film ? `<label>What is right or wrong?<select>${VERDICTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>` : ''}<label><span></span><textarea maxlength="600" rows="3"></textarea></label><p class="src" data-film>The marks, the break lines and a fingerprint of the file are saved, not the picture. Keep the file for the next training round.</p><div class="row"><button class="btn primary">Save</button><button type="button" class="btn">Cancel</button></div><p class="src" role="status"></p>`;
    const t = f.querySelector('textarea'), pick = f.querySelector('select'), kind = () => pick?.value ?? 'answer', turn = () => { const k = kind(); f.querySelector('label span').textContent = k === 'answer' ? 'What should it say instead?' : k === 'right' ? 'Anything to add? (optional)' : 'What is really there?'; t.required = !['right', 'false'].includes(k); f.querySelector('[data-film]').hidden = k === 'answer'; };
    if (pick) { pick.value = verdict ?? 'answer'; pick.onchange = turn; } turn(); t.value = said.replace(/^.*?\b(wrong|incorrect|not right|not correct|not true|correction|remember( that| this)?)\b[\s,.:]*/i, ''); f.querySelector('[type=button]').onclick = () => { f.remove(); this.input.focus(); };
    f.onsubmit = async (e) => {
      e.preventDefault(); const b = f.querySelector('.primary'), s = f.querySelector('[role=status]'), k = kind(), onFilm = k !== 'answer', x = msg?.fix ?? {}, p = this.place; b.disabled = true; s.textContent = 'Saving.';
      try {
        const r = await fetch('/api/guide', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-owner-key': admin.key ?? '' }, body: JSON.stringify({ do: 'note', kind: onFilm ? 'film' : 'answer', text: t.value.trim() || `${VERDICTS.find(([v]) => v === k)[1]}.`, about: { asked: x.said, answered: x.text, place: x.place ?? p?.id, facts: x.facts ?? p?.facts().slice(0, 1800), ...(onFilm && { film: { verdict: k, ...await this.film() } }) } }) }), j = await r.json();
        if (r.status === 401) { admin.out(); for (const d of this.log.querySelectorAll('[data-g=fix]')) d.remove(); this.tips(); } if (!r.ok) throw Object.assign(new Error(j.error), { shown: true });
        f.remove(); this.write('note', onFilm ? 'Saved for the next training round.' : 'Saved. The guide uses it within about a minute.');
      } catch (err) { if (!err.shown) console.error(err); s.textContent = err.shown ? err.message : 'It could not be saved. Please try again.'; b.disabled = false; }
    };
    this.log.append(f); this.log.scrollTop = this.log.scrollHeight; (pick ?? t).focus();
  }
  // What a training round needs to find the same film again. The picture and its file name stay here.
  async film() {
    const S = this.xv.S, f = S.opened?.file, round = (q) => ({ box: [q.x0, q.y0, q.x1, q.y1].map(Math.round), sure: +q.sure?.toFixed(2), bone: q.bone }); let sum = null; try { if (f) sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join(''); } catch (e) { console.error(e); }
    return { sha256: sum, sample: S.sample?.file ?? null, width: S.film.width, height: S.film.height, read: S.part, cut: S.opened?.cut ?? null, marks: (S.finds ?? []).slice(0, 12).map(round), lines: S.fractures.slice(0, 8).map((q) => ({ bone: q.bone, auto: !!q.auto, line: q.line.slice(0, 12).map((p) => p.map(Math.round)) })) };
  }
}
const brief = (note) => note.split(' What to look for:')[0];
const low = (n) => /^[A-Z]\d|^[A-Z]{2}/.test(n) ? n : n[0].toLowerCase() + n.slice(1);
