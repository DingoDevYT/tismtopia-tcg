// Speed work must never change a game: plays the same seeded bot games on a reference copy of the engine and on the current one and
// compares the whole state (log, events and history included) after every action. Any difference is a bug.
//   node test/perf-equiv.test.js                 reference = js/ at git HEAD (run it before committing engine speed-ups)
//   REF=4b22e9b node test/perf-equiv.test.js     reference = js/ at that commit;   OLD=some/dir: reference = the .js files in that folder
//   GAMES=240 DEEP=6 RANDOM=1 SEED=0             fast-tier games (tiers 0-2), lookahead games (tier 3), random decks (0 = pre-built only), seeds
const fs = require('fs'), vm = require('vm'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), FILES = ['js/cards-data.js', 'js/card-overrides.js', 'js/cards.js', 'js/game.js', 'js/prebuilt.js', 'js/ranked.js'];
const GAMES = +(process.env.GAMES || 240), DEEP = +(process.env.DEEP || 6), RANDOM = process.env.RANDOM !== '0', SEED = +(process.env.SEED || 0);
const cur = f => fs.readFileSync(path.join(root, f), 'utf8');
const ref = f => process.env.OLD ? fs.readFileSync(path.join(process.env.OLD, path.basename(f)), 'utf8')
  : execFileSync('git', ['show', `${process.env.REF || 'HEAD'}:${f}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
// One engine: in its own vm context (how the tests load it), or, `here`, in this process's global scope wrapped in a function (how
// tools/lab/worker.js loads it). Date.now is frozen so the lookahead bots' thinking deadline never cuts a search short (it is the
// only thing in the bots that depends on speed); Math.random is seeded per game.
const MULBERRY = n => `(() => { let a = ${n >>> 0}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;
function load(read, here) {
  const part = f => read(f).split('// ---------------- browser only')[0];
  const src = FILES.slice(0, 4).map(read).join('\n;\n') + '\n;\n' + part('js/prebuilt.js') + '\n;\n' + part('js/ranked.js') + '\nDate.now = () => 0;\n';
  const out = 'return { newGame, rkPick, rkTry, PB_DECKS, RK_NEW, CARDS, CAPTAINS, CARD, DECK_SIZE, MAX_COPIES };';
  if (here) return { E: vm.runInThisContext(`(function () {\n${src}\n${out}\n})`)(), seed: n => vm.runInThisContext(MULBERRY(n)) };
  const c = vm.createContext({ structuredClone, console });
  return { E: vm.runInContext(`(function () {\n${src}\n${out}\n})()`, c), seed: n => vm.runInContext(MULBERRY(n), c) };
}
const A = load(ref), B = load(cur), C = load(cur, true);
if (FILES.every(f => ref(f).replace(/\r/g, '') === cur(f).replace(/\r/g, ''))) console.log('perf-equiv.test.js: note: the reference engine is identical to the current one (compare with REF=<older commit> or OLD=<dir>)');

// Decks: the pre-built lists, and random legal 40-card decks from every card (dealt by their own generator, the same for every engine).
let d = 7 + SEED;
const r = () => { d = (d + 0x6D2B79F5) >>> 0; let t = d; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = x => x[Math.floor(r() * x.length)], E = B.E;
const pre = [...E.PB_DECKS, ...E.RK_NEW].map(x => ({ captain: x.captain, cards: x.cards }));
const ids = E.CARDS.filter(c => c.type !== 'captain').map(c => c.id);
const randomDeck = () => { const cards = {}; for (let n = 0; n < E.DECK_SIZE;) { const id = pick(ids), max = E.CARD[id].main ? 1 : E.MAX_COPIES; if ((cards[id] || 0) < max) { cards[id] = (cards[id] || 0) + 1; n++; } } return { captain: pick(E.CAPTAINS).id, cards }; };
const deckFor = k => (RANDOM && k % 2 ? randomDeck() : pick(pre));
const jobs = [];
for (let k = 0; k < GAMES; k++) jobs.push({ k, decks: [deckFor(k), deckFor(k + 1)], tiers: [[0, 0], [1, 1], [2, 2], [0, 1], [1, 2], [2, 0]][k % 6], clear: k % 4 === 3 });
for (let k = 0; k < DEEP; k++) jobs.push({ k: GAMES + k, decks: [deckFor(k), deckFor(k + 1)], tiers: k % 2 ? [3, 2] : [1, 3], clear: false });

// The game loop of tools/lab/worker.js. clear: like the lab, drop the log, events and history after every action.
function* game(c, j) {
  c.seed(5000 + j.k + SEED * 100000);
  let s = c.E.newGame(j.decks, ['A', 'B']);
  yield JSON.stringify(s);
  for (let steps = 0; s.phase !== 'over' && s.turnNo < 200 && steps < 5000; steps++) {
    const p = s.phase === 'defend' ? 1 - s.turn : s.turn;
    s = c.E.rkTry(s, p, c.E.rkPick(s, p, j.tiers[p])) || c.E.rkTry(s, p, s.phase === 'defend' ? { type: 'defend', i: 0 } : { type: 'end' });
    yield JSON.stringify(s);
    if (j.clear) { s.log = []; s.events = []; s.hist = undefined; }
  }
}
const diff = (u, v, at) => { if (JSON.stringify(u) === JSON.stringify(v)) return; if (u && v && typeof u === 'object' && typeof v === 'object') { for (const key of new Set([...Object.keys(u), ...Object.keys(v)])) diff(u[key], v[key], at + '.' + key); } else console.log(`  ${at}: ref=${JSON.stringify(u)} now=${JSON.stringify(v)}`); };
// Each game on the reference (A), the current engine as the tests load it (B) and as the lab's worker loads it (C).
let fails = 0, states = 0; const time = [0, 0, 0];
for (const j of jobs) {
  const gs = [A, B, C].map(c => game(c, j));
  for (let step = 0; ; step++) {
    const [x, ...ys] = gs.map((g, k) => { const t = process.hrtime.bigint(), v = g.next(); time[k] += Number(process.hrtime.bigint() - t); return v; });
    if (x.done && ys.every(y => y.done)) break;
    states++;
    const k = ys.findIndex(y => x.done !== y.done || x.value !== y.value);
    if (k >= 0) {
      const y = ys[k]; fails++;
      if (fails <= 3) { console.log(`game ${j.k} (tiers ${j.tiers}, ${k ? 'worker-style load' : 'vm load'}) differs at step ${step}:`); if (x.value && y.value) diff(JSON.parse(x.value), JSON.parse(y.value), 's'); else console.log(`  one game ended early (ref done=${x.done})`); }
      break;
    }
  }
}
if (fails) { console.log(`perf-equiv.test.js FAIL: ${fails}/${jobs.length} games differ`); process.exit(1); }
console.log(`perf-equiv.test.js: ${jobs.length} games, ${states} states identical on all three (time: reference ${(time[0] / 1e9).toFixed(1)}s, current ${(time[1] / 1e9).toFixed(1)}s, current worker-style ${(time[2] / 1e9).toFixed(1)}s)`);
