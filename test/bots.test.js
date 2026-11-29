// Bots, decks and the newer rules (Terrains, removal, discard piles, hand limit, late game), on the real engine.
// Heavy: plays a lot of full bot-vs-bot games. Not part of test/game.test.js; run on its own when the PC is free:
//   node test/bots.test.js                  (defaults below, a few minutes)
//   GAMES=1000 DEEP=20 SEED=7 node test/bots.test.js
// GAMES: games per fast pairing (tiers 0-2), DEEP: games per pairing that uses a lookahead bot (tiers 3-5, ~0.5 s per move),
// RANDOM: random 40-card decks to try, SEED: random seed (printed on failure so a run can be replayed exactly).
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), part = f => read(f).split('// ---------------- browser only')[0];
const GAMES = +(process.env.GAMES || 120), DEEP = +(process.env.DEEP || 4), RANDOM = +(process.env.RANDOM || 60), SEED = +(process.env.SEED || 1);

const ctx = vm.createContext({ structuredClone, console });
vm.runInContext(['js/cards-data.js', 'js/card-overrides.js', 'js/cards.js', 'js/game.js'].map(read).join('\n;\n') + '\n;\n' + part('js/prebuilt.js') + '\n;\n' + part('js/ranked.js')
  + `\nthis.E = { CARDS, CAPTAINS, CARD, newGame, apply, deckProblems, rkPick, rkTry, rkVal, botSpell, terrainGood, PB_DECKS, RK_NEW, rkBotPool, fieldMax, HAND_MAX, DECK_SIZE, MAX_COPIES, goofMax, BORE_MAX };`, ctx);
const E = ctx.E;
// Seeded random inside the game (Math.random of the game's own context: shuffles, coin flips, bot choices), so a failing run replays.
vm.runInContext(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`, ctx);
const rnd = () => vm.runInContext('Math.random()', ctx);

const fails = [];
let checks = 0;
const ok = (c, m) => { checks++; if (!c && fails.length < 60) fails.push(m); };
const F = (id, hp) => ({ id, hp: hp ?? E.CARD[id].hp, t: 0 });
const deck = d => ({ captain: d.captain, cards: d.cards });

// A mid-game state: player 0 to act, plenty of Actions, both decks stocked, empty boards.
function fresh() {
  const g = E.newGame([deck(E.PB_DECKS[0]), deck(E.PB_DECKS[0])], ['A', 'B']);
  g.turn = 0; g.turnNo = 5; g.actions = 9; g.phase = 'play';
  for (const p of g.players) { p.hand = []; p.field = []; p.effects = []; p.terrain = null; p.discard = []; p.goof = 0; p.bore = 0; }
  return g;
}

// ---------- 1. every deck the bots can draw is legal ----------
function decks() {
  const all = [...E.PB_DECKS, ...E.RK_NEW];
  for (const d of all) ok(!E.deckProblems(deck(d)).length, `deck ${d.id}: ${E.deckProblems(deck(d)).join(' ')}`);
  ok(E.RK_NEW.length === 3, `3 bot-only decks with the new cards (got ${E.RK_NEW.length})`);
  const newIds = ['terrain_whipped_wonderland', 'terrain_chaotic_battlefield', 'item_pocket_sand', 'item_ban_hammer', 'item_spring_cleaning', 'item_server_wipe'];
  for (const id of newIds) ok(E.RK_NEW.some(d => d.cards[id]), `some bot deck uses ${id}`);
  for (let t = 0; t <= 5; t++) ok(E.rkBotPool(t).length > 0, `tier ${t} has decks`);
  ok(E.rkBotPool(2).some(d => d.id.startsWith('bot-')) && E.rkBotPool(3).some(d => d.id.startsWith('bot-')), 'Gold and Platinum can draw the new decks');
}

// ---------- 2. the bots' card choices (botSpell, terrainGood) ----------
function choices() {
  let g = fresh(); g.players[0].hand = ['item_ban_hammer'];
  ok(E.botSpell(g, 0) === -1, 'Ban Hammer waits while their field is empty');
  g.players[1].field = [F('jimmy_arhakoth')]; ok(E.botSpell(g, 0) === 0, 'Ban Hammer is played on a big Character');
  g = fresh(); g.players[0].hand = ['item_spring_cleaning']; ok(E.botSpell(g, 0) === -1, 'Spring Cleaning waits while they have no Items');
  g.players[1].effects = [{ id: 'item_butter', turns: 2 }]; ok(E.botSpell(g, 0) === 0, 'Spring Cleaning removes their Item');
  g = fresh(); g.players[0].hand = ['item_wifi_password']; ok(E.botSpell(g, 0) === -1, 'no stealing from an empty hand');
  g = fresh(); g.players[0].hand = ['item_server_wipe']; g.actions = 3; g.players[1].field = [F('scrunge_snoob')];
  ok(E.botSpell(g, 0) === -1, 'Server Wipe (4) is not played with 3 Actions');
  g = fresh(); g.players[0].hand = ['item_pocket_sand']; g.players[1].field = [F('scrunge_snoob')]; ok(E.botSpell(g, 0) === 0, 'Pocket Sand finishes a 1 HP Character');

  // Chaotic Battlefield: +2 power for everyone; good with at least as many attackers, never into a Clash that loses more than it wins
  const CB = E.CARD.terrain_chaotic_battlefield, WW = E.CARD.terrain_whipped_wonderland;
  g = fresh(); g.players[0].hand = ['terrain_chaotic_battlefield']; g.players[0].field = [F('jangle_fenrik'), F('jangle_rose')]; g.players[1].field = [F('jangle_grim')];
  ok(E.terrainGood(g, 0, CB), 'Chaotic Battlefield: played with more attackers than them');
  g.players[1].field = [F('jangle_grim'), F('jangle_rose'), F('jegg_aj')]; ok(!E.terrainGood(g, 0, CB), 'Chaotic Battlefield: held while they have more attackers');
  g = fresh(); g.players[0].field = []; g.players[0].hand = ['terrain_chaotic_battlefield']; ok(!E.terrainGood(g, 0, CB), 'Chaotic Battlefield: held with an empty field');
  // a Clash: their Chaotic Battlefield wipes both fields when any second Terrain lands
  g = fresh(); g.players[1].terrain = 'terrain_chaotic_battlefield'; g.players[0].hand = ['terrain_whipped_wonderland'];
  g.players[0].field = [F('scrunge_custard'), F('scrunge_whippie'), F('jimmy_arhakoth')]; g.players[1].field = [F('scrunge_snoob')];
  ok(!E.terrainGood(g, 0, WW), 'Clash: no Terrain that would wipe our bigger field');
  g.players[0].field = [F('scrunge_snoob')]; g.players[1].field = [F('jimmy_arhakoth'), F('scrunge_maxos'), F('jegg_anxio')];
  ok(E.terrainGood(g, 0, WW), 'Clash: a Terrain that wipes their bigger field is played');
  // Whipped Wonderland wants Butters
  g = fresh(); g.players[0].hand = ['terrain_whipped_wonderland']; g.players[0].deck = Array(30).fill('jangle_grim');
  ok(!E.terrainGood(g, 0, WW), 'Whipped Wonderland: held with no Butters');
  g.players[0].deck = [...Array(27).fill('jangle_grim'), 'scrunge_custard', 'scrunge_whippie', 'scrunge_monterey']; ok(E.terrainGood(g, 0, WW), 'Whipped Wonderland: played with 3 Butters in reach');
  g.players[0].terrain = 'terrain_whipped_wonderland'; ok(!E.terrainGood(g, 0, WW), 'no replaying the Terrain already out');

  // every tier picks a legal action in a busy board, and never plays a Terrain that hurts it
  g = fresh(); g.players[0].hand = ['terrain_chaotic_battlefield', 'item_ban_hammer', 'jangle_grim', 'item_brain_dump']; g.players[0].field = [F('jangle_fenrik')];
  g.players[1].field = [F('jimmy_arhakoth'), F('scrunge_maxos')]; g.players[1].effects = [{ id: 'item_butter', turns: 2 }];
  for (let t = 0; t <= 5; t++) { const a = E.rkPick(g, 0, t); ok(!!E.rkTry(g, 0, a), `tier ${t}: picks a legal action (${JSON.stringify(a)})`); }
}

// ---------- 3. full games with every invariant checked after every action ----------
const total = s => s.players.reduce((n, p) => n + p.deck.length + p.hand.length + p.field.length + p.effects.length + (p.discard || []).length + (p.terrain ? 1 : 0), 0);
const stats = { games: 0, unfinished: 0, terrains: 0, clashes: 0, removal: 0, lateGames: 0, handLimit: 0, wins: {} };
function play(decks2, tiers, label) {
  let s = E.newGame(decks2, ['A', 'B']); const start = total(s);
  for (let steps = 0; s.phase !== 'over' && s.turnNo < 200 && steps < 5000; steps++) {
    const p = s.phase === 'defend' ? 1 - s.turn : s.turn, a = E.rkPick(s, p, tiers[p]);
    const before = s, handBefore = s.players[p].hand.length;
    let n = E.rkTry(s, p, a);
    if (!n) { ok(false, `${label}: tier ${tiers[p]} picked an illegal action ${JSON.stringify(a)} on turn ${s.turnNo}`); n = E.rkTry(s, p, s.phase === 'defend' ? { type: 'defend', i: 0 } : { type: 'end' }); if (!n) break; }
    s = n;
    // what happened, for the coverage counts
    if (a.type === 'play') { const id = before.players[p].hand[a.i], c = E.CARD[id];
      if (c.type === 'terrain') { stats.terrains++; if (before.players[1 - p].terrain) stats.clashes++; }
      if ((c.onPlay || []).some(o => ['dmgTo', 'kill', 'dmgAll', 'purgeItem'].includes(o[0]))) stats.removal++; }
    if (a.type === 'end' && handBefore > E.HAND_MAX) stats.handLimit++;
    // invariants
    const at = `${label}, turn ${s.turnNo}`;
    ok(total(s) === start, `${at}: cards conserved (${total(s)} vs ${start}) after ${JSON.stringify(a)}`);
    for (const [k, P] of s.players.entries()) {
      ok(P.field.length <= E.fieldMax(s), `${at}: player ${k} has ${P.field.length} Characters (max ${E.fieldMax(s)})`);
      ok(P.field.every(f => f.hp > 0), `${at}: a defeated Character stayed on the field`);
      ok(Number.isFinite(P.goof) && P.goof >= 0 && P.goof <= E.goofMax(P), `${at}: player ${k} Creativity ${P.goof}`);
      ok(Number.isFinite(P.bore) && P.bore >= 0, `${at}: player ${k} Boredom ${P.bore}`);
      ok(!P.terrain || E.CARD[P.terrain]?.type === 'terrain', `${at}: bad Terrain ${P.terrain}`);
    }
    ok(Number.isFinite(s.actions) && s.actions >= 0, `${at}: Actions ${s.actions}`);
    if (a.type === 'end') { // the limit applies when the turn ends; cards drawn at the opponent's turn start (e.g. a Group Chat Clash) come after
      const later = (s.events || []).filter(e => e.k === 'draw' && e.p === p).length;
      ok(s.players[p].hand.length - later <= E.HAND_MAX, `${at}: ended a turn holding ${s.players[p].hand.length - later} cards`);
    }
    ok(!s.hist || s.hist.length <= 40, `${at}: history grew past 40`);
    s.log = []; s.events = [];
    if (fails.length >= 60) break;
  }
  stats.games++;
  if (s.turnNo >= 10) stats.lateGames++;
  if (s.phase !== 'over') { stats.unfinished++; return -1; }
  ok(s.players[1 - s.winner].bore >= E.BORE_MAX, `${label}: the loser is the one bored out`);
  return s.winner;
}
const pick = a => a[Math.floor(rnd() * a.length)];
function games() {
  const pool = [...E.PB_DECKS, ...E.RK_NEW];
  // fast tiers against each other, random decks from the whole pool (new decks included), seats alternating
  for (const [a, b] of [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2], [0, 2]]) for (let k = 0; k < GAMES; k++) play([deck(pick(pool)), deck(pick(pool))], k % 2 ? [b, a] : [a, b], `tiers ${a}v${b} game ${k}`);
  // every new deck against every pre-built deck, Gold bots
  for (const d of E.RK_NEW) for (const o of E.PB_DECKS) for (let k = 0; k < 2; k++) {
    const w = play(k ? [deck(o), deck(d)] : [deck(d), deck(o)], [2, 2], `${d.id} vs ${o.id}`);
    if (w >= 0) { const key = d.id; stats.wins[key] = stats.wins[key] || [0, 0]; stats.wins[key][1]++; if (w === k) stats.wins[key][0]++; }
  }
  // the lookahead bots (slow: about half a second a move)
  for (const t of [3, 4, 5]) for (let k = 0; k < DEEP; k++) play([deck(pick(pool)), deck(pick(pool))], k % 2 ? [2, t] : [t, 2], `tier ${t} vs 2 game ${k}`);
}

// ---------- 4. random legal decks from every card (new ones included) ----------
function randomDeck() {
  const ids = E.CARDS.filter(c => c.type !== 'captain').map(c => c.id), cards = {};
  for (let n = 0; n < E.DECK_SIZE;) { const id = pick(ids), c = E.CARD[id], max = c.main ? 1 : E.MAX_COPIES; if ((cards[id] || 0) < max) { cards[id] = (cards[id] || 0) + 1; n++; } }
  return { captain: pick(E.CAPTAINS).id, cards };
}
function randomDecks() {
  for (let k = 0; k < RANDOM; k++) {
    const a = randomDeck(), b = randomDeck();
    ok(!E.deckProblems(a).length, `random deck ${k} is legal: ${E.deckProblems(a).join(' ')}`);
    play([a, b], [k % 3, 2], `random decks ${k}`);
  }
}

const t0 = Date.now();
for (const [name, f] of [['decks', decks], ['choices', choices], ['games', games], ['random decks', randomDecks]]) {
  try { f(); } catch (e) { fails.push(`${name} crashed: ${e.stack}`); }
}
console.log(`bots.test.js: ${stats.games} games (${stats.unfinished} hit the turn cap), ${checks} checks, seed ${SEED}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
console.log(`  coverage: ${stats.terrains} Terrains played (${stats.clashes} Clashes), ${stats.removal} removal Items, ${stats.lateGames} games reached the late game, ${stats.handLimit} hand-limit ends`);
for (const [id, [w, n]] of Object.entries(stats.wins)) console.log(`  ${id.padEnd(24)} ${(100 * w / Math.max(1, n)).toFixed(0)}% vs the pre-built decks (${n} games, Gold bots)`);
ok(stats.terrains > 0 && stats.removal > 0, 'the bots actually played Terrains and removal');
ok(stats.unfinished <= stats.games * 0.02, `at most 2% of games hit the turn cap (${stats.unfinished}/${stats.games})`);
if (fails.length) { console.log(`bots.test.js FAIL (replay with SEED=${SEED}):\n  ` + fails.join('\n  ')); process.exit(1); }
console.log('bots.test.js: all checks passed');
