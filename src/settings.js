// One place for every setting of the app. Each row reads and writes through the `api`
// given by main.js, so nothing here holds state of its own.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class Dashboard {
  constructor(root, rows) {
    this.root = root; this.rows = rows;
    root.addEventListener('input', (e) => { const r = this.row(e.target); if (r?.kind === 'range') { r.set(+e.target.value); e.target.previousElementSibling.textContent = this.text(r); } });
    root.addEventListener('change', (e) => { const r = this.row(e.target), t = e.target; if (!r || r.kind === 'range') return; r.set(r.kind === 'check' ? t.checked : r.kind === 'number' ? (t.value === '' ? '' : +t.value) : t.value); this.draw(); });
    root.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.close !== undefined) return this.toggle(false); const r = this.row(b); if (r) { r.run(b.dataset.v); this.draw(); } });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) this.toggle(false); });
  }
  row(el) { return this.rows().flatMap((g) => g.rows)[+(el.dataset.r ?? -1)]; }
  text(r) { const v = +r.get(); return `${v.toFixed(r.step < 1 ? 2 : 0)}${r.unit ?? ''}`; }
  toggle(on = this.root.hidden) { this.root.hidden = !on; document.querySelector('#settings').setAttribute('aria-expanded', on); if (on) { this.draw(); this.root.querySelector('button').focus(); } else document.querySelector('#settings').focus(); }
  draw() {
    if (this.root.hidden) return; let n = 0; const top = this.root.scrollTop, open = document.activeElement?.dataset?.r, v = document.activeElement?.dataset?.v;
    this.root.innerHTML = `<div class="row"><h2>Settings</h2><div class="grow"></div><button type="button" class="btn" data-close>Close</button></div>` + this.rows().map((g) => `<h3>${esc(g.name)}</h3>${g.note ? `<p class="soft">${esc(g.note)}</p>` : ''}${g.rows.map((r) => this.html(r, n++)).join('')}`).join('');
    this.root.scrollTop = top; if (open !== undefined) this.root.querySelector(`[data-r="${open}"]${v !== undefined ? `[data-v="${v}"]` : ''}`)?.focus();
  }
  html(r, i) {
    const off = r.off ? 'disabled' : '';
    if (r.kind === 'range') return `<label class="field"><span>${r.name}</span><output>${this.text(r)}</output><input type="range" data-r="${i}" min="${r.min}" max="${r.max}" step="${r.step}" value="${r.get()}" ${off}></label>`;
    if (r.kind === 'check') return `<label class="check"><input type="checkbox" data-r="${i}" ${r.get() ? 'checked' : ''} ${off}>${r.name}</label>`;
    if (r.kind === 'number') return `<label class="field"><span>${r.name}</span><input type="number" data-r="${i}" min="${r.min}" max="${r.max}" value="${r.get()}" placeholder="${r.hint ?? ''}"></label>`;
    if (r.kind === 'select') return `<label class="field"><span>${r.name}</span><select data-r="${i}" ${off}>${r.options.map(([v, l]) => `<option value="${v}" ${v === r.get() ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    return `<div class="row set">${r.options.map(([v, l, no]) => `<button type="button" class="btn" data-r="${i}" data-v="${v}" ${r.get ? `aria-pressed="${r.get() === v}"` : ''} ${no ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>`;
  }
}
