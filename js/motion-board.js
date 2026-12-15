// Battle board motion (styles: css/motion-board.css): the living backdrop, Characters landing, hand and field life,
// HP and meter tweens, the turn banner and the ending. It hangs off app.js from the outside: a MutationObserver sees each
// render of the board (what changed comes from comparing `game` with the last board shown), and four wrapped globals mark
// the moments (flash: a card lands; setMeter: a card effect reaches a meter; preAnimate / superFx: an attack or Super is
// playing, so the backdrop holds still and nothing pulses on the cards it moves).
// Reduced motion (app.js `calm`): no loops, flights, rolls or particles; the backdrop is one still frame, the rest fades.
(() => {
  if (typeof $app === 'undefined' || typeof fxLayer === 'undefined' || typeof ResizeObserver === 'undefined') return;
  const CALM = typeof calm !== 'undefined' && calm, root = document.documentElement;
  const now = () => performance.now(), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - (1 - t) ** 3, rnd = (a, b) => a + Math.random() * (b - a);
  let isDark = root.dataset.theme === 'dark'; // read once per theme change, not per frame
  new MutationObserver(() => { isDark = root.dataset.theme === 'dark'; }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  const dark = () => isDark;
  const rrect = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
  const mix = (a, b, t) => `${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))}`;
  let frozen = false, busy = 0;

  // ---------------- the backdrop: one canvas under the board (pools of light, drifting motes, landing rings) ----------------
  // The lights are drawn at 1/6 size on a scratch canvas and scaled up (soft for free); the canvas itself is 3/4 resolution
  // (DPR capped at 2). ~30 fps while idle, full rate only while a landing plays; it stops when the board is gone or the tab
  // is hidden, and holds still while an attack animation runs.
  const bg = document.createElement('canvas'), cx = bg.getContext('2d'), AUR = document.createElement('canvas'), ax = AUR.getContext('2d');
  bg.className = 'mb-bg'; bg.setAttribute('aria-hidden', 'true');
  let W = 0, H = 0, R = 1, warm = 1, warmT = 1, raf = 0, last = 0;
  const lands = []; // one-shot Character landings, in board px
  // Light gathers on the side whose turn it is (y0: where it sits on their turn, y1: on yours): warm for you, cool for them.
  // fw / fh: size as a share of the board; the last one is the other side's faint light in its own colour.
  const LIGHTS = [
    { x: .5, y0: -.05, y1: 1.05, fw: .74, fh: .6, ax: .1, ay: .03, fx: .021, fy: .017, ph: 0, w: [255, 118, 70], lw: [255, 156, 84], c: [48, 120, 255], k: 1 }, // lw: the light theme's warmer, less pink tone
    { x: .17, y0: .12, y1: .88, fw: .3, fh: .34, ax: .07, ay: .06, fx: .029, fy: .023, ph: 2.1, w: [255, 178, 60], c: [36, 196, 232], k: .7 },
    { x: .84, y0: .1, y1: .9, fw: .28, fh: .32, ax: .06, ay: .07, fx: .025, fy: .031, ph: 4.2, w: [255, 86, 128], lw: [255, 186, 96], c: [124, 98, 255], k: .65 },
    { x: .5, y0: 1.04, y1: -.04, fw: .62, fh: .36, ax: .14, ay: .02, fx: .013, fy: .019, ph: 1.3, w: [48, 120, 255], c: [255, 118, 70], k: .3 },
  ];
  const sprite = (core, rgb) => { const c = document.createElement('canvas'), x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); c.width = c.height = 32;
    g.addColorStop(0, `rgba(${core},1)`); g.addColorStop(.16, `rgba(${core},.85)`); g.addColorStop(.36, `rgba(${rgb},.35)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c; };
  const SPR = { d: [sprite('255,240,210', '255,170,90'), sprite('225,245,255', '110,190,255')], l: [sprite('255,255,255', '255,150,90'), sprite('255,255,255', '80,150,240')],
    dust: { d: sprite('255,232,196', '255,200,140'), l: sprite('214,186,156', '196,164,132') } };
  // The soft shadow a card throws while it drops: drawn once with shadowBlur, then scaled. The shape sits off to the right and
  // throws its shadow left, both inside the canvas (a shape drawn off-canvas gets culled along with its shadow).
  const SHADOW = (() => {
    const t = document.createElement('canvas'), x = t.getContext('2d'), c = document.createElement('canvas'); t.width = 520; t.height = c.height = 152; c.width = 120;
    x.shadowColor = 'rgba(12,16,32,1)'; x.shadowBlur = 16; x.shadowOffsetX = -400; x.fillStyle = '#000'; rrect(x, 420, 20, 80, 112, 8); x.fill();
    c.getContext('2d').drawImage(t, 0, 0, 120, 152, 0, 0, 120, 152); return c; })();
  let motes = [];
  const mote = y => ({ x: Math.random(), y, s: .7 + Math.random() ** 2 * 2, v: rnd(.008, .026), sw: rnd(0, 6.3), tw: rnd(0, 6.3), f: rnd(.35, 1) });
  const seedMotes = () => { motes = Array.from({ length: Math.round(clamp(W * H / 20000, 14, 50)) }, () => mote(Math.random())); };

  function drawLights(t) {
    const D = dark(), q = 6, aw = AUR.width, ah = AUR.height;
    ax.setTransform(1, 0, 0, 1, 0, 0); ax.clearRect(0, 0, aw, ah);
    ax.globalCompositeOperation = D ? 'lighter' : 'source-over';
    for (const L of LIGHTS) {
      const x = (L.x + Math.sin(t * L.fx * 6.283 + L.ph) * L.ax) * W, y = (lerp(L.y0, L.y1, warm) + Math.cos(t * L.fy * 6.283 + L.ph) * L.ay) * H;
      const br = 1 + .08 * Math.sin(t * .23 + L.ph), c = mix(L.c, D ? L.w : L.lw || L.w, warm), a = (D ? .3 : .4) * L.k * br, gr = ax.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(.4, `rgba(${c},${a * .52})`); gr.addColorStop(.72, `rgba(${c},${a * .16})`); gr.addColorStop(1, `rgba(${c},0)`);
      ax.setTransform(L.fw * W * br / q, 0, 0, L.fh * H * br / q, x / q, y / q); ax.fillStyle = gr; ax.fillRect(-1, -1, 2, 2);
    }
    cx.globalCompositeOperation = 'source-over'; cx.imageSmoothingEnabled = true; cx.drawImage(AUR, 0, 0, W, H);
    if (D) { // dark: the quiet side falls into shade, so the light reads as having moved
      const sh = cx.createLinearGradient(0, lerp(H, 0, warm), 0, H * .5); sh.addColorStop(0, 'rgba(4,6,12,.28)'); sh.addColorStop(1, 'rgba(4,6,12,0)');
      cx.fillStyle = sh; cx.fillRect(0, 0, W, H);
    }
  }
  function drawMotes(t, dt) {
    const D = dark(), [sw, sc] = SPR[D ? 'd' : 'l'], dir = lerp(-.5, 1, warm); // embers rise on your turn; on theirs the motes slow and settle like snow
    cx.globalCompositeOperation = D ? 'lighter' : 'source-over';
    for (const m of motes) {
      m.y -= m.v * dir * dt; if (m.y < -.03) Object.assign(m, mote(1.03)); else if (m.y > 1.03) Object.assign(m, mote(-.03));
      const x = (m.x + Math.sin(t * .37 + m.sw) * .016) * W, y = m.y * H, tw = .5 + .5 * Math.sin(t * (1.1 + m.f) + m.tw);
      const near = lerp(1 - m.y, m.y, warm); // brighter on the side whose turn it is
      const a = (D ? .75 : .5) * m.f * (.25 + .75 * tw * tw) * (.3 + .7 * near) * clamp(m.y * 8 + .2) * clamp((1.03 - m.y) * 8), s = m.s * (D ? 3.6 : 3.4);
      if (warm > .02) { cx.globalAlpha = a * warm; cx.drawImage(sw, x - s, y - s, s * 2, s * 2); }
      if (warm < .98) { cx.globalAlpha = a * (1 - warm); cx.drawImage(sc, x - s, y - s, s * 2, s * 2); }
    }
    cx.globalAlpha = 1;
  }
  // A Character landing, under the card: its shadow tightens as it drops, then at impact a light flash, two rings and a puff of dust.
  function drawLands(ms) {
    const D = dark();
    for (let n = lands.length - 1; n >= 0; n--) {
      const L = lands[n], t = (ms - L.t0) / 1000, ti = t - L.hit;
      if (ti > 1.1) { lands.splice(n, 1); continue; }
      const { x, y, w, h } = L, rad = w * .055, col = D ? (L.mine ? [255, 206, 130] : [140, 205, 255]) : (L.mine ? [240, 128, 56] : [56, 132, 228]);
      cx.globalCompositeOperation = 'source-over';
      const p = clamp(t / L.hit), sa = ti < 0 ? lerp(.1, .42, p * p) : .42 * (1 - clamp(ti / .4)); // the shadow: wide and faint while the card is high, tight and dark as it lands
      if (sa > .005) { const k = ti < 0 ? lerp(1.34, 1.03, p * p) : 1.03, oy = ti < 0 ? lerp(48, 7, p * p) : 7;
        cx.globalAlpha = sa * (D ? 1.5 : 1); cx.drawImage(SHADOW, x - w * .75 * k, y - h * .68 * k + oy, w * 1.5 * k, h * 1.36 * k); cx.globalAlpha = 1; }
      if (ti < 0) continue;
      cx.globalCompositeOperation = D ? 'lighter' : 'source-over';
      const fl = clamp(1 - ti / .42); // a flash of light pooling on the table around the card
      if (fl > 0) { const r = Math.max(w, h) * 1.15, g = cx.createRadialGradient(x, y, h * .3, x, y, r), a = (D ? .55 : .5) * fl * fl, c = D ? mix(col, [255, 255, 255], .35) : mix(col, [255, 255, 255], .55);
        g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(.5, `rgba(${c},${a * .45})`); g.addColorStop(1, `rgba(${c},0)`); cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2); }
      for (const [d0, dur, grow, lw, a0] of [[0, .62, 54, 3, .9], [.1, .9, 100, 1.5, .45]]) { // two shockwave rings, the second wider and softer
        const k = clamp((ti - d0) / dur); if (k <= 0 || k >= 1) continue;
        const e = easeOut(k), g2 = 3 + grow * e, fade = (1 - k) ** 1.6, path = () => rrect(cx, x - w / 2 - g2, y - h / 2 - g2 * 1.05, w + g2 * 2, h + g2 * 2.1, rad + g2);
        cx.strokeStyle = `rgba(${col},${a0 * fade * .28})`; cx.lineWidth = lw * 4 * (1 - k * .5); path(); cx.stroke(); // its glow
        cx.strokeStyle = `rgba(${D ? mix(col, [255, 255, 255], .4) : col},${a0 * fade})`; cx.lineWidth = lw * (1 - k * .6); path(); cx.stroke();
      }
      const ds = SPR.dust[D ? 'd' : 'l'];
      for (const q of L.dust) { // kicked out from under the card's edges, slowing as it spreads and drifting up a little
        const k = clamp((ti - q.d) / q.life); if (k <= 0 || k >= 1) continue;
        const tt = ti - q.d, sp = (1 - Math.exp(-tt * 5.5)) / 5.5, px = q.x + q.vx * sp, py = q.y + q.vy * sp - 14 * tt, s = q.s * (1 + 1.8 * easeOut(k));
        cx.globalAlpha = (D ? .62 : .5) * (1 - k) ** 1.3 * clamp(k * 8); cx.drawImage(ds, x + px - s, y + py - s, s * 2, s * 2);
      }
      cx.globalAlpha = 1;
    }
  }
  function draw(ms, dt) {
    if (!W) return;
    cx.setTransform(R, 0, 0, R, 0, 0); cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1; cx.clearRect(0, 0, W, H);
    warm += (warmT - warm) * (CALM ? 1 : 1 - Math.exp(-dt * 2.2));
    drawLights(ms / 1000);
    if (!CALM) { drawMotes(ms / 1000, dt); drawLands(ms); }
  }
  function tick(ms) {
    raf = 0;
    if (frozen || !bg.isConnected || document.hidden) return;
    raf = requestAnimationFrame(tick);
    const dt = (ms - last) / 1000;
    if (busy && !lands.length) return; // an attack or Super is playing: the backdrop holds still
    if (dt < 1 / 32 && !lands.length) return; // ambient light: ~30 fps is plenty
    last = ms; draw(ms, Math.min(dt, .1));
  }
  const kick = () => {
    if (CALM) return draw(now(), 1);
    if (!raf && !frozen && bg.isConnected && !document.hidden) { last = now(); raf = requestAnimationFrame(tick); }
  };
  new ResizeObserver(([e]) => {
    const { width, height } = e.contentRect, r = Math.min(2, devicePixelRatio || 1) * .75;
    if (!width || !height || (width === W && height === H && r === R)) return; // 0 x 0 while detached between renders: keep the old size
    const fresh = !W; W = width; H = height; R = r;
    bg.width = Math.max(1, Math.round(W * R)); bg.height = Math.max(1, Math.round(H * R)); AUR.width = Math.max(1, Math.ceil(W / 6)); AUR.height = Math.max(1, Math.ceil(H / 6));
    if (fresh || !motes.length) seedMotes();
    draw(now(), 0);
  }).observe(bg);
  document.addEventListener('visibilitychange', kick);

  // ---------------- what each new board shows, compared with the last one ----------------
  let seenBoard = null, seenOver = null, snap = null, handRects = [];
  const shownM = [{}, {}]; // the meter values on screen, per player
  const sideOf = pi => `.side:nth-child(${pi === me ? 4 : 2})`;
  const meterMax = (pi, key) => (key === 'goof' ? CARD[game.players[pi].captain]?.goof || 10 : BORE_MAX);
  new MutationObserver(() => {
    const board = $app.querySelector(':scope > .board'), over = $app.querySelector(':scope > .victory');
    if (board !== seenBoard) { seenBoard = board; if (board && game) boardShown(board, game); else { bg.remove(); lands.length = 0; } }
    if (over !== seenOver) { seenOver = over; if (over && game?.phase === 'over') endShown(over, game); }
    if (!board && !over) snap = null; // left the battle: the next board is a fresh deal
  }).observe($app, { childList: true });

  function boardShown(board, g) {
    const caps = g.players.map(p => p.captain + p.name).join('|'), fresh = !snap || snap.caps !== caps || g.seq < snap.seq;
    warmT = g.turn === me ? 1 : 0; if (fresh) warm = warmT;
    board.classList.add(g.turn === me ? 'mb-mine' : 'mb-theirs');
    board.append(bg); // last child: the .side:nth-child() layout rules stay as they are
    const meters = [0, 1].map(pi => [...board.querySelectorAll(`${sideOf(pi)} .meter`)].map(m => [m, m.classList.contains('goof') ? 'goof' : 'bore', parseInt(m.querySelector('b')?.textContent, 10)]));
    if (fresh) meters.forEach((ms, pi) => ms.forEach(([, key, v]) => { shownM[pi][key] = v; }));
    else if (g.seq !== snap.seq) {
      for (const pi of [0, 1]) { // HP: match each Character to the one it was (same card, same turn played) and roll its number
        const old = snap.f[pi], used = new Set();
        g.players[pi].field.forEach((f, j) => { const k = old.findIndex((o, n) => !used.has(n) && o.id === f.id && o.t === f.t); if (k < 0) return; used.add(k);
          if (old[k].hp !== f.hp) rollHp(board.querySelector(`.card[data-who="${pi === me ? 'me' : 'opp'}"][data-zone="field"][data-i="${j}"]`), old[k].hp, f.hp); });
      }
      meters.forEach((ms, pi) => ms.forEach(([m, key, v]) => meterTo(m, pi, key, v)));
      if (snap.turn === g.turn && snap.turnNo === g.turnNo) pipsSpent(board, snap.act, g.actions);
      else if (g.turn === me) board.querySelectorAll('.mid .pips i.on').forEach((p, k) => { p.style.setProperty('--mbi', k); p.classList.add('mb-gain'); });
    }
    snap = { caps, seq: g.seq, turn: g.turn, turnNo: g.turnNo, act: g.actions, f: g.players.map(p => p.field.map(f => ({ id: f.id, t: f.t, hp: f.hp }))) };
    liveHints(board, g);
    handRects = g.turn === me ? [...board.querySelectorAll(':scope > .hand > .card')].map(el => [el.dataset.id, el.getBoundingClientRect()]) : []; // where a card you're about to play sits
    kick();
  }

  // Your turn: cards you can afford breathe a soft glow; with nothing left to do, End Turn gets a gentle sheen.
  function liveHints(board, g) {
    if (g.turn !== me || g.phase !== 'play') return;
    const P = g.players[me]; let any = false;
    board.querySelectorAll(':scope > .hand > .card').forEach((el, i) => {
      const c = CARD[P.hand[i]];
      if (!c || (typeof playCost === 'function' && playCost(g, me, c) > g.actions) || (typeof fieldFull === 'function' && fieldFull(g, me, c))) return;
      el.classList.add('mb-play'); el.style.setProperty('--mbi', i); any = true;
    });
    if (!any && !board.querySelector('.field .card.glow') && !(typeof superReady === 'function' && superReady(g))) board.querySelector('.mid .btn.end')?.classList.add('mb-nudge');
  }

  // HP: the number rolls from the old value to the new one while the chip flashes (red: damage, green: healing).
  function rollHp(el, from, to) {
    const chip = el?.querySelector('.hp.chip'), txt = chip?.lastChild; if (!chip) return;
    chip.classList.add(to < from ? 'mb-hpdn' : 'mb-hpup');
    if (CALM || txt?.nodeType !== 3) return;
    const t0 = now(), dur = Math.min(720, 280 + 90 * Math.abs(to - from));
    txt.nodeValue = from;
    const step = () => { const k = clamp((now() - t0) / dur), v = String(Math.round(lerp(from, to, easeOut(k)))); if (txt.nodeValue !== v) txt.nodeValue = v; if (k < 1 && txt.isConnected) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // Meters: a rise fills in smoothly with sparkles along the new stretch; a drop leaves a pale ghost of the lost part that drains away.
  function meterTo(m, pi, key, v) {
    const was = shownM[pi][key]; shownM[pi][key] = v;
    if (was == null || was === v || !Number.isFinite(v) || CALM || !game) return;
    const max = meterMax(pi, key), a = clamp(was / max), b = clamp(v / max), bar = m.querySelector('.mbar'), fill = bar?.querySelector(':scope > i');
    if (!bar || a === b) return;
    if (b > a) { if (fill) fill.animate([{ transform: `scaleX(${a / b})` }, { transform: 'none' }], { duration: 760, easing: 'cubic-bezier(.22, 1, .36, 1)' }); }
    else { const gh = Object.assign(document.createElement('b'), { className: 'mb-ghost' }); gh.style.left = `${b * 100}%`; gh.style.width = `${(a - b) * 100}%`; bar.append(gh); setTimeout(() => gh.remove(), 900); }
    m.classList.remove('mb-glint'); void m.offsetWidth; m.classList.add('mb-glint'); setTimeout(() => m.classList.remove('mb-glint'), 900);
    sparkle(bar.getBoundingClientRect(), a, b, key, v > was, m.classList.contains('warn'));
  }
  const SPK = { goof: ['#ff5f9e', '#ffb347', '#fff275', '#7dff9b', '#6ad5ff', '#a58bff'], bore: ['#ffffff', '#c3c8d3', '#9aa6c0'], warn: ['#ffd34e', '#ff8a5c', '#e5535d'] };
  function sparkle(r, a, b, key, up, warn) {
    const cols = SPK[key === 'bore' && warn ? 'warn' : key], lo = Math.min(a, b), hi = Math.max(a, b), n = Math.round(clamp(3 + (hi - lo) * 30, 4, 10)), box = document.createElement('div');
    box.className = 'mb-spks';
    for (let k = 0; k < n; k++) {
      const f = n > 1 ? k / (n - 1) : 1, at = up ? lerp(lo, hi, easeOut(f)) : lerp(hi, lo, f), s = document.createElement('i');
      s.style.cssText = `left:${r.left + r.width * at}px;top:${r.top + r.height / 2 + rnd(-3, 3)}px;--c:${cols[k % cols.length]};--dx:${rnd(-14, 14)}px;--dy:${up ? rnd(-30, -12) : rnd(-24, 10)}px;--d:${(up ? 40 + 420 * f : 120 + 60 * k).toFixed(0)}ms;--z:${rnd(.7, 1.25).toFixed(2)}`;
      box.append(s);
    }
    fxLayer.append(box); setTimeout(() => box.remove(), 1500);
  }
  // Actions spent this turn: lit pips that went out flash as they go; a pip that disappears leaves a small gold ring.
  function pipsSpent(board, was, n) {
    if (!(n < was) || CALM) return;
    const pips = [...board.querySelectorAll('.mid .pips i')];
    pips.slice(n, was).forEach(p => p.classList.add('mb-spend'));
    if (was > pips.length && pips.length) { const r = pips[pips.length - 1].getBoundingClientRect(), d = document.createElement('i');
      d.className = 'mb-puff'; d.style.cssText = `left:${r.right + 6 + r.width / 2}px;top:${r.top + r.height / 2}px`; fxLayer.append(d); setTimeout(() => d.remove(), 700); }
  }

  // ---------------- a Character lands: it flies from your hand (or drops in from above for the opponent), shadow, flash, rings, dust ----------------
  function landing(el) {
    if (CALM || !el?.isConnected) return;
    const board = el.closest('.board'); if (!board) return;
    const b = board.getBoundingClientRect(), r = el.getBoundingClientRect(), mine = el.dataset.who === 'me';
    const from = mine && handRects.find(([id]) => id === el.dataset.id)?.[1];
    if (from) { el.classList.add('mb-fly'); el.style.setProperty('--mbfx', `${from.left + from.width / 2 - (r.left + r.width / 2)}px`); el.style.setProperty('--mbfy', `${from.top + from.height / 2 - (r.top + r.height / 2)}px`); el.style.setProperty('--mbfs', (from.width / r.width).toFixed(3)); }
    const w = r.width, h = r.height, dust = [];
    for (let k = 0; k < 16; k++) { // spawn points along the bottom edge and the lower sides, pushed outward
      const side = k % 4 === 0 ? -1 : k % 4 === 1 ? 1 : 0, px = side ? side * (w / 2 + 4) : rnd(-w / 2, w / 2), py = side ? rnd(0, h / 2) : h / 2 + 4, sp = rnd(170, 340);
      const ang = side ? (side < 0 ? Math.PI : 0) + rnd(-.5, .5) : Math.PI / 2 + rnd(-1.1, 1.1);
      dust.push({ x: px, y: py, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp * .7, s: rnd(5, 10) * clamp(w / 120, .7, 1.3), d: rnd(0, .05), life: rnd(.55, .9) });
    }
    lands.push({ t0: now(), hit: from ? .41 : .34, x: r.left - b.left + w / 2, y: r.top - b.top + h / 2, w, h, mine, dust }); // hit: the impact moment of mbFly / mbSlam
    kick();
  }

  // ---------------- the turn banner: a band sweeps across with speed lines and a flare (yours from the left, theirs from the right) ----------------
  new MutationObserver(recs => {
    for (const rec of recs) for (const n of rec.addedNodes) if (n.classList?.contains('banner') && n.classList.contains('turn')) {
      const txt = n.firstElementChild?.firstChild?.textContent || '';
      n.classList.add('mb-tb', /^Your turn/.test(txt) ? 'mb-mine' : /'s turn$/.test(txt) ? 'mb-theirs' : 'mb-gold');
      n.insertAdjacentHTML('afterbegin', `<i class="mb-band" aria-hidden="true"><i class="mb-lines">${'<i></i>'.repeat(8)}</i><i class="mb-flare"></i></i>`);
    }
  }).observe(fxLayer, { childList: true });

  // ---------------- the ending: victory gets rays and a confetti burst, defeat drains of colour and the title drifts down ----------------
  let endGame = null, endT0 = 0;
  function endShown(v, g) {
    const won = g.winner === me, first = endGame !== g;
    if (first) { endGame = g; endT0 = now(); }
    const el = now() - endT0, big = v.querySelector('.big');
    v.classList.add('mb-end', won ? 'mb-win' : 'mb-lose');
    if (el < 5000) { v.classList.add('mb-in'); v.style.setProperty('--mbt', `${(-el / 1000).toFixed(3)}s`); } // a re-render mid-entrance picks up where it was
    if (big) v.style.setProperty('--mby', `${big.offsetTop + big.offsetHeight / 2}px`);
    if (first && !CALM) requestAnimationFrame(() => (won ? confetti : ashfall)(big));
  }
  // One full-screen canvas over everything for the burst, removed when it's done or the screen moves on. step(ms) draws the
  // moment ms (fixed 60 Hz physics, so the test hook can render any moment); it returns false once it's over.
  let endFx = null;
  function fxCanvas() {
    const cv = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    cv.className = 'mb-fxc'; cv.width = Math.round(w * d); cv.height = Math.round(h * d); fxLayer.append(cv);
    const x = cv.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); return [cv, x, w, h];
  }
  const onEnd = () => ui.view === 'game' && game?.phase === 'over';
  function runFx(fx) {
    endFx = fx;
    const f = ms => { if (frozen || endFx !== fx) return; if (fx.step(ms) && onEnd()) requestAnimationFrame(f); else { fx.cv.remove(); endFx = null; } };
    requestAnimationFrame(f);
  }
  function confetti(big) {
    const [cv, x, w, h] = fxCanvas(), r = big?.getBoundingClientRect(), ox = r ? r.left + r.width / 2 : w / 2, oy = r ? r.top + r.height / 2 : h * .3;
    const COL = ['#ff5f9e', '#ffb347', '#ffd34e', '#7dff9b', '#6ad5ff', '#a58bff', '#ffffff', '#f2737c'], P = [], END = 4.6;
    const piece = (px, py, vx, vy, d) => ({ x: px, y: py, vx, vy, d, r: rnd(0, 6.3), vr: rnd(-9, 9), fl: rnd(0, 6.3), vf: rnd(6, 14), w: rnd(6, 11), h: rnd(3.5, 6), c: COL[Math.floor(Math.random() * COL.length)], sw: rnd(0, 6.3) });
    for (let i = 0; i < 90; i++) { const a = rnd(0, 6.283), sp = rnd(220, 640); P.push(piece(ox, oy, Math.cos(a) * sp, Math.sin(a) * sp * .8 - 220, rnd(0, .05))); }
    for (const side of [0, 1]) for (let i = 0; i < 40; i++) { const a = (side ? -Math.PI * .64 : -Math.PI * .36) + rnd(-.22, .22), sp = rnd(650, 1150) * clamp(h / 800, .7, 1.2);
      P.push(piece(side ? w + 8 : -8, h * .96, Math.cos(a) * sp, Math.sin(a) * sp, rnd(.18, .34))); }
    const t0 = now(), dt = 1 / 60; let sim = 0;
    runFx({ cv, t0, step(ms) {
      const t = (ms - t0) / 1000;
      for (; sim + dt <= t; sim += dt) for (const p of P) { // gravity, air drag (more when falling, so it flutters), a little sway
        if (sim < p.d) continue;
        p.vy += 980 * dt; const drag = Math.exp(-dt * (p.vy > 0 ? 3.2 : 1.4)); p.vx *= drag; p.vy *= drag;
        p.x += (p.vx + Math.sin(sim * 3 + p.sw) * 40) * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.fl += p.vf * dt;
      }
      x.clearRect(0, 0, w, h); x.globalAlpha = clamp((END - t) / .8);
      for (const p of P) { if (t < p.d || p.y > h + 20) continue; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.scale(1, Math.cos(p.fl)); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); }
      return t < END;
    } });
  }
  function ashfall() { // defeat: a few soft grey motes drift slowly down
    const [cv, x, w, h] = fxCanvas(), t0 = now(), END = 6.5, ash = sprite(dark() ? '214,220,236' : '120,128,150', dark() ? '170,180,204' : '96,104,126');
    const P = Array.from({ length: Math.round(clamp(w / 40, 14, 34)) }, () => ({ x: rnd(0, w), y: rnd(-h * .15, h * .55), v: rnd(16, 38), s: rnd(3, 7), sw: rnd(0, 6.3), a: rnd(.3, .6), d: rnd(0, 1.2) }));
    runFx({ cv, t0, step(ms) {
      const t = (ms - t0) / 1000;
      x.clearRect(0, 0, w, h);
      for (const p of P) { const tt = Math.max(0, t - p.d), y = p.y + p.v * tt, px = p.x + Math.sin(tt * .9 + p.sw) * 14;
        x.globalAlpha = p.a * clamp(tt / .8) * clamp((END - t) / 1.2); x.drawImage(ash, px - p.s, y - p.s, p.s * 2, p.s * 2); }
      return t < END;
    } });
  }

  // ---------------- hooks on app.js globals ----------------
  const wrap = (name, make) => { const f = window[name]; if (typeof f === 'function') window[name] = make(f); };
  wrap('flash', f => function (el, cls) { if (cls === 'slam' && el) landing(el); return f.apply(this, arguments); }); // before the slam class goes on: the card's resting place
  wrap('setMeter', f => function (pi, key, v) { const m = f.apply(this, arguments); if (m) meterTo(m, pi, key, v); return m; });
  const hold = f => async function () { busy++; root.classList.add('mb-busy'); try { return await f.apply(this, arguments); } finally { if (!--busy) root.classList.remove('mb-busy'); } };
  wrap('preAnimate', hold); wrap('superFx', hold);

  // Test hook (review/board-harness.html): stop every loop where it is, for still screenshots.
  // frame(x): draw the backdrop x ms after the latest landing (or now) and the ending burst x ms in; settle(): finish the turn-colour glide.
  window.mbBoard = {
    freeze() { frozen = true; },
    settle() { warm = warmT; },
    info: () => ({ lands: lands.length, W, H, R, warm: +warm.toFixed(2), on: bg.isConnected, busy }),
    frame(x = 0) { const L = lands[lands.length - 1]; draw((L ? L.t0 : now()) + x, 0); endFx?.step(endFx.t0 + x); },
  };
})();
