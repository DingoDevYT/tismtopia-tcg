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
