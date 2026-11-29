// The engine's hand-written state copy (cloneState in js/game.js) must behave exactly like a full deep copy (structuredClone).
// Plays the same seeded bot games with each and compares every state. Run: node test/clone.test.js  [GAMES=60]
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), part = f => read(f).split('// ---------------- browser only')[0];
const src = ['js/cards-data.js', 'js/card-overrides.js', 'js/cards.js', 'js/game.js'].map(read).join('\n;\n') + '\n;\n' + part('js/prebuilt.js') + '\n;\n' + part('js/ranked.js')
  + '\nthis.E = { newGame, rkPick, rkTry, PB_DECKS, RK_NEW };';
if (!src.includes('const s = cloneState(s0);')) throw new Error('apply no longer uses cloneState: update this test');
const load = deep => { const c = vm.createContext({ structuredClone, console }); vm.runInContext(deep ? src.replace('const s = cloneState(s0);', 'const s = structuredClone(s0);') : src, c); return c; };
const seed = (c, n) => vm.runInContext(`(() => { let a = ${n}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`, c);
const fast = load(false), deep = load(true), GAMES = +(process.env.GAMES || 60);
const decks = c => [...c.E.PB_DECKS, ...c.E.RK_NEW].map(d => ({ captain: d.captain, cards: d.cards }));
let fails = 0, states = 0;
function game(c, k) {
  seed(c, 1000 + k); const D = decks(c), out = [], tier = [0, 1, 2][k % 3];
  let s = c.E.newGame([D[k % D.length], D[(k * 5 + 2) % D.length]], ['A', 'B']);
  for (let steps = 0; s.phase !== 'over' && s.turnNo < 200 && steps < 5000; steps++) {
    const p = s.phase === 'defend' ? 1 - s.turn : s.turn;
    s = c.E.rkTry(s, p, c.E.rkPick(s, p, tier)) || c.E.rkTry(s, p, s.phase === 'defend' ? { type: 'defend', i: 0 } : { type: 'end' });
    out.push(JSON.stringify({ ...s, events: s.events.length }));
  }
  return out;
}
for (let k = 0; k < GAMES; k++) {
  const a = game(fast, k), b = game(deep, k); states += a.length;
  const i = a.findIndex((x, j) => x !== b[j]);
  if (i >= 0 || a.length !== b.length) { fails++; if (fails <= 3) { console.log(`game ${k}: differs at step ${i < 0 ? Math.min(a.length, b.length) : i}`); const x = JSON.parse(a[i] || '{}'), y = JSON.parse(b[i] || '{}'); const walk = (u, v, p) => { if (JSON.stringify(u) === JSON.stringify(v)) return; if (u && v && typeof u === 'object' && typeof v === 'object') { for (const key of new Set([...Object.keys(u), ...Object.keys(v)])) walk(u[key], v[key], p + '.' + key); } else console.log('  ' + p + ': fast=' + JSON.stringify(u) + ' deep=' + JSON.stringify(v)); }; walk(x, y, 's'); } }
}
if (fails) { console.log(`clone.test.js FAIL: ${fails}/${GAMES} games differ`); process.exit(1); }
console.log(`clone.test.js: ${GAMES} games, ${states} states identical with cloneState and structuredClone`);
