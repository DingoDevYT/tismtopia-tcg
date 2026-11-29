// Game worker for tools/lab/lab.py: loads the real engine and bots once, then plays games for as long as it is fed.
// stdin: one JSON job per line   { id, a: {captain, cards}, b: {captain, cards}, ta, tb, n, seed }
//   ta/tb: bot tier per deck (0-5, see rkPick in js/ranked.js); n games, seats alternate (deck a goes first on even games).
// stdout: one JSON line per job  { id, r: [[winner 0|1|-1 (a/b/unfinished), turns, aFirst 0|1], ...], ms }
// BENCH=1 node tools/lab/worker.js   -> plays a quick benchmark and prints games per second instead.
const fs = require('fs'), vm = require('vm'), path = require('path'), readline = require('readline');
const root = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), part = f => read(f).split('// ---------------- browser only')[0];
const ctx = vm.createContext({ structuredClone, console });
vm.runInContext(['js/cards-data.js', 'js/card-overrides.js', 'js/cards.js', 'js/game.js'].map(read).join('\n;\n') + '\n;\n' + part('js/prebuilt.js') + '\n;\n' + part('js/ranked.js')
  + '\nthis.E = { newGame, rkPick, rkTry, PB_DECKS, RK_NEW };', ctx);
const { newGame, rkPick, rkTry, PB_DECKS } = ctx.E;
const seedRng = seed => vm.runInContext(`(() => { let a = ${seed >>> 0}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`, ctx);

// One game, deck 0 vs deck 1, bot tier per seat. Returns [winner seat or -1, turns].
function play(d0, d1, t0, t1) {
  let s = newGame([d0, d1], ['A', 'B']);
  for (let steps = 0; s.phase !== 'over' && s.turnNo < 200 && steps < 5000; steps++) {
    const p = s.phase === 'defend' ? 1 - s.turn : s.turn;
    s = rkTry(s, p, rkPick(s, p, p ? t1 : t0)) || rkTry(s, p, s.phase === 'defend' ? { type: 'defend', i: 0 } : { type: 'end' });
    s.log.length = 0; s.events.length = 0; s.hist = undefined; // nobody reads these here; keeps each copy small
  }
  return [s.phase === 'over' ? s.winner : -1, s.turnNo];
}
// { cmd: 'catalog' }: every card a deck can hold, the Captains, deck rules and the pre-built lists, for building and mutating decks.
function catalog() {
  const E2 = vm.runInContext('({ CARDS, CAPTAINS, DECK_SIZE, MAX_COPIES, RK_NEW })', ctx);
  return { cards: E2.CARDS.filter(c => c.type !== 'captain').map(c => ({ id: c.id, name: c.name, type: c.type, main: !!c.main, cost: c.cost ?? 1, group: c.group || null })),
    captains: E2.CAPTAINS.map(c => ({ id: c.id, name: c.name })), deckSize: E2.DECK_SIZE, maxCopies: E2.MAX_COPIES,
    prebuilt: [...PB_DECKS, ...E2.RK_NEW].map(d => ({ id: d.id, name: d.name, captain: d.captain, cards: d.cards })) };
}
function job(j) {
  if (j.cmd === 'catalog') return { id: j.id, catalog: catalog() };
  if (j.batch) return { id: j.id, batch: j.batch.map(job) }; // several matches per message: less time waiting on the pipe
  if (j.seed != null) seedRng(j.seed);
  const t = Date.now(), r = [];
  for (let k = 0; k < j.n; k++) {
    const aFirst = k % 2 === 0, [w, turns] = aFirst ? play(j.a, j.b, j.ta, j.tb) : play(j.b, j.a, j.tb, j.ta);
    r.push([w < 0 ? -1 : (w === 0) === aFirst ? 0 : 1, turns, aFirst ? 1 : 0]); // winner as deck a (0) / deck b (1)
  }
  return { id: j.id, r, ms: Date.now() - t };
}

if (process.env.BENCH) {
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
