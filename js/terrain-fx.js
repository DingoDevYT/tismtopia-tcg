// Terrains on the board: each player's half of the table takes their Terrain's top-down scene (js/terrain-scenes.js), painted for that
// half's exact size and kept gently warping by a small WebGL shader; the whole border of that half, all four sides, moves in the
// Terrain's own way, and when both players have one their colours crackle along the seam (a Clash). Yours is the bottom half.
// Phones and small machines run it at ~30 fps and a lower resolution; reduced motion shows a still frame; it holds still while an
// attack or Super plays (js/motion-board.js marks those with .mb-busy) and stops when the board is gone or the tab is hidden.
// Source and review harness: review/terrains/fx.js, review/terrain-board.html. Debug handle: window.TerrainFX.
const TerrainFX = (() => {
  const TERR = {
    terrain_whipped_wonderland: { fx: 'cream', a: '#ffd36b', b: '#ff9fb6', c: '#fff4d6', t1: '#ffe3c4', t2: '#e79a6a' },
    terrain_cherry_valley: { fx: 'petals', a: '#ffd5e3', b: '#ffffff', c: '#e4f1d9', t1: '#bbe0e3', t2: '#68a35d' },
    terrain_gummy_shallows: { fx: 'jelly', a: '#6fdc88', b: '#ff6b81', c: '#9ae8e1', t1: '#ffdbe5', t2: '#4fc6c8' },
    terrain_fiery_abyss: { fx: 'fire', a: '#ff5a1f', b: '#ffb347', c: '#ffe2a8', t1: '#4d100e', t2: '#0d0406' },
    terrain_server_room: { fx: 'data', a: '#4dffb8', b: '#4de1ff', c: '#d3f5e6', t1: '#1f6a53', t2: '#0b2620' },
    terrain_rainy_shelter: { fx: 'rain', a: '#9fb6cc', b: '#ffbf6b', c: '#c9dbef', t1: '#46576f', t2: '#1b2431' },
    terrain_overgrown_fields: { fx: 'grass', a: '#6f9443', b: '#d9c27a', c: '#f2c94c', t1: '#f1e4ba', t2: '#6d8d42' },
    terrain_genesis: { fx: 'stars', a: '#e7a8ff', b: '#ffe7fa', c: '#ffffff', t1: '#191540', t2: '#0b0a23' },
    terrain_darkside_moon: { fx: 'eclipse', a: '#d8cfea', b: '#fff3d6', c: '#e9e6f5', t1: '#0d0d1a', t2: '#05050c' },
    terrain_snowy_forest: { fx: 'snow', a: '#ffffff', b: '#cfe0f2', c: '#eef4fb', t1: '#c9b2c8', t2: '#2e3459' },
    terrain_luminescent_caverns: { fx: 'spores', a: '#5fe3d6', b: '#ff7acb', c: '#3e9e86', t1: '#1f5262', t2: '#0d0a1c' },
    terrain_deep_void: { fx: 'mist', a: '#6d86c0', b: '#34305e', c: '#24365a', t1: '#0b0e20', t2: '#04050d' },
  };
  const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const fract = v => v - Math.floor(v), hash = n => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);
  const nz = (t, s = 0) => Math.sin(t * 1.7 + s) * .5 + Math.sin(t * 2.9 + s * 1.3) * .3 + Math.sin(t * 5.3 + s * .7) * .2;
  const hex = c => { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${clamp(a)})`; };
  const SPR = {};
  const spr = col => { if (SPR[col]) return SPR[col]; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(.25, rgba(col, .7)); gr.addColorStop(.6, rgba(col, .18)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return SPR[col] = c; };
  const glow = (c, x, y, rx, ry, col, a) => { if (a <= .003) return; c.globalAlpha = clamp(a); c.drawImage(spr(col), x - rx, y - ry, rx * 2, ry * 2); c.globalAlpha = 1; };
  const P = 30; // the effect canvas reaches this far past the seam, so glows at the seam aren't cut
  const W = window, doc = document, LOW = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4, still = matchMedia('(prefers-reduced-motion: reduce)');
  let fixedT = null, t0 = performance.now(), raf = 0, dirty = true, hadBoard = false, last = 0;
  const halves = { opp: { id: null, born: -99 }, me: { id: null, born: -99 } };
  let ro = null, roBoard = null;
  const watch = board => { // layout settles after the board is built (hand deals in, fonts load): measure again whenever a part resizes
    if (roBoard === board) return; roBoard = board; ro?.disconnect(); ro = new W.ResizeObserver(() => mount());
    for (const e of [board, board.querySelector('.mid'), board.querySelector('.hand'), board.querySelector('.opp-hand')]) if (e) ro.observe(e); };

  // ---------- the scene: painted once per size into a canvas, then drawn every frame through a gentle warp ----------
  const VS = 'attribute vec2 a; varying vec2 v; void main() { v = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }';
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D tex; uniform vec2 res, org; uniform float t, amp, rev; varying vec2 v;
void main() {
  vec2 p = v * res; // css px, y down
  vec2 q = vec2(sin(p.y * .011 + t * .9) + .6 * sin((p.x * .6 + p.y) * .017 - t * 1.3), cos(p.x * .009 - t * .7) + .6 * cos((p.x - p.y * .7) * .015 + t * 1.1));
  q += .35 * vec2(sin(p.x * .023 + p.y * .019 + t * 1.7), cos(p.y * .021 - p.x * .017 - t * 1.5)); // a finer ripple on top
  vec3 c = texture2D(tex, clamp((p + q * amp) / res, 0., 1.)).rgb;
  c *= 1. + .05 * sin(p.x * .0045 + p.y * .003 - t * .4); // slow drifting light
  float a = 1.;
  if (rev < 1.) { float r = rev * length(res) * 1.05; a = 1. - smoothstep(r - 40., r, length(p - org)); }
  gl_FragColor = vec4(c * a, a);
}`;
  function makeArt() {
    const div = doc.createElement('div'), cv = doc.createElement('canvas'), src = document.createElement('canvas'); div.className = 'tzb-art'; div.append(cv);
    const A = { div, cv, src, key: '' }, gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) { A.flat = true; return A; } // no WebGL: the still painting is shown as it is (see paintArt)
    const sh = (type, s) => { const o = gl.createShader(type); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    A.gl = gl; A.u = Object.fromEntries(['res', 'org', 't', 'amp', 'rev'].map(n => [n, gl.getUniformLocation(pr, n)]));
    return A;
  }
  function fallbackScene(c, id, w, h) { // until scenes.js exists: a plain sky and three rolling hills in the Terrain's tint
    const T = TERR[id], g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, T.t1); g.addColorStop(1, T.t2); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 3; k++) { c.fillStyle = rgba(T.t2, .35 + k * .2); c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w + 20; x += 20) c.lineTo(x, h * (.55 + k * .14) + Math.sin(x / (160 - k * 30) + k * 2) * h * .06); c.lineTo(w, h); c.fill(); }
  }
  function paintArt(A, id, w, h) {
    const dpr = Math.min(LOW ? 1.25 : 2, W.devicePixelRatio || 1), key = `${id}|${w}|${h}|${dpr}|${!!window.TZScenes}`;
    if (A.key === key) return; A.key = key;
    A.src.width = Math.max(1, Math.round(w * dpr)); A.src.height = Math.max(1, Math.round(h * dpr));
    const c = A.src.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    try { window.TZScenes ? window.TZScenes.paint(c, id, w, h) : fallbackScene(c, id, w, h); } catch (e) { console.error(e); fallbackScene(c, id, w, h); }
    A.w = w; A.h = h;
    if (A.flat) { A.cv.width = A.src.width; A.cv.height = A.src.height; A.cv.getContext('2d').drawImage(A.src, 0, 0); return; }
    const gl = A.gl; A.cv.width = A.src.width; A.cv.height = A.src.height; gl.viewport(0, 0, A.cv.width, A.cv.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, A.src);
  }
  function drawArt(A, t, rev, oy) {
    if (A.flat) { A.div.style.opacity = rev; return; }
    const gl = A.gl, u = A.u; gl.uniform2f(u.res, A.w, A.h); gl.uniform2f(u.org, A.w / 2, oy); gl.uniform1f(u.t, t % 1000);
    gl.uniform1f(u.amp, clamp(Math.min(A.w, A.h) * .009, 2.2, 4.5)); gl.uniform1f(u.rev, rev); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // ---------- geometry: each half's border is a rounded rectangle; effects walk its outline with an inward normal ----------
  function outline(R, r) { // at(s): the point at distance s round the outline (clockwise from the top-left), with the inward normal
    const sw = R.w - 2 * r, sh = R.h - 2 * r, q = Math.PI * r / 2, L = 2 * (sw + sh) + 4 * q;
    const segs = [['l', R.x + r, R.y, 1, 0, sw], ['a', R.x + R.w - r, R.y + r, -Math.PI / 2, q], ['l', R.x + R.w, R.y + r, 0, 1, sh], ['a', R.x + R.w - r, R.y + R.h - r, 0, q],
      ['l', R.x + R.w - r, R.y + R.h, -1, 0, sw], ['a', R.x + r, R.y + R.h - r, Math.PI / 2, q], ['l', R.x, R.y + R.h - r, 0, -1, sh], ['a', R.x + r, R.y + r, Math.PI, q]];
    const at = s => { s = ((s % L) + L) % L;
      for (const g of segs) { const len = g[0] === 'l' ? g[5] : g[4];
        if (s <= len || g === segs[7]) { if (g[0] === 'l') return { x: g[1] + g[3] * s, y: g[2] + g[4] * s, nx: -g[4], ny: g[3] }; // inward normal of a clockwise edge
          const th = g[3] + s / r; return { x: g[1] + Math.cos(th) * r, y: g[2] + Math.sin(th) * r, nx: -Math.cos(th), ny: -Math.sin(th) }; }
        s -= len; }
    };
    return { L, at, top: x => x - R.x - r, bot: x => sw + q + sh + q + (R.x + R.w - r - x) };
  }
  // draw in a frame standing on the outline: local -y points inward, local x runs along it
  const frame = (c, g, p) => c.setTransform(g.dpr * -p.ny, g.dpr * p.nx, g.dpr * -p.nx, g.dpr * -p.ny, g.dpr * p.x, g.dpr * p.y);
  const flat = (c, g) => c.setTransform(g.dpr, 0, 0, g.dpr, 0, 0);
  const along = (g, step, fn) => { const n = Math.max(2, Math.round(g.L / step)); for (let i = 0; i < n; i++) { const s = i * g.L / n; fn(g.at(s), i, s, n); } };
  const ring = (c, g, d, wav) => { c.beginPath(); const n = Math.round(g.L / 5); for (let i = 0; i <= n; i++) { const s = i * g.L / n, p = g.at(s), k = d + (wav ? wav(s) : 0); c.lineTo(p.x + p.nx * k, p.y + p.ny * k); } c.closePath(); };
  const edgeGlow = (c, g, col, a, wdt = 2, d = 0) => { c.save(); c.strokeStyle = rgba(col, a); c.lineWidth = wdt; c.shadowColor = rgba(col, a); c.shadowBlur = 12; ring(c, g, d); c.stroke(); c.restore(); };

  // which Terrain each side has, from the game: yours is the bottom half. One that arrives mid-battle plays its entrance.
  function sync(board) {
    const g = typeof game !== 'undefined' && game && game.players ? game : null, fresh = !hadBoard; hadBoard = !!board;
    for (const [side, p] of [['me', typeof me !== 'undefined' ? me : 0], ['opp', 1 - (typeof me !== 'undefined' ? me : 0)]]) {
      const raw = board && g ? g.players[p]?.terrain : null, id = TERR[raw] ? raw : null, h = halves[side];
      if (h.id !== id) { h.id = id; h.born = fresh || still.matches ? -99 : clock(); if (h.art) h.art.key = ''; } }
  }
  function mount() { // the board is rebuilt on every render: put the layers back and measure the halves
    const board = doc.querySelector('.board'); sync(board); if (!board) return; watch(board); dirty = true; kick();
    const mid = board.querySelector('.mid'), br = board.getBoundingClientRect(), mr = mid ? mid.getBoundingClientRect() : { top: br.top + br.height / 2, height: 0, width: 0, left: 0, right: 0 };
    const seam = mr.top - br.top + mr.height / 2, H = board.clientHeight, Wd = board.clientWidth;
    // PC: the turn bar sits in the middle of the seam, so the border runs on the seam and discrete pieces keep out of the bar's span.
    // Phones: the bar spans the whole width, so each half's border stops at the bar's edge instead.
    const wide = mid && mr.width > br.width * .8, off = wide ? mr.height / 2 - 4 : 0, gap = mid && !wide ? [mr.left - br.left - 14, mr.right - br.left + 14] : null;
    const dpr = Math.min(LOW ? 1.25 : 2, W.devicePixelRatio || 1);
    for (const side of ['opp', 'me']) {
      const h = halves[side], id = h.id;
      if (!id) { h.art?.div.remove(); h.cv?.remove(); h.geo = null; continue; }
      if (!h.art || h.art.doc !== doc) { h.art = makeArt(); h.art.doc = doc; }
      if (!board.contains(h.art.div)) board.append(h.art.div); // appended: the board's grid places its parts by nth-child
      if (!h.cv) { h.cv = doc.createElement('canvas'); h.cv.className = 'tzb-fx'; } if (!board.contains(h.cv)) board.append(h.cv); // the same canvas moves to each new board
      const top = side === 'opp' ? 0 : seam, hh = side === 'opp' ? seam : H - seam;
      Object.assign(h.art.div.style, { top: top + 'px', height: hh + 'px' }); paintArt(h.art, id, Math.round(Wd), Math.round(hh));
      const vis = side === 'opp' ? seam - off : H - seam - off, ctop = side === 'opp' ? 0 : seam + off - P, ch = vis + P;
      Object.assign(h.cv.style, { top: ctop + 'px', width: Wd + 'px', height: ch + 'px' });
      if (h.cv.width !== Math.round(Wd * dpr) || h.cv.height !== Math.round(ch * dpr)) { h.cv.width = Math.round(Wd * dpr); h.cv.height = Math.round(ch * dpr); }
      const R = { x: 6, y: side === 'opp' ? 6 : P + 6, w: Wd - 12, h: vis - 12 }, O = outline(R, Math.min(22, R.h / 4));
      const seamEdge = side === 'opp' ? R.y + R.h : R.y;
      h.geo = { w: Wd, h: ch, dpr, R, ...O, seamEdge, sMid: side === 'opp' ? O.bot(Wd / 2) : O.top(Wd / 2), artOy: side === 'opp' ? hh : 0,
        hidden: p => !!gap && p.x > gap[0] && p.x < gap[1] && Math.abs(p.y - seamEdge) < 44 };
    }
    let cl = els.clash; // the Clash seam, when both halves have a Terrain
    if (halves.opp.id && halves.me.id) {
      if (!cl) { cl = els.clash = doc.createElement('canvas'); cl.className = 'tzb-clash'; } if (!board.contains(cl)) board.append(cl);
      const ch = Math.round(2 * off + 100); Object.assign(cl.style, { top: seam - off - 50 + 'px', width: Wd + 'px', height: ch + 'px' });
      if (cl.width !== Math.round(Wd * dpr) || cl.height !== Math.round(ch * dpr)) { cl.width = Math.round(Wd * dpr); cl.height = Math.round(ch * dpr); }
      els.clashGeo = { w: Wd, h: ch, dpr, y0: 50, y1: 50 + 2 * off, segs: gap ? [[0, gap[0]], [gap[1], Wd]] : [[0, Wd]] };
    } else { cl?.remove(); }
  }
  const els = {};

  // ---------- the border effects: pure functions of t (seconds), drawn round all four sides ----------
  const SPRINK = ['#ff6fa0', '#7cd6ff', '#ffe066', '#9dff8a', '#ffffff'];
  const GEAR = {};
  const gearSprite = (r, teeth) => { const k = r + '/' + teeth; if (GEAR[k]) return GEAR[k];
    const s = 4, c = document.createElement('canvas'); c.width = c.height = Math.ceil(r * 2 * s + 8); const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.scale(s / 2, s / 2); // 2x for crisp edges
    x.beginPath(); for (let i = 0; i < teeth * 2; i++) { const a0 = i / (teeth * 2) * TAU, a1 = (i + 1) / (teeth * 2) * TAU, rr = i % 2 ? r * .8 : r; x.lineTo(Math.cos(a0 + .06) * rr, Math.sin(a0 + .06) * rr); x.lineTo(Math.cos(a1 - .06) * rr, Math.sin(a1 - .06) * rr); }
    x.closePath(); const gr = x.createLinearGradient(-r, -r, r, r); gr.addColorStop(0, '#e08a48'); gr.addColorStop(.5, '#9a4a22'); gr.addColorStop(1, '#4a1f0c'); x.fillStyle = gr; x.fill();
    x.beginPath(); x.arc(0, 0, r * .44, 0, TAU); x.fillStyle = '#3a1a0a'; x.fill(); x.beginPath(); x.arc(0, 0, r * .2, 0, TAU); x.fillStyle = '#d0955f'; x.fill();
    for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(Math.cos(i * TAU / 5) * r * .62, Math.sin(i * TAU / 5) * r * .62, r * .08, 0, TAU); x.fillStyle = '#e8ab78'; x.fill(); }
    return GEAR[k] = c; };
  const FX = {
    cream(c, g, t, T) { // piped frosting round the whole border with a strawberry swirl through it, caramel drips, tumbling sprinkles
      const D = 13, wav = s => Math.sin(s * .045 - t * 1.3) * 3.5;
      edgeGlow(c, g, T.c, .3, 3);
      for (let i = 0, n = Math.round(g.L / 34); i < n; i++) { const k = fract(t * (.07 + hash(i + 9) * .09) + hash(i + 3)), p = g.at(hash(i) * g.L + t * 8 * (hash(i + 2) - .5));
        frame(c, g, p); c.translate(Math.sin(t + i) * 6, -(30 + k * 90)); c.rotate(t * (1 + hash(i + 5) * 2) + i); c.globalAlpha = Math.sin(k * Math.PI) * .9;
        c.fillStyle = SPRINK[i % 5]; c.beginPath(); c.roundRect(-5, -1.6, 10, 3.2, 1.6); c.fill(); }
      c.globalAlpha = 1;
      along(g, 86, (p, i) => { const len = 8 + 22 * (.5 + .5 * Math.sin(t * .7 + i * 2.1)), y = -(D + 5); frame(c, g, p);
        const gr = c.createLinearGradient(0, y, 0, y - len - 4); gr.addColorStop(0, '#d4955a'); gr.addColorStop(1, '#8a5a2b'); c.fillStyle = gr;
        c.beginPath(); c.roundRect(-3.2, y - len, 6.4, len + 2, 3); c.fill(); c.beginPath(); c.arc(0, y - len, 4.6, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,240,210,.6)'; c.beginPath(); c.arc(-1.4, y - len + 1.2, 1.4, 0, TAU); c.fill(); });
      flat(c, g);
      for (let pass = 0; pass < 2; pass++) along(g, 12, (p, i, s) => { const k = D + wav(s), x = p.x + p.nx * k, y = p.y + p.ny * k, r = 11.5 + 2.5 * Math.sin(s * .09 - t * 2.6);
        c.beginPath(); if (pass === 0) { c.fillStyle = 'rgba(150,96,50,.32)'; c.arc(x + 1, y + 4, r, 0, TAU); c.fill(); }
        else { c.fillStyle = '#fff4d6'; c.arc(x, y, r, 0, TAU); c.fill(); c.beginPath(); c.fillStyle = 'rgba(255,255,255,.92)'; c.arc(x - r * .3, y - r * .36, r * .3, 0, TAU); c.fill(); } });
      c.strokeStyle = '#ff9fb6'; c.lineWidth = 3.4; c.lineCap = 'round'; c.lineJoin = 'round'; ring(c, g, D, s => Math.sin(s * .09 - t * 2.2) * 6.5); c.stroke();
    },
    fire(c, g, t, T) { // three layers of flame tongues lick inward off every edge, smoke rolls in, embers drift, the border flickers
      edgeGlow(c, g, T.a, .22 + .16 * (.5 + .5 * Math.sin(t * 9)), 2.5);
      for (let i = 0, n = Math.round(g.L / 120); i < n; i++) { const k = fract(t * .07 + hash(i + 1)), p = g.at(hash(i) * g.L), d = 34 + k * 120;
        glow(c, p.x + p.nx * d + nz(t * .4, i) * 20, p.y + p.ny * d, 40 + 36 * k, 34 + 30 * k, '#1a0c08', .3 * Math.sin(k * Math.PI)); }
      c.globalCompositeOperation = 'lighter';
      along(g, 64, p => glow(c, p.x + p.nx * 8, p.y + p.ny * 8, 58, 58, '#ff3a12', .2 + .08 * nz(t * 3, p.x + p.y)));
      const LAY = [[30, 56, '#b81c08', '#ff4a14', .72], [22, 40, '#ff6a1a', '#ffa83a', .74], [16, 24, '#ffc65a', '#fff2c0', .82]];
      LAY.forEach(([sp, H, c0, c1, a], layer) => {
        along(g, sp, (p, k) => { const n = .5 + .5 * nz(t * (2.6 + layer * .7), k * 1.7 + layer * 11), hgt = H * (.38 + .8 * n), sway = nz(t * 2, k * .9 + layer * 3) * hgt * .25, w = sp * 1.6;
          frame(c, g, p); c.transform(1, 0, 0, hgt, 0, 0); // unit-tall tongue, stretched to its height (the gradient stretches with it)
          const gr = c.createLinearGradient(0, .1, 0, -1); gr.addColorStop(0, rgba(c0, a)); gr.addColorStop(.5, rgba(c1, a * .75)); gr.addColorStop(1, rgba(c1, 0)); c.fillStyle = gr;
          c.beginPath(); c.moveTo(-w / 2, .12); c.bezierCurveTo(-w * .5, -.45, sway - w * .18, -.72, sway, -1); c.bezierCurveTo(sway + w * .08, -.66, w * .55, -.42, w / 2, .12); c.closePath(); c.fill(); }); });
      flat(c, g);
      for (let i = 0, n = Math.round(g.L / 60); i < n; i++) { const k = fract(t * (.22 + hash(i + 7) * .3) + hash(i)), p = g.at(hash(i + 1) * g.L), d = 10 + k * 150, side = Math.sin(t * 2 + i) * 14 * k;
        glow(c, p.x + p.nx * d - p.ny * side, p.y + p.ny * d + p.nx * side, 4.5, 4.5, k < .5 ? '#ffd27a' : '#ff7a2a', (1 - k) * .95); }
      c.globalCompositeOperation = 'source-over';
    },
    stars(c, g, t, T) { // a constellation rings the half with lights running round it, stars twinkle along the border, shooting stars race its edge
      const pts = []; along(g, 66, (p, i) => { const d = 10 + hash(i) * 16; pts.push([p.x + p.nx * d, p.y + p.ny * d]); });
      c.strokeStyle = rgba(T.a, .28); c.lineWidth = 1; c.beginPath(); pts.forEach(p => c.lineTo(p[0], p[1])); c.closePath(); c.stroke();
      const n = pts.length, heads = [fract(t * .05) * n, fract(t * .05 + .5) * n];
      c.globalCompositeOperation = 'lighter';
      pts.forEach((p, i) => { const tw = .45 + .55 * (.5 + .5 * Math.sin(t * (1.5 + hash(i) * 2) + i)), lit = Math.max(...heads.map(hd => Math.max(0, 1 - Math.min(Math.abs(i - hd), n - Math.abs(i - hd)) / 3)));
        glow(c, p[0], p[1], 7 + 10 * lit, 7 + 10 * lit, lit > .1 ? T.b : T.a, .5 * tw + lit); c.fillStyle = '#fff'; c.fillRect(p[0] - .8, p[1] - .8, 1.6, 1.6); });
      for (let i = 0, m = Math.round(g.L / 22); i < m; i++) { const p = g.at(hash(i + 100) * g.L), d = 6 + hash(i + 200) ** 1.5 * 90, a = .2 + .8 * (.5 + .5 * Math.sin(t * (2 + hash(i) * 3) + i * 5));
        glow(c, p.x + p.nx * d, p.y + p.ny * d, 3, 3, '#ffffff', a * .7); }
      for (let k = 0; k < 3; k++) { const per = 3.1, ti = t + k * per / 3, cyc = Math.floor(ti / per), ph = fract(ti / per); if (ph > .5) continue;
        const dir = hash(cyc + 9 + k) < .5 ? 1 : -1, s0 = hash(cyc * 3 + k) * g.L, d = 18 + hash(cyc + 4 + k) * 26, head = s0 + dir * ph * 1400, fade = Math.sin(ph / .5 * Math.PI);
        for (let j = 0; j < 16; j++) { const p = g.at(head - dir * j * 9); glow(c, p.x + p.nx * d, p.y + p.ny * d, (j ? 6 - j * .3 : 13), (j ? 6 - j * .3 : 13), j ? T.a : '#ffffff', fade * (1 - j / 16)); } }
      c.globalCompositeOperation = 'source-over';
    },
    petals(c, g, t, T) { // wind ribbons race round the border both ways, and cherry petals ride the wind with them
      edgeGlow(c, g, '#ffffff', .25, 2);
      for (let k = 0; k < 4; k++) { const dir = k % 2 ? 1 : -1, head = hash(k + 3) * g.L + dir * t * (260 + k * 40), len = 320, n = 40, pts = [];
        for (let i = 0; i <= n; i++) { const u = i / n, sp = head - dir * u * len, p = g.at(sp), d = 15 + Math.sin(sp * .02 + t * 2 + k) * 8, wd = 5 * Math.sin(Math.PI * Math.min(1, u * 1.3)) * (1 - u * .4);
          pts.push([p.x + p.nx * d, p.y + p.ny * d, p.nx * wd, p.ny * wd]); }
        c.beginPath(); pts.forEach(q => c.lineTo(q[0] + q[2], q[1] + q[3])); for (let i = pts.length - 1; i >= 0; i--) c.lineTo(pts[i][0] - pts[i][2], pts[i][1] - pts[i][3]); c.closePath();
        c.fillStyle = rgba(k % 2 ? '#ffffff' : '#ffe3ec', .7); c.fill(); }
      for (let i = 0, n = Math.round(g.L / 30); i < n; i++) { const dir = hash(i + 7) < .5 ? 1 : -1, p = g.at(hash(i) * g.L + dir * t * (60 + hash(i + 2) * 90)), d = 8 + (.5 + .5 * Math.sin(t * (1 + hash(i + 4)) + i)) * 64;
        frame(c, g, p); c.translate(Math.sin(t * 2 + i) * 4, -d); c.rotate(t * (1.5 + hash(i + 5) * 2) * dir + i); c.scale(1, .55 + .45 * Math.sin(t * 4 + i));
        c.fillStyle = i % 3 ? '#ffe8f0' : '#f3c4d6'; c.beginPath(); c.ellipse(0, 0, 6, 3.6, 0, 0, TAU); c.fill(); c.fillStyle = '#e9a9c0'; c.beginPath(); c.ellipse(-3, 0, 2, 1.4, 0, 0, TAU); c.fill(); }
      flat(c, g);
    },
    jelly(c, g, t, T) { // a gummy-candy rim in five flavours wobbles round the border, and bubbles rise off it
      const cols = [['#ff6b81', '#ffb3c0'], ['#ffa64d', '#ffd6a6'], ['#ffd65c', '#fff0b3'], ['#6fdc88', '#c2f7cd'], ['#b07cf0', '#dcc4ff']], segs = 10, seg = g.L / segs;
      const wav = sp => Math.sin(sp * .035 - t * 3.2) * 3.5 + Math.sin(sp * .011 + t * 1.7) * 2.5;
      c.lineCap = 'round'; c.lineJoin = 'round';
      for (let k = 0; k < segs; k++) { const [a, b] = cols[k % 5], s0 = k * seg + 4, s1 = (k + 1) * seg - 4;
        const path = d => { c.beginPath(); for (let sp = s0; sp <= s1; sp += 5) { const p = g.at(sp), q = d + wav(sp); c.lineTo(p.x + p.nx * q, p.y + p.ny * q); } };
        path(12); c.lineWidth = 16; c.strokeStyle = rgba(a, .75); c.stroke(); path(8); c.lineWidth = 4; c.strokeStyle = rgba(b, .9); c.stroke(); }
      for (let i = 0, n = Math.round(g.L / 28); i < n; i++) { const k = fract(t * (.18 + hash(i + 3) * .2) + hash(i)), p = g.at(hash(i + 1) * g.L), d = 24 + k * 110, r = (2.5 + hash(i + 2) * 5) * (.6 + k * .6), side = Math.sin(t * 2.5 + i) * 6;
        const x = p.x + p.nx * d - p.ny * side, y = p.y + p.ny * d + p.nx * side; c.globalAlpha = Math.sin(k * Math.PI) * .85;
        c.lineWidth = 1.4; c.strokeStyle = '#effffc'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x - r * .35, y - r * .35, r * .28, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
    },
    rain(c, g, t, T) { // rain falls all round the border, drops ring the puddles along the edge, and the edge shines wet
      edgeGlow(c, g, '#9fb6cc', .3, 2);
      c.strokeStyle = '#c4d6ea'; c.lineWidth = 1.3; c.lineCap = 'round';
      for (let i = 0, n = Math.round(g.L / 8); i < n; i++) { const p = g.at(hash(i) * g.L), d = 4 + hash(i + 1) * 72, k = fract(t * (1.3 + hash(i + 2) * .8) + hash(i + 3)), fall = (k - .5) * 50, L = 12 + hash(i + 4) * 10;
        const x = p.x + p.nx * d + fall * .25, y = p.y + p.ny * d + fall; c.globalAlpha = Math.sin(k * Math.PI) * .6; c.beginPath(); c.moveTo(x, y); c.lineTo(x - L * .25, y - L); c.stroke(); }
      c.strokeStyle = '#d6e4f3'; c.lineWidth = 1.2;
      for (let i = 0, n = Math.round(g.L / 60); i < n; i++) { const cyc = t * .9 + hash(i + 9), k = fract(cyc), p = g.at(hash(i + 10) * g.L + Math.floor(cyc) * 97), d = 14 + hash(i + 11) * 28, r = 3 + k * 16;
        c.globalAlpha = (1 - k) * .7; c.beginPath(); c.ellipse(p.x + p.nx * d, p.y + p.ny * d, r, r * .42, 0, 0, TAU); c.stroke(); }
      c.globalAlpha = 1;
    },
    grass(c, g, t, T) { // long grass grows in from every edge and sways in the wind; seed heads nod, butterflies wander, fluff drifts in
      const cols = ['#5f8238', '#6f9443', '#7fa24f'];
      along(g, 6, (p, i, sp) => { const n = .5 + .5 * Math.sin(sp * .13) * Math.sin(sp * .041 + 1), hgt = 12 + n * 30 + hash(i) * 10, sway = Math.sin(t * 1.6 + sp * .018) * .3 + Math.sin(t * 3.1 + i) * .05, tx = sway * hgt;
        frame(c, g, p); c.fillStyle = cols[i % 3]; c.beginPath(); c.moveTo(-2.4, 2); c.quadraticCurveTo(tx * .4, -hgt * .55, tx, -hgt); c.quadraticCurveTo(tx * .4 + 1.5, -hgt * .5, 2.4, 2); c.fill();
        if (hash(i + 5) < .16) { c.fillStyle = '#d9c27a'; c.beginPath(); c.ellipse(tx, -hgt - 3, 2.2, 5, sway, 0, TAU); c.fill(); }
        if (hash(i + 8) < .05) { c.fillStyle = ['#f2c94c', '#8f72c9', '#f6f1e0'][i % 3]; c.beginPath(); c.arc(tx * .7, -hgt * .72, 3.2, 0, TAU); c.fill(); } });
      flat(c, g);
      for (let i = 0, n = Math.max(3, Math.round(g.L / 420)); i < n; i++) { const p = g.at(hash(i) * g.L + t * (24 + hash(i + 1) * 20) * (i % 2 ? 1 : -1)), d = 42 + Math.sin(t * .9 + i * 2) * 22, flap = Math.abs(Math.sin(t * 11 + i));
        const x = p.x + p.nx * d, y = p.y + p.ny * d + Math.sin(t * 2.3 + i) * 6; c.save(); c.translate(x, y); c.fillStyle = ['#f2c94c', '#8f72c9', '#f6f1e0'][i % 3];
        c.beginPath(); c.ellipse(-4 * flap - 1, -2, 5 * flap + .6, 6, -.3, 0, TAU); c.ellipse(4 * flap + 1, -2, 5 * flap + .6, 6, .3, 0, TAU); c.fill(); c.fillStyle = '#3b2f1e'; c.fillRect(-.8, -5, 1.6, 9); c.restore(); }
      c.fillStyle = '#fffcea';
      for (let i = 0, n = Math.round(g.L / 90); i < n; i++) { const k = fract(t * (.08 + hash(i + 2) * .08) + hash(i)), p = g.at(hash(i + 3) * g.L + t * 20), d = 24 + k * 120;
        c.globalAlpha = Math.sin(k * Math.PI) * .8; c.beginPath(); c.arc(p.x + p.nx * d + Math.sin(t + i) * 8, p.y + p.ny * d, 2, 0, TAU); c.fill(); }
      c.globalAlpha = 1;
    },
    eclipse(c, g, t, T) { // the edge sits in shadow while a crescent of light travels slowly round it; dust glints in the dark
      edgeGlow(c, g, '#2b2b44', .7, 1.5);
      const len = g.L * .3, head = fract(t * .03) * g.L, N = 70; c.lineCap = 'round';
      for (let k = 0; k < N; k++) { const u = k / N, p0 = g.at(head - u * len), p1 = g.at(head - (u + 1 / N) * len), a = Math.pow(1 - u, 1.4);
        c.strokeStyle = rgba('#efe6cf', a * .95); c.lineWidth = 1.5 + 2.5 * a; c.beginPath(); c.moveTo(p0.x + p0.nx * 3, p0.y + p0.ny * 3); c.lineTo(p1.x + p1.nx * 3, p1.y + p1.ny * 3); c.stroke(); }
      c.globalCompositeOperation = 'lighter';
      const hp = g.at(head); glow(c, hp.x + hp.nx * 3, hp.y + hp.ny * 3, 30, 30, '#fff3d6', .9);
      for (let i = 0, n = Math.round(g.L / 36); i < n; i++) { const p = g.at(hash(i + 20) * g.L), d = 8 + hash(i + 21) * 80, a = .15 + .6 * Math.max(0, Math.sin(t * (.8 + hash(i)) + i * 2));
        glow(c, p.x + p.nx * d, p.y + p.ny * d, 2.4, 2.4, '#e9e6f5', a * .7); }
      c.globalCompositeOperation = 'source-over';
    },
    data(c, g, t, T) { // a circuit trace rings the half: packets race round it, corner brackets pulse, LEDs blink along it, a scan sweeps through
      const R = g.R, pulse = .5 + .5 * Math.sin(t * 2.4);
      c.strokeStyle = rgba(T.b, .42); c.lineWidth = 1.5; ring(c, g, 0); c.stroke(); c.strokeStyle = rgba(T.a, .2); c.lineWidth = 1; ring(c, g, 8); c.stroke();
      c.strokeStyle = rgba(T.b, .55); along(g, 64, p => { c.beginPath(); c.arc(p.x, p.y, 2.4, 0, TAU); c.stroke(); });
      c.save(); c.strokeStyle = rgba(T.a, .55 + .45 * pulse); c.lineWidth = 3; c.shadowColor = T.a; c.shadowBlur = 12; c.lineCap = 'round';
      for (const [x, y, sx, sy] of [[R.x, R.y, 1, 1], [R.x + R.w, R.y, -1, 1], [R.x, R.y + R.h, 1, -1], [R.x + R.w, R.y + R.h, -1, -1]]) { c.beginPath(); c.moveTo(x, y + sy * 34); c.lineTo(x, y + sy * 8); c.quadraticCurveTo(x, y, x + sx * 8, y); c.lineTo(x + sx * 34, y); c.stroke(); }
      c.restore();
      c.globalCompositeOperation = 'lighter';
      const step = Math.floor(t * 5);
      along(g, 13, (p, k) => { if (g.hidden(p)) return; const on = hash(k * 13 + step * 7) > .58, col = hash(k + 3) > .85 ? '#ffc94d' : hash(k) > .5 ? T.a : T.b, x = p.x + p.nx * 17, y = p.y + p.ny * 17;
        c.fillStyle = on ? col : 'rgba(30,90,70,.7)'; c.fillRect(x - 2, y - 2, 4, 4); if (on) glow(c, x, y, 9, 9, col, .6); });
      for (let i = 0; i < Math.round(g.L / 220); i++) { const dir = i % 2 ? 1 : -1, v = 180 + hash(i) * 280, s0 = hash(i + 30) * g.L + dir * t * v, col = i % 5 === 0 ? '#ffc94d' : i % 2 ? T.b : T.a;
        for (let k = 0; k < 14; k++) { const p = g.at(s0 - dir * k * 4); glow(c, p.x, p.y, 6 - k * .3, 6 - k * .3, k ? col : '#ffffff', (1 - k / 14) * .95); } }
      const ph = fract(t / 4.5); if (ph < .5) { const k = ph / .5, y = R.y + k * R.h, gr = c.createLinearGradient(0, y - 40, 0, y); gr.addColorStop(0, rgba(T.a, 0)); gr.addColorStop(1, rgba(T.a, .26 * Math.sin(k * Math.PI)));
        c.fillStyle = gr; c.fillRect(R.x, y - 40, R.w, 40); c.fillStyle = rgba('#ffffff', .45 * Math.sin(k * Math.PI)); c.fillRect(R.x, y - .5, R.w, 1); }
      c.globalCompositeOperation = 'source-over';
    },
    snow(c, g, t, T) { // flakes drift in off every edge, slow, swaying as they fall; a soft lip of snow lies round the border, frost glints winking along it
      c.fillStyle = '#ffffff';
      for (let i = 0, n = Math.round(g.L / 26); i < n; i++) { const k = fract(t * (.05 + hash(i + 2) * .05) + hash(i)), p = g.at(hash(i + 1) * g.L + t * 12 * (hash(i + 3) - .5)), d = 6 + k * 140, sw = Math.sin(t * 1.3 + i) * 10 * k;
        c.globalAlpha = Math.sin(k * Math.PI) * .85; c.beginPath(); c.arc(p.x + p.nx * d - p.ny * sw, p.y + p.ny * d + p.nx * sw, 1.2 + hash(i + 4) * 2.4, 0, TAU); c.fill(); }
      c.globalAlpha = 1; edgeGlow(c, g, T.a, .3, 2);
      for (let pass = 0; pass < 2; pass++) along(g, 14, (p, i, s) => { const r = 8 + 3 * Math.sin(s * .07) + 2 * hash(i), d = 4 + Math.sin(s * .05) * 2, o = pass ? 0 : 3; // the heap's shade, a little inward, then the heap
        c.fillStyle = pass ? '#f6f9fd' : 'rgba(150,170,205,.55)'; c.beginPath(); c.arc(p.x + p.nx * (d + o), p.y + p.ny * (d + o), r, 0, TAU); c.fill(); });
      c.globalCompositeOperation = 'lighter';
      for (let i = 0, n = Math.round(g.L / 50); i < n; i++) { const p = g.at(hash(i + 30) * g.L), d = 4 + hash(i + 31) * 10, a = Math.max(0, Math.sin(t * (1 + hash(i + 32) * 1.5) + i * 3)) ** 6;
        glow(c, p.x + p.nx * d, p.y + p.ny * d, 6, 6, '#e8f6ff', a * .9); }
      c.globalCompositeOperation = 'source-over';
    },
    spores(c, g, t, T) { // glowing moss rims the border, its light breathing slowly, and spores rise off it, mostly teal, some pink, drifting inward
      const br = .5 + .5 * Math.sin(t * 1.1);
      edgeGlow(c, g, T.a, .25 + .2 * br, 3);
      c.lineCap = 'round'; c.strokeStyle = rgba(T.c, .55); c.lineWidth = 5; ring(c, g, 6, s => Math.sin(s * .05 + t * .8) * 2); c.stroke();
      c.globalCompositeOperation = 'lighter';
      along(g, 90, (p, i) => glow(c, p.x + p.nx * 8, p.y + p.ny * 8, 26, 26, i % 4 ? T.a : T.b, (.3 + .5 * (.5 + .5 * Math.sin(t * .9 + i * 1.7))) * .5));
      for (let i = 0, n = Math.round(g.L / 24); i < n; i++) { const k = fract(t * (.06 + hash(i + 2) * .07) + hash(i)), p = g.at(hash(i + 1) * g.L), d = 8 + k * 150, side = Math.sin(t * 1.4 + i) * 12 * k, a = Math.sin(k * Math.PI);
        const x = p.x + p.nx * d - p.ny * side, y = p.y + p.ny * d + p.nx * side; glow(c, x, y, 7, 7, hash(i + 5) < .7 ? T.a : T.b, a * .8); c.globalAlpha = a * .9; c.fillStyle = '#ffffff'; c.fillRect(x - .8, y - .8, 1.6, 1.6); c.globalAlpha = 1; }
      c.globalCompositeOperation = 'source-over';
    },
    mist(c, g, t, T) { // the dark presses in at the edge, slow wisps of mist drift round the border, and a little star dust is drawn in toward the middle
      edgeGlow(c, g, '#0a0f1c', .8, 6, 4);
      for (let k = 0; k < 5; k++) { const dir = k % 2 ? 1 : -1, head = hash(k + 11) * g.L + dir * t * (22 + k * 6), len = 520, n = 44, pts = [];
        for (let i = 0; i <= n; i++) { const u = i / n, sp = head - dir * u * len, p = g.at(sp), d = 14 + Math.sin(sp * .012 + t * .5 + k) * 8 + k * 6, wd = (10 + k * 3) * Math.sin(Math.PI * u); pts.push([p.x + p.nx * d, p.y + p.ny * d, p.nx * wd, p.ny * wd]); }
        c.beginPath(); pts.forEach(q => c.lineTo(q[0] + q[2], q[1] + q[3])); for (let i = pts.length - 1; i >= 0; i--) c.lineTo(pts[i][0] - pts[i][2], pts[i][1] - pts[i][3]); c.closePath();
        c.fillStyle = rgba(k % 2 ? T.c : T.b, .5); c.fill(); }
      c.globalCompositeOperation = 'lighter';
      for (let i = 0, n = Math.round(g.L / 34); i < n; i++) { const k = fract(t * (.03 + hash(i + 2) * .04) + hash(i)), p = g.at(hash(i + 1) * g.L), d = 6 + k * 110;
        glow(c, p.x + p.nx * d, p.y + p.ny * d, 2.6, 2.6, hash(i + 3) < .3 ? '#d8c7de' : '#a9b8d6', Math.sin(k * Math.PI) * .7); }
      c.globalCompositeOperation = 'source-over';
    },
  };
  function clashFx(c, G, t) { // both Terrains push at the seam: their colours crackle along it and arcs jump between them
    const A = TERR[halves.opp.id], B = TERR[halves.me.id], step = Math.floor(t * 16);
    c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round';
    const jag = (y, col, seed, amp) => { c.strokeStyle = col; c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 14;
      for (const [p, q] of G.segs) { c.beginPath(); for (let x = p; x <= q; x += 12) c.lineTo(x, y + (hash(x * .13 + step * seed) - .5) * amp); c.stroke(); } };
    jag(G.y0 - 2, A.a, 1.3, 12); jag(G.y1 + 2, B.a, 2.7, 12);
    c.shadowBlur = 0;
    for (let i = 0; i < 4; i++) { // arcs: each lives a few frames, then jumps somewhere else
      const life = Math.floor(t * 7 + i * .37), [p, q] = G.segs[life % G.segs.length], x = p + hash(life * 5 + i) * (q - p), top = G.y0 - 22, bot = G.y1 + 22;
      c.strokeStyle = '#ffffff'; c.lineWidth = 1.6; c.shadowColor = i % 2 ? A.a : B.a; c.shadowBlur = 16; c.beginPath(); c.moveTo(x, top);
      for (let k = 1; k <= 6; k++) c.lineTo(x + (hash(life * 9 + k + i) - .5) * 26, top + (bot - top) * k / 6); c.stroke(); c.shadowBlur = 0;
      glow(c, x, (top + bot) / 2, 30, 26, i % 2 ? A.a : B.a, .5);
    }
    c.globalCompositeOperation = 'source-over';
  }
  const clock = () => fixedT ?? (performance.now() - t0) / 1000;
  const ease = k => 1 - (1 - k) ** 3;
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  function loop(now) {
    raf = 0;
    if (!doc.querySelector('.board') || !(halves.me.id || halves.opp.id) || doc.hidden) return; // stopped until the next render or the tab comes back
    raf = requestAnimationFrame(loop);
    if (!dirty && ((LOW && now - last < 32) || still.matches || doc.querySelector('.mb-busy'))) return; // ~30 fps on small devices; a still frame for reduced motion; hold still during an attack
    last = now; dirty = false;
    const t = still.matches ? 2 : clock();
    for (const side of ['opp', 'me']) {
      const h = halves[side], g = h.geo; if (!h.id || !h.cv || !g) continue;
      const age = still.matches ? 99 : t - h.born; drawArt(h.art, t, age < 1.4 ? ease(clamp(age / 1.2)) : 1, g.artOy);
      const c = h.cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, h.cv.width, h.cv.height); flat(c, g); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      FX[TERR[h.id].fx](c, g, t, TERR[h.id]); flat(c, g); c.globalAlpha = 1;
      if (age < 1.8) { // entrance: two bright heads run round the border from the seam and meet on the far side as it lights up
        const k = ease(clamp(age / 1.3)); c.globalCompositeOperation = 'destination-in'; c.fillStyle = `rgba(0,0,0,${clamp(age / 1.1)})`; c.fillRect(0, 0, g.w, g.h);
        c.globalCompositeOperation = 'lighter';
        for (const dir of [1, -1]) for (let j = 0; j < 10; j++) { const p = g.at(g.sMid + dir * (k * g.L / 2 - j * 12)); glow(c, p.x, p.y, 30 - j * 2, 30 - j * 2, j ? TERR[h.id].a : '#ffffff', (1 - k * .7) * (1 - j / 10)); }
        c.globalCompositeOperation = 'source-over';
      }
    }
    if (els.clash && els.clash.isConnected && halves.opp.id && halves.me.id && els.clashGeo) { const G = els.clashGeo, c = els.clash.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, els.clash.width, els.clash.height); c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); clashFx(c, G, t); }
  }
  const app = doc.getElementById('app');
  if (app) new MutationObserver(mount).observe(app, { childList: true });
  doc.addEventListener('visibilitychange', kick);
  mount();
  return { TERR, mount, halves, setTime: v => { fixedT = v; dirty = true; }, repaint: () => { for (const h of Object.values(halves)) if (h.art) h.art.key = ''; mount(); } };
})();
window.TerrainFX = TerrainFX;
