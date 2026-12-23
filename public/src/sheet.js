// Photos, screenshots and PDFs of printed CT or MRI films.
// Such a picture cannot become a 3D scan, so this view does what is honest with it:
// straighten the sheet, step through the printed slices, and point to a named example.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Photos inside a PDF are stored as whole JPEG files, so they can be lifted out directly.
export async function pdfPhotos(file) {
  const b = new Uint8Array(await file.arrayBuffer()), out = [], text = new TextDecoder('latin1').decode(b); let at = 0;
  while ((at = text.indexOf('/DCTDecode', at)) >= 0) {
    const s = text.indexOf('stream', at); if (s < 0) break; const end = text.indexOf('endstream', s); if (end < 0) break;
    let i = s + 6; while (i < end && !(b[i] === 0xff && b[i + 1] === 0xd8)) i++;
    if (i < end) { try { const im = await createImageBitmap(new Blob([b.slice(i, end)], { type: 'image/jpeg' })); if (Math.min(im.width, im.height) >= 300) out.push(im); } catch { /* not a picture the browser can read */ } }
    at = end;
  }
  return out;
}

// Projective map that takes the unit square to four corners (clockwise from top left).
export function homography([a, b, c, d]) {
  const sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], dx1 = b[0] - c[0], dx2 = d[0] - c[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], q = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / q, h = (dx1 * sy - sx * dy1) / q;
  return (u, v) => { const w = g * u + h * v + 1; return [((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + h * d[0]) * v + a[0]) / w, ((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + h * d[1]) * v + a[1]) / w]; };
}

export class SheetView {
  // go(id): opens a named example in the CT and MRI tab
  constructor(root, { go, back }) {
    this.root = root; this.go = go; this.$ = (s) => root.querySelector(s); this.pages = []; this.level = 0; this.width = 1; this.invert = false;
    root.innerHTML = `<section class="pane"><div class="bar"><select id="sh-page" aria-label="Page"></select><button class="btn" id="sh-turn" type="button">Rotate</button><label>Rows <input id="sh-rows" type="number" min="1" max="12" value="4"></label><label>Columns <input id="sh-cols" type="number" min="1" max="12" value="5"></label><div class="grow"></div><button class="btn quiet" id="sh-back" type="button">Back to X-ray</button></div>
      <div class="stage"><canvas id="sh-cv"></canvas></div><div class="bar foot"><p class="soft">Drag the four blue corners onto the corners of the printed sheet, set the rows and columns, then tap a picture.</p></div></section>
      <section class="pane"><div class="bar"><button class="btn" id="sh-prev" type="button">Previous</button><button class="btn" id="sh-next" type="button">Next</button><span id="sh-no" class="soft"></span><div class="grow"></div><label class="check"><input type="checkbox" id="sh-inv">Invert</label></div>
      <div class="stage"><canvas id="sh-big"></canvas></div><div class="bar foot sh-sl"><label>Brightness <input type="range" id="sh-level" min="-0.5" max="0.5" step="0.01" value="0"></label><label>Contrast <input type="range" id="sh-width" min="0.5" max="3" step="0.05" value="1"></label></div>
      <div class="sh-info"><h2>These are photos of printed slices, not the scan itself</h2>
      <p>You can look through the slices here. They cannot be turned into this patient’s 3D bones: a printed sheet holds only some of the slices, the real distances between them are missing, and glare, angle and printing change the grey levels. A 3D model made from it would be invented.</p>
      <p><b>What does work:</b> ask the hospital or scan centre for the scan as DICOM files, on a CD, USB stick or link. Open that folder in “CT and MRI” and it is shown in 3D.</p>
      <p>For learning the anatomy, open a named example of another person:</p><div class="row">${[['spine', 'Spine'], ['brain', 'Brain MRI'], ['head', 'Head'], ['chest', 'Chest']].map(([k, n]) => `<button class="btn" type="button" data-go="${k}">${n}</button>`).join('')}</div>
      <p class="soft">The picture stays on this device. If it shows a name or ID, crop that off before you share it.</p></div></section>`;
    const c = this.cv = this.$('#sh-cv'); c.style.touchAction = 'none';
    root.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go)); this.$('#sh-back').onclick = back;
    this.$('#sh-page').onchange = (e) => this.show(+e.target.value); this.$('#sh-turn').onclick = () => { this.pages[this.page].turn = ((this.pages[this.page].turn ?? 0) + 1) % 4; this.show(this.page); };
    for (const id of ['rows', 'cols']) this.$(`#sh-${id}`).onchange = (e) => { const v = e.target.value = Math.min(12, Math.max(1, Math.round(+e.target.value) || 1)); this[id] = v; this.tile = Math.min(this.tile, this.rows * this.cols - 1); this.paint(); this.big(); };
    this.$('#sh-prev').onclick = () => this.step(-1); this.$('#sh-next').onclick = () => this.step(1);
    this.$('#sh-inv').onchange = (e) => { this.invert = e.target.checked; this.tone(); }; this.$('#sh-level').oninput = (e) => { this.level = +e.target.value; this.tone(); }; this.$('#sh-width').oninput = (e) => { this.width = +e.target.value; this.tone(); };
    this.rows = 4; this.cols = 5; this.tile = 0;
    c.addEventListener('pointerdown', (e) => { if (!this.src) return; const p = this.at(e); const k = this.quad.findIndex((q) => Math.hypot((q[0] - p[0]) * this.s, (q[1] - p[1]) * this.s) < 22); if (k >= 0) { this.drag = k; c.setPointerCapture(e.pointerId); return; } const t = this.find(p); if (t >= 0) { this.tile = t; this.paint(); this.big(); } });
    c.addEventListener('pointermove', (e) => { if (this.drag === undefined) return; const p = this.at(e); this.quad[this.drag] = [Math.min(this.src.width, Math.max(0, p[0])), Math.min(this.src.height, Math.max(0, p[1]))]; this.paint(); });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { if (this.drag !== undefined) { this.drag = undefined; this.big(); } });
    new ResizeObserver(() => { this.paint(); this.tone(); }).observe(c.parentElement);
  }

  async open(file) {
    const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf'; let list;
    if (pdf) { list = await pdfPhotos(file); if (!list.length) throw new Error('No X-ray or scan pictures were found in this PDF. It may be a written report. Open the X-ray or scan itself, or a screenshot of the page that shows it.'); }
    else { try { list = [await createImageBitmap(file)]; } catch { throw new Error('This file could not be read as a picture. Use JPEG, PNG or PDF.'); } }
    this.pages = list.map((im) => ({ im, turn: 0 })); this.$('#sh-page').innerHTML = list.map((_, i) => `<option value="${i}">Picture ${i + 1} of ${list.length}</option>`).join(''); this.$('#sh-page').hidden = list.length < 2; this.tile = 0; this.show(0);
  }

  show(i) {
    this.page = i; const { im, turn } = this.pages[i], k = Math.min(1, 3000 / Math.max(im.width, im.height)), w = Math.round(im.width * k), h = Math.round(im.height * k), c = document.createElement('canvas'); c.width = turn % 2 ? h : w; c.height = turn % 2 ? w : h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.translate(c.width / 2, c.height / 2); x.rotate(turn * Math.PI / 2); x.drawImage(im, -w / 2, -h / 2, w, h); this.src = c; this.px = x.getImageData(0, 0, c.width, c.height);
    const m = 0.03; this.quad = [[m, m], [1 - m, m], [1 - m, 1 - m], [m, 1 - m]].map(([a, b]) => [a * c.width, b * c.height]); this.paint(); this.big();
  }

  at(e) { const b = this.cv.getBoundingClientRect(); return [(e.clientX - b.left - this.ox) / this.s, (e.clientY - b.top - this.oy) / this.s]; }
  cell(t) { const r = Math.floor(t / this.cols), c = t % this.cols, H = homography(this.quad); return [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]].map(([u, v]) => H(u / this.cols, v / this.rows)); }
  find(p) { for (let t = 0; t < this.rows * this.cols; t++) { const q = this.cell(t); if (q.every((a, i) => { const b = q[(i + 1) % 4]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0; })) return t; } return -1; }
  step(d) { const n = this.rows * this.cols; this.tile = (this.tile + d + n) % n; this.paint(); this.big(); }

  paint() {
    const c = this.cv, W = c.parentElement.clientWidth, H = c.parentElement.clientHeight, r = devicePixelRatio; if (!this.src || !W || !H) return; c.width = W * r; c.height = H * r; c.style.width = `${W}px`; c.style.height = `${H}px`;
    const s = this.s = Math.min(W / this.src.width, H / this.src.height) * 0.97, x = c.getContext('2d'); this.ox = (W - this.src.width * s) / 2; this.oy = (H - this.src.height * s) / 2; x.setTransform(r * s, 0, 0, r * s, r * this.ox, r * this.oy); x.drawImage(this.src, 0, 0);
    const F = homography(this.quad), line = (a, b) => { x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); }; x.strokeStyle = 'rgba(124,192,255,.55)'; x.lineWidth = 1 / s;
    for (let i = 0; i <= this.cols; i++) line(F(i / this.cols, 0), F(i / this.cols, 1)); for (let i = 0; i <= this.rows; i++) line(F(0, i / this.rows), F(1, i / this.rows));
    x.strokeStyle = '#ffd27a'; x.lineWidth = 3 / s; x.beginPath(); this.cell(this.tile).forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); x.stroke();
    x.fillStyle = '#7cc0ff'; for (const p of this.quad) { x.beginPath(); x.arc(...p, 9 / s, 0, 7); x.fill(); }
  }

  // The chosen slice, straightened.
  big() {
    if (!this.src) return; const q = this.cell(this.tile), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), w = Math.max(d(q[0], q[1]), d(q[3], q[2])), h = Math.max(d(q[0], q[3]), d(q[1], q[2])), k = 900 / Math.max(w, h, 1), W = this.bw = Math.max(1, Math.round(w * k)), H = this.bh = Math.max(1, Math.round(h * k));
    const F = homography(q), S = this.px, D = S.data, g = this.gray = new Uint8ClampedArray(W * H);
    const L = (i) => D[i * 4] * 0.299 + D[i * 4 + 1] * 0.587 + D[i * 4 + 2] * 0.114;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [a, b] = F((x + 0.5) / W, (y + 0.5) / H), X = Math.min(S.width - 2, Math.max(0, a - 0.5)), Y = Math.min(S.height - 2, Math.max(0, b - 0.5)), i = Math.floor(X), j = Math.floor(Y), f = X - i, e = Y - j, n = j * S.width + i; g[y * W + x] = (L(n) * (1 - f) + L(n + 1) * f) * (1 - e) + (L(n + S.width) * (1 - f) + L(n + S.width + 1) * f) * e; }
    this.$('#sh-no').textContent = `Picture ${this.tile + 1} of ${this.rows * this.cols}`; this.tone();
  }

  tone() {
    if (!this.gray) return; const c = this.$('#sh-big'), P = c.parentElement, W = P.clientWidth, H = P.clientHeight; if (!W || !H) return; c.width = this.bw; c.height = this.bh; const x = c.getContext('2d'), d = x.createImageData(this.bw, this.bh);
    this.gray.forEach((g, i) => { let v = ((g / 255 - 0.5) * this.width + 0.5 + this.level) * 255; if (this.invert) v = 255 - v; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; }); x.putImageData(d, 0, 0);
    const s = Math.min(W / this.bw, H / this.bh); c.style.width = `${this.bw * s}px`; c.style.height = `${this.bh * s}px`; c.style.left = `${(W - this.bw * s) / 2}px`; c.style.top = `${(H - this.bh * s) / 2}px`;
  }
}
