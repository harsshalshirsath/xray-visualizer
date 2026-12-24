const $ = (id) => document.getElementById(id), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Menu on small screens
const nav = $('nav'), menu = $('menu');
const openMenu = (on) => { nav.classList.toggle('open', on); menu.setAttribute('aria-expanded', on); };
menu.onclick = () => openMenu(!nav.classList.contains('open'));
$('links').onclick = () => openMenu(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { openMenu(false); menu.focus(); } });

// Hero: a glass lens that shows the X-ray lying exactly under the 3D bones
{
  const arm = $('arm'), lens = $('lens'), film = $('lens-film'), canvas = $('lens-gl'), HOME = [0.448, 0.42];
  let at = [...HOME], glass = null, moved = false;
  const place = () => {
    const w = arm.clientWidth, h = arm.clientHeight, d = lens.offsetWidth, box = arm.getBoundingClientRect(), wide = document.documentElement.clientWidth;
    const lo = Math.max(0.05, (d * 0.4 - box.left) / w), hi = Math.min(0.98, (wide - d * 0.4 - box.left) / w);
    at[0] = Math.min(hi, Math.max(lo, at[0])); at[1] = Math.min(0.9, Math.max(0.1, at[1]));
    const x = at[0] * w - d / 2, y = at[1] * h - d / 2;
    lens.style.transform = `translate3d(${x}px,${y}px,0)`; film.style.backgroundPosition = `${-x}px ${-y}px`; glass?.(at, d / 2 / w, w / h);
  };
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  if (gl) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 p;void main(){p=a;gl_Position=vec4(a,0.,1.);}'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision highp float; varying vec2 p; uniform sampler2D film; uniform vec2 c; uniform float r, ratio, px;
      float at(float s){ vec2 q = c + vec2(p.x, -p.y * ratio) * r * s; return texture2D(film, clamp(q, 0., 1.)).r; }
      void main(){
        float l = length(p), k = smoothstep(.82, 1., l), s = mix(.95, .86, k * k), f = .012 * k;
        vec3 v = vec3(at(s * (1. + f)), at(s), at(s * (1. - f)));
        v = pow(v, vec3(.92)) * 1.22 + vec3(.02, .028, .036);
        vec2 n = p / max(l, .001); float a = dot(n, normalize(vec2(-.6, .8)));
        v += k * (pow(max(a, 0.), 5.) * .75 + pow(max(-a, 0.), 7.) * .5) + smoothstep(.95, .99, l) * .3 + k * .07;
        v += .05 * smoothstep(.75, 0., length((p - vec2(-.25, .5)) * vec2(1., 1.7)));
        float e = 1. - smoothstep(1. - px * 1.5, 1., l); gl_FragColor = vec4(v * e, e); }`));
    gl.linkProgram(prog);
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const img = new Image(); img.src = '/about/img/film.webp';
      img.decode().then(() => {
        gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        const u = Object.fromEntries(['c', 'r', 'ratio', 'px'].map((n) => [n, gl.getUniformLocation(prog, n)]));
        glass = (c, r, ratio) => {
          const s = Math.round(lens.offsetWidth * Math.min(devicePixelRatio, 2)); if (canvas.width !== s) { canvas.width = canvas.height = s; gl.viewport(0, 0, s, s); }
          gl.uniform2f(u.c, ...c); gl.uniform1f(u.r, r); gl.uniform1f(u.ratio, ratio); gl.uniform1f(u.px, 2 / s); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        };
        place(); lens.classList.add('gl');
      }).catch(() => {});
      canvas.addEventListener('webglcontextlost', () => { glass = null; lens.classList.remove('gl'); });
    }
  }
  let from = null;
  lens.addEventListener('pointerdown', (e) => { moved = true; from = [e.clientX, e.clientY, ...at]; lens.setPointerCapture(e.pointerId); });
  lens.addEventListener('pointermove', (e) => { if (!from) return; at = [from[2] + (e.clientX - from[0]) / arm.clientWidth, from[3] + (e.clientY - from[1]) / arm.clientHeight]; place(); });
  for (const t of ['pointerup', 'pointercancel']) lens.addEventListener(t, () => { from = null; });
  lens.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key]; if (!k) return; e.preventDefault(); moved = true; at = [at[0] + k[0], at[1] + k[1]]; place(); });
  new ResizeObserver(place).observe(arm);
  // Once, on arrival, the lens slides from the fingers to the break.
  if (!calm && scrollY < 50) {
    const t0 = performance.now() + 350;
    const run = (t) => { if (moved) return; const q = Math.min(1, Math.max(0, (t - t0) / 1700)), e = 1 - (1 - q) ** 4; at = [0.74 + (HOME[0] - 0.74) * e, 0.5 + (HOME[1] - 0.5) * e]; place(); if (q < 1) requestAnimationFrame(run); };
    requestAnimationFrame(run);
  } else place();
}

// The wrist that turns: 40 pictures of the app's own 3D bones
{
  const N = 40, view = $('spin-view'), ctx = view.getContext('2d'), range = $('spin-range'), out = $('spin-out'), pics = []; let last = -1;
  const draw = () => { const a = +range.value, i = Math.round(a / 360 * N) % N; out.textContent = `${a}°`; if (i === last || !pics[i]?.complete || !pics[i].naturalWidth) return; last = i; ctx.clearRect(0, 0, 800, 800); ctx.drawImage(pics[i], 0, 0); };
  const load = () => { for (let i = 0; i < N; i++) { const p = pics[i] = new Image(); p.onload = draw; p.src = `/about/img/spin/${String(i).padStart(2, '0')}.webp`; } };
  new IntersectionObserver((e, o) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); load(); } }, { rootMargin: '900px' }).observe(view);
  range.oninput = draw; let from = null;
  view.addEventListener('pointerdown', (e) => { from = [e.clientX, +range.value]; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => { if (!from) return; range.value = ((from[1] - (e.clientX - from[0]) * 0.6) % 360 + 360) % 360; draw(); });
  for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => { from = null; });
}

// Results: one dot for each X-ray. Counts are the ones in the app's own "About and limits".
{
  const T = [
    ['Adult limbs', 'FracAtlas films kept out of training, each with one break or none', [['broken', 136, 101], ['whole', 611, 27]]],
    ['Children’s wrists', 'GRAZPEDWRI-DX films kept out of training, each with one break or none', [['broken', 160, 152], ['whole', 300, 36]]],
    ['A new source', 'OrthoFrac-XR, which the break finder never saw in training. Only unbroken films were counted.', [['whole', 576, 105]]],
    ['Weak spots', 'These are the groups to test hardest', [['broken', 22, 3, 'hip and pelvis films with a break were found'], ['whole', 115, 47, 'unbroken elbows were wrongly marked'], ['whole', 94, 61, 'unbroken children’s fingertips were wrongly marked']]],
  ];
  const tabs = $('tabs'), chart = $('chart'); let now = 0;
  const dots = (kind, n, k, width) => {
    const gap = n > 200 ? 13 : 17, cols = Math.max(10, Math.floor(width / gap)), r = gap * 0.34, rows = Math.ceil(n / cols); let s = '';
    for (let i = 0; i < n; i++) { const hit = i < k, c = kind === 'broken' ? (hit ? 'ok' : 'bad') : (hit ? 'bad' : 'calm'); s += `<circle class="${c}" cx="${(i % cols + 0.5) * gap}" cy="${(Math.floor(i / cols) + 0.5) * gap}" r="${r}"/>`; }
    return `<svg viewBox="0 0 ${cols * gap} ${rows * gap}" style="max-width:${cols * gap}px" aria-hidden="true">${s}</svg>`;
  };
  const show = () => {
    const [, src, groups] = T[now], w = chart.clientWidth;
    chart.innerHTML = groups.map(([kind, n, k, text]) => `<div class="g"><div class="g-top"><strong>${Math.round(k / n * 100)}%</strong><p>${text ?? (kind === 'broken' ? 'of broken films were found' : 'of unbroken films were wrongly marked')}<small>${k} of ${n}. ${kind === 'broken' ? 'Orange dots are missed breaks' : 'Orange dots are wrong marks'}</small></p></div>${dots(kind, n, k, w)}</div>`).join('') + `<p class="src">${src}</p>`;
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', i === now));
  };
  T.forEach(([name], i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = () => { now = i; show(); }; tabs.append(b); });
  let w = 0; new ResizeObserver(() => { if (chart.clientWidth !== w) { w = chart.clientWidth; show(); } }).observe(chart);
}

// Trial sheet: share found, with a 95% Wilson range
{
  const ids = ['n1', 'k1', 'n2', 'k2'], pc = (x) => `${Math.round(x * 100)}%`; let text = '';
  const wilson = (k, n) => { const z = 1.959964, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [Math.max(0, c - h), Math.min(1, c + h)]; };
  const put = (id, k, n) => {
    const good = n > 0 && k >= 0 && k <= n, p = k / n, [a, b] = good ? wilson(k, n) : [0, 0];
    $(id).textContent = good ? pc(p) : '–'; $(`${id}-r`).style.cssText = `left:${a * 100}%;width:${(b - a) * 100}%`; $(`${id}-p`).style.cssText = good ? `left:${p * 100}%` : 'display:none';
    $(`${id}-t`).textContent = good ? `95% range, ${pc(a)} to ${pc(b)}` : 'Check the two numbers'; return good ? `${pc(p)} (${k} of ${n}, 95% range ${pc(a)} to ${pc(b)})` : null;
  };
  const read = (id) => { const v = $(id).value.trim(); return /^\d+$/.test(v) ? +v : NaN; };
  const run = () => {
    const [n1, k1, n2, k2] = ids.map(read), a = put('sens', k1, n1), b = put('spec', n2 - k2, n2);
    for (const [i, bad] of [['n1', !(n1 > 0)], ['k1', !(k1 <= n1)], ['n2', !(n2 > 0)], ['k2', !(k2 <= n2)]]) $(i).setAttribute('aria-invalid', bad);
    text = a && b ? `X-ray Visualizer trial\nSensitivity: ${a}\nSpecificity: ${b}` : ''; $('copy').disabled = !text;
  };
  ids.forEach((i) => $(i).addEventListener('input', () => { $('sheet-note').textContent = 'Your numbers stay in this page.'; run(); })); $('sheet').onsubmit = (e) => e.preventDefault();
  $('copy').onclick = async () => { try { await navigator.clipboard.writeText(text); $('copied').textContent = 'Copied'; } catch { $('copied').textContent = 'Your browser blocked copying'; } };
  run();
}
