/* Tismtopia TCG - Terrain art, drawn in code at the exact size: window.TZScenes.paint(ctx, id, w, h, view)
   (ctx already scaled for devicePixelRatio; draw 0..w, 0..h). view 'card': the place from eye level (the Terrain cards' arched window);
   no view: from straight above (the board half, js/terrain-fx.js). Source and review page: review/terrains/scenes.js.
   Style: flat poster illustration. Skies are smooth gradients; everything else is flat fills (no glows, gradients, shadows or outlines), a hand-picked palette of
   a few colours per scene with a clear value ramp (far = light and low contrast, near = dark), one idea per scene,
   asymmetric composition: the landmark sits off to one side and a counterweight on the other, the middle stays calm
   for the cards. Sizes come from min(w, h), so wide halves get more of a repeated thing rather than bigger ones. */
(function () {
  'use strict';
  var TAU = Math.PI * 2;
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) { // Safari < 16, Firefox < 112
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { r = Math.min(typeof r === 'number' ? r : r[0], Math.abs(w) / 2, Math.abs(h) / 2);
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
  }
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function fill(c, col) { c.fillStyle = col; c.fill(); }
  function disc(c, x, y, r, col) { c.beginPath(); c.arc(x, y, r, 0, TAU); fill(c, col); }
  function oval(c, x, y, rx, ry, col) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); fill(c, col); }
  function rect(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }
  function poly(c, p, col) { c.beginPath(); c.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); fill(c, col); }
  // the sky: the one place a gradient is allowed. Each colour sits where its band starts, so the last one lands on the horizon.
  function bands(c, w, h, list) { var g = c.createLinearGradient(0, 0, 0, h); for (var i = 0; i < list.length; i++) g.addColorStop(i ? list[i - 1][0] : 0, list[i][1]); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  // the landmark's x: off to one side, further out the wider the half is, so it stays clear of the cards
  function hx(w, h, left) { var A = w / h, f = A > 2.2 ? .8 : A > 1.25 ? .73 : .7; return w * (left ? 1 - f : f); }
  // a row of rounded hills across the width, filled down to the bottom; with `shade`, each hill gets a flat shadow on its right
  // (drawn hill by hill, so the next one covers it). Returns the tops [x, y, rx]
  function hills(c, w, h, y, size, k, col, R, shade) {
    var tops = [], x = -size * R(); rect(c, 0, y, w, h - y + 2, col);
    while (x < w + size) { var rx = size * (.65 + R() * .7), ry = rx * k * (.75 + R() * .5);
      c.beginPath(); c.ellipse(x, y, rx, ry, 0, Math.PI, TAU); fill(c, col);
      if (shade) { c.save(); c.beginPath(); c.ellipse(x, y, rx, ry, 0, Math.PI, TAU); c.clip(); c.beginPath(); c.ellipse(x + rx * .42, y + ry * .2, rx, ry, 0, 0, TAU); fill(c, shade); c.restore(); }
      tops.push([x, y - ry, rx]); x += rx * (1.05 + R() * .45); }
    if (shade) rect(c, 0, y, w, h - y + 2, col);
    return tops;
  }
  // a row of mountain peaks, each lit on the left and in shadow on the right; returns the apexes
  function peaks(c, w, h, y, size, col, shade, R) {
    var out = [], x = -size * (.3 + R() * .5);
    while (x < w + size) { var pw = size * (.9 + R() * .8), ph = pw * (.34 + R() * .22), ax = x + pw * (.42 + R() * .16), ay = y - ph, e = pw * .05, xr = x + pw;
      c.beginPath(); c.moveTo(x, h + 2); c.lineTo(x, y); c.lineTo(ax - e, ay + e * 1.1); c.quadraticCurveTo(ax, ay - e * .2, ax + e, ay + e * 1.1); c.lineTo(xr, y); c.lineTo(xr, h + 2); fill(c, col);
      poly(c, [ax + e * .2, ay + e * .5, ax + e, ay + e * 1.1, xr, y, xr, h + 2, ax + pw * .12, h + 2, ax + pw * .1, y], shade);
      out.push([ax, ay]); x += pw * (.5 + R() * .25); }
    rect(c, 0, y, w, h - y + 2, col); return out;
  }
  // a smooth curve through points (quadratic through the midpoints), for land drawn as a few deliberate shapes rather than rows of bumps
  function smooth(c, P) { c.lineTo(P[0][0], P[0][1]); for (var i = 1; i < P.length - 1; i++) c.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); c.lineTo(P[P.length - 1][0], P[P.length - 1][1]); }
  // a land mass whose top edge runs through F (fractions of w, h), filled to the bottom; with `rim`, a thin lit edge along its top
  function land(c, w, h, F, col, rim, rw) { var P = F.map(function (p) { return [p[0] * w, p[1] * h]; }), go = function (dy) { c.beginPath(); c.moveTo(P[0][0], h + 4); smooth(c, P.map(function (q) { return [q[0], q[1] + dy]; })); c.lineTo(P[P.length - 1][0], h + 4); c.closePath(); };
    if (rim) { go(0); fill(c, rim); go(rw); } else go(0); fill(c, col); return P; }
  // y on that edge at x (straight between the points, close enough to stand something on it)
  function yAt(P, x) { for (var i = 0; i < P.length - 1; i++) if (x >= P[i][0] && x <= P[i + 1][0]) return lerp(P[i][1], P[i + 1][1], (x - P[i][0]) / (P[i + 1][0] - P[i][0])); return P[P.length - 1][1]; }
  // ---- top-down helpers. Everything is seen from straight above and lit from the top left, so raised things cast a flat shadow down-right.
  // an organic closed shape: a smooth loop through n points, its radius swayed by two slow waves (never random noise)
  function blob(c, cx, cy, rx, ry, a1, a2, ph) { var P = [], n = 14, i; for (i = 0; i < n; i++) { var t = i / n * TAU, k = 1 + a1 * Math.sin(t * 2 + ph) + a2 * Math.sin(t * 3 + ph * 1.7); P.push([cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k]); }
    c.beginPath(); c.moveTo((P[n - 1][0] + P[0][0]) / 2, (P[n - 1][1] + P[0][1]) / 2); for (i = 0; i < n; i++) { var a = P[i], b = P[(i + 1) % n]; c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } c.closePath(); }
  // a jagged closed rock shape: radii alternate in and out, for ledges and rims
  function jag(c, cx, cy, rx, ry, n, j, ph) { c.beginPath(); for (var i = 0; i < n; i++) { var t = i / n * TAU + ph * .1, k = 1 + (i % 2 ? -j : j * .55) * (.6 + .4 * Math.sin(i * 1.7 + ph)); c.lineTo(cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k); } c.closePath(); }
  // draw a shape twice: first its flat shadow, nudged down-right, then the thing itself
  function lifted(c, m, k, shadowCol, a, draw) { c.save(); c.translate(m * .018 * k, m * .022 * k); c.globalAlpha = a; draw(shadowCol, true); c.restore(); draw(null, false); }
  // a tree crown from above: a cluster of round masses, each lit top-left and shaded bottom-right, over its own shadow
  function crown(c, x, y, r, cols, shadow, m) { var B = [[0, 0, 1], [-.5, -.3, .62], [.48, -.36, .58], [.42, .42, .6], [-.46, .38, .56]];
    c.globalAlpha = .5; B.forEach(function (b) { disc(c, x + b[0] * r + r * .32, y + b[1] * r + r * .38, b[2] * r * .82, shadow); }); c.globalAlpha = 1;
    B.forEach(function (b) { var bx = x + b[0] * r, by = y + b[1] * r, br = b[2] * r * .82; disc(c, bx, by, br, cols[0]); c.save(); c.beginPath(); c.arc(bx, by, br, 0, TAU); c.clip(); disc(c, bx + br * .5, by + br * .55, br, cols[1]); c.restore(); disc(c, bx - br * .35, by - br * .38, br * .3, cols[2]); }); }
  // a band of half-width half(t) along path(t), t in 0..1; jagIn alternates the edge in and out (for rock)
  function strip(c, path, half, col, n, jagIn) { var L = [], Rr = [], i; n = n || 70; for (i = 0; i <= n; i++) { var t = i / n, a = path(t), b = path(Math.min(1, t + .004)), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, hw = half(t), j = jagIn ? (i % 2 ? -jagIn : jagIn * .5) : 0;
      L.push([a[0] - dy / d * hw * (1 + j), a[1] + dx / d * hw * (1 + j)]); Rr.push([a[0] + dy / d * hw * (1 - j), a[1] - dx / d * hw * (1 - j)]); }
    c.beginPath(); if (jagIn) { L.forEach(function (q) { c.lineTo(q[0], q[1]); }); for (i = Rr.length - 1; i >= 0; i--) c.lineTo(Rr[i][0], Rr[i][1]); } else { smooth(c, L); Rr.reverse(); smooth(c, Rr); } c.closePath(); fill(c, col); }
  function gear(c, x, y, r, teeth, hole, col) { // flat gear with a real hole (even-odd), so what's behind shows through
    c.beginPath(); for (var i = 0; i < teeth * 2; i++) { var a0 = i / (teeth * 2) * TAU, a1 = (i + 1) / (teeth * 2) * TAU, rr = i % 2 ? r * .82 : r; c.lineTo(x + Math.cos(a0 + .05) * rr, y + Math.sin(a0 + .05) * rr); c.lineTo(x + Math.cos(a1 - .05) * rr, y + Math.sin(a1 - .05) * rr); }
    c.closePath(); c.moveTo(x + r * hole, y); c.arc(x, y, r * hole, 0, TAU, true); c.fillStyle = col; c.fill('evenodd');
  }

  var S = {};

  /* ---- Whipped Wonderland, from above: fields of piped cream rosettes on toasted-sugar ground, a caramel river winding through, pats of butter melting, a patch of strawberries ---- */
  S.terrain_whipped_wonderland = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h;
    rect(c, 0, 0, w, h, '#f2d0ae');
    var fields = [[.12, .22, .42, .34, 1], [.86, .78, .46, .36, 2], [.74, .1, .34, .24, 3], [.18, .92, .36, .24, 4], [.46, .5, .2, .16, 5]];
    fields.forEach(function (f) { blob(c, w * f[0], h * f[1], m * f[2], m * f[3], .1, .07, f[4]); fill(c, '#f9e4cf'); blob(c, w * f[0] - m * .02, h * f[1] - m * .02, m * f[2] * .82, m * f[3] * .8, .1, .07, f[4] + 1); fill(c, '#fff3e6'); });
    // the caramel river: wet banks, the caramel, a lighter run down its middle
    var rv = function (t) { return [lerp(w * (A > 2 ? .34 : .28), w * (A > 2 ? .58 : .66), t) + Math.sin(t * 6.5) * m * .14, lerp(-h * .08, h * 1.08, t)]; };
    var band = function (half, col) { var L = [], Rr = [], n = 60; for (var i = 0; i <= n; i++) { var t = i / n, a = rv(t), b = rv(Math.min(1, t + .01)), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, wd = half * (.85 + .15 * Math.sin(t * 9));
        L.push([a[0] - dy / d * wd, a[1] + dx / d * wd]); Rr.push([a[0] + dy / d * wd, a[1] - dx / d * wd]); }
      c.beginPath(); smooth(c, L); Rr.reverse(); smooth(c, Rr); c.closePath(); fill(c, col); };
    band(m * .07, '#e6b487'); band(m * .05, '#c7803f'); band(m * .018, '#dca063');
    // piped rosettes: seven twisted petals round a centre, each on its own shadow
    var rosette = function (x, y, r, tw) { c.globalAlpha = .35; disc(c, x + r * .25, y + r * .32, r, '#d9b796'); c.globalAlpha = 1;
      for (var k = 0; k < 7; k++) { var a = k / 7 * TAU + tw; c.save(); c.translate(x + Math.cos(a) * r * .42, y + Math.sin(a) * r * .42); c.rotate(a + .9); oval(c, 0, r * .05, r * .5, r * .24, '#efd8c0'); oval(c, 0, 0, r * .5, r * .22, '#fffaf2'); c.restore(); }
      disc(c, x, y, r * .2, '#fffdf8'); };
    fields.slice(0, 4).forEach(function (f) { var fx = w * f[0] - m * .02, fy = h * f[1] - m * .02, n = Math.round(f[2] * 38);
      for (var k = 0; k < n; k++) { var a = k * 2.39996, d = Math.sqrt((k + .5) / n) * m * f[2] * .7; rosette(fx + Math.cos(a) * d * 1.15, fy + Math.sin(a) * d * .82, m * (.045 + R() * .015), R() * 3); } });
    // pats of butter, each melting into its own puddle
    var pat = function (x, y, s, rot) { c.save(); c.translate(x, y); c.rotate(rot); blob(c, s * .12, s * .16, s * .95, s * .82, .08, .06, x); fill(c, '#f5cf6a');
      c.globalAlpha = .4; c.beginPath(); c.roundRect(-s * .55 + s * .1, -s * .45 + s * .13, s * 1.1, s * .9, s * .12); fill(c, '#c99a3a'); c.globalAlpha = 1;
      c.beginPath(); c.roundRect(-s * .55, -s * .45, s * 1.1, s * .9, s * .12); fill(c, '#f2c04e'); c.beginPath(); c.roundRect(-s * .48, -s * .4, s * .96, s * .74, s * .1); fill(c, '#fbd877');
      c.beginPath(); c.roundRect(-s * .42, -s * .34, s * .5, s * .08, s * .04); fill(c, '#fff0b8'); c.restore(); };
    pat(w * (A > 2 ? .8 : .78), h * .42, m * .16, -.25); pat(w * (A > 2 ? .9 : .86), h * .58, m * .1, .35); pat(w * .08, h * .58, m * .09, .15);
    // a patch of strawberries, bottom left
    var berry = function (x, y, s, rot) { c.save(); c.translate(x, y); c.rotate(rot); var body = function () { c.beginPath(); c.moveTo(0, -s * .55); c.bezierCurveTo(s * .7, -s * .5, s * .55, s * .45, 0, s * .7); c.bezierCurveTo(-s * .55, s * .45, -s * .7, -s * .5, 0, -s * .55); };
      c.save(); c.translate(s * .14, s * .18); c.globalAlpha = .35; body(); fill(c, '#a9675a'); c.restore(); body(); fill(c, '#d8364b'); c.save(); body(); c.clip(); disc(c, s * .45, s * .35, s * .65, '#b92a40'); c.restore();
      for (var k = 0; k < 7; k++) oval(c, Math.cos(k * 2.3) * s * .3, Math.sin(k * 2.3) * s * .35 + s * .05, s * .035, s * .055, '#ffd98a');
      for (k = 0; k < 5; k++) { c.save(); c.translate(0, -s * .5); c.rotate(k / 5 * TAU); oval(c, 0, -s * .16, s * .07, s * .17, '#4f9a4a'); c.restore(); } disc(c, 0, -s * .5, s * .06, '#3f8240'); c.restore(); };
    for (var b = 0; b < 6; b++) berry(w * (A > 2 ? .1 : .12) + Math.cos(b * 2.2) * m * .1, h * .86 + Math.sin(b * 2.2) * m * .07, m * .065, b * 1.3);
    // sprinkles, in small handfuls on the cream
    var SPR = ['#ff6fa0', '#7cd6ff', '#ffe066', '#9dff8a', '#c79bff'];
    [[.2, .16], [.82, .86], [.7, .06]].forEach(function (g, gi) { for (var k = 0; k < 9; k++) { c.save(); c.translate(w * g[0] + (R() - .5) * m * .14, h * g[1] + (R() - .5) * m * .1); c.rotate(R() * 3); c.beginPath(); c.roundRect(-m * .012, -m * .004, m * .024, m * .008, m * .004); fill(c, SPR[(k + gi) % 5]); c.restore(); } });
  };

  /* ---- Cherry Valley, from above: pink, red and purple meadows, groves of cherry trees in blossom with petals pooled under them, a path running through, and Windweaver's wind drawn across it in long ribbons ---- */
  S.terrain_cherry_valley = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h;
    rect(c, 0, 0, w, h, '#cf7aa3');
    [[.1, .2, .5, .3, '#a983c8', 1], [.62, .85, .46, .3, '#a983c8', 2], [.85, .2, .34, .26, '#e39dbf', 3], [.35, .62, .3, .2, '#e39dbf', 4], [.92, .62, .22, .2, '#b3456c', 5], [.3, .05, .22, .14, '#b3456c', 6]].forEach(function (f) {
      blob(c, w * f[0], h * f[1], m * f[2], m * f[3], .12, .08, f[5]); fill(c, f[4]); });
    // the path, cream with a worn darker edge
    var pth = function (t) { var x = lerp(-w * .05, w * 1.05, t), k = x / m; return [x, Math.max(h * .22, Math.min(h * .84, h * .55 + m * (.17 * Math.sin(k * 1.25 + .4) + .06 * Math.sin(k * 3.2 + 1.7))))]; };
    var band = function (half, col) { var L = [], Rr = [], n = 80; for (var i = 0; i <= n; i++) { var t = i / n, a = pth(t), b = pth(Math.min(1, t + .005)), dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
        L.push([a[0] - dy / d * half, a[1] + dx / d * half]); Rr.push([a[0] + dy / d * half, a[1] - dx / d * half]); } c.beginPath(); smooth(c, L); Rr.reverse(); smooth(c, Rr); c.closePath(); fill(c, col); };
    band(m * .045, '#e7c9a8'); band(m * .034, '#f6e5ca');
    // groves: petals pooled on the ground first, then the crowns over them
    var groves = [[.1, .24, .2, 3], [.88, .78, .17, 3], [.86, .2, .12, 2], [.2, .86, .12, 1], [.52, .12, .1, 1]], trees = [];
    groves.forEach(function (g, gi) { for (var k = 0; k < g[3]; k++) { var a = k * 2.4 + gi, d = k ? m * g[2] * 1.25 : 0; trees.push([w * g[0] + Math.cos(a) * d, h * g[1] + Math.sin(a) * d * .8, m * g[2] * (k ? .55 : .8)]); } });
    trees.forEach(function (t, i) { blob(c, t[0] + t[2] * .25, t[1] + t[2] * .3, t[2] * 1.55, t[2] * 1.35, .14, .1, i); fill(c, '#e9a9c6');
      for (var k = 0; k < 7; k++) { var a = k * .9 + i, d = t[2] * 1.5; c.save(); c.translate(t[0] + t[2] * .25 + Math.cos(a) * d, t[1] + t[2] * .3 + Math.sin(a) * d * .85); c.rotate(a); oval(c, 0, 0, m * .011, m * .006, '#f6cadb'); c.restore(); } });
    var scallop = function (x, y, r, col) { c.beginPath(); for (var k = 0; k < 16; k++) { var a = k / 16 * TAU; c.moveTo(x + Math.cos(a) * r * .9 + r * .14, y + Math.sin(a) * r * .9); c.arc(x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9, r * .14, 0, TAU); } c.moveTo(x + r * .92, y); c.arc(x, y, r * .92, 0, TAU); fill(c, col); };
    trees.forEach(function (t, i) { c.globalAlpha = .45; blob(c, t[0] + t[2] * .3, t[1] + t[2] * .36, t[2], t[2] * .95, .07, .05, i); fill(c, '#8f3a62'); c.globalAlpha = 1;
      blob(c, t[0], t[1], t[2], t[2] * .95, .07, .05, i); fill(c, '#ffe3ee'); c.save(); blob(c, t[0], t[1], t[2], t[2] * .95, .07, .05, i); c.clip(); blob(c, t[0] + t[2] * .5, t[1] + t[2] * .55, t[2], t[2], .06, .04, i + 1); fill(c, '#f2bcd2'); c.restore();
      blob(c, t[0] - t[2] * .2, t[1] - t[2] * .22, t[2] * .42, t[2] * .36, .08, .05, i + 2); fill(c, '#fff3f8'); });
    // the wind: long tapering ribbons sweeping across
    [[.3, .1, 1], [.75, -.08, -1]].forEach(function (r, k) { var pts = []; for (var i = 0; i <= 50; i++) { var u = i / 50; pts.push([lerp(-w * .05, w * 1.05, u), h * (r[0] + Math.sin(u * 4 + k * 2) * .08 + r[1] * u)]); }
      c.globalAlpha = .55; c.beginPath(); pts.forEach(function (q, i) { c.lineTo(q[0], q[1] - m * .014 * Math.sin(i / 50 * Math.PI)); }); for (var j = pts.length - 1; j >= 0; j--) c.lineTo(pts[j][0], pts[j][1] + m * .006 * Math.sin(j / 50 * Math.PI)); fill(c, '#ffffff'); c.globalAlpha = 1; });
  };

  /* ---- The Gummy Shallows: seen from above. Deep water in the top right shelves up in bands to a sandy shore in the bottom left; gummy pebbles lie under the shallow water ---- */
  S.terrain_gummy_shallows = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h;
    // the shoreline, from the left edge down to the bottom; each band of water is the same line pushed out to sea, with its own wobble
    var S0 = [[-.25, .12], [0, .3], [.16, .5], [.32, .68], [.5, .86], [.66, 1.04], [.82, 1.25], [1.1, 1.6], [1.5, 2.1]].map(function (p) { return [p[0] * w, p[1] * h]; });
    var shore = function (d, amp, ph) { var P = [], n = 90; for (var i = 0; i <= n; i++) { var u = i / n, k = u * (S0.length - 1), j = Math.min(S0.length - 2, Math.floor(k)), f = k - j, x = lerp(S0[j][0], S0[j + 1][0], f), y = lerp(S0[j][1], S0[j + 1][1], f);
        var wob = Math.sin(u * 23 + ph) * amp + Math.sin(u * 9 + ph * 2) * amp * .8; P.push([x + (d + wob) * .7, y - (d + wob) * .7]); } return P; };
    var region = function (P, col) { c.beginPath(); c.moveTo(P[0][0], P[0][1]); smooth(c, P); c.lineTo(P[P.length - 1][0], h * 3); c.lineTo(-w, h * 3); c.lineTo(-w, P[0][1]); c.closePath(); fill(c, col); };
    rect(c, 0, 0, w, h, '#2995ab');
    region(shore(m * .62, m * .03, 1), '#33a9b7');
    region(shore(m * .42, m * .025, 2), '#45bcc0');
    region(shore(m * .26, m * .018, 3), '#62ccc8');
    region(shore(m * .13, m * .012, 4), '#86dbd1');
    // gummy pebbles lying under the shallow water: candy colours, softened by the water over them
    var cols = ['#de9bb6', '#e9bf7f', '#98d9ae', '#bba8e4', '#f0a38f'];
    for (var g2 = 0; g2 < 9; g2++) { var u = .04 + g2 * .075 + R() * .03, base = shore(m * (.12 + R() * .2), 0, 0)[Math.round(u * 90)];
      for (var k = 0, n = 3 + Math.floor(R() * 3); k < n; k++) { var px = base[0] + (R() - .5) * m * .14, py = base[1] + (R() - .5) * m * .1, pr = m * (.018 + R() * .022);
        c.save(); c.translate(px, py); c.rotate(R() * 3); c.globalAlpha = .72; oval(c, 0, 0, pr * 1.3, pr, cols[(g2 + k) % 5]); c.globalAlpha = .45; oval(c, -pr * .35, -pr * .3, pr * .55, pr * .3, '#ffffff'); c.restore(); } }
    c.globalAlpha = 1;
    // the wave edge: a scalloped line of foam, then wet sand, then dry sand
    var foam = shore(m * .03, m * .008, 5); c.beginPath(); c.moveTo(foam[0][0], foam[0][1]); for (var i = 1; i < foam.length; i++) { var a = foam[i - 1], b = foam[i]; c.quadraticCurveTo((a[0] + b[0]) / 2 + (b[1] - a[1]) * .6, (a[1] + b[1]) / 2 - (b[0] - a[0]) * .6, b[0], b[1]); }
    c.lineTo(foam[foam.length - 1][0], h * 3); c.lineTo(-w, h * 3); c.lineTo(-w, foam[0][1]); c.closePath(); fill(c, '#effbf7');
    region(shore(0, m * .006, 6), '#e3cb9a');
    region(shore(-m * .05, m * .01, 7), '#f2dfb3');
    // a few shells and stones on the dry sand
    for (i = 0; i < 6; i++) { var sp = shore(-m * (.1 + R() * .2), 0, 0)[Math.round((.06 + i * .1) * 90)]; oval(c, sp[0], sp[1], m * .012, m * .008, i % 2 ? '#fbeedd' : '#e8b9a6'); }
  };

  /* ---- Fiery Abyss, from above: a black basalt plain split by a long rift; its walls step down in jagged ledges to a river of fire on the floor; on the plain beside it, a ring of black spires stands like a crown ---- */
  S.terrain_fiery_abyss = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h;
    rect(c, 0, 0, w, h, '#1b0a0a');
    [[.08, .85, .3, .2], [.92, .12, .34, .22], [.6, .92, .22, .14], [.3, .08, .22, .14]].forEach(function (f, i) { blob(c, w * f[0], h * f[1], m * f[2], m * f[3], .14, .1, i); fill(c, '#230d0c'); });
    var rift = function (t) { return [lerp(-w * .06, w * 1.06, t), h * (.22 + t * .5 + Math.sin(t * (A > 2 ? 7 : 4) + .6) * .1)]; };
    var wide = function (k) { return function (t) { return m * (.23 - k * .042) * (.6 + .4 * Math.sin(t * Math.PI)) * (.82 + .18 * Math.sin(t * (9 + k * 4) + k * 2.3)); }; };
    // the rim, then each ledge down, each one pushed further toward the shadow side so the sunlit wall shows as a broad step
    ['#2c0e0d', '#361110', '#421311', '#521612'].forEach(function (col, k) { var sh = function (t) { var a = rift(t); return [a[0] + k * m * .016, a[1] + k * m * .024]; }; strip(c, sh, wide(k), col, 46, .06); });
    // only the floor burns
    var floor = function (t) { var a = rift(t); return [a[0] + m * .07, a[1] + m * .1]; }, fw = function (k) { return function (t) { return m * k * (.45 + .55 * Math.sin(t * Math.PI)) * (.8 + .2 * Math.sin(t * 17)); }; };
    strip(c, floor, fw(.038), '#7a1d12', 90, .12); strip(c, floor, fw(.024), '#d2451b', 90); strip(c, floor, fw(.011), '#ff9a36', 90); strip(c, floor, fw(.004), '#ffd27a', 90);
    // the crown: a ring of black spires on the plain, each lit on one face and throwing its shadow away from the light
    var cx = w * (A > 2 ? .84 : .76), cy = h * (A > 2 ? .22 : .18), cr2 = m * .16;
    blob(c, cx, cy, cr2 * 1.35, cr2 * 1.2, .08, .06, 2); fill(c, '#2a100f'); blob(c, cx, cy, cr2 * .7, cr2 * .6, .08, .06, 3); fill(c, '#1f0b0b');
    for (var k = 0; k < 9; k++) { var a = k / 9 * TAU - Math.PI / 2, sx = cx + Math.cos(a) * cr2, sy = cy + Math.sin(a) * cr2 * .9, sh = m * (k === 0 ? .1 : k % 2 ? .045 : .065);
      c.globalAlpha = .6; poly(c, [sx - sh * .22, sy, sx + sh * .22, sy, sx + sh * 1.2, sy + sh * 1.7], '#0a0304'); c.globalAlpha = 1;
      poly(c, [sx, sy - sh * .5, sx + sh * .28, sy, sx, sy + sh * .25, sx - sh * .28, sy], '#0e0405'); poly(c, [sx, sy - sh * .5, sx - sh * .28, sy, sx, sy + sh * .25], '#6b1d16'); }
  };

  /* ---- Rainy Shelter, from above: a paved yard gone to moss, the broken walls of old ruins round it, puddles ringed by falling rain, and a little hut whose open door spills warm light across the stones ---- */
  S.terrain_rainy_shelter = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, x0 = hx(w, h), st = m * .07;
    rect(c, 0, 0, w, h, '#252e3b');
    // paving: staggered slabs in two greys with dark joints
    for (var y = 0, r = 0; y < h + st; y += st * .72, r++) for (var x = -(r % 2) * st * .5; x < w + st; x += st) { var v = R(); c.beginPath(); c.roundRect(x + 1.5, y + 1.5, st - 3, st * .72 - 3, 2); fill(c, v < .45 ? '#323d4c' : v < .8 ? '#2e3846' : '#38434f'); }
    // moss creeping over the slabs
    [[.08, .18, .3, .24], [.5, .95, .4, .2], [.95, .9, .24, .22], [.4, .05, .24, .14], [.72, .12, .14, .12]].forEach(function (f, i) { blob(c, w * f[0], h * f[1], m * f[2], m * f[3], .16, .12, i); fill(c, '#2f4639'); blob(c, w * f[0] - m * .02, h * f[1] - m * .02, m * f[2] * .6, m * f[3] * .55, .16, .12, i + 2); fill(c, '#365240'); });
    // puddles, each with the sky in it and rings where the drops land
    [[.3, .62, .16, .08], [.6, .32, .1, .06], [.16, .82, .08, .05], [.52, .72, .07, .045]].forEach(function (p, i) { var px = w * p[0], py = h * p[1]; blob(c, px, py, m * p[2], m * p[3], .12, .08, i + 3); fill(c, '#4d607c'); blob(c, px - m * p[2] * .2, py - m * p[3] * .15, m * p[2] * .6, m * p[3] * .45, .1, .06, i); fill(c, '#5f7698');
      for (var k = 0; k < 4; k++) { var rx = px + (R() - .5) * m * p[2] * 1.2, ry = py + (R() - .5) * m * p[3], rr = m * (.008 + R() * .02); c.beginPath(); c.ellipse(rx, ry, rr, rr * .8, 0, 0, TAU); c.ellipse(rx, ry, rr - 1.2, rr * .8 - 1, 0, 0, TAU); c.fillStyle = '#8fa6c8'; c.fill('evenodd'); } });
    // ruins: thick broken walls round the yard, lit along their tops, shadows to the lower right
    var wallSeg = function (x1, y1, x2, y2, th) { var draw = function (col, dx, dy, t2) { var ang = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(ang) * t2 / 2, ny = Math.cos(ang) * t2 / 2; poly(c, [x1 + nx + dx, y1 + ny + dy, x2 + nx + dx, y2 + ny + dy, x2 - nx + dx, y2 - ny + dy, x1 - nx + dx, y1 - ny + dy], col); };
      c.globalAlpha = .55; draw('#12171f', m * .03, m * .036, th); c.globalAlpha = 1; draw('#46546a', 0, 0, th); draw('#5a6982', -th * .12, -th * .12, th * .45); };
    var u = m * .03; wallSeg(w * .03, h * .1, w * .03 + m * .34, h * .1, u); wallSeg(w * .03 + m * .34, h * .1, w * .03 + m * .34, h * .1 + m * .14, u); wallSeg(w * .03, h * .1 + m * .26, w * .03, h * .1 + m * .42, u);
    wallSeg(w * .62, h * .96, w * .62, h * .96 - m * .2, u); wallSeg(w * .62, h * .96 - m * .2, w * .62 + m * .22, h * .96 - m * .2, u); wallSeg(w * .97, h * .08, w * .97, h * .08 + m * .26, u);
    for (var k2 = 0; k2 < 8; k2++) { var bx = w * (k2 < 4 ? .12 : .7) + (R() - .5) * m * .3, by = h * (k2 < 4 ? .36 : .76) + (R() - .5) * m * .14; c.save(); c.translate(bx, by); c.rotate(R() * 3); rect(c, -u * .5 + m * .01, -u * .4 + m * .012, u, u * .8, '#161c25'); rect(c, -u * .5, -u * .4, u, u * .8, '#4a586e'); c.restore(); }
    // the hut: a pitched roof seen from above, a chimney with its smoke drifting off, the door's light thrown down across the slabs
    var hw = m * .42, hh = m * .3, hx0 = x0 - hw / 2, hy0 = h * .42 - hh / 2;
    c.globalAlpha = .3; poly(c, [x0 - m * .05, hy0 + hh, x0 + m * .05, hy0 + hh, x0 + m * .16, hy0 + hh + m * .26, x0 - m * .14, hy0 + hh + m * .26], '#ffbf6b'); c.globalAlpha = 1;
    lifted(c, m, 2.6, '#0f141b', .6, function (sc, sh) { c.beginPath(); c.roundRect(hx0, hy0, hw, hh, m * .01); fill(c, sh ? sc : '#1d2531'); });
    c.beginPath(); c.roundRect(hx0, hy0, hw, hh / 2, [m * .01, m * .01, 0, 0]); fill(c, '#2c3647');
    for (var rr2 = 1; rr2 < 6; rr2++) { rect(c, hx0, hy0 + rr2 * hh / 12, hw, m * .004, '#26303f'); rect(c, hx0, hy0 + hh / 2 + rr2 * hh / 12, hw, m * .004, '#18202b'); }
    rect(c, hx0, hy0 + hh / 2 - m * .005, hw, m * .01, '#3d4a5e');
    var chx = hx0 + hw * .76, chy = hy0 + hh * .12; rect(c, chx + m * .012, chy + m * .014, m * .05, m * .05, '#0f141b'); rect(c, chx, chy, m * .05, m * .05, '#4a3a35'); rect(c, chx + m * .008, chy + m * .008, m * .034, m * .034, '#1a1311');
    for (var sm = 0; sm < 5; sm++) { c.globalAlpha = .28 - sm * .045; disc(c, chx + m * .025 + sm * m * .05, chy + m * .02 - sm * m * .022, m * (.03 + sm * .012), '#8a97a8'); } c.globalAlpha = 1;
    rect(c, x0 - m * .045, hy0 + hh - m * .007, m * .09, m * .014, '#ffc36b');
    // rain, seen from above: short slanting streaks everywhere
    c.globalAlpha = .26; for (var i = 0, n = Math.round(w * h / 900); i < n; i++) { var rx2 = R() * w, ry2 = R() * h; poly(c, [rx2, ry2, rx2 + 1.2, ry2, rx2 - m * .012 + 1.2, ry2 + m * .03, rx2 - m * .012, ry2 + m * .03], '#c3d1e4'); } c.globalAlpha = 1;
  };

  /* ---- Overgrown Fields, from above: a patchwork of wild fields, some mown in rows; a reedy pond, a broken fence line half lost in the grass, and a dog's paw prints wandering across ---- */
  S.terrain_overgrown_fields = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h;
    rect(c, 0, 0, w, h, '#88a85a');
    // the patchwork: rounded fields in different greens and gold, two of them mown in stripes
    var F = [[.15, .25, .34, .3, '#9cba68', 0], [.5, .15, .3, .2, '#b4b66a', 1], [.85, .3, .3, .28, '#76994c', 0], [.3, .8, .34, .24, '#a7bf6c', 1], [.75, .82, .3, .22, '#93b260', 0], [.55, .55, .22, .16, '#8fae5f', 0]];
    F.forEach(function (f, i) { var fx = w * f[0], fy = h * f[1]; blob(c, fx, fy, m * f[2], m * f[3], .1, .07, i); fill(c, f[4]);
      if (f[5]) { c.save(); blob(c, fx, fy, m * f[2], m * f[3], .1, .07, i); c.clip(); c.translate(fx, fy); c.rotate(.5); for (var k = -12; k <= 12; k += 2) rect(c, k * m * .025, -m, m * .025, m * 2, '#00000012'); c.restore(); } });
    // the pond, with reeds round its edge and a few lily pads
    var px = w * (A > 2 ? .9 : .82), py = h * .58, pr = m * .16; blob(c, px + m * .01, py + m * .015, pr * 1.12, pr * .9, .12, .08, 7); fill(c, '#6c8f4a');
    blob(c, px, py, pr, pr * .78, .12, .08, 7); fill(c, '#5f9a9a'); blob(c, px - pr * .2, py - pr * .15, pr * .55, pr * .35, .1, .06, 8); fill(c, '#79b3ae');
    for (var k = 0; k < 4; k++) { var lx = px + Math.cos(k * 1.9) * pr * .5, ly = py + Math.sin(k * 1.9) * pr * .4; c.beginPath(); c.moveTo(lx, ly); c.arc(lx, ly, m * .02, .3, TAU - .2); fill(c, '#5d8f4a'); }
    for (k = 0; k < 22; k++) { var a = k / 22 * TAU, rx = px + Math.cos(a) * pr * 1.05, ry = py + Math.sin(a) * pr * .82; c.save(); c.translate(rx, ry); c.rotate(a); rect(c, -m * .003, -m * .014, m * .006, m * .028, '#4c7032'); c.restore(); }
    // tufts of long grass: little starbursts of blades with seed heads
    var tuft = function (x, y, r) { for (var k2 = 0; k2 < 9; k2++) { var a2 = k2 / 9 * TAU + x; c.save(); c.translate(x, y); c.rotate(a2); poly(c, [-r * .1, 0, r * .1, 0, 0, -r], k2 % 2 ? '#5d8236' : '#6c9140'); c.restore(); } disc(c, x, y, r * .2, '#56782f'); oval(c, x + r * .5, y - r * .4, r * .12, r * .2, '#d9c27a'); };
    // the fence: posts and rails along a field edge, broken in two places, grass growing over it
    var fy0 = h * (A > 2 ? .44 : .4), fence = function (t) { return [lerp(w * .02, w * (A > 2 ? .7 : .62), t), fy0 + Math.sin(t * 4) * m * .05]; };
    for (var i = 0; i < 12; i++) { var a3 = fence(i / 11), b3 = fence((i + 1) / 11); if (i < 11 && i !== 4 && i !== 8) { c.save(); c.translate(m * .006, m * .008); c.globalAlpha = .35; c.beginPath(); c.moveTo(a3[0], a3[1]); c.lineTo(b3[0], b3[1]); c.lineWidth = m * .008; c.strokeStyle = '#3e5a26'; c.stroke(); c.restore();
        c.beginPath(); c.moveTo(a3[0], a3[1]); c.lineTo(b3[0], b3[1]); c.lineWidth = m * .008; c.strokeStyle = '#9a7a52'; c.stroke(); }
      lifted(c, m, .8, '#3e5a26', .45, function (sc, sh) { c.beginPath(); c.roundRect(a3[0] - m * .012, a3[1] - m * .012, m * .024, m * .024, m * .004); fill(c, sh ? sc : '#7d6141'); }); if (i % 3 === 1) tuft(a3[0] + m * .02, a3[1] + m * .02, m * .045); }
    [[.1, .7], [.42, .3], [.6, .92], [.95, .15], [.25, .1], [.7, .62]].forEach(function (t) { tuft(w * t[0], h * t[1], m * .05); tuft(w * t[0] + m * .05, h * t[1] + m * .03, m * .035); });
    // a dog's prints wandering across the fields
    var paw = function (x, y, s, ang) { c.save(); c.translate(x, y); c.rotate(ang); oval(c, 0, s * .2, s * .32, s * .26, '#5f7d3c'); [[-.32, -.18], [-.12, -.36], [.12, -.36], [.32, -.18]].forEach(function (q) { oval(c, q[0] * s, q[1] * s, s * .11, s * .14, '#5f7d3c'); }); c.restore(); };
    var tr = function (t) { return [lerp(w * .05, w * .95, t), h * (.75 - t * .3 + Math.sin(t * 9) * .1)]; };
    for (i = 0; i < Math.round(w / (m * .1)); i++) { var t = i / Math.round(w / (m * .1)), q1 = tr(t), q2 = tr(Math.min(1, t + .01)), ang = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]) + Math.PI / 2, side = i % 2 ? 1 : -1;
      paw(q1[0] + Math.cos(ang) * side * m * .026, q1[1] + Math.sin(ang) * side * m * .026, m * .05, ang); }
    // wildflowers in small clumps
    [[.33, .45, '#8f72c9'], [.62, .7, '#f6f1e0'], [.07, .45, '#f2c94c'], [.88, .9, '#8f72c9'], [.5, .35, '#f2c94c']].forEach(function (f) { for (var k3 = 0; k3 < 7; k3++) disc(c, w * f[0] + (R() - .5) * m * .1, h * f[1] + (R() - .5) * m * .07, m * (.006 + R() * .005), f[2]); });
  };

  /* ---- The Genesis: a star being born in a violet nebula; Atlas's sun and Arlan's moon hang small across the dark from it ---- */
  S.terrain_genesis = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, x0 = hx(w, h), sy = h * .42;
    bands(c, w, h, [[.25, '#0b0a23'], [.45, '#0f0d2c'], [.65, '#141136'], [1, '#191540']]);
    // the nebula: overlapping round clouds in three tones, swept round the new star
    var cloud = function (cx, cy, s, col) { [[0, 0, 1], [-.9, .2, .7], [.9, .15, .75], [-.4, -.35, .6], [.5, -.3, .55], [1.6, .3, .45], [-1.6, .35, .4]].forEach(function (b) { disc(c, cx + b[0] * s, cy + b[1] * s, b[2] * s, col); }); };
    cloud(x0 - m * .2, sy + m * .1, m * .32, '#211a4e'); cloud(x0 + m * .25, sy - m * .15, m * .26, '#211a4e');
    cloud(x0 - m * .12, sy + m * .06, m * .22, '#2e2066'); cloud(x0 + m * .18, sy - m * .1, m * .17, '#3a2478');
    cloud(x0 - m * .05, sy + m * .02, m * .12, '#53308f'); cloud(w * (A > 2 ? .3 : .2), h * .82, m * .2, '#1b2a55');
    var drifts = [[.2, .25], [.45, .6], [.62, .2], [.12, .7]];
    for (var i = 0, n = Math.round(w * h / 3600); i < n; i++) { var d = drifts[i % 4], g = R() < .65, x = g ? w * d[0] + (R() + R() + R() - 1.5) * m * .5 : R() * w, y = g ? h * d[1] + (R() + R() - 1) * m * .25 : R() * h;
      disc(c, x, y, R() < .07 ? m * .005 + 1 : .6 + R() * .8, R() < .1 ? '#ffd9f2' : '#d6dbff'); }
    // the star: stepped rings instead of a glow, a tilted disc of matter, and a four-point flare
    [[.21, '#3d2a7c'], [.15, '#5e3a98'], [.1, '#a45cc4'], [.065, '#ffc4ea'], [.035, '#ffffff']].forEach(function (r) { disc(c, x0, sy, m * r[0], r[1]); });
    c.save(); c.translate(x0, sy); c.rotate(-.35); c.beginPath(); c.ellipse(0, 0, m * .3, m * .055, 0, 0, TAU); c.ellipse(0, 0, m * .2, m * .032, 0, 0, TAU); c.fillStyle = '#e7a8ff'; c.globalAlpha = .55; c.fill('evenodd'); c.globalAlpha = 1; c.restore();
    poly(c, [x0 - m * .32, sy, x0, sy - m * .008, x0 + m * .32, sy, x0, sy + m * .008], '#ffe7fa'); poly(c, [x0, sy - m * .24, x0 + m * .007, sy, x0, sy + m * .24, x0 - m * .007, sy], '#ffe7fa');
    // Atlas's sun and Arlan's moon, small and far, facing each other
    var ax = w * (A > 2 ? .14 : .16); disc(c, ax, h * .74, m * .06, '#ffcf6a'); disc(c, ax - m * .015, h * .74 - m * .015, m * .025, '#ffe39c');
    var mx = w * (A > 2 ? .3 : .34), my = h * .22; disc(c, mx, my, m * .045, '#cfd6ff'); disc(c, mx + m * .02, my - m * .012, m * .04, '#0f0d2c');
  };

  /* ---- Darkside of the Moon, from above: the moon's surface split by the day-night line. A strip of day on the left, then the dark side, where only the crater rims near the line still catch the sun ---- */
  S.terrain_darkside_moon = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, tx = w * (A > 2 ? .2 : .26);
    rect(c, 0, 0, w, h, '#14141e');
    [[.6, .3, .3, .2], [.3, .75, .25, .18], [.85, .7, .2, .2]].forEach(function (f, i) { blob(c, w * f[0], h * f[1], m * f[2], m * f[3], .12, .08, i); fill(c, '#16161f'); });
    // the day side, bounded by a wavering terminator
    c.beginPath(); c.moveTo(-10, -10); for (var y = -10; y <= h + 10; y += 10) c.lineTo(tx + Math.sin(y / m * 3) * m * .04 + Math.sin(y / m * 7.3) * m * .015, y); c.lineTo(-10, h + 10); c.closePath(); fill(c, '#b9b19c');
    c.save(); c.beginPath(); c.rect(0, 0, tx + m * .06, h); c.clip(); [[.04, .4, .14, .2], [.12, .1, .1, .08]].forEach(function (f, i) { blob(c, w * f[0], h * f[1], m * f[2], m * f[3], .14, .1, i + 4); fill(c, '#a69f8b'); }); c.restore();
    // craters: on the day side each one is a bowl with its shadow inside; across the line, only a rim of light shows on the side facing the sun
    var C = [[.06, .2, .09], [.14, .7, .13], [.3, .4, .1], [.36, .85, .07], [.48, .2, .16], [.6, .66, .11], [.74, .3, .08], [.84, .8, .14], [.95, .45, .1], [.24, .08, .05], [.68, .95, .06], [.4, .62, .05], [.9, .12, .06]];
    C.forEach(function (k, i) { var cx = w * k[0], cy = h * k[1], r = m * k[2], lit = cx < tx;
      if (lit) { disc(c, cx, cy, r * 1.08, '#cbc4b0'); disc(c, cx, cy, r, '#a39b86'); c.save(); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.clip(); disc(c, cx + r * .35, cy + r * .1, r * .95, '#8a8371'); c.restore(); }
      else { var near = Math.max(0, 1 - (cx - tx) / (w * .35)); disc(c, cx, cy, r, '#16161f'); disc(c, cx + r * .1, cy + r * .08, r * .85, '#131319');
        if (near > 0) { c.beginPath(); c.arc(cx, cy, r * 1.06, Math.PI * .62, Math.PI * 1.38); c.arc(cx, cy, r * .96, Math.PI * 1.38, Math.PI * .62, true); c.closePath(); fill(c, near > .5 ? '#8c8573' : '#4c4a46'); } } });
    // small pits peppering the day side, a few faint ones in the dark
    for (var i = 0; i < 40; i++) { var px = R() * w, py = R() * h, pr = m * (.006 + R() * .012); if (px < tx) { disc(c, px, py, pr, '#a39b86'); disc(c, px + pr * .3, py, pr * .7, '#8a8371'); } else if (R() < .4) disc(c, px, py, pr, '#18181f'); }
  };

  /* ---- Server Room, from above: a tiled floor, rows of racks with their LEDs along the front edge, cable runs between them, a lit cold aisle down the middle ---- */
  S.terrain_server_room = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, ts = m * .09;
    rect(c, 0, 0, w, h, '#0c2620');
    for (var ty = 0, r = 0; ty < h; ty += ts, r++) for (var tx = (r % 2) * ts, q = 0; tx < w; tx += ts * 2, q++) rect(c, tx, ty, ts, ts, '#0e2b24');
    // the cold aisle: a lit strip of floor across the middle
    var ay = h * .5, ah = m * .16; rect(c, 0, ay - ah / 2, w, ah, '#123a31');
    for (var x = ts * .3; x < w; x += ts * 2) for (var vy = -1; vy <= 1; vy += 2) for (var sl = 0; sl < 4; sl++) rect(c, x + sl * ts * .16, ay + vy * ah * .22 - ts * .14, ts * .08, ts * .28, '#185244');
    // racks: rows of cabinets above and below the aisle, a gap where a row is broken by a door
    var row = function (y, hh, front) { var x = -ts * R(), i = 0; while (x < w + ts) { var rw = m * (.1 + R() * .05); if (i % 7 === 3) { x += rw * 1.2; i++; continue; }
        lifted(c, m, 1.2, '#04110d', .6, function (sc, sh) { c.beginPath(); c.roundRect(x, y, rw - m * .008, hh, m * .008); fill(c, sh ? sc : (i % 2 ? '#174237' : '#1a4a3e')); });
        for (var v = 1; v < 5; v++) rect(c, x + m * .01, y + hh * v / 5, rw - m * .028, m * .004, '#11352c');
        for (var l = 0; l < 4; l++) { var on = R(), col = on < .1 ? '#ffc94d' : on < .6 ? '#55f2b3' : on < .8 ? '#4de1ff' : '#1d5446'; rect(c, x + m * .012 + l * (rw - m * .03) / 4, front > 0 ? y + hh - m * .012 : y + m * .006, m * .01, m * .006, col); }
        x += rw; i++; } };
    var hh = m * .17; row(ay - ah / 2 - hh - m * .015, hh, 1); row(ay + ah / 2 + m * .015, hh, -1);
    row(ay - ah / 2 - hh * 2 - m * .12, hh, -1); row(ay + ah / 2 + hh + m * .12, hh, 1);
    // cable runs in the hot aisles, bundled and curving
    [[ay - ah / 2 - hh - m * .07, 1], [ay + ah / 2 + hh + m * .07, 2]].forEach(function (cb) { for (var k = 0; k < 3; k++) { c.beginPath(); for (var x2 = -10; x2 <= w + 10; x2 += 12) c.lineTo(x2, cb[0] + Math.sin(x2 / m * 3 + cb[1] + k) * m * .012 + (k - 1) * m * .012);
        c.lineWidth = m * .008; c.strokeStyle = ['#081c17', '#0a241e', '#103229'][k]; c.stroke(); } });
    // the core unit at the right, a square cabinet with a lit ring
    var cx = w * (A > 2 ? .86 : .82); lifted(c, m, 1.6, '#04110d', .6, function (sc, sh) { c.beginPath(); c.roundRect(cx - m * .09, ay - m * .09, m * .18, m * .18, m * .02); fill(c, sh ? sc : '#1d5446'); });
    disc(c, cx, ay, m * .066, '#0b231d'); for (var bl = 0; bl < 5; bl++) { c.save(); c.translate(cx, ay); c.rotate(bl / 5 * TAU + .3); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(m * .05, -m * .02, m * .058, m * .012); c.quadraticCurveTo(m * .03, m * .012, 0, 0); fill(c, '#2c7a62'); c.restore(); }
    disc(c, cx, ay, m * .014, '#55f2b3'); rect(c, cx - m * .075, ay + m * .07, m * .03, m * .006, '#55f2b3'); rect(c, cx - m * .04, ay + m * .07, m * .012, m * .006, '#ffc94d');
  };


  // ---- three general Terrains, Tismtopia biomes: the Snowy Forest, the Luminescent Caverns and the Deep Void (approved art, ported unchanged from
  //      review/terrains/approved/). Each is copied in as it was approved.
  function qpath(P0, P1, P2) { return function (t) { var u = 1 - t; return [u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0], u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]]; }; } // a quadratic curve as a path(t)
  // a snow-laden fir from the side, no two alike: H tall, W across its lowest boughs, leaning `lean` (sideways drift per unit of height), n tiers.
  // Each tier is a drooping bough with ragged needle tips along its underside and snow heaped on top, a clump hanging off each end.
  // col: [needles, needles in shade, snow, snow in shade, trunk]
  function fir(c, x, base, H, W, lean, R, col, n) {
    n = n || 5 + Math.floor(R() * 3); var trunk = H * .07, body = H - trunk, i, j;
    rect(c, x - W * .035, base - trunk - 1, W * .07, trunk + 2, col[4]);
    for (i = 0; i < n; i++) {
      var f = i / n, yb = base - trunk - f * body * .86, th = body / n * 1.75, cx = x + lean * (base - yb),
        ww = W * .5 * Math.pow(1 - f, .8) * (.78 + R() * .44) + W * .035, dl = ww * (.1 + R() * .16), dr = ww * (.08 + R() * .16),
        top = [cx + lean * th, yb - th], L = [cx - ww, yb + dl], Rr = [cx + ww, yb + dr], k = 3 + Math.round(ww / (W * .1)), D = [];
      for (j = 0; j <= k + 1; j++) D.push(R());
      var bough = function () { c.beginPath(); c.moveTo(top[0], top[1]); c.quadraticCurveTo(cx - ww * .28, yb - th * .3, L[0], L[1]);
        for (var q = 1; q <= k; q++) { var u = q / k, um = u - (.35 + D[q] * .3) / k, by = lerp(L[1], Rr[1], u) - ww * (.05 + D[q] * .05) * Math.sin(u * Math.PI); c.lineTo(lerp(L[0], Rr[0], um), lerp(L[1], Rr[1], um) + ww * (.06 + D[q] * .13)); c.lineTo(lerp(L[0], Rr[0], u), by); }
        c.quadraticCurveTo(cx + ww * .28, yb - th * .3, top[0], top[1]); c.closePath(); };
      var half = [top[0], top[1] - 2, cx + ww * 1.6, top[1], cx + ww * 1.6, yb + ww, cx + ww * .12, yb + ww];
      bough(); fill(c, col[0]); c.save(); bough(); c.clip(); poly(c, half, col[1]);
      // snow heaped on the bough, down to a wavy line a little above its tips, deepest near the trunk
      c.beginPath(); c.moveTo(L[0] - 2, top[1] - th); c.lineTo(Rr[0] + 2, top[1] - th);
      for (j = 0; j <= k; j++) { var u2 = j / k; c.lineTo(lerp(Rr[0], L[0], u2), lerp(Rr[1], L[1], u2) - ww * (.2 + .16 * Math.sin(u2 * Math.PI)) + (D[j] - .5) * ww * .1); }
      c.closePath(); c.save(); c.clip(); rect(c, cx - ww * 1.7, top[1] - th, ww * 3.4, th * 3, col[2]); poly(c, half, col[3]); c.restore(); c.restore();
    }
  }

  // a fir from straight above: three tiers of soft-pointed boughs (each a ring of rounded lobes), smaller and lighter toward the top; snow covers each tier
  // except a crescent of green on the side away from the low sun; the whole tree's shadow falls down and to the right
  function seg(c, a, b, lw, col) { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineWidth = lw; c.strokeStyle = col; c.stroke(); }
  function firTop(c, x, y, r, ph) { var lobe = function (rr, n, rot, dx, dy) { c.beginPath(); var a0 = rot - Math.PI / n; c.moveTo(x + dx + Math.cos(a0) * rr * .52, y + dy + Math.sin(a0) * rr * .52);
      for (var i = 0; i < n; i++) { var a = rot + i / n * TAU, b = a + Math.PI / n; c.quadraticCurveTo(x + dx + Math.cos(a) * rr * 1.42, y + dy + Math.sin(a) * rr * 1.42, x + dx + Math.cos(b) * rr * .52, y + dy + Math.sin(b) * rr * .52); } c.closePath(); };
    // no two alike: lobe count, number of tiers, how far up each tier reaches, how much snow sits on it, a slight squash and a blue or a green cast all vary per tree
    var hsh = function (k) { var v = Math.sin(ph * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }, n0 = 8 + Math.floor(hsh(1) * 5), tiers = hsh(2) < .22 ? 2 : 3, off = .07 + hsh(3) * .09, sq = .9 + hsh(4) * .2;
    var G = hsh(5) < .55 ? ['#1e3640', '#27464c', '#325659'] : ['#213a33', '#2b4a40', '#37594c'], S = ['#e0e5f0', '#edf0f6', '#f8f7fa'], T = [[1, n0, 0], [.64 + hsh(6) * .1, n0 - 1, .3 + hsh(9) * .3], [.36 + hsh(7) * .08, n0 - 3, .6 + hsh(10) * .4]].slice(0, tiers);
    c.save(); c.translate(x, y); c.rotate(hsh(11) * 3); c.scale(sq, 2 - sq); c.rotate(-hsh(11) * 3); c.translate(-x, -y);
    c.globalAlpha = .7; lobe(r, n0, ph, r * .45, r * .55); fill(c, '#bec4dc'); c.globalAlpha = 1;
    T.forEach(function (t, j) { var rr = r * t[0], rot = ph + t[2], n = Math.max(5, t[1]);
      lobe(rr, n, rot, 0, 0); fill(c, G[j]); c.save(); lobe(rr, n, rot, 0, 0); c.clip(); lobe(rr * .9, n, rot, -rr * off, -rr * (off + .02)); fill(c, S[j]); c.restore(); });
    if (tiers === 3) disc(c, x - r * .05, y - r * .06, r * .06, '#ffffff'); c.restore(); }
  /* ---- The Snowy Forest, from above: a clearing in deep snow under a low sun, so every tree throws a long blue shadow. A stand of firs crowds one side,
     a frozen pond lies on the other, and a line of footprints wanders across between them ---- */
  S.terrain_snowy_forest = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, x0 = hx(w, h), i, k;
    rect(c, 0, 0, w, h, '#ebe6ef');
    // drifts: long ridges, lit on top, blue on the side away from the sun
    [[.3, .16, .34, .09, .2], [.6, .84, .42, .11, -.15], [.9, .34, .2, .08, .5], [.1, .92, .26, .07, .1], [.5, .45, .18, .05, -.3], [.78, .06, .26, .06, .2]].forEach(function (f, j) {
      c.save(); c.translate(w * f[0], h * f[1]); c.rotate(f[4]); blob(c, m * .02, m * .028, m * f[2], m * f[3], .14, .1, j); fill(c, '#cdd0e3'); blob(c, 0, 0, m * f[2], m * f[3], .14, .1, j); fill(c, '#f6f2f4'); c.restore(); });
    // the pond: a raised lip of snow, its shadow falling in on the sun side, the ice, swept patches, a crack or two, snow blown across it
    var px = x0, py = h * .5, pr = m * .19;
    blob(c, px, py, pr * 1.2, pr * .92, .12, .08, 4); fill(c, '#f8f5f7'); blob(c, px, py, pr, pr * .76, .12, .08, 4); fill(c, '#9fbad4');
    c.save(); blob(c, px, py, pr, pr * .76, .12, .08, 4); c.clip(); blob(c, px + pr * .12, py + pr * .14, pr, pr * .76, .12, .08, 4); fill(c, '#b2cbe0');
    blob(c, px + pr * .2, py + pr * .05, pr * .45, pr * .22, .12, .08, 7); fill(c, '#cadced'); blob(c, px - pr * .35, py + pr * .3, pr * .3, pr * .12, .2, .1, 8); fill(c, '#eef2f7');
    c.lineCap = 'round'; c.lineWidth = Math.max(1, m * .0035); c.strokeStyle = '#dbe8f3'; c.beginPath(); c.moveTo(px - pr * .5, py - pr * .1); c.lineTo(px - pr * .1, py - pr * .02); c.lineTo(px + pr * .15, py + pr * .12); c.lineTo(px + pr * .55, py + pr * .1); c.moveTo(px - pr * .1, py - pr * .02); c.lineTo(px + pr * .05, py - pr * .3); c.stroke(); c.lineCap = 'butt'; c.restore();
    // reeds at the pond's edge, from above: little tufts of stalks fanning out, their brown seed heads at the tips, each with a shadow
    [[-.95, -.35], [-.8, -.6], [.9, .45], [.78, .62]].forEach(function (q, j) { var rx = px + q[0] * pr * 1.1, ry = py + q[1] * pr * .9; for (var s = 0; s < 5; s++) { var a = -2.4 + s * .5 + j, len = m * (.03 + (s % 3) * .01), ex = rx + Math.cos(a) * len, ey = ry + Math.sin(a) * len;
      seg(c, [rx + m * .006, ry + m * .008], [ex + m * .006, ey + m * .008], Math.max(1, m * .004), '#c3c8de'); seg(c, [rx, ry], [ex, ey], Math.max(1, m * .004), '#8a7a62'); if (s % 2 === 0) oval(c, ex, ey, m * .008, m * .006, '#6b4a3a'); } });
    // footprints wandering across the clearing toward the stand: a trodden line, then the prints, left, right
    var fp = qpath([w * (A > 2 ? .62 : .9), h * 1.05], [w * (A > 2 ? .5 : .55), h * .62], [w * (A > 2 ? .3 : .3), h * .42]);
    strip(c, fp, function () { return m * .02; }, '#e2deea', 50);
    for (i = 0; i < (A > 2 ? 26 : 16); i++) { var t = i / (A > 2 ? 26 : 16), p = fp(t), p2 = fp(Math.min(1, t + .01)), an = Math.atan2(p2[1] - p[1], p2[0] - p[0]); c.save(); c.translate(p[0] + Math.cos(an + Math.PI / 2) * m * .01 * (i % 2 ? 1 : -1), p[1] + Math.sin(an + Math.PI / 2) * m * .01 * (i % 2 ? 1 : -1)); c.rotate(an); oval(c, 0, 0, m * .011, m * .0055, '#b7bdd8'); c.restore(); }
    // boulders under snow caps
    [[.46, .14, .04], [.72, .9, .05], [.97, .62, .035]].forEach(function (b, j) { var bx = w * b[0], by = h * b[1], br = m * b[2]; oval(c, bx + br * .6, by + br * .45, br * 1.3, br * .5, '#c3c8de'); blob(c, bx, by, br, br * .8, .14, .1, j); fill(c, '#4f5270'); blob(c, bx - br * .15, by - br * .22, br * .9, br * .6, .16, .1, j + 3); fill(c, '#f7f3f5'); });
    // the firs: a stand crowding one side, a small group across the clearing, one or two strays; never on the pond or the path
    var T = [], stand = function (cx, cy, rx, ry, n, s0, s1) { for (var q = 0; q < n; q++) { var a = R() * TAU, d = Math.sqrt(R()), tx = cx + Math.cos(a) * d * rx, ty = cy + Math.sin(a) * d * ry;
      if (Math.hypot((tx - px) / (pr * 1.5), (ty - py) / (pr * 1.25)) < 1) continue; T.push([tx, ty, m * lerp(s0, s1, R())]); } };
    stand(w * (A > 2 ? .13 : .14), h * .52, A > 2 ? m * .62 : w * .22, h * .58, A > 2 ? 40 : 30, A > 2 ? .1 : .065, A > 2 ? .21 : .13);
    stand(w * (A > 2 ? .72 : .66), h * .1, m * .16, m * .09, 5, .08, .14); stand(w * .96, h * .86, m * .1, m * .12, 3, .1, .16);
    [[.42, .86, .13], [.56, .24, .09], [.34, .1, .1]].forEach(function (p) { T.push([w * p[0], h * p[1], m * p[2] * (A > 2 ? 1 : .7)]); });
    // the firs, seen from straight above: tiers of soft-pointed boughs, smaller toward the top, snow lying on the sunward side of each; a soft shadow down and to the right
    T.sort(function (p, q) { return p[1] - q[1]; }).forEach(function (t, j) { firTop(c, t[0], t[1], t[2] * .74, j * 1.7); });
  };

  // (the approved Deep Void, locked as rendered in biomes-polish-3-deep-void) a lone islet adrift: turf on top, a cliff of layered rock below it, the underside narrowing to a point with roots trailing, one bare tree.
  // col: [turf, turf lit, cliff, cliff shade, underside, underside shade, roots/tree]
  function isletV(c, x, y, s, col) {
    var U = [x - s, y + s * .05, x - s * .72, y + s * .34, x - s * .42, y + s * .52, x - s * .24, y + s * .86, x + s * .02, y + s * 1.25, x + s * .2, y + s * .8, x + s * .48, y + s * .52, x + s * .78, y + s * .3, x + s, y + s * .05];
    poly(c, U, col[4]); poly(c, [x + s * .02, y + s * 1.25, x + s * .2, y + s * .8, x + s * .48, y + s * .52, x + s * .78, y + s * .3, x + s, y + s * .05, x + s * .25, y + s * .2], col[5]);
    [[-.3, .7, .3], [-.12, .95, .35], [.1, 1.05, .25], [.32, .6, .3]].forEach(function (r) { strip(c, function (t) { return [x + r[0] * s + Math.sin(t * 5 + r[0] * 9) * s * .04, y + (r[1] + t * r[2]) * s]; }, function (t) { return s * .018 * (1 - t) + .4; }, col[6], 12); });
    var cliff = function () { c.beginPath(); c.ellipse(x, y, s, s * .3, 0, 0, Math.PI); c.lineTo(x - s, y + s * .1); for (var k = 0; k <= 10; k++) c.lineTo(x - s + k * s * .2, y + s * (.14 + (k % 2 ? .1 : .04)) + Math.sin(k * 1.3) * s * .05 + Math.sin(k / 10 * Math.PI) * s * .22); c.closePath(); };
    cliff(); fill(c, col[2]); c.save(); cliff(); c.clip(); rect(c, x + s * .15, y - s, s * 2, s * 2, col[3]); c.globalAlpha = .5; c.beginPath(); c.ellipse(x, y + s * .12, s, s * .24, 0, 0, Math.PI); c.lineWidth = s * .02; c.strokeStyle = col[5]; c.stroke(); c.globalAlpha = 1; c.restore();
    blob(c, x, y, s, s * .3, .07, .05, 2); fill(c, col[0]); blob(c, x - s * .42, y - s * .08, s * .26, s * .07, .14, .08, 4); fill(c, col[1]); blob(c, x + s * .1, y - s * .14, s * .18, s * .05, .14, .08, 6); fill(c, col[1]);
    for (var g = 0; g < 9; g++) { var gx = x - s * .9 + g * s * .22, gy = y + Math.sqrt(Math.max(0, 1 - Math.pow((gx - x) / s, 2))) * s * .3; poly(c, [gx - s * .02, gy, gx + s * .02, gy, gx + s * (g % 2 ? .01 : -.015), gy - s * (.05 + (g % 3) * .025)], col[1]); }
    // the tree: a bent trunk and a few bare branches
    var tx = x + s * .3, ty = y - s * .02; c.lineCap = 'round'; c.strokeStyle = col[6];
    [[0, 0, -.08, -.62, .045], [-.05, -.36, -.34, -.58, .022], [-.07, -.5, .14, -.8, .02], [-.03, -.26, .2, -.42, .018], [-.28, -.55, -.38, -.72, .012], [.1, -.7, .2, -.78, .01]].forEach(function (b) { c.lineWidth = s * b[4]; c.beginPath(); c.moveTo(tx + b[0] * s, ty + b[1] * s); c.lineTo(tx + b[2] * s, ty + b[3] * s); c.stroke(); }); c.lineCap = 'butt'; }
  // a fragment of rock adrift, lit on its top left
  function shard(c, x, y, r, ph, lit, dark) { jag(c, x, y, r, r * .78, 9, .2, ph); fill(c, dark); c.save(); jag(c, x, y, r, r * .78, 9, .2, ph); c.clip(); jag(c, x - r * .3, y - r * .34, r, r * .78, 9, .2, ph); fill(c, lit); c.restore(); }
  // nebula mist streaming along path(t): puffs drawn as ovals along its direction, thinning toward t = 1. cols: [body, lit, highlight]
  function mist(c, path, T, cols, R, n) { var L = [], i, k; for (i = 0; i <= n; i++) { var t = i / n, p = path(t), q = path(Math.min(1, t + .01)), a = Math.atan2(q[1] - p[1], q[0] - p[0]); L.push([p[0], p[1], a, T * Math.pow(1 - t, 1.1) + 1, R(), R(), R()]); }
    for (k = 0; k < 3; k++) L.forEach(function (s, j) { if (k === 2 && j % 3) return; var r = s[3] * [.62, .4, .2][k] * (.7 + s[4] * .6), off = [0, -.3, -.42][k] * s[3] + (s[5] - .5) * s[3] * .25;
      c.save(); c.translate(s[0] - Math.sin(s[2]) * off, s[1] + Math.cos(s[2]) * off); c.rotate(s[2] + (s[6] - .5) * .3); oval(c, 0, 0, r * 1.9, r, cols[k]); c.restore(); }); }
  var ISLE_V = ['#3f4866', '#5d6a8c', '#2c3250', '#20253c', '#1a1e31', '#121626', '#141828'];

  /* ---- The Deep Void, from above: the dark the story is set in. Long arms of nebula mist curl slowly in toward one deeper dark off to the side, star dust caught along them;
     far from it a lone islet drifts, and a thin stream of its stones is already on its way in ---- */
  S.terrain_deep_void = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, ex = hx(w, h), ey = h * .45, i, k;
    rect(c, 0, 0, w, h, '#05060f');
    for (i = 0; i < Math.round(w * h / 4200); i++) disc(c, R() * w, R() * h, .4 + R() * .5, '#4e5d7c');
    // the arms: each a broad swathe wide where it comes in from beyond the edge, narrowing to nothing at the eye, its outer side lit faintly
    var far = Math.max(w, h) * .9, arms = [[3.3, 1.3, m * .4, '#0c1427', '#14223b', '#22365a'], [4.6, 1.2, m * .3, '#141329', '#211f3e', '#33305a'], [.6, 1.35, m * .38, '#0d172c', '#152541', '#24395e'], [2.1, 1.1, m * .22, '#0c1426', '#14213a', '#203353']];
    arms.forEach(function (a, j) { var st = [ex + Math.cos(a[0]) * far * (A > 2 ? 1.2 : 1), ey + Math.sin(a[0]) * far * .7], cr = [ex + Math.cos(a[0] + a[1]) * far * .45, ey + Math.sin(a[0] + a[1]) * far * .35], path = qpath(st, cr, [ex, ey]);
      mist(c, path, a[2], [a[3], a[4], a[5]], R, 120);
      // star dust caught along it, of every size
      for (k = 0; k < Math.round(w * h / 9000); k++) { var t = Math.pow(R(), .8) * .92, p = path(t), sp = a[2] * (1 - t) * .7; disc(c, p[0] + (R() + R() - 1) * sp, p[1] + (R() + R() - 1) * sp, R() < .08 ? m * .005 + .5 : .4 + R() * .9, R() < .25 ? '#d7c7de' : R() < .6 ? '#a9b8d6' : '#6d7fa6'); } });
    // the eye: the darkest place, a faint broken ring round it
    disc(c, ex, ey, m * .03, '#030409');
    c.lineCap = 'round'; c.globalAlpha = .7; c.lineWidth = Math.max(1, m * .004); c.strokeStyle = '#33476b'; c.beginPath(); c.arc(ex, ey, m * .085, 3.5, 5.7); c.stroke(); c.globalAlpha = .4; c.beginPath(); c.arc(ex, ey, m * .13, .3, 1.9); c.stroke(); c.globalAlpha = 1; c.lineCap = 'butt';
    // the islet, far out, and the stream of its stones curling in
    var ix = w * (A > 2 ? .22 : .2), iy = h * .62, is = m * .13, st = qpath([ix + is * .9, iy + is * .3], [lerp(ix, ex, .5), ey + m * .35], [ex - m * .06, ey + m * .03]);
    for (k = 0; k < 9; k++) { var u = (k + .5) / 9, q = st(u); shard(c, q[0] + Math.sin(k * 2.1) * m * .02, q[1] + Math.cos(k * 1.7) * m * .02, m * (.03 * (1 - u) + .006), k, '#4a5373', '#1f2438'); }
    for (k = 0; k < 30; k++) { var u2 = R(), q2 = st(u2); disc(c, q2[0] + (R() - .5) * m * .05, q2[1] + (R() - .5) * m * .05, .5 + R() * .8, '#8a97b6'); }
    isletV(c, ix, iy, is, ISLE_V);
    shard(c, w * (A > 2 ? .5 : .62), h * .12, m * .035, 3, '#3f4867', '#1b1f33'); shard(c, w * (A > 2 ? .92 : .9), h * .88, m * .05, 5, '#3f4867', '#1b1f33');
  };


  // ---- Luminescent Caverns: approved art (review/terrains/approved/caverns-approved.js, SHA256 191311EF...), its body unchanged, kept in its own
  //      scope because its helpers share names with this file's but draw differently. Only the review page's paint hook is left out. ----
  var CAV = (function () {
  'use strict';
  var TAU = Math.PI * 2;
  function lerp(a, b, t) { return a + (b - a) * t; }
  function fill(c, col) { c.fillStyle = col; c.fill(); }
  function disc(c, x, y, r, col) { c.beginPath(); c.arc(x, y, r, 0, TAU); fill(c, col); }
  function oval(c, x, y, rx, ry, col, rot) { c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, TAU); fill(c, col); }
  function rect(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }
  function poly(c, p, col) { c.beginPath(); c.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); fill(c, col); }
  // a vertical gradient: [[at, colour], ...]; only for the haze of the far hall
  function grad(c, w, h, list) { var g = c.createLinearGradient(0, 0, 0, h); list.forEach(function (s) { g.addColorStop(s[0], s[1]); }); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  function hx(w, h, left) { var A = w / h, f = A > 2.2 ? .8 : A > 1.25 ? .73 : .7; return w * (left ? 1 - f : f); }
  // a smooth open line through points (quadratics through the midpoints)
  function smooth(c, P) { c.lineTo(P[0][0], P[0][1]); for (var i = 1; i < P.length - 1; i++) c.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); c.lineTo(P[P.length - 1][0], P[P.length - 1][1]); }
  // a smooth closed shape through points
  function loopPath(c, P) { var n = P.length, i; c.beginPath(); c.moveTo((P[n - 1][0] + P[0][0]) / 2, (P[n - 1][1] + P[0][1]) / 2); for (i = 0; i < n; i++) { var a = P[i], b = P[(i + 1) % n]; c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } c.closePath(); }
  function shape(c, P, col) { loopPath(c, P); fill(c, col); }
  function moved(P, dx, dy) { return P.map(function (p) { return [p[0] + dx, p[1] + dy]; }); }
  // an organic loop round (cx, cy): its radius swayed by two slow waves, never noise
  function loop(cx, cy, rx, ry, a1, a2, ph, n) { var P = [], i; n = n || 16; for (i = 0; i < n; i++) { var t = i / n * TAU, k = 1 + a1 * Math.sin(t * 2 + ph) + a2 * Math.sin(t * 3 + ph * 1.7); P.push([cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k]); } return P; }
  function F(w, h, L) { return L.map(function (p) { return [p[0] * w, p[1] * h]; }); }
  // a land layer whose top edge runs through P, filled down past the bottom
  function ground(c, h, P, col) { c.beginPath(); c.moveTo(P[0][0], h + 4); smooth(c, P); c.lineTo(P[P.length - 1][0], h + 4); c.closePath(); fill(c, col); }
  function hull(pts) { pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); var cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }, lo = [], up = [], i;
    for (i = 0; i < pts.length; i++) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
    for (i = pts.length - 1; i >= 0; i--) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
    lo.pop(); up.pop(); return lo.concat(up); }
  function polyP(c, P, col) { c.beginPath(); P.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.closePath(); fill(c, col); }
  // a hanging stalactite, smooth
  function drip(c, x, top, len, sw, bend, col) { c.beginPath(); c.moveTo(x - sw, top); c.quadraticCurveTo(x - sw * .25, top + len * .55, x + bend, top + len); c.quadraticCurveTo(x + sw * .45, top + len * .5, x + sw, top); c.closePath(); fill(c, col); }

  // ---- the palette: deep violet rock, teal crystal and water light, magenta fungi
  var ROCK = ['#0b0918', '#130f26', '#1b1636', '#241d46', '#2e2657', '#3a316b', '#4a4282', '#5d5a9c'];
  var GEM = ['#1d8f9a', '#45c6c4', '#93f1e6', '#e6fffb']; // shade, body, lit, highlight
  var CAP = ['#7d2273', '#c93594', '#f06bb8', '#ffc6e7', '#ffe6f4']; // shade, cap, cap lit, gills glow, spots
  var STEM = ['#e3d6f2', '#aa96cd'];

  // ---- eye-level pieces
  // a big chunky crystal standing at (x, y): a wide hexagonal body showing three faces, a blunt faceted tip, one highlight edge.
  // wd wide, ht to the shoulder, leaning `tilt`; its foot is buried, so draw the ground over it
  function gemV(c, x, y, wd, ht, tilt, pal) {
    pal = pal || GEM; c.save(); c.translate(x, y); c.rotate(tilt);
    var a = -wd / 2, b = -wd * .13, d = wd * .22, e = wd / 2, hs = -ht, hc = -ht - wd * .13, tx = wd * .04, tip = -ht - wd * .5, ft = wd * .4;
    poly(c, [a, ft, e, ft, e, hs, tx, tip, a, hs], pal[0]);           // the whole silhouette, in shade (the right face)
    poly(c, [a, ft, b, ft, b, hc, a, hs], pal[1]);                    // left face
    poly(c, [b, ft, d, ft, d, hc, b, hc], pal[2]);                    // front face, facing us and the light
    poly(c, [a, hs, b, hc, tx, tip], pal[2]);                         // tip facets
    poly(c, [b, hc, d, hc, tx, tip], pal[3]);
    poly(c, [d, hc, e, hs, tx, tip], pal[1]);
    poly(c, [b, ft, b + wd * .05, ft, b + wd * .05, hc + wd * .02, b, hc], pal[3]); // one highlight edge
    c.restore(); }

  // ---- top-down pieces. The glow at L = [x, y] is the one light: what faces it is lit, shadows fall away from it.
  function away(L, x, y) { var dx = x - L[0], dy = y - L[1], d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; }
  // a big crystal from straight above: its broad hexagonal top, a blunt tip (a small flat facet in the middle and six sloping facets round it),
  // the facets facing the light lit, the rest in shade, one bright edge; its shadow thrown away from the light
  function gemTop(c, x, y, r, rot, L, sh, shadowCol, body) {
    var u = away(L, x, y), la = Math.atan2(-u[1], -u[0]), V = [], v = [], i, k = .34, ox = -u[0] * r * .17, oy = -u[1] * r * .17;
    for (i = 0; i < 6; i++) { var a = rot + i / 6 * TAU; V.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); v.push([x + ox + Math.cos(a) * r * k, y + oy + Math.sin(a) * r * k]); }
    body = body || 0; if (sh) { var S = V.concat(V.map(function (p) { return [p[0] + u[0] * r * (sh + body), p[1] + u[1] * r * (sh + body)]; })); c.globalAlpha = .6; polyP(c, hull(S), shadowCol || ROCK[0]); c.globalAlpha = 1; }
    if (body) polyP(c, hull(V.concat(V.map(function (p) { return [p[0] + u[0] * r * body, p[1] + u[1] * r * body]; }))), '#17707c'); // the body, going back into the rock, in shade
    polyP(c, V, GEM[0]);
    var best = -2, bi = 0;
    for (i = 0; i < 6; i++) { var mid = rot + (i + .5) / 6 * TAU, lit = Math.cos(mid - la); if (lit > best) { best = lit; bi = i; }
      polyP(c, [V[i], V[(i + 1) % 6], v[(i + 1) % 6], v[i]], lit > .25 ? GEM[2] : lit > -.45 ? GEM[1] : GEM[0]); }
    polyP(c, v, GEM[3]);
    var p0 = V[bi], p1 = V[(bi + 1) % 6], q0 = [lerp(p0[0], v[bi][0], .2), lerp(p0[1], v[bi][1], .2)], q1 = [lerp(p1[0], v[(bi + 1) % 6][0], .2), lerp(p1[1], v[(bi + 1) % 6][1], .2)];
    polyP(c, [p0, p1, q1, q0], GEM[3]); }
  // a mushroom cap from straight above: round, lit on the side toward the light, a few pale spots; its shadow falls away from the light
  function capTop(c, x, y, r, L, sh) {
    var u = away(L, x, y);
    if (sh) { c.globalAlpha = .55; disc(c, x + u[0] * r * sh, y + u[1] * r * sh, r * .96, ROCK[0]); c.globalAlpha = 1; }
    disc(c, x, y, r * 1.06, CAP[3]); // the glowing gills just showing round the rim
    disc(c, x, y, r, CAP[1]);
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); disc(c, x + u[0] * r * .55, y + u[1] * r * .55, r * .95, CAP[0]); disc(c, x - u[0] * r * .45, y - u[1] * r * .45, r * .5, CAP[2]); c.restore();
    disc(c, x + r * .12, y - r * .18, r * .13, CAP[4]); disc(c, x - r * .3, y + r * .22, r * .1, CAP[4]); disc(c, x + r * .3, y + r * .28, r * .08, CAP[4]); }

  // ---- the card and the board scenes

  // a rock pillar joining roof to floor: wide at the top, a waist, wide at the foot; its face toward the light (on the right) lit
  function pillar(c, x, top, bot, wt, ww, wb, col, lit, band) {
    var my = lerp(top, bot, .48), k = 2 * ww - (wt + wb) / 2, P = function (dx) { c.beginPath(); c.moveTo(x - wt + dx, top); c.quadraticCurveTo(x - k + dx, my, x - wb + dx, bot); c.lineTo(x + wb + dx, bot); c.quadraticCurveTo(x + k + dx, my, x + wt + dx, top); c.closePath(); };
    P(0); fill(c, lit); c.save(); P(0); c.clip(); P(-band); fill(c, col); c.restore(); }
  // a cone of rock standing on the ground, lit down its right side
  function cone(c, x, y, wd, ht, lean, col, lit) { var t = [x + lean * ht, y - ht];
    c.beginPath(); c.moveTo(x - wd / 2, y + 2); c.quadraticCurveTo(x - wd * .18, y - ht * .5, t[0], t[1]); c.quadraticCurveTo(x + wd * .2, y - ht * .5, x + wd / 2, y + 2); c.closePath(); fill(c, col);
    c.beginPath(); c.moveTo(x + wd * .12, y + 2); c.quadraticCurveTo(x + wd * .1, y - ht * .5, t[0], t[1]); c.quadraticCurveTo(x + wd * .2, y - ht * .5, x + wd / 2, y + 2); c.closePath(); fill(c, lit); }

  // a glowing mushroom from the side, finished: a thick stem that curves and tapers, flaring at the foot; a round domed cap whose rim droops a little,
  // the gills glowing beneath it; shaded on the left, lit on the right toward the crystals, a few pale spots. s = height, lean = tip drift per unit of height, k = cap half-width per unit of height
  function shroom(c, x, y, s, lean, k) {
    k = k || .34; var cw = s * k, ch = cw * .82, cx = x + lean * s, cy = y - s + ch * .9, st = cw * .24, sf = st * 1.55, b = lean * s * .5;
    var stem = function (l) { c.beginPath(); c.moveTo(x - sf * l, y + 1); c.bezierCurveTo(x - st * l * 1.1, y - (y - cy) * .25, x - st * l + b, y - (y - cy) * .65, cx - st * .85 * l, cy + ch * .05); c.lineTo(cx + st * .85, cy + ch * .05);
      c.bezierCurveTo(x + st + b, y - (y - cy) * .65, x + st * 1.1, y - (y - cy) * .25, x + sf, y + 1); c.closePath(); };
    stem(1); fill(c, STEM[1]); stem(-.2); fill(c, STEM[0]);
    oval(c, cx, cy + ch * .06, cw * .78, ch * .13, CAP[3]);
    var cap = function () { c.beginPath(); c.moveTo(cx - cw, cy + ch * .04); c.bezierCurveTo(cx - cw * 1.02, cy - ch * .7, cx - cw * .55, cy - ch, cx + cw * .04, cy - ch); c.bezierCurveTo(cx + cw * .6, cy - ch, cx + cw * 1.02, cy - ch * .7, cx + cw, cy + ch * .04);
      c.quadraticCurveTo(cx + cw * .86, cy + ch * .14, cx + cw * .62, cy + ch * .06); c.quadraticCurveTo(cx, cy - ch * .08, cx - cw * .62, cy + ch * .06); c.quadraticCurveTo(cx - cw * .86, cy + ch * .14, cx - cw, cy + ch * .04); c.closePath(); };
    cap(); fill(c, CAP[1]); c.save(); cap(); c.clip(); oval(c, cx - cw * 1.05, cy - ch * .1, cw * .9, ch * 1.3, CAP[0]); oval(c, cx + cw * .34, cy - ch * .72, cw * .42, ch * .16, CAP[2], .45); c.restore();
    [[-.18, -.62, .13], [.32, -.42, .1], [-.58, -.3, .08], [.08, -.2, .07], [.66, -.14, .06]].forEach(function (p) { oval(c, cx + cw * p[0], cy + ch * p[1], cw * p[2], cw * p[2] * .78, CAP[4]); }); }

  // a stalagmite from above, lit on the side toward the light, its shadow a long tapering wedge thrown away from it
  function spikeTop(c, x, y, r, L) {
    var u = away(L, x, y), px = -u[1], py = u[0], len = r * 3.2;
    c.globalAlpha = .5; c.beginPath(); c.moveTo(x + px * r * .95, y + py * r * .95); c.quadraticCurveTo(x + u[0] * len * .55 + px * r * .6, y + u[1] * len * .55 + py * r * .6, x + u[0] * len, y + u[1] * len); c.quadraticCurveTo(x + u[0] * len * .55 - px * r * .6, y + u[1] * len * .55 - py * r * .6, x - px * r * .95, y - py * r * .95); c.closePath(); fill(c, '#0c0919'); c.globalAlpha = 1;
    disc(c, x, y, r, '#2a2452'); c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); disc(c, x - u[0] * r * .5, y - u[1] * r * .5, r * .92, '#454581'); c.restore();
    disc(c, x - u[0] * r * .22, y - u[1] * r * .22, r * .45, '#5b609c'); disc(c, x - u[0] * r * .32, y - u[1] * r * .32, r * .2, '#8f9ccb'); }

  /* ---- Luminescent Caverns, the card, seen at eye level: we stand under a giant glowing mushroom on a ledge, its gills lit over us.
     Past its stem the cave falls away to a still pool; three big crystals rise on its far side to the right, doubled in the water, the haze behind them
     the palest thing in the cave. Far wall pale, the crystals mid, the ledge and the stalactites hanging nearest darkest ---- */
  function cardFinal(c, w, h, R) {
    var m = Math.min(w, h), gx = w * .755, wy = h * .63, i;
    // the hall: dark up in the vault, a teal haze down at the water; the crystals' light round them in flat steps
    grad(c, w, h, [[0, '#100c24'], [.24, '#1a1539'], [.44, '#28295c'], [.6, '#32617f']]);
    c.globalAlpha = .08; [[.6, .5], [.44, .37], [.3, .26]].forEach(function (s) { oval(c, gx, wy - h * .1, w * s[0], h * s[1], '#8ff0e3'); }); c.globalAlpha = 1;
    // the far wall: a column, soft folds of rock hanging over the pool and lit from below, small stalagmites on the far bank
    pillar(c, w * .5, -2, wy, w * .09, w * .026, w * .07, '#30306c', '#4a6ca2', w * .018);
    [[.66, .2, .07, .008], [.8, .25, .08, -.006], [.93, .16, .055, 0]].forEach(function (d) { drip(c, w * d[0] - w * .008, -2, h * d[1], w * d[2], w * d[3], '#4a6ca2'); drip(c, w * d[0], -2, h * d[1] - h * .006, w * d[2], w * d[3], '#2e2d68'); });
    ground(c, h, F(w, h, [[-.02, .57], [.2, .56], [.36, .59], [.5, .6], [.62, .592], [.8, .6], [1.02, .588]]), '#2a3162');
    cone(c, w * .575, wy - h * .02, w * .05, h * .1, .03, '#272a5c', '#416596'); cone(c, w * .62, wy - h * .016, w * .034, h * .055, -.06, '#272a5c', '#416596');
    // where the far bank meets the water, a lip catching the light, brightest toward the crystals
    c.beginPath(); c.moveTo(0, wy + 1); for (i = 0; i <= 24; i++) { var u = i / 24; c.lineTo(u * w, wy - h * (.003 + .013 * Math.pow(u, 1.6))); } c.lineTo(w, wy + 1); c.closePath(); fill(c, '#53c2bc');
    // the water: still, lit where the crystals are, the crystals doubled in it, the doubles broken by ripples
    rect(c, 0, wy, w, h - wy, '#1a4e6b');
    oval(c, gx - w * .04, wy + h * .075, w * .44, h * .1, '#1f6480'); oval(c, gx - w * .03, wy + h * .055, w * .28, h * .058, '#287a90');
    var G = [[w * .1, -h * .004, w * .085, h * .1, .32], [-w * .098, h * .004, w * .1, h * .145, -.36], [0, 0, w * .135, h * .27, -.07]];
    c.save(); c.beginPath(); c.rect(0, wy, w, h); c.clip(); c.translate(0, wy * 2 + h * .035); c.scale(1, -1); c.globalAlpha = .55;
    G.forEach(function (g) { gemV(c, gx + g[0], wy + g[1], g[2], g[3], g[4], ['#3fb0b4', '#52c4c2', '#6fd9d2', '#8eeae1']); }); c.restore(); c.globalAlpha = 1;
    [[.075, .0035, .21], [.115, .003, .25], [.175, .0035, .19], [.23, .003, .13]].forEach(function (r) { c.beginPath(); c.ellipse(gx - w * .03, wy + h * r[0], w * r[2], Math.max(.8, h * r[1]), 0, 0, TAU); fill(c, '#1f6480'); });
    [[.46, .675, .08], [.62, .765, .18], [.93, .7, .06]].forEach(function (g) { oval(c, w * g[0], h * g[1], w * g[2] / 2, Math.max(.7, h * .0045), '#a3f2e8'); });
    // the crystals' rock: a mound with a lit top, its front a mid violet, a bright line where it meets the water
    var dx0 = gx - w * .7, IS = F(w, h, [[.53, .662], [.565, .618], [.64, .6], [.76, .602], [.85, .62], [.9, .662], [.72, .676]]).map(function (p) { return [p[0] + dx0, p[1]]; });
    shape(c, IS, '#64dccf'); shape(c, moved(IS, 0, h * .01), '#3b4f86');
    G.slice().sort(function (a, b) { return Math.abs(b[4]) - Math.abs(a[4]); }).forEach(function (g) { gemV(c, gx + g[0], wy + g[1], g[2], g[3], g[4]); });
    var IF = F(w, h, [[.545, .664], [.6, .64], [.7, .634], [.8, .638], [.87, .65], [.905, .668], [.8, .686], [.62, .684]]).map(function (p) { return [p[0] + dx0, p[1]]; });
    shape(c, IF, '#5fd3c8'); shape(c, moved(IF, 0, h * .009), '#3f4a88'); shape(c, F(w, h, [[.56, .676], [.66, .669], [.8, .673], [.9, .678], [.8, .69], [.62, .69]]).map(function (p) { return [p[0] + dx0, p[1]]; }), '#34397a');
    c.beginPath(); c.ellipse(w * .725 + dx0, h * .683, w * .182, h * .01, 0, .08, Math.PI - .08); c.lineWidth = Math.max(1, h * .006); c.strokeStyle = '#86e9de'; c.stroke();
    // nearest on the right: stalactites hanging into the top of the window, their edges toward the light just lit
    [[.62, .16, .045, .006], [.73, .09, .032, -.004]].forEach(function (d) { drip(c, w * d[0] + w * .005, -2, h * d[1], w * d[2], w * d[3], '#2e6276'); drip(c, w * d[0], -2, h * d[1] - h * .004, w * d[2], w * d[3], '#0b0918'); });
    // the ledge we stand on: its top lit pink under the great cap, its edge over the pool lit teal, its face dark
    var LG = F(w, h, [[-.1, 1.2], [-.1, .76], [.06, .748], [.2, .752], [.33, .772], [.43, .81], [.5, .87], [.53, .95], [.52, 1.2]]);
    shape(c, LG, '#3f9aa2'); shape(c, moved(LG, -w * .01, 0), '#c25aa8'); shape(c, moved(LG, -w * .01, h * .008), '#432a6a');
    var FACE = F(w, h, [[-.1, 1.2], [-.1, .83], [.12, .825], [.28, .84], [.38, .87], [.45, .92], [.48, 1.2]]); shape(c, FACE, '#1a1433');
    // the great mushroom: its glow in flat steps, the gills seen from below, the stem, the cap over all
    var cx = w * .19, cy = h * .27, cw = w * .37, ch = h * .46, ry = h * .07, sx = w * .165, sb = h * .765;
    c.globalAlpha = .08; [[.5, .3], [.38, .2]].forEach(function (s) { oval(c, cx, cy + h * .1, w * s[0], h * s[1], '#ff9ad6'); }); c.globalAlpha = 1;
    c.globalAlpha = .3; oval(c, sx + w * .03, sb - h * .004, w * .17, h * .018, '#ff9ad6'); c.globalAlpha = 1;
    oval(c, cx, cy, cw * .97, ry, '#ffc6e7'); oval(c, cx + w * .01, cy + ry * .12, cw * .55, ry * .55, '#ffe2f2');
    c.save(); c.beginPath(); c.ellipse(cx, cy, cw * .97, ry, 0, 0, TAU); c.clip(); c.lineCap = 'round'; c.strokeStyle = '#e98cc4'; c.lineWidth = Math.max(.8, w * .004);
    for (i = 0; i < 13; i++) { var a = .12 + i / 12 * (Math.PI - .24); c.beginPath(); c.moveTo(cx + w * .01, cy - ry * .1); c.quadraticCurveTo(cx + Math.cos(a) * cw * .5, cy + Math.sin(a) * ry * .55 + ry * .1, cx + Math.cos(a) * cw * .97, cy + Math.sin(a) * ry); c.stroke(); } c.restore(); c.lineCap = 'butt';
    // the stem: a bulb at its foot, a slight S as it rises; lit pink from the gills above, darkening in steps toward the ground, a teal edge toward the pool
    var stem = function (dx) { var Lp = [], Rp = [], n = 14, j; for (j = 0; j <= n; j++) { var t = j / n, xc = lerp(sx, cx + w * .008, t) - Math.sin(t * Math.PI) * w * .022, yc = lerp(sb, cy + ry * .2, t), hw = w * (.038 + .045 * Math.exp(-Math.pow((t - .05) / .12, 2)) + .006 * t + .014 * Math.pow(t, 8));
        Lp.push([xc - hw + dx, yc]); Rp.push([xc + hw + dx, yc]); } c.beginPath(); c.moveTo(Lp[0][0], sb + 3); smooth(c, Lp); Rp.reverse(); smooth(c, Rp); c.lineTo(Rp[n][0], sb + 3); c.closePath(); };
    stem(0); fill(c, '#66b4bf'); stem(-w * .011); fill(c, '#3b2f6c');
    c.save(); stem(-w * .011); c.clip(); [[.34, .6, '#55448a'], [.25, .4, '#8f78c0'], [.17, .21, '#dcbde8']].forEach(function (s) { oval(c, cx - w * .01, cy, w * s[0], h * s[1], s[2]); }); c.restore();
    var cap = function () { c.beginPath(); c.moveTo(cx - cw, cy); c.bezierCurveTo(cx - cw * 1.02, cy - ch * .7, cx - cw * .55, cy - ch, cx + cw * .05, cy - ch); c.bezierCurveTo(cx + cw * .62, cy - ch, cx + cw * 1.02, cy - ch * .68, cx + cw, cy); c.ellipse(cx, cy, cw, ry, 0, 0, Math.PI, true); c.closePath(); };
    cap(); fill(c, CAP[1]); c.save(); cap(); c.clip(); oval(c, cx - cw * .95, cy - ch * .2, cw * .75, ch * 1.1, CAP[0]); oval(c, cx + cw * .42, cy - ch * .55, cw * .34, ch * .1, CAP[2], .5);
    [[-.15, -.62, .09], [.26, -.4, .075], [.62, -.2, .06], [-.48, -.3, .06], [.05, -.18, .05], [.35, -.08, .04]].forEach(function (p) { oval(c, cx + cw * p[0], cy + ch * p[1], cw * p[2], cw * p[2] * .72, CAP[4]); }); c.restore();
    c.beginPath(); c.ellipse(cx, cy, cw * .995, ry, 0, Math.PI, 0, true); c.lineWidth = Math.max(1, h * .008); c.strokeStyle = '#ff9bd2'; c.stroke();
    // little ones at its foot
    shroom(c, w * .055, h * .757, h * .1, -.16, .36); shroom(c, w * .31, h * .778, h * .15, .14, .34); shroom(c, w * .365, h * .795, h * .08, .26, .38);
  }

  // a raised mass from above (a bank, an outcrop): its cliff a lit band on the side facing the light, its top `top`
  function raised(c, P, L, d, lit, top) { var cx = 0, cy = 0; P.forEach(function (p) { cx += p[0]; cy += p[1]; }); cx /= P.length; cy /= P.length; var u = away(L, cx, cy); shape(c, P, lit); var Q = moved(P, u[0] * d, u[1] * d); shape(c, Q, top); return Q; }

  /* ---- Luminescent Caverns, the board, seen from straight above: the cave floor, and off to one side a great geode cracked open in it.
     Big crystals line its walls, all turned in toward the light welling up out of its heart, and that light lies on the floor round it in flat steps.
     Across the floor, a bank of glowing moss with a colony of mushrooms on it; stalagmites stand about, their shadows thrown away from the geode ---- */
  function boardFinal(c, w, h, R) {
    var m = Math.min(w, h), A = w / h, wide = A > 2, G = [hx(w, h), h * (wide ? .48 : .44)], gr = m * .3, i, k;
    var mb = wide ? [w * .17, h * .6] : [w * .19, h * .76];
    rect(c, 0, 0, w, h, '#201a3e');
    // the floor: broad rounded slabs, a shade apart
    for (var y = -m * .08, r = 0; y < h + m * .1; y += m * .27, r++) for (var x = -(r % 2) * m * .19 - m * .08; x < w + m * .3; x += m * .38) shape(c, loop(x + m * .19, y + m * .13, m * .17, m * .115, .08, .05, x * .7 + y, 12), '#221c41');
    // the geode's light on the floor, in steps
    c.globalAlpha = .12; [2.6, 2.0, 1.58].forEach(function (k2, j) { shape(c, loop(G[0] - gr * .1, G[1], gr * k2 * (wide ? 1.3 : 1.05), gr * k2 * .85, .06, .04, j * 2 + 1, 16), '#6fd8d0'); }); c.globalAlpha = 1;
    // outcrops of bare rock at the edges: each throws a shadow away from the geode, its cliff toward it lit, its top a mid violet with a ridge or two
    var OC = wide ? [[.03, .03, .3, .2], [.33, -.03, .34, .16], [.62, .0, .24, .13], [.98, .03, .28, .17], [.43, 1.03, .34, .16], [.72, 1.01, .26, .14], [.97, .99, .3, .19], [.02, 1.0, .22, .14]] : [[.05, .01, .3, .17], [.99, .02, .2, .19], [.97, .99, .26, .19], [.56, 1.05, .26, .12]];
    var OP = OC.map(function (o, j) { return loop(w * o[0], h * o[1], m * o[2], m * o[3], .09, .06, j * 1.9 + 2, 16); });
    OP.forEach(function (P) { var cx0 = 0, cy0 = 0; P.forEach(function (p) { cx0 += p[0]; cy0 += p[1]; }); var u = away(G, cx0 / P.length, cy0 / P.length); c.globalAlpha = .6; shape(c, moved(P, u[0] * m * .05, u[1] * m * .05), '#120e25'); c.globalAlpha = 1; });
    OP.forEach(function (P, j) { var Q = raised(c, P, G, m * .028, '#4a5894', '#2b2552'); c.save(); loopPath(c, Q); c.clip(); var o = OC[j]; shape(c, loop(w * o[0] + m * .03, h * o[1] + m * .02, m * o[2] * .62, m * o[3] * .52, .1, .07, j + 4, 12), '#251f48'); c.restore(); });
    // stalagmites standing about near the walls
    (wide ? [[.07, .32, .03], [.11, .25, .022], [.25, .2, .026], [.5, .24, .028], [.54, .3, .02], [.33, .78, .03], [.28, .84, .022], [.6, .8, .026], [.88, .84, .028]] : [[.14, .25, .032], [.21, .19, .024], [.46, .1, .026], [.84, .82, .03], [.78, .88, .022]]).forEach(function (s) { spikeTop(c, w * s[0], h * s[1], m * s[2], G); });
    // the moss bank: raised, its edge toward the geode lit; glowing moss over its top in two greens, a few cushions of it; mushrooms in three clumps
    var MB = loop(mb[0], mb[1], m * .3, m * .2, .08, .06, 3, 16), mu = away(G, mb[0], mb[1]);
    c.globalAlpha = .6; shape(c, moved(MB, mu[0] * m * .05, mu[1] * m * .05), '#120e25'); c.globalAlpha = 1;
    var top = raised(c, MB, G, m * .028, '#5cc3b2', '#17393f');
    shape(c, top.map(function (p) { return [lerp(p[0], mb[0], .08), lerp(p[1], mb[1], .1)]; }), '#22625d'); shape(c, loop(mb[0] - m * .04, mb[1] - m * .03, m * .2, m * .11, .1, .07, 5, 14), '#2c7a70');
    [[-.17, -.06, .045], [-.13, -.1, .03], [.17, .07, .04], [.21, .03, .028], [.0, .13, .035]].forEach(function (q) { var x2 = mb[0] + q[0] * m, y2 = mb[1] + q[1] * m; disc(c, x2, y2, m * q[2], '#2c7a70'); disc(c, x2 - m * q[2] * .25, y2 - m * q[2] * .25, m * q[2] * .62, '#41a08b'); });
    [[[.0, -.02], [[0, 0, .055], [.07, .035, .032], [-.055, .04, .028], [.03, -.06, .022]]], [[-.17, .07], [[0, 0, .034], [.045, .03, .022], [-.035, .025, .018]]], [[.18, -.07], [[0, 0, .03], [-.04, .025, .02]]]].forEach(function (g) {
      g[1].map(function (q) { return [mb[0] + (g[0][0] + q[0]) * m, mb[1] + (g[0][1] + q[1]) * m, q[2] * m]; }).sort(function (a, b) { return a[1] - b[1]; }).forEach(function (q) { capTop(c, q[0], q[1], q[2], G, .8); }); });
    // the geode. Outside: its rim, raised, the slope away from it in shadow, the crest lit from within.
    // Inside: the walls stepping down toward its heart, which lies off-centre, so the far wall is broad and the near one narrow; the light welling up there
    var lev = function (k2, off, ph, col) { var P = loop(G[0] - gr * off * .9, G[1] + gr * off * .6, gr * k2 * 1.08, gr * k2 * .86, .06, .04, ph, 18); shape(c, P, col); return P; };
    c.globalAlpha = .55; shape(c, loop(G[0] + m * .025, G[1] + m * .03, gr * 1.25 * 1.08, gr * 1.25 * .86, .05, .035, 1, 18), '#0e0b1d'); c.globalAlpha = 1;
    lev(1.24, 0, 1, '#241e4a'); lev(1.13, 0, 1.3, '#4a4286'); lev(1.02, 0, 1.5, '#86e4d8'); lev(.97, .02, 1.5, '#28305f'); lev(.76, .1, 2.2, '#2c4673'); lev(.55, .18, 2.9, '#346b8a');
    var hc = [G[0] - gr * .24, G[1] + gr * .16];
    shape(c, loop(hc[0], hc[1], gr * .4, gr * .32, .08, .05, 4, 14), '#4fbfbb'); shape(c, loop(hc[0] - gr * .02, hc[1] - gr * .02, gr * .29, gr * .23, .08, .05, 5, 14), '#91ebe0'); shape(c, loop(hc[0] - gr * .04, hc[1] - gr * .03, gr * .17, gr * .13, .08, .05, 6, 12), '#d8fff8');
    // the crystals lining it: biggest on the broad far wall, all turned toward the heart, each throwing a shadow back onto the wall
    var CR = [[-2.5, .8, .062], [-1.75, .84, .078], [-.95, .86, .088], [-.2, .84, .082], [.6, .8, .07], [1.45, .7, .056], [2.4, .66, .05]].map(function (q) { return [G[0] + Math.cos(q[0]) * gr * q[1] * 1.08 - gr * .06, G[1] + Math.sin(q[0]) * gr * q[1] * .86 + gr * .05, m * q[2], q[0]]; });
    CR.sort(function (p, q) { return p[1] - q[1]; }).forEach(function (q) { gemTop(c, q[0], q[1], q[2], q[3] + .3, hc, .55, '#100d22', .6); });
  }
    return { card: cardFinal, board: boardFinal };
  })();
  S.terrain_luminescent_caverns = CAV.board;

  // ---------- side views, for the card art: the same places seen from eye level (the board halves use the top-down scenes above) ----------
  var P = {};

  /* ---- Whipped Wonderland: a peach dusk over piped-cream ridges; a pat of butter melts on the right, a giant strawberry sinks into the cream on the left ---- */
  P.terrain_whipped_wonderland = function (c, w, h, R) {
    var m = Math.min(w, h), x0 = hx(w, h), A = w / h;
    bands(c, w, h, [[.2, '#ef9f8c'], [.34, '#f2ae94'], [.47, '#f5bf9e'], [1, '#f8d0aa']]);
    disc(c, w * (A > 2 ? .34 : .3), h * .28, m * .09, '#fff0d4');
    // piped ridges: a wavy line of round rosettes, so the cream reads as piped rather than as plain hills
    var piped = function (y, r, amp, col, dark) { var ph = R() * 6; rect(c, 0, y, w, h - y + 2, col);
      for (var x = -r; x < w + r * 2; x += r * 1.25) { var yy = y + Math.sin(x / (m * .9) * 3 + ph) * amp; disc(c, x, yy, r, col); if (dark) { c.save(); c.beginPath(); c.arc(x, yy, r, 0, TAU); c.clip(); disc(c, x + r * .45, yy + r * .35, r, dark); c.restore(); } } };
    piped(h * .6, m * .06, m * .04, '#f0c4bc', '#e8b4ae');
    piped(h * .73, m * .085, m * .05, '#fae0c9', '#f1cfb4');
    hills(c, w, h, h * .88, m * .7, .2, '#ea8f9d', R, '#de7c8d');
    // the strawberry, cropped by the left edge, sunk in a dollop of cream
    var sx = w * (A > 2 ? .07 : .06), sy = h * .82, sr = m * .27;
    c.save(); c.translate(sx, sy); c.rotate(.32);
    c.beginPath(); c.moveTo(0, sr * 1.1); c.bezierCurveTo(-sr * 1.25, sr * .2, -sr * .9, -sr * .95, 0, -sr * .8); c.bezierCurveTo(sr * .9, -sr * .95, sr * 1.25, sr * .2, 0, sr * 1.1); fill(c, '#d8364b');
    c.save(); c.clip(); c.beginPath(); c.ellipse(sr * .55, sr * .15, sr, sr * 1.25, 0, 0, TAU); fill(c, '#b92a40'); c.restore();
    for (var i = 0; i < 16; i++) { var a = (i * 2.4) % TAU, d = (.3 + (i % 4) * .14) * sr; c.beginPath(); c.ellipse(Math.cos(a) * d * .85, Math.sin(a) * d * .95 + sr * .12, sr * .028, sr * .05, a, 0, TAU); fill(c, '#ffd98a'); }
    for (var l = 0; l < 5; l++) { c.save(); c.translate(0, -sr * .74); c.rotate((l - 2) * .55); c.beginPath(); c.ellipse(0, -sr * .17, sr * .1, sr * .24, 0, 0, TAU); fill(c, l % 2 ? '#4f9a4a' : '#3f8240'); c.restore(); }
    rect(c, -sr * .03, -sr * 1.12, sr * .06, sr * .2, '#3f8240'); c.restore();
    var cy0 = h * .97; oval(c, sx, cy0, m * .42, m * .14, '#fbe9d6'); [-.3, -.1, .12, .32].forEach(function (o, k) { disc(c, sx + m * o, cy0 - m * .1 - (k % 2) * m * .02, m * .075, '#fbe9d6'); });
    c.save(); c.beginPath(); c.ellipse(sx, cy0, m * .42, m * .14, 0, 0, TAU); c.clip(); oval(c, sx + m * .2, cy0 + m * .06, m * .42, m * .14, '#f1d6bd'); c.restore();
    // the butter: a low pat with soft corners, a melted puddle and short drips
    var bw = m * .62, bh = m * .15, d = m * .1, bx = x0 - bw * .45, by = h * .935 - bh;
    oval(c, bx + bw * .55, by + bh + m * .01, bw * .7, m * .045, '#f6d06a');
    poly(c, [bx, by, bx + d, by - d * .6, bx + bw + d, by - d * .6, bx + bw, by], '#fde59a');
    poly(c, [bx + bw, by, bx + bw + d, by - d * .6, bx + bw + d, by + bh - d * .6, bx + bw, by + bh], '#dda544');
    c.beginPath(); c.roundRect(bx, by, bw, bh, [0, 0, m * .02, m * .02]); fill(c, '#f3c457');
    rect(c, bx, by, bw, m * .012, '#fde59a');
    [[.1, .5], [.27, .28], [.5, .7], [.74, .38], [.9, .55]].forEach(function (p) { var x = bx + bw * p[0], len = bh * p[1], r = m * .026; c.beginPath(); c.roundRect(x - r, by - 1, r * 2, len, r); fill(c, '#fde59a'); disc(c, x, by + len - r * .3, r * 1.12, '#fde59a'); });
  };

  /* ---- Cherry Valley (Windweaver): one wind ribbon sweeping across the sky and twisting once; a valley of pink, red and purple slopes; a great pale cherry tree on the left hill, a row of young ones along the far slope ---- */
  P.terrain_cherry_valley = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h;
    bands(c, w, h, [[.3, '#a9b4e5'], [.62, '#d3c8ee'], [1, '#f6dce2']]);
    // the ribbon: drawn as thin slices, light on its face and darker where it has turned over
    var N = 140, rib = function (i) { var u = i / N, x = lerp(-w * .05, w * 1.05, u); return [x, h * .2 + Math.sin(u * Math.PI * 1.15 + .3) * h * .08, m * .045 * Math.sin(u * Math.PI) * Math.cos((u - .58) * Math.PI * 1.7)]; };
    for (var i = 0; i < N; i++) { var a = rib(i), b = rib(i + 1), t0 = Math.abs(a[2]) / 2, t1 = Math.abs(b[2]) / 2; poly(c, [a[0], a[1] - t0, b[0] + .6, b[1] - t1, b[0] + .6, b[1] + t1, a[0], a[1] + t0], a[2] >= 0 ? '#fbf8ff' : '#d8cbf0'); }
    var far = land(c, w, h, [[-.02, .54], [.1, .49], [.22, .53], [.36, .43], [.5, .51], [.64, .46], [.78, .52], [.9, .47], [1.02, .5]], '#b39cd3', '#c7b3e2', m * .012);
    var slope = land(c, w, h, [[.28, .8], [.45, .7], [.62, .62], [.8, .57], [1.02, .55]], '#d088b3', '#e0a3c7', m * .014);
    var floor = land(c, w, h, [[-.02, .9], [.35, .88], [.7, .92], [1.02, .9]], '#c26690');
    var hill = land(c, w, h, [[-.02, .6], [.08, .62], [.18, .7], [.28, .84], [.36, 1.02]], '#b04f7a', '#c4668f', m * .014);
    // the run-path: out of the foreground in one easy bend, then up across the slope, narrowing to where it crests by the young trees
    var ex = w * (A > 2 ? .58 : .62), P0 = [w * (A > 2 ? .4 : .44), h * 1.03], P1 = [w * (A > 2 ? .38 : .4), h * .8], P2 = [ex, yAt(slope, ex) + m * .004]; // up across the slope to the young trees
    var path = function (t) { var u = 1 - t; return [u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0], u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1], m * .11 * Math.pow(u, 1.4) + m * .005]; };
    c.beginPath(); for (i = 0; i <= 40; i++) { var p = path(i / 40); c.lineTo(p[0] - p[2], p[1]); } for (i = 40; i >= 0; i--) { p = path(i / 40); c.lineTo(p[0] + p[2], p[1]); } fill(c, '#f5e3c8');
    c.beginPath(); for (i = 0; i <= 40; i++) { p = path(i / 40); c.lineTo(p[0] + p[2] * .4, p[1]); } for (i = 40; i >= 0; i--) { p = path(i / 40); c.lineTo(p[0] + p[2], p[1]); } fill(c, '#e7cfae');
    var tree = function (x, base, s, far2) { var tc = far2 ? '#6e3d58' : '#43202f', bl = far2 ? ['#fbe0ea', '#eec1d4'] : ['#ffe8f0', '#f3c4d6'];
      poly(c, [x - s * .1, base, x + s * .1, base, x + s * .05, base - s * .3, x + s * .04, base - s * .7, x - s * .04, base - s * .7, x - s * .05, base - s * .3], tc);
      poly(c, [x + s * .02, base - s * .42, x + s * .06, base - s * .48, x + s * .4, base - s * .82, x + s * .34, base - s * .86], tc);
      poly(c, [x - s * .02, base - s * .5, x - s * .06, base - s * .55, x - s * .38, base - s * .88, x - s * .32, base - s * .92], tc);
      var cy = base - s * 1.02, E = [[0, -.08, .5, .38], [-.4, .08, .32, .26], [.42, .06, .33, .27], [-.2, -.3, .3, .24], [.22, -.32, .28, .22], [0, -.44, .22, .16], [-.62, .18, .18, .14], [.64, .16, .18, .14]];
      var crown = function () { c.beginPath(); E.forEach(function (e) { c.moveTo(x + (e[0] + e[2]) * s, cy + e[1] * s); c.ellipse(x + e[0] * s, cy + e[1] * s, e[2] * s, e[3] * s, 0, 0, TAU); }); };
      crown(); fill(c, bl[0]); c.save(); crown(); c.clip(); oval(c, x + s * .2, cy + s * .3, s * .85, s * .3, bl[1]); c.restore(); };
    // a row of young trees along the crest of the slope, getting nearer (bigger) to the right
    for (var k = 0, nx = w * .62; nx < w * 1.02; k++) { var ts = m * (.07 + k * .018); tree(nx, yAt(slope, nx) + m * .01, ts, true); nx += ts * 1.7; }
    tree(w * (A > 2 ? .08 : .1), yAt(hill, w * (A > 2 ? .08 : .1)) + m * .03, m * .5, false);
    // petals caught in the ribbon's wind, trailing off its tail
    for (i = 0; i < 14; i++) { var u = .15 + i * .055, q = rib(Math.round(u * N)); c.save(); c.translate(q[0] + (R() - .5) * m * .06, q[1] + m * (.05 + R() * .1)); c.rotate(R() * 3); oval(c, 0, 0, m * .011, m * .006, i % 2 ? '#ffe8f0' : '#f3c4d6'); c.restore(); }
  };

  /* ---- Fiery Abyss: a black plain split by a glowing chasm, lava pooling on it, and on the right horizon a crown of black spires ---- */
  P.terrain_fiery_abyss = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, x0 = hx(w, h);
    bands(c, w, h, [[.2, '#0d0406'], [.34, '#150608'], [.46, '#21080a'], [.55, '#360b0c'], [1, '#4d100e']]);
    rect(c, 0, h * .55, w, h * .04, '#6e1811');
    hills(c, w, h, h * .6, m * .5, .14, '#260a0b', R);
    // the crown: black arrowhead spires on the horizon, lit red on their left faces
    var spire = function (x, base, sw, sh) { var t = [x - sw / 2, base, x - sw * .14, base - sh * .7, x - sw * .38, base - sh * .64, x, base - sh, x + sw * .38, base - sh * .64, x + sw * .14, base - sh * .7, x + sw / 2, base];
      poly(c, t, '#120507'); poly(c, [x - sw / 2, base, x - sw * .14, base - sh * .7, x - sw * .38, base - sh * .64, x, base - sh, x - sw * .02, base], '#3a0d0f'); };
    var cb = h * .62; [[-.32, .1, .32], [-.17, .13, .5], [0, .17, .72], [.18, .13, .46], [.33, .1, .3], [-.44, .07, .18], [.45, .07, .2]].forEach(function (p) { spire(x0 + m * p[0], cb, m * p[1], m * p[2]); });
    rect(c, x0 - m * .5, cb - m * .03, m, m * .05, '#120507');
    hills(c, w, h, h * .74, m * .7, .1, '#180607', R);
    // lava pools out on the plain
    [[.5, .8, .09], [.7, .9, .06], [.9, .78, .05]].forEach(function (p) { var lx = w * p[0], ly = h * p[1], lr = m * p[2]; oval(c, lx, ly, lr * 1.25, lr * .3, '#3d0f0c'); oval(c, lx, ly, lr, lr * .22, '#d2441c'); oval(c, lx - lr * .15, ly - lr * .03, lr * .55, lr * .1, '#ff9a3c'); });
    // the abyss: a crack that zigzags out of the foreground and away to the horizon on the left, glowing from far below
    var pts = [], N = 9; for (var i = 0; i <= N; i++) { var t = i / N; pts.push([lerp(w * (A > 2 ? .34 : .44), w * (A > 2 ? .08 : .06), t) + (i % 2 ? 1 : -1) * m * .07 * (1 - t), lerp(h * 1.03, h * .61, Math.pow(t, .65)), lerp(m * .2, m * .006, Math.pow(t, .55)) * (i % 3 === 1 ? .7 : 1)]); }
    var band = function (k, col) { c.beginPath(); pts.forEach(function (p) { c.lineTo(p[0] - p[2] * k, p[1]); }); for (var j = pts.length - 1; j >= 0; j--) c.lineTo(pts[j][0] + pts[j][2] * k * .8, pts[j][1]); fill(c, col); };
    band(1.9, '#2a0909'); band(1.35, '#6e1811'); band(1, '#c2361a'); band(.6, '#ff6a2a'); band(.24, '#ffc14d');
    hills(c, w, h, h * .95, m * .9, .05, '#0e0405', R);
  };

  /* ---- Server Room: an aisle of racks running off to a lit doorway, the vanishing point set off-centre ---- */
  P.terrain_server_room = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, vx = w * (A > 2 ? .64 : .58), vy = h * .46, fw = m * .14, fh = m * .2;
    var F = { l: vx - fw / 2, r: vx + fw / 2, t: vy - fh / 2, b: vy + fh / 2 };
    rect(c, 0, 0, w, h, '#0a2620');
    poly(c, [0, 0, w, 0, F.r, F.t, F.l, F.t], '#071b16'); poly(c, [0, h, w, h, F.r, F.b, F.l, F.b], '#0c2b24');
    // floor tiles: bands that tighten toward the far end
    for (var i = 1; i < 9; i++) { var s0 = 1 - 1 / (1 + i * .45), s1 = 1 - 1 / (1 + (i + .5) * .45); if (i % 2) poly(c, [lerp(0, F.l, s0), lerp(h, F.b, s0), lerp(w, F.r, s0), lerp(h, F.b, s0), lerp(w, F.r, s1), lerp(h, F.b, s1), lerp(0, F.l, s1), lerp(h, F.b, s1)], '#0e3029'); }
    // the doorway at the end, stepped light instead of a glow
    [[1, '#12453a'], [.78, '#1c6a55'], [.56, '#33a57f'], [.34, '#9ff5d2']].forEach(function (s) { rect(c, vx - fw * s[0] / 2, vy - fh * s[0] / 2, fw * s[0], fh * s[0], s[1]); });
    // cable trays overhead
    [[.25, .3], [.62, .67]].forEach(function (s) { poly(c, [w * s[0], 0, w * s[1], 0, lerp(F.l, F.r, s[1]), F.t, lerp(F.l, F.r, s[0]), F.t], '#06150f'); });
    // ceiling light panels running toward the door, and the door's light lying on the floor
    for (var i2 = 0; i2 < 6; i2++) { var a = 1 - 1 / (1 + i2 * .6), b = 1 - 1 / (1 + (i2 + .35) * .6), ya = lerp(0, F.t, a), yb = lerp(0, F.t, b), xa0 = lerp(w * .44, vx - fw * .12, a), xa1 = lerp(w * .56, vx + fw * .12, a), xb0 = lerp(w * .44, vx - fw * .12, b), xb1 = lerp(w * .56, vx + fw * .12, b);
      poly(c, [xa0, ya, xa1, ya, xb1, yb, xb0, yb], '#2f8f70'); }
    c.globalAlpha = .18; poly(c, [vx - fw * .3, F.b, vx + fw * .3, F.b, vx + fw * 2.2, h, vx - fw * 2.2, h], '#33a57f'); c.globalAlpha = 1;
    // the racks on both walls
    var wall = function (side) { var nx = side < 0 ? 0 : w, fx = side < 0 ? F.l : F.r, N = 7;
      for (var k = 0; k < N; k++) { var a = 1 - 1 / (1 + k * .55), b = 1 - 1 / (1 + (k + .86) * .55), xa = lerp(nx, fx, a), xb = lerp(nx, fx, b);
        var ta = lerp(0, F.t, a) + (lerp(h, F.b, a) - lerp(0, F.t, a)) * .08, tb = lerp(0, F.t, b) + (lerp(h, F.b, b) - lerp(0, F.t, b)) * .08, ba = lerp(h, F.b, a) - (lerp(h, F.b, a) - lerp(0, F.t, a)) * .06, bb = lerp(h, F.b, b) - (lerp(h, F.b, b) - lerp(0, F.t, b)) * .06;
        poly(c, [xa, ta, xb, tb, xb, bb, xa, ba], k % 2 ? '#10362d' : '#133d33');
        var rows = 9, cols = 3; for (var r = 0; r < rows; r++) for (var q = 0; q < cols; q++) { if (R() < .55) continue; var u = (q + .5) / cols, v = (r + .5) / rows, x = lerp(xa, xb, u), top = lerp(ta, tb, u), bot = lerp(ba, bb, u), y = lerp(top, bot, v), sz = Math.max(1.2, Math.abs(xb - xa) * .07);
          var roll = R(); rect(c, x - sz, y - sz * .45, sz * 2, sz * .9, roll < .07 ? '#ffc94d' : roll < .5 ? '#55f2b3' : '#1f5e4d'); } } };
    wall(-1); wall(1);
  };

  /* ---- Rainy Shelter: ruins fading into the rain; on the right a little hut with a deep eave, its doorway and window lit; long fine rain lines over everything, like a woodblock print ---- */
  P.terrain_rainy_shelter = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, x0 = hx(w, h);
    bands(c, w, h, [[.3, '#3a4760'], [.65, '#4b5b74'], [1, '#5a6b84']]);
    // ruins in three layers, paler the further they are; each tower's top is broken in a couple of steps
    var ruins = function (base, hmin, hmax, col, gap) { var x = -m * .1 * R(); while (x < w) { var tw = m * (.06 + R() * .08), th = m * (hmin + R() * (hmax - hmin));
        if (!(Math.abs(x + tw / 2 - x0) < m * .3 && base > h * .6)) poly(c, [x, base, x, base - th, x + tw * .45, base - th, x + tw * .45, base - th * .9, x + tw * .7, base - th * .9, x + tw * .7, base - th * .82, x + tw, base - th * .82, x + tw, base], col);
        x += tw + m * gap * (.5 + R()); } };
    ruins(h * .62, .2, .42, '#62738c', .06); rect(c, 0, h * .62, w, h, '#62738c');
    // a broken pipe arching between two of the mid ruins on the left
    var px = w * (A > 2 ? .18 : .2), pr = m * .16; c.beginPath(); c.arc(px, h * .7, pr, Math.PI, TAU); c.arc(px, h * .7, pr - m * .03, TAU, Math.PI, true); c.closePath(); fill(c, '#4a5a72');
    ruins(h * .72, .12, .28, '#4a5a72', .1); rect(c, 0, h * .72, w, h, '#4a5a72');
    var ground = land(c, w, h, [[-.02, .84], [.3, .82], [.6, .8], [.8, .79], [1.02, .81]], '#28313f', '#34404f', m * .01);
    // the hut: a wall, a deep roof with its underside in shadow, a lit doorway and window
    var gy = yAt(ground, x0) + m * .01, bw = m * .34, bh = m * .18, top = gy - bh;
    rect(c, x0 - bw / 2, top, bw, bh + m * .02, '#313c4d'); rect(c, x0 + bw * .1, top, bw * .4, bh + m * .02, '#2a3443');
    poly(c, [x0 - bw * .68, top + m * .01, x0, top - m * .14, x0 + bw * .68, top + m * .01, x0 + bw * .68, top + m * .03, x0 - bw * .68, top + m * .03], '#1a212d');
    rect(c, x0 - bw * .5, top + m * .03, bw, m * .02, '#141a24');
    var dx = x0 - bw * .2, dw = m * .075, dh = m * .12; rect(c, dx - dw / 2, gy - dh, dw, dh, '#ffc36b'); rect(c, dx - dw / 2, gy - dh, dw * .3, dh, '#f2a24d'); rect(c, dx - dw / 2, gy - dh * .18, dw, dh * .18, '#d98a3c');
    rect(c, x0 + bw * .18, top + bh * .3, m * .045, m * .04, '#f2a24d'); rect(c, x0 + bw * .18 + m * .02, top + bh * .3, m * .005, m * .04, '#313c4d');
    c.globalAlpha = .15; poly(c, [dx - dw / 2, gy, dx + dw / 2, gy, dx + dw * 2.2, h, dx - dw * 1.4, h], '#ffbf6b'); c.globalAlpha = 1;
    // puddles: flat strips, one catching the door's light, the rest the sky
    [[.12, .9, .16, '#5d6f89'], [.34, .95, .1, '#5d6f89'], [.56, .88, .07, '#5d6f89']].forEach(function (p) { c.beginPath(); c.roundRect(w * p[0], h * p[1], m * p[2], m * .012, m * .006); fill(c, p[3]); });
    c.beginPath(); c.roundRect(dx - dw * .2, gy + m * .05, dw * 1.6, m * .012, m * .006); fill(c, '#a8723f');
    // rain: long fine lines at one slant, gathered in bundles with gaps between, over everything
    c.globalAlpha = .24; var sl = .2; for (var x = -h * sl; x < w + m * .1; x += m * (.04 + R() * .09)) { var nb = 3 + Math.floor(R() * 5), y0 = R() * h * .3 - h * .2, len = h * (.6 + R() * .6);
      for (var b = 0; b < nb; b++) { var lx = x + b * m * (.012 + R() * .01); poly(c, [lx, y0, lx + 1.1, y0, lx + 1.1 - len * sl, y0 + len, lx - len * sl, y0 + len], '#c3d1e4'); } } c.globalAlpha = 1;
    // drips off the eave
    for (var d = 0; d < 6; d++) { var ex = x0 - bw * .62 + d * bw * .25; rect(c, ex, top + m * .035, m * .003, m * .025 + (d % 3) * m * .01, '#9fb2ca'); }
  };

  /* ---- Overgrown Fields: late light over wild fields gone to seed; a pond on the left, a fence swallowed by long grass on the right ---- */
  P.terrain_overgrown_fields = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, x0 = hx(w, h);
    bands(c, w, h, [[.2, '#e7d3a3'], [.34, '#ecdcae'], [.47, '#f1e4ba'], [1, '#f4ebc6']]);
    disc(c, w * (A > 2 ? .32 : .3), h * .4, m * .12, '#fbf0d0');
    // the tree line on the horizon: clumps of round crowns
    for (var x = -m * .05; x < w + m * .1; ) { var r = m * (.03 + R() * .045); disc(c, x, h * .56 - r * .5, r, '#a3b27a'); disc(c, x + r * .7, h * .56 - r * .2, r * .8, '#9aa972'); x += r * (1.2 + R() * 1.4); }
    rect(c, 0, h * .56, w, h, '#b4c27e');
    hills(c, w, h, h * .66, m * .55, .2, '#9cb267', R, '#93a95f');
    // the pond, left, with reeds round its edge
    var px = w * (A > 2 ? .16 : .18), py = h * .73, pr = m * .3; oval(c, px, py, pr, pr * .2, '#7fb1ae'); oval(c, px - pr * .15, py - pr * .03, pr * .55, pr * .06, '#a6cfc8');
    hills(c, w, h, h * .8, m * .75, .14, '#82a052', R, '#78954b');
    // flowers in clumps, not a sprinkle
    [[.08, .86, '#8f72c9'], [.36, .9, '#f6f1e0'], [.55, .84, '#f2c94c'], [.7, .9, '#8f72c9'], [.24, .82, '#f2c94c']].forEach(function (f) { var fx = w * f[0], fy = h * f[1];
      if (Math.abs(fx - w / 2) < w * .1) return; for (var k = 0; k < 9; k++) disc(c, fx + (R() - .5) * m * .14, fy + (R() - .5) * m * .04, m * (.007 + R() * .006), f[2]); });
    // the old fence, leaning and half under the grass
    var fb = h * .9; [[-.28, .2, .04], [-.06, .23, -.03], [.16, .21, .06], [.38, .19, .1]].forEach(function (p, i) { var fx2 = x0 + m * p[0], fh = m * p[1];
      c.save(); c.translate(fx2, fb); c.rotate(p[2]); rect(c, -m * .013, -fh, m * .026, fh + m * .05, '#7d6141'); rect(c, -m * .013, -fh, m * .009, fh + m * .05, '#94774f'); c.restore();
      if (i < 3) { var nx = x0 + m * [-.06, .16, .38][i]; poly(c, [fx2, fb - fh * .7, nx, fb - fh * (i === 1 ? .55 : .72), nx, fb - fh * (i === 1 ? .55 : .72) + m * .02, fx2, fb - fh * .7 + m * .02], '#8a6c48');
        if (i !== 1) poly(c, [fx2, fb - fh * .35, nx, fb - fh * .38, nx, fb - fh * .38 + m * .018, fx2, fb - fh * .35 + m * .018], '#8a6c48'); } });
    // tall grass gone to seed, dense on the right, thin on the left
    var tuft = function (gx, gy, s, n) { for (var k = 0; k < n; k++) { var lean = (R() - .5) * .7, bh = s * (.6 + R() * .6), bx = gx + (R() - .5) * s * .9, col = k % 3 ? '#5f8238' : '#6f9443';
      poly(c, [bx - s * .03, gy, bx + s * .03, gy, bx + Math.sin(lean) * bh, gy - Math.cos(lean) * bh], col); if (R() < .4) oval(c, bx + Math.sin(lean) * bh, gy - Math.cos(lean) * bh, s * .025, s * .06, '#d9c27a'); } };
    hills(c, w, h, h * .93, m * .9, .06, '#6d8d42', R);
    for (x = w * .52; x < w + m * .1; x += m * (.06 + R() * .05)) tuft(x, h * (.97 + R() * .03), m * .32, 7);
    for (x = -m * .05; x < w * .3; x += m * (.14 + R() * .1)) tuft(x, h * (.98 + R() * .02), m * .22, 4);
  };

  /* ---- Darkside of the Moon: a huge moon turned almost wholly away from the light, a thin crescent lit on its edge, craters just showing in the dark ---- */
  P.terrain_darkside_moon = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, x0 = hx(w, h);
    bands(c, w, h, [[.5, '#05050b'], [1, '#0b0b17']]);
    var drifts = [[.15, .2], [.35, .55], [.5, .15], [.1, .75]];
    for (var i = 0, n = Math.round(w * h / 3400); i < n; i++) { var d = drifts[i % 4], g = R() < .6, x = g ? w * d[0] + (R() + R() + R() - 1.5) * m * .5 : R() * w, y = g ? h * d[1] + (R() + R() - 1) * m * .25 : R() * h;
      disc(c, x, y, R() < .06 ? m * .004 + 1 : .5 + R() * .7, R() < .1 ? '#f3e6c4' : '#dcdcef'); }
    // a far planet, low on the left, catching the same light
    var px = w * (A > 2 ? .2 : .18), py = h * .78, pr = m * .045; disc(c, px, py, pr, '#232750'); c.save(); c.beginPath(); c.arc(px, py, pr, 0, TAU); c.clip(); disc(c, px - pr * 1.25, py, pr * 1.1, '#5a63a8'); c.restore();
    // the moon: all of it dark but a thin crescent on the left edge
    var mx = x0 + m * .12, my = h * .56, mr = m * .62;
    disc(c, mx, my, mr, '#12121d'); c.save(); c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.clip();
    disc(c, mx, my, mr, '#e8e0ca'); disc(c, mx + mr * .14, my - mr * .03, mr * 1.01, '#12121d');
    [[-.35, -.3, .16], [.1, .25, .22], [.3, -.38, .12], [-.15, .55, .14], [.45, .2, .1], [-.05, -.05, .09], [.2, .62, .08]].forEach(function (k) { var kx = mx + mr * k[0], ky = my + mr * k[1], kr = mr * k[2];
      disc(c, kx, ky, kr, '#0d0d16'); disc(c, kx + kr * .18, ky + kr * .14, kr * .82, '#171725'); });
    [[-.9, -.2, .05], [-.86, .25, .04], [-.95, .05, .03]].forEach(function (k) { disc(c, mx + mr * k[0], my + mr * k[1], mr * k[2], '#cbc2aa'); });
    c.restore();
  };


  /* ---- The Snowy Forest: the last of a winter afternoon. The sun sits low in a gap in the trees and throws their shadows long across the snow toward us;
     a trodden trail bends out of the foreground into that gap; a big snow-heavy fir stands close on the left ---- */
  P.terrain_snowy_forest = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, hz = h * .5, sx = w * (A > 2 ? .58 : .6), i, j;
    bands(c, w, h, [[.14, '#6d7fb3'], [.28, '#9298c6'], [.4, '#c3adc6'], [.49, '#efc6b6']]);
    // the sun, low in the gap: stepped halo rather than a glow
    c.globalAlpha = .14; disc(c, sx, hz - m * .025, m * .2, '#ffe2c6'); c.globalAlpha = .22; disc(c, sx, hz - m * .025, m * .12, '#ffe8d2'); c.globalAlpha = 1; disc(c, sx, hz - m * .025, m * .05, '#fff6e8');
    // far hills, then the far tree line in uneven clumps, left open where the sun is
    land(c, w, h, [[-.02, .5], [.12, .465], [.28, .485], [.44, .46], [.7, .49], [.86, .455], [1.02, .48]], '#bba7c3');
    var FAR = ['#9a8fb5', '#9086ad', '#cdbccb', '#c1b2c6', '#7a6f90'];
    [[-.02, .17, 10], [.24, .36, 4], [.68, .76, 4], [.82, 1.03, 9]].forEach(function (g) { for (j = 0; j < g[2]; j++) { var u = (j + R() * .8) / g[2], fh = m * (.05 + R() * .05) * (1 - Math.abs(u - .5) * .7); fir(c, w * lerp(g[0], g[1], u), hz + m * .012, fh, fh * .5, (R() - .5) * .08, R, FAR, 4); } });
    land(c, w, h, [[-.02, .51], [.3, .515], [.6, .503], [1.02, .515]], '#e0cbd1');
    // the middle trees in two clumps either side of the gap, and their shadows running out from the sun's foot toward us
    var mid = [], MID = ['#545b88', '#454b76', '#f0e1de', '#b8b5d0', '#3b3550'];
    [[.15, .35, 7, .6], [.71, .97, 6, .58]].forEach(function (g) { for (j = 0; j < g[2]; j++) mid.push([w * lerp(g[0], g[1], (j + R() * .7) / g[2]), h * (g[3] + R() * .05), m * (.13 + R() * .13)]); });
    mid.forEach(function (t) { var dx = t[0] - sx, dy = t[1] - hz, d = Math.hypot(dx, dy) || 1, L = m * .35 + t[2] * 1.6; c.globalAlpha = .45; poly(c, [t[0] - t[2] * .07, t[1], t[0] + t[2] * .07, t[1], t[0] + dx / d * L + t[2] * .2 * dy / d, t[1] + dy / d * L + t[2] * .1, t[0] + dx / d * L - t[2] * .2 * dy / d, t[1] + dy / d * L - t[2] * .05], '#9fa4cc'); c.globalAlpha = 1; });
    mid.sort(function (a, b) { return a[1] - b[1]; }).forEach(function (t) { fir(c, t[0], t[1], t[2], t[2] * (.4 + R() * .16), (R() - .5) * .08, R, MID); });
    // the near snow, rising into drifts, their shadowed sides blue
    land(c, w, h, [[-.02, .67], [.2, .685], [.42, .655], [.62, .68], [.85, .645], [1.02, .66]], '#eadbdc', '#f6ece7', m * .012);
    hills(c, w, h, h * .82, m * .42, .14, '#f6ece7', R, '#c7c6de');
    // the trail: a narrow trodden groove winding in from the bottom right corner and away over the rise toward the trees on the right; its near wall in shadow, soft footprint dents along it
    var tr = function (t) { var p = qpath([w * .97, h * 1.04], [w * .6, h * .87], [w * .76, h * .668])(t); return [p[0] + Math.sin(t * 7) * m * .012 * (1 - t), p[1]]; }, tw = function (t) { return m * (.026 * Math.pow(1 - t, 1.4) + .0012); };
    strip(c, function (t) { var p = tr(t); return [p[0], p[1] + m * .005 * (1 - t)]; }, tw, '#babbd6', 50); strip(c, tr, function (t) { return tw(t) * .68; }, '#d8d2e2', 50);
    for (i = 0; i < 11; i++) { var t = .05 + i * .075, p = tr(t), s = tw(t) * .55; oval(c, p[0] + (i % 2 ? 1 : -1) * s * .45, p[1], s * .55, s * .3, '#c5c4dc'); }
    // the near firs: a big one framing the left, a younger one in front of it, a sapling by the trail; blue shadow pooled at their feet
    var NEAR = ['#2e3459', '#23284a', '#f8efea', '#bdbcd8', '#2a2235'], n1 = w * (A > 2 ? .08 : .1), n2 = w * (A > 2 ? .24 : .29);
    oval(c, n1 + m * .1, h * .985, m * .3, m * .035, '#c3c2db'); oval(c, n2 + m * .06, h * .925, m * .16, m * .02, '#c3c2db');
    fir(c, n1, h, m * 1.08, m * .52, -.025, R, NEAR, 8); fir(c, n2, h * .93, m * .5, m * .25, .04, R, NEAR, 6); fir(c, w * .9, h * .86, m * .18, m * .09, -.06, R, NEAR, 5);
    // a few big soft flakes drifting past
    [[.42, .2, .006], [.53, .34, .0045], [.77, .16, .0055], [.36, .44, .004], [.86, .4, .007], [.66, .27, .0035], [.48, .1, .004]].forEach(function (f) { disc(c, w * f[0], h * f[1], m * f[2], '#ffffff'); });
  };

  /* ---- The Deep Void: a lone islet with one bare tree hangs in an enormous dark. Bands of nebula mist sweep past it toward a deeper dark up to the right,
     star dust caught along them, and a thin stream of the islet's stones is already being drawn that way ---- */
  P.terrain_deep_void = function (c, w, h, R) {
    var m = Math.min(w, h), A = w / h, ex = w * (A > 2 ? .76 : .74), ey = h * .34, i, k;
    bands(c, w, h, [[.4, '#04050d'], [.8, '#070918'], [1, '#0b0e20']]);
    for (i = 0; i < Math.round(w * h / 3000); i++) disc(c, R() * w, R() * h, .35 + R() * .45, '#465473');
    // the bands: broad near the left and bottom, narrowing toward the eye, each with a faint lit edge; star dust thick along them
    var B = [[-.1, .12, .3, -.06, m * .2, '#0d152c', '#162443', '#22375c'], [-.12, .55, .3, .72, m * .32, '#151430', '#211f41', '#34305e'], [.12, 1.12, .62, .92, m * .38, '#0f1c36', '#18294a', '#263d65'], [1.12, .92, 1.02, .5, m * .2, '#0e1830', '#172744', '#22385c'], [1.1, -.02, .84, .02, m * .12, '#0c1429', '#152240', '#203456']];
    B.forEach(function (b, j) { var path = qpath([w * b[0], h * b[1]], [w * b[2], h * b[3]], [ex, ey]), nrm = function (t) { var p = path(t), q = path(Math.min(1, t + .01)), dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1; return [p, -dy / d, dx / d]; };
      var th = function (t) { return b[4] * Math.pow(1 - t, 1.15) * (.78 + .22 * Math.sin(t * 8 + j * 1.7)); };
      mist(c, path, b[4], [b[5], b[6], b[7]], R, 100);
      for (k = 0; k < Math.round(w * h / 5000); k++) { var t = Math.pow(R(), .85) * .95, n = nrm(t), off = (R() + R() - 1) * th(t) * .5; disc(c, n[0][0] + n[1] * off, n[0][1] + n[2] * off, R() < .07 ? m * .005 + .6 : .4 + R() * .9, R() < .25 ? '#d8c7de' : R() < .6 ? '#a9b8d6' : '#6d7fa6'); } });
    // the eye: the darkest place everything bends toward, a faint broken ring round it
    disc(c, ex, ey, m * .028, '#030409'); c.lineCap = 'round'; c.lineWidth = Math.max(1, m * .004); c.strokeStyle = '#33476b'; c.globalAlpha = .75; c.beginPath(); c.arc(ex, ey, m * .065, 2.6, 4.9); c.stroke(); c.globalAlpha = .4; c.beginPath(); c.arc(ex, ey, m * .1, 5.4, 7.3); c.stroke(); c.globalAlpha = 1; c.lineCap = 'butt';
    // the stream of stones and dust leaving the islet for the eye, smaller as they go
    var ix = w * (A > 2 ? .24 : .28), iy = h * .55, is = m * .14, st = qpath([ix + is * .9, iy + is * .25], [w * .55, h * .58], [ex - m * .04, ey + m * .02]);
    for (k = 0; k < 8; k++) { var u = (k + .4) / 8, q = st(u); shard(c, q[0] + Math.sin(k * 2.3) * m * .015, q[1] + Math.cos(k * 1.9) * m * .015, m * (.024 * Math.pow(1 - u, 1.2) + .004), k + 1, '#4a5373', '#1f2438'); }
    for (k = 0; k < 40; k++) { var u2 = R(), q2 = st(u2); disc(c, q2[0] + (R() - .5) * m * .04 * (1 - u2), q2[1] + (R() - .5) * m * .04 * (1 - u2), .4 + R() * .7, '#8a97b6'); }
    isletV(c, ix, iy, is, ISLE_V);
    // a far stone or two, and a great dark rock close by in the corner, out of the light
    shard(c, w * .52, h * .2, m * .012, 2, '#3a4260', '#191d2f'); shard(c, w * .12, h * .2, m * .02, 4, '#3a4260', '#191d2f');
    jag(c, w * 1.02, h * .86, m * .3, m * .24, 11, .14, 2); fill(c, '#0f1322'); c.save(); jag(c, w * 1.02, h * .86, m * .3, m * .24, 11, .14, 2); c.clip(); jag(c, w * 1.05, h * .9, m * .3, m * .24, 11, .14, 2); fill(c, '#06070e'); c.restore();
  };


  P.terrain_luminescent_caverns = CAV.card;

  window.TZScenes = { ids: Object.keys(S), has: function (id) { return !!S[id]; }, paint: function (ctx, id, w, h, view) { var f = (view === 'card' && P[id]) || S[id]; /* view 'card': the side view, where there is one */ if (!f) return; var s = 0; for (var i = 0; i < id.length; i++) s = s * 31 + id.charCodeAt(i) | 0;
    ctx.save(); f(ctx, w, h, rng(s)); ctx.restore(); } };
})();

// Terrain cards: every <canvas class="tz-art" data-tz="<id>"> renderCard puts in an art window gets that Terrain's side view, painted at
// its own size. Cards are rebuilt with innerHTML all the time, so each size is painted once into a spare canvas and copied after that.
(function () {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || typeof ResizeObserver === 'undefined') return; // tests run without a DOM
  var cache = new Map(), q = 0;
  var paint = function (cv) {
    var id = cv.getAttribute('data-tz'), w = Math.round(cv.clientWidth), h = Math.round(cv.clientHeight);
    if (!w || !h || !TZScenes.has(id)) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1), key = id + '|' + w + '|' + h + '|' + dpr;
    if (cv.getAttribute('data-k') === key) return;
    var src = cache.get(key);
    if (!src) { src = document.createElement('canvas'); src.width = Math.round(w * dpr); src.height = Math.round(h * dpr); var x = src.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      try { TZScenes.paint(x, id, w, h, 'card'); } catch (e) { return; } cache.set(key, src); if (cache.size > 48) cache.delete(cache.keys().next().value); }
    cv.width = src.width; cv.height = src.height; cv.getContext('2d').drawImage(src, 0, 0); cv.setAttribute('data-k', key); cv.classList.add('on');
  };
  var ro = new ResizeObserver(function (es) { es.forEach(function (e) { if (e.target.isConnected) paint(e.target); else ro.unobserve(e.target); }); });
  var scan = function () { q = 0; var list = document.querySelectorAll('canvas.tz-art:not([data-o])'); for (var i = 0; i < list.length; i++) { list[i].setAttribute('data-o', ''); ro.observe(list[i]); } };
  new MutationObserver(function () { if (!q) q = requestAnimationFrame(scan); }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
