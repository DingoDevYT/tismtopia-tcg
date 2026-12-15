// Card motion outside battle: the collection, the Decks list, the deck editor and builder, and the card viewer / zoom.
// Styles live in css/motion-cards.css. Nothing here changes rules or saves: it wraps render() and a few ACTS and animates what they draw.
//  - grids: when a filter, sort, search or deck changes, cards still on screen glide to their new spots and newcomers ripple in (FLIP);
//  - the collection's segmented filter chips slide their highlight; other filter chips press in;
//  - the viewer / zoom card grows out of the card you tapped and flies back into it on Close;
//  - builder +/-: the card arcs into the deck count (and back out), the count and bar ease and shimmer, 40/40 gets its moment;
//  - the pointer tilt (js/app.js) reaches the pre-built deck pages and the deck editor's Captain.
// Every one-shot starts here, after a render, so re-renders never replay them. Reduced motion (calm, js/app.js) keeps plain fades.
(() => {
  const VIEWS = ['collection', 'deck', 'build', 'decks', 'pb'];
  const layer = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'mc-layer' }));
  const now = () => performance.now();
  const EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const onScreen = r => r.width > 0 && r.bottom > -40 && r.top < innerHeight + 40 && r.right > -40 && r.left < innerWidth + 40;
  // A card's untilted size, centred where it shows (a tilted card's bounding box is a little bigger than the card).
  const box = el => { const r = el.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: el.offsetWidth || r.width, h: el.offsetHeight || r.height, r }; };
  const css = (el, k) => getComputedStyle(el).getPropertyValue(k).trim();

  // A copy of a card in the layer, standing in for it while it travels. Image handlers are dropped (no second tone() or rainbowize()).
  function ghostOf(card, b) {
    const g = document.createElement('div'), c = card.cloneNode(true);
    g.className = 'mc-ghost';
    Object.assign(g.style, { left: `${b.cx - b.w / 2}px`, top: `${b.cy - b.h / 2}px`, width: `${b.w}px`, height: `${b.h}px` });
    c.classList.remove('enter', 'held', 'mc-glint', 'picked'); // the viewer's chosen-copy ring comes on as it lands, not mid-air
    for (const a of ['data-act', 'tabindex', 'role']) c.removeAttribute(a);
    c.style.setProperty('--cw', `${b.w}px`);
    c.querySelectorAll('img').forEach(i => { i.removeAttribute('onload'); i.removeAttribute('onerror'); });
    g.append(c); layer.append(g);
    return g;
  }
  // A light sweeping once across a card (foil cards catch it on their foil layer, others across the whole face).
  function glint(card, delay = 0) {
    if (calm || !card) return;
    card.style.setProperty('--mc-gd', `${Math.round(delay)}ms`);
    card.classList.remove('mc-glint'); card.classList.add('mc-glint');
  }
  document.fonts?.load('400 38px Yellowtail').catch(() => {}); // the 40/40 line is often its first use on a screen
  const blocker = () => { const b = Object.assign(document.createElement('div'), { className: 'mc-catch' }); layer.append(b); return b; };

  // ---------------- grids: FLIP the cards that stay, ripple in the newcomers ----------------
  const GRIDS = {
    collection: { items: '.coll-grid > .cell', sig: () => JSON.stringify(ui.coll || {}) + (ui.coll?.own === 'favs' ? [...favs].join() : '') },
    build: { items: '.app[data-view="build"] .grid > .cell', sig: () => `${ui.filter}|${ui.deckId}` },
    deck: { items: '.app[data-view="deck"] .grid > .cell', sig: () => ui.deckId },
    decks: { items: '.pb-list > .pb-row', sig: () => ui.pbF || 'all' },
    pb: { items: '.pb-grid > .cell', sig: () => `${ui.pb}|${ui.pbList || 'all'}` },
  };
  const keyOf = el => el.dataset.id || el.querySelector('.card[data-id]')?.dataset.id || '';
  const sigs = {};
  let lastColl = '', lastQ = '';
  function snapGrid(g) {
    const m = new Map();
    for (const el of $app.querySelectorAll(g.items)) { const r = el.getBoundingClientRect(), k = keyOf(el); if (k && !m.has(k) && onScreen(r)) m.set(k, r); }
    return m;
  }
  // typing in the collection search: quick fades and glides only, no wave on every key
  function playGrid(g, before, quick) {
    const els = [...$app.querySelectorAll(g.items)], rs = els.map(el => el.getBoundingClientRect()), enter = [], moves = [], seen = new Set();
    els.forEach((el, i) => {
      const r = rs[i], k = keyOf(el); if (!onScreen(r)) return;
      const o = !seen.has(k) && before.get(k); seen.add(k);
      if (o) { const dx = o.left - r.left, dy = o.top - r.top; if (Math.abs(dx) + Math.abs(dy) > 1) moves.push([el, dx, dy]); } else enter.push([el, r]);
    });
    if (calm) { enter.forEach(([el]) => el.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' })); return; }
    for (const [el, dx, dy] of moves) el.animate({ transform: [`translate(${dx}px, ${dy}px)`, 'translate(0, 0)'] }, { duration: quick ? 300 : 520, easing: 'cubic-bezier(.25, .85, .25, 1)' });
    if (quick) { enter.forEach(([el]) => el.animate({ opacity: [0, 1], transform: ['scale(.96)', 'scale(1)'] }, { duration: 240, easing: 'ease-out' })); return; }
    if (!enter.length) return;
    // a diagonal wave from the top left of what's on screen; it waits a beat when other cards are still moving out of the way
    const top = Math.min(...enter.map(([, r]) => r.top)), left = Math.min(...enter.map(([, r]) => r.left)), h = enter[0][1].height + 12, w = enter[0][1].width + 12, lag = moves.length ? 110 : 0;
    for (const [el, r] of enter) {
      const d = lag + Math.min(480, ((r.top - top) / h * 1.5 + (r.left - left) / w) * 42);
      el.animate([{ opacity: 0, transform: 'translateY(22px) scale(.92)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 520, delay: d, easing: 'cubic-bezier(.2, .9, .3, 1.12)', fill: 'backwards' });
      const foil = el.querySelector('.card.holo'); if (foil) glint(foil, d + 260);
    }
  }

  // ---------------- filter chips ----------------
  // Collection: one highlight per segmented row slides from the old choice to the new one. Elsewhere: the chip you tapped presses in.
  const snapChips = () => [...$app.querySelectorAll('.coll-tools .chips')].map(row => { const on = row.querySelector('.chip.on'); return on && { k: on.dataset.k, v: on.dataset.v, r: on.getBoundingClientRect() }; });
  function playChips(before) {
    $app.querySelectorAll('.coll-tools .chips').forEach((row, i) => {
      const b = before[i], on = row.querySelector('.chip.on'); if (!b || !on || on.dataset.k !== b.k || on.dataset.v === b.v) return;
      const r = on.getBoundingClientRect(), rr = row.getBoundingClientRect(); if (!r.width || !b.r.width) return; // filters folded away (phones)
      [...row.children].find(c => c.dataset.v === b.v)?.classList.add('mc-unslide');
      if (calm) return;
      const t = document.createElement('i'); t.className = 'mc-thumb';
      Object.assign(t.style, { left: `${r.left - rr.left - row.clientLeft}px`, top: `${r.top - rr.top - row.clientTop}px`, width: `${r.width}px`, height: `${r.height}px` });
      row.prepend(t); on.classList.add('mc-sliding');
      const dx = (b.r.left + b.r.width / 2) - (r.left + r.width / 2);
      t.animate({ transform: [`translateX(${dx}px) scaleX(${b.r.width / r.width})`, 'translateX(0) scaleX(1)'] }, { duration: 380, easing: 'cubic-bezier(.3, 1.25, .45, 1)' })
        .onfinish = () => { t.remove(); on.classList.remove('mc-sliding'); };
    });
  }
  let chipTap = null;

  // ---------------- viewer / zoom: the card grows out of the one you tapped, and goes back on Close ----------------
  let src = null, fly = null, closing = false, wasV = false, wasZ = false, vKey = '', lastSrc = null;
  const vDest = () => $app.querySelector('.viewer .viewer-card .stack.picked > .card.picked') || $app.querySelector('.viewer .viewer-card > .card');
  const zDest = () => (ui.view !== 'game' ? $app.querySelector('.dim > .card.zoom') : null);
  const sources = (act, id) => [...$app.querySelectorAll(`[data-act="${act}"]`)].filter(x => x.dataset.id === id && !x.closest('.viewer, .dim, .sheet'));
  document.addEventListener('click', e => {
    const el = e.target.closest?.('[data-act]'); if (!el || !$app.contains(el)) return;
    const act = el.dataset.act;
    if ((act === 'view-card' || act === 'zoom') && VIEWS.includes(ui.view) && el.classList.contains('card') && !el.closest('.viewer, .dim, .sheet')) {
      src = { act, id: el.dataset.id, i: sources(act, el.dataset.id).indexOf(el), b: box(el), t: now() };
    }
    if (el.classList.contains('chip') && el.dataset.f !== undefined) chipTap = { act, f: el.dataset.f };
    if (act === 'fav') favTap = el.dataset.id;
  }, true);
  let favTap = null;
  // The ★ you just toggled springs (and its glow blooms when it turns on).
  function popFav(id) {
    if (calm) return;
    $app.querySelectorAll('.fav[data-act="fav"]').forEach(f => { if (f.dataset.id !== id) return;
      f.animate({ transform: f.classList.contains('on') ? ['scale(.4) rotate(-40deg)', 'scale(1.45) rotate(8deg)', 'scale(1) rotate(0deg)'] : ['scale(.75)', 'scale(1)'] }, { duration: 480, easing: 'cubic-bezier(.2, 1.3, .4, 1)' }); });
  }

  function openFx(s, dest, kind) {
    const host = dest.closest('.viewer, .dim'), S = sources(s.act, s.id)[s.i];
    lastSrc = { act: s.act, id: s.id, i: s.i };
    if (calm) { host?.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' }); return; }
    const d = box(dest), g = ghostOf(dest, d), dx = s.b.cx - d.cx, dy = s.b.cy - d.cy, k = s.b.w / d.w;
    fly = { kind, g, act: s.act, id: s.id, i: s.i, host, t0: now() };
    hideFly();
    const tf = (x, y, sc, rx) => `perspective(1100px) translate(${x}px, ${y}px) scale(${sc}) rotateX(${rx}deg)`;
    const a = g.animate([{ transform: tf(dx, dy, k, 0) }, { transform: tf(dx * .05, dy * .05 - 12, 1.035, 7), offset: .66 }, { transform: tf(0, 0, 1, 0) }],
      { duration: 600, easing: 'cubic-bezier(.3, .7, .2, 1)' });
    fly.a = a;
    a.onfinish = () => landFly();
    g.firstChild.animate([{ transform: 'perspective(900px) rotateX(0deg) rotateY(0deg)', offset: 0 }], { duration: 600, easing: EASE }); // flat like the grid card, easing into the viewer's sway
    hostIn(host, kind, 0);
  }
  // Around the card: the backdrop fades in, the info panel and the other copies rise after it (picked up where they were if a re-render lands mid-way).
  function hostIn(host, kind, at) {
    const run = (el, k, o) => { const x = el.animate(k, { easing: EASE, fill: 'backwards', ...o }); x.currentTime = at; };
    if (kind === 'v') {
      host.querySelectorAll(':scope > .viewer-bg').forEach(b => run(b, { opacity: [0, 1] }, { duration: 320 }));
      host.querySelectorAll(':scope > .viewer-info').forEach(b => run(b, [{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 460, delay: 180 }));
      host.querySelectorAll('.viewer-card.copies .stack:not(.picked)').forEach((st, j) => run(st, [{ opacity: 0, transform: 'translateY(18px) scale(.94)' }, { opacity: css(st, 'opacity') || 1, transform: 'translateY(0) scale(1)' }], { duration: 420, delay: 300 + j * 60 }));
    } else host.querySelectorAll(':scope > .row2, :scope > .btn').forEach((b, j) => run(b, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 380, delay: 220 + j * 50 }));
  }
  // While a ghost flies, the real card waits hidden (and so does the grid card it left), even across re-renders.
  // (In the viewer's row of copies the whole stack waits: its other copies fan out from behind once the card has landed.)
  const destOf = kind => { const d = kind === 'v' ? vDest() : zDest(); return d?.closest('.stack') || d; };
  function hideFly() {
    if (!fly) return;
    const d = destOf(fly.kind), host = d?.closest('.viewer, .dim');
    d?.classList.add('mc-hide');
    sources(fly.act, fly.id)[fly.i]?.classList.add('mc-gone');
    if (host && host !== fly.host) { fly.host = host; hostIn(host, fly.kind, now() - fly.t0); }
  }
  function landFly() {
    if (!fly) return;
    const f = fly; fly = null; f.g.remove();
    $app.querySelectorAll('.mc-hide, .mc-gone').forEach(el => el.classList.remove('mc-hide', 'mc-gone'));
    const d = f.kind === 'v' ? vDest() : zDest(), st = d?.closest('.stack');
    glint(d, 40);
    if (st && !calm) {
      st.querySelectorAll(':scope > .card.behind').forEach((b, k) => b.animate({ transform: ['translate(0px, 0px)', css(b, 'transform')] }, { duration: 380, delay: k * 50, easing: 'cubic-bezier(.2, 1.2, .4, 1)', fill: 'backwards' }));
      st.querySelector(':scope > .stack-n')?.animate({ opacity: [0, 1], scale: ['.6', '1'] }, { duration: 320, delay: 120, easing: 'cubic-bezier(.2, 1.5, .4, 1)', fill: 'backwards' });
    }
  }
  const settleFly = () => { if (fly) { fly.a?.cancel(); landFly(); } };

  function closeFx(kind, done) {
    settleFly();
    const dest = kind === 'v' ? vDest() : zDest(), host = dest?.closest('.viewer, .dim');
    if (!dest || !host) return false;
    if (calm) { closing = true; let over = false; const finish = () => { if (!over) { over = true; closing = false; done(); } };
      host.animate({ opacity: [1, 0] }, { duration: 160, easing: 'ease-in', fill: 'forwards' }).onfinish = finish; setTimeout(finish, 600); return true; }
    const id = kind === 'v' ? ui.viewer.id : ui.zoom.id, act = kind === 'v' ? 'view-card' : 'zoom';
    const T = (lastSrc?.id === id && lastSrc.act === act ? sources(act, id)[lastSrc.i] : null) || sources(act, id)[0], tb = T && box(T);
    const d = box(dest), g = ghostOf(dest, d), c = g.firstChild, catcher = blocker();
    closing = true; dest.classList.add('mc-hide');
    c.animate({ transform: [css(dest, 'transform') || 'none', 'perspective(900px) rotateX(0deg) rotateY(0deg)'] }, { duration: 300, easing: EASE, fill: 'forwards' });
    host.animate({ opacity: [1, 0] }, { duration: 280, easing: 'ease-in', fill: 'forwards' });
    const home = tb && onScreen(tb.r), i = T ? sources(act, id).indexOf(T) : 0;
    if (home) T.classList.add('mc-gone');
    const a = home ? g.animate({ transform: ['translate(0px, 0px) scale(1)', `translate(${tb.cx - d.cx}px, ${tb.cy - d.cy}px) scale(${tb.w / d.w})`] }, { duration: 440, easing: 'cubic-bezier(.55, 0, .2, 1)', fill: 'forwards' })
      : g.animate({ opacity: [1, 0], transform: ['scale(1)', 'scale(.88)'] }, { duration: 260, easing: 'ease-in', fill: 'forwards' });
    let over = false;
    const finish = () => { // also on a timer, so a stalled animation can never leave the screen blocked
      if (over) return; over = true;
      try { done(); } finally { closing = false; catcher.remove(); g.remove(); }
      const back = sources(act, id)[Math.max(0, i)];
      if (home && back && !calm) back.animate({ scale: ['1.06', '1'] }, { duration: 420, easing: 'cubic-bezier(.2, 1.4, .4, 1)' });
    };
    a.onfinish = finish; setTimeout(finish, 1200);
    return true;
  }
  const actCloseV = ACTS['close-viewer'];
  ACTS['close-viewer'] = d => {
    if (closing) return false;
    if (!VIEWS.includes(ui.view) || !ui.viewer || ui.viewer.shop) return actCloseV(d);
    return closeFx('v', () => { actCloseV(d); render(); }) ? false : actCloseV(d);
  };
  const actClose = ACTS.close;
  ACTS.close = d => {
    if (closing) return false;
    if (!(ui.zoom?.id && !ui.sheet && VIEWS.includes(ui.view))) return actClose(d);
    return closeFx('z', () => { actClose(d); render(); }) ? false : actClose(d);
  };

  // ---------------- deck builder: + and − ----------------
  // The count shows what has landed: cards still in the air aren't counted yet. disp = the number on screen; gen = one visit to the builder.
  let inAir = 0, disp = null, queue = [], queued = false, gen = 0;
  const real = () => count(deck());
  const shownCount = () => Math.max(0, real() - inAir);
  const barEls = () => { const bar = ui.view === 'build' && $app.querySelector('.app[data-view="build"] > .bar'); return bar && { bar, b: bar.querySelector(':scope > b'), i: bar.querySelector('.progress > i') }; };
  const pct = v => `${Math.min(100, (100 * v) / DECK_SIZE)}%`;
  function writeBar(v) {
    const e = barEls(); if (!e) return; disp = v;
    if (e.b) e.b.textContent = `${v}/${DECK_SIZE}`;
    if (e.i) e.i.style.width = pct(v);
    e.bar.classList.toggle('mc-full', v >= DECK_SIZE);
  }
  function easeBar(from, to) {
    const e = barEls(); if (!e?.i) return;
    writeBar(to);
    if (calm) return;
    if (to > 0 && from !== to) e.i.animate({ transform: [`scaleX(${Math.max(0, from) / to})`, 'scaleX(1)'] }, { duration: 560, easing: 'cubic-bezier(.2, .9, .3, 1)' });
    e.i.animate({ transform: ['translateX(-100%)', 'translateX(100%)'] }, { duration: 720, delay: 60, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::after' });
    e.b?.animate({ transform: [`scale(${to > from ? 1.32 : .82})`, 'scale(1)'] }, { duration: 420, easing: 'cubic-bezier(.2, 1.5, .4, 1)' });
  }
  const pileCard = id => [...$app.querySelectorAll('.app[data-view="build"] .grid > .cell [data-act="zoom"]')].find(x => x.dataset.id === id);
  const stepSpan = id => [...$app.querySelectorAll('.app[data-view="build"] [data-act="step"]')].find(x => x.dataset.id === id)?.parentElement.querySelector('span');

  const actStep = ACTS.step;
  ACTS.step = d => {
    const n0 = real(), from = disp ?? shownCount(), full = n0 >= DECK_SIZE;
    const r = actStep(d);
    const n1 = real(), building = ui.view === 'build';
    if (building && n1 > n0 && !calm) { inAir += n1 - n0; fx({ k: 'add', id: d.id, gen }); }
    else if (building && n1 !== n0) fx({ k: 'plain', id: d.id, from });
    else if (building && Number(d.d) > 0 && !calm) fx({ k: 'deny', id: d.id, full });
    return r;
  };
  // After the click has finished rendering (a blocked step renders twice: toast, then the click), before the next paint.
  function fx(f) { queue.push(f); if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; const q = queue; queue = []; q.forEach(run); }); } }
  function run(f) {
    if (f.k === 'deny') {
      const el = f.full ? barEls()?.b : [...$app.querySelectorAll('[data-act="step"][data-d="1"]')].find(x => x.dataset.id === f.id);
      el?.animate({ transform: ['translateX(0)', 'translateX(-6px)', 'translateX(5px)', 'translateX(-3px)', 'translateX(2px)', 'translateX(0)'] }, { duration: 380, easing: 'ease-out' });
      return;
    }
    const card = pileCard(f.id), e = barEls(), to = shownCount();
    if (!calm) stepSpan(f.id)?.animate({ transform: ['scale(1.35)', 'scale(1)'] }, { duration: 380, easing: 'cubic-bezier(.2, 1.5, .4, 1)' });
    if (f.k === 'plain') { // a card taken out (it leaves the count, then flies home), or any change with reduced motion
      easeBar(f.from, to);
      if (to >= DECK_SIZE && f.from < DECK_SIZE) complete();
      if (to < f.from && card && e?.b && !calm) arc(card, e.b, false).addEventListener('finish', () => pileCard(f.id)?.animate({ scale: ['1.05', '1'] }, { duration: 380, easing: 'cubic-bezier(.2, 1.4, .4, 1)' }));
      return;
    }
    if (!card || !e?.b) return land(f);
    card.animate({ scale: ['.95', '1'] }, { duration: 360, easing: 'cubic-bezier(.2, 1.5, .4, 1)' });
    arc(card, e.b, true).addEventListener('finish', () => land(f));
  }
  // A card ghost on an arc between its pile and the count: up and over on the way in, shrinking into the number; the same path back out.
  function arc(card, to, add) {
    const a = box(card), t = to.getBoundingClientRect(), g = ghostOf(card, a);
    const x2 = t.left + t.width / 2 - a.cx, y2 = t.top + t.height / 2 - a.cy, cx = x2 * .3, cy = Math.min(0, y2) - Math.max(70, a.h * .6), end = Math.min(1, 30 / a.w), side = x2 < 0 ? 1 : -1;
    const frames = [];
    for (let i = 0; i <= 14; i++) {
      const p = i / 14, u = add ? p : 1 - p, v = 1 - u; // u: 0 at the pile, 1 at the count
      const x = 2 * v * u * cx + u * u * x2, y = 2 * v * u * cy + u * u * y2;
      const s = u < .18 ? 1 + u * .45 : 1.08 + (end - 1.08) * ((u - .18) / .82) ** 1.25;
      frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(Math.sin(u * Math.PI) * 9 * side).toFixed(2)}deg) scale(${s.toFixed(3)})`,
        opacity: add ? (u > .88 ? (1 - u) / .12 : 1) : (p < .1 ? p / .1 : p > .86 ? (1 - p) / .14 : 1) });
    }
    const anim = g.animate(frames, { duration: add ? 640 : 580, easing: add ? 'cubic-bezier(.45, .05, .3, 1)' : 'cubic-bezier(.3, .1, .2, 1)' });
    anim.addEventListener('finish', () => g.remove());
    return anim;
  }
  function land(f) {
    if (f.gen !== gen) return; // left the builder meanwhile
    const from = disp ?? 0; inAir = Math.max(0, inAir - 1);
    if (ui.view !== 'build') return;
    const to = shownCount(); easeBar(from, to);
    const e = barEls(); if (e?.b) { const r = e.b.getBoundingClientRect(), ring = document.createElement('i'); ring.className = 'mc-ring'; Object.assign(ring.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px` }); layer.append(ring); setTimeout(() => ring.remove(), 700); }
    if (to >= DECK_SIZE && from < DECK_SIZE) complete();
  }
  // 40/40: the bar turns gold to green with a long shine, sparks leave the count, a script "Ready to battle!" rises, Done pulses.
  function complete() {
    const e = barEls(); if (!e) return;
    const r = e.b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ready = !deckProblems(deck()).length;
    const label = Object.assign(document.createElement('div'), { className: 'mc-done', textContent: ready ? 'Ready to battle!' : `${DECK_SIZE} cards!` });
    const br = e.bar.getBoundingClientRect();
    Object.assign(label.style, { left: `${br.left + br.width / 2}px`, top: `${br.top - 54}px` }); layer.append(label); setTimeout(() => label.remove(), 2000);
    if (calm) return;
    const burst = document.createElement('div'); burst.className = 'mc-burst'; Object.assign(burst.style, { left: `${x}px`, top: `${y}px` });
    const cols = ['#ffcd75', '#8ee3ae', '#74ccf7', '#ff8fb4', '#ad98f5', '#f2b51e'];
    burst.innerHTML = Array.from({ length: 18 }, (_, i) => `<i style="--a:${(i * 20 + (i % 2) * 9).toFixed(0)}deg;--d:${54 + (i * 37) % 56}px;--c:${cols[i % 6]};--s:${(.6 + (i * 13 % 7) / 10).toFixed(2)};animation-delay:${(i % 3) * 35}ms"></i>`).join('');
    const ring = Object.assign(document.createElement('i'), { className: 'mc-ring big' }); Object.assign(ring.style, { left: `${x}px`, top: `${y}px` });
    layer.append(burst, ring); setTimeout(() => { burst.remove(); ring.remove(); }, 1200);
    const done = e.bar.querySelector('[data-act="go"][data-to="deck"], [data-act="go"][data-to="decks"]'); done?.classList.add('mc-ready');
  }

  // ---------------- the tilt, on more cards: pre-built deck pages, the deck editor's Captain, the deck-complete sheet ----------------
  const TILT = '.pb-grid .cell > .card, .pb-head-top > .card, .captain-slot > .card, .pb-burst > .card';
  let tiltBusy = false;
  document.addEventListener('pointermove', e => {
    if (calm || tiltBusy) return;
    const c = e.target.closest?.(TILT); if (!c) return;
    tiltBusy = true; requestAnimationFrame(() => { tiltBusy = false; });
    c.classList.add('held');
    const r = c.getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    for (const [k, v] of [['--rx', `${((0.5 - y) * 16).toFixed(1)}deg`], ['--ry', `${((x - 0.5) * 20).toFixed(1)}deg`], ['--mx', `${(x * 100).toFixed(0)}%`], ['--my', `${(y * 100).toFixed(0)}%`], ['--fx', x.toFixed(3)], ['--fy', y.toFixed(3)], ['--fc', Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2).toFixed(3)], ['--co', 1]]) c.style.setProperty(k, v);
  });
  document.addEventListener('pointerout', e => {
    const c = e.target.closest?.(TILT);
    if (c && !c.contains(e.relatedTarget)) { c.classList.remove('held'); for (const k of ['--rx', '--ry', '--mx', '--my', '--fx', '--fy', '--fc', '--co']) c.style.removeProperty(k); }
  });

  // ---------------- arriving on a screen: progress bars fill in ----------------
  function fillBars(sel) {
    if (calm) return;
    [...$app.querySelectorAll(sel)].filter(i => onScreen(i.getBoundingClientRect())).forEach((i, j) =>
      i.animate({ transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: 760, delay: 120 + j * 55, easing: 'cubic-bezier(.25, .8, .25, 1)', fill: 'backwards' }));
  }
  const ENTER = { collection: '.coll-progress .progress > i', decks: '.pb-row .pb-prog .progress > i', pb: '.pb-head .pb-prog .progress > i' };

  // The deck-complete sheet (js/prebuilt.js): a few sparkles around the Captain while it lands (the rest is CSS, played once).
  function celeExtras() {
    const w = $app.querySelector('.pb-cele-wrap:not(.seen) .pb-burst'); if (!w || calm || w.querySelector('.mc-tw')) return;
    w.insertAdjacentHTML('beforeend', [[-128, -58, 0], [122, -66, 1], [-112, 54, 2], [136, 40, 3], [-60, -84, 4], [70, 78, 5]]
      .map(([x, y, k]) => `<i class="mc-tw" style="--x:${x}px;--y:${y}px;animation-delay:${(.95 + k * .12).toFixed(2)}s"></i>`).join(''));
  }

  // ---------------- render: measure before, play after ----------------
  const renderNoMotion = render;
  render = function () {
    const v0 = $app.dataset.view, v1 = ui.view, same = v0 === v1 && VIEWS.includes(v1), g = GRIDS[v1];
    const sig = g ? g.sig() : '', gridBefore = same && g && sig !== sigs[v1] ? snapGrid(g) : null;
    const typed = v1 === 'collection' && ui.coll && JSON.stringify({ ...ui.coll, q: '' }) === lastColl && ui.coll.q !== lastQ;
    const chipsBefore = same && v1 === 'collection' ? snapChips() : null;
    const row = $app.querySelector('.viewer-card.copies'), rowLeft = row?.scrollLeft;
    renderNoMotion();
    if (g) sigs[v1] = sig;
    if (v1 === 'collection' && ui.coll) { lastColl = JSON.stringify({ ...ui.coll, q: '' }); lastQ = ui.coll.q; }
    celeExtras();
    if (!VIEWS.includes(v1)) { wasV = wasZ = false; vKey = ''; src = favTap = chipTap = null; disp = null; return; }
    if (gridBefore) playGrid(g, gridBefore, typed);
    if (gridBefore && v1 === 'deck') glint($app.querySelector('.captain-slot > .card'), 200); // another deck: its Captain catches the light
    if (chipsBefore) playChips(chipsBefore);
    if (favTap) { popFav(favTap); favTap = null; }
    if (closing) (vDest() || zDest())?.closest('.viewer, .dim')?.classList.add('mc-gone');
    if (chipTap) { const t = chipTap; chipTap = null; [...$app.querySelectorAll(`.chip.on[data-act="${t.act}"]`)].find(c => c.dataset.f === t.f && !c.closest('.coll-tools'))?.classList.add('mc-pop'); }
    if (v0 !== v1 && ENTER[v1]) fillBars(ENTER[v1]);
    if (v1 === 'deck' && v0 === 'build' && !calm) { const ok = $app.querySelector('.checks > span:not(.bad)'); ok?.animate({ transform: ['scale(.6)', 'scale(1.12)', 'scale(1)'], opacity: [0, 1, 1] }, { duration: 520, delay: 160, easing: 'ease-out', fill: 'backwards' }); }
    // the viewer and the zoomed card
    const V = vDest(), Z = zDest(), isV = !!V, isZ = !!Z;
    const s = src && now() - src.t < 1200 ? src : null;
    if (isV && !wasV && s) openFx(s, V, 'v');
    else if (isZ && !wasZ && s) openFx(s, Z, 'z');
    else hideFly();
    if (isZ && Z.classList.contains('enter') && fly) Z.classList.remove('enter');
    const key = isV ? `${ui.viewer.id}|${ui.viewer.finish}` : '';
    if (isV && wasV && key !== vKey && key.split('|')[0] === vKey.split('|')[0] && !fly) { // another finish picked: the row glides to it, the card lifts and catches the light
      const r2 = $app.querySelector('.viewer-card.copies');
      if (r2 && rowLeft != null && !calm) { const to = r2.scrollLeft; r2.scrollLeft = rowLeft; r2.scrollTo({ left: to, behavior: 'smooth' }); }
      const st = V.closest('.stack') || V.parentElement;
      if (!calm) st.animate({ transform: ['translateY(-12px) scale(1.04)', 'translateY(0) scale(1)'] }, { duration: 520, easing: 'cubic-bezier(.2, 1.3, .4, 1)' });
      glint(V, 120);
    }
    if (!isV && !isZ && fly && !closing) settleFly();
    wasV = isV; wasZ = isZ; vKey = key; src = null;
    // the builder's count only counts cards that have landed
    if (v1 === 'build') { if (v0 !== 'build') { inAir = 0; disp = null; gen++; } writeBar(shownCount()); } else disp = null;
  };
  render();
})();
