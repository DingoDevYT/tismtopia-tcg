// Pack opening motion, layered over the screens js/packs.js draws (viewOpen; the free starter packs use the same screens).
// Cut: the pack wobbles and glints while it waits, glows brighter, trembles and leaks light from the seam as you cut, sparks trail the blade.
// Tear: foil shreds and sparks fly off the seam, a flare runs along it and light shoots out of the open pouch.
// Reveal: each card flips off the stack with a tier-coloured aura behind it, a shine sweep, stars that pop in one by one and a particle
// burst that grows with the stars (rings from 3★, flash and shake at 4★ and 5★, drifting sparkles after a 5★, gold confetti for a God pack).
// 4★/5★ cutscene: the screen darkens and light streams into the face-down card until it bursts. Summary: the pulls cascade in, NEW ones pop.
// All of it is decoration: it reads ui.open and never changes it, and every tap still advances straight away. Particles draw on one
// canvas in #fx that only runs while something is alive and goes away with the view. Reduced motion: no canvas, no flips, only fades.
(() => {
  if (typeof viewOpen !== 'function' || typeof render !== 'function') return;
  const R = Math.random, rr = (a, b) => a + R() * (b - a), any = a => a[(R() * a.length) | 0], TAU = Math.PI * 2;
  const dark = () => document.documentElement.dataset.theme === 'dark';

  // Colours by stars (0-5): plain, gold, holo, reverse holo (silver-lilac), full art (violet), rainbow. God packs are gold.
  const PAL = [
    ['#ffffff', '#cfdcff'],
    ['#ffe27a', '#ffd36b', '#f2b51e', '#fff3b0'],
    ['#ff5fa2', '#3dc7ff', '#ffd21e', '#6dffb0', '#ffffff'],
    ['#b9a5ff', '#d9ceff', '#9fc4ff', '#ffffff', '#8f75ff'],
    ['#b06bff', '#ff6fd8', '#ffd36b', '#ffffff', '#7fa8ff'],
    ['#ff6f91', '#ffb86b', '#ffe66b', '#7dff9a', '#6bd5ff', '#9d8bff', '#ff8be0', '#ffffff'],
  ];
  const GOLD = ['#ffcf3a', '#fff2b0', '#ffe27a', '#ffffff', '#f2a91e'];
  // The light theme gets deeper colours: pale light vanishes against a pale page.
  const PAL_L = [
    ['#8fa3d6', '#b5c3e8'],
    ['#f2b51e', '#e09a00', '#ffcf3a'],
    ['#ff3d8b', '#1fb0f0', '#f5b800', '#2ed889', '#8a5cff'],
    ['#8a6bff', '#6f8dff', '#b49cff', '#5a7bff'],
    ['#a050ff', '#ff4fcf', '#f5b800', '#6a8cff'],
    ['#ff4f7e', '#ff9a3c', '#f5c800', '#33d47a', '#2fb5ef', '#7d6bff', '#ff5fd0'],
  ];
  const GOLD_L = ['#f2b51e', '#e09a00', '#ffcf3a', '#c98a00'];
  const pal = (s, god) => (dark() ? (god ? GOLD : PAL[s]) : (god ? GOLD_L : PAL_L[s]));
  const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const rgba = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  const shade = (h, k) => { const n = parseInt(h.slice(1), 16); return hex((n >> 16) * k, ((n >> 8) & 255) * k, (n & 255) * k); };

  // ---------------- particles: one canvas in #fx, drawn only while something is alive ----------------
  const fx = { cv: null, g: null, w: 0, h: 0, dpr: 1, parts: [], ems: [], raf: 0, t: 0, held: false };
  const MAX = 700, sprites = new Map();
  function glow(col) { // a soft dot, drawn once per colour and stamped with drawImage: white-hot core on dark, solid colour on light
    const d = dark(), key = col + d; let s = sprites.get(key); if (s) return s;
    s = document.createElement('canvas'); s.width = s.height = 64;
    const g = s.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (d) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.16, col); gr.addColorStop(0.42, rgba(col, 0.32)); }
    else { gr.addColorStop(0, col); gr.addColorStop(0.22, rgba(col, 0.85)); gr.addColorStop(0.5, rgba(col, 0.18)); }
    gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); sprites.set(key, s); return s;
  }
  function surface() {
    if (!fx.cv) { fx.cv = document.createElement('canvas'); fx.cv.className = 'mp-canvas'; fx.cv.setAttribute('aria-hidden', 'true'); fx.g = fx.cv.getContext('2d'); }
    const layer = document.getElementById('fx') || document.body;
    if (fx.cv.parentNode !== layer) layer.appendChild(fx.cv);
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    if (w !== fx.w || h !== fx.h || dpr !== fx.dpr) {
      Object.assign(fx, { w, h, dpr }); fx.cv.width = Math.round(w * dpr); fx.cv.height = Math.round(h * dpr);
      fx.cv.style.width = w + 'px'; fx.cv.style.height = h + 'px';
    }
    return fx.g;
  }
  const add = p => { if (fx.parts.length < MAX) fx.parts.push(Object.assign({ age: 0, vx: 0, vy: 0, gy: 0, drag: 0, rot: 0, vr: 0, ph: 0, vf: 0, size: 2, delay: 0 }, p, { px: p.x, py: p.y })); };
  const emit = (dur, fn) => { fx.ems.push({ age: 0, dur, fn, acc: 0 }); };
  // Effects timed to the CSS (a burst as the card turns face up) wait on the same clock as the particles, so a paused tab pauses both.
  fx.clock = 0; fx.queue = [];
  const later = (ms, fn) => { fx.queue.push({ at: fx.clock + ms / 1000, fn }); wake(); };
  const busy = () => fx.parts.length || fx.ems.length || fx.queue.length;
  function wake() { if (!fx.raf && !fx.held && busy()) { surface(); fx.t = performance.now(); fx.raf = requestAnimationFrame(tick); } }
  function tick(now) {
    fx.raf = 0;
    step(Math.min(0.05, Math.max(0, (now - fx.t) / 1000))); fx.t = now; draw();
    if (busy()) fx.raf = requestAnimationFrame(tick);
    else { fx.g.setTransform(1, 0, 0, 1, 0, 0); fx.g.clearRect(0, 0, fx.cv.width, fx.cv.height); fx.cv.remove(); }
  }
  function halt() { cancelAnimationFrame(fx.raf); fx.raf = 0; fx.parts = []; fx.ems = []; fx.queue = []; fx.cv?.remove(); }
  function step(dt) {
    fx.clock += dt;
    if (fx.queue.length) { const due = fx.queue.filter(q => q.at <= fx.clock); fx.queue = fx.queue.filter(q => q.at > fx.clock); due.forEach(q => q.fn()); }
    for (const e of fx.ems) { e.age += dt; e.fn(dt, e); }
    fx.ems = fx.ems.filter(e => e.age < e.dur);
    for (const p of fx.parts) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age += dt; p.px = p.x; p.py = p.y;
      if (p.k === 'in') { // streams spiralling into a point, faster as they close in
        p.vrad *= Math.exp(1.9 * dt); p.r += p.vrad * dt; p.a += p.va * dt * (1 + 160 / (p.r + 30));
        p.x = p.cx + Math.cos(p.a) * p.r; p.y = p.cy + Math.sin(p.a) * p.r;
        if (p.r < 18) p.life = Math.min(p.life, p.age);
        continue;
      }
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy = p.vy * d + p.gy * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.ph += p.vf * dt;
    }
    fx.parts = fx.parts.filter(p => p.age < p.life);
  }
  function draw() {
    const g = surface(), D = fx.dpr, dk = dark(), light = dk ? 'lighter' : 'source-over';
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, fx.w, fx.h);
    for (const p of fx.parts) {
      if (p.delay > 0) continue;
      const k = p.age / p.life, out = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1, inn = Math.min(1, p.age / (p.fadeIn || 0.0001));
      const a = out * inn;
      if (p.k === 'spark' || p.k === 'in') { // a slim diamond stretched along its motion, with a glow at the head on dark
        g.globalCompositeOperation = light;
        const dx = p.x - p.px, dy = p.y - p.py, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const L = Math.min(p.size * 11, Math.max(p.size * 2.4, d * (p.k === 'in' ? 2.6 : 1.9))), W = p.size * (dk ? 0.9 : 1.1);
        g.globalAlpha = a; g.fillStyle = p.col; g.beginPath();
        g.moveTo(p.x + ux * W * 1.4, p.y + uy * W * 1.4); g.lineTo(p.x - uy * W, p.y + ux * W); g.lineTo(p.x - ux * L, p.y - uy * L); g.lineTo(p.x + uy * W, p.y - ux * W); g.closePath(); g.fill();
        if (dk) { const s = p.size * 3.4; g.drawImage(glow(p.col), p.x - s, p.y - s, s * 2, s * 2); }
      } else if (p.k === 'glint' || p.k === 'mote') { // a four-point twinkle; glints swell and shrink once, motes keep twinkling as they drift
        g.globalCompositeOperation = light;
        const s = p.k === 'glint' ? p.size * Math.sin(Math.PI * Math.min(1, k)) : p.size * (0.55 + 0.45 * Math.sin(p.ph + p.age * 7)) * inn * out, sp = glow(p.col);
        if (s < 0.3) continue;
        g.globalAlpha = 1; g.setTransform(D, 0, 0, D, D * p.x, D * p.y); g.rotate(p.rot);
        g.drawImage(sp, -s * 2.2, -s * 0.22, s * 4.4, s * 0.44); g.drawImage(sp, -s * 0.22, -s * 2.2, s * 0.44, s * 4.4); g.drawImage(sp, -s * 0.6, -s * 0.6, s * 1.2, s * 1.2);
        g.setTransform(D, 0, 0, D, 0, 0);
      } else if (p.k === 'ring') { // a shockwave: a soft wide band with a thin bright edge, thinning as it spreads
        g.globalCompositeOperation = light;
        const e = 1 - (1 - k) ** 3, r = p.r0 + (p.r1 - p.r0) * e, al = (1 - k) * (p.alpha || 0.8) * (dk ? 1 : 0.5);
        g.strokeStyle = p.col; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU);
        g.globalAlpha = al * 0.22; g.lineWidth = p.size * 4 * (1 - k * 0.6); g.stroke();
        g.globalAlpha = al; g.lineWidth = Math.max(0.5, p.size * 0.6 * (1 - k)); g.stroke();
      } else { // shard / confetti: a foil flake turning in 3D (squashed on one axis), catching the light when it's edge-on
        g.globalCompositeOperation = 'source-over';
        const f = Math.cos(p.ph), c = Math.cos(p.rot), s = Math.sin(p.rot), sq = Math.max(0.06, Math.abs(f));
        g.globalAlpha = a; g.fillStyle = sq < 0.3 ? '#ffffff' : f > 0 ? p.col : p.col2 || p.col;
        g.setTransform(D * c, D * s, -D * s * sq, D * c * sq, D * p.x, D * p.y); g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.setTransform(D, 0, 0, D, 0, 0);
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }

  // ---------------- particle recipes ----------------
  function burst(rect, n, cols, o = {}) { // sparks thrown out from the card's edges (never across its face)
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, P = 2 * (rect.width + rect.height);
    for (let i = 0; i < n; i++) {
      let t = R() * P, x, y;
      if (t < rect.width) { x = rect.left + t; y = rect.top; } else if ((t -= rect.width) < rect.height) { x = rect.right; y = rect.top + t; }
      else if ((t -= rect.height) < rect.width) { x = rect.right - t; y = rect.bottom; } else { x = rect.left; y = rect.bottom - (t - rect.width); }
      const a = Math.atan2(y - cy, x - cx) + rr(-0.35, 0.35), v = rr(o.v0 ?? 240, o.v1 ?? 820);
      add({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rr(0, 100), drag: o.drag ?? 3.2, gy: o.gy ?? 240, life: rr(0.55, 1.15) * (o.life || 1), size: rr(1.2, 2.8) * (o.size || 1), col: any(cols), delay: o.delay || 0 });
    }
  }
  function glints(rect, n, cols, delay = 0) { // twinkles scattered round the card's edge
    for (let i = 0; i < n; i++) {
      const side = R(), m = 0.08 * rect.width, x = side < 0.5 ? rect.left + rr(-m, rect.width + m) : any([rect.left - rr(0, m), rect.right + rr(0, m)]), y = side < 0.5 ? any([rect.top - rr(0, m), rect.bottom + rr(0, m)]) : rect.top + rr(0, rect.height);
      add({ k: 'glint', x, y, life: rr(0.45, 0.85), size: rr(9, 18), rot: rr(-0.3, 0.3), col: any(cols), delay: delay + rr(0, 0.45) });
    }
  }
  const ring = (x, y, col, r0, r1, life, size, delay = 0, alpha = 0.8) => add({ k: 'ring', x, y, col, r0, r1, life, size, delay, alpha });
  function shreds(x0, x1, y, tone, n) { // foil flakes off the cut, in the colours of the strip that tore off, plus silver foil
    const cols = [...(tone.strip || [tone.main, shade(tone.main, 1.3)]), '#e9eef7', '#c7cfdc'];
    for (let i = 0; i < n; i++) {
      const x = rr(x0, x1), toRight = (x - x0) / Math.max(1, x1 - x0), c = any(cols);
      add({ k: 'shard', x, y: y + rr(-3, 3), vx: rr(-260, 260) + toRight * 160, vy: -rr(220, 760), gy: 1500, drag: 1.1, rot: rr(0, TAU), vr: rr(-11, 11), ph: rr(0, TAU), vf: rr(8, 22) * (R() < 0.5 ? -1 : 1), w: rr(4, 10), h: rr(2.5, 6), col: c, col2: shade(c, 0.62), life: rr(0.9, 1.5) });
    }
  }
  // The pack art's own colours (sampled once per pack): its main hue for the glow, and the top strip's colours for the shreds.
  const tones = {};
  function packTone(o, img) {
    if (o.god) return { main: '#ffcf3a', strip: GOLD.slice(0, 3) };
    if (tones[o.pack]) return tones[o.pack];
    const fallback = { main: PACKS.find(p => p.id === o.pack)?.colour || '#5b6cff', strip: null };
    if (!img?.complete || !img.naturalWidth) return fallback;
    try {
      const W = 16, H = 28, cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, strip = [];
      let r = 0, gr = 0, b = 0, w = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, A = d[i + 3]; if (A < 128) continue;
        const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), k = (mx ? (mx - mn) / mx : 0) ** 2 * (mx / 255) + 0.004;
        r += d[i] * k; gr += d[i + 1] * k; b += d[i + 2] * k; w += k;
        if (y < H * 0.14 && x % 2 === 0) strip.push(hex(d[i], d[i + 1], d[i + 2]));
      }
      return (tones[o.pack] = { main: w ? hex(r / w, gr / w, b / w) : fallback.main, strip: strip.length > 3 ? strip : null });
    } catch { return (tones[o.pack] = fallback); } // a tainted image: the pack's set colour
  }
  function confetti(n, cols) { // God pack: gold flakes drift down the whole screen
    for (let i = 0; i < n; i++) {
      const c = any(cols);
      add({ k: 'shard', x: rr(0, fx.w || innerWidth), y: -rr(10, 160), vx: rr(-60, 60), vy: rr(80, 260), gy: 260, drag: 0.9, rot: rr(0, TAU), vr: rr(-5, 5), ph: rr(0, TAU), vf: rr(5, 12), w: rr(6, 11), h: rr(3, 6), col: c, col2: shade(c, 0.7), life: rr(2.2, 3.4), delay: rr(0, 0.6) });
    }
  }
  function blade(x, y, n = 2) { // sparks off the cutting blade
    for (let i = 0; i < n; i++) add({ k: 'spark', x, y, vx: rr(-220, 60), vy: rr(-260, 120), drag: 3, gy: 900, life: rr(0.25, 0.55), size: rr(0.9, 1.8), col: any(dark() ? ['#ffffff', '#fff1c4', '#cfe6ff'] : ['#ffb51e', '#ff8a2a', '#f5c800']) });
  }
  function charge(x, y, dur, cols) { // light streams into the face-down card, faster and denser as it builds
    emit(dur, (dt, e) => {
      const k = Math.min(1, e.age / dur); e.acc += (22 + 150 * k * k) * dt;
      while (e.acc >= 1) {
        e.acc--; const a = R() * TAU, r = rr(0.34, 0.58) * Math.max(fx.w || innerWidth, fx.h || innerHeight);
        add({ k: 'in', cx: x, cy: y, a, r, vrad: -rr(150, 260) * (1 + 1.6 * k), va: rr(0.5, 1.2) * (R() < 0.5 ? -1 : 1), x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, life: 4, size: rr(1, 2.4), col: any(cols), fadeIn: 0.25 });
      }
    });
  }
  function motes(rect, dur, cols) { // after a 5★: sparkles drifting up around the card for a few seconds
    emit(dur, (dt, e) => {
      e.acc += 9 * dt * (1 - e.age / dur);
      while (e.acc >= 1) { e.acc--; add({ k: 'mote', x: rr(rect.left - 40, rect.right + 40), y: rr(rect.top, rect.bottom + 20), vx: rr(-14, 14), vy: -rr(24, 60), life: rr(1.6, 2.6), size: rr(3.5, 7), rot: rr(-0.4, 0.4), ph: R() * 6, col: any(cols), fadeIn: 0.4 }); }
    });
  }

  // ---------------- the reveal moment for one card, by stars ----------------
  const SPARKS = [0, 14, 26, 34, 64, 104], GLINTS = [0, 3, 5, 7, 10, 14];
  function revealFx(s, god, rect) {
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2, cols = pal(s, god), big = s >= 4;
    if (SPARKS[s]) burst(rect, SPARKS[s], cols, { v1: big ? 1050 : 760, life: big ? 1.25 : 1 });
    if (GLINTS[s]) glints(rect, GLINTS[s], cols, 0.08);
    if (s >= 3) ring(x, y, cols[0], rect.width * 0.35, rect.width * (big ? 2.1 : 1.4), big ? 0.9 : 0.7, big ? 6 : 3.5);
    if (big) ring(x, y, cols[1], rect.width * 0.3, rect.width * 1.5, 0.75, 3, 0.12, 0.6);
    if (s === 5) { ring(x, y, cols[4] || cols[0], rect.width * 0.25, rect.width * 2.6, 1.1, 4, 0.24, 0.55); motes(rect, 4.5, cols); }
    wake();
  }

  // ---------------- DOM touches after each render ----------------
  const ids = new WeakMap(); let nid = 0;
  const idOf = o => (ids.has(o) ? ids.get(o) : (ids.set(o, ++nid), nid));
  let last = '', lastWasCine = false;
  const clearLater = () => { fx.queue = []; };
  const seenSummary = new WeakSet();
  const el = (cls, html = '') => Object.assign(document.createElement('div'), { className: cls, innerHTML: html });
  const tierOf = c => starN(c.id, c.finish);

  function decorate() {
    const o = ui.view === 'open' ? ui.open : null;
    if (!o || !o.cards) { if (last) { last = ''; clearLater(); halt(); } return; }
    const st = $app.querySelector('.open-stage'), cine = !!st?.classList.contains('cine');
    const key = [idOf(o), o.stage, o.i, cine].join('|'), fresh = key !== last, afterCine = lastWasCine && o.stage === 'reveal' && !cine;
    if (fresh) { clearLater(); fx.ems = []; fx.parts.forEach(p => { if (p.k === 'in') p.life = Math.min(p.life, p.age + 0.12); }); }
    last = key; lastWasCine = cine;
    const fxOk = !calm && !o.demo; // the tour's look at the screens stays quiet
    if (o.stage === 'tear' && st) tearDecor(st, o);
    else if (o.stage === 'deck' && st) deckDecor(st, o);
    else if (o.stage === 'reveal' && st && cine) cineDecor(st, o, fresh && fxOk);
    else if (o.stage === 'reveal' && st) revealDecor(st, o, fresh, afterCine, fxOk);
    else if (o.stage === 'summary') summaryDecor(o, fxOk);
    wake();
  }

  // Waiting to be cut: a glow in the pack's colour breathes behind it, a gloss sweeps the foil, and the seam leaks light as you cut.
  function tearDecor(st, o) {
    const z = st.querySelector('.tear-zone'), p3 = z?.querySelector('.pack3d'); if (!p3) return;
    const img = p3.querySelector('.pack.body > img'), tint = () => z.style.setProperty('--mp-pc', packTone(o, img).main);
    tint(); if (img && !img.complete) img.addEventListener('load', tint, { once: true });
    z.prepend(el('mp-halo', '<i></i>'));
    p3.append(el('mp-gloss', '<i></i>'), el('mp-leak', '<i></i>'), el('mp-seam', '<i></i>'));
  }
  // The pack has just been torn: a flare along the cut, light out of the pouch. Then the deck glows softly in its best card's colour.
  function deckDecor(st, o) {
    const best = Math.max(...o.cards.map(tierOf)), wrap = st.querySelector('.stack-wrap');
    const leave = st.querySelector('.pack-leave'), p3 = leave?.querySelector('.pack3d');
    if (p3 && st.classList.contains('from-pack')) {
      leave.style.setProperty('--mp-pc', packTone(o, p3.querySelector('.pack.body > img')).main);
      leave.prepend(el('mp-halo mp-out', '<i></i>'));
      p3.before(el('mp-beam')); // behind the whole pouch, so the cards rise in front of it
      leave.append(el('mp-flare', '<i></i>'));
    }
    if (wrap && best >= 2) wrap.prepend(el(`mp-under mp-t${o.god ? 'g' : best}`));
  }
  // 4★/5★ cutscene: darken, a hot core behind the card, its edges leaking light, and streams of light pulled into it.
  function cineDecor(st, o, go) {
    const five = st.classList.contains('pull-5'), dur = five ? 3.2 : 2.3, card = st.querySelector('.cine-card');
    st.style.setProperty('--mp-dur', dur + 's'); st.classList.add(five ? 'mp-t5' : 'mp-t4'); if (o.god) st.classList.add('mp-tg');
    st.prepend(el('mp-vig')); card?.before(el('mp-core')); card?.append(el('mp-rim'));
    if (go && card) { const r = card.getBoundingClientRect(); charge(r.left + r.width / 2, r.top + r.height / 2, dur - 0.15, pal(five ? 5 : 4, o.god)); }
  }
  function revealDecor(st, o, fresh, afterCine, fxOk) {
    const cur = o.cards[o.i], s = tierOf(cur), stack = st.querySelector('.stack'), card = stack?.querySelector(':scope > .card');
    st.classList.add('mp-t' + s); if (o.god) st.classList.add('mp-tg');
    const wrap = st.querySelector('.stack-wrap'); wrap?.prepend(el('mp-aura' + (fresh ? ' mp-in' : '')));
    if (!fresh || !card) return;
    const first = st.classList.contains('first-flip');
    // every card after the first turns over off the stack too (packs.js flips only the first); 2★ and 3★ lift a moment first
    if (!first && !afterCine && !calm) { st.classList.add('mp-flip'); stack.append(el('flip-back mp-fb')); }
    if (afterCine) st.classList.add('mp-from-cine');
    const face = first ? 450 : afterCine ? 0 : s >= 2 ? 430 : 250; // ms until the face shows
    st.style.setProperty('--mp-face', face + 'ms');
    if (calm) return;
    card.append(el('mp-shine', '<i></i>'));
    if (afterCine) card.append(el('mp-heat'));
    starPop(st.querySelector('.pull-tag'));
    if (s >= 3) st.append(el('mp-flash'));
    if (s >= 4) st.classList.add('mp-shake');
    if (!fxOk) return;
    later(face + 40, () => { if (!card.isConnected) return; revealFx(s, o.god, card.getBoundingClientRect()); });
    if (o.god && o.i === 0) later(face, () => { confetti(90, GOLD); wake(); });
  }
  // The stars pop in one by one, then the finish name.
  function starPop(tag) {
    if (!tag) return; let n = 0;
    for (const t of [...tag.childNodes]) {
      if (t.nodeType !== 3 || !/[★☆]/.test(t.data)) continue;
      const f = document.createDocumentFragment(), m = t.data.match(/^([★☆]+)(.*)$/s);
      if (!m) continue;
      for (const ch of m[1]) f.append(Object.assign(document.createElement('span'), { className: 'mp-star', textContent: ch, style: `--i:${n++}` }));
      if (m[2]) f.append(Object.assign(document.createElement('span'), { className: 'mp-fin', textContent: m[2], style: `--i:${n}` }));
      t.replaceWith(f);
    }
    tag.classList.add('mp-pop');
  }
  // Summary: the five (or more) cascade in once; the NEW ones pop their badge, the big ones get a shine and a few glints as they land.
  function summaryDecor(o, fxOk) {
    const grid = $app.querySelector('.pull-grid'); if (!grid) return;
    const pulls = [...grid.querySelectorAll(':scope > .pull')], gap = Math.min(85, 1100 / Math.max(1, pulls.length));
    pulls.forEach((p, k) => { if (o.cards[k]?.isNew) p.classList.add('mp-new'); });
    if (seenSummary.has(o)) return; seenSummary.add(o); // the deal-in plays once, not again when Sell redraws the screen
    grid.classList.add('mp-cascade');
    const end = Math.round(pulls.length * gap + 250) + 'ms'; // the buttons come up once the cards are down
    $app.querySelectorAll('[data-act="sell-all-pulls"], .pull-grid ~ .row2, .pull-grid ~ .onb-row').forEach(b => { b.classList.add('mp-late-in'); b.style.setProperty('--mp-end', end); });
    pulls.forEach((p, k) => {
      const c = o.cards[k]; p.style.setProperty('--mp-i', k); p.style.setProperty('--mp-gap', gap + 'ms');
      const s = c ? tierOf(c) : 0, cardEl = p.querySelector(':scope > .card');
      if (s >= 3 && cardEl && !calm) cardEl.append(el('mp-shine mp-late', '<i></i>'));
      if (s >= 4 && fxOk && cardEl) later(k * gap + 420, () => { if (cardEl.isConnected) { glints(cardEl.getBoundingClientRect(), 5, pal(s, o.god)); wake(); } });
    });
  }

  // ---------------- cutting: tremble, blade sparks, and "Tap to open" cuts the seam on its own first ----------------
  let cutT = 0, autoCut = false;
  const zone = () => (ui.view === 'open' && ui.open?.stage === 'tear' ? $app.querySelector('.tear-zone') : null);
  function bladeAt(z, n) { const i = z.querySelector('.cut i'); if (!i) return; const r = i.getBoundingClientRect(); if (r.width < 2) return; blade(r.right, r.top + r.height / 2, n); wake(); }
  addEventListener('pointermove', () => { // after packs.js has moved the cut (it listens on document, this on window)
    const z = zone(); if (!z || calm || autoCut) return;
    const t = parseFloat(z.style.getPropertyValue('--tear')) || 0;
    if (t > 0) { z.classList.add('mp-cutting'); if (t > cutT + 0.01 && !ui.open.demo) bladeAt(z, 2); }
    cutT = t;
  }, { passive: true });
  const cutEnd = () => { const z = zone(); if (z && !autoCut) z.classList.remove('mp-cutting'); cutT = 0; };
  addEventListener('pointerup', cutEnd, { passive: true }); addEventListener('pointercancel', cutEnd, { passive: true });

  const tearNow = ACTS['tear-now'];
  ACTS['tear-now'] = d => {
    const z = zone(); if (!z || calm || autoCut) return autoCut ? false : tearNow(d);
    autoCut = true; z.classList.add('mp-cutting');
    const t0 = performance.now(), D = 240, o = ui.open;
    const done = () => { if (!autoCut) return; autoCut = false; if (ui.open === o && o.stage === 'tear' && z.isConnected) tearOpen(); };
    const run = now => {
      if (!autoCut) return; if (!z.isConnected || ui.open !== o) { autoCut = false; return; }
      const k = Math.min(1, (now - t0) / D), e = k * k * (3 - 2 * k); z.style.setProperty('--tear', e); if (!o.demo) bladeAt(z, 3);
      if (k < 1) requestAnimationFrame(run); else done();
    };
    requestAnimationFrame(run); setTimeout(done, D + 250); // the timer finishes it even if frames stall
    return false;
  };
  // The tear itself: shreds and sparks off the seam, measured before packs.js swaps the screen.
  const tearOpenNoMp = tearOpen;
  tearOpen = function () {
    const o = ui.open, cut = $app.querySelector('.tear-zone .cut'), r = cut?.getBoundingClientRect(), tone = o && packTone(o, $app.querySelector('.tear-zone .pack.body > img'));
    tearOpenNoMp();
    if (!r || calm || !o || o.demo) return;
    const y = r.top + r.height / 2, cols = o.god ? pal(0, true) : dark() ? ['#ffffff', '#cfe6ff', '#9fd0ff', '#ffe9a8'] : [tone.main, '#ffb51e', '#5b8dff'];
    shreds(r.left + r.width * 0.04, r.right - r.width * 0.04, y, tone, 46);
    for (let i = 0; i < 26; i++) { const x = rr(r.left, r.right); add({ k: 'spark', x, y, vx: rr(-160, 160), vy: -rr(160, 620), drag: 2.6, gy: 700, life: rr(0.4, 0.9), size: rr(1, 2.2), col: any(cols) }); }
    wake();
  };

  const renderNoMp = render;
  render = function () { renderNoMp(); try { decorate(); } catch (e) { console.warn('motion-packs', e); } };
  addEventListener('resize', () => { if (fx.raf) surface(); });

  // Test hook (review/packs-harness.html): freeze the canvas, step it by hand, or fire a reveal burst.
  window.mpPackFx = {
    pause() { fx.held = true; cancelAnimationFrame(fx.raf); fx.raf = 0; },
    resume() { fx.held = false; wake(); },
    step(ms, dt = 1 / 60) { for (let t = 0; t < ms / 1000; t += dt) step(dt); draw(); },
    cut(t) { const z = zone(); if (!z) return; z.classList.add('mp-cutting'); for (let k = 0.05; k <= t; k += 0.05) { z.style.setProperty('--tear', k); bladeAt(z, 3); step(0.016); } },
    burst(s, x, y, w = 260) { revealFx(s, false, { left: x - w / 2, right: x + w / 2, top: y - w * 0.7, bottom: y + w * 0.7, width: w, height: w * 1.4 }); },
    count: () => fx.parts.length,
  };
})();
