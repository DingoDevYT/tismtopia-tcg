// Motion polish for the meta screens: Ranked (rank badge auras, the rating change after a ranked game), Shop (hover lift, foil
// glints, the purchase moment), Profile and Social (header light, staggered rows, count-ups) and the Rules guide (reveal on scroll).
// It only decorates the DOM after each render (styles in css/motion-meta.css) and wraps render and ACTS.buy: ratings, prices,
// rewards and saves are untouched. Entrances play once per visit to a screen; a re-render part-way resumes them where they were.
// Reduced motion (calm, js/app.js): nothing moves, the moments only fade in. Test hook: window.mmMeta (rating, buy, at, freeze).
(() => {
  const M = { key: '', seen: new Map(), revealed: new Set(), rate: null, buy: null, shownR: null, frozen: false, raf: 0, rio: null, head: null, sy: -1 };
  const now = () => performance.now();
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const easeOut = p => 1 - (1 - p) ** 4, easeIn = p => p * p;
  const ms = v => `${Math.round(v)}ms`;
  const TIER_RE = /\brk-(bronze|silver|gold|platinum|diamond|master)\b/;
  const tierOf = el => (el.className.match(TIER_RE) || [])[1] || 'bronze';
  const fxEl = () => document.getElementById('fx');
  const node = (tag, cls, css) => Object.assign(document.createElement(tag), { className: cls, style: css || '' });
  const BURST = { bronze: ['#e9a46c', '#ffd2a8', '#9a5a2a'], silver: ['#dfe5ef', '#ffffff', '#8592aa'], gold: ['#ffe07a', '#fff3c4', '#d99a06'],
    platinum: ['#8ff0df', '#e6fffb', '#239a8b'], diamond: ['#9fd0ff', '#ffffff', '#3b6fe0', '#ffb3ec'], master: ['#f4a6ff', '#ffd27a', '#7a35d0', '#ffffff'] };

  // ---------- one frame loop for the number rolls and count-ups; each job looks its element up again, so a re-render can't strand it ----------
  const jobs = new Set();
  function tick() {
    M.raf = 0; if (M.frozen) return;
    const t = now(); for (const j of jobs) if (j(t) === false) jobs.delete(j);
    if (jobs.size) M.raf = requestAnimationFrame(tick);
  }
  const run = j => { jobs.add(j); if (!M.raf && !M.frozen) M.raf = requestAnimationFrame(tick); };

  // ---------- staggered entrances: [el, key] pairs; each key animates once per visit, and resumes after a re-render ----------
  const RISE = 620;
  function stagger(list, { base = 0, step = 45, max = 10 } = {}) {
    const t = now(); let k = 0;
    for (const [el, key] of list) {
      if (!el) continue;
      let s = M.seen.get(key);
      if (s === undefined) { s = t + base + Math.min(k++, max) * step; M.seen.set(key, s); }
      if (calm || t > s + RISE) continue;
      el.classList.add('mm-st'); el.style.setProperty('--mm-d', ms(s - t));
    }
  }
  // A small rank badge catches one light sweep just after its row arrives.
  function shine(badge, key, after = 320) {
    const s = M.seen.get(key); if (!badge || s === undefined || calm) return;
    const d = s + after - now(); if (d < -900) return;
    badge.classList.add('mm-shine'); badge.style.setProperty('--mm-d', ms(d));
  }
  // Count a number up (in the element's last text node) on arrival at the screen (timed from M.enterT, so redraws keep the pace).
  function countUp(sel, from, to, { dur = 900, delay = 250, fmt = n => String(Math.round(n)) } = {}) {
    if (calm || from === to) return;
    const find = () => { const el = $app.querySelector(sel); return el && [...el.childNodes].reverse().find(n => n.nodeType === 3 && n.textContent.trim()); };
    const j = t => { const n = find(); if (!n) return false; const p = clamp((t - M.enterT - delay) / dur); n.textContent = fmt(from + (to - from) * easeOut(p)); return p < 1; };
    j(now()); run(j);
  }
  // A progress bar fills from empty (or from a fraction of its own width) on arrival; a redraw part-way carries on from there.
  function fill(bar, from = 0, delay = 250, dur = 900) {
    const since = now() - M.enterT;
    if (!bar || calm || !bar.animate || since > delay + dur) return;
    bar.style.transformOrigin = 'left';
    const a = bar.animate([{ transform: `scaleX(${from})` }, { transform: 'none' }], { duration: dur, delay: delay - since, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
    if (M.frozen) a.pause();
  }

  // ---------- rank badges: the big ones get a tier aura (each tier its own character) and a light sweep, paused off screen ----------
  const AURA = '<i class="mm-au"></i><i class="mm-ry"></i><i class="mm-hl"></i><i class="mm-ob"><b></b><b></b><b></b></i><i class="mm-tw"><b></b><b></b><b></b></i>';
  const auraIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('mm-on', e.isIntersecting))) : null;
  function aura(b) {
    if (!b) return null;
    if (b.parentElement?.classList.contains('mm-rkw')) return b.parentElement;
    const w = node('span', `mm-rkw mm-${tierOf(b)}`);
    w.style.setProperty('--mm-clk', ms(-(now() % 3.6e6))); // one clock for every loop: a redrawn badge carries on in step
    w.innerHTML = AURA; b.replaceWith(w); w.append(b);
    if (auraIO) auraIO.observe(w); else w.classList.add('mm-on');
    return w;
  }
  // Swap the badge inside an aura (the rating moment changes tier while it plays).
  function swapBadge(old, r, size, cls) {
    const t = document.createElement('div'); t.innerHTML = rkBadge(r, size); const b = t.firstChild;
    if (cls) { b.classList.add(cls); }
    old.replaceWith(b);
    const w = b.parentElement; if (w?.classList.contains('mm-rkw')) w.className = w.className.replace(/\bmm-(bronze|silver|gold|platinum|diamond|master)\b/, 'mm-' + tierOf(b));
    return b;
  }

  // ---------- particles on the #fx layer (t: start that far in, for the review harness's frozen frames) ----------
  function fly(el, kf, opt, t = 0) {
    if (t >= (opt.delay || 0) + opt.duration) { el.remove(); return null; }
    const a = el.animate(kf, { fill: 'both', ...opt }); a.onfinish = () => el.remove();
    if (t > 0) a.currentTime = t;
    if (M.frozen) a.pause();
    return a;
  }
  function burst(x, y, colors, { n = 14, spread = 74, ring = true, t = 0 } = {}) {
    const fx = fxEl(); if (!fx || calm) return;
    if (ring) {
      const r = node('i', 'mm-ring', `left:${x}px;top:${y}px;--c:${colors[0]}`); fx.append(r);
      fly(r, [{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(2.4)', opacity: 0 }], { duration: 720, easing: 'cubic-bezier(.2,.7,.3,1)' }, t);
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, d = spread * (0.55 + Math.random() * 0.6), dx = Math.cos(a) * d, dy = Math.sin(a) * d, rot = Math.random() * 360;
      const p = node('i', 'mm-pt', `left:${x}px;top:${y}px;background:${colors[i % colors.length]}`); fx.append(p);
      fly(p, [
        { transform: `translate(-50%,-50%) rotate(${rot}deg) scale(1)`, opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy * 0.75 - 6}px)) rotate(${rot + 120}deg) scale(.9)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 16}px)) rotate(${rot + 200}deg) scale(.3)`, opacity: 0 },
      ], { duration: 700 + Math.random() * 380, easing: 'cubic-bezier(.15,.7,.3,1)' }, t);
    }
  }
  const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  // ---------- the rating change after a ranked game: the number rolls, the bar fills (or drains), the delta flares;
  // crossing a tier builds up to the line, holds, swaps the badge with a burst and a ribbon, then settles ----------
  const R_IN = 150, R_ROLL0 = 650, R_PLAIN = 1150, R_UPTO = 950, R_HOLD = 260, R_REST = 700;
  function mkRate(res) {
    const before = res.before, after = before + res.d, i0 = rkTierIx(before), i1 = rkTierIx(after), up = res.d >= 0, cross = i0 !== i1;
    const cv = cross ? (up ? RK_TIERS[i1][2] : RK_TIERS[i0][2] - 1) : null; // the first rating in the new tier
    const crossT = cross ? R_ROLL0 + R_UPTO : null, flare = cross ? crossT + R_HOLD + R_REST : R_ROLL0 + R_PLAIN;
    return { res, before, after, i0, i1, up, cross, cv, crossT, flare, end: flare + 1000, t0: now(), burst: false };
  }
  function rateValue(R, el) { // the rating shown at el ms (not rounded)
    if (!R.cross) return R.before + R.res.d * easeOut(clamp((el - R_ROLL0) / R_PLAIN));
    if (el < R.crossT) return R.before + (R.cv - R.before) * easeIn(clamp((el - R_ROLL0) / R_UPTO));
    return R.cv + (R.after - R.cv) * easeOut(clamp((el - R.crossT - R_HOLD) / R_REST));
  }
  function rateSetup(box, R, el) {
    if (box.dataset.mm) return;
    box.dataset.mm = '1'; box.classList.add('mm-rate', R.up ? 'mm-up' : 'mm-dn'); if (R.cross) box.classList.add('mm-cross');
    box.style.setProperty('--mm-de', ms(R_IN - el)); box.style.setProperty('--mm-df', ms(R.flare - el));
    if (R.cross) box.style.setProperty('--mm-dx', ms(R.crossT - el));
    const n = box.querySelector('.r1 .n'), s = n?.querySelector('s');
    if (n?.firstChild?.nodeType === 3) n.firstChild.replaceWith(Object.assign(node('span', 'mm-tn'), { textContent: n.firstChild.textContent }));
    if (s?.nextSibling?.nodeType === 3) { const t = s.nextSibling; t.replaceWith(' ', Object.assign(node('span', 'mm-num'), { textContent: t.textContent.trim() })); }
    const dl = box.querySelector('.r1 > .up, .r1 > .dn');
    if (dl) { dl.classList.add('mm-dl'); dl.innerHTML = `<b class="mm-dv">${dl.textContent}</b><i class="mm-flare"></i>${R.up ? '<i class="mm-chev"></i><i class="mm-chev"></i><i class="mm-chev"></i>' : ''}`; }
    const pg = box.querySelector('.progress');
    if (pg) { pg.insertAdjacentHTML('beforeend', `<b class="mm-old tcol-${RK_TIERS[R.i0][0]}"></b>`); if (!R.up) pg.querySelector('u')?.insertAdjacentHTML('beforeend', '<b class="mm-cov"></b>'); }
    if (R.cross) box.insertAdjacentHTML('beforeend', `<i class="mm-sw"></i><span class="mm-rib mm-rib-${R.up ? 'up' : 'dn'} tcol-${RK_TIERS[R.i1][0]}">${R.up ? 'Promoted to' : 'Down to'} <b>${RK_TIERS[R.i1][1]}</b></span>`);
    aura(box.querySelector('.r1 > .rk'));
  }
  // Before the crossing the box wears the old tier (badge, name, colour); after it, the new one.
  function ratePhase(box, R, post, el) {
    const want = post ? 'post' : 'pre'; if (box.dataset.mmPhase === want) return;
    box.dataset.mmPhase = want;
    const r = post ? R.after : R.before, [k, name] = RK_TIERS[post ? R.i1 : R.i0], [k0] = RK_TIERS[post ? R.i0 : R.i1];
    box.classList.toggle('mm-pre', !post);
    if (!R.cross) return;
    box.classList.replace('tcol-' + k0, 'tcol-' + k);
    const tn = box.querySelector('.mm-tn'); if (tn) tn.textContent = name + ' ';
    const pop = post ? (R.up ? 'mm-pop' : 'mm-drop') : '', dd = ms(R.crossT - el);
    const b = box.querySelector('.r1 .rk'); if (b) swapBadge(b, r, '', pop).style.setProperty('--mm-dd', dd);
    const v = $app.querySelector('.v-av > .rk'); if (v) swapBadge(v, r, 'md', pop).style.setProperty('--mm-dd', dd);
    if (post && !R.burst && el - R.crossT < 1100) {
      R.burst = true;
      const nb = R.up && $app.querySelector('.rating-box .r1 .rk'); if (nb) { const c = centre(nb); burst(c.x, c.y, BURST[k] || BURST.gold, { n: 16, spread: 80, t: el - R.crossT }); }
    }
  }
  function rateFrame(t) {
    const R = M.rate, box = R && $app.querySelector('.rating-box.mm-rate'); if (!box) return false;
    const el = t - R.t0, v = rateValue(R, el), post = !R.cross || el >= R.crossT;
    ratePhase(box, R, post, el);
    const num = box.querySelector('.mm-num'), dv = box.querySelector('.mm-dv'), shown = Math.round(v);
    if (num && num.textContent !== String(shown)) num.textContent = shown;
    if (dv) { const s = rkSigned(shown - R.before); if (dv.textContent !== s) dv.textContent = s; }
    const pg = box.querySelector('.progress');
    if (pg) {
      if (!post) { const old = pg.querySelector('.mm-old'); if (old) old.style.transform = `scaleX(${(rkPct(v, rkSpan(R.before)) / 100).toFixed(4)})`; }
      else {
        const s1 = rkSpan(R.after), lo = rkPct(Math.min(R.before, R.after), s1), hi = rkPct(Math.max(R.before, R.after), s1), k = hi > lo ? clamp((rkPct(v, s1) - lo) / (hi - lo)) : 1;
        const seg = R.up ? pg.querySelector('u') : pg.querySelector('.mm-cov'); if (seg) seg.style.transform = `scaleX(${k.toFixed(4)})`;
      }
    }
    return el < R.end;
  }
  function rateDecorate() {
    const box = $app.querySelector('.rating-box'), res = typeof rk === 'object' && rk.res;
    if (!box || !res) return;
    if (M.rate?.res !== res) M.rate = mkRate(res);
    const R = M.rate, el = now() - R.t0;
    if (calm || el > R.end) { // still (or done): the final numbers as drawn, the aura and, after a tier change, the ribbon
      aura(box.querySelector('.r1 > .rk'));
      if (R.cross) box.classList.add('mm-cross');
      if (R.cross && !box.querySelector('.mm-rib')) box.insertAdjacentHTML('beforeend', `<span class="mm-rib mm-still mm-rib-${R.up ? 'up' : 'dn'} tcol-${RK_TIERS[R.i1][0]}">${R.up ? 'Promoted to' : 'Down to'} <b>${RK_TIERS[R.i1][1]}</b></span>`);
      if (calm && el < 600 && box.animate) { box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, fill: 'backwards' }); box.querySelector('.mm-rib')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, delay: 350, fill: 'backwards' }); }
      return;
    }
    rateSetup(box, R, el); rateFrame(now()); run(rateFrame);
  }

  // ---------- Ranked screen ----------
  function viewRankedFx(entered) {
    const me = $app.querySelector('.me-rank'); if (!me) return;
    aura(me.querySelector('.r1 > .rk'));
    const tiers = [...$app.querySelectorAll('.rk-tier')];
    stagger([[me, 'me'], [$app.querySelector('.rk-pvp'), 'pvp'], [$app.querySelector('.rk-wrap > .lbl2'), 'lbl']], { step: 70 });
    stagger(tiers.map((el, i) => [el, 't' + i]), { base: 200, step: 60 });
    tiers.forEach((el, i) => shine(el.querySelector('.rk'), 't' + i));
    // back from a ranked game: the rating rolls from what this screen showed last; the bar fills to where it is now
    const r = rkRank.r;
    if (entered) { M.rollFrom = M.shownR ?? r; if (M.rollFrom !== r) countUp('.me-rank .rt', M.rollFrom, r, { delay: 300, dur: 1000, fmt: n => Math.round(n) + ' ' }); }
    M.shownR = r;
    const from = M.rollFrom ?? r, s = rkSpan(r), p1 = rkPct(r, s), p0 = from !== r && rkTierIx(from) === rkTierIx(r) ? rkPct(from, s) : 0;
    fill(me.querySelector('.progress i'), p1 ? p0 / p1 : 0, 300, 1000);
  }

  // ---------- Shop: cells rise in, lift and glint on hover, rare finishes catch one glint as they land; the purchase moment ----------
  function viewShopFx() {
    const cells = [...$app.querySelectorAll('.shop-cell')];
    const key = (c, i) => 's' + i + (c.querySelector('[data-act="buy"]')?.dataset.id || '');
    stagger([[$app.querySelector('.shop-timer'), 'timer'], [$app.querySelector('.shop-page > .muted'), 'note']], { step: 50 });
    stagger(cells.map((c, i) => [c, key(c, i)]), { base: 90, step: 34, max: 14 });
    cells.forEach((c, i) => {
      const card = c.querySelector('.card'); if (!card) return;
      const g = node('i', 'mm-glint'); g.setAttribute('aria-hidden', 'true'); card.append(g);
      const s = M.seen.get(key(c, i));
      if (!calm && s !== undefined && /\bv-(holo|rev|full)\b/.test(card.className)) { const d = s + 520 - now(); if (d > -1000) { g.classList.add('mm-gl1'); g.style.setProperty('--mm-g', ms(d)); } }
    });
    buyFx();
  }
  // Purchase: coins fly from your wallet into the card, the card pops with a flash and a burst, and OWNED stamps on.
  let buyEl = null;
  document.addEventListener('click', e => { buyEl = e.target.closest?.('[data-act="buy"]') || null; }, true);
  const buyPrev = ACTS.buy;
  ACTS.buy = d => {
    const c0 = coins, b = buyEl?.isConnected ? buyEl : null, idx = b ? [...$app.querySelectorAll('.shop-cell')].indexOf(b.closest('.shop-cell')) : -1, from = b?.getBoundingClientRect();
    buyEl = null;
    const r = buyPrev(d);
    if (coins < c0 && b) M.buy = { t0: now(), idx, viewer: !!b.closest('.viewer'), spent: c0 - coins, btn: from && { x: from.left + from.width / 2, y: from.top }, flown: false };
    return r;
  };
  const LAND = 620;
  function buyFx() {
    const B = M.buy; if (!B) return;
    const el = now() - B.t0; if (el > 2200) { M.buy = null; return; }
    const cell = B.viewer ? $app.querySelector('.viewer-card') : $app.querySelectorAll('.shop-cell')[B.idx];
    const card = cell?.querySelector('.card'); if (!card) return;
    if (B.viewer && !card.querySelector('.mm-glint')) card.append(node('i', 'mm-glint'));
    if (calm) { if (!B.flown) { B.flown = true; cell.querySelector('.owned-tag')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450 }); } return; }
    cell.classList.add(B.viewer ? 'mm-bought-v' : 'mm-bought'); cell.style.setProperty('--mm-t', ms(-el));
    if (B.flown) return;
    B.flown = true;
    const fx = fxEl(), wallet = document.querySelector('.coin-bar .coin') || document.querySelector('.coin-bar'), to = centre(card);
    if (!fx) return;
    const from = wallet ? centre(wallet) : { x: 24, y: 24 }, n = 7;
    for (let i = 0; i < n; i++) {
      const c = node('img', 'mm-coin'); c.src = 'art/coin.svg'; c.alt = ''; fx.append(c);
      const ctrl = { x: to.x + (Math.random() - 0.5) * 140, y: from.y + (to.y - from.y) * (0.05 + Math.random() * 0.2) }, end = { x: to.x + (Math.random() - 0.5) * 26, y: to.y + (Math.random() - 0.5) * 26 };
      const kf = Array.from({ length: 9 }, (_, k) => { const t = k / 8, u = 1 - t, x = u * u * from.x + 2 * u * t * ctrl.x + t * t * end.x, y = u * u * from.y + 2 * u * t * ctrl.y + t * t * end.y;
        return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${k * 45}deg) scale(${k === 0 ? 0.5 : k === 8 ? 0.4 : 1})`, opacity: k === 0 || k === 8 ? 0 : 1 }; });
      fly(c, kf, { duration: LAND, delay: i * 55, easing: 'cubic-bezier(.45,0,.4,1)' }, el);
    }
    if (B.btn) { // what it cost, rising off the button
      const s = node('span', 'mm-spend', `left:${B.btn.x}px;top:${B.btn.y}px`); s.innerHTML = `${COIN}−${fmt(B.spent)}`; fx.append(s);
      fly(s, [{ transform: 'translate(-50%, 0)', opacity: 0 }, { transform: 'translate(-50%, -14px)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, -40px)', opacity: 0 }], { duration: 1300, easing: 'cubic-bezier(.2,.7,.3,1)' }, el);
    }
    const land = () => { const t = B.viewer ? $app.querySelector('.viewer-card .card') : $app.querySelectorAll('.shop-cell')[B.idx]?.querySelector('.card'); if (t) { const c = centre(t); burst(c.x, c.y, ['#ffd15c', '#fff3c4', '#f29a1a', '#ffffff'], { n: 12, spread: 64, t: el - LAND }); } };
    if (el >= LAND) land(); else setTimeout(land, LAND - el);
  }

  // ---------- Profile and player pages: light that follows the pointer (and the scroll), rows that rise in, numbers that count up ----------
  function headFx(head) {
    head.classList.add('mm-head');
    const tc = (head.querySelector('.pp-rank')?.className.match(/\btcol-(\w+)/) || [])[1], since = now() - M.enterT;
    head.insertAdjacentHTML('afterbegin', `<i class="mm-mesh${tc ? ' tcol-' + tc : ''}${since < 1800 && !calm ? ' mm-in' : ''}" style="--mm-d:${ms(-since)}" aria-hidden="true"><b></b><b></b><b></b></i>`);
    const pfp = head.querySelector('.pf-pfp'); if (pfp && since < 1700 && !calm) pfp.insertAdjacentHTML('beforeend', `<i class="mm-halo" style="--mm-d:${ms(300 - since)}" aria-hidden="true"></i>`);
    if (M.head) head.style.cssText += M.head; // keep the parallax where it was across a re-render
    let busy = false;
    head.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || busy) return; busy = true;
      requestAnimationFrame(() => { busy = false; const r = head.getBoundingClientRect(); const x = clamp((e.clientX - r.left) / r.width) * 2 - 1, y = clamp((e.clientY - r.top) / r.height) * 2 - 1;
        M.head = `--mx:${x.toFixed(3)};--my:${y.toFixed(3)};`; head.style.setProperty('--mx', x.toFixed(3)); head.style.setProperty('--my', y.toFixed(3)); });
    });
    head.addEventListener('pointerleave', () => { M.head = null; head.style.setProperty('--mx', 0); head.style.setProperty('--my', 0); });
  }
  $app.addEventListener('scroll', () => {
    if (M.sy >= 0 || !['profile', 'player'].includes(ui.view)) return;
    M.sy = requestAnimationFrame(() => { M.sy = -1; const h = $app.querySelector('.mm-head'); if (h) h.style.setProperty('--sy', `${Math.min(240, $app.scrollTop) * 0.22}px`); });
  }, { passive: true });
  function viewProfileFx() {
    const head = $app.querySelector('.pf-head'); if (head) headFx(head);
    stagger([...$app.querySelectorAll('.pf-wrap > *')].map((el, i) => [el, 'p' + i]), { step: 55, max: 8 });
    fill($app.querySelector('.coll-progress .progress i'), 0, 380);
  }
  function viewSoFx(entered) {
    const v = ui.view, head = $app.querySelector('.pp-head');
    if (head) headFx(head);
    aura($app.querySelector('.pp-rank > .rk'));
    stagger([...$app.querySelectorAll('.so-wrap > :not(.plist)')].map((el, i) => [el, v[0] + i]), { step: 55, max: 8 });
    const rows = [...$app.querySelectorAll('.plist > .prow')];
    stagger(rows.map(el => [el, 'r' + el.dataset.id]), { base: 120, step: 45, max: 10 });
    rows.forEach(el => shine(el.querySelector('.rkchip .rk'), 'r' + el.dataset.id, 380));
    if (v !== 'player') return;
    fill($app.querySelector('.so-coll .progress i'), 0, 420);
    const sr = $app.querySelectorAll('.pp-head .statrow > div > b'), val = i => parseInt(sr[i]?.textContent.replace(/[^\d]/g, ''), 10) || 0, at = i => `.pp-head .statrow > div:nth-child(${i + 1}) > b`;
    if (entered && sr.length === 3) { countUp(at(0), 0, val(0)); countUp(at(1), 0, val(1)); countUp(at(2), 0, val(2), { fmt: n => Math.round(n) + '%' }); }
  }

  // ---------- Rules: a styled guide; sections rise in as they scroll into view, the rainbow under the title fills as you read ----------
  function viewRulesFx() {
    const sc = $app.querySelector('.scroll.rules'); if (!sc) return;
    sc.classList.add('mm-guide');
    stagger([[sc.querySelector('.tour-again'), 'tour']]);
    const bar = $app.querySelector('.title + .rainbow');
    if (bar && !calm) {
      bar.classList.add('mm-rbar'); const veil = node('i', 'mm-veil'); bar.append(veil);
      let busy = false;
      const upd = () => { busy = false; const p = clamp((sc.scrollTop + sc.clientHeight) / (sc.scrollHeight || 1)); veil.style.transform = `scaleX(${(1 - p).toFixed(4)})`; };
      sc.addEventListener('scroll', () => { if (!busy) { busy = true; requestAnimationFrame(upd); } }, { passive: true });
      requestAnimationFrame(upd);
    }
    M.rio?.disconnect();
    if (calm || !('IntersectionObserver' in window)) return;
    M.rio = new IntersectionObserver(es => {
      let k = 0;
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const el = e.target; M.rio.unobserve(el); M.revealed.add(+el.dataset.mmI);
        el.style.setProperty('--mm-d', ms(k++ * 70)); el.classList.add('mm-in');
      }
    }, { root: sc, rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
    sc.querySelectorAll('.rule').forEach((el, i) => {
      el.dataset.mmI = i; el.classList.add('mm-rv');
      if (M.revealed.has(i)) el.classList.add('mm-in', 'mm-now'); else M.rio.observe(el);
    });
  }

  // ---------- after every render ----------
  function decorate() {
    const v = ui.view, key = v + (v === 'player' ? ':' + ui.soId : '');
    const entered = key !== M.key;
    if (entered) { M.key = key; M.seen.clear(); M.revealed.clear(); M.head = null; M.enterT = now(); }
    auraIO?.disconnect();
    if (v === 'ranked') viewRankedFx(entered);
    else if (v === 'shop') viewShopFx();
    else if (v === 'profile') viewProfileFx();
    else if (v === 'social' || v === 'player' || v === 'showcase') viewSoFx(entered);
    else if (v === 'rules') viewRulesFx();
    else if (v === 'lobby') aura($app.querySelector('.rk-search > .rk'));
    else if (v === 'game' && game?.phase === 'over' && game.rk) rateDecorate();
    if (v !== 'rules') { M.rio?.disconnect(); M.rio = null; }
    if (jobs.size) { const t = now(); for (const j of jobs) if (j(t) === false) jobs.delete(j); } // redrawn numbers pick up where they were
  }
  const renderNoMeta = render;
  render = function () {
    renderNoMeta();
    try { decorate(); } catch (e) { console.warn('motion-meta', e); }
  };

  // Test hook (review harness): play the rating change or the purchase with made-up numbers; at(ms) redraws the screen frozen
  // that far into its moments (entrances, rating change, purchase), since headless screenshots don't run animations in real time.
  window.mmMeta = {
    freeze() { M.frozen = true; cancelAnimationFrame(M.raf); M.raf = 0; },
    aura,
    at(el, enter = el) {
      this.freeze(); const t = now(), shift = t - enter - M.enterT;
      for (const [k, s] of M.seen) M.seen.set(k, s + shift);
      M.enterT = t - enter;
      if (M.rate) Object.assign(M.rate, { t0: t - el, burst: false });
      if (M.buy) Object.assign(M.buy, { t0: t - el, flown: false });
      fxEl()?.replaceChildren();
      render();
      document.getAnimations().forEach(a => { if (!fxEl()?.contains(a.effect?.target)) { a.pause(); a.currentTime = 0; } });
    },
    rating(before, d, kind = 'bot', tier = 2) {
      const res = { g: null, kind, tier, before, d }; rk.res = res; M.rate = null;
      ($app.querySelector('.rk-wrap') || $app).insertAdjacentHTML('afterbegin', `<div class="victory" style="flex:none;background:none;padding:20px 16px 4px">${rkBox(res)}</div>`);
      rateDecorate();
    },
    buy(i = 0) {
      const b = $app.querySelectorAll('.shop-cell [data-act="buy"]')[i], r = b?.getBoundingClientRect(); if (!b) return;
      M.buy = { t0: now(), idx: i, viewer: false, spent: 735, btn: { x: r.left + r.width / 2, y: r.top }, flown: false }; buyFx();
    },
  };
})();
