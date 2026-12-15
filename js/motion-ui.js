// Motion and polish for the hub (styles in css/motion-ui.css): the home screen's ambient light and sparkles, the hero card fan
// (parallax that follows the pointer or the phone's tilt, rising embers, holo glints), a sheen across the logo, view entrances,
// the sliding tab indicator, sheets that spring in and slide away, toasts that fade out, coin counter feedback and the
// dark-mode reveal. Decoration only: it reads ui/coins and never changes game state. Wraps render() like the other files.
// Reduced motion: no ambient loops, parallax or sparkles (style.css's global rule shortens every CSS animation).
(() => {
  if (typeof render !== 'function' || typeof $app === 'undefined') return;
  const rm = matchMedia('(prefers-reduced-motion: reduce)'), still = () => rm.matches;
  const SKIP = new Set(['game', 'open']); // the battle and pack opening choreograph themselves
  const ENTER_MS = 1500; // a view's entrance; re-renders inside it carry on where the animation was
  const now = () => performance.now();
  const rnd = (a, b) => a + Math.random() * (b - a);
  const SPRING = 'linear(0, 0.052, 0.178, 0.338, 0.504, 0.657, 0.788, 0.892, 0.968, 1.02, 1.05, 1.065, 1.068, 1.063, 1.054, 1.043, 1.032, 1.021, 1.013, 1.006, 1.001, 0.998, 0.996, 0.995, 0.995, 0.996, 0.996, 0.997, 1)';
  const EASE = window.CSS?.supports?.('transition-timing-function', SPRING) ? SPRING : 'cubic-bezier(.3, 1.3, .5, 1)';
  const fxEl = () => document.getElementById('fx') || document.body;
  const tourOn = () => { try { return typeof tour !== 'undefined' && tour.i >= 0; } catch { return false; } };

  // ---------------- home ambience: soft colour blobs drifting on one tiny canvas, scaled up to fill the screen ----------------
  // Redrawn about 12 times a second (a blob moves a pixel or so between frames) and only while the home screen shows: one
  // small canvas and one screen-sized layer, so a phone's GPU barely notices. Reduced motion: drawn once and left still.
  const amb = Object.assign(document.createElement('div'), { className: 'mu-amb' });
  amb.setAttribute('aria-hidden', 'true');
  const cv = document.createElement('canvas'), g2 = cv.getContext('2d', { alpha: false });
  const motes = Object.assign(document.createElement('div'), { className: 'mu-motes' });
  motes.innerHTML = Array.from({ length: 14 }, (_, i) => `<i style="--mu-x:${rnd(3, 96).toFixed(1)}%;--mu-y:${rnd(3, 96).toFixed(1)}%;--mu-s:${rnd(9, 17).toFixed(0)}px;--mu-t:${rnd(5, 9.5).toFixed(2)}s;--mu-dl:${(-rnd(0, 9)).toFixed(2)}s;--mu-o:${rnd(0.45, 0.85).toFixed(2)};--mu-c:var(${['--gold', '--glow', '--accent'][i % 3]})"></i>`).join('');
  amb.append(cv, motes);
  document.body.insertBefore(amb, $app);
  // [x, y (0-1 across the screen), radius, rgb, alpha]
  const BLOBS = {
    light: [[0.12, 0.08, 0.36, '229,83,93', 0.2], [0.94, 0.5, 0.33, '63,203,226', 0.2], [0.06, 0.88, 0.37, '173,152,245', 0.2], [0.86, 0.04, 0.29, '242,181,30', 0.2]],
    dark: [[0.12, 0.08, 0.36, '242,115,124', 0.17], [0.94, 0.5, 0.33, '63,203,226', 0.12], [0.06, 0.88, 0.37, '132,100,240', 0.22], [0.86, 0.04, 0.29, '242,181,30', 0.09]],
  };
  let base = '#e8ecf2', ambT = 0;
  function sizeAmb() {
    const vw = innerWidth >= 900 ? innerWidth : Math.min(innerWidth, 480);
    cv.width = 96; cv.height = Math.max(40, Math.min(300, Math.round(96 * (innerHeight || 800) / (vw || 400))));
    base = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || base;
  }
  function drawAmb(t) { // t: seconds; each blob wanders on its own slow loop (40 to 70 s) and breathes a little
    const W = cv.width, H = cv.height, R = Math.sqrt(W * H) * 1.4;
    g2.fillStyle = base; g2.fillRect(0, 0, W, H);
    BLOBS[document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'].forEach(([x, y, r, rgb, a], i) => {
      const p = t * 6.283 / (40 + i * 10), cx = (x + 0.08 * Math.sin(p + i * 1.7)) * W, cy = (y + 0.06 * Math.sin(p * 0.8 + i * 2.3)) * H, rr = r * R * (1 + 0.1 * Math.sin(p * 1.3 + i));
      const gr = g2.createRadialGradient(cx, cy, 0, cx, cy, rr);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(0.45, `rgba(${rgb},${a * 0.55})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g2.fillStyle = gr; g2.fillRect(0, 0, W, H);
    });
  }
  function ambLoop() {
    clearTimeout(ambT); ambT = 0;
    if (!amb.classList.contains('on') || document.hidden) return; // stops off the home screen and in the background
    drawAmb(now() / 1000);
    if (!still()) ambT = setTimeout(ambLoop, 83);
  }
  sizeAmb(); drawAmb(now() / 1000);
  document.addEventListener('visibilitychange', ambLoop);
  // A theme switch swaps every colour at once: no 0.2s shadow fades from the old colours (button and tile transitions) on the way.
  new MutationObserver(() => { const r = document.documentElement; sizeAmb(); drawAmb(now() / 1000); r.classList.add('mu-notrans'); requestAnimationFrame(() => requestAnimationFrame(() => r.classList.remove('mu-notrans'))); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // ---------------- hero: parallax (pointer on PC, tilt on phones), embers, glints ----------------
  const EMBERS = Array.from({ length: 18 }, (_, i) => {
    const x = i % 3 === 0 ? rnd(1, 26) : i % 3 === 1 ? rnd(74, 99) : rnd(8, 92); // mostly over the flames at the sides of the art
    return `<i class="mu-ember" style="--mu-x:${x.toFixed(1)}%;--mu-t:${rnd(4.2, 7.8).toFixed(2)}s;--mu-dl:${(-rnd(0, 8)).toFixed(2)}s;--mu-ex:${rnd(-30, 30).toFixed(0)}px;--mu-h:${rnd(120, 260).toFixed(0)}px;--mu-s:${rnd(2.2, 4).toFixed(1)}px"></i>`;
  }).join('');
  let hero = null, tx = 0, ty = 0, parQ = false;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('mu-off', !e.isIntersecting))) : null;
  const setPar = () => { if (hero?.isConnected) { hero.style.setProperty('--mu-px', tx.toFixed(3)); hero.style.setProperty('--mu-py', ty.toFixed(3)); } };
  const aim = (x, y) => { tx = Math.max(-1, Math.min(1, x)); ty = Math.max(-1, Math.min(1, y)); if (!parQ) { parQ = true; requestAnimationFrame(() => { parQ = false; setPar(); }); } };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && ui.view === 'home' && !still()) aim(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); }, { passive: true });
  document.addEventListener('mouseout', e => { if (!e.relatedTarget && ui.view === 'home') aim(0, 0); });
  // Phones: the tilt, against a resting angle that slowly follows the hand (iOS asks permission for this, so it sits out there).
  let tiltOn = false, rest = null;
  const tilt = e => {
    if (e.beta == null || still()) return;
    const turned = Math.abs(screen.orientation?.angle || 0) === 90, side = turned ? e.beta : e.gamma, fwd = turned ? -(e.gamma || 0) : e.beta;
    rest = rest == null ? fwd : rest + (fwd - rest) * 0.02;
    aim((side || 0) / 24, (fwd - rest) / 24);
  };
  const canTilt = matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window && typeof DeviceOrientationEvent.requestPermission !== 'function';
  const syncTilt = on => { if (!canTilt || on === tiltOn) return; tiltOn = on; rest = null; if (on) addEventListener('deviceorientation', tilt); else { removeEventListener('deviceorientation', tilt); aim(0, 0); } };

  function decorateHome() {
    const h = $app.querySelector(':scope > .hero');
    hero = h;
    if (h) {
      h.classList.add('mu-hero');
      h.insertAdjacentHTML('afterbegin', `<div class="mu-hero-fx" aria-hidden="true"><div class="mu-hero-bg"></div>${still() ? '' : `<div class="mu-embers">${EMBERS}</div>`}</div>`);
      if (!still()) h.querySelectorAll('.fan > .card > .frame').forEach((f, i) => f.insertAdjacentHTML('beforeend', `<i class="mu-glint" style="--mu-gi:${i}"></i>`));
      setPar();
      if (io) { io.disconnect(); io.observe(h); }
    }
    const img = $app.querySelector(':scope > .logo > img');
    if (img) {
      const wrap = Object.assign(document.createElement('span'), { className: 'mu-logo' });
      img.replaceWith(wrap); wrap.append(img);
      if (!still()) wrap.insertAdjacentHTML('beforeend', '<i class="mu-sheen" aria-hidden="true"></i>');
    }
  }

  // ---------------- view entrances ----------------
  let prevView = null, enterAt = -1e9, barWas = false, barIn = false, enterT, full = false, homeSeen = false;
  const NO_RISE = '.acct, .tabbar, .toast, .dim, .sheet, .viewer, .tour, .coach, .cloud-ask, .pb-cele-wrap, .so-dim, .so-sheet, script, style, [class^="mu-"], [class*=" mu-"]';
  function applyEnter(view) {
    const t = now() - enterAt, on = t < ENTER_MS;
    $app.classList.toggle('mu-enter', on);
    $app.classList.toggle('mu-bar-in', on && barIn);
    $app.classList.toggle('mu-full', on && full);
    clearTimeout(enterT);
    if (!on) { $app.style.removeProperty('--mu-el'); return; }
    enterT = setTimeout(() => { if (now() - enterAt >= ENTER_MS) $app.classList.remove('mu-enter', 'mu-bar-in', 'mu-full'); }, ENTER_MS - t + 30); // all finished by then: no visible change
    $app.style.setProperty('--mu-el', `${Math.round(t)}ms`);
    let k = 0;
    for (const el of $app.children) {
      if (el.matches(NO_RISE) || (view === 'home' && el.matches('.logo, .hero, .tiles')) || el.querySelector('.dim, .sheet, .viewer')) continue; // (a moving parent would carry its overlays with it)
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'absolute' || cs.display === 'none' || cs.animationName !== 'none') continue; // overlays, and anything that animates itself
      el.classList.add('mu-rise'); el.style.setProperty('--mu-k', Math.min(k++, 6));
    }
  }
  // Leaving the title screen: play the entrance again as it fades.
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest?.('.title-screen') || still() || SKIP.has(ui.view)) return;
    setTimeout(() => { enterAt = now(); full = true; barIn = !!$app.querySelector(':scope > .tabbar'); $app.classList.remove('mu-enter', 'mu-bar-in', 'mu-full'); void $app.offsetWidth; applyEnter(ui.view); }, 40);
  }, true);

  // ---------------- tab bar: one pressed groove that glides between tabs ----------------
  let tabWas = null; // { key, x } of the last active tab
  function placeTab(bar, ind, animate) {
    const on = bar.querySelector(':scope > .on');
    if (!on) { ind.hidden = true; tabWas = null; return; }
    ind.hidden = false;
    const key = on.dataset.to || on.dataset.act || on.getAttribute('aria-label'), x = on.offsetLeft, y = on.offsetTop;
    Object.assign(ind.style, { width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: `translate(${x}px, ${y}px)` });
    if (animate && !still()) {
      if (tabWas && tabWas.key !== key) {
        const mid = (tabWas.x + x) / 2, path = [{ transform: `translate(${tabWas.x}px, ${y}px)` }, { transform: `translate(${mid}px, ${y}px) scaleX(1.18)`, offset: 0.45 }, { transform: `translate(${x}px, ${y}px)` }];
        try { ind.animate(path, { duration: 560, easing: EASE }); } catch { ind.animate(path, { duration: 480, easing: 'cubic-bezier(.3, 1.3, .5, 1)' }); }
        on.classList.add('mu-pop');
      } else if (!tabWas) ind.classList.add('mu-ind-in');
    }
    tabWas = { key, x };
  }
  function syncTabs() {
    const bar = $app.querySelector(':scope > .tabbar');
    if (!bar) { tabWas = null; return; }
    const ind = Object.assign(document.createElement('i'), { className: 'mu-tab-ind' });
    ind.setAttribute('aria-hidden', 'true');
    bar.classList.add('mu-tabs'); bar.prepend(ind);
    placeTab(bar, ind, true);
  }
  let resizeT;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => {
    const bar = $app.querySelector(':scope > .tabbar'), ind = bar?.querySelector(':scope > .mu-tab-ind');
    if (ind) placeTab(bar, ind, false);
    sizeAmb(); drawAmb(now() / 1000);
  }, 120); });

  // ---------------- sheets: the closed sheet slides away from a ghost copy (the real one is already gone) ----------------
  function grabSheet(view0) {
    if (still() || !view0 || SKIP.has(view0) || ui.view !== view0) return null;
    const s = $app.querySelector(':scope > .sheet');
    const d = s && $app.querySelector(':scope > .dim');
    return s && { s, d, ar: $app.getBoundingClientRect(), sr: s.getBoundingClientRect(), dr: d?.getBoundingClientRect(), dfix: !!d && getComputedStyle(d).position === 'fixed', st: s.scrollTop };
  }
  function ghostOut(view, o) {
    const g = Object.assign(document.createElement('div'), { className: 'mu-ghost app' });
    g.dataset.view = view; g.setAttribute('aria-hidden', 'true'); g.inert = true;
    Object.assign(g.style, { left: `${o.ar.left}px`, top: `${o.ar.top}px`, width: `${o.ar.width}px`, height: `${o.ar.height}px` });
    // each piece goes back exactly where it was on screen (the ghost is the app's box, so the sheet's own layout rules still apply)
    const put = (el, r) => { el.classList.remove('enter'); el.classList.add('mu-leave');
      Object.assign(el.style, { position: 'absolute', left: `${r.left - o.ar.left}px`, top: `${r.top - o.ar.top}px`, right: 'auto', bottom: 'auto', width: `${r.width}px`, height: `${r.height}px`, maxHeight: 'none', margin: '0', transform: 'none' });
      g.append(el); };
    if (o.d) { put(o.d, o.dr); Object.assign(o.d.style, { position: o.dfix ? 'fixed' : 'absolute', inset: '0', width: 'auto', height: 'auto' }); } // the veil covers what it covered: the screen or the app
    const s = o.s; put(s, o.sr);
    g.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
    document.body.append(g);
    s.scrollTop = o.st;
    const done = () => g.remove();
    s.addEventListener('animationend', e => { if (e.target === s) done(); }); setTimeout(done, 2000); // (a hidden tab holds animations: the timer is the safety net)
  }

  // ---------------- toasts: fade out just before app.js removes them ----------------
  let toastOut = Infinity, toastMsg = null, toastT;
  function syncToast() { // only the toast() message (battles also put their status line in a .toast)
    const t = ui.view !== 'game' && ui.toast === toastMsg && $app.querySelector(':scope > .toast:not(.wait)'), late = now() - toastOut;
    if (!t || t.textContent !== toastMsg || still() || late < 0) return;
    t.classList.add(late >= 240 ? 'mu-gone' : 'mu-out');
  }
  if (typeof toast === 'function') {
    const toastNoMotion = toast;
    toast = function (msg) {
      const r = toastNoMotion.apply(this, arguments);
      toastMsg = msg; toastOut = now() + 2540; clearTimeout(toastT); toastT = setTimeout(syncToast, 2550);
      return r;
    };
  }

  // ---------------- coins: bump, flip, a +/- chip and sparks; counts again if it changed while the corner was hidden ----------------
  let coinSeen = typeof coins === 'number' ? coins : null, coinFx = null, chip = null;
  function countFrom(from) {
    const to = coins, t0 = now(), dur = Math.min(1500, 600 + Math.log10(Math.abs(to - from) + 1) * 220);
    const put = v => { shown = v; document.querySelectorAll('.coin-bar b').forEach(b => { b.textContent = fmt(v); }); };
    put(from);
    const step = () => {
      if (coins !== to) return; // a new change: economy.js counts from here
      const k = Math.min(1, (now() - t0) / dur);
      put(Math.round(from + (to - from) * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function celebrate(bar, d) {
    coinFx = { cls: d > 0 ? 'mu-gain' : 'mu-spend', at: now() };
    bar.classList.add(coinFx.cls);
    if (typeof shown === 'number' && shown === coins) countFrom(coins - d); // caught up off screen (a battle's reward): count it here
    const r = bar.getBoundingClientRect(), fx = fxEl();
    const sum = chip && now() - chip.at < 700 && Math.sign(chip.sum) === Math.sign(d) ? chip.sum + d : d;
    chip?.el.remove();
    const el = Object.assign(document.createElement('b'), { className: `mu-delta${d < 0 ? ' spend' : ''}`, textContent: `${sum > 0 ? '+' : '−'}${fmt(Math.abs(sum))}` });
    el.style.left = `${r.left + r.width / 2}px`; el.style.top = `${r.bottom + 8}px`;
    fx.append(el); chip = { el, sum, at: now() };
    const gone = () => { el.remove(); if (chip?.el === el) chip = null; };
    el.addEventListener('animationend', gone, { once: true }); setTimeout(gone, 4000);
    if (d > 0) {
      const c = bar.querySelector('.coin')?.getBoundingClientRect() || r, cx = c.left + c.width / 2, cy = c.top + c.height / 2;
      for (let i = 0; i < 8; i++) {
        const s = Object.assign(document.createElement('i'), { className: 'mu-spark' });
        s.style.cssText = `left:${cx}px;top:${cy}px;--mu-a:${(i * 45 + rnd(-14, 14)).toFixed(0)}deg;--mu-r:${rnd(20, 36).toFixed(0)}px;--mu-dl:${(i % 3) * 40}ms`;
        fx.append(s); s.addEventListener('animationend', () => s.remove(), { once: true }); setTimeout(() => s.remove(), 3000);
      }
    }
  }
  function syncCoins() {
    if (typeof coins !== 'number') return;
    const bar = $app.querySelector('.acct .coin-bar');
    if (coinSeen === null) coinSeen = coins;
    if (!bar) return; // the corner is hidden in battles: catch up when it's back
    if (coins !== coinSeen) { const d = coins - coinSeen; coinSeen = coins; if (!still()) celebrate(bar, d); return; }
    const t = coinFx && now() - coinFx.at;
    if (t != null && t < 1000) { bar.style.setProperty('--mu-cel', `${Math.round(t)}ms`); bar.classList.add(coinFx.cls); } // re-rendered mid-bump: carry on
  }

  // ---------------- dark mode: the new theme spreads from the toggle in a circle ----------------
  document.addEventListener('click', e => {
    const b = e.target.closest?.('.theme-btn');
    if (!b || still() || !document.startViewTransition || typeof syncTheme !== 'function') return;
    e.stopImmediatePropagation();
    const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const root = document.documentElement;
    root.classList.add('mu-theme-vt');
    // the same three steps as the toggle in js/audio.js, run inside the transition
    const vt = document.startViewTransition(() => { const t = root.dataset.theme === 'dark' ? 'light' : 'dark'; root.dataset.theme = t; store.set('theme', t); syncTheme(); });
    vt.ready.then(() => root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(.5, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
    vt.finished.catch(() => {}).finally(() => root.classList.remove('mu-theme-vt'));
  }, true);

  // ---------------- the render hook ----------------
  const renderNoMotion = render;
  render = function () {
    const view0 = prevView;
    let old = null;
    try { old = grabSheet(view0); } catch { /* decoration only */ }
    renderNoMotion();
    try {
      const view = ui.view, bar = !!$app.querySelector(':scope > .tabbar');
      prevView = view;
      if (view !== view0) {
        barIn = bar && !barWas; enterAt = SKIP.has(view) || tourOn() ? -1e9 : now();
        full = view === 'home' && (!homeSeen || !view0 || SKIP.has(view0)); // the big home entrance: first visit, or back from a battle or pack
        if (view === 'home') homeSeen = true;
      }
      barWas = bar;
      const home = view === 'home';
      if (home !== amb.classList.contains('on')) { amb.classList.toggle('on', home); ambLoop(); }
      $app.classList.toggle('mu-clear', home);
      syncTilt(home && !still());
      if (home) decorateHome(); else hero = null;
      applyEnter(view);
      syncTabs();
      if (old && !$app.querySelector(':scope > .sheet')) ghostOut(view, old);
      syncToast();
      syncCoins();
    } catch (err) { console.warn('motion-ui:', err); }
  };
  render();
})();
