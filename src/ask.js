// "Explain this" and "Ask a question": sends the facts on the card as text to a language model.
// The film or scan is never sent. The model explains, it does not look for breaks.
import { askTutor } from './tutor.js';

// The address of the service. Empty keeps the whole feature hidden.
// When its test has passed: https://harshalshirsath-xray-tutor.hf.space
export const TUTOR = '';
const TERMS = 'https://developers.google.com/health-ai-developer-foundations/terms', MAX_FACTS = 1500, MAX_ASK = 400;

export class Ask {
  constructor(host, space = TUTOR) { this.host = host; this.space = space; this.key = null; host.hidden = true; }

  // facts: plain lines about what is on the card, or an empty string to hide the box.
  show(facts) {
    facts = facts.slice(0, MAX_FACTS); this.host.hidden = !this.space || !facts; if (this.host.hidden) { this.stop?.abort(); this.key = null; return; }
    if (facts === this.key) return; this.stop?.abort(); this.key = facts;
    this.host.innerHTML = `<form class="row"><button type="button" class="btn">Explain this</button><input type="text" maxlength="${MAX_ASK}" placeholder="Ask a question about this" aria-label="Ask a question about this"><button class="btn">Ask</button></form><p class="src">Sends the text on this card and your question to an AI service, never the film. Do not type names or patient details.</p><div role="status"></div>`;
    const f = this.host.querySelector('form'), q = f.querySelector('input'); f.querySelector('button').onclick = () => this.run(''); f.onsubmit = (e) => { e.preventDefault(); if (q.value.trim()) this.run(q.value.trim()); else q.focus(); };
  }

  async run(question) {
    this.stop?.abort(); const stop = this.stop = new AbortController(), out = this.host.querySelector('[role=status]'), key = this.key, live = () => !stop.signal.aborted && this.key === key, note = (t) => { out.innerHTML = '<p class="soft"></p>'; out.firstChild.textContent = t; };
    note('Writing an answer. This usually takes about 10 seconds, longer when the service is busy.');
    try {
      const text = await askTutor(this.space, key, question, { signal: stop.signal, onRetry: () => live() && note('The service is busy. Trying once more, this can take a minute.') }); if (!live()) return;
      out.innerHTML = `<p class="answer"></p><p class="src">Written by AI (MedGemma) and can be wrong. For learning only, not medical advice. <a href="${TERMS}" target="_blank" rel="noopener">Terms</a></p>`; out.firstChild.textContent = String(text).replace(/\*\*|^#+ /gm, '').trim();
    } catch (e) { if (live()) { console.error(e); note(/^(The tutor|Today)/.test(e.message) ? e.message : 'The answer could not be loaded. The facts on the card above still hold.'); } }
  }
}
