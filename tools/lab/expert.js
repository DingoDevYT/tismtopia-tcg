// The expert bot ("tier 6"): Monte Carlo search on the real rules, for the deck lab's slow, strongest games (never used on the site).
// Loaded by tools/lab/worker.js after js/ranked.js, in the same scope (uses apply/cloneState/shuffle from game.js, rkTry/rkPick/rkVal/
// rkOptions/rkBlockers/rkOrder from ranked.js).
//
// For each decision it tries every legal option many times, each time:
//   1. guesses the hidden information: the opponent's hand and deck are shuffled together and re-dealt (same hand size), and its own
//      deck is shuffled, so it never peeks (a "determinized" Monte Carlo search);
//   2. takes the option, then plays the game on with fast Silver bots (tier 1) for both sides for a few turns;
//   3. scores the result: 1 for a win, 0 for a loss, otherwise the board score squashed to 0-1.
// Options are sampled with UCB1 (more samples go to the promising ones), and the most-sampled option is played.
// XP_SIMS = simulations per decision; XP_TURNS = game turns each simulation looks ahead (env vars of the same names override both).
const XP_ENV = typeof process !== 'undefined' ? process.env : {};
let XP_SIMS = +XP_ENV.XP_SIMS || 64, XP_TURNS = +XP_ENV.XP_TURNS || 300; // full-game playouts: short horizons judged by board score played greedily and lost to Silver (30%); to the end it wins ~80%
const xpDeal = (s, p) => {
  const n = cloneState(s), o = n.players[1 - p] = { ...n.players[1 - p] }, me = n.players[p] = { ...n.players[p] };
  const pool = shuffle([...o.hand, ...o.deck], Math.random);
  o.hand = pool.slice(0, o.hand.length); o.deck = pool.slice(o.hand.length);
  me.deck = shuffle(me.deck, Math.random);
  return n;
};
const xpScore = (n, p) => (n.phase === 'over' ? (n.winner === p ? 1 : 0) : 1 / (1 + Math.exp(-rkVal(n, p) / 8)));
function xpPlayout(n, p) {
  const end = n.turnNo + XP_TURNS;
  for (let k = 0; n && n.phase !== 'over' && n.turnNo < end && k < 400; k++) {
    const q = n.phase === 'defend' ? 1 - n.turn : n.turn;
    n = rkTry(n, q, rkPick(n, q, 1)) || rkTry(n, q, n.phase === 'defend' ? { type: 'defend', i: 0 } : { type: 'end' });
  }
  return n;
}
function xpPick(s, p) {
  const opts = s.phase === 'defend' ? rkBlockers(s, p).map(i => ({ type: 'defend', i, order: rkOrder(s, p, i) })) : [...rkOptions(s, p), RK_END];
  if (opts.length <= 1) return opts[0] || RK_END;
  const n = opts.map(() => 0), v = opts.map(() => 0);
  for (let t = 0; t < Math.max(XP_SIMS, opts.length); t++) {
    let k = t < opts.length ? t : 0;
    if (t >= opts.length) { let best = -1; for (let i = 0; i < opts.length; i++) { const u = v[i] / n[i] + 0.7 * Math.sqrt(Math.log(t) / n[i]); if (u > best) { best = u; k = i; } } }
    const d = xpDeal(s, p), after = rkTry(d, p, opts[k]);
    v[k] += after ? xpScore(xpPlayout(after, p), p) : 0; n[k]++;
  }
  let pick = 0; for (let i = 1; i < opts.length; i++) if (n[i] > n[pick] || (n[i] === n[pick] && v[i] > v[pick])) pick = i;
  return opts[pick];
}
