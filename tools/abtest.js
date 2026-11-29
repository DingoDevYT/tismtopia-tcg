// A/B deck test: each variant plays every other pre-built deck, same bot tier on both sides, seats alternating, so only the deck differs.
// Prints one JSON line: { variant: [wins, games] }. Parallel runs and the summary: py tools/run_ab.py
//   SEED=1 N=4 TIER=2 node tools/abtest.js        N = games per (variant, opponent) pair
// Variants for the Whipped Wonderland question (Nov 2026): Butter Brigade and the bot deck, each with and without the Terrain.
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), part = f => read(f).split('// ---------------- browser only')[0];
const ctx = vm.createContext({ structuredClone, console });
vm.runInContext(['js/cards-data.js', 'js/card-overrides.js', 'js/cards.js', 'js/game.js'].map(read).join('\n;\n') + '\n;\n' + part('js/prebuilt.js') + '\n;\n' + part('js/ranked.js')
  + '\nthis.E = { newGame, rkPick, rkTry, PB_DECKS, RK_NEW, deckProblems };', ctx);
const SEED = +(process.env.SEED || 1), N = +(process.env.N || 4), TIER = +(process.env.TIER || 2);
vm.runInContext(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`, ctx);
const { newGame, rkPick, rkTry, PB_DECKS, RK_NEW, deckProblems } = ctx.E;

const swap = (cards, out, add) => { const c = { ...cards }; for (const k of out) delete c[k]; return { ...c, ...add }; };
const bb = PB_DECKS.find(d => d.id === 'butter-brigade'), bot = RK_NEW.find(d => d.id === 'bot-whipped-wonderland');
const noWW = cards => swap(cards, ['terrain_whipped_wonderland'], { item_nicer_mondays_v2: 2 }); // Butter Brigade's original 2 cards back
// SET=ww (default): the Terrain question. SET=butter: Butter Brigade with one boost switched off at a time (a rule change, so it also
// applies when an opponent's deck uses that card, as a real nerf would). patch(CARD) changes cards for that variant only.
const off = (...ids) => C => { for (const id of ids) delete C[id].mod; };
const SETS = {
  ww: [['Butter Brigade + Terrain', bb.cards], ['Butter Brigade, no Terrain', noWW(bb.cards)], ['Bot deck + Terrain', bot.cards], ['Bot deck, no Terrain', noWW(bot.cards)]],
  butter: [['Butter Brigade as it is', bb.cards], ['no Custard +1 power', bb.cards, off('scrunge_custard')], ['no Whippie +1 armour', bb.cards, off('scrunge_whippie')],
    ['no Butter Item +1 power', bb.cards, off('item_butter')], ['no Mare +1 power', bb.cards, off('scrunge_mayree')],
    ['no Butter boosts at all', bb.cards, off('scrunge_custard', 'scrunge_whippie', 'item_butter')]],
};
const VARIANTS = SETS[process.env.SET || 'ww'];
if (!VARIANTS) throw new Error('SET must be one of ' + Object.keys(SETS).join(', '));
for (const [k, cards] of VARIANTS) { const p = deckProblems({ captain: bb.captain, cards }); if (p.length) throw new Error(`${k}: ${p.join(' ')}`); }
const CARD = vm.runInContext('CARD', ctx);
const opps = PB_DECKS.filter(d => d.id !== 'butter-brigade');

function play(decks) {
  let s = newGame(decks, ['A', 'B']);
  const pol = (st, p) => rkPick(st, p, TIER);
  for (let steps = 0; s.phase !== 'over' && s.turnNo < 200 && steps < 5000; steps++) {
    const p = s.phase === 'defend' ? 1 - s.turn : s.turn;
    s = rkTry(s, p, pol(s, p)) || rkTry(s, p, s.phase === 'defend' ? { type: 'defend', i: 0 } : { type: 'end' });
    s.log = []; s.events = [];
  }
  return s.phase === 'over' ? s.winner : -1;
}
const out = {};
for (const [name, cards, patch] of VARIANTS) {
  const saved = patch && JSON.stringify(Object.fromEntries(Object.keys(CARD).map(id => [id, CARD[id].mod])));
  if (patch) patch(CARD);
  const me = { captain: bb.captain, cards }, r = (out[name] = [0, 0]);
  for (const o of opps) for (let k = 0; k < N; k++) {
    const seat = k % 2, w = play(seat ? [{ captain: o.captain, cards: o.cards }, me] : [me, { captain: o.captain, cards: o.cards }]);
    if (w < 0) continue;
    r[1]++; if (w === seat) r[0]++;
  }
  if (patch) for (const [id, m] of Object.entries(JSON.parse(saved))) { if (m === undefined) delete CARD[id].mod; else CARD[id].mod = m; } // undo for the next variant
}
console.log(JSON.stringify(out));
