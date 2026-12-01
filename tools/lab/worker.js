// Game worker for tools/lab/lab.py: loads the real engine and bots once, then plays games for as long as it is fed.
// stdin: one JSON job per line   { id, a: {captain, cards}, b: {captain, cards}, ta, tb, n, seed }
//   ta/tb: bot tier per deck (0-5, see rkPick in js/ranked.js); n games, seats alternate (deck a goes first on even games).
// stdout: one JSON line per job  { id, r: [[winner 0|1|-1 (a/b/unfinished), turns, aFirst 0|1], ...], ms }
// BENCH=1 node tools/lab/worker.js   -> plays a quick benchmark and prints games per second instead (pre-built decks).
// BENCH=random node tools/lab/worker.js -> the same on seeded random 40-card decks, the lab's real (long-game) workload.
const fs = require('fs'), vm = require('vm'), path = require('path'), readline = require('readline');
const root = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), part = f => read(f).split('// ---------------- browser only')[0];
// The engine runs in this process's own global scope (wrapped in a function so its names stay local), not in a vm context: in a
// vm context every global the engine touches (Math, Object, Number, ...) goes through a slow lookup, which made games ~1.8x slower.
// This process is only a worker, so the engine having the real Math.random (seeded below) is fine.
const E = vm.runInThisContext('(function () {\n' + ['js/cards-data.js', 'js/card-overrides.js', 'js/cards.js', 'js/game.js'].map(read).join('\n;\n') + '\n;\n' + part('js/prebuilt.js') + '\n;\n' + part('js/ranked.js')
  + '\n;\n' + read('tools/lab/expert.js') // tier 6: the expert (Monte Carlo search) bot, lab only
  + '\nreturn { newGame, rkPick: (s, p, t) => (t >= 6 ? xpPick(s, p) : rkPick(s, p, t)), rkTry, rkWeights, RK_W_DEFAULT, PB_DECKS, RK_NEW, CARDS, CAPTAINS, DECK_SIZE, MAX_COPIES };\n})', { filename: 'engine.js' })();
const { newGame, rkPick, rkTry, rkWeights, PB_DECKS } = E;
const seedRng = seed => { let a = seed >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// One game, deck 0 vs deck 1, bot tier per seat, and optionally each seat's board-score weights (strategy mode). Returns [winner seat or -1, turns].
function play(d0, d1, t0, t1, w0, w1) {
  let s = newGame([d0, d1], ['A', 'B']);
  const strat = w0 || w1;
  for (let steps = 0; s.phase !== 'over' && s.turnNo < 200 && steps < 5000; steps++) {
    const p = s.phase === 'defend' ? 1 - s.turn : s.turn;
    if (strat) rkWeights(p ? w1 : w0);
    s = rkTry(s, p, rkPick(s, p, p ? t1 : t0)) || rkTry(s, p, s.phase === 'defend' ? { type: 'defend', i: 0 } : { type: 'end' });
    s.log = []; s.events = []; s.hist = undefined; // nobody reads these here; keeps each copy small (new arrays: the engine shares arrays between states)
  }
  if (strat) rkWeights(null);
  return [s.phase === 'over' ? s.winner : -1, s.turnNo];
}
// { cmd: 'catalog' }: every card a deck can hold, the Captains, deck rules and the pre-built lists, for building and mutating decks.
function catalog() {
  const E2 = E;
  return { cards: E2.CARDS.filter(c => c.type !== 'captain').map(c => ({ id: c.id, name: c.name, type: c.type, main: !!c.main, cost: c.cost ?? 1, archetypes: c.archetypes || [] })),
    captains: E2.CAPTAINS.map(c => ({ id: c.id, name: c.name })), deckSize: E2.DECK_SIZE, maxCopies: E2.MAX_COPIES, weights: E2.RK_W_DEFAULT,
    prebuilt: [...PB_DECKS, ...E2.RK_NEW].map(d => ({ id: d.id, name: d.name, captain: d.captain, cards: d.cards })) };
}
function job(j) {
  if (j.cmd === 'catalog') return { id: j.id, catalog: catalog() };
  if (j.batch) return { id: j.id, batch: j.batch.map(job) }; // several matches per message: less time waiting on the pipe
  if (j.seed != null) seedRng(j.seed);
  const t = Date.now(), r = [];
  for (let k = 0; k < j.n; k++) {
    const aFirst = k % 2 === 0, [w, turns] = aFirst ? play(j.a, j.b, j.ta, j.tb, j.wa, j.wb) : play(j.b, j.a, j.tb, j.ta, j.wb, j.wa);
    r.push([w < 0 ? -1 : (w === 0) === aFirst ? 0 : 1, turns, aFirst ? 1 : 0]); // winner as deck a (0) / deck b (1)
  }
  return { id: j.id, r, ms: Date.now() - t };
}

if (process.env.BENCH === 'random') {
  // The lab's real workload: random legal 40-card decks (long games). A fixed, seeded list of games per tier, so runs compare exactly.
  //   BENCH=random [BENCH_TIERS=0,1,2] [BENCH_GAMES=n] [BENCH_SEED=1] node tools/lab/worker.js
  const cat = catalog(), ids = cat.cards.map(c => c.id), main = new Set(cat.cards.filter(c => c.main).map(c => c.id));
  let a = +(process.env.BENCH_SEED || 1) >>> 0; // deck dealer: its own generator, separate from the game's Math.random
  const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = x => x[Math.floor(r() * x.length)];
  const randomDeck = () => { const cards = {}; for (let n = 0; n < cat.deckSize;) { const id = pick(ids); if ((cards[id] || 0) < (main.has(id) ? 1 : cat.maxCopies)) { cards[id] = (cards[id] || 0) + 1; n++; } } return { captain: pick(cat.captains).id, cards }; };
  const pairs = Array.from({ length: 400 }, () => [randomDeck(), randomDeck()]);
  for (const tier of (process.env.BENCH_TIERS || '0,1,2').split(',').map(Number)) {
    const n = +(process.env.BENCH_GAMES || (tier === 1 ? 600 : 150)), t = Date.now(); let turns = 0;
    for (let k = 0; k < n; k++) { seedRng(1000 + k); turns += play(...pairs[k % pairs.length], tier, tier)[1]; }
    const sec = (Date.now() - t) / 1000;
    console.log(`random decks, tier ${tier}: ${(n / sec).toFixed(1)} games/s on one core (${n} games, ${(turns / n).toFixed(1)} turns avg, ${sec.toFixed(1)}s)`);
  }
} else if (process.env.BENCH) {
  const decks = PB_DECKS.map(d => ({ captain: d.captain, cards: d.cards }));
  for (const tier of (process.env.BENCH_TIERS || '0,1,2').split(',').map(Number)) {
    seedRng(1); const t = Date.now(); let n = 0;
    while (Date.now() - t < 4000) { job({ a: decks[n % decks.length], b: decks[(n * 7 + 3) % decks.length], ta: tier, tb: tier, n: 2 }); n += 2; }
    console.log(`tier ${tier}: ${(n / ((Date.now() - t) / 1000)).toFixed(1)} games/s on one core`);
  }
} else {
  readline.createInterface({ input: process.stdin }).on('line', line => {
    if (!line.trim()) return;
    let out; try { out = job(JSON.parse(line)); } catch (e) { out = { id: (() => { try { return JSON.parse(line).id; } catch { return null; } })(), err: String(e && e.stack || e) }; }
    process.stdout.write(JSON.stringify(out) + '\n');
  });
}
