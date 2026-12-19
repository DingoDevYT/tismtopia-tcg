// Attack animations: code-drawn effects over the real cards (two canvases plus transforms on the card elements).
// Every frame is a pure function of time t, so review/attacks.html can scrub and capture them; the game plays them live.
// Animations are written in their own 540x640 space with the attacker at (270, 478) and the target at (270, 168); a Stage maps
// that space onto the real cards (scaled and turned to point from attacker to target). Text and falling things stay upright.
// Everything sits inside this closure so no helper name reaches the game's shared global scope.
const AttackFX = (() => {
const W = 540, H = 640, TAU = Math.PI * 2, PI = Math.PI, A0 = [270, 478], D0 = [270, 168];
const CFG = { calm: false, stills: false }; // calm: no shake or flashes; stills: capture mode skips the one-frame invert flash
// phones and low-core machines: smaller canvases (fill rate is the real cost) and fewer flame particles
const LOW = typeof matchMedia === 'function' && (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const E = {
  oC: t => 1 - (1 - t) ** 3, iC: t => t ** 3, ioC: t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2,
  oQ: t => 1 - (1 - t) ** 2, iQ: t => t * t, oE: t => t >= 1 ? 1 : 1 - 2 ** (-10 * t), iE: t => t <= 0 ? 0 : 2 ** (10 * t - 10),
  oB: (t, s = 1.7) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2, ioS: t => -(Math.cos(PI * t) - 1) / 2,
};
const env = (t, a, b, c, d) => t <= a || t >= d ? 0 : t < b ? seg(t, a, b) : t <= c ? 1 : 1 - seg(t, c, d);
const dk = (tau, d) => tau < 0 ? 0 : (1 - clamp(tau / d)) ** 2;
const spring = (tau, amp, f = 22, k = 8) => tau < 0 ? 0 : amp * Math.exp(-k * tau) * Math.sin(f * tau);
const hs = (t, at, d) => t < at ? t : t < at + d ? at : t - d; // hit-stop: time freezes for d at `at`
const nz = (t, s = 0) => Math.sin(t * 91.3 + s) * .5 + Math.sin(t * 57.1 + s * 2.3) * .3 + Math.sin(t * 133.7 + s * .7) * .2;
function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rr = (R, a, b) => a + R() * (b - a);
const _hex = new Map(), hex = c => { let v = _hex.get(c); if (!v) { if (_hex.size > 512) _hex.clear(); const n = parseInt(c.slice(1), 16); _hex.set(c, v = [n >> 16 & 255, n >> 8 & 255, n & 255]); } return v; };
const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${clamp(a)})`; };
const mix = (c1, c2, t) => { const a = hex(c1), b = hex(c2); return '#' + a.map((v, i) => Math.round(lerp(v, b[i], clamp(t))).toString(16).padStart(2, '0')).join(''); };
const ramp = (stops, t) => { t = clamp(t); for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], seg(t, stops[i - 1][0], stops[i][0])); return stops[stops.length - 1][1]; };
const pp = (p, age) => { const k = p.k || 0, f = k ? (1 - Math.exp(-k * age)) / k : age; return [p.x + p.vx * f, p.y + p.vy * f + .5 * (p.g || 0) * age * age]; }; // drag k, gravity g
let CUR = null; // the stage being drawn: screen-space helpers (fill, vig, txt) read its mapping

// ---------- drawing ----------
const _spr = {}, _soft = {};
function glowSpr(col) {
  if (_spr[col]) return _spr[col];
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(.18, rgba(col, .75)); gr.addColorStop(.45, rgba(col, .25)); gr.addColorStop(1, rgba(col, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return _spr[col] = c;
}
function glow(c, x, y, r, col, a = 1) { if (a <= .003 || r <= .5) return; const op = c.globalCompositeOperation, ga = c.globalAlpha; c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a); c.drawImage(glowSpr(col), x - r, y - r, r * 2, r * 2); c.globalCompositeOperation = op; c.globalAlpha = ga; }
function soft(c, x, y, r, col, a = 1) { // soft-edged puff (normal blending), for smoke, dust, steam
  if (a <= .003 || r <= .5) return; let s = _soft[col];
  if (!s) { s = _soft[col] = document.createElement('canvas'); s.width = s.height = 96; const g = s.getContext('2d'), gr = g.createRadialGradient(48, 48, 0, 48, 48, 48); gr.addColorStop(0, rgba(col, .95)); gr.addColorStop(.45, rgba(col, .6)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); }
  c.globalAlpha = clamp(a); c.drawImage(s, x - r, y - r, r * 2, r * 2); c.globalAlpha = 1;
}
function blob(c, x, y, r, col, a = 1) { if (a <= .003 || r <= .3) return; c.globalAlpha = clamp(a); c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.globalAlpha = 1; }
function ring(c, x, y, r, w, col, a = 1, add = true) { if (a <= .003 || r <= 0 || w <= 0) return; c.save(); if (add) c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); c.restore(); }
// a streak is a pre-drawn capsule (fading tail, bright head, optional white core) stretched between two points: no gradients per call
const _stk = {};
function streakSpr(col, core) {
  const key = col + core; if (_stk[key]) return _stk[key];
  const c = document.createElement('canvas'); c.width = 128; c.height = 32; const g = c.getContext('2d'); g.lineCap = 'round';
  const gr = g.createLinearGradient(14, 0, 114, 0); gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(1, rgba(col, 1));
  g.strokeStyle = gr; g.lineWidth = 28; g.beginPath(); g.moveTo(14, 16); g.lineTo(114, 16); g.stroke();
  if (core) { const g2 = g.createLinearGradient(14, 0, 114, 0); g2.addColorStop(.3, 'rgba(255,255,255,0)'); g2.addColorStop(1, 'rgba(255,255,255,.95)'); g.strokeStyle = g2; g.lineWidth = 11; g.stroke(); }
  return _stk[key] = c;
}
function streak(c, x1, y1, x2, y2, w, col, a = 1, core = true) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy); if (a <= .003 || w <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a); c.translate(x1, y1); c.rotate(Math.atan2(dy, dx));
  c.drawImage(streakSpr(col, core), -w / 2, -w * 16 / 28, len + w, w * 32 / 28); c.restore();
}function star(c, x, y, r, rot, col, a = 1, n = 4, inner = .16, add = true) {
  if (a <= .003 || r <= .3) return; c.save(); if (add) c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a); c.fillStyle = col; c.beginPath();
  for (let i = 0; i < n * 2; i++) { const rad = i % 2 ? r * inner : r, an = rot + i * PI / n; c.lineTo(x + Math.cos(an) * rad, y + Math.sin(an) * rad); }
  c.closePath(); c.fill(); c.restore();
}
function burst(c, x, y, r, n, jag, rot, fill, stroke, lw, a = 1, seed = 1) { // comic impact burst
  if (a <= .003 || r <= 1) return; const R = rng(seed); c.save(); c.globalAlpha = clamp(a); c.beginPath();
  for (let i = 0; i < n * 2; i++) { const rad = i % 2 ? r * (1 - jag) * rr(R, .85, 1.1) : r * rr(R, .8, 1.15), an = rot + i * PI / n; c.lineTo(x + Math.cos(an) * rad, y + Math.sin(an) * rad); }
  c.closePath(); c.lineJoin = 'round'; if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } c.fillStyle = fill; c.fill(); c.restore();
}
// tapered arc from angle a0 to a1 of radius r, max width w (tp > 1 moves the widest point toward a1)
function crescent(c, cx, cy, r, a0, a1, w, fill, a = 1, add = false, tp = 1) {
  if (a <= .003 || Math.abs(a1 - a0) < .002) return; const n = 28; c.save(); if (add) c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a); c.beginPath();
  for (let i = 0; i <= n; i++) { const u = i / n, an = lerp(a0, a1, u), ww = Math.sin(PI * u ** tp) * w / 2; c.lineTo(cx + Math.cos(an) * (r + ww), cy + Math.sin(an) * (r + ww)); }
  for (let i = n; i >= 0; i--) { const u = i / n, an = lerp(a0, a1, u), ww = Math.sin(PI * u ** tp) * w / 2; c.lineTo(cx + Math.cos(an) * (r - ww * .35), cy + Math.sin(an) * (r - ww * .35)); }
  c.closePath(); c.fillStyle = fill; c.fill(); c.restore();
}
function txt(c, s, x, y, size, o = {}) { // outlined title text, always upright on screen
  const a = o.a ?? 1; if (a <= .003) return; c.save(); c.translate(x, y); c.rotate((o.rot || 0) - (CUR ? CUR.rot : 0)); c.scale(o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1); c.globalAlpha = clamp(a);
  c.font = `${o.italic ? 'italic ' : ''}900 ${size}px 'M PLUS Rounded 1c', sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  if (o.ls) c.letterSpacing = o.ls + 'px';
  if (o.shadow) { c.fillStyle = o.shadow; c.fillText(s, 0, size * .09); }
  if (o.out2) { c.strokeStyle = o.out2; c.lineWidth = size * .42; c.strokeText(s, 0, 0); }
  if (o.out !== null) { c.strokeStyle = o.out || '#2a0b12'; c.lineWidth = o.lw ?? size * .22; c.strokeText(s, 0, 0); }
  let f = o.fill || '#fff'; if (Array.isArray(f)) { const g = c.createLinearGradient(0, -size / 2, 0, size / 2); f.forEach((col, i) => g.addColorStop(i / (f.length - 1), col)); f = g; }
  c.fillStyle = f; c.fillText(s, 0, 0); c.restore();
}
function rrect(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function poly(c, pts, fill, a = 1, stroke, lw) { if (a <= .003) return; c.globalAlpha = clamp(a); c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } c.globalAlpha = 1; }
const screen = (c, fn) => { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); fn(c.canvas.width, c.canvas.height, CUR.dpr); c.restore(); }; // draw in device pixels over the whole layer
function fill(c, col, a) { if (a <= .003) return; screen(c, (w, h) => { c.globalAlpha = clamp(a); c.fillStyle = col; c.fillRect(0, 0, w, h); }); }
function vig(c, a, col = '#000', inner = .25) {
  if (a <= .003) return; const [x, y] = CUR.toScreen(W / 2, H / 2);
  screen(c, (w, h, d) => { const R = Math.hypot(w, h) / 2, g = c.createRadialGradient(x * d, y * d, R * inner * .9, x * d, y * d, R * 1.05); g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, a)); c.fillStyle = g; c.fillRect(0, 0, w, h); });
}
// anime focus lines converging on (cx, cy); re-rolled 24 times a second so they shimmer
function focus(c, cx, cy, t, a = 1, o = {}) {
  if (a <= .003) return; const R = rng(Math.floor(t * 24) + (o.seed || 0)), n = o.n || 70, r0 = o.r0 || 150, col = o.col || '#ffffff';
  c.save(); c.globalAlpha = clamp(a); c.fillStyle = col;
  for (let i = 0; i < n; i++) { const an = R() * TAU, w = rr(R, .004, .016), r1 = r0 + rr(R, 0, 70); c.beginPath(); c.moveTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1); c.lineTo(cx + Math.cos(an - w) * 1400, cy + Math.sin(an - w) * 1400); c.lineTo(cx + Math.cos(an + w) * 1400, cy + Math.sin(an + w) * 1400); c.fill(); }
  c.restore();
}
function bolt(R, x1, y1, x2, y2, d = 60, depth = 6) { // jagged line between two points (midpoint displacement)
  let pts = [[x1, y1], [x2, y2]];
  for (let k = 0; k < depth; k++, d *= .55) { const n = [pts[0]]; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], len = Math.hypot(bx - ax, by - ay) || 1; const off = (R() - .5) * d; n.push([(ax + bx) / 2 - (by - ay) / len * off, (ay + by) / 2 + (bx - ax) / len * off], pts[i]); } pts = n; }
  return pts;
}
function path(c, pts, w, col, a = 1, add = true) { if (a <= .003) return; c.save(); if (add) c.globalCompositeOperation = 'lighter'; c.globalAlpha = clamp(a); c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); c.restore(); }

// ---------- stage ----------
const ANIMS = [];
const anim = a => ANIMS.push({ def: 'scrunge_maxos', dur: 2, seed: 7, ...a });
const blank = () => ({ x: 0, y: 0, r: 0, sx: 1, sy: 1, o: 1, f: [] });
class Stage {
  // host: a positioned element the effects cover (the game uses a full-screen layer); els: { A, D, sides: [] } card elements (A optional);
  // opt: dmg (the real damage, replaces the numbers), n (effect amounts), name / sub / img / tags (Super cut-in), camEl (also shaken), res, onDone
  constructor(host, els, opt = {}) {
    this.host = host; this.els = els; this.opt = opt;
    const hr = this.hr = host.getBoundingClientRect(); this.hw = hr.width; this.hh = hr.height; this.k = (host.offsetWidth || hr.width) / (hr.width || 1); // k: layout px per screen px (a scaled container)
    const root = this.root = document.createElement('div'); root.className = 'afx';
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4';
    root.innerHTML = '<canvas></canvas><div style="position:absolute;inset:0"></div><canvas></canvas>';
    host.append(root); this.cloneEl = root.children[1];
    const dpr = this.dpr = opt.res || Math.min(LOW ? 1.5 : 2, devicePixelRatio || 1);
    [this.bkC, this.frC] = root.querySelectorAll('canvas');
    for (const cv of [this.bkC, this.frC]) { cv.width = Math.ceil(this.hw * dpr); cv.height = Math.ceil(this.hh * dpr); cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%'; }
    this.bk = this.bkC.getContext('2d'); this.fr = this.frC.getContext('2d');
    const ctr = e => { const r = e.getBoundingClientRect(); return [r.left - hr.left + r.width / 2, r.top - hr.top + r.height / 2]; };
    if (els.A && els.D) { const a = ctr(els.A), d = ctr(els.D), vx = d[0] - a[0], vy = d[1] - a[1]; this.s = Math.hypot(vx, vy) / (A0[1] - D0[1]) || 1; this.rot = Math.atan2(vy, vx) + PI / 2; [this.ox, this.oy] = a; [this.lx, this.ly] = A0; }
    else { this.rot = 0; this.s = opt.scale || clamp(Math.min(this.hw / W, this.hh / H), .5, 1.6); this.ox = this.hw / 2; this.oy = this.hh / 2; this.lx = W / 2; this.ly = H / 2; }
    this.cos = Math.cos(this.rot); this.sin = Math.sin(this.rot);
  }
  toScreen(x, y) { const dx = (x - this.lx) * this.s, dy = (y - this.ly) * this.s; return [this.ox + dx * this.cos - dy * this.sin, this.oy + dx * this.sin + dy * this.cos]; }
  toLocal(x, y) { const dx = x - this.ox, dy = y - this.oy; return [this.lx + (dx * this.cos + dy * this.sin) / this.s, this.ly + (-dx * this.sin + dy * this.cos) / this.s]; }
  vec(x, y) { return [(x * this.cos - y * this.sin) * this.s, (x * this.sin + y * this.cos) * this.s]; } // an animation-space offset in host pixels
  rotv(x, y) { return [x * this.cos - y * this.sin, x * this.sin + y * this.cos]; } // an attacker-to-target offset inside a card (cards are drawn upright)
  name(s) { return CARD[this.c[s]?.dataset.id]?.name || ''; }
  load(a) {
    this.a = a; this.extras = []; this.c = {}; this.g = {}; this.saved = [];
    const hr = this.hr, slots = { A: this.els.A, D: this.els.D }; (this.els.sides || []).forEach((e, i) => { if (e) slots['S' + i] = e; });
    this.sides = Object.keys(slots).filter(k => k[0] === 'S');
    for (const [s, el] of Object.entries(slots)) {
      if (!el) continue;
      const r = el.getBoundingClientRect(), [x, y] = this.toLocal(r.left - hr.left + r.width / 2, r.top - hr.top + r.height / 2), w = r.width / this.s, h = r.height / this.s, k = r.width / (el.offsetWidth || r.width) / this.s;
      const chip = el.querySelector('.defb'), ch = chip && chip.getBoundingClientRect(), img = el.querySelector('.art img'), m = (img?.style.objectPosition || '').match(/([\d.]+)%\s+([\d.]+)%/);
      this.c[s] = el; this.saved.push([el, el.style.transform, el.style.opacity, el.style.filter, el.style.transition]); el.style.transition = 'none';
      this.g[s] = { k: (el.offsetWidth || r.width) / (r.width || 1), x, y, w, h, rad: (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12) * k, top: y - h / 2, bot: y + h / 2, l: x - w / 2, r: x + w / 2, rect: r,
        armor: ch ? this.toLocal(ch.left - hr.left + ch.width / 2, ch.top - hr.top + ch.height / 2) : [x + w / 2 - 16, y - h / 2 + 60],
        img: (window.ART_CACHE && img && ART_CACHE[img.src]) || img, imgEl: img, focus: m ? [m[1] / 100, m[2] / 100] : [.5, .3], artEl: el.querySelector('.art') };
    }
    this.P = a.setup ? a.setup(this, rng(a.seed)) || {} : {};
  }
  // the part of a card's art its art window shows: [sx, sy, sw, sh] in image pixels (object-fit cover plus the card's crop zoom)
  view(s) {
    const g = this.g[s], img = g && g.img; if (!img || !img.naturalWidth || !g.artEl) return null;
    const iw = img.naturalWidth, ih = img.naturalHeight, aw = g.artEl.offsetWidth, ah = g.artEl.offsetHeight, [fx, fy] = g.focus, k = +((g.imgEl?.style.transform || '').match(/scale\(([\d.]+)\)/) || [0, 1])[1];
    const s0 = Math.max(aw / iw, ah / ih), vw = aw / s0, vh = ah / s0, cx = (iw - vw) * fx + vw * fx, cy = (ih - vh) * fy + vh * fy;
    return [cx - fx * vw / k, cy - fy * vh / k, vw / k, vh / k];
  }
  // an extra copy of a card (afterimages, shatter pieces) over the board; its state is set each frame
  clone(slot, style = '') {
    const src = this.c[slot], r = this.g[slot].rect, wrap = document.createElement('div'), el = src.cloneNode(true);
    const k = this.k; wrap.style.cssText = `position:absolute;left:${(r.left - this.hr.left) * k}px;top:${(r.top - this.hr.top) * k}px;width:${r.width * k}px;height:${r.height * k}px`;
    el.className = el.className.replace(/\b(hurt|glow|jump|sel|bump|slam|pop)\b/g, '');
    el.removeAttribute('data-act'); el.style.cssText = `--cw:${r.width * k}px;position:absolute;left:0;top:0;margin:0;translate:none;scale:none;transition:none;animation:none;${style}`;
    wrap.append(el); this.cloneEl.append(wrap); const x = { el, st: null }; this.extras.push(x); return x;
  }
  render(t) {
    CUR = this; this.t = t; this.mot = CFG.calm ? 0 : 1; this.fl = CFG.calm ? .35 : 1;
    this.st = { A: blank(), D: blank() }; for (const s in this.c) this.st[s] = blank(); this.cam = { x: 0, y: 0, s: 1, r: 0, f: [] };
    for (const x of this.extras) x.st = { ...blank(), o: 0 };
    const d = this.dpr, s = this.s, c = this.cos, n = this.sin, e = this.ox - s * (this.lx * c - this.ly * n), f = this.oy - s * (this.lx * n + this.ly * c);
    for (const [g, cv] of [[this.bk, this.bkC], [this.fr, this.frC]]) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(d * s * c, d * s * n, -d * s * n, d * s * c, d * e, d * f); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; }
    this.late = []; this.a.frame(this, t, this.P, this.bk, this.fr); for (const fn of this.late) fn(); // numbers and labels go on top of everything
    for (const sl in this.c) if (this.st[sl].o > .4) { this.bk.save(); this.bk.globalCompositeOperation = 'destination-out'; this.cardSpace(this.bk, sl); this.bk.fill(); this.bk.restore(); } // the cards in play show through the back layer
    const put = (el, st, k) => { const [dx, dy] = this.vec(st.x, st.y); el.style.transform = `translate(${dx * k}px,${dy * k}px) rotate(${st.r}deg) scale(${st.sx},${st.sy})`; el.style.opacity = st.o; el.style.filter = st.f.join(' '); };
    for (const sl in this.c) put(this.c[sl], this.st[sl], this.g[sl].k);
    for (const x of this.extras) put(x.el, x.st, this.k);
    const m = this.cam, [mx, my] = this.vec(m.x, m.y), tf = `translate(${mx * this.k}px,${my * this.k}px) rotate(${m.r}deg) scale(${m.s})`;
    for (const el of [this.root, this.opt.camEl]) if (el) { el.style.transform = tf; el.style.filter = m.f.join(' '); }
    CUR = null;
  }
  destroy() {
    for (const [el, tr, op, fi, tn] of this.saved) Object.assign(el.style, { transform: tr, opacity: op, filter: fi, transition: tn });
    if (this.opt.camEl) Object.assign(this.opt.camEl.style, { transform: '', filter: '' });
    this.root.remove();
  }
  at(s) { const g = this.g[s], st = this.st[s]; return [g.x + st.x, g.y + st.y]; } // live centre of a card
  cardSpace(c, s) { const g = this.g[s], st = this.st[s]; c.translate(g.x + st.x, g.y + st.y); c.rotate(st.r * PI / 180 - this.rot); c.scale(st.sx, st.sy); rrect(c, -g.w / 2, -g.h / 2, g.w, g.h, g.rad); }
  // draw on a card in its own upright coordinates (origin at its centre), clipped to its rounded corners
  onCard(c, s, fn) { if (!this.g[s]) return; c.save(); this.cardSpace(c, s); c.clip(); fn(this.g[s].w, this.g[s].h); c.restore(); }
  bars(c, k) { if (k <= .003) return; screen(c, (w, h, d) => { const b = Math.min(64 * d, h * .09) * k; c.fillStyle = '#05060a'; c.fillRect(0, 0, w, b); c.fillRect(0, h - b, w, b); }); } // letterbox
  shake(t, at, amp, dur = .3) { const a = amp * dk(t - at, dur) * this.mot; if (!a) return; this.cam.x += nz(t * 1.2, 3) * a; this.cam.y += nz(t * 1.2, 7) * a; this.cam.r += nz(t, 11) * a * .06; }
  punch(t, at, amt = .05, dur = .35) { this.cam.s *= 1 + amt * dk(t - at, dur) * (CFG.calm ? .3 : 1); }
  flash(t, at, dur = .12, col = '#ffffff', a = .85) { fill(this.fr, col, a * dk(t - at, dur) * this.fl); }
  impact(t, at, d = .05) { if (!CFG.calm && !CFG.stills && t >= at && t < at + d) this.cam.f.push('invert(1) grayscale(1) contrast(1.8)'); }
  // standard hit reaction: knockback spring, squash, jitter, white flash, glow, shake, damage number
  hit(t, at, s = 'D', o = {}) {
    const tau = t - at; if (tau < 0 || !this.g[s]) return; const st = this.st[s], p = o.power ?? 1, d = o.dir || [0, -1];
    const kb = spring(tau, 22 * p, 19, 6.5); st.x += d[0] * kb; st.y += d[1] * kb;
    st.r += spring(tau, (o.spin ?? 3.5) * p, 16, 6);
    const sq = spring(tau, .07 * p, 32, 9); st.sx *= 1 + sq; st.sy *= 1 - sq;
    const j = dk(tau, .28) * 5 * p * this.mot; st.x += nz(t, 1) * j; st.y += nz(t, 9) * j;
    const fl = dk(tau, .16) * this.fl; if (fl > .01) st.f.push(`brightness(${1 + 2.2 * fl}) saturate(${1 - .7 * fl})`);
    const gl = dk(tau, .55); if (gl > .01 && o.glow !== false) st.f.push(`drop-shadow(0 0 ${16 * gl * this.s}px ${o.color || '#ff4060'})`);
    if (o.n != null) this.num(t, at + (o.numAt || 0), s, o.n, o);
    if (o.shake !== 0) this.shake(t, at, (o.shake ?? 6) * p, o.shakeDur ?? .32);
  }
  // damage number: overshoot pop, drift up, fade. In the game opt.dmg is the real damage, shown on the target only.
  num(t, at, s, n, o = {}) {
    if (this.opt.dmg !== undefined && typeof n === 'number') { if (s !== 'D') return; n = this.opt.dmg; }
    const tau = t - at; if (tau < 0 || tau > 1.25 || !this.g[s]) return; const g = this.g[s], size = o.size || 54, col = o.color || '#ff4060';
    const pop = tau < .18 ? E.oB(tau / .18, 3.2) : 1, rise = 50 * E.oC(seg(tau, 0, 1.25)), a = 1 - seg(tau, .85, 1.25);
    const [, uy] = this.rotv(0, -1), up = -uy >= 0 ? 1 : -1; // numbers float up the screen whichever way the attack points
    const x = g.x + (o.nx || 0) + Math.sin(tau * 3) * 3, y = g.y - 4 * up + (o.ny || 0) * up - rise * up;
    if (!this.late) return; this.late.push(() => txt(this.fr, typeof n === 'number' ? (n ? '−' + n : '0') : n, x, y, size, { s: pop, sy: pop * (1 + .12 * dk(tau, .2)), a, fill: ['#ffffff', '#fff3f0', mix(col, '#ffffff', .35)], out: mix(col, '#1a0508', .72), lw: size * .2, out2: rgba(col, .35), rot: (o.rot ?? -.06) * (1 - tau) }));
  }
  // small label pill (SHIELD BREAK, +2 BOREDOM ...)
  tag(t, at, x, y, s, col = '#ffd23f', o = {}) {
    const tau = t - at, life = o.life || 1.3; if (tau < 0 || tau > life || !this.late) return; this.late.push(() => this.tagNow(tau, life, x, y, s, col, o));
  }
  tagNow(tau, life, x, y, s, col, o) {
    const c = this.fr, pop = tau < .2 ? E.oB(tau / .2, 2.4) : 1, a = 1 - seg(tau, life - .3, life);
    c.save(); c.translate(x, y); c.rotate(-this.rot); c.translate(0, -10 * E.oC(seg(tau, 0, life))); c.scale(pop, pop); c.globalAlpha = a; c.font = `900 ${o.size || 17}px 'M PLUS Rounded 1c', sans-serif`; c.letterSpacing = '1.5px';
    const w = c.measureText(s).width + 26, h = (o.size || 17) + 14; rrect(c, -w / 2, -h / 2, w, h, h / 2); c.fillStyle = rgba('#0c0f18', .82); c.fill(); c.strokeStyle = col; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 1); c.restore();
  }
}

// Hits: generic attacks any card can use, chosen by move name or mechanic.
const contact = S => [S.g.D.x, S.g.D.bot]; // bottom edge of the target, where a lunging attacker meets it
const gapK = S => clamp((S.g.A.top - S.g.D.bot) / 100, .2, 3); // the animations assume a 100px gap between the cards

// Attacker wind-up, lunge and recovery. Returns nothing; writes into S.st.A.
function lunge(S, u, o = {}) {
  const t0 = o.t0 ?? 0, wind = o.wind ?? .2, go = o.go ?? .1, hold = o.hold ?? .06, back = o.back ?? .38, dist = (o.dist ?? 100) * gapK(S), st = S.st.A;
  const t1 = t0 + wind, t2 = t1 + go, t3 = t2 + hold, tilt = o.tilt ?? 0;
  let y = 0, s = 1, str = 0, r = 0;
  if (u < t0) return;
  if (u < t1) { const k = E.oC(seg(u, t0, t1)); y = 18 * k; s = 1 - .05 * k; r = -tilt * k; }
  else if (u < t2) { const k = seg(u, t1, t2); y = lerp(18, -dist, E.iC(k)); s = lerp(.95, 1.07, k); str = Math.sin(PI * k); r = lerp(-tilt, tilt, k); }
  else if (u < t3) { y = -dist; s = 1.07; r = tilt; }
  else { const k = seg(u, t3, t3 + back); y = lerp(-dist, 0, E.oB(k, 1.1)); s = lerp(1.07, 1, E.oC(k)); r = lerp(tilt, 0, E.oC(k)); }
  st.y += y; st.r += r; st.sx *= s * (1 - .05 * str); st.sy *= s * (1 + .1 * str);
}
// Sword-swipe arc that draws on fast and trails off (centre, radius, sweep a0 -> a1, local time tau)
function swipe(c, cx, cy, r, a0, a1, tau, o = {}) {
  const d = o.d ?? .12, life = o.life ?? .32; if (tau < 0 || tau > life) return;
  const head = E.oE(clamp(tau / d)), tail = E.iQ(clamp((tau - d * .3) / (life - d * .3)));
  const h = lerp(a0, a1, head), tl = lerp(a0, a1, tail), w = (o.w ?? 30) * (1 - .55 * seg(tau, d, life)), col = o.col || '#9fe6ff';
  c.save(); c.filter = 'blur(8px)'; crescent(c, cx, cy, r, tl, h, w * 2, col, .9, true, 2.2); c.restore();
  crescent(c, cx, cy, r, tl, h, w, col, 1, true, 2.2);
  crescent(c, cx, cy, r - w * .1, tl, h, w * .42, o.core || '#ffffff', 1, false, 2.2);
  if (tau < d * 1.4) { const hx = cx + Math.cos(h) * r, hy = cy + Math.sin(h) * r, k = 1 - tau / (d * 1.4); star(c, hx, hy, 34 * k, tau * 8, '#ffffff', 1); glow(c, hx, hy, 50 * k, col, .9); }
}
// radial spark spray: list of {an, v, w, l}
function sparks(R, n, o = {}) { return Array.from({ length: n }, () => ({ an: (o.an ?? -PI / 2) + rr(R, -1, 1) * (o.spread ?? PI), v: rr(R, o.v0 ?? 220, o.v1 ?? 560), w: rr(R, 2.5, o.w ?? 6), l: rr(R, .16, o.l ?? .34), g: o.g ?? 0 })); }
function drawSparks(c, list, x, y, tau, col = '#ffd36e', squash = 1) {
  if (tau < 0) return;
  for (const p of list) { const k = tau / p.l; if (k >= 1) continue; const d1 = p.v * p.l * E.oC(k), d0 = Math.max(0, d1 - p.v * .09 * (1 - k)), gy = p.g * tau * tau; streak(c, x + Math.cos(p.an) * d0, y + Math.sin(p.an) * d0 * squash + gy * .6, x + Math.cos(p.an) * d1, y + Math.sin(p.an) * d1 * squash + gy, p.w * (1 - k * .5), col, 1 - k * k); }
}
// soft smoke/dust puffs: {x, y, vx, vy, r, l, d}
function puffs(R, n, x, y, o = {}) { return Array.from({ length: n }, () => { const an = (o.an ?? -PI / 2) + rr(R, -1, 1) * (o.spread ?? PI); const v = rr(R, o.v0 ?? 60, o.v1 ?? 180); return { x: x + rr(R, -1, 1) * (o.jx ?? 20), y: y + rr(R, -1, 1) * (o.jy ?? 8), vx: Math.cos(an) * v, vy: Math.sin(an) * v, k: 3, r: rr(R, o.r0 ?? 12, o.r1 ?? 26), l: rr(R, .5, o.l ?? .9), d: rr(R, 0, o.delay ?? .05) }; }); }
function drawPuffs(c, list, tau, col = '#d8d2c4', a = .55) {
  for (const p of list) { const age = tau - p.d; if (age < 0 || age > p.l) continue; const k = age / p.l, [x, y] = pp(p, age); soft(c, x, y, p.r * (.7 + 1.6 * E.oC(k)), col, a * (1 - k) ** 1.5 * Math.min(1, age * 14)); }
}
function shockRing(c, x, y, tau, o = {}) { const l = o.l ?? .4; if (tau < 0 || tau > l) return; const k = tau / l; c.save(); c.translate(x, y); c.scale(1, o.flat ?? 1); ring(c, 0, 0, (o.r0 ?? 16) + (o.r ?? 150) * E.oC(k), (o.w ?? 12) * (1 - k), o.col || '#ffffff', (o.a ?? .9) * (1 - k)); c.restore(); }

anim({
  key: 'bonk', group: 'Hits', name: 'Bonk', who: 'Default for blunt hits: Bonk, Whack, Slam, Squish, Strike', atk: 'scrunge_alek', move: 'Cane Whack', dur: 1.55,
  setup: (S, R) => ({ sp: sparks(R, 18, { spread: PI * .9 }), pf: puffs(R, 8, ...contact(S), { spread: PI * .6, v0: 40, v1: 120 }) }),
  frame(S, t, P, bk, fr) {
    const I = .3, u = hs(t, I, .08), tau = u - I, [x, y] = contact(S);
    lunge(S, u, { wind: .2, go: .1, dist: 102 });
    S.hit(u, I, 'D', { n: 4, power: 1.1, color: '#ff8a3d' }); S.impact(t, I, .04); S.punch(u, I, .03);
    if (tau < 0) return;
    glow(bk, x, y, 150, '#ffb347', .8 * dk(tau, .35));
    shockRing(fr, x, y, tau, { col: '#ffe9a8', r: 150, flat: .55 });
    const bs = tau < .07 ? E.oB(tau / .07, 2.6) : 1 - .3 * seg(tau, .07, .24), ba = 1 - seg(tau, .16, .26);
    burst(fr, x, y, 84 * bs, 9, .48, .25, '#fff6d8', '#ff9f1c', 7, ba, 3); burst(fr, x, y, 50 * bs, 9, .5, .55, '#ffffff', null, 0, ba, 4);
    drawSparks(fr, P.sp, x, y, tau, '#ffd36e', .75); drawPuffs(bk, P.pf, tau);
    txt(fr, 'BONK!', x + 92, y - 22, 40, { rot: -.2, s: tau < .1 ? E.oB(tau / .1, 3) : 1 + .04 * seg(tau, .1, .6), a: 1 - seg(tau, .5, .7), fill: ['#fff7c2', '#ffb627'], out: '#3b1300', lw: 10, italic: true });
  },
});

anim({
  key: 'blade', group: 'Hits', name: 'Blade', who: 'Stab, Blade, Sword, Slash, Claw Rake, Dual Wield', atk: 'jegg_poinsettia', move: 'Royal Stab', dur: 1.75,
  setup: (S, R) => ({ sp1: sparks(R, 10, { an: -2.4, spread: .7, v1: 420 }), sp2: sparks(R, 14, { an: -.7, spread: .8, v1: 480 }), gl: Array.from({ length: 14 }, () => ({ k: R(), o: rr(R, -8, 8), d: rr(R, 0, .25) })) }),
  frame(S, t, P, bk, fr) {
    const I1 = .27, I2 = .4, u = hs(hs(t, I1, .035), I2, .09), [x, y] = S.at('D');
    lunge(S, u, { wind: .17, go: .1, dist: 64, hold: .22, tilt: 3 });
    S.hit(u, I1, 'D', { power: .5, dir: [.4, -.5], shake: 3 }); S.hit(u, I2, 'D', { n: 4, power: 1, dir: [-.4, -.6], color: '#7fd8ff' });
    S.impact(t, I2, .035); S.punch(u, I2, .03);
    const A1 = [430, -10, 250, 2.72, 1.42], A2 = [110, -10, 250, PI - 2.72, PI - 1.42];
    swipe(fr, A1[0], A1[1], A1[2], A1[3], A1[4], u - (I1 - .05), { col: '#8fe3ff', w: 30 });
    swipe(fr, A2[0], A2[1], A2[2], A2[3], A2[4], u - (I2 - .05), { col: '#8fe3ff', w: 38, life: .36 });
    // the X stays etched for a moment, glinting, then breaks into motes
    const tau = u - I2;
    if (tau > 0) {
      const a = env(tau, 0, .02, .3, .6);
      for (const [cx, cy, r, a0, a1] of [A1, A2]) {
        fr.save(); fr.globalCompositeOperation = 'lighter'; fr.globalAlpha = a; fr.lineCap = 'round'; fr.strokeStyle = '#bff1ff'; fr.lineWidth = 3 * (1 - seg(tau, .2, .6)) + .6; fr.beginPath(); fr.arc(cx, cy, r, Math.min(a0, a1) + .2, Math.max(a0, a1) - .2); fr.stroke(); fr.restore();
        for (const g of P.gl) { const age = tau - g.d; if (age < 0 || age > .5) continue; const an = lerp(a0, a1, .15 + .7 * g.k), px = cx + Math.cos(an) * (r + g.o), py = cy + Math.sin(an) * (r + g.o) - 40 * age; star(fr, px, py, 9 * (1 - age / .5), age * 6, '#e8fbff', 1 - age / .5); }
      }
      glow(fr, x, y, 130, '#7fd8ff', .7 * dk(tau, .3));
    }
    drawSparks(fr, P.sp1, 238, 160, u - I1, '#c9f3ff'); drawSparks(fr, P.sp2, 300, 165, tau, '#c9f3ff');
  },
});

anim({
  key: 'pierce', group: 'Hits', name: 'Pierce', who: 'Pierce moves: ignore armour', atk: 'lord_fey', move: 'Glowing Stare', dur: 1.9,
  setup: (S, R) => ({ ch: Array.from({ length: 26 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 70, 160), d: rr(R, 0, .3) })), sp: sparks(R, 22, { an: -PI / 2, spread: .55, v0: 300, v1: 760, w: 5 }), en: sparks(R, 10, { an: PI / 2, spread: .9, v1: 300 }) }),
  frame(S, t, P, bk, fr) {
    const F = .55, u = hs(t, F + .04, .08), g = S.g.D, ox = 270, oy = S.g.A.top - 12, col = '#d27bff';
    // charge: motes spiral in, rings tighten, a faint aim line previews the shot
    const ch = seg(u, 0, F);
    if (u < F) {
      for (let i = 0; i < 3; i++) { const k = ((u * 3.2 + i / 3) % 1); ring(fr, ox, oy, 80 * (1 - E.iQ(k)) + 6, 2.5 + 3 * k, col, k * ch); }
      streak(fr, ox, oy, ox, g.bot, 1.5, col, .5 * E.iQ(ch), false);
    }
    S.st.A.f.push(`drop-shadow(0 0 ${18 * ch}px ${col})`); S.st.A.y += 6 * E.ioS(ch) - 10 * dk(u - F, .25);
    for (const p of P.ch) { const k = seg(u, p.d, p.d + .3); if (k <= 0 || k >= 1) continue; const an = p.an + k * 2.2, rad = p.r * (1 - E.iQ(k)); glow(fr, ox + Math.cos(an) * rad, oy + Math.sin(an) * rad * .7, 10, col, k); }
    glow(fr, ox, oy, 26 + 40 * ch, col, ch * (u < F + .25 ? 1 : 0));
    star(fr, ox, oy, 30 * ch * (u < F + .2 ? 1 : 0), u * 3, '#ffffff', ch);
    // the needle: head races up through the defender and off-screen, beam lingers then thins
    const tau = u - F; if (tau < 0) return;
    const head = lerp(oy, -60, E.iQ(clamp(tau / .07))), bw = 9 * (1 - seg(tau, .12, .45));
    if (bw > 0) { fr.save(); fr.globalCompositeOperation = 'lighter'; fr.filter = 'blur(6px)'; fr.fillStyle = rgba(col, .9); fr.fillRect(ox - bw * 1.6, head, bw * 3.2, oy - head); fr.filter = 'none'; fr.fillStyle = '#ffffff'; fr.fillRect(ox - bw * .3, head, bw * .6, oy - head); fr.restore(); }
    const pass = F + .035; S.hit(u, pass, 'D', { n: 3, power: .8, color: col, dir: [0, -1] }); S.impact(t, pass, .04);
    const tp = u - pass;
    glow(fr, ox, g.bot, 70, col, dk(tp, .25)); glow(fr, ox, g.top, 110, col, dk(tp, .35)); star(fr, ox, g.top, 60 * dk(tp, .3), 0, '#ffffff', 1, 4, .12);
    drawSparks(fr, P.sp, ox, g.top, tp, '#f0c8ff'); drawSparks(fr, P.en, ox, g.bot, tp, '#f0c8ff');
    // armour badge cracks and falls away
    if (tp > 0) {
      const [ax, ay] = g.armor, k = seg(tp, 0, .15), fall = seg(tp, .45, 1.1), a = 1 - seg(tp, .9, 1.15);
      for (const side of [-1, 1]) {
        fr.save(); fr.translate(ax + side * 8 * E.oC(fall) + side * 2 * k, ay + 120 * E.iQ(fall)); fr.rotate(side * .5 * fall); fr.globalAlpha = a; fr.beginPath();
        const s = 22 * E.oB(Math.min(1, tp / .12), 2); // half a shield: top corner, middle crack, bottom point
        if (side < 0) { fr.moveTo(0, -s); fr.lineTo(-s * .9, -s * .7); fr.lineTo(-s * .85, s * .2); fr.lineTo(0, s * 1.05); fr.lineTo(s * .12, s * .4); fr.lineTo(-s * .1, 0); fr.lineTo(s * .1, -s * .45); }
        else { fr.moveTo(0, -s); fr.lineTo(s * .9, -s * .7); fr.lineTo(s * .85, s * .2); fr.lineTo(0, s * 1.05); fr.lineTo(s * .12, s * .4); fr.lineTo(-s * .1, 0); fr.lineTo(s * .1, -s * .45); }
        fr.closePath(); fr.fillStyle = '#5a6a8c'; fr.fill(); fr.strokeStyle = '#e8eeff'; fr.lineWidth = 2.5; fr.stroke(); fr.restore();
      }
      S.tag(t, pass + .12, 270, g.top - 22, 'IGNORES ARMOUR', '#e3b5ff');
    }
  },
});

anim({
  key: 'shield', group: 'Hits', name: 'Shield break', who: 'Shield Break moves', atk: 'scrunge_orpheus', move: 'Solid Strike', dur: 2,
  setup(S, R) {
    const g = S.g.D, hx = [], s = 17, [cx, cy] = contact(S);
    for (let row = -9; row <= 9; row++) for (let col = -6; col <= 6; col++) {
      const x = g.x + col * s * 1.5, y = g.y + (row + (col & 1) * .5) * s * Math.sqrt(3);
      if (((x - g.x) / 112) ** 2 + ((y - g.y) / 140) ** 2 > 1) continue;
      const d = Math.hypot(x - cx, y - cy), an = Math.atan2(y - cy, x - cx);
      hx.push({ x, y, d, an, v: rr(R, 200, 520) * (1.2 - d / 300), spin: rr(R, -9, 9), flip: rr(R, 5, 14), g: rr(R, 500, 900), born: Math.hypot(x - g.x, y - g.y) / 140 });
    }
    return { hx, cr: Array.from({ length: 9 }, (_, i) => bolt(R, cx, cy, cx + Math.cos(-PI * (i + .5) / 9) * 170, cy + Math.sin(-PI * (i + .5) / 9) * 190, 40, 4)), sp: sparks(R, 20, { spread: PI * .9, v1: 640 }) };
  },
  frame(S, t, P, bk, fr) {
    const I = .48, u = hs(t, I, .13), tau = u - I, s = 17, col = '#7fd8ff';
    lunge(S, u, { wind: .34, go: .11, dist: 100, hold: .1, back: .45 });
    const hexPath = (c, x, y, r) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(x + Math.cos(i * PI / 3) * r, y + Math.sin(i * PI / 3) * r); c.closePath(); };
    for (const h of P.hx) {
      if (tau < 0 || (t >= I && t < I + .13)) { // forming, shimmering, then cracking during the freeze
        const k = E.oB(seg(u, .05 + h.born * .22, .2 + h.born * .22), 2), sh = .55 + .45 * Math.sin(u * 9 - h.born * 6), freeze = t >= I;
        if (k <= 0) continue;
        fr.save(); fr.globalCompositeOperation = 'lighter'; hexPath(fr, h.x, h.y, (s - 1.5) * k); fr.fillStyle = rgba(freeze ? '#ffffff' : col, (freeze ? .35 : .1) + .08 * sh); fr.fill(); fr.strokeStyle = rgba(freeze ? '#ffffff' : col, .55 + .35 * sh); fr.lineWidth = 1.6; fr.stroke(); fr.restore();
      } else { // shards fly out from the contact point, flipping
        const age = tau, a = 1 - seg(age, .35, .75); if (a <= 0) continue;
        const x = h.x + Math.cos(h.an) * h.v * age, y = h.y + Math.sin(h.an) * h.v * age + .5 * h.g * age * age;
        fr.save(); fr.translate(x, y); fr.rotate(h.spin * age); fr.scale(Math.cos(h.flip * age), 1); fr.globalCompositeOperation = 'lighter'; hexPath(fr, 0, 0, s - 2); fr.fillStyle = rgba('#bfefff', .45 * a); fr.fill(); fr.strokeStyle = rgba('#ffffff', .9 * a); fr.lineWidth = 1.6; fr.stroke(); fr.restore();
      }
    }
    if (t >= I && t < I + .13) for (const b of P.cr) path(fr, b.slice(0, Math.ceil(b.length * E.oC(seg(t, I, I + .08)))), 2.5, '#ffffff', 1);
    S.hit(u, I + .0001, 'D', { n: 5, power: 1.4, color: col, shake: 9 }); S.impact(t, I, .04); S.flash(t, I + .04, .2, '#dff6ff', .5); S.punch(u, I, .05);
    if (tau >= 0) { glow(fr, ...contact(S), 170, col, dk(tau, .4)); shockRing(fr, ...contact(S), tau, { col, r: 210, w: 16, l: .45 }); drawSparks(fr, P.sp, ...contact(S), tau, '#dff6ff', .8); S.tag(t, I + .2, 270, S.g.D.top - 22, 'SHIELD BREAK', '#9fe6ff'); }
  },
});

anim({
  key: 'heavy', group: 'Hits', name: 'Heavy slam', who: 'Power 5 or more (when nothing more specific fits)', atk: 'jimmy_arhakoth', move: 'Unkillable Slam', dur: 2.1,
  setup(S, R) {
    const g = S.g.D, cracks = [];
    const crack = (x, y, an, n, w) => { const pts = [[x, y]]; for (let i = 0; i < n; i++) { an += rr(R, -.45, .45); x += Math.cos(an) * rr(R, 22, 40); y += Math.sin(an) * rr(R, 22, 40) * .8; pts.push([x, y]); if (i === 2 && n > 4) crack(x, y, an + rr(R, .5, .9) * (R() < .5 ? -1 : 1), n - 3, w * .6); } cracks.push({ pts, w }); };
    for (let i = 0; i < 11; i++) { const an = i / 11 * TAU + rr(R, -.2, .2); crack(g.x + Math.cos(an) * 60, g.y + Math.sin(an) * 80, an, 6 + (R() * 3 | 0), 7); }
    const rocks = Array.from({ length: 22 }, () => { const an = rr(R, -PI, 0), v = rr(R, 260, 620); return { x: g.x + rr(R, -70, 70), y: g.y + rr(R, -20, 100), vx: Math.cos(an) * v, vy: Math.sin(an) * v * 1.1, g: 1500, s: rr(R, 4, 11), spin: rr(R, -12, 12), n: 3 + (R() * 3 | 0) }; });
    return { cracks, rocks, pf: puffs(R, 16, g.x, g.bot - 10, { spread: PI * .7, v0: 120, v1: 300, r0: 18, r1: 34, jx: 70, l: 1.1 }), pf2: puffs(R, 10, g.x, g.top + 20, { an: PI / 2, spread: PI * .7, v0: 100, v1: 240, r0: 16, r1: 30, jx: 70 }) };
  },
  frame(S, t, P, bk, fr) {
    const I = .66, u = hs(t, I, .13), tau = u - I, st = S.st.A, g = S.g.D, dy = g.y - S.g.A.y + 10;
    // crouch, leap toward the camera, hang, slam down onto the target, hop home
    let y = 0, s = 1, r = 0;
    if (u < .17) { const k = E.oC(seg(u, 0, .17)); y = 14 * k; st.sy *= 1 - .1 * k; st.sx *= 1 + .06 * k; }
    else if (u < .5) { const k = E.oC(seg(u, .17, .5)); y = lerp(14, dy - 70, k); s = lerp(1, 1.34, k); r = -6 * k; }
    else if (u < .58) { y = dy - 70 - 6 * Math.sin(seg(u, .5, .58) * PI); s = 1.34; r = -6; }
    else if (u < I) { const k = E.iC(seg(u, .58, I)); y = lerp(dy - 70, dy, k); s = lerp(1.34, 1, k); r = lerp(-6, 2, k); }
    else if (u < I + .22) { y = dy; r = 2; st.sy *= 1 - spring(tau, .1, 30, 8); }
    else { const k = seg(u, I + .22, I + .7); y = lerp(dy, 0, E.ioC(k)) - Math.sin(k * PI) * 40; r = lerp(2, 0, k); }
    st.y += y; st.sx *= s; st.sy *= s; st.r += r;
    // target shadow grows under the falling card
    const sh = seg(u, .25, I); if (tau < 0) { bk.save(); bk.translate(g.x, g.y); bk.scale(1, .9); blob(bk, 0, 0, 120 * (1.3 - .3 * sh), '#000000', .35 * sh); bk.restore(); }
    S.hit(u, I, 'D', { n: 5, power: 1.3, dir: [0, -.25], spin: 2, size: 72, color: '#ff5a3c', shake: 16, shakeDur: .55, numAt: .05 });
    S.st.D.sx *= 1 - .07 * dk(tau, .25); S.st.D.sy *= 1 - .1 * dk(tau, .25);
    S.impact(t, I, .04); S.flash(t, I + .04, .16, '#ffffff', .8); S.punch(u, I, .09, .5);
    if (tau < 0) return;
    for (const b of P.cracks) { const k = E.oE(seg(tau, 0, .14)), a = 1 - seg(tau, .9, 1.4); const pts = b.pts.slice(0, Math.max(2, Math.ceil(b.pts.length * k))); path(bk, pts, b.w + 3, 'rgba(255,255,255,.12)', a, false); path(bk, pts, b.w, '#0b0604', a * .95, false); path(bk, pts, b.w * .22, '#ff7a2a', a * .8 * dk(tau, .45)); }
    glow(bk, g.x, g.y, 260, '#ff8a3d', .7 * dk(tau, .6));
    shockRing(bk, g.x, g.y + 40, tau, { flat: .45, r: 280, w: 18, col: '#ffe0b0', l: .55 });
    shockRing(fr, g.x, g.y, tau - .05, { r: 230, w: 10, col: '#ffffff', l: .4 });
    drawPuffs(bk, P.pf, tau, '#cfc6b8', .6); drawPuffs(fr, P.pf2, tau, '#cfc6b8', .45);
    for (const p of P.rocks) { const [x, y2] = pp(p, tau); if (tau > 1.2) continue; fr.save(); fr.translate(x, y2); fr.rotate(p.spin * tau); fr.globalAlpha = 1 - seg(tau, .8, 1.2); fr.beginPath(); for (let i = 0; i < p.n; i++) fr.lineTo(Math.cos(i / p.n * TAU) * p.s, Math.sin(i / p.n * TAU) * p.s * .8); fr.closePath(); fr.fillStyle = '#6b5a4c'; fr.fill(); fr.strokeStyle = '#2a1f18'; fr.lineWidth = 1.5; fr.stroke(); fr.restore(); }
  },
});

anim({
  key: 'charge', group: 'Hits', name: 'Charge', who: 'Running moves: Sprint, Tackle, Tumble, Zoomies, Kick, Stomp, Dive', atk: 'scrunge_maxos', move: 'Full Sprint', def: 'scrunge_toru', dur: 1.7,
  setup(S, R) { return { gh: [0, 1, 2, 3].map(() => S.clone('A')), kick: puffs(R, 10, 270, S.g.A.bot - 6, { an: PI / 2, spread: 1.1, v0: 60, v1: 160, jx: 50, delay: .25 }), hitp: puffs(R, 12, ...contact(S), { spread: PI, v0: 100, v1: 260, r0: 14, r1: 28, jx: 40 }), sp: sparks(R, 16, { spread: PI * .8, v1: 600 }), ln: Array.from({ length: 22 }, () => ({ x: rr(R, 10, 530), l: rr(R, 60, 180), v: rr(R, 900, 1600), o: R(), w: rr(R, 1.5, 4) })) }; },
  frame(S, t, P, bk, fr) {
    const I = .4, u = hs(t, I, .09), tau = u - I, gk = gapK(S);
    const pose = v => { // attacker pose at time v
      if (v < .26) { const k = seg(v, 0, .26); return { y: 10 * E.oC(k), x: Math.sin(v * 70) * 3 * k, sx: 1 + .05 * k, sy: 1 - .06 * k }; }
      if (v < I) { const k = E.iQ(seg(v, .26, I)); return { y: lerp(10, -112 * gk, k), x: 0, sx: 1 - .06 * k, sy: 1 + .12 * k }; }
      if (v < I + .1) return { y: -112 * gk, x: 0, sx: 1.06, sy: .94 };
      const k = seg(v, I + .1, I + .5); return { y: lerp(-112 * gk, 0, E.oB(k, 1.2)), x: 0, sx: 1, sy: 1 };
    };
    const p = pose(u), st = S.st.A; st.x += p.x; st.y += p.y; st.sx *= p.sx; st.sy *= p.sy;
    P.gh.forEach((gh, i) => { const q = pose(u - (i + 1) * .03), sp = clamp(Math.abs(q.y - p.y) / 40); Object.assign(gh.st, { x: q.x, y: q.y, sx: q.sx, sy: q.sy, o: sp * [.34, .2, .11, .05][i] * dk(t - I, .1), f: ['brightness(1.25) saturate(1.3) blur(1.5px)'] }); });
    // speed lines stream past during the dash
    const sl = env(u, .22, .3, I + .05, I + .25);
    for (const l of P.ln) { const y = ((l.o * 900 + u * l.v) % 900) - 130; streak(bk, l.x, y - l.l, l.x, y, l.w, '#c9d6ff', sl * .5, false); }
    drawPuffs(bk, P.kick, u, '#efe6d4', .32);
    S.hit(u, I, 'D', { n: 4, power: 1.7, dir: [.12, -1], spin: 9, shake: 10, color: '#ff8a3d' }); S.impact(t, I, .04); S.punch(u, I, .05);
    if (tau < 0) return;
    const bs = tau < .07 ? E.oB(tau / .07, 2.4) : 1 - .3 * seg(tau, .07, .24), ba = 1 - seg(tau, .15, .25);
    burst(fr, ...contact(S), 96 * bs, 11, .5, .1, '#fff3d6', '#ff7a1c', 7, ba, 9);
    drawSparks(fr, P.sp, ...contact(S), tau, '#ffd36e', .7); drawPuffs(fr, P.hitp, tau, '#e6dfd0', .5);
    shockRing(bk, ...contact(S), tau, { flat: .5, r: 200, col: '#ffe9c0' });
  },
});

anim({
  key: 'barrage', group: 'Hits', name: 'Barrage', who: 'Many hits: Barrage, Three-Way, Flourish, coin-flip moves', atk: 'scrunge_bobby', move: 'Bobby Barrage', dur: 2.1,
  setup: (S, R) => ({ hits: [.3, .44, .58, .76].map((at, i) => ({ at, x: 270 + [-38, 34, -14, 0][i], y: [200, 175, 225, 190][i], sp: sparks(R, i === 3 ? 18 : 9, { spread: PI, v1: i === 3 ? 600 : 380 }) })) }),
  frame(S, t, P, bk, fr) {
    let u = t; for (const h of P.hits) u = hs(u, h.at, h === P.hits[3] ? .1 : .035);
    const st = S.st.A;
    // a jab per hit, alternating sides
    P.hits.forEach((h, i) => { const k = seg(u, h.at - .07, h.at), b = seg(u, h.at + .02, h.at + .1), a = i === 3 ? 1.3 : 1; st.y += -96 * gapK(S) * a * (u < h.at ? E.iQ(k) : 1 - E.oC(b)) * (k > 0 ? 1 : 0); st.r += (i % 2 ? 5 : -5) * (k > 0 && b < 1 ? 1 : 0) * (1 - b); });
    st.y += 12 * E.oC(seg(u, .1, .23)) * (1 - seg(u, .23, .25));
    P.hits.forEach((h, i) => {
      const last = i === 3, tau = u - h.at;
      S.hit(u, h.at, 'D', { power: last ? 1.3 : .45, dir: [i % 2 ? -.4 : .4, -.7], shake: last ? 9 : 3, glow: last, n: last ? 3 : null, color: '#ff8a3d', size: 60 });
      if (tau < 0 || tau > .4) return;
      const bs = tau < .05 ? E.oB(tau / .05, 2.5) : 1 - .3 * seg(tau, .05, .18), ba = 1 - seg(tau, .1, .2), r = last ? 80 : 46;
      burst(fr, h.x, h.y, r * bs, 8, .5, i, '#fff6d8', '#ff9f1c', 5, ba, i + 1);
      drawSparks(fr, h.sp, h.x, h.y, tau, '#ffd36e');
      if (!last) txt(fr, '1', h.x + 30, h.y - 26 - 30 * E.oC(tau / .4), 30, { a: 1 - seg(tau, .25, .4), fill: ['#ffffff', '#ffd9b0'], out: '#3b1300', lw: 7 });
    });
    // combo counter
    const n = P.hits.filter(h => u >= h.at).length;
    if (n) { const last = P.hits[n - 1], k = u - last.at; txt(fr, `${n} HIT${n > 1 ? 'S' : ''}`, 420, 380, 30 + n * 3, { rot: -.12, italic: true, s: k < .1 ? E.oB(k / .1, 3) : 1, a: 1 - seg(u, 1.6, 1.9), fill: ['#fff6c2', '#ff9f1c'], out: '#3b1300', lw: 8, ls: 1 }); }
  },
});

anim({
  key: 'ko', group: 'Hits', name: 'Knockout', who: 'Plays after any hit that knocks the target out', atk: 'jegg_pomegranate', move: 'Juicy Burst', dur: 2.7,
  setup(S, R) {
    const g = S.g.D, cols = 3, rows = 4, pts = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const edge = i === 0 || j === 0 || i === cols || j === rows; pts.push([i / cols * 100 + (edge ? 0 : rr(R, -9, 9)), j / rows * 100 + (edge ? 0 : rr(R, -7, 7))]); }
    const P2 = (i, j) => pts[j * (cols + 1) + i], tris = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = P2(i, j), b = P2(i + 1, j), c = P2(i + 1, j + 1), d = P2(i, j + 1); if ((i + j) % 2) tris.push([a, b, c], [a, c, d]); else tris.push([a, b, d], [b, c, d]); }
    const shards = tris.map(tri => {
      const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3, piece = S.clone('D', `clip-path: polygon(${tri.map(p => p[0] + '% ' + p[1] + '%').join(',')}); transform-origin: ${cx}% ${cy}%`);
      const dx = cx - 50, dy = cy - 70, d = Math.hypot(dx, dy) || 1;
      return { piece, vx: dx / d * rr(R, 120, 300) + rr(R, -40, 40), vy: dy / d * rr(R, 80, 220) - rr(R, 160, 320), spin: rr(R, -540, 540), g: 1100, flip: rr(R, 4, 10) };
    });
    const cracks = Array.from({ length: 7 }, (_, i) => bolt(R, 0, 50, Math.cos(i / 7 * TAU - 1.4) * 120, 50 + Math.sin(i / 7 * TAU - 1.4) * 150, 30, 4));
    return { shards, cracks, sp: sparks(R, 30, { spread: PI, v0: 200, v1: 700, w: 5, l: .5 }), dust: Array.from({ length: 30 }, () => ({ x: g.l + R() * g.w, y: g.top + R() * g.h, vx: rr(R, -60, 60), vy: rr(R, -160, -40), s: rr(R, 2, 5), d: rr(R, 0, .3) })) };
  },
  frame(S, t, P, bk, fr) {
    const I = .32, SH = .95, u0 = hs(t, I, .16), g = S.g.D;
    const u = u0 < I + .05 ? u0 : I + .05 + (u0 - I - .05) * (u0 < SH ? .45 : 1) - (u0 >= SH ? (SH - I - .05) * .55 : 0); // slow-motion between the hit and the shatter
    lunge(S, u0, { wind: .2, go: .12, dist: 100, back: .5 });
    const tau = u0 - I, gone = u0 >= SH;
    // letterbox and a cold, desaturated world
    const lb = env(u0, I, I + .15, 2.2, 2.5);
    S.cam.f.push(`saturate(${1 - .6 * lb})`);
    if (!gone) { S.hit(u, I, 'D', { power: 1.2, dir: [0, -1], color: '#ff2a3c', glow: true }); S.impact(t, I, .05); S.flash(u0, I, .1, '#ffffff', .8); }
    if (tau > 0 && !gone) S.onCard(fr, 'D', () => { const k = E.oE(seg(tau, .08, .5)); for (const b of P.cracks) { const pts = b.slice(0, Math.max(2, Math.ceil(b.length * k))); path(fr, pts, 3.5, '#1a0508', .9, false); path(fr, pts, 1.6, '#ffffff', .9); } });
    if (tau > 0 && !gone) S.st.D.x += nz(t * 2, 4) * 3 * seg(tau, .2, .6) * S.mot;
    const sh = u0 - SH;
    if (gone) {
      S.st.D.o = 0;
      for (const p of P.shards) { const age = sh, k = seg(age, .9, 1.4); Object.assign(p.piece.st, { x: p.vx * age, y: p.vy * age + .5 * p.g * age * age, r: p.spin * age, sx: Math.cos(p.flip * age) * (1 - .3 * seg(age, 0, 1)), sy: 1 - .3 * seg(age, 0, 1), o: 1 - k, f: [`brightness(${1 + 1.5 * dk(age, .25)})`] }); }
      S.flash(u0, SH, .14, '#ffffff', .85); S.shake(t, SH, 12, .5); S.impact(t, SH, .05);
      glow(fr, g.x, g.y + 20, 200, '#ff4060', dk(sh, .5));
      drawSparks(fr, P.sp, g.x, g.y + 20, sh, '#ffd0d8');
      for (const d of P.dust) { const age = sh - d.d; if (age < 0 || age > 1.2) continue; star(fr, d.x + d.vx * age, d.y + d.vy * age, d.s * (1 - age / 1.2), age * 4, '#ffe6ea', 1 - age / 1.2); }
      // K.O. stamp
      const k = sh - .08; if (k > 0) {
        const pop = k < .14 ? lerp(3, 1, E.iC(k / .14)) : 1 + .02 * Math.sin(k * 10) * dk(k - .14, .4), a = 1 - seg(u0, 2.25, 2.55);
        S.shake(t, SH + .22, 9, .3);
        glow(fr, 270, 300, 220, '#ff2a3c', .7 * a * Math.min(1, k * 8));
        burst(fr, 270, 300, 150 * Math.min(1, k * 7), 14, .35, .1 + k * .3, rgba('#ff2a3c', .9), null, 0, a, 21);
        txt(fr, 'K.O.', 270, 300, 112, { s: pop, rot: -.08, a, italic: true, fill: ['#ffffff', '#ffe066', '#ff9f1c'], out: '#3a0008', lw: 22, shadow: 'rgba(0,0,0,.4)', ls: 2 });
      }
    }
    // letterbox bars over everything
    S.bars(fr, E.oC(lb));
  },
});

anim({
  key: 'blocked', group: 'Hits', name: 'Blocked', who: 'Armour soaks the whole hit (0 damage)', atk: 'jangle_chi_chi', move: 'Chi Chi Poke', dur: 1.6,
  setup: (S, R) => ({ sp: sparks(R, 16, { an: PI / 2, spread: 1.4, v0: 200, v1: 520, g: 900 }) }),
  frame(S, t, P, bk, fr) {
    const I = .3, u = hs(t, I, .07), tau = u - I, [x, y] = contact(S), col = '#a9c4ff';
    lunge(S, u, { wind: .2, go: .1, dist: 100, hold: .02, back: .5 });
    S.st.A.y += spring(tau, 30, 18, 6); S.st.A.r += spring(tau, -6, 14, 5); // bounced back
    S.hit(u, I, 'D', { power: .15, glow: false, shake: 3, n: '0', color: '#8a9bbf', size: 46 });
    if (tau < 0) return;
    // the armour badge swells into a big ward and takes the hit
    const k = tau < .08 ? E.oB(tau / .08, 2) : 1, a = 1 - seg(tau, .45, .7), s = 62 * k;
    fr.save(); fr.translate(x, y - 40); fr.globalAlpha = a;
    fr.beginPath(); fr.moveTo(0, -s); fr.quadraticCurveTo(s * .9, -s * .8, s * .9, -s * .55); fr.quadraticCurveTo(s * .9, s * .5, 0, s * 1.05); fr.quadraticCurveTo(-s * .9, s * .5, -s * .9, -s * .55); fr.quadraticCurveTo(-s * .9, -s * .8, 0, -s); fr.closePath();
    const gr = fr.createLinearGradient(0, -s, 0, s); gr.addColorStop(0, 'rgba(220,232,255,.55)'); gr.addColorStop(1, 'rgba(90,120,190,.35)'); fr.fillStyle = gr; fr.fill(); fr.strokeStyle = '#ffffff'; fr.lineWidth = 4; fr.stroke();
    const sw = seg(tau, .05, .35); fr.clip(); fr.globalCompositeOperation = 'lighter'; fr.fillStyle = 'rgba(255,255,255,.6)'; fr.beginPath(); fr.moveTo(-s + sw * 2.4 * s, -s); fr.lineTo(-s + sw * 2.4 * s + 22, -s); fr.lineTo(-s + sw * 2.4 * s - 40, s * 1.1); fr.lineTo(-s + sw * 2.4 * s - 62, s * 1.1); fr.fill();
    fr.restore();
    for (let i = 0; i < 3; i++) shockRing(fr, x, y - 20, tau - i * .06, { r: 60, w: 5, col, l: .3, flat: .6 });
    drawSparks(fr, P.sp, x, y, tau, '#e0e8ff');
    txt(fr, 'BLOCKED', x, y + 52, 34, { s: tau < .1 ? E.oB(tau / .1, 2.5) : 1, a: 1 - seg(tau, .7, .95), fill: ['#ffffff', '#c8d6ff'], out: '#1b2340', lw: 8, ls: 2 });
  },
});

anim({
  key: 'toss', group: 'Hits', name: 'Toss', who: 'Thrown things: Spit, Toss, Throw, Seed, Card Toss, Delivery', atk: 'scrunge_anna_lee', move: 'Tapioca Toss', dur: 1.8,
  setup: (S, R) => ({ b: [0, 1, 2].map(i => ({ at: .18 + i * .12, fly: .32, ox: 270 + (i - 1) * 26, tx: 270 + [-34, 30, 0][i], ty: 190 + [10, -14, 0][i], arc: rr(R, 90, 150), bx: [-1, 1, -.3][i] * rr(R, 80, 140), sp: sparks(R, 8, { spread: PI, v1: 260 }) })) }),
  frame(S, t, P, bk, fr) {
    const st = S.st.A, oy = S.g.A.top + 30;
    P.b.forEach((b, i) => { const k = seg(t, b.at - .1, b.at), r = seg(t, b.at, b.at + .12); st.y += (-14 * E.oQ(k) * (1 - r)); st.r += (i - 1) * 3 * k * (1 - r); });
    P.b.forEach((b, i) => {
      const k = seg(t, b.at, b.at + b.fly), I = b.at + b.fly, tau = t - I;
      if (t >= b.at && k < 1) { // flight: arc with a soft shadow beneath and a spin highlight
        const e = E.iQ(k) * .4 + k * .6, x = lerp(b.ox, b.tx, e), y = lerp(oy, b.ty, e) - Math.sin(k * PI) * b.arc, rot = k * 9;
        bk.save(); bk.translate(lerp(b.ox, b.tx, e), lerp(oy, b.ty, e) + 30); bk.scale(1, .4); blob(bk, 0, 0, 13 * (1 - Math.sin(k * PI) * .4), '#000', .28); bk.restore();
        for (let j = 1; j < 5; j++) { const kk = Math.max(0, k - j * .03), ee = E.iQ(kk) * .4 + kk * .6; blob(fr, lerp(b.ox, b.tx, ee), lerp(oy, b.ty, ee) - Math.sin(kk * PI) * b.arc, 13 - j * 2, '#3a2418', .25 - j * .05); }
        blob(fr, x, y, 18, '#2c1a10'); blob(fr, x, y, 15, '#5a3a26');
        blob(fr, x - 5 * Math.cos(rot), y - 6, 5.5, 'rgba(255,255,255,.8)');
      }
      if (tau >= 0 && tau < .7) { // boop, then the pearl bounces off and drops
        const bx = b.tx + b.bx * tau, by = b.ty - 220 * tau + 900 * tau * tau, a = 1 - seg(tau, .45, .7);
        blob(fr, bx, by, 13, '#3a2418', a); blob(fr, bx - 3, by - 4, 4, 'rgba(255,255,255,.7)', a);
        const bs = tau < .05 ? E.oB(tau / .05, 2.5) : 1 - .3 * seg(tau, .05, .16), ba = 1 - seg(tau, .1, .18);
        burst(fr, b.tx, b.ty, 40 * bs, 7, .5, i, '#fff6e6', '#d18a4e', 4, ba, i + 5); drawSparks(fr, b.sp, b.tx, b.ty, tau, '#ffe0b8');
      }
      S.hit(t, I, 'D', { power: i === 2 ? .8 : .4, dir: [b.bx > 0 ? -.3 : .3, -.8], shake: i === 2 ? 6 : 2, glow: i === 2, n: i === 2 ? 2 : null, color: '#d18a4e' });
    });
  },
});

anim({
  key: 'stare', group: 'Hits', name: 'Stare', who: 'Stare, Glare, Grin, Silly Face', atk: 'jangle_evil_oc', move: 'Menacing Glare', dur: 2.15,
  setup: (S, R) => ({ sw: Array.from({ length: 5 }, () => ({ an: rr(R, -2.6, -.5), v: rr(R, 120, 220), d: rr(R, 0, .15) })) }),
  frame(S, t, P, bk, fr) {
    const IN = .18, OUT = .95, I = 1.08, u = hs(t, I, .08), col = '#ff3a4c';
    const lb = env(t, .02, .2, OUT, OUT + .2);
    fill(bk, '#000', .45 * lb);
    // cut-in strip with the attacker's eyes, sliding through with a slight skew
    const k = seg(t, IN, IN + .16), ko = seg(t, OUT - .1, OUT + .06), y0 = 300, hh = 150, bw = Math.max(W + 160, Math.hypot(CUR.hw, CUR.hh) / S.s + 200), bx0 = W / 2 - bw / 2; // the strip spans the whole screen, upright
    if (k > 0 && ko < 1) {
      const xo = lerp(-bw, 0, E.oE(k)) + lerp(0, bw * 1.1, E.iC(ko)), drift = 18 * seg(t, IN, OUT);
      fr.save(); fr.translate(W / 2, y0); fr.rotate(-S.rot); fr.translate(xo - W / 2, -y0); fr.transform(1, 0, -.18, 1, 0, 0);
      fr.fillStyle = '#ffffff'; fr.fillRect(bx0, y0 - hh / 2 - 7, bw, hh + 14);
      fr.beginPath(); fr.rect(bx0, y0 - hh / 2, bw, hh); fr.clip();
      const img = S.g.A.img;
      const v = S.view('A');
      if (v) { const [vx, vy, vw, vh] = v, sh = vw * hh / (bw); fr.drawImage(img, vx + drift * .2, vy + vh * .42 - sh / 2, vw, sh, bx0, y0 - hh / 2, bw, hh); } // a letterbox slice through the middle of what the card shows
      else { fr.fillStyle = '#301018'; fr.fillRect(bx0, y0 - hh / 2, bw, hh); }
      fill(fr, col, .08); focus(fr, W / 2, y0, t, .22, { r0: 150, n: 40 });
      const sweep = seg(t, IN + .2, IN + .55); fr.globalCompositeOperation = 'lighter'; const gx = lerp(-80, W + 80, sweep); const gr = fr.createLinearGradient(gx - 60, 0, gx + 60, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); fr.fillStyle = gr; fr.fillRect(bx0, y0 - hh / 2, bw, hh);
      fr.restore();
      txt(fr, S.name('A').toUpperCase(), 360 + xo, y0 + hh / 2 + 24, 20, { italic: true, fill: '#ffffff', out: '#000', lw: 6, ls: 3, a: k });
    }
    // the glare lands: red wedge flash, the target flinches and sweats
    const tau = u - I, g = S.g.D;
    if (tau >= 0) {
      fr.save(); fr.globalCompositeOperation = 'lighter'; fr.globalAlpha = dk(tau, .3); const gr = fr.createLinearGradient(270, S.g.A.top, 270, g.y); gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(1, rgba(col, .8)); fr.fillStyle = gr; fr.beginPath(); fr.moveTo(262, S.g.A.top + 30); fr.lineTo(278, S.g.A.top + 30); fr.lineTo(370, g.y); fr.lineTo(170, g.y); fr.fill(); fr.restore();
      txt(fr, '!!', g.r + 6, g.top + 26, 48, { rot: .2, s: tau < .1 ? E.oB(tau / .1, 3) : 1, a: 1 - seg(tau, .7, .9), fill: ['#ffffff', '#ff6b78'], out: '#3a0008', lw: 9 });
      for (const p of P.sw) { const age = tau - p.d; if (age < 0 || age > .6) continue; const x = g.x + Math.cos(p.an) * (70 + p.v * age), y = g.top + 40 + Math.sin(p.an) * (40 + p.v * age) + 300 * age * age; fr.save(); fr.translate(x, y); fr.rotate(p.an + PI / 2); fr.globalAlpha = 1 - age / .6; fr.beginPath(); fr.moveTo(0, -9); fr.quadraticCurveTo(6, 0, 0, 6); fr.quadraticCurveTo(-6, 0, 0, -9); fr.fillStyle = '#9fdcff'; fr.fill(); fr.restore(); }
    }
    S.hit(u, I, 'D', { n: 3, power: .7, dir: [0, -1], spin: -3, color: col }); S.st.D.sx *= 1 - .06 * env(tau, 0, .05, .4, .8); S.st.D.sy *= 1 - .06 * env(tau, 0, .05, .4, .8);
    S.st.A.f.push(`drop-shadow(0 0 ${20 * env(t, .1, .3, I, I + .4)}px ${col})`);
    S.bars(fr, E.oC(lb));
  },
});

anim({
  key: 'gun', group: 'Hits', name: 'Gunshot', who: 'Shooting moves: I Shoot You, Fire!', atk: 'scrunge_dusk', move: 'I Shoot You', dur: 1.8,
  setup: (S, R) => ({ sp: sparks(R, 18, { spread: PI * .8, v1: 560 }), smoke: puffs(R, 7, 270, S.g.A.top + 6, { an: -PI / 2, spread: .8, v0: 30, v1: 90, r0: 8, r1: 16, l: 1.1 }) }),
  frame(S, t, P, bk, fr) {
    const F = .62, I = F + .05, u = hs(t, I, .08), g = S.g.D, mx = 270, my = S.g.A.top + 6, col = '#ff3048';
    // laser sight finds the target, reticle tightens
    const aim = seg(t, .05, .4), wob = (1 - seg(t, .3, .55)) * 18;
    const tx = g.x + nz(t * .4, 2) * wob, ty = g.y + nz(t * .4, 5) * wob;
    if (t < F) {
      streak(fr, mx, my, lerp(mx, tx, E.oC(aim)), lerp(my, ty, E.oC(aim)), 2, col, .8 * aim, false);
      glow(fr, tx, ty, 18, col, aim); blob(fr, tx, ty, 3, '#ffffff', aim);
      const rs = lerp(90, 34, E.oC(seg(t, .15, .55))), ra = seg(t, .12, .3);
      fr.save(); fr.globalAlpha = ra; fr.strokeStyle = col; fr.lineWidth = 2.5; fr.translate(g.x, g.y); fr.rotate(t * 1.5);
      fr.beginPath(); fr.arc(0, 0, rs, 0, TAU); fr.stroke(); for (let i = 0; i < 4; i++) { fr.rotate(PI / 2); fr.beginPath(); fr.moveTo(rs - 10, 0); fr.lineTo(rs + 14, 0); fr.stroke(); } fr.restore();
    }
    // recoil, muzzle flash, tracer, casing
    const f = u - F;
    S.st.A.y += spring(f, 22, 16, 7); S.st.A.r += spring(f, -4, 14, 6);
    if (f >= 0) {
      if (f < .07) { burst(fr, mx, my - 10, 60 * (1 - f / .07), 6, .65, 1.2, '#fff8d0', '#ffb627', 4, 1, 31); glow(fr, mx, my, 120, '#ffb627', 1 - f / .07); }
      const tr = seg(f, 0, .05); if (f < .14) streak(fr, mx, my, lerp(mx, g.x, tr), lerp(my, g.y, tr), 5, '#ffe9a8', 1 - seg(f, .06, .14));
      drawPuffs(fr, P.smoke, f, '#c9c4bc', .5);
      const cx = mx + 34 + 140 * f, cy = my + 10 - 260 * f + 1000 * f * f; if (f < .7) { fr.save(); fr.translate(cx, cy); fr.rotate(f * 30); fr.fillStyle = '#e8b94a'; fr.fillRect(-3, -6, 6, 12); fr.restore(); }
      txt(fr, 'BANG!', mx - 120, my - 30, 42, { rot: -.15, italic: true, s: f < .1 ? E.oB(f / .1, 3) : 1, a: 1 - seg(f, .5, .7), fill: ['#fff7c2', '#ffb627'], out: '#3b1300', lw: 10 });
    }
    S.hit(u, I, 'D', { n: 4, power: 1.2, dir: [0, -1], spin: 6, color: col, shake: 8 }); S.impact(t, I, .035); S.punch(u, I, .035);
    const tau = u - I; if (tau >= 0) { glow(fr, g.x, g.y, 90, '#ffd36e', dk(tau, .25)); star(fr, g.x, g.y, 50 * dk(tau, .2), .4, '#ffffff', 1, 4, .1); drawSparks(fr, P.sp, g.x, g.y, tau, '#ffd36e'); }
  },
});

// Elements: chosen by a word in the move's name (Fire, Ice, Lava, Water, Thorn, Holy, Star, energy words).
function burnOn(S, c, s, tau, col = '#ff5a00', a0 = .55) { // hot glow licking up a card after a fire hit
  const a = env(tau, 0, .05, .45, 1); if (a <= 0) return;
  S.onCard(c, s, (w, h) => { const gr = c.createLinearGradient(0, h / 2, 0, -h / 2); gr.addColorStop(0, rgba(col, a0 * a)); gr.addColorStop(.55, rgba('#ffb347', .18 * a)); gr.addColorStop(1, rgba('#ffb347', 0)); c.globalCompositeOperation = 'lighter'; c.fillStyle = gr; c.fillRect(-w / 2, -h / 2, w, h); });
}
function soot(S, c, s, a) { if (a <= 0) return; S.onCard(c, s, (w, h) => { const gr = c.createLinearGradient(0, h / 2, 0, 0); gr.addColorStop(0, rgba('#1a0d08', .55 * a)); gr.addColorStop(1, rgba('#1a0d08', 0)); c.fillStyle = gr; c.fillRect(-w / 2, -h / 2, w, h); }); }
const FLAME = [[0, '#fff7cc'], [.14, '#ffd257'], [.38, '#ff8a1f'], [.66, '#d4321c'], [1, '#4a140c']], FLAME_PAL = Array.from({ length: 24 }, (_, i) => ramp(FLAME, i / 23)); // a fixed palette: one glow sprite per colour, not per frame

anim({
  key: 'fire', group: 'Elements', name: 'Fire breath', who: 'Fire moves, Dragons, and any move that hits everyone (it sweeps every target)', atk: 'jegg_brulee', move: 'Fire Breath', sides: ['scrunge_toru', 'scrunge_alek'], dur: 2.5,
  setup(S, R) {
    const mx = 270, my = S.g.A.top + 6, T = ['D', ...S.sides], an = T.map(s => Math.atan2(S.g[s].y - my, S.g[s].x - mx)), aL = Math.min(...an) - (T.length > 1 ? 0 : .3), aR = Math.max(...an) + (T.length > 1 ? 0 : .3); // sweeps every target
    const sweep = tb => lerp(aL - .1, aR + .1, E.ioS(seg(tb, .5, 1.32)));
    const fl = Array.from({ length: LOW ? 330 : 560 }, () => { const tb = rr(R, .46, 1.38), an = sweep(tb) + rr(R, -.28, .28), v = rr(R, 700, 1000); return { tb, x: mx, y: my, vx: Math.cos(an) * v, vy: Math.sin(an) * v, k: 1.7, g: -220, l: rr(R, .45, .75), s: rr(R, .7, 1.35) * (LOW ? 1.2 : 1), ph: rr(R, 0, TAU), wb: rr(R, 40, 110), nx: -Math.sin(an), ny: Math.cos(an) }; });
    // shortcut: flame turbulence is a sine wobble across each particle's path, enough for a mockup
    const hitT = s => { const target = Math.atan2(S.g[s].y - my, S.g[s].x - mx); for (let tb = .46; tb < 1.4; tb += .004) if (sweep(tb) >= target) return tb + .2; return 1; };
    const emb = {}; for (const s of T) emb[s] = Array.from({ length: 12 }, () => ({ x: rr(R, -60, 60), y: rr(R, -30, 100), vy: rr(R, -170, -60), vx: rr(R, -30, 30), l: rr(R, .6, 1.2), d: rr(R, 0, .4) }));
    return { mx, my, fl, emb, inh: Array.from({ length: 36 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 90, 210), d: rr(R, 0, .28) })), hit: Object.fromEntries(T.map(s => [s, hitT(s)])), T };
  },
  frame(S, t, P, bk, fr) {
    const { mx, my } = P, st = S.st.A, ih = seg(t, 0, .45), br = env(t, .45, .5, 1.32, 1.52);
    // inhale: swell, glow, embers sucked in; then rock back while breathing
    st.sx *= 1 + .05 * E.ioS(ih) * (1 - br); st.sy *= 1 + .08 * E.ioS(ih) * (1 - br); st.y += 10 * br + nz(t, 3) * 2 * br * S.mot;
    st.f.push(`drop-shadow(0 0 ${24 * Math.max(ih * (1 - br), br)}px #ff8a1f)`);
    for (const p of P.inh) { const k = seg(t, p.d, p.d + .32); if (k <= 0 || k >= 1) continue; const an = p.an + k * 1.6, r = p.r * (1 - E.iC(k)); streak(fr, mx + Math.cos(an - .15) * r * 1.08, my + Math.sin(an - .15) * r * .66, mx + Math.cos(an) * r, my + Math.sin(an) * r * .6, 3, '#ffb347', k, false); }
    glow(fr, mx, my, 26 + 44 * ih, '#ffb347', ih * (1 - seg(t, 1.3, 1.5)));
    fill(bk, '#ff4a00', .12 * br); glow(bk, 270, 200, 340, '#ff6a1f', .4 * br);
    // flames: soft smoke where they cool, additive fire where they're hot
    for (const p of P.fl) { const age = t - p.tb; if (age < 0 || age > p.l) continue; const k = age / p.l; if (k < .4) continue; const [x0, y0] = pp(p, age), wo = Math.sin(age * 14 + p.ph) * p.wb * age; soft(fr, x0 + p.nx * wo, y0 + p.ny * wo - 16 * k, (18 + 64 * k) * p.s, '#2a1c1c', .26 * (1 - k) * 2); }
    for (const p of P.fl) { const age = t - p.tb; if (age < 0 || age > p.l) continue; const k = age / p.l, [x0, y0] = pp(p, age), wo = Math.sin(age * 14 + p.ph) * p.wb * age, fl = .85 + .15 * Math.sin(t * 40 + p.ph); glow(fr, x0 + p.nx * wo, y0 + p.ny * wo, (12 + 84 * E.oC(k)) * p.s * fl, FLAME_PAL[Math.round(k * .95 * 23)], .42 * (1 - k) ** .7); }
    for (let i = 0; i < 90; i++) { const p = P.fl[(i * 6) % P.fl.length], age = t - p.tb; if (age < 0 || age > p.l * .8) continue; const [x0, y0] = pp(p, age), [x1, y1] = pp(p, Math.max(0, age - .03)), wo = Math.sin(age * 14 + p.ph) * p.wb * age; streak(fr, x1 + p.nx * wo, y1 + p.ny * wo, x0 + p.nx * wo, y0 + p.ny * wo, 3, '#fff1b0', 1 - age / p.l); } // bright licks for texture
    if (br > 0) { glow(fr, mx, my - 10, 70, '#fff3c0', .8 * br); glow(fr, mx, my - 30, 120, '#ffb347', .5 * br); }
    for (const s of P.T) {
      const at = P.hit[s], tau = t - at, main = s === 'D';
      S.hit(t, at, s, { n: main ? 3 : 1, power: main ? 1 : .6, color: '#ff7a1c', shake: main ? 7 : 3, size: main ? 56 : 40 });
      burnOn(S, fr, s, tau); soot(S, fr, s, seg(tau, .2, .5) * (1 - seg(t, 1.9, 2.5)));
      if (tau > 0) { const [cx, cy] = S.at(s); for (const e of P.emb[s]) { const age = tau - e.d; if (age < 0 || age > e.l) continue; const k = age / e.l; glow(fr, cx + e.x + e.vx * age + Math.sin(age * 9 + e.x) * 6, cy + e.y + e.vy * age, 7, '#ffb347', 1 - k); blob(fr, cx + e.x + e.vx * age + Math.sin(age * 9 + e.x) * 6, cy + e.y + e.vy * age, 1.6, '#fff1c0', 1 - k); } }
    }
  },
});

anim({
  key: 'frost', group: 'Elements', name: 'Frost', who: 'Ice and Frost moves', atk: 'jegg_sapphire', move: 'Ice Shard', dur: 2.35,
  setup(S, R) {
    const A = S.g.A, D = S.g.D;
    const sh = [0, 1, 2, 3, 4].map(i => { const an = -PI / 2 + (i - 2) * .42, hx = A.x + Math.cos(an) * 100, hy = A.top + 34 + Math.sin(an) * 78, tx = D.x + (i - 2) * 26 + rr(R, -8, 8), ty = D.y + rr(R, -50, 40); return { hx, hy, tx, ty, born: .1 + i * .06, fire: .64 + i * .075, an: Math.atan2(ty - hy, tx - hx), frag: sparks(R, 7, { spread: PI, v0: 120, v1: 320, g: 500, l: .4 }) }; });
    const den = sh.map(s => { const [lx, ly] = S.rotv(s.tx - D.x, s.ty - D.y), br = []; const grow = (x, y, an, len, d) => { const pts = [[x, y]]; for (let i = 0; i < 4; i++) { an += rr(R, -.5, .5); x += Math.cos(an) * len / 4; y += Math.sin(an) * len / 4; pts.push([x, y]); if (d < 2 && R() < .55) grow(x, y, an + rr(R, -1.2, 1.2), len * .55, d + 1); } br.push({ pts, d }); }; for (let k = 0; k < 5; k++) grow(lx, ly, rr(R, 0, TAU), rr(R, 40, 72), 0); return br; });
    return { sh, den, mist: Array.from({ length: 18 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 60, 125), s: rr(R, 18, 34), sp: rr(R, .6, 1.4) })),
      chips: Array.from({ length: 30 }, () => ({ x: rr(R, -70, 70), y: rr(R, -100, 100), vx: rr(R, -110, 110), vy: rr(R, -200, -20), g: 1000, s: rr(R, 4, 11), spin: rr(R, -10, 10) })), snow: Array.from({ length: 26 }, () => ({ x: rr(R, 0, W), y: rr(R, 0, H), v: rr(R, 20, 60), s: rr(R, 1, 2.6) })) };
  },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, col = '#9fdcff', ch = env(t, 0, .3, 1.6, 2.2);
    fill(bk, '#0a2a4a', .38 * ch); for (const s of P.snow) blob(bk, s.x + Math.sin(t * 2 + s.y) * 10, (s.y + s.v * t) % H, s.s, '#e6f6ff', .7 * ch);
    for (const m of P.mist) { const an = m.an + t * m.sp; soft(bk, A.x + Math.cos(an) * m.r, A.y + Math.sin(an) * m.r * .55, m.s, '#cfeeff', .28 * env(t, 0, .3, .9, 1.3)); }
    const shard = (c, x, y, an, s, a = 1) => { c.save(); c.translate(x, y); c.rotate(an + PI / 2); c.scale(s, s); c.globalAlpha = a; c.beginPath(); c.moveTo(0, -28); c.lineTo(8, -5); c.lineTo(0, 17); c.lineTo(-8, -5); c.closePath(); const g = c.createLinearGradient(-8, -28, 8, 17); g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#a8e4ff'); g.addColorStop(1, '#3d8ee0'); c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 1.3; c.stroke(); c.beginPath(); c.moveTo(0, -28); c.lineTo(0, 17); c.moveTo(-8, -5); c.lineTo(8, -5); c.strokeStyle = 'rgba(255,255,255,.45)'; c.stroke(); c.restore(); };
    for (const s of P.sh) {
      const b = seg(t, s.born, s.born + .2), f = seg(t, s.fire, s.fire + .09), tau = t - s.fire - .09;
      if (b > 0 && f < 1) {
        const hov = Math.sin(t * 6 + s.born * 20) * 3, x = lerp(s.hx, s.tx, E.iQ(f)), y = lerp(s.hy + hov, s.ty, E.iQ(f)), back = Math.max(0, E.iQ(f) - .4);
        if (f > 0) streak(fr, lerp(s.hx, s.tx, back), lerp(s.hy, s.ty, back), x, y, 12, col, 1);
        glow(fr, x, y, 34, col, .6 * b); shard(fr, x, y, f > 0 ? s.an : lerp(-PI / 2, s.an, E.oC(seg(t, s.born + .1, s.fire))), E.oB(b, 2) * 1.55);
        if (b < 1) star(fr, x, y, 24 * (1 - b), 0, '#ffffff', 1);
      }
      if (tau >= 0) { glow(fr, s.tx, s.ty, 54, col, dk(tau, .25)); star(fr, s.tx, s.ty, 32 * dk(tau, .2), .3, '#ffffff', 1); drawSparks(fr, s.frag, s.tx, s.ty, tau, '#dff4ff'); }
      S.hit(t, s.fire + .09, 'D', { power: .35, shake: 2, glow: false, dir: [Math.cos(s.an) * .5, -.8] });
    }
    const first = P.sh[0].fire + .09, last = P.sh[4].fire + .09, SH = 1.5;
    S.num(t, last, 'D', 2, { color: '#3d8ee0' });
    if (t > first && t < SH) S.onCard(fr, 'D', (w, h) => {
      const ice = seg(t, first, last + .2), gr = fr.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, rgba('#effaff', .6 * ice)); gr.addColorStop(1, rgba('#7cc8ff', .45 * ice)); fr.fillStyle = gr; fr.fillRect(-w / 2, -h / 2, w, h);
      P.den.forEach((br, i) => { const k = seg(t, P.sh[i].fire + .09, P.sh[i].fire + .5); for (const b of br) { const kk = clamp(k * 3 - b.d); if (kk <= 0) continue; path(fr, b.pts.slice(0, Math.max(2, Math.ceil(b.pts.length * kk))), 2.6 - b.d * .7, '#ffffff', .9, false); } });
      const gl = seg(t, last + .1, SH); fr.globalCompositeOperation = 'lighter'; const gx = lerp(-w, w, gl); const g2 = fr.createLinearGradient(gx - 30, -h / 2, gx + 30, h / 2); g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(.5, 'rgba(255,255,255,.6)'); g2.addColorStop(1, 'rgba(255,255,255,0)'); fr.fillStyle = g2; fr.fillRect(-w / 2, -h / 2, w, h);
    });
    if (t > first && t < SH) { S.st.D.f.push(`saturate(${1 - .65 * seg(t, first, last)}) brightness(${1 + .12 * seg(t, first, last)})`); if (t > last) S.st.D.x += nz(t * 3, 2) * 1.5 * S.mot; }
    const tau = t - SH;
    S.hit(t, SH, 'D', { power: .9, color: col, shake: 6 }); S.flash(t, SH, .1, '#e8f8ff', .4);
    if (tau >= 0 && tau < 1.1) for (const c of P.chips) { const x = D.x + c.x + c.vx * tau, y = D.y + c.y + c.vy * tau + .5 * c.g * tau * tau; fr.save(); fr.translate(x, y); fr.rotate(c.spin * tau); fr.globalAlpha = 1 - tau / 1.1; fr.beginPath(); fr.moveTo(0, -c.s); fr.lineTo(c.s * .6, 0); fr.lineTo(0, c.s * .8); fr.lineTo(-c.s * .5, 0); fr.closePath(); fr.fillStyle = 'rgba(220,244,255,.9)'; fr.fill(); fr.strokeStyle = '#ffffff'; fr.lineWidth = 1; fr.stroke(); fr.restore(); }
    if (tau >= 0) glow(fr, D.x, D.y, 150, col, dk(tau, .4));
  },
});

anim({
  key: 'lava', group: 'Elements', name: 'Lava eruption', who: 'Lava and Molten moves', atk: 'jegg_yooperlite', move: 'Lava Bloom', dur: 2.4,
  setup(S, R) {
    const D = S.g.D, base = D.bot + 14, cr = [];
    for (let i = 0; i < 12; i++) { let an = i / 12 * TAU + rr(R, -.2, .2), x = D.x + Math.cos(an) * 30, y = base + Math.sin(an) * 10; const pts = [[x, y]]; for (let j = 0; j < 6; j++) { an += rr(R, -.4, .4); x += Math.cos(an) * rr(R, 18, 34); y += Math.sin(an) * rr(R, 18, 34) * .38; pts.push([x, y]); } cr.push(pts); }
    const blobs = Array.from({ length: 20 }, () => { const vx = rr(R, -260, 260); return { x: D.x + rr(R, -40, 40), y: base - 10, vx, vy: rr(R, -980, -560), g: 1500, s: rr(R, 6, 13), d: rr(R, 0, .35), land: base + rr(R, -6, 30) }; });
    return { cr, blobs, base, emb: Array.from({ length: 24 }, () => ({ x: rr(R, -110, 110), v: rr(R, 60, 160), d: rr(R, 0, 1.5), s: rr(R, 2, 4) })), steam: puffs(R, 10, D.x, D.top + 40, { an: -PI / 2, spread: .8, v0: 40, v1: 110, r0: 20, r1: 34, jx: 60, l: 1.3, delay: .4 }) };
  },
  frame(S, t, P, bk, fr) {
    const D = S.g.D, base = P.base, E0 = .52, u = hs(t, E0, .07), col = '#ff7a1c', rum = seg(t, .08, E0) * (t < E0 ? 1 : 0);
    S.st.D.x += nz(t * 2, 1) * 3 * rum * S.mot; S.cam.x += nz(t, 2) * 2 * rum * S.mot; S.cam.y += nz(t, 5) * 2 * rum * S.mot;
    for (const c of P.cr) { const k = E.oC(seg(t, .05, .45)), a = 1 - seg(t, 1.7, 2.3), pts = c.slice(0, Math.max(2, Math.ceil(c.length * k))); path(bk, pts, 7, '#160603', a, false); path(bk, pts, 3.4, col, a * (.65 + .35 * Math.sin(t * 22))); path(bk, pts, 1.3, '#ffe2a0', a * .8); }
    glow(bk, D.x, base, 150, col, .55 * seg(t, .08, E0) * (1 - seg(t, 1.5, 2.1)));
    for (const e of P.emb) { const age = (t - e.d * .3) % 1.2; if (t < .15 || t > 2) continue; glow(bk, D.x + e.x + Math.sin(age * 5 + e.x) * 5, base - e.v * age, 6, '#ffb347', (1 - age / 1.2) * .9); }
    // the column: wobbling edges, hot core, rises fast and sinks back
    const up = E.oE(seg(u, E0, E0 + .12)), down = E.iQ(seg(u, 1.02, 1.32)), top = up < 1 ? lerp(base, -60, up) : lerp(-60, base, down), on = up > 0 && down < 1;
    if (on) {
      const w = 230 + 16 * Math.sin(t * 9), pts = [];
      for (let y = top; y <= base; y += 12) pts.push([D.x - w / 2 - 12 * nz(y * .013 + t * 2.2, 1), y]);
      for (let y = base; y >= top; y -= 12) pts.push([D.x + w / 2 + 12 * nz(y * .013 + t * 2.2, 7), y]);
      const gr = bk.createLinearGradient(D.x - w / 2 - 14, 0, D.x + w / 2 + 14, 0); gr.addColorStop(0, '#5a0d06'); gr.addColorStop(.18, '#d4321c'); gr.addColorStop(.38, '#ff8a1f'); gr.addColorStop(.5, '#ffe27a'); gr.addColorStop(.62, '#ff8a1f'); gr.addColorStop(.82, '#d4321c'); gr.addColorStop(1, '#5a0d06');
      poly(bk, pts, gr, 1); bk.save(); bk.translate(D.x, top); bk.scale(1, .45); blob(bk, 0, 0, w / 2 + 10, '#ffb347', .9); bk.restore();
      glow(bk, D.x, D.y, 260, col, .7); glow(fr, D.x, D.y, 170, '#ff9a3d', .4);
    }
    S.hit(u, E0, 'D', { n: 4, power: 1.5, dir: [0, -1], color: col, shake: 11 }); S.flash(t, E0, .1, '#ffb070', .45); S.punch(u, E0, .05); S.impact(t, E0, .035);
    burnOn(S, fr, 'D', u - E0, '#ff5a00', .65); soot(S, fr, 'D', seg(u, E0 + .5, E0 + .9) * (1 - seg(t, 2, 2.4)));
    const tau = u - E0;
    for (const b of P.blobs) {
      const age = tau - b.d; if (age < 0) continue; const [x, y] = pp(b, age), vy = b.vy + b.g * age;
      if (y < b.land || vy < 0) { const [px, py] = pp(b, Math.max(0, age - .04)); streak(fr, px, py, x, y, b.s * 1.3, '#ff8a1f', 1); glow(fr, x, y, b.s * 3, col, .9); blob(fr, x, y, b.s, '#ffe08a'); }
      else { let ta = age; for (let i = 0; i < 6; i++) { const [, yy] = pp(b, ta); ta -= (yy - b.land) / Math.max(200, b.vy + b.g * ta); } const [lx] = pp(b, ta), cool = seg(age - ta, 0, .9); if (cool >= 1) continue; bk.save(); bk.translate(lx, b.land); bk.scale(1, .45); blob(bk, 0, 0, b.s * 1.6, mix('#ffb347', '#2a1410', cool), 1 - seg(cool, .7, 1)); bk.restore(); glow(bk, lx, b.land, b.s * 3, col, .6 * (1 - cool)); }
    }
    drawPuffs(fr, P.steam, u - E0 - .5, '#3a3030', .4);
  },
});

anim({
  key: 'zap', group: 'Elements', name: 'Lightning', who: 'Energy moves: Surge, Ether, WiFi, Zap, Spark', atk: 'jangle_grim', move: 'WiFi Heist', dur: 1.95,
  setup: (S, R) => ({ sp: sparks(R, 22, { spread: PI, v1: 560 }), smoke: puffs(R, 9, S.g.D.x, S.g.D.y, { spread: PI, v0: 20, v1: 70, r0: 18, r1: 30, jx: 50, jy: 60, l: 1.2, delay: .1 }) }),
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, col = '#7fc4ff', I = .46, u = hs(t, I, .06), dark = env(t, 0, .25, 1.05, 1.5);
    fill(bk, '#040a26', .55 * dark);
    const edge = (g, st, n, a, seed) => { if (a <= .01) return; const R = rng(Math.floor(t * 30) + seed), per = 2 * (g.w + g.h); const at = p => { p = ((p % per) + per) % per; if (p < g.w) return [g.l + p, g.top]; p -= g.w; if (p < g.h) return [g.r, g.top + p]; p -= g.h; if (p < g.w) return [g.r - p, g.bot]; p -= g.w; return [g.l, g.bot - p]; };
      for (let i = 0; i < n; i++) { const p0 = R() * per, [x1, y1] = at(p0), [x2, y2] = at(p0 + rr(R, 24, 60)), pts = bolt(R, x1 + st.x, y1 + st.y, x2 + st.x, y2 + st.y, 16, 3); path(fr, pts, 6, col, .45 * a); path(fr, pts, 1.8, '#ffffff', a); } };
    // static gathers on the attacker, a rising hum
    const ch = seg(t, .05, I); edge(A, S.st.A, 2 + Math.round(ch * 4), ch * (t < I + .1 ? 1 : 0), 1); S.st.A.f.push(`drop-shadow(0 0 ${16 * ch * (t < I + .3 ? 1 : 0)}px ${col})`);
    if (t < I) glow(fr, A.x, A.top, 60 * ch, col, ch * (.6 + .4 * Math.sin(t * 50)));
    // strikes: on, off, on, on, fading (flicker reads as real lightning)
    const strikes = [[I, I + .06, 1], [I + .085, I + .15, .9], [I + .19, I + .25, .7], [I + .27, I + .38, .45]];
    strikes.forEach(([a, b, k], i) => {
      if (t < a || t >= b) return; const R = rng(Math.floor(t * 40) + i * 17), sx = D.x + rr(R, -50, 50);
      const main = bolt(R, sx, -30, D.x, D.y - 10, 90, 6), link = bolt(R, A.x, A.top + 4, D.x, D.bot - 4, 50, 5);
      for (const pts of [main, link]) { fr.save(); fr.filter = 'blur(8px)'; path(fr, pts, 28, col, .6 * k); fr.restore(); path(fr, pts, 9, col, k); path(fr, pts, 3.2, '#ffffff', k); }
      for (let j = 0; j < 4; j++) { const p = main[Math.floor(rr(R, .2, .8) * main.length)], an = rr(R, 0, PI), br = bolt(R, p[0], p[1], p[0] + Math.cos(an) * rr(R, 40, 90) * (R() < .5 ? -1 : 1), p[1] + Math.sin(an) * 60, 20, 4); path(fr, br, 3, col, .7 * k); path(fr, br, 1, '#ffffff', k); }
      fill(fr, '#cfe6ff', .22 * k * S.fl);
    });
    S.flash(t, I, .07, '#e6f2ff', .55);
    S.hit(u, I, 'D', { n: 4, power: 1, color: col, shake: 8 }); S.impact(t, I, .03);
    if ((t > I + .02 && t < I + .05) || (t > I + .1 && t < I + .13)) S.st.D.f.push('invert(1) hue-rotate(180deg)'); // comic x-ray flicker
    const tau = u - I;
    edge(D, S.st.D, 5, tau > 0 ? 1 - seg(tau, .5, .85) : 0, 9);
    if (tau >= 0) { glow(fr, D.x, D.y, 150, col, dk(tau, .5)); drawSparks(fr, P.sp, D.x, D.y, tau, '#dff0ff'); drawPuffs(fr, P.smoke, tau - .2, '#4a4f5c', .45); }
  },
});

anim({
  key: 'water', group: 'Elements', name: 'Water splash', who: 'Water moves: Splash, Sink', atk: 'jangle_water_dog', move: 'Splash', dur: 2.05,
  setup(S, R) {
    const D = S.g.D; return {
      sw: Array.from({ length: 26 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 50, 120), d: rr(R, 0, .2) })),
      drops: Array.from({ length: 50 }, () => { const an = rr(R, -PI * .96, -PI * .04), v = rr(R, 220, 600); return { x: D.x + rr(R, -50, 50), y: D.bot - 30 + rr(R, -20, 20), vx: Math.cos(an) * v, vy: Math.sin(an) * v, g: 1300, s: rr(R, 3, 7.5) }; }),
      drips: Array.from({ length: 8 }, (_, i) => ({ x: -63 + i * 18 + rr(R, -5, 5), d: rr(R, 0, .4), sp: rr(R, 60, 150), s: rr(R, 3, 5.5) })),
    };
  },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, col = '#4fb3ff', ox = A.x, oy = A.top - 34, L = .38, I = .7, u = hs(t, I, .06), g = seg(t, .05, L);
    for (const p of P.sw) { const k = seg(t, p.d, p.d + .26); if (k <= 0 || k >= 1) continue; const an = p.an + k * 3, r = p.r * (1 - E.iQ(k)); blob(fr, ox + Math.cos(an) * r, oy + Math.sin(an) * r * .7, 4, '#bfe6ff', k); blob(fr, ox + Math.cos(an) * r - 1, oy + Math.sin(an) * r * .7 - 1, 1.5, '#ffffff', k); }
    const orb = (x, y, r, sx, sy) => { fr.save(); fr.translate(x, y); fr.scale(sx, sy); fr.beginPath(); for (let i = 0; i <= 28; i++) { const an = i / 28 * TAU, q = r * (1 + .07 * Math.sin(an * 3 + t * 16) + .04 * Math.sin(an * 5 - t * 11)); fr.lineTo(Math.cos(an) * q, Math.sin(an) * q); } fr.closePath(); const gr = fr.createRadialGradient(-r * .3, -r * .35, r * .1, 0, 0, r); gr.addColorStop(0, '#effaff'); gr.addColorStop(.35, '#7cc8ff'); gr.addColorStop(1, '#1f6fd1'); fr.fillStyle = gr; fr.globalAlpha = .93; fr.fill(); fr.globalAlpha = 1; fr.strokeStyle = 'rgba(255,255,255,.75)'; fr.lineWidth = 2; fr.stroke(); blob(fr, -r * .35, -r * .42, r * .22, 'rgba(255,255,255,.9)'); blob(fr, r * .3, r * .35, r * .1, 'rgba(255,255,255,.5)'); fr.restore(); };
    const f = seg(t, L + .04, I);
    if (t < I && g > 0) {
      const r = 8 + 24 * E.oB(g, 1.5) + 6 * f, e = E.iQ(f), x = lerp(ox, D.x, e), y = lerp(oy, D.bot - 24, e) - Math.sin(f * PI) * 100, sp = Math.sin(f * PI);
      for (let j = 1; j < 7 && f > 0; j++) { const ff = Math.max(0, f - j * .035), ee = E.iQ(ff); blob(fr, lerp(ox, D.x, ee) + Math.sin(j * 7) * 7, lerp(oy, D.bot - 24, ee) - Math.sin(ff * PI) * 100, 5.5 - j * .7, '#9fd6ff', .75 - j * .1); }
      glow(fr, x, y, r * 2, col, .35); orb(x, y, r, 1 - .12 * sp, 1 + .16 * sp);
    }
    const tau = u - I; if (tau < 0) return;
    S.hit(u, I, 'D', { n: 3, power: 1.15, color: col }); S.punch(u, I, .03);
    // splash crown: a ring of water spikes thrown up round the card's feet (back half behind it, front half over it)
    const cr = seg(tau, 0, .55);
    if (cr < 1) {
      const a = 1 - seg(cr, .55, 1), hgt = 140 * Math.sin(Math.min(1, cr * 1.7) * PI / 2) * (1 - E.iQ(seg(cr, .45, 1))), cx = D.x, cy = D.bot - 4, rx = 118 * (1 + .25 * cr), ry = 26, n = 26;
      for (const [c, front] of [[bk, 0], [fr, 1]]) {
        c.save(); c.globalAlpha = a * (front ? .8 : .6); c.beginPath();
        for (let i = 0; i <= n; i++) { const an = (front ? 0 : PI) + i / n * PI, sp = (i % 2 ? .5 : 1) * (.65 + .35 * Math.sin(i * 2.7 + front)); c.lineTo(cx + Math.cos(an) * rx, cy + Math.sin(an) * ry - hgt * sp); }
        for (let i = n; i >= 0; i--) { const an = (front ? 0 : PI) + i / n * PI; c.lineTo(cx + Math.cos(an) * rx * .78, cy + Math.sin(an) * ry * .78); }
        c.closePath(); const gr = c.createLinearGradient(0, cy - hgt, 0, cy + ry); gr.addColorStop(0, 'rgba(242,252,255,.98)'); gr.addColorStop(.22, 'rgba(130,205,255,.8)'); gr.addColorStop(1, 'rgba(30,110,210,.35)'); c.fillStyle = gr; c.fill(); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2; c.stroke(); c.restore();
      }
    }    for (const d of P.drops) { if (tau > 1.15) break; const x = d.x + d.vx * tau, y = d.y + d.vy * tau + .5 * d.g * tau * tau, vy = d.vy + d.g * tau, a = 1 - seg(tau, .75, 1.15); streak(fr, x - d.vx * .028, y - vy * .028, x, y, d.s, '#a8dcff', a, true); }
    for (let i = 0; i < 3; i++) shockRing(bk, D.x, D.bot + 8, tau - i * .13, { flat: .32, r: 180, w: 5, col: '#9fd6ff', l: .75 });
    S.onCard(fr, 'D', (w, h) => { const a = env(tau, .05, .15, .95, 1.35); fr.fillStyle = rgba('#3d9cff', .26 * a); fr.fillRect(-w / 2, -h / 2, w, h); for (const d of P.drips) { const age = tau - .12 - d.d; if (age < 0) continue; const len = d.sp * age; fr.globalAlpha = a; fr.strokeStyle = 'rgba(205,238,255,.85)'; fr.lineWidth = d.s; fr.lineCap = 'round'; fr.beginPath(); fr.moveTo(d.x, -h / 2 + 8); fr.lineTo(d.x, -h / 2 + 8 + len); fr.stroke(); blob(fr, d.x, -h / 2 + 8 + len, d.s * .95, '#effaff', a); fr.globalAlpha = 1; } });
  },
});

anim({
  key: 'thorn', group: 'Elements', name: 'Thorn vines', who: 'Plant moves: Thorn, Rose', atk: 'jangle_rose', move: 'Thorn Poke', dur: 2.15,
  setup(S, R) {
    const A = S.g.A, D = S.g.D;
    return {
      vines: [-1, 0, 1].map(s => ({ p0: [A.x + s * 45, A.top + 10], p1: [A.x + s * 150, A.top - 50], p2: [D.x + s * 160, D.bot + 50], p3: [D.x + s * 34, D.y - 10 + Math.abs(s) * 30], d: .12 + Math.abs(s) * .06 + (s > 0 ? .03 : 0) })),
      pet: Array.from({ length: 28 }, () => { const an = rr(R, 0, TAU), v = rr(R, 80, 270); return { vx: Math.cos(an) * v, vy: Math.sin(an) * v - 90, k: 1.6, g: 150, spin: rr(R, -8, 8), fl: rr(R, 4, 9), s: rr(R, .7, 1.25), x: D.x + rr(R, -40, 40), y: D.y + rr(R, -50, 50) }; }),
      swirl: Array.from({ length: 12 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 70, 105), sp: rr(R, 2, 3.5), s: rr(R, .6, 1) })),
      pokes: Array.from({ length: 8 }, () => ({ x: rr(R, -55, 55), y: rr(R, -80, 80), d: rr(R, 0, .2) })),
    };
  },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, I = .74, wither = seg(t, 1.2, 1.7), a = 1 - seg(t, 1.5, 1.9);
    const bez = (v, k) => { const m = 1 - k; return [m * m * m * v.p0[0] + 3 * m * m * k * v.p1[0] + 3 * m * k * k * v.p2[0] + k * k * k * v.p3[0], m * m * m * v.p0[1] + 3 * m * m * k * v.p1[1] + 3 * m * k * k * v.p2[1] + k * k * k * v.p3[1]]; };
    const petal = (c, x, y, rot, fl, s, al) => { if (al <= 0) return; c.save(); c.translate(x, y); c.rotate(rot); c.scale(s * Math.cos(fl), s); c.globalAlpha = clamp(al); c.beginPath(); c.moveTo(0, -11); c.bezierCurveTo(10, -9, 9, 7, 0, 11); c.bezierCurveTo(-9, 7, -10, -9, 0, -11); const g = c.createLinearGradient(0, -11, 0, 11); g.addColorStop(0, '#ffa3c0'); g.addColorStop(1, '#d6245a'); c.fillStyle = g; c.fill(); c.restore(); };
    for (const p of P.swirl) { const an = p.an + t * p.sp; petal(fr, A.x + Math.cos(an) * p.r, A.y + Math.sin(an) * p.r * .5, an * 2, t * 6 + p.an, p.s, env(t, 0, .15, .5, .7)); }
    const dark = mix('#2c6e28', '#5a4a2a', wither), lite = mix('#79d95e', '#8a7a50', wither);
    for (const v of P.vines) {
      const k = E.oC(seg(t, v.d, v.d + .5)); if (k <= 0) continue; const n = 44, pts = []; for (let i = 0; i <= n * k; i++) pts.push(bez(v, i / n));
      fr.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) { const w = 10 * (1 - i / n * .65); fr.globalAlpha = a; fr.strokeStyle = dark; fr.lineWidth = w; fr.beginPath(); fr.moveTo(...pts[i - 1]); fr.lineTo(...pts[i]); fr.stroke(); fr.strokeStyle = lite; fr.lineWidth = w * .3; fr.beginPath(); fr.moveTo(pts[i - 1][0] - w * .2, pts[i - 1][1] - w * .2); fr.lineTo(pts[i][0] - w * .2, pts[i][1] - w * .2); fr.stroke(); }
      for (let i = 4; i < pts.length - 1; i += 4) { const [x, y] = pts[i], [x2, y2] = pts[i + 1], an = Math.atan2(y2 - y, x2 - x), side = (i / 4) % 2 ? 1 : -1, w = 10 * (1 - i / n * .65);
        fr.save(); fr.translate(x, y); fr.globalAlpha = a;
        if ((i / 4) % 3 === 0) { fr.rotate(an + side * 1.1); fr.beginPath(); fr.ellipse(w + 8, 0, 10, 5, 0, 0, TAU); fr.fillStyle = mix('#4caf50', '#7a6a40', wither); fr.fill(); fr.strokeStyle = dark; fr.lineWidth = 1; fr.beginPath(); fr.moveTo(w, 0); fr.lineTo(w + 16, 0); fr.stroke(); }
        else { fr.rotate(an + side * PI / 2); fr.beginPath(); fr.moveTo(-3.5, w * .4); fr.lineTo(0, w * .5 + 8); fr.lineTo(3.5, w * .4); fr.fillStyle = '#f1f8dc'; fr.fill(); }
        fr.restore(); }
      fr.globalAlpha = 1;
      if (k < 1) { const tip = pts[pts.length - 1]; glow(fr, tip[0], tip[1], 16, '#b6ff8a', .6); }
    }
    const wrap = E.oC(seg(t, .56, .8));
    if (wrap > 0) S.onCard(fr, 'D', (w, h) => { for (const s of [-1, 1]) { fr.globalAlpha = a; fr.strokeStyle = dark; fr.lineWidth = 8; fr.lineCap = 'round'; fr.beginPath(); for (let i = 0; i <= 32 * wrap; i++) { const k = i / 32; fr.lineTo(s * (-w / 2 - 10 + (w + 20) * k), -h * .36 + h * .72 * k + Math.sin(k * 9) * 14 * s); } fr.stroke(); fr.strokeStyle = lite; fr.lineWidth = 2.5; fr.stroke(); fr.globalAlpha = 1; } });
    const [cx, cy] = S.at('D');
    for (const p of P.pokes) { const tau = t - I - p.d; if (tau < 0 || tau > .3) continue; star(fr, cx + p.x, cy + p.y, 18 * dk(tau, .25), .8, '#ffffff', 1); glow(fr, cx + p.x, cy + p.y, 28, '#ff4060', dk(tau, .3)); }
    S.hit(t, I, 'D', { n: 2, power: .8, color: '#ff4f86', dir: [0, -.6] });
    S.st.D.x += nz(t * 2, 4) * 2.5 * env(t, I, I + .05, 1.15, 1.3) * S.mot; // squirming in the vines
    const tau = t - 1.22; if (tau > 0) for (const p of P.pet) { const [x, y] = pp(p, tau); petal(fr, x + Math.sin(tau * 4 + p.spin) * 10, y, p.spin * tau, p.fl * tau, p.s, 1 - seg(tau, .55, .9)); }
  },
});

anim({
  key: 'holy', group: 'Elements', name: 'Holy smite', who: 'Holy and Smite moves', atk: 'jangle_drow_paladin', move: 'Holy Smite', dur: 2.15,
  setup: (S, R) => ({ motes: Array.from({ length: 32 }, () => ({ x: rr(R, -90, 90), y: rr(R, 0, 120), v: rr(R, 40, 130), d: rr(R, 0, 1.2), s: rr(R, 2, 5) })), rays: Array.from({ length: 8 }, () => ({ x: rr(R, -85, 85), w: rr(R, 6, 22), sp: rr(R, .5, 1.5), o: R() })), sp: sparks(R, 20, { spread: PI * .9, v1: 440 }) }),
  frame(S, t, P, bk, fr) {
    const D = S.g.D, gold = '#ffd56a', I = .66, u = hs(t, I, .1), tau = u - I, sig = env(t, .05, .3, I + .05, I + .4);
    fill(bk, '#0b0a1a', .45 * env(t, 0, .3, 1.25, 1.7)); vig(bk, .4 * env(t, 0, .3, 1.25, 1.7));
    const sx = D.x, sy = D.top - 10;
    fr.save(); fr.translate(sx, sy); fr.scale(1, .32); fr.globalCompositeOperation = 'lighter'; fr.globalAlpha = sig; fr.strokeStyle = gold; fr.fillStyle = gold;
    fr.lineWidth = 3.5; fr.beginPath(); fr.arc(0, 0, 104 * E.oB(Math.min(1, sig * 1.5), 1.6), 0, TAU); fr.stroke(); fr.lineWidth = 1.5; fr.beginPath(); fr.arc(0, 0, 88, 0, TAU); fr.stroke();
    fr.rotate(t * 1.3); for (let i = 0; i < 24; i++) { fr.rotate(TAU / 24); fr.fillRect(90, -2, i % 3 ? 6 : 13, 4); }
    fr.rotate(-t * 2.8); fr.beginPath(); for (let i = 0; i <= 7; i++) { const an = i * TAU * 3 / 7; fr.lineTo(Math.cos(an) * 80, Math.sin(an) * 80); } fr.lineWidth = 2; fr.stroke();
    fr.restore(); glow(fr, sx, sy, 150, gold, .4 * sig);
    for (const r of P.rays) { const a = env(t, .15 + r.o * .2, .3 + r.o * .2, I, I + .05) * (.5 + .5 * Math.sin(t * 14 * r.sp + r.o * 9)); if (a <= 0) continue; fr.save(); fr.globalCompositeOperation = 'lighter'; const gr = fr.createLinearGradient(0, 0, 0, D.bot); gr.addColorStop(0, rgba(gold, 0)); gr.addColorStop(1, rgba(gold, .5 * a)); fr.fillStyle = gr; fr.fillRect(sx + r.x - r.w / 2, 0, r.w, D.bot - 20); fr.restore(); }
    S.st.D.f.push(`brightness(${1 + .25 * sig})`);
    if (tau >= 0) {
      const wd = 200 * (1 - E.iQ(seg(tau, .1, .7))) + 6, a = 1 - seg(tau, .5, .85), head = lerp(-50, D.bot + 30, E.oE(seg(tau, 0, .05)));
      fr.save(); fr.globalCompositeOperation = 'lighter'; const gr = fr.createLinearGradient(sx - wd / 2, 0, sx + wd / 2, 0); gr.addColorStop(0, rgba(gold, 0)); gr.addColorStop(.28, rgba(gold, .7 * a)); gr.addColorStop(.5, rgba('#ffffff', a)); gr.addColorStop(.72, rgba(gold, .7 * a)); gr.addColorStop(1, rgba(gold, 0)); fr.fillStyle = gr; fr.fillRect(sx - wd / 2, -50, wd, head + 50); fr.restore();
      glow(fr, sx, D.bot, 170, gold, a); shockRing(bk, sx, D.bot + 6, tau, { flat: .3, r: 240, w: 10, col: gold, l: .6 }); drawSparks(fr, P.sp, sx, D.bot - 10, tau, '#fff0b8');
    }
    S.hit(u, I, 'D', { n: 4, power: 1, dir: [0, .35], color: '#e0a800', shake: 9 }); S.flash(t, I, .14, '#fff6d8', .7); S.impact(t, I, .035); S.punch(u, I, .04);
    for (const m of P.motes) { const age = t - I - m.d * .5; if (age < 0 || age > 1.2) continue; star(fr, D.x + m.x + Math.sin(age * 3 + m.x) * 8, D.bot - m.y * .5 - m.v * age, m.s * (1 - age / 1.2) * 1.7, age * 2, '#fff1b0', 1 - age / 1.2); }
  },
});

anim({
  key: 'starfall', group: 'Elements', name: 'Starfall', who: 'Star moves and the Star archetype', atk: 'scrunge_nexus', move: 'Star Pulse', dur: 2.25,
  setup(S, R) {
    const D = S.g.D;
    return {
      sky: Array.from({ length: 70 }, () => ({ x: rr(R, 0, W), y: rr(R, 0, H), s: rr(R, 1, 2.8), d: rr(R, 0, .4), tw: rr(R, 3, 8) })),
      met: [0, 1, 2, 3, 4, 5].map(i => { const side = i % 2 ? 1 : -1, tx = D.x + rr(R, -50, 50), ty = D.y + rr(R, -60, 50); return { at: .52 + i * .085 + rr(R, 0, .03), tx, ty, sx: tx + side * rr(R, 260, 360), sy: ty - rr(R, 300, 380), s: rr(R, .85, 1.3), sp: sparks(R, 8, { spread: PI, v1: 320 }) }; }),
      dust: Array.from({ length: 34 }, () => ({ x: rr(R, -95, 95), y: rr(R, -115, 115), d: rr(R, 0, .5), s: rr(R, 2, 5.5) })),
    };
  },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, col = '#ffe27a', night = env(t, 0, .35, 1.65, 2.2);
    fill(bk, '#0a0828', .72 * night); vig(bk, .55 * night, '#000010');
    for (const s of P.sky) star(bk, s.x, s.y, s.s * 2.3 * (.6 + .4 * Math.sin(t * s.tw)), 0, '#ffffff', night * seg(t, s.d, s.d + .3), 4, .3);
    const ch = env(t, .05, .35, 1.1, 1.5); star(bk, A.x, A.y, 160 * ch, t * .8, rgba(col, .28), 1, 4, .12); star(bk, A.x, A.y, 115 * ch, -t * 1.1 + .4, rgba('#ffffff', .22), 1, 4, .1); S.st.A.f.push(`drop-shadow(0 0 ${22 * ch}px ${col})`); S.st.A.y += -8 * E.ioS(ch);
    for (const m of P.met) {
      const k = seg(t, m.at - .17, m.at), tau = t - m.at;
      if (k > 0 && k < 1) { const e = E.iQ(k), x = lerp(m.sx, m.tx, e), y = lerp(m.sy, m.ty, e), bx = lerp(m.sx, m.tx, Math.max(0, e - .5)), by = lerp(m.sy, m.ty, Math.max(0, e - .5)); streak(fr, bx, by, x, y, 13 * m.s, col, 1); glow(fr, x, y, 44 * m.s, col, 1); star(fr, x, y, 19 * m.s, t * 12, '#ffffff', 1, 5, .45, false); }
      if (tau >= 0 && tau < .5) { star(fr, m.tx, m.ty, 54 * m.s * dk(tau, .3), .2, '#ffffff', 1, 4, .1); glow(fr, m.tx, m.ty, 64 * m.s, col, dk(tau, .35)); drawSparks(fr, m.sp, m.tx, m.ty, tau, '#fff3c0'); ring(fr, m.tx, m.ty, 10 + 64 * E.oC(tau / .5), 3 * (1 - tau / .5), col, 1 - tau / .5); }
      S.hit(t, m.at, 'D', { power: .35, shake: 3, glow: false, dir: [(m.tx - m.sx) > 0 ? .4 : -.4, -.6] });
    }
    const F = 1.1, tf = t - F;
    if (tf >= 0) { const k = E.oC(seg(tf, 0, .15)); star(fr, D.x, D.y, 280 * k * (1 - seg(tf, .15, .5)), .1, '#ffffff', 1, 4, .035); star(fr, D.x, D.y, 170 * k * (1 - seg(tf, .15, .45)), PI / 4 + .1, rgba(col, .9), 1, 4, .05); glow(fr, D.x, D.y, 210, col, dk(tf, .5)); shockRing(fr, D.x, D.y, tf, { r: 240, w: 8, col, l: .5 }); }
    S.hit(t, F, 'D', { n: 3, power: 1, color: '#f0b400', shake: 7 }); S.flash(t, F, .12, '#fff8e0', .5);
    for (const d of P.dust) { const age = tf - d.d; if (age < 0 || age > 1) continue; star(fr, D.x + d.x, D.y + d.y - 34 * age, d.s * (1 - age), age * 3, '#fff6d0', 1 - age); }
  },
});

// Archetype signatures (the default when a move has no more specific animation) and effects that play after a hit.

anim({
  key: 'butter', group: 'Archetypes', name: 'Butter splat', who: 'Butters, and Splat / Custard / Cream / Whip moves', atk: 'scrunge_custard', move: 'Custard Splat', dur: 2,
  setup(S, R) {
    const D = S.g.D;
    return {
      edge: Array.from({ length: 18 }, () => rr(R, .75, 1.15)), drips: Array.from({ length: 6 }, (_, i) => ({ x: -38 + i * 15 + rr(R, -4, 4), sp: rr(R, 30, 80), s: rr(R, 4, 7), d: rr(R, .05, .35) })),
      drops: Array.from({ length: 16 }, () => { const an = rr(R, -PI, 0), v = rr(R, 160, 420); return { x: D.x, y: D.y + 10, vx: Math.cos(an) * v, vy: Math.sin(an) * v, g: 1200, s: rr(R, 3, 7) }; }),
    };
  },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, I = .7, u = hs(t, I, .06), st = S.st.A, ox = A.x, oy = A.top - 6, yel = '#ffd84a';
    const jig = env(t, 0, .1, .3, .42); st.sx *= 1 + .06 * Math.sin(t * 34) * jig; st.sy *= 1 - .06 * Math.sin(t * 34) * jig; // jelly wobble
    st.y += spring(t - .38, -14, 16, 6);
    const glossy = (c, x, y, r, sx, sy, rot) => { c.save(); c.translate(x, y); c.rotate(rot); c.scale(sx, sy); c.beginPath(); for (let i = 0; i <= 20; i++) { const an = i / 20 * TAU, q = r * (1 + .06 * Math.sin(an * 3 + t * 20)); c.lineTo(Math.cos(an) * q, Math.sin(an) * q); } c.closePath(); const g = c.createRadialGradient(-r * .3, -r * .35, r * .1, 0, 0, r); g.addColorStop(0, '#fffbe0'); g.addColorStop(.4, yel); g.addColorStop(1, '#e09a10'); c.fillStyle = g; c.fill(); c.strokeStyle = '#b8740a'; c.lineWidth = 2; c.stroke(); blob(c, -r * .32, -r * .4, r * .24, 'rgba(255,255,255,.9)'); c.restore(); };
    const grow = E.oB(seg(t, .08, .34), 2), f = seg(t, .38, I);
    if (t < I && grow > 0) {
      const e = E.iQ(f), x = lerp(ox, D.x, e), y = lerp(oy, D.y + 10, e) - Math.sin(f * PI) * 120, vx = D.x - ox, vy = (D.y + 10 - oy) - Math.cos(f * PI) * 120 * PI, ang = Math.atan2(vy, vx), str = f > 0 ? .25 * Math.sin(f * PI) + .15 * f : 0;
      for (let j = 1; j < 6 && f > 0; j++) { const ff = Math.max(0, f - j * .04), ee = E.iQ(ff); blob(fr, lerp(ox, D.x, ee), lerp(oy, D.y + 10, ee) - Math.sin(ff * PI) * 120, 6 - j, yel, .8 - j * .13); }
      glossy(fr, x, y, 24 * grow, 1 + str, 1 - str * .6, ang);
    }
    const tau = u - I;
    S.hit(u, I, 'D', { n: 2, power: .9, color: '#e9a913', glow: false });
    if (tau >= 0) { S.st.D.sx *= 1 + spring(tau, .1, 24, 5); S.st.D.sy *= 1 - spring(tau, .1, 24, 5); }
    if (tau < 0) return;
    // splat decal on the card: blobby edge snaps out, drips slide down, then it slips off
    const k = E.oB(seg(tau, 0, .12), 2.2), slip = E.iQ(seg(tau, .9, 1.25)) * 70, fade = 1 - seg(tau, .95, 1.25);
    S.onCard(fr, 'D', (w, h) => {
      fr.translate(0, -8 + slip); fr.globalAlpha = fade; fr.beginPath(); const n = P.edge.length;
      for (let i = 0; i <= n; i++) { const an = i / n * TAU, q = 46 * k * P.edge[i % n]; fr.lineTo(Math.cos(an) * q * 1.15, Math.sin(an) * q); }
      fr.closePath(); const g = fr.createRadialGradient(-12, -14, 4, 0, 0, 56); g.addColorStop(0, '#fff6c8'); g.addColorStop(.5, yel); g.addColorStop(1, '#e8a414'); fr.fillStyle = g; fr.fill(); fr.strokeStyle = '#c4820e'; fr.lineWidth = 2.5; fr.stroke();
      for (const d of P.drips) { const age = tau - d.d; if (age < 0) continue; const len = Math.min(70, d.sp * age); fr.fillStyle = yel; rrect(fr, d.x - d.s / 2, 20 * k, d.s, len + 10, d.s / 2); fr.fill(); blob(fr, d.x, 30 * k + len, d.s * .75, yel); }
      blob(fr, -16, -18, 9 * k, 'rgba(255,255,255,.85)'); blob(fr, 10, -24, 4 * k, 'rgba(255,255,255,.7)');
    });
    for (const d of P.drops) { if (tau > .9) break; const x = d.x + d.vx * tau, y = d.y + d.vy * tau + .5 * d.g * tau * tau; blob(fr, x, y, d.s * (1 - tau / .9 * .5), yel, 1 - seg(tau, .6, .9)); blob(fr, x - d.s * .3, y - d.s * .3, d.s * .3, 'rgba(255,255,255,.8)', 1 - seg(tau, .6, .9)); }
    txt(fr, 'SPLAT!', D.x + 96, D.y + 40, 38, { rot: .16, italic: true, s: tau < .1 ? E.oB(tau / .1, 3) : 1, a: 1 - seg(tau, .55, .75), fill: ['#fffbe0', '#ffc42a'], out: '#5a3800', lw: 9 });
    S.onCard(fr, 'D', (w, h) => { const sw = seg(tau, .3, .8); if (sw <= 0 || sw >= 1) return; fr.globalCompositeOperation = 'lighter'; const x = lerp(-w, w, sw), g = fr.createLinearGradient(x - 40, -h / 2, x + 40, h / 2); g.addColorStop(0, 'rgba(255,240,180,0)'); g.addColorStop(.5, 'rgba(255,240,180,.45)'); g.addColorStop(1, 'rgba(255,240,180,0)'); fr.fillStyle = g; fr.fillRect(-w / 2, -h / 2, w, h); });
  },
});

anim({
  key: 'laser', group: 'Archetypes', name: 'Laser', who: 'Machines, and Laser / Beam / Beep moves', atk: 'scrunge_robo_cat_girl', move: 'Meow Beep Beep', dur: 1.95,
  setup: (S, R) => ({ ch: Array.from({ length: 30 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 50, 130), d: rr(R, .2, .5) })), sp: Array.from({ length: 60 }, () => ({ t0: rr(R, .62, 1.0), an: -PI / 2 + rr(R, -1.3, 1.3), v: rr(R, 160, 420), l: rr(R, .15, .3), w: rr(R, 2, 4) })) }),
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, col = '#5ff0ff', F = .62, OFF = .98, ox = A.x, oy = A.top - 4;
    // lock-on: brackets close in, crosshair turns, scanline sweeps, LOCK blinks
    const lk = E.oC(seg(t, .05, .4)), la = env(t, .05, .12, F, F + .1), pad = lerp(90, 8, lk);
    fr.save(); fr.globalAlpha = la; fr.strokeStyle = col; fr.lineWidth = 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = D.x + sx * (D.w / 2 + pad), y = D.y + sy * (D.h / 2 + pad); fr.beginPath(); fr.moveTo(x, y - sy * 22); fr.lineTo(x, y); fr.lineTo(x - sx * 22, y); fr.stroke(); }
    fr.translate(D.x, D.y); fr.rotate(t * 2); fr.lineWidth = 1.5; fr.beginPath(); fr.arc(0, 0, 40 + 30 * (1 - lk), 0, TAU); fr.stroke(); for (let i = 0; i < 8; i++) { fr.rotate(TAU / 8); fr.beginPath(); fr.moveTo(36 + 30 * (1 - lk), 0); fr.lineTo(48 + 30 * (1 - lk), 0); fr.stroke(); }
    fr.restore();
    if (t < F) { const sy = D.top + (D.h * ((t * 2.5) % 1)); streak(fr, D.l - 10, sy, D.r + 10, sy, 2, col, .6 * la, false); }
    if (t > .3 && t < F && Math.floor(t * 12) % 2) txt(fr, 'LOCK', D.r + 34, D.top + 6, 18, { fill: col, out: '#04202a', lw: 5, ls: 2 });
    // charge
    const ch = seg(t, .2, F);
    for (const p of P.ch) { const k = seg(t, p.d, p.d + .22); if (k <= 0 || k >= 1) continue; const r = p.r * (1 - E.iQ(k)); streak(fr, ox + Math.cos(p.an) * (r + 16), oy + Math.sin(p.an) * (r + 16), ox + Math.cos(p.an) * r, oy + Math.sin(p.an) * r, 2.5, col, k, false); }
    if (t < OFF + .1) { glow(fr, ox, oy, 20 + 50 * ch, col, ch); blob(fr, ox, oy, 9 * ch, '#ffffff', ch); for (let i = 0; i < 2; i++) ring(fr, ox, oy, (14 + 20 * i) * ch + 6 * Math.sin(t * 30 + i), 2, col, ch * .8); }
    S.st.A.f.push(`drop-shadow(0 0 ${16 * ch * (t < OFF + .1 ? 1 : 0)}px ${col})`); S.st.A.y += spring(t - F, 16, 18, 6);
    // the beam: layered glow, pulsing width, energy dashes racing along it
    if (t >= F && t < OFF + .14) {
      const on = seg(t, F, F + .04), off = seg(t, OFF, OFF + .14), wdt = (1 - E.iQ(off)) * on * (1 + .18 * Math.sin(t * 60)), len = Math.hypot(D.x - ox, D.y - oy), ang = Math.atan2(D.y - oy, D.x - ox);
      fr.save(); fr.translate(ox, oy); fr.rotate(ang); fr.globalCompositeOperation = 'lighter';
      fr.filter = 'blur(10px)'; fr.fillStyle = rgba(col, .7); fr.fillRect(0, -26 * wdt, len, 52 * wdt); fr.filter = 'none';
      fr.fillStyle = rgba(col, .9); fr.fillRect(0, -11 * wdt, len, 22 * wdt); fr.fillStyle = '#ffffff'; fr.fillRect(0, -4.5 * wdt, len, 9 * wdt);
      fr.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 8; i++) { const x = ((t * 1400 + i * len / 8) % len); fr.fillRect(x, -7 * wdt, 26, 2.5 * wdt); fr.fillRect((x + len / 16) % len, 5 * wdt, 18, 2 * wdt); }
      fr.restore();
      glow(fr, D.x, D.y, 110 * wdt, col, 1); star(fr, D.x, D.y, 70 * wdt * (1 + .2 * Math.sin(t * 50)), t * 3, '#ffffff', 1, 4, .1); streak(fr, D.x - 120 * wdt, D.y, D.x + 120 * wdt, D.y, 4 * wdt, '#ffffff', .8, false);
      S.st.D.x += nz(t * 3, 3) * 4 * S.mot; S.st.D.f.push(`brightness(${1.3 + .2 * Math.sin(t * 60)})`); S.shake(t, F, 3, OFF - F);
    }
    for (const p of P.sp) { const age = t - p.t0; if (age < 0 || age > p.l) continue; const k = age / p.l, d1 = p.v * age, d0 = Math.max(0, d1 - 30); streak(fr, D.x + Math.cos(p.an) * d0, D.y + Math.sin(p.an) * d0 + 200 * age * age, D.x + Math.cos(p.an) * d1, D.y + Math.sin(p.an) * d1 + 300 * age * age, p.w, '#c8fbff', 1 - k); }
    S.hit(t, F + .02, 'D', { n: 4, power: .9, color: '#1fb8d6', shake: 5, numAt: .1 });
    S.onCard(fr, 'D', () => { const a = seg(t, F + .1, OFF) * (1 - seg(t, OFF + .3, 1.8)); if (a <= 0) return; const g = fr.createRadialGradient(0, 0, 4, 0, 0, 44); g.addColorStop(0, rgba('#1a0d08', .7 * a)); g.addColorStop(1, rgba('#1a0d08', 0)); fr.fillStyle = g; fr.fillRect(-60, -60, 120, 120); glow(fr, 0, 0, 30, '#ff8a3d', a * .6); });
  },
});

anim({
  key: 'shadow', group: 'Archetypes', name: 'Shadow claws', who: 'Demonic cards', atk: 'jangle_enoch', move: 'Hard Stare', dur: 2.1,
  setup: (S, R) => ({ smoke: Array.from({ length: 22 }, () => ({ x: rr(R, -70, 70), v: rr(R, 40, 110), d: rr(R, 0, .8), s: rr(R, 18, 34), w: rr(R, 1, 3) })), ink: sparks(R, 26, { an: PI * .75, spread: 1.2, v0: 160, v1: 460, g: 900, w: 7, l: .45 }), slits: [0, 1, 2].map(i => ({ off: (i - 1) * 30 })) }),
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, red = '#ff2a3c', dark = env(t, 0, .3, 1.5, 2);
    fill(bk, '#120005', .6 * dark); vig(bk, .85 * dark, '#3a0008', .15);
    for (const s of P.smoke) { const age = (t - s.d) % 1.4; if (t < s.d || t > 1.7) continue; soft(bk, A.x + s.x + Math.sin(age * s.w * 3) * 12, A.y + 60 - s.v * age * 1.6, s.s * (1 + age), '#000000', .55 * (1 - age / 1.4) * dark); }
    S.st.A.f.push(`drop-shadow(0 0 ${18 * dark}px ${red})`);
    // the eyes open behind the target
    const eo = E.oB(seg(t, .3, .48), 2) * (1 - seg(t, 1.25, 1.45)), blink = t > .95 && t < 1.02 ? .1 : 1;
    if (eo > 0) for (const sx of [-1, 1]) {
      bk.save(); bk.translate(D.x + sx * 92, D.top - 6); bk.rotate(sx * .18); bk.scale(1, eo * blink);
      glow(bk, 0, 0, 90, red, .55); bk.beginPath(); bk.moveTo(-50, 0); bk.quadraticCurveTo(0, -30, 50, 0); bk.quadraticCurveTo(0, 30, -50, 0); bk.fillStyle = '#ff3a4c'; bk.fill();
      bk.beginPath(); bk.ellipse(sx * 4 + Math.sin(t * 3) * 3, 0, 5, 20, 0, 0, TAU); bk.fillStyle = '#1a0004'; bk.fill(); blob(bk, -12, -8, 4, 'rgba(255,220,220,.8)'); bk.restore();
    }
    // three claw rakes: dark blades with a hot red edge, each with a tiny freeze
    const T = [.66, .76, .86]; let u = t; for (const x of T) u = hs(u, x, .04);
    T.forEach((at, i) => {
      const off = P.slits[i].off, cx = D.x + 160 + off, cy = D.y - 190;
      swipe(fr, cx, cy, 300, 2.35, 1.82, u - at + .08, { col: red, w: 30, d: .07, life: .26, core: '#1a0006' });
      S.hit(u, at, 'D', { power: .5, dir: [-.5, .5], shake: 4, glow: i === 2, color: red, n: i === 2 ? 4 : null });
      drawSparks(fr, P.ink.slice(i * 8, i * 8 + 8), D.x - 30 + off, D.y + 30, u - at, '#5a0010');
    });
    S.impact(t, T[2], .03);
    const tau = u - T[0];
    if (tau > 0) S.onCard(fr, 'D', (w, h) => { const a = 1 - seg(tau, .7, 1.2); for (let i = 0; i < 3; i++) { if (u < T[i]) continue; const off = P.slits[i].off, k = E.oE(seg(u, T[i], T[i] + .06)); fr.save(); fr.translate(off - 4, 0); fr.rotate(-.75); fr.globalAlpha = a; fr.fillStyle = '#16000a'; fr.beginPath(); fr.ellipse(0, 0, 6, 90 * k, 0, 0, TAU); fr.fill(); fr.globalCompositeOperation = 'lighter'; fr.strokeStyle = red; fr.lineWidth = 2; fr.stroke(); fr.restore(); } });
    glow(fr, D.x, D.y, 150, red, .6 * dk(u - T[2], .5));
  },
});

anim({
  key: 'feather', group: 'Archetypes', name: 'Feather gust', who: 'Birds, and Swoop / Gust / Wind moves', atk: 'anonagon_jeremy', move: 'Tailwind Swoop', dur: 2,
  setup(S, R) {
    const D = S.g.D;
    return {
      burst: Array.from({ length: 22 }, () => { const an = rr(R, 0, TAU), v = rr(R, 120, 340); return { x: D.x + rr(R, -30, 30), y: D.y + rr(R, -40, 40), vx: Math.cos(an) * v + 60, vy: Math.sin(an) * v - 60, k: 2.2, g: 160, spin: rr(R, -5, 5), fl: rr(R, 5, 11), s: rr(R, .7, 1.3), ph: rr(R, 0, 6) }; }),
      trail: Array.from({ length: 12 }, (_, i) => ({ k: .1 + i * .07, off: rr(R, -12, 12), spin: rr(R, -4, 4), fl: rr(R, 5, 10), s: rr(R, .6, 1) })),
      wind: Array.from({ length: 16 }, () => ({ x: rr(R, 40, 500), y: rr(R, 80, 600), l: rr(R, 80, 180), d: rr(R, 0, .5), c: rr(R, -.5, .5) })),
    };
  },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, I = .58, u = hs(t, I, .07), st = S.st.A;
    const feather = (c, x, y, rot, fl, s, a) => { if (a <= 0) return; c.save(); c.translate(x, y); c.rotate(rot); c.scale(s * Math.cos(fl), s); c.globalAlpha = clamp(a); c.beginPath(); c.moveTo(0, -20); c.bezierCurveTo(9, -12, 8, 10, 1, 18); c.lineTo(-1, 18); c.bezierCurveTo(-8, 8, -8, -12, 0, -20); const g = c.createLinearGradient(-8, 0, 8, 0); g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#f2f4f8'); g.addColorStop(1, '#c9d0dc'); c.fillStyle = g; c.fill(); c.strokeStyle = '#b8c0cc'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, -18); c.lineTo(0, 24); c.stroke(); c.restore(); };
    // swoop path: out wide to the left, then dive into the target
    const p0 = [A.x, A.y], p1 = [A.x - 230, A.y - 90], p2 = [D.x - 200, D.y + 160], p3 = [D.x - 10, D.y + 120];
    const bz = k => { const m = 1 - k; return [0, 1].map(j => m * m * m * p0[j] + 3 * m * m * k * p1[j] + 3 * m * k * k * p2[j] + k * k * k * p3[j]); };
    const go = E.ioC(seg(u, .12, I)), back = E.oB(seg(u, I + .12, I + .55), 1.1);
    if (u > .12 && u < I + .55) {
      const [x, y] = u < I + .12 ? bz(go) : bz(1).map((v, j) => lerp(v, p0[j], back)), [x2, y2] = bz(Math.min(1, go + .02));
      st.x += x - A.x; st.y += y - A.y; st.r += u < I + .12 ? clamp(Math.atan2(y2 - y, x2 - x) * 180 / PI + 90, -40, 40) * .6 : 12 * (1 - back);
      const sp = Math.sin(go * PI); st.sx *= 1 - .08 * sp; st.sy *= 1 + .08 * sp;
    }
    st.y += 10 * E.oC(seg(u, 0, .12)) * (u < .12 ? 1 : 0);
    // wind streaks bend toward the target
    const wa = env(t, .1, .25, .9, 1.2);
    for (const w of P.wind) { const k = ((t - w.d) * 1.6) % 1; if (t < w.d) continue; const x = w.x + k * 160, y = w.y - k * 260; bk.save(); bk.globalAlpha = wa * Math.sin(k * PI) * .6; bk.strokeStyle = '#dfe8ff'; bk.lineWidth = 2; bk.lineCap = 'round'; bk.beginPath(); bk.moveTo(x, y); bk.quadraticCurveTo(x + w.l * .5 * w.c + 30, y - w.l * .5, x + 60, y - w.l); bk.stroke(); bk.restore(); }
    for (const f of P.trail) { const age = u - (.12 + f.k * (I - .12)); if (age < 0 || age > 1) continue; const [x, y] = bz(f.k); feather(fr, x + f.off + age * 30, y + age * 60, f.spin * age, f.fl * age, f.s, 1 - age); }
    S.hit(u, I, 'D', { n: 4, power: 1.1, dir: [.5, -.8], spin: 9, color: '#e86a3a' }); S.punch(u, I, .03);
    const tau = u - I;
    if (tau >= 0) { glow(fr, D.x, D.y + 60, 120, '#ffffff', .6 * dk(tau, .3)); for (let i = 0; i < 3; i++) shockRing(fr, D.x - 10, D.y + 100, tau - i * .07, { r: 120, w: 4, col: '#eef3ff', l: .4, flat: .7 }); for (const f of P.burst) { const [x, y] = pp(f, tau); feather(fr, x + Math.sin(tau * 5 + f.ph) * 12, y, f.spin * tau + f.ph, f.fl * tau, f.s, 1 - seg(tau, .7, 1.1)); } }
  },
});

anim({
  key: 'nightdust', group: 'Archetypes', name: 'Night dust', who: 'Night cards, and Dust / Lamp / Evening moves', atk: 'scrunge_corin', move: 'Wing Dust', dur: 2.2,
  setup(S, R) {
    const A = S.g.A, D = S.g.D;
    return {
      moths: Array.from({ length: 6 }, (_, i) => ({ d: .15 + i * .07, sx: A.x + rr(R, -50, 50), sy: A.top + rr(R, 0, 40), tx: D.x + rr(R, -50, 50), ty: D.y + rr(R, -60, 50), wv: rr(R, 30, 60), ph: rr(R, 0, 6) })),
      motes: Array.from({ length: 90 }, () => ({ m: (R() * 6) | 0, k: R(), ox: rr(R, -10, 10), oy: rr(R, -10, 10), tw: rr(R, 6, 14) })),
      swirl: Array.from({ length: 40 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 40, 110), sp: rr(R, 2, 4), s: rr(R, 1.5, 4) })),
      fall: Array.from({ length: 40 }, () => ({ x: rr(R, -90, 90), y: rr(R, -100, 60), v: rr(R, 30, 80), s: rr(R, 1.5, 3.5), d: rr(R, 0, .4) })),
    };
  },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, pur = '#b98cff', night = env(t, 0, .4, 1.7, 2.2), I = 1.05;
    fill(bk, '#0c0620', .62 * night); vig(bk, .5 * night, '#05010f');
    // crescent moon rises behind
    const mr = seg(t, .05, .6), mx = 440, my = lerp(150, 90, E.oC(mr));
    glow(bk, mx, my, 120, '#cdb8ff', .5 * night); blob(bk, mx, my, 40, '#f4efff', night); bk.globalCompositeOperation = 'destination-out'; blob(bk, mx + 15, my - 9, 36, '#000', night); bk.globalCompositeOperation = 'source-over';
    const mpos = (m, k) => [lerp(m.sx, m.tx, E.ioS(k)) + Math.sin(k * 7 + m.ph) * m.wv, lerp(m.sy, m.ty, E.ioS(k)) + Math.cos(k * 5 + m.ph) * 20];
    // glitter trails and fluttering moths
    for (const p of P.motes) { const m = P.moths[p.m], k = seg(t, m.d, m.d + .8); if (p.k > k) continue; const age = (k - p.k) * .8; if (age > .5) continue; const [x, y] = mpos(m, p.k); star(fr, x + p.ox, y + p.oy + age * 30, 4 * (1 - age / .5) * (.6 + .4 * Math.sin(t * p.tw)), 0, '#e8dcff', 1 - age / .5); }
    for (const m of P.moths) {
      const k = seg(t, m.d, m.d + .8); if (k <= 0 || k >= 1) continue; const [x, y] = mpos(m, k), flap = Math.abs(Math.sin(t * 28 + m.ph));
      glow(fr, x, y, 34, pur, .6); fr.save(); fr.translate(x, y); fr.scale(1.7, 1.7); fr.fillStyle = '#f2ebff';
      for (const sx of [-1, 1]) { fr.save(); fr.scale(sx * (.35 + .65 * flap), 1); fr.beginPath(); fr.ellipse(9, -4, 10, 7, -.4, 0, TAU); fr.ellipse(7, 6, 6, 5, .4, 0, TAU); fr.fill(); fr.restore(); }
      fr.fillStyle = '#4a3a6a'; fr.fillRect(-1.5, -7, 3, 14); fr.restore();
    }
    // the dust gathers round the target and flares
    const sw = env(t, .7, .9, I, I + .2);
    for (const s of P.swirl) { const an = s.an + t * s.sp, [cx, cy] = S.at('D'); star(fr, cx + Math.cos(an) * s.r * (1.2 - sw * .3), cy + Math.sin(an) * s.r * 1.3, s.s * 1.6, t * 2, '#e8dcff', sw); }
    S.hit(t, I, 'D', { n: 3, power: .8, color: '#8a4bff', dir: [0, -.5] }); S.flash(t, I, .12, '#d8c4ff', .35);
    const tau = t - I;
    if (tau >= 0) { glow(fr, D.x, D.y, 170, pur, dk(tau, .5)); star(fr, D.x, D.y, 120 * dk(tau, .3), .4, '#ffffff', 1, 4, .06); shockRing(fr, D.x, D.y, tau, { r: 190, w: 6, col: pur, l: .5 });
      S.st.D.f.push(`saturate(${1 - .5 * env(tau, 0, .2, .6, 1)})`);
      for (const f of P.fall) { const age = tau - f.d; if (age < 0 || age > .9) continue; star(fr, D.x + f.x + Math.sin(age * 4 + f.x) * 8, D.y + f.y + f.v * age, f.s * 1.5, age * 3, '#f0e6ff', 1 - age / .9); } }
  },
});

anim({
  key: 'pounce', group: 'Archetypes', name: 'Cat pounce', who: 'Cats, and Pounce moves', atk: 'scrunge_june', move: 'Gremlin Pounce', dur: 2.1,
  setup: (S, R) => ({ cloud: Array.from({ length: 16 }, (_, i) => ({ an: i / 16 * TAU, r: rr(R, 50, 80), s: rr(R, 34, 52), ph: rr(R, 0, 6) })), bits: Array.from({ length: 14 }, () => ({ an: rr(R, 0, TAU), d: rr(R, 0, .5), kind: (R() * 4) | 0, ph: rr(R, 0, 6) })) }),
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, st = S.st.A, L = .3, I = .56, OUT = 1.3, dy = D.y - A.y + 30;
    // butt wiggle, leap toward the camera, land in a scrap
    if (t < L) { const k = seg(t, 0, L); st.r += Math.sin(t * 40) * 4 * k; st.y += 10 * k; st.sy *= 1 - .06 * k; st.sx *= 1 + .04 * k; }
    else if (t < I) { const k = seg(t, L, I); st.y += lerp(10, dy, E.ioS(k)) - Math.sin(k * PI) * 90; st.sx *= 1 + .18 * Math.sin(k * PI); st.sy *= 1 + .26 * Math.sin(k * PI); st.r += -8 * Math.sin(k * PI); }
    else if (t < OUT) { st.y += dy; st.o = 0; }
    else { const k = seg(t, OUT, OUT + .4); st.y += lerp(dy, 0, E.oB(k, 1.2)) - Math.sin(k * PI) * 60; st.r += 10 * (1 - k); }
    // fight cloud
    const cl = env(t, I - .02, I + .06, OUT - .08, OUT + .08);
    if (cl > 0) {
      const [cx, cy] = [D.x, D.y + 40];
      S.st.D.o = 1 - .85 * cl; S.st.D.x += nz(t * 2, 2) * 8 * S.mot; S.st.D.r += nz(t * 2, 5) * 6;
      for (const b of P.bits) { const k = ((t - I - b.d) * 2.2) % 1; if (t < I + b.d) continue; const r = 70 + 60 * k, x = cx + Math.cos(b.an + t) * r, y = cy + Math.sin(b.an + t) * r * .8, a = cl * Math.sin(k * PI);
        if (b.kind === 0) star(fr, x, y, 14, t * 6, '#ffe066', a, 5, .45, false); else if (b.kind === 1) txt(fr, '#!', x, y, 20, { a, fill: '#ffffff', out: '#222', lw: 5 }); else if (b.kind === 2) { fr.save(); fr.globalAlpha = a; fr.strokeStyle = '#ff6fa8'; fr.lineWidth = 4; fr.lineCap = 'round'; for (let j = 0; j < 3; j++) { fr.beginPath(); fr.moveTo(x - 10 + j * 8, y - 12); fr.lineTo(x - 16 + j * 8, y + 12); fr.stroke(); } fr.restore(); } else { fr.save(); fr.globalAlpha = a; fr.strokeStyle = '#ffffff'; fr.lineWidth = 3; fr.beginPath(); fr.moveTo(x, y); fr.lineTo(x + Math.cos(b.an) * 24, y + Math.sin(b.an) * 24); fr.stroke(); fr.restore(); } }
      for (const c of P.cloud) { const r = c.r * (.85 + .15 * Math.sin(t * 18 + c.ph)) * cl, s = c.s * (.9 + .15 * Math.sin(t * 22 + c.ph)) * E.oB(Math.min(1, cl * 1.3), 2); blob(fr, cx + Math.cos(c.an) * r * 1.2, cy + Math.sin(c.an) * r * .8 + 6, s, '#9aa3b5', cl); }
      for (const c of P.cloud) { const r = c.r * (.85 + .15 * Math.sin(t * 18 + c.ph)) * cl, s = c.s * (.9 + .15 * Math.sin(t * 22 + c.ph)) * E.oB(Math.min(1, cl * 1.3), 2); blob(fr, cx + Math.cos(c.an) * r * 1.2, cy + Math.sin(c.an) * r * .8, s * .92, '#f4f6fb', cl); }
      blob(fr, cx, cy, 70 * cl, '#f4f6fb', cl);
      for (let i = 0; i < 3; i++) { const k = ((t * 3 + i / 3) % 1); txt(fr, ['POW', 'MRRP', 'HSS'][i], cx + [-50, 40, 0][i], cy + [-20, 10, 40][i] - k * 20, 22, { a: cl * Math.sin(k * PI), rot: [-.2, .15, -.05][i], italic: true, fill: ['#fff', '#ffd0e4'], out: '#4a1030', lw: 6 }); }
      S.shake(t, I, 6, .2); S.cam.x += nz(t * 1.5, 8) * 2 * cl * S.mot;
    }
    S.hit(t, OUT - .05, 'D', { n: 2, power: .8, color: '#ff6fa8', glow: true });
    if (t > OUT - .05) S.onCard(fr, 'D', (w, h) => { const a = 1 - seg(t, OUT + .5, OUT + .8); fr.globalAlpha = a; fr.strokeStyle = '#ff4f92'; fr.lineWidth = 5; fr.lineCap = 'round'; for (let j = 0; j < 3; j++) { fr.beginPath(); fr.moveTo(-28 + j * 22, -40); fr.lineTo(-44 + j * 22, 30); fr.stroke(); } fr.strokeStyle = 'rgba(255,255,255,.7)'; fr.lineWidth = 1.5; for (let j = 0; j < 3; j++) { fr.beginPath(); fr.moveTo(-28 + j * 22, -40); fr.lineTo(-44 + j * 22, 30); fr.stroke(); } });
    const tp = t - OUT + .08; if (tp > 0 && tp < .5) for (let i = 0; i < 10; i++) { const an = i / 10 * TAU; soft(fr, D.x + Math.cos(an) * (60 + 120 * tp), D.y + 40 + Math.sin(an) * (40 + 90 * tp), 26 * (1 - tp), '#f4f6fb', (1 - tp / .5) * .8); }
  },
});

anim({
  key: 'howl', group: 'Archetypes', name: 'Howl', who: 'Loud moves: Howl, Bark, Won\'t Shut Up, Monologue', atk: 'jangle_fenrik', move: 'Sad Howl', dur: 2.1,
  setup: (S, R) => ({ tears: Array.from({ length: 10 }, () => ({ x: rr(R, -40, 40), vx: rr(R, -90, 90), vy: rr(R, -200, -100), d: rr(R, 0, .6) })) }),
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, st = S.st.A, H0 = .32, H1 = 1.15, I = .55, ox = A.x, oy = A.top + 4, col = '#9fd0ff';
    const rear = E.oC(seg(t, 0, H0)) * (1 - E.ioS(seg(t, H1, H1 + .3)));
    st.r += -5 * rear; st.y += 10 * rear - 14 * env(t, H0, H0 + .05, H1, H1 + .2); st.sx *= 1 + .05 * rear; st.sy *= 1 + .05 * rear;
    const on = env(t, H0, H0 + .05, H1, H1 + .2);
    if (on > 0) { st.x += nz(t * 2, 3) * 2 * S.mot; focus(bk, ox, oy, t, .14 * on, { r0: 90, n: 50, col: '#cfe4ff' }); S.cam.x += nz(t * 1.6, 1) * 2.5 * on * S.mot; S.cam.y += nz(t * 1.6, 6) * 2.5 * on * S.mot; }
    // sound rings: thick arcs pulsing out toward the target
    for (let i = 0; i < 12; i++) { const b = H0 + i * .075, k = seg(t, b, b + .55); if (k <= 0 || k >= 1 || b > H1) continue; const r = 30 + 380 * E.oC(k), a = (1 - k) * on; crescent(fr, ox, oy, r, -PI / 2 - .55, -PI / 2 + .55, 22 * (1 - k * .6), rgba(col, .75), a, true); crescent(fr, ox, oy, r, -PI / 2 - .5, -PI / 2 + .5, 8 * (1 - k * .6), '#ffffff', a, true); }
    if (on > 0) txt(fr, 'AWOOOO', ox + 150, oy - 50, 32 + 4 * Math.sin(t * 20), { rot: -.18 + .04 * Math.sin(t * 13), italic: true, a: on, fill: ['#ffffff', '#bfe0ff'], out: '#14304a', lw: 8, ls: 1 });
    for (const p of P.tears) { const age = t - H0 - p.d; if (age < 0 || age > .8) continue; const x = ox + p.x + p.vx * age, y = oy + 30 + p.vy * age + 600 * age * age; fr.save(); fr.translate(x, y); fr.globalAlpha = 1 - age / .8; fr.beginPath(); fr.moveTo(0, -9); fr.quadraticCurveTo(6, 0, 0, 6); fr.quadraticCurveTo(-6, 0, 0, -9); fr.fillStyle = '#7cc8ff'; fr.fill(); fr.restore(); }
    // the target rattles in the noise
    const rat = env(t, I, I + .05, H1, H1 + .2); S.st.D.x += nz(t * 3, 2) * 6 * rat * S.mot; S.st.D.y += nz(t * 3, 9) * 3 * rat * S.mot; S.st.D.sx *= 1 - .04 * rat; S.st.D.sy *= 1 - .04 * rat;
    S.hit(t, I, 'D', { n: 5, power: .9, color: '#4a8fe0', dir: [0, -1] });
  },
});

anim({
  key: 'bite', group: 'Archetypes', name: 'Fang bite', who: 'Beasts, and Bite / Fang / Nibble moves', atk: 'jangle_vesper', move: 'Fang Flick', dur: 1.9,
  setup: (S, R) => ({ venom: Array.from({ length: 8 }, (_, i) => ({ x: -50 + i * 14 + rr(R, -4, 4), sp: rr(R, 30, 80), d: rr(R, 0, .3), s: rr(R, 3, 5) })) }),
  frame(S, t, P, bk, fr) {
    const D = S.g.D, pur = '#c58bff', I = .58, u = hs(t, I, .1), open = E.oB(seg(t, .12, .42), 1.4), snap = E.iE(seg(u, I - .06, I)), fade = 1 - seg(u, I + .25, I + .5);
    const gap = 112 * open * (1 - snap) + 12, a = Math.min(1, open * 1.4) * fade;
    fill(bk, '#100618', .45 * env(t, 0, .3, 1.2, 1.6));
    const jaw = (dir) => { // dir -1 upper jaw (teeth point down), 1 lower jaw
      const y = D.y + dir * gap; fr.save(); fr.translate(D.x, y); fr.scale(1.3, 1.3); fr.globalAlpha = a;
      glow(fr, 0, dir * 20, 140, pur, .45);
      fr.beginPath(); fr.moveTo(-120, dir * 40); fr.quadraticCurveTo(0, dir * 4, 120, dir * 40); fr.quadraticCurveTo(0, dir * 26, -120, dir * 40); fr.fillStyle = 'rgba(90,20,130,.85)'; fr.fill(); fr.strokeStyle = '#d9b8ff'; fr.lineWidth = 2; fr.stroke();
      for (let i = 0; i < 9; i++) { const x = -96 + i * 24, big = i === 1 || i === 7, h = big ? 48 : 26, base = dir * (18 - Math.abs(x) * .14); fr.beginPath(); fr.moveTo(x - 11, base); fr.lineTo(x, base - dir * h); fr.lineTo(x + 11, base); fr.closePath(); const g = fr.createLinearGradient(0, base, 0, base - dir * h); g.addColorStop(0, '#d9c6ff'); g.addColorStop(1, '#ffffff'); fr.fillStyle = g; fr.fill(); fr.strokeStyle = 'rgba(90,30,130,.6)'; fr.lineWidth = 1.2; fr.stroke(); }
      fr.restore();
    };
    if (a > 0) { jaw(-1); jaw(1); }
    S.hit(u, I, 'D', { n: 3, power: 1, dir: [0, 0], spin: 0, color: '#9a4bff', shake: 10 }); S.impact(t, I, .035);
    const tau = u - I; if (tau >= 0) { S.st.D.sy *= 1 - .12 * dk(tau, .3); S.st.D.sx *= 1 + .05 * dk(tau, .3); glow(fr, D.x, D.y, 160, pur, dk(tau, .4)); for (const sx of [-1, 1]) star(fr, D.x + sx * 80, D.y, 40 * dk(tau, .25), 0, '#ffffff', 1, 4, .1); }
    if (tau > 0) S.onCard(fr, 'D', (w, h) => { const al = 1 - seg(tau, .9, 1.2); for (const dir of [-1, 1]) for (const x of [-72, -48, 48, 72]) { const y = dir * 22 + (Math.abs(x) - 60) * .1 * dir; glow(fr, x, y, 14, pur, al); blob(fr, x, y, 4.5, '#2a0a3a', al); } for (const v of P.venom) { const age = tau - v.d; if (age < 0) continue; const len = Math.min(90, v.sp * age); fr.globalAlpha = al; fr.fillStyle = '#a86bff'; rrect(fr, v.x - v.s / 2, 26, v.s, len + 4, v.s / 2); fr.fill(); blob(fr, v.x, 28 + len, v.s * .8, '#c99bff', al); fr.globalAlpha = 1; } });
  },
});

// ---------- effects that play after a hit, and Captain Supers ----------
anim({
  key: 'boredom', group: 'Effects & Supers', name: 'Boredom', who: 'Plays after moves that give the opponent Boredom', atk: 'scrunge_june', move: 'Cat Nap', dur: 2.2,
  setup: (S, R) => ({ puff: Array.from({ length: 16 }, () => ({ k: R(), ox: rr(R, -30, 30), s: rr(R, 22, 40), ph: rr(R, 0, 6) })), z: [0, 1, 2, 3].map(i => ({ d: .55 + i * .22, x: rr(R, -10, 30), sw: rr(R, 14, 26) })) }),
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, lil = '#cbbfe6', dz = env(t, .5, .9, 1.7, 2.1);
    // a lazy yawn cloud drifts over
    for (const p of P.puff) { const k = clamp((t - .05) * 1.4 - p.k * .5); if (k <= 0 || k >= 1) continue; const x = lerp(A.x, D.x, E.ioS(k)) + p.ox + Math.sin(t * 2 + p.ph) * 14, y = lerp(A.top, D.y, E.ioS(k)) + Math.cos(t * 2 + p.ph) * 8; soft(fr, x, y, p.s * (1.3 + k * .8), lil, .75 * Math.sin(k * PI)); }
    S.st.A.r += -3 * env(t, 0, .2, .5, .8); S.st.A.sy *= 1 - .04 * Math.sin(seg(t, 0, .6) * PI); // the attacker stretches a yawn
    // the target goes drowsy: greys out, slumps, Zs float up
    S.st.D.f.push(`saturate(${1 - .7 * dz}) brightness(${1 - .12 * dz})`); S.st.D.r += 5 * E.ioS(dz); S.st.D.y += 8 * E.ioS(dz) + Math.sin(t * 3) * 2 * dz;
    for (const z of P.z) { const age = t - z.d; if (age < 0 || age > 1.2) continue; const k = age / 1.2; txt(fr, 'Z', D.r - 20 + z.x + Math.sin(age * 4) * z.sw, D.top + 90 - 120 * k, 30 + 34 * k, { rot: .25 * Math.sin(age * 3), a: Math.sin(k * PI), fill: ['#ffffff', '#d9cfff'], out: '#3a2a5a', lw: 6 }); }
    vig(fr, .25 * dz, '#2a2040', .3);
    S.tag(t, .7, D.x, D.top - 22, `+${S.opt.n ?? 2} BOREDOM`, '#cbbfe6', { life: 1.4 });
  },
});

anim({
  key: 'drain', group: 'Effects & Supers', name: 'Creativity drain', who: 'Plays after moves that take the opponent\'s Creativity', atk: 'lord_fey_v2', move: 'Wicked Grin', dur: 2.1,
  setup(S, R) { return { orbs: Array.from({ length: 30 }, (_, i) => ({ d: .3 + i * .022 + rr(R, 0, .03), ox: rr(R, -50, 50), oy: rr(R, -70, 60), sw: rr(R, -170, 170), h: (i * 37) % 360, s: rr(R, 7, 12) })) }; },
  frame(S, t, P, bk, fr) {
    const A = S.g.A, D = S.g.D, k0 = env(t, .25, .45, 1.2, 1.5);
    vig(bk, .5 * k0, '#120a20');
    S.st.D.f.push(`saturate(${1 - .75 * seg(t, .35, 1.1) * (1 - seg(t, 1.5, 2))})`); S.st.D.sx *= 1 - .03 * k0; S.st.D.sy *= 1 - .03 * k0;
    for (const o of P.orbs) {
      const k = seg(t, o.d, o.d + .55); if (k <= 0 || k >= 1) continue; const e = E.ioC(k), x0 = D.x + o.ox, y0 = D.y + o.oy, x1 = A.x, y1 = A.y - 20, cx = (x0 + x1) / 2 + o.sw, cy = (y0 + y1) / 2;
      const pos = q => [(1 - q) ** 2 * x0 + 2 * (1 - q) * q * cx + q * q * x1, (1 - q) ** 2 * y0 + 2 * (1 - q) * q * cy + q * q * y1], [x, y] = pos(e), [bx, by] = pos(Math.max(0, e - .12)), col = `hsl(${o.h} 95% 66%)`;
      fr.save(); fr.globalCompositeOperation = 'lighter'; fr.globalAlpha = Math.sin(k * PI); fr.strokeStyle = col; fr.lineWidth = o.s; fr.lineCap = 'round'; fr.beginPath(); fr.moveTo(bx, by); fr.quadraticCurveTo((bx + x) / 2 + 6, (by + y) / 2, x, y); fr.stroke(); fr.restore();
      blob(fr, x, y, o.s * .7, '#ffffff', Math.sin(k * PI)); star(fr, x, y, o.s * 2.4, t * 5, '#ffffff', Math.sin(k * PI) * .8);
    }
    const ab = env(t, .7, .9, 1.4, 1.8); S.st.A.f.push(`drop-shadow(0 0 ${20 * ab}px hsl(${(t * 400) % 360} 95% 65%))`); S.st.A.sx *= 1 + .04 * ab; S.st.A.sy *= 1 + .04 * ab;
    S.tag(t, .55, D.x, D.top - 22, `−${S.opt.n ?? 1} CREATIVITY`, '#ff9ad5', { life: 1.4 });
  },
});

anim({
  key: 'heal', group: 'Effects & Supers', name: 'Heal', who: 'Plays after moves that heal', atk: 'scrunge_noxx_darmen', move: 'Dad Hug', dur: 2,
  setup: (S, R) => ({ plus: Array.from({ length: 14 }, () => ({ x: rr(R, -80, 80), d: rr(R, 0, .8), v: rr(R, 60, 120), s: rr(R, 8, 16), ph: rr(R, 0, 6) })), hearts: [0, 1, 2].map(i => ({ x: (i - 1) * 50, d: .3 + i * .15 })), mote: Array.from({ length: 30 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 60, 100), d: rr(R, 0, .6), s: rr(R, 2, 4) })) }),
  frame(S, t, P, bk, fr) {
    const A = S.g.A, gr = '#7dffa0', on = env(t, .05, .3, 1.4, 1.9);
    bk.save(); bk.translate(A.x, A.bot - 6); bk.scale(1, .3); glow(bk, 0, 0, 170, gr, .6 * on); ring(bk, 0, 0, 100 + 10 * Math.sin(t * 6), 4, gr, .7 * on); bk.restore();
    for (let i = 0; i < 2; i++) shockRing(bk, A.x, A.bot - 6, t - .2 - i * .35, { flat: .3, r: 150, w: 5, col: gr, l: .8 });
    fr.save(); fr.globalCompositeOperation = 'lighter'; const g = fr.createLinearGradient(0, A.top - 160, 0, A.bot); g.addColorStop(0, rgba(gr, 0)); g.addColorStop(1, rgba(gr, .28 * on)); fr.fillStyle = g; fr.fillRect(A.l - 20, A.top - 160, A.w + 40, A.h + 160); fr.restore();
    S.st.A.f.push(`drop-shadow(0 0 ${18 * on}px ${gr}) brightness(${1 + .12 * on})`); S.st.A.y += -6 * E.ioS(on);
    const plus = (x, y, s, a) => { fr.save(); fr.globalAlpha = clamp(a); fr.fillStyle = gr; rrect(fr, x - s / 2, y - s / 6, s, s / 3, s / 6); fr.fill(); rrect(fr, x - s / 6, y - s / 2, s / 3, s, s / 6); fr.fill(); fr.restore(); glow(fr, x, y, s * 1.4, gr, a * .6); };
    for (const p of P.plus) { const age = (t - p.d); if (age < 0 || age > 1.1) continue; plus(A.x + p.x + Math.sin(age * 4 + p.ph) * 8, A.y + 40 - p.v * age, p.s, Math.sin(age / 1.1 * PI)); }
    for (const h of P.hearts) { const age = t - h.d; if (age < 0 || age > 1) continue; const x = A.x + h.x + Math.sin(age * 5) * 6, y = A.top + 10 - 110 * E.oC(age), s = 14 * E.oB(Math.min(1, age * 4), 2); fr.save(); fr.translate(x, y); fr.globalAlpha = 1 - seg(age, .6, 1); fr.fillStyle = '#ff6b8a'; fr.beginPath(); fr.moveTo(0, s * .9); fr.bezierCurveTo(-s * 1.4, -s * .1, -s * .7, -s * 1.1, 0, -s * .35); fr.bezierCurveTo(s * .7, -s * 1.1, s * 1.4, -s * .1, 0, s * .9); fr.fill(); fr.restore(); }
    for (const m of P.mote) { const age = t - m.d; if (age < 0 || age > 1) continue; star(fr, A.x + Math.cos(m.an + age * 2) * m.r, A.y + Math.sin(m.an + age * 2) * m.r * .6 - age * 40, m.s * 1.5, age * 4, '#eaffef', 1 - age); }
    S.num(t, .45, 'A', '+' + (S.opt.n ?? 1), { color: '#2fbf5a', ny: -40 }); S.tag(t, .55, A.x, A.top - 24, 'HEALED', gr, { life: 1.2 });
  },
});

anim({
  key: 'super', group: 'Effects & Supers', name: 'Captain Super', who: 'Cut-in for every Captain Super (shown: Xee\'s Supernova)', atk: 'captain_xee', move: 'Supernova', dur: 3,
  setup(S, R) {
    const im = new Image(); if (!S.opt.img) im.src = CARD.captain_xee.art; // portrait for the cut-in (the game passes the Captain's loaded art)
    return { im, lines: Array.from({ length: 40 }, () => ({ y: rr(R, -70, 70), l: rr(R, 60, 220), v: rr(R, 900, 1800), o: R(), w: rr(R, 1.5, 4) })), conv: Array.from({ length: 50 }, () => ({ an: rr(R, 0, TAU), r: rr(R, 120, 320), d: rr(R, 0, .25) })),
      boom: Array.from({ length: 70 }, () => { const an = rr(R, 0, TAU), v = rr(R, 200, 800); return { an, v, s: rr(R, 2, 6), l: rr(R, .5, 1.2), col: mix('#9a6bff', '#ff6fe0', R()) }; }), sky: Array.from({ length: 50 }, () => ({ x: rr(R, 0, W), y: rr(R, 0, H), s: rr(R, 1, 2.5) })) };
  },
  frame(S, t, P, bk, fr) {
    const D = S.g.D, mag = '#ff4fd8', vio = '#7a3bff', B0 = .2, B1 = 1.35, N = 1.95;
    const dark = env(t, 0, .2, 2.4, 2.9); fill(bk, '#05030c', .85 * dark); for (const s of P.sky) blob(bk, s.x, s.y, s.s, '#ffffff', .6 * dark);
    S.st.A.o = 1 - .9 * env(t, .1, .3, 2.3, 2.7);
    // diagonal banner with the Captain, speed lines and the Super's name
    const bi = E.oE(seg(t, B0, B0 + .22)), bo = E.iC(seg(t, B1 - .15, B1)), cy = 300;
    if (bi > 0 && bo < 1) {
      const sl = lerp(-W * 1.2, 0, bi) + lerp(0, W * 1.3, bo);
      fr.save(); fr.translate(W / 2 + sl, cy); fr.rotate(-.16);
      fr.fillStyle = '#ffffff'; fr.fillRect(-W * 2, -86, W * 4, 172);
      const g = fr.createLinearGradient(-W / 2, 0, W / 2, 0); g.addColorStop(0, '#2a0a5a'); g.addColorStop(.5, vio); g.addColorStop(1, mag); fr.fillStyle = g; fr.fillRect(-W * 2, -78, W * 4, 156);
      fr.beginPath(); fr.rect(-W * 2, -78, W * 4, 156); fr.clip();
      for (const l of P.lines) { const x = ((l.o * 1400 - t * l.v) % 1400 + 1400) % 1400 - 700; fr.fillStyle = 'rgba(255,255,255,.35)'; fr.fillRect(x, l.y, l.l, l.w); }
      const im = S.opt.img?.naturalWidth ? S.opt.img : S.g.A?.img?.naturalWidth ? S.g.A.img : P.im; if (im.naturalWidth) { const s = 210 / im.naturalHeight, w = im.naturalWidth * s; fr.drawImage(im, -W / 2 + 10 + 30 * seg(t, B0, B1), -100, w, 210); }
      fr.restore();
      const nm = (S.opt.name || 'Supernova').toUpperCase(); txt(fr, nm, W / 2 + 60 + sl * 1.15 - 40 * seg(t, B0, B1), cy - 6 + 20, Math.min(64, 900 / Math.max(6, nm.length)), { rot: -.16, italic: true, fill: ['#ffffff', '#ffe0fa', '#ff9de8'], out: '#2a0040', lw: 12, ls: 2 });
      txt(fr, (S.opt.sub || 'Captain Xee · Super').toUpperCase(), W / 2 + 90 + sl * 1.3, cy + 52, 18, { rot: -.16, italic: true, fill: '#ffffff', out: '#2a0040', lw: 5, ls: 3 });
    }
    S.bars(fr, env(t, 0, .2, 2.4, 2.8));
    // a point of light gathers on the target, collapses, then goes nova
    const g0 = seg(t, B1, N);
    for (const c of P.conv) { const k = seg(t, B1 + c.d, N); if (k <= 0 || k >= 1) continue; const r = c.r * (1 - E.iC(k)); streak(fr, D.x + Math.cos(c.an) * (r + 30), D.y + Math.sin(c.an) * (r + 30), D.x + Math.cos(c.an) * r, D.y + Math.sin(c.an) * r, 2.5, '#ffd6fa', k, false); }
    if (t > B1 && t < N) { const s = t > N - .1 ? lerp(1, .15, seg(t, N - .1, N)) : 1; glow(fr, D.x, D.y, (30 + 70 * g0) * s, mag, 1); blob(fr, D.x, D.y, (6 + 12 * g0) * s, '#ffffff'); star(fr, D.x, D.y, 50 * g0 * s, t * 4, '#ffffff', 1, 4, .1); }
    const tn = t - N;
    if (tn >= 0) {
      S.flash(t, N, .25, '#ffffff', 1); S.impact(t, N, .05); S.punch(t, N, .1, .6); S.shake(t, N, 18, .7);
      for (let i = 0; i < 3; i++) shockRing(fr, D.x, D.y, tn - i * .08, { r: 520, w: 26 - i * 6, col: [mag, '#ffffff', vio][i], l: .8 });
      glow(fr, D.x, D.y, 340, mag, dk(tn, .7)); star(fr, D.x, D.y, 420 * E.oC(seg(tn, 0, .2)) * (1 - seg(tn, .2, .6)), .2, '#ffffff', 1, 4, .03);
      for (const p of P.boom) { const k = tn / p.l; if (k >= 1) continue; const d1 = p.v * p.l * E.oC(k), d0 = Math.max(0, d1 - 50); streak(fr, D.x + Math.cos(p.an) * d0, D.y + Math.sin(p.an) * d0, D.x + Math.cos(p.an) * d1, D.y + Math.sin(p.an) * d1, p.s, p.col, 1 - k); }
    }
    S.hit(t, N, 'D', { power: 1.5, color: mag, shake: 0 });
    (S.opt.tags || ['+3 BOREDOM', '−2 CREATIVITY']).forEach((tg, i) => S.tag(t, N + .3 + i * .12, D.x + (i ? 80 : -80), D.bot + 34, tg, i ? '#ff9ad5' : '#cbbfe6', { life: 1.1 }));
  },
});


// ---------- knockout finisher (plays after the attack when its target is knocked out) ----------
anim({
  key: 'kofin', group: null, name: 'Knockout finisher', who: '', atk: 'jegg_pomegranate', move: 'Juicy Burst', dur: 1.7,
  setup(S, R) {
    const g = S.g.D, cols = 3, rows = LOW ? 3 : 4, pts = [], [ux, uy] = S.rotv(0, 1); // (ux, uy): toward the attacker, in the card's upright space
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const edge = i === 0 || j === 0 || i === cols || j === rows; pts.push([i / cols * 100 + (edge ? 0 : rr(R, -9, 9)), j / rows * 100 + (edge ? 0 : rr(R, -7, 7))]); }
    const P2 = (i, j) => pts[j * (cols + 1) + i], tris = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = P2(i, j), b = P2(i + 1, j), c = P2(i + 1, j + 1), d = P2(i, j + 1); if ((i + j) % 2) tris.push([a, b, c], [a, c, d]); else tris.push([a, b, d], [b, c, d]); }
    const hx = 50 + ux * 22, hy = 50 + uy * 22, [gx, gy] = [S.sin, S.cos]; // impact point (%), and screen-down gravity in animation space
    const shards = tris.map(tri => {
      const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3, piece = S.clone('D', `clip-path: polygon(${tri.map(p => p[0] + '% ' + p[1] + '%').join(',')}); transform-origin: ${cx}% ${cy}%`);
      const dx = cx - hx, dy = cy - hy, d = Math.hypot(dx, dy) || 1, v = rr(R, 140, 320), up = rr(R, 160, 320); // fly away from the impact, popped up the screen first
      const [sx, sy] = [dx / d * v + rr(R, -40, 40), dy / d * v], [lx, ly] = [sx * S.cos + sy * S.sin, -sx * S.sin + sy * S.cos]; // screen-upright push -> animation space
      return { piece, vx: lx - gx * up, vy: ly - gy * up, gx: gx * 1100, gy: gy * 1100, spin: rr(R, -540, 540), flip: rr(R, 4, 10) };
    });
    const ox = ux * g.h * .22, oy = uy * g.h * .22;
    const cracks = Array.from({ length: 7 }, (_, i) => bolt(R, ox, oy, ox + Math.cos(i / 7 * TAU) * 130, oy + Math.sin(i / 7 * TAU) * 160, 30, 4));
    return { shards, cracks, sp: sparks(R, 30, { spread: PI, v0: 200, v1: 700, w: 5, l: .5 }), dust: Array.from({ length: 30 }, () => ({ x: rr(R, -g.w / 2, g.w / 2), y: rr(R, -g.h / 2, g.h / 2), v: rr(R, 40, 160), s: rr(R, 2, 5), d: rr(R, 0, .3) })) };
  },
  frame(S, t, P, bk, fr) {
    const SH = .36, g = S.g.D, lb = env(t, 0, .12, 1.3, 1.65), gone = t >= SH;
    S.cam.f.push(`saturate(${1 - .6 * lb})`); S.bars(fr, E.oC(lb));
    if (!gone) {
      S.st.D.x += nz(t * 2, 4) * 3 * seg(t, .05, .3) * S.mot; S.st.D.f.push('saturate(.4) brightness(1.1)');
      S.onCard(fr, 'D', () => { const k = E.oE(seg(t, 0, .3)); for (const b of P.cracks) { const pts = b.slice(0, Math.max(2, Math.ceil(b.length * k))); path(fr, pts, 3.5, '#1a0508', .9, false); path(fr, pts, 1.6, '#ffffff', .9); } });
      return;
    }
    const sh = t - SH; S.st.D.o = 0;
    for (const p of P.shards) Object.assign(p.piece.st, { x: p.vx * sh + .5 * p.gx * sh * sh, y: p.vy * sh + .5 * p.gy * sh * sh, r: p.spin * sh, sx: Math.cos(p.flip * sh) * (1 - .3 * seg(sh, 0, 1)), sy: 1 - .3 * seg(sh, 0, 1), o: 1 - seg(sh, .7, 1.1), f: [`brightness(${1 + 1.5 * dk(sh, .25)})`] });
    S.flash(t, SH, .14, '#ffffff', .8); S.shake(t, SH, 12, .5); S.impact(t, SH, .05);
    glow(fr, g.x, g.y, 200, '#ff4060', dk(sh, .5)); drawSparks(fr, P.sp, g.x, g.y, sh, '#ffd0d8');
    for (const d of P.dust) { const age = sh - d.d; if (age < 0 || age > 1) continue; const dx = -d.v * age * S.sin, dy = -d.v * age * S.cos; star(fr, g.x + d.x + dx, g.y + d.y + dy, d.s * (1 - age), age * 4, '#ffe6ea', 1 - age); }
    const k = sh - .06; if (k > 0) {
      const pop = k < .14 ? lerp(3, 1, E.iC(k / .14)) : 1 + .02 * Math.sin(k * 10) * dk(k - .14, .4), a = 1 - seg(t, 1.3, 1.6);
      S.shake(t, SH + .2, 8, .3);
      glow(fr, g.x, g.y, 200, '#ff2a3c', .7 * a * Math.min(1, k * 8));
      burst(fr, g.x, g.y, 130 * Math.min(1, k * 7), 14, .35, .1 + k * .3, rgba('#ff2a3c', .9), null, 0, a, 21);
      txt(fr, 'K.O.', g.x, g.y, 96, { s: pop, rot: -.08, a, italic: true, fill: ['#ffffff', '#ffe066', '#ff9f1c'], out: '#3a0008', lw: 19, shadow: 'rgba(0,0,0,.4)', ls: 2 });
    }
  },
});

// ---------- which animation a move gets ----------
// element words in the name, then Pierce / Shield Break, then the move's kind from its name, then mechanics, then the archetype
const NAME = [[/\bice\b|frost/i, 'frost', 'ice in the name'], [/fire breath|flame|gummy breath/i, 'fire', 'fire in the name'], [/lava|molten/i, 'lava', 'lava in the name'], [/splash|sink|water/i, 'water', 'water in the name'],
  [/thorn|rose/i, 'thorn', 'plant in the name'], [/holy|smite/i, 'holy', 'holy in the name'], [/\bstar\b|\bsun|deity|nova|shine/i, 'starfall', 'star in the name']];
const NAME2 = [[/howl|shut up|noise|bark|monologue/i, 'howl', 'loud move'], [/fang|bite|nibble|chomp/i, 'bite', 'bite move'], [/shoot|fire!/i, 'gun', 'shooting move'],
  [/stare|glare|grin|silly face/i, 'stare', 'stare move'], [/stab|blade|sword|rake|slash|dual wield|claw/i, 'blade', 'blade move'], [/laser|beep|beam/i, 'laser', 'laser move'],
  [/surge|ether|wifi|zap|spark/i, 'zap', 'energy move'], [/hug|heal/i, 'heal', 'healing move'], [/splat|custard|cream|whip/i, 'butter', 'butter move'], [/dust|lamp|evening|coil/i, 'nightdust', 'night move'],
  [/pounce/i, 'pounce', 'pounce move'], [/swoop|gust|wind/i, 'feather', 'wind move'], [/barrage|three-way|flourish|assemble|combo/i, 'barrage', 'many hits'],
  [/sprint|tackle|tumble|zoomies|dash|kick|stomp|slider|dive|jumper/i, 'charge', 'running move'], [/spit|seed|toss|throw|tapioca|drip|delivery|paperwork|clippers/i, 'toss', 'thrown move']];
const ARCH = { Yummy: 'butter', Butter: 'butter', Bird: 'feather', Dragon: 'fire', Demonic: 'shadow', Machine: 'laser', Cat: 'pounce', Beast: 'bite', Star: 'starfall', Night: 'nightdust' };
const opsOf = m => [].concat(m.onHit || [], m.ops || []);
const opKeys = m => opsOf(m).map(o => Array.isArray(o) ? o[0] : o);
function pickWhy(c, m) {
  const n = m.name, ar = typeof archOf === 'function' ? archOf(c) : [], ops = opKeys(m);
  for (const [re, k, why] of NAME) if (re.test(n)) return [k, why];
  if (m.pierce) return ['pierce', 'Pierce'];
  if (m.shieldBreak) return ['shield', 'Shield Break'];
  if (/stare|glare/i.test(n) && ar.includes('Demonic')) return ['shadow', 'Demonic stare'];
  for (const [re, k, why] of NAME2) if (re.test(n)) return [k, why];
  if (ops.includes('splash')) return ['fire', 'hits everyone'];
  if (ops.includes('flip')) return ['barrage', 'coin-flip hits'];
  if ((m.power || 0) >= 5) return ['heavy', 'power 5+'];
  for (const a of ar) if (ARCH[a]) return [ARCH[a], a + ' archetype'];
  return ['bonk', 'default'];
}
const pick = (c, m) => pickWhy(c, m)[0];
// effects that play after the hit: [key, amount] (heal yourself, take the opponent's Creativity, give them Boredom)
function after(m) {
  const out = [];
  for (const o of opsOf(m)) {
    if (!Array.isArray(o)) continue; const [k, who, n] = o;
    if (k === 'hp' && who === 'self' && n < 0) out.push(['heal', -n]);
    if (k === 'healAll') out.push(['heal', who]);
    if (k === 'goof' && who === 'opp' && n < 0) out.push(['drain', -n]);
    if (k === 'bore' && who === 'opp' && n > 0) out.push(['boredom', n]);
  }
  return out;
}

// ---------- playing in the game ----------
// impact: when the main hit lands (seconds), so the game can show what follows (spill-over, blocked armour) in step
const IMP = { bonk: .3, blade: .44, pierce: .59, shield: .48, heavy: .66, charge: .4, barrage: .87, ko: .32, blocked: .3, toss: .74, stare: 1.08, gun: .67, fire: .9, frost: 1.03, lava: .52, zap: .46,
  water: .7, thorn: .74, holy: .66, starfall: 1.1, butter: .7, laser: .64, shadow: .94, feather: .58, nightdust: 1.05, pounce: 1.25, howl: .55, bite: .58, boredom: .7, drain: .55, heal: .45, super: 1.95, kofin: .36 };
const byKey = Object.fromEntries(ANIMS.map(a => [a.key, a]));
let layer = null;
const host = () => { if (!layer || !layer.isConnected) { layer = Object.assign(document.createElement('div'), { className: 'afx-layer' }); layer.style.cssText = 'position:fixed;inset:0;pointer-events:none'; (document.getElementById('fx') || document.body).append(layer); } return layer; };
// Plays one animation over the page. Returns { impact, ready, done, stop }: ready resolves a moment before the end (opt.tail seconds)
// so the board can move on while the last of it fades; the timers run on the clock, so a hidden tab never stalls the game.
function play(key, els, opt = {}) {
  const a = byKey[key]; if (!a || !els.D) return null;
  let S; try { S = new Stage(opt.host || host(), els, opt); S.load(a); } catch (e) { console.error(e); S?.destroy?.(); return null; }
  const sp = opt.speed || 1, t0 = performance.now(); let live = true, raf = 0, end;
  const frame = () => { if (!live) return; const t = Math.min(a.dur, (performance.now() - t0) / 1000 * sp); try { S.render(t); } catch (e) { console.error(e); return stop(); } if (t < a.dur) raf = requestAnimationFrame(frame); };
  const done = new Promise(r => { end = r; });
  const stop = () => { if (!live) return; live = false; cancelAnimationFrame(raf); S.destroy(); end(); };
  frame(); setTimeout(stop, a.dur / sp * 1000 + 40); AttackFX.last = { key, S }; // last: the running stage, for debugging and frame captures
  const at = s => new Promise(r => setTimeout(r, Math.max(0, s) / sp * 1000));
  if (typeof hitSfx === 'function') at(IMP[key] ?? .4).then(() => { if (live) hitSfx(key, opt.dmg ?? opt.n); }); // its sound lands with the hit (js/audio.js); a skipped one stays silent
  return { impact: at(IMP[key] ?? .4), ready: Promise.race([done, at(a.dur - (opt.tail ?? .35))]), done, stop };
}
return { CFG, ANIMS, byKey, Stage, pick, pickWhy, after, play, IMP };
})();
