"""The deck lab: plays the real game engine on every core all day, evolves decks, and works out what wins and why.

  py tools/lab/lab.py                 # opens the live dashboard at http://localhost:8765 (start, pause, settings, matchups there)
  py tools/lab/lab.py --headless --hours 8 --tiers 1,2    # no dashboard: run straight away, write tools/lab/data/report.md
  py tools/lab/lab.py --report        # just rewrite the report from the games recorded so far

How it works
  * Workers: one node process per core (tools/lab/worker.js), the engine loaded once, fed match after match (below-normal priority).
  * Population: every pre-built deck (fixed anchors), plus random legal decks and mutants of the best. A match is a few games between
    two decks with the same bot tier on both sides, seats alternating, so only the decks differ.
  * Ratings: an Elo ladder per deck. Every few hundred matches the worst evolved decks are dropped and the best are copied with 1-3
    card or Captain changes (an evolutionary search for the strongest list).
  * Data: every game goes into tools/lab/data/<run>.sqlite, so a run can be resumed; "New run" starts a fresh file.
  * Analysis: top decks with confidence ranges, Captains, first-player advantage, game length, and per-card impact from a logistic
    regression on card counts (how much one more copy of a card moves the win chance, with the rest of the deck held equal).
"""
import argparse, hashlib, http.server, json, math, os, queue, random, socketserver, sqlite3, subprocess, threading, time, webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DATA = os.path.join(HERE, 'data')
DEFAULTS = dict(workers=max(1, (os.cpu_count() or 2) - 1), tiers='1', games=4, population=64, evolve_every=400, min_games=40,  # tier 1 (Silver) is the fastest bot
                strat_share=0.0, strat_tier=3)  # playstyle matches: share of all matches, and the bot tier that plays them (3+ lean on the weights most)

# ---------------- playstyles (evolved bot strategies) ----------------
# A playstyle is a set of board-score weights for the bots (RK_W in js/ranked.js): how much they value Creativity, avoiding Boredom,
# Characters on the field and their HP, cards in hand, Items, a Terrain, and saved Actions. Both bots play the same deck, so the
# playstyle is the only difference; the strongest are mutated, like decks.
W_LABEL = {'goof': ('Super-hungry', 'Ignores Creativity'), 'bore': ('Defensive', 'Reckless'), 'unit': ('Board-filler', 'Lean board'), 'hp': ('Tank-minded', 'Trades freely'),
           'hand': ('Card hoarder', 'Plays it all'), 'item': ('Item-heavy', 'Skips Items'), 'terrain': ('Terrain-focused', 'Skips Terrains'), 'act': ('Action-saver', 'Spends every Action')}


def w_label(w, base):
    r = sorted(((w[k] / base[k], k) for k in base if base[k]), reverse=True)
    out = [W_LABEL[k][0] for x, k in r[:2] if x > 1.25] + [W_LABEL[k][1] for x, k in r[::-1][:1] if x < 0.6]
    return ' · '.join(out) or 'Balanced'


def w_mutate(w, rng):
    w = dict(w)
    for k in rng.sample(list(w), rng.randint(1, 3)): w[k] = round(max(0.0, w[k] * math.exp(rng.gauss(0, 0.35)) + rng.gauss(0, 0.05)), 3)
    return w


# ---------------- workers ----------------
class Worker:
    def __init__(self):
        self.p = subprocess.Popen(['node', os.path.join(HERE, 'worker.js')], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding='utf-8', bufsize=1,
                                  creationflags=0x00004000 if os.name == 'nt' else 0)  # below-normal priority: the PC stays usable

    def ask(self, job):
        self.p.stdin.write(json.dumps(job) + '\n'); self.p.stdin.flush()
        line = self.p.stdout.readline()
        if not line: raise RuntimeError('worker died')
        return json.loads(line)

    def close(self):
        try: self.p.stdin.close(); self.p.wait(5)
        except Exception: self.p.kill()


def get_catalog():
    w = Worker()
    try: return w.ask({'id': 0, 'cmd': 'catalog'})['catalog']
    finally: w.close()


# ---------------- decks ----------------
def key_of(captain, cards):
    return hashlib.sha1(json.dumps([captain, sorted(cards.items())]).encode()).hexdigest()[:12]


class Decks:
    def __init__(self, cat, rng):
        self.cat, self.rng = cat, rng
        self.ids = [c['id'] for c in cat['cards']]
        self.main = {c['id'] for c in cat['cards'] if c['main']}
        self.caps = [c['id'] for c in cat['captains']]

    def limit(self, cid): return 1 if cid in self.main else self.cat['maxCopies']

    def random(self):
        cards = {}
        while sum(cards.values()) < self.cat['deckSize']:
            c = self.rng.choice(self.ids)
            if cards.get(c, 0) < self.limit(c): cards[c] = cards.get(c, 0) + 1
        return self.rng.choice(self.caps), cards

    def mutate(self, captain, cards):
        cards = dict(cards)
        if self.rng.random() < 0.12: captain = self.rng.choice(self.caps)
        for _ in range(self.rng.randint(1, 3)):
            out = self.rng.choice(list(cards)); k = self.rng.randint(1, cards[out])
            cards[out] -= k
            if not cards[out]: del cards[out]
            while k:
                c = self.rng.choice(self.ids)
                if c != out and cards.get(c, 0) < self.limit(c): cards[c] = cards.get(c, 0) + 1; k -= 1
        return captain, cards


# ---------------- database ----------------
def db_open(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    db = sqlite3.connect(path, check_same_thread=False)
    db.executescript('''
      PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
      CREATE TABLE IF NOT EXISTS decks (key TEXT PRIMARY KEY, captain TEXT, cards TEXT, origin TEXT, born REAL, elo REAL DEFAULT 1000,
        games INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, alive INTEGER DEFAULT 1, anchor INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS games (a TEXT, b TEXT, tier INTEGER, winner INTEGER, turns INTEGER, a_first INTEGER, at REAL);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS strats (key TEXT PRIMARY KEY, w TEXT, origin TEXT, born REAL, elo REAL DEFAULT 1000, games INTEGER DEFAULT 0, wins INTEGER DEFAULT 0,
        alive INTEGER DEFAULT 1, anchor INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS strat_games (a TEXT, b TEXT, deck TEXT, tier INTEGER, winner INTEGER, turns INTEGER, a_first INTEGER, at REAL);''')
    return db


def add_deck(db, captain, cards, origin, anchor=0):
    k = key_of(captain, cards)
    db.execute('INSERT OR IGNORE INTO decks (key, captain, cards, origin, born, anchor) VALUES (?,?,?,?,?,?)', (k, captain, json.dumps(cards), origin, time.time(), anchor))
    db.execute('UPDATE decks SET alive = 1 WHERE key = ?', (k,))
    return k


def card_names(cat):
    """Card id -> name; cards sharing a name (e.g. the three Wiffles) get their role or id added so they can be told apart."""
    count = {}
    for c in cat['cards']: count[c['name']] = count.get(c['name'], 0) + 1
    return {c['id']: c['name'] if count[c['name']] == 1 else f"{c['name']} ({c['id'].rsplit('_', 1)[-1] if c['id'].rsplit('_', 1)[-1].startswith('v') else 'v1'})" for c in cat['cards']}


def wilson(w, n, z=1.96):
    if not n: return 0, 0, 0
    p = w / n; d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return p, c - h, c + h


def card_impact(path, cat, limit=200000):
    """Logistic regression: P(deck a wins) from (card counts of a - card counts of b) and Captain differences. Returns
    [(name, change in win chance per extra copy near a 50/50 game, games seen)], number of games used."""
    import numpy as np
    db = sqlite3.connect(path)
    decks = {k: (cap, json.loads(c)) for k, cap, c in db.execute('SELECT key, captain, cards FROM decks')}
    rows = db.execute('SELECT a, b, winner FROM games WHERE winner >= 0 ORDER BY rowid DESC LIMIT ?', (limit,)).fetchall()
    db.close()
    rows = [r for r in rows if r[0] in decks and r[1] in decks]
    if len(rows) < 1500: return None
    feats = [c['id'] for c in cat['cards']] + ['cap:' + c['id'] for c in cat['captains']]
    ix = {f: i for i, f in enumerate(feats)}; vec = {}
    def v(k):
        if k not in vec:
            x = np.zeros(len(feats)); cap, cards = decks[k]
            for c, n in cards.items():
                if c in ix: x[ix[c]] = n
            if 'cap:' + cap in ix: x[ix['cap:' + cap]] = 1
            vec[k] = x
        return vec[k]
    X = np.array([v(a) - v(b) for a, b, _ in rows]); y = np.array([1.0 if w == 0 else 0.0 for _, _, w in rows])
    seen = np.abs(X).sum(0); w = np.zeros(X.shape[1]); lam = 2.0
    for _ in range(40):  # Newton's method with an L2 penalty (rarely seen cards stay near 0)
        p = 1 / (1 + np.exp(-X @ w)); g = X.T @ (p - y) + lam * w
        H = (X * (p * (1 - p))[:, None]).T @ X + lam * np.eye(X.shape[1])
        step = np.linalg.solve(H, g); w -= step
        if np.abs(step).max() < 1e-6: break
    name = card_names(cat) | {'cap:' + c['id']: c['name'] + ' (Captain)' for c in cat['captains']}
    return [(name[f], float(w[i] / 4), int(seen[i]), f.replace('cap:', '')) for i, f in enumerate(feats) if seen[i] > 0], len(rows)  # (name, effect, seen, card id)


def meta_analysis(path, names, keys):
    """Head-to-head grid between the given decks (row deck's win rate vs column deck), and the game-theory 'best mix':
    the mixture of these decks no single deck beats on average (a Nash equilibrium of the symmetric zero-sum matchup game,
    found by fictitious play). Decks with weight in the mix are the real metagame; a cycle shows up as several sharing it."""
    import numpy as np
    db = sqlite3.connect(path); ix = {k: i for i, k in enumerate(keys)}; n = len(keys)
    W = np.zeros((n, n)); N = np.zeros((n, n))
    q = ','.join('?' * n)
    for a, b, w, cnt in db.execute(f'SELECT a, b, winner, COUNT(*) FROM games WHERE winner >= 0 AND a IN ({q}) AND b IN ({q}) GROUP BY a, b, winner', keys + keys):
        i, j = ix[a], ix[b]; N[i, j] += cnt; N[j, i] += cnt
        if w == 0: W[i, j] += cnt
        else: W[j, i] += cnt
    db.close()
    P = np.where(N > 0, (W + 1) / (N + 2), 0.5)  # a little smoothing so thin pairings sit near 50%
    np.fill_diagonal(P, 0.5)
    A = P - 0.5; counts = np.zeros(n); x = np.ones(n) / n
    for t in range(4000):  # fictitious play: each round, best-respond to the mix so far
        counts[np.argmax(A @ x)] += 1; x = counts / counts.sum()
    grid = [[round(float(P[i, j]), 3) if N[i, j] else None for j in range(n)] for i in range(n)]
    return {'names': names, 'keys': keys, 'grid': grid, 'games': [[int(N[i, j]) for j in range(n)] for i in range(n)],
            'mix': sorted(([names[i], round(float(x[i]), 3), keys[i]] for i in range(n) if x[i] > 0.01), key=lambda r: -r[1])}


def balance_alerts(st, impact):
    """Red flags, only when the data is confident: the 95% range has to clear the threshold, not just the estimate."""
    out = []
    for c in st.get('captains', []):
        if c['n'] >= 500 and c['lo'] > 0.55: out.append(['high', f"Captain {c['name']} is too strong: wins {100 * c['p']:.1f}% (at least {100 * c['lo']:.1f}%)."])
        if c['n'] >= 500 and c['hi'] < 0.45: out.append(['high', f"Captain {c['name']} is too weak: wins {100 * c['p']:.1f}% (at most {100 * c['hi']:.1f}%)."])
    f = st.get('first', {})
    if f.get('n', 0) >= 2000 and (f['lo'] > 0.53 or f['hi'] < 0.47): out.append(['mid', f"Turn order isn't fair: the first player wins {100 * f['p']:.1f}%."])
    for d in st.get('top', [])[:5]:
        if d['games'] >= 200 and d['lo'] > 0.65: out.append(['mid', f"{d['name']} ({d['captain']}) dominates: wins {100 * d['p']:.0f}% (at least {100 * d['lo']:.0f}%)."])
    if impact:
        for nm, e, seen, cid in impact['best'] + impact['worst']:
            if seen >= 20000 and e > 0.05: out.append(['mid', f"{nm} looks too strong: each copy adds about {100 * e:.1f}% win chance."])
            if seen >= 20000 and e < -0.05: out.append(['low', f"{nm} looks too weak: each copy costs about {100 * -e:.1f}% win chance."])
    if st.get('games', 0) >= 2000 and st.get('unfinished', 0) / st['games'] > 0.01: out.append(['low', f"{100 * st['unfinished'] / st['games']:.1f}% of games hit the 200-turn cap (stalemates)."])
    return out or [['ok', 'No balance red flags with the data so far.']]


# ---------------- the lab ----------------
class Lab:
    """One run at a time. Status: idle -> running <-> paused -> idle. All counters the dashboard shows live in memory."""

    def __init__(self, cat):
        self.cat = cat; self.lock = threading.RLock(); self.status = 'idle'; self.settings = dict(DEFAULTS); self.path = None
        self.capname = {c['id']: c['name'] for c in cat['captains']}; self.cardname = card_names(cat)
        self.reset_counters(); self.impact = None; self.impact_at = 0; self.meta = None; self.matchups = []; self.log = []
        self.thread = None; self.stop_ev = threading.Event(); self.pause_ev = threading.Event(); self.manual = queue.Queue()

    def reset_counters(self):
        self.games = 0; self.run_games = 0; self.t0 = time.time(); self.first = [0, 0]; self.turns = 0; self.unfinished = 0
        self.caps = {}; self.tiers = {}; self.rate = []; self.decks_alive = 0; self.strat_games = 0

    def say(self, msg):
        self.log = (self.log + [time.strftime('%H:%M:%S ') + msg])[-40:]

    def runs(self):
        os.makedirs(DATA, exist_ok=True)
        return sorted((f[:-7] for f in os.listdir(DATA) if f.endswith('.sqlite')), reverse=True)

    # --- control ---
    def start(self, settings=None, run=None, fresh=False):
        with self.lock:
            if self.status != 'idle': return 'already running'
            s = dict(DEFAULTS); s.update({k: v for k, v in (settings or {}).items() if k in DEFAULTS})
            for k in ('workers', 'games', 'population', 'evolve_every', 'min_games'): s[k] = max(1, int(s[k]))
            s['strat_share'] = min(1.0, max(0.0, float(s['strat_share']))); s['strat_tier'] = min(6, max(0, int(s['strat_tier'])))
            s['workers'] = min(s['workers'], os.cpu_count() or 1)
            s['tiers'] = ','.join(str(int(t)) for t in str(s['tiers']).split(',') if t.strip() and 0 <= int(t) <= 6) or '1'  # 6 = the expert (Monte Carlo) bot, tools/lab/expert.js
            name = time.strftime('run-%Y%m%d-%H%M%S') if fresh or not (run or self.runs()) else (run or self.runs()[0])
            self.settings = s; self.path = os.path.join(DATA, name + '.sqlite'); self.reset_counters()
            self.stop_ev.clear(); self.pause_ev.clear(); self.status = 'running'; self.matchups = [m for m in self.matchups if m['done']]
            self.thread = threading.Thread(target=self.loop, daemon=True); self.thread.start()
            self.say(f'started {name} ({s["workers"]} cores, tiers {s["tiers"]})'); return 'ok'

    def pause(self):
        with self.lock:
            if self.status == 'running': self.pause_ev.set(); self.status = 'paused'; self.say('paused')

    def resume(self):
        with self.lock:
            if self.status == 'paused': self.pause_ev.clear(); self.status = 'running'; self.say('resumed')

    def stop(self):
        with self.lock:
            if self.status in ('running', 'paused'): self.stop_ev.set(); self.pause_ev.clear(); self.status = 'stopping'; self.say('stopping…')

    def matchup(self, a, b, games, tier):
        """a: deck key or prebuilt id; b: the same, or 'all' for every alive deck. Runs on the same workers, ahead of the normal queue."""
        if self.status not in ('running', 'paused'): return 'start a run first'
        m = dict(id=len(self.matchups) + 1, a=a, b=b, games=int(games), tier=int(tier), w=0, l=0, n=0, done=False, parts=0, left=0, vs={})
        self.matchups.append(m); self.manual.put(m); self.say(f'matchup #{m["id"]} queued'); return 'ok'

    # --- the work loop ---
    def loop(self):
        s = self.settings; rng = random.Random(time.time_ns()); db = db_open(self.path); D = Decks(self.cat, rng)
        for d in self.cat['prebuilt']: add_deck(db, d['captain'], d['cards'], 'prebuilt:' + d['id'], anchor=1)
        alive = db.execute('SELECT COUNT(*) FROM decks WHERE alive = 1').fetchone()[0]
        for _ in range(max(0, s['population'] - alive)): add_deck(db, *D.random(), 'random')
        base = self.cat['weights']
        def add_strat(w, origin, anchor=0):
            k = hashlib.sha1(json.dumps(sorted(w.items())).encode()).hexdigest()[:10]
            db.execute('INSERT OR IGNORE INTO strats (key, w, origin, born, anchor) VALUES (?,?,?,?,?)', (k, json.dumps(w), origin, time.time(), anchor))
            db.execute('UPDATE strats SET alive = 1 WHERE key = ?', (k,))
        add_strat(dict(base), 'default', anchor=1)  # today's hand-tuned bot, the yardstick
        for _ in range(max(0, 16 - db.execute('SELECT COUNT(*) FROM strats WHERE alive = 1').fetchone()[0])): add_strat(w_mutate(base, rng), 'random')
        db.execute("INSERT OR REPLACE INTO meta VALUES ('settings', ?)", (json.dumps(s),)); db.commit()
        SP = lambda: db.execute('SELECT key, w, elo, games FROM strats WHERE alive = 1').fetchall()
        sp = SP(); smatches = 0
        self.games = db.execute('SELECT COUNT(*) FROM games').fetchone()[0]
        self.load_counters(db)
        tiers = [int(t) for t in s['tiers'].split(',')]
        workers = [Worker() for _ in range(s['workers'])]
        jobs, results = queue.Queue(), queue.Queue()
        def feed(w):  # up to 8 matches per message to a worker
            while not self.stop_ev.is_set():
                try: batch = [jobs.get(timeout=0.3)]
                except queue.Empty: continue
                while len(batch) < 8:
                    try: batch.append(jobs.get_nowait())
                    except queue.Empty: break
                try:
                    for j, r in zip(batch, w.ask({'id': 0, 'batch': batch})['batch']): results.put((j, r))
                except Exception as e:
                    for j in batch: results.put((j, {'err': str(e)}))
                    return
        for w in workers: threading.Thread(target=feed, args=(w,), daemon=True).start()
        pop = lambda: db.execute('SELECT key, captain, cards, elo, games FROM decks WHERE alive = 1').fetchall()
        P = pop(); byk = {}; pending = 0; nid = 0; matches = 0; last = time.time(); last_games = 0
        def deck(k):
            if k not in byk:
                r = db.execute('SELECT captain, cards FROM decks WHERE key = ?', (k,)).fetchone()
                byk[k] = {'captain': r[0], 'cards': json.loads(r[1])}
            return byk[k]
        def resolve(x):  # deck key or pre-built id -> key
            r = db.execute("SELECT key FROM decks WHERE key = ? OR origin = ?", (x, 'prebuilt:' + str(x))).fetchone()
            return r and r[0]
        try:
            while not self.stop_ev.is_set():
                # manual matchups first: split into jobs of `games` per opponent
                while not self.manual.empty():
                    m = self.manual.get(); ka = resolve(m['a']); kbs = [k for k, *_ in P if k != ka] if m['b'] == 'all' else [resolve(m['b'])]
                    if not ka or not all(kbs): m['done'] = True; m['error'] = 'deck not found'; continue
                    per = max(2, m['games'] // len(kbs)) if m['b'] == 'all' else m['games']
                    for kb in kbs:
                        nid += 1; m['parts'] += 1; m['left'] += 1
                        jobs.put({'id': nid, 'a': deck(ka), 'b': deck(kb), 'ta': m['tier'], 'tb': m['tier'], 'n': per, 'seed': rng.getrandbits(31), 'ka': ka, 'kb': kb, 'tier': m['tier'], 'm': m['id']})
                        pending += 1
                while not self.pause_ev.is_set() and pending < len(workers) * 12:
                    if s['strat_share'] and rng.random() < s['strat_share'] and len(sp) >= 2:  # a playstyle match: same deck (a strong one) on both sides
                        x = min(rng.sample(sp, min(3, len(sp))), key=lambda r: r[3]); y = rng.choice([r for r in sp if r[0] != x[0]])
                        dk = rng.choice(sorted(P, key=lambda d: -d[3])[:16]); nid += 1
                        jobs.put({'id': nid, 'a': deck(dk[0]), 'b': deck(dk[0]), 'ta': s['strat_tier'], 'tb': s['strat_tier'], 'wa': json.loads(x[1]), 'wb': json.loads(y[1]),
                                  'n': s['games'], 'seed': rng.getrandbits(31), 'sa': x[0], 'sb': y[0], 'dk': dk[0], 'tier': s['strat_tier'], 'strat': 1})
                        pending += 1; continue
                    x = min(rng.sample(P, min(4, len(P))), key=lambda d: d[4])
                    near = sorted(P, key=lambda d: abs(d[3] - x[3]))[1:12] or P
                    y = rng.choice(near if rng.random() < 0.7 else P); t = rng.choice(tiers); nid += 1
                    jobs.put({'id': nid, 'a': deck(x[0]), 'b': deck(y[0]), 'ta': t, 'tb': t, 'n': s['games'], 'seed': rng.getrandbits(31), 'ka': x[0], 'kb': y[0], 'tier': t})
                    pending += 1
                try: j, res = results.get(timeout=0.5)
                except queue.Empty: continue
                pending -= 1
                if 'err' in res: self.say('worker error: ' + res['err'][:200]); continue
                if j.get('strat'):
                    self.record_strat(db, j, res); smatches += 1
                    if smatches % 120 == 0: evolve_strats(db, rng, add_strat); db.commit(); sp = SP()
                    elif smatches % 20 == 0: db.commit(); sp = SP()
                    continue
                self.record(db, j, res)
                matches += 1
                if matches % s['evolve_every'] == 0: evolve(db, D, s); db.commit(); P = pop()
                elif matches % 40 == 0: db.commit(); P = pop()
                self.decks_alive = len(P)
                if time.time() - last >= 2:
                    self.rate = (self.rate + [round((self.run_games - last_games) / (time.time() - last), 1)])[-120:]
                    last, last_games = time.time(), self.run_games
        finally:
            db.commit()
            for w in workers: w.close()
            db.close()
            with self.lock: self.status = 'idle'; self.say(f'stopped after {self.run_games:,} games this session')

    def load_counters(self, db):
        r = db.execute('SELECT SUM((winner = 0) = (a_first = 1)), SUM(winner >= 0), SUM(turns), SUM(winner < 0) FROM games').fetchone()
        self.first = [r[0] or 0, r[1] or 0]; self.turns = r[2] or 0; self.unfinished = r[3] or 0
        for ca, cb, w, t in db.execute('SELECT da.captain, db.captain, g.winner, g.tier FROM games g JOIN decks da ON da.key = g.a JOIN decks db ON db.key = g.b'):
            self.count(ca, cb, w, t)

    def count(self, ca, cb, w, tier):
        if w >= 0:
            for c, won in ((ca, w == 0), (cb, w == 1)):
                x = self.caps.setdefault(c, [0, 0]); x[0] += won; x[1] += 1
        self.tiers[tier] = self.tiers.get(tier, 0) + 1

    def record(self, db, j, res):
        ka, kb, now = j['ka'], j['kb'], time.time()
        db.executemany('INSERT INTO games VALUES (?,?,?,?,?,?,?)', [(ka, kb, j['tier'], w, t, af, now) for w, t, af in res['r']])
        ea, eb = [db.execute('SELECT elo FROM decks WHERE key = ?', (k,)).fetchone()[0] for k in (ka, kb)]
        wa = wb = 0
        for w, turns, af in res['r']:
            self.games += 1; self.run_games += 1; self.turns += turns
            if w < 0: self.unfinished += 1; continue
            self.first[1] += 1; self.first[0] += (w == 0) == (af == 1)
            wa += w == 0; wb += w == 1
            if 'm' not in j:  # manual matchups don't move ratings (they can be lopsided on purpose)
                exp = 1 / (1 + 10 ** ((eb - ea) / 400)); d = 12 * ((w == 0) - exp); ea += d; eb -= d
            self.count(j['a']['captain'], j['b']['captain'], w, j['tier'])
        db.execute('UPDATE decks SET elo = ?, games = games + ?, wins = wins + ? WHERE key = ?', (ea, wa + wb, wa, ka))
        db.execute('UPDATE decks SET elo = ?, games = games + ?, wins = wins + ? WHERE key = ?', (eb, wa + wb, wb, kb))
        if 'm' in j:
            m = next(x for x in self.matchups if x['id'] == j['m']); m['w'] += wa; m['l'] += wb; m['n'] += wa + wb; m['left'] -= 1
            v = m['vs'].setdefault(kb, [0, 0]); v[0] += wa; v[1] += wa + wb
            if m['left'] <= 0: m['done'] = True; self.say(f'matchup #{m["id"]} done: {m["w"]}-{m["l"]}')

    def record_strat(self, db, j, res):
        sa, sb, now = j['sa'], j['sb'], time.time()
        db.executemany('INSERT INTO strat_games VALUES (?,?,?,?,?,?,?,?)', [(sa, sb, j['dk'], j['tier'], w, t, af, now) for w, t, af in res['r']])
        ea, eb = [db.execute('SELECT elo FROM strats WHERE key = ?', (k,)).fetchone()[0] for k in (sa, sb)]
        wa = wb = 0
        for w, turns, af in res['r']:
            self.games += 1; self.run_games += 1; self.strat_games += 1
            if w < 0: continue
            wa += w == 0; wb += w == 1
            exp = 1 / (1 + 10 ** ((eb - ea) / 400)); d = 12 * ((w == 0) - exp); ea += d; eb -= d
        db.execute('UPDATE strats SET elo = ?, games = games + ?, wins = wins + ? WHERE key = ?', (ea, wa + wb, wa, sa))
        db.execute('UPDATE strats SET elo = ?, games = games + ?, wins = wins + ? WHERE key = ?', (eb, wa + wb, wb, sb))

    # --- what the dashboard reads ---
    def state(self, light=False):
        st = {'status': self.status, 'settings': self.settings, 'defaults': DEFAULTS, 'cores': os.cpu_count(), 'run': os.path.basename(self.path or '')[:-7] if self.path else None,
              'runs': self.runs(), 'games': self.games, 'session_games': self.run_games, 'elapsed': time.time() - self.t0 if self.status != 'idle' else 0,
              'rate': self.rate, 'decks_alive': self.decks_alive, 'log': self.log[::-1], 'impact': self.impact, 'impact_at': self.impact_at,
              'avg_turns': self.turns / max(1, self.games), 'unfinished': self.unfinished, 'tiers': self.tiers}
        p, lo, hi = wilson(*self.first); st['first'] = {'p': p, 'lo': lo, 'hi': hi, 'n': self.first[1]}
        st['captains'] = sorted(({'id': c, 'name': self.capname.get(c, c), 'p': w / n, 'lo': wilson(w, n)[1], 'hi': wilson(w, n)[2], 'n': n} for c, (w, n) in self.caps.items() if n), key=lambda x: -x['p'])
        st['matchups'] = self.matchups[::-1][:10]
        if self.path and os.path.exists(self.path):
            db = sqlite3.connect(self.path)
            try:
                mg = self.settings['min_games']; top = []
                for k, cap, cards, origin, elo, g, w, anchor, alive in db.execute('SELECT key, captain, cards, origin, elo, games, wins, anchor, alive FROM decks WHERE games >= ? ORDER BY elo DESC LIMIT 20', (mg,)):
                    p, lo, hi = wilson(w, g); cards = json.loads(cards)
                    nm = origin.split(':', 1)[1] if origin.startswith('prebuilt') else f'{origin.split(":")[0]} {k[:6]}'
                    top.append({'key': k, 'name': nm, 'captain': self.capname.get(cap, cap), 'cap_id': cap, 'elo': round(elo), 'p': p, 'lo': lo, 'hi': hi, 'games': g, 'alive': alive, 'anchor': anchor,
                                'cards': sorted(([self.cardname.get(c, c), n, c] for c, n in cards.items()), key=lambda x: (-x[1], x[0]))})
                st['top'] = top
                base = self.cat['weights']; st['weights_default'] = base; st['strats'] = []
                for k, w, origin, elo, g, wins, anchor in db.execute('SELECT key, w, origin, elo, games, wins, anchor FROM strats WHERE games >= 20 ORDER BY elo DESC LIMIT 12'):
                    w = json.loads(w); p, lo, hi = wilson(wins, g)
                    st['strats'].append({'key': k, 'label': 'Default bot' if anchor else w_label(w, base), 'w': w, 'elo': round(elo), 'p': p, 'lo': lo, 'hi': hi, 'games': g, 'anchor': anchor})
                st['strat_games'] = db.execute('SELECT COUNT(*) FROM strat_games').fetchone()[0]
                st['decks_tried'] = db.execute('SELECT COUNT(*) FROM decks WHERE games > 0').fetchone()[0]  # every deck that has played, not just the live pool
                st['prebuilt'] = [{'id': d['id'], 'name': d['name']} for d in self.cat['prebuilt']]
                # how often each card shows up in the 10 best rated decks: the statistically favoured build
                common = {}
                for d in top[:10]:
                    for c, n, cid in d['cards']: common[cid] = common.get(cid, 0) + n
                st['core'] = sorted(([self.cardname.get(c, c), round(n / max(1, min(10, len(top))), 2), c] for c, n in common.items()), key=lambda x: -x[1])[:24]
            finally: db.close()
        if not light: st['meta'] = self.meta; st['alerts'] = balance_alerts(st, self.impact)
        return st

    def impact_loop(self):  # recompute the card regression about once a minute while there's new data
        last_n = 0
        while True:
            time.sleep(5)
            if self.path and self.games - last_n >= 1500 and time.time() - self.impact_at > 60:
                try:
                    r = card_impact(self.path, self.cat)
                    if r:
                        res, n = r; res.sort(key=lambda x: -x[1])
                        self.impact = {'n': n, 'best': res[:15], 'worst': res[-12:][::-1]}; self.impact_at = time.time(); last_n = self.games
                    top = self.state(light=True).get('top', [])[:10]
                    if len(top) >= 3: self.meta = meta_analysis(self.path, [d['name'] for d in top], [d['key'] for d in top])
                except Exception as e: self.say('analysis error: ' + str(e)[:120])


def evolve_strats(db, rng, add_strat):
    """Retire the 2 weakest evolved playstyles, add 2 mutants of the best and 1 of a random good one (the default bot stays)."""
    rows = sorted(db.execute('SELECT key, w, elo, games, anchor FROM strats WHERE alive = 1 AND games >= 40').fetchall(), key=lambda r: r[2])
    if len(rows) < 6: return
    for r in [r for r in rows if not r[4]][:2]: db.execute('UPDATE strats SET alive = 0 WHERE key = ?', (r[0],))
    for r in rows[-2:] + [rng.choice(rows[len(rows) // 2:])]: add_strat(w_mutate(json.loads(r[1]), rng), 'mutant:' + r[0])


def evolve(db, D, s):
    rows = db.execute('SELECT key, captain, cards, elo, games, anchor FROM decks WHERE alive = 1').fetchall()
    rated = sorted([r for r in rows if r[4] >= s['min_games']], key=lambda r: r[3])
    if len(rated) < 8: return
    for r in [r for r in rated if not r[5]][:max(1, len(rated) // 7)]: db.execute('UPDATE decks SET alive = 0 WHERE key = ?', (r[0],))
    for r in rated[-max(2, len(rated) // 6):]: add_deck(db, *D.mutate(r[1], json.loads(r[2])), 'mutant:' + r[0])
    for _ in range(2): add_deck(db, *D.random(), 'random')
    # hold the population at its size: retire the lowest-rated evolved decks beyond it (new, unrated decks get their chance first)
    extra = db.execute('SELECT COUNT(*) FROM decks WHERE alive = 1').fetchone()[0] - s['population']
    if extra > 0:
        for (k,) in db.execute('SELECT key FROM decks WHERE alive = 1 AND anchor = 0 AND games >= ? ORDER BY elo LIMIT ?', (s['min_games'], extra)).fetchall():
            db.execute('UPDATE decks SET alive = 0 WHERE key = ?', (k,))


# ---------------- dashboard server ----------------
STATIC = ('/style.css', '/vendor/holo/', '/art/local/', '/js/cards-data.js', '/js/card-overrides.js', '/js/cards.js', '/js/assets.js', '/js/render.js', '/js/game.js', '/js/rainbow.js')
MIME = {'.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml'}


def serve(lab, port):
    page = os.path.join(HERE, 'dashboard.html')
    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def send(self, code, body, ctype='application/json'):
            b = body.encode() if isinstance(body, str) else body
            self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Cache-Control', 'no-store'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
        def do_GET(self):
            path = self.path.split('?')[0]
            if path in ('/', '/index.html'): self.send(200, open(page, 'rb').read(), 'text/html; charset=utf-8')
            elif path == '/api/state': self.send(200, json.dumps(lab.state()))
            elif path.startswith(STATIC) and '..' not in path:  # the game's card drawing and art, and nothing else (never review/: the art key lives there)
                f = os.path.normpath(os.path.join(ROOT, path.lstrip('/')))
                if f.startswith(ROOT) and os.path.isfile(f): self.send(200, open(f, 'rb').read(), MIME.get(os.path.splitext(f)[1].lower(), 'application/octet-stream'))
                else: self.send(404, '{}')
            else: self.send(404, '{}')
        def do_POST(self):
            n = int(self.headers.get('Content-Length') or 0); body = json.loads(self.rfile.read(n) or b'{}')
            act = self.path.rsplit('/', 1)[-1]
            r = {'start': lambda: lab.start(body.get('settings'), body.get('run'), body.get('fresh')), 'pause': lab.pause, 'resume': lab.resume, 'stop': lab.stop,
                 'matchup': lambda: lab.matchup(body.get('a'), body.get('b'), body.get('games', 200), body.get('tier', 2))}.get(act)
            self.send(200 if r else 404, json.dumps({'result': (r() if r else None) or 'ok'}))
    class S(socketserver.ThreadingMixIn, http.server.HTTPServer): daemon_threads = True; allow_reuse_address = True
    srv = S(('0.0.0.0', port), H)  # reachable from your phone on the same network too
    print(f'Deck lab dashboard: http://localhost:{port}  (Ctrl+C here to quit)', flush=True)
    srv.serve_forever()


def write_report(path, cat, min_games):
    lab = Lab(cat); lab.path = path; db = sqlite3.connect(path); lab.load_counters(db); db.close()
    lab.settings['min_games'] = min_games; st = lab.state(); r = card_impact(path, cat)
    L = ['# Deck lab report', f'{st["games"]:,} games, average {st["avg_turns"]:.1f} turns.', '', f'First player wins {100 * st["first"]["p"]:.1f}%.', '', '## Strongest decks', '| Deck | Captain | Elo | Win rate | Games |', '|---|---|---|---|---|']
    L += [f'| {d["name"]} | {d["captain"]} | {d["elo"]} | {100 * d["p"]:.0f}% ({100 * d["lo"]:.0f}-{100 * d["hi"]:.0f}) | {d["games"]} |' for d in st.get('top', [])[:15]]
    L += ['', '## Captains', '| Captain | Win rate | Games |', '|---|---|---|'] + [f'| {c["name"]} | {100 * c["p"]:.1f}% | {c["n"]:,} |' for c in st['captains']]
    if r:
        res, n = r; res.sort(key=lambda x: -x[1])
        L += ['', f'## Card impact ({n:,} games)', '| Card | Per copy |', '|---|---|'] + [f'| {nm} | {100 * e:+.1f}% |' for nm, e, *_ in res]
    out = os.path.join(DATA, 'report.md'); open(out, 'w', encoding='utf-8').write('\n'.join(L) + '\n'); return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--headless', action='store_true', help='no dashboard: start a run now and write report.md when it ends')
    ap.add_argument('--hours', type=float, default=0, help='headless: stop after this long')
    ap.add_argument('--fresh', action='store_true', help='start a new run instead of continuing the latest')
    ap.add_argument('--report', action='store_true', help='only write report.md from the latest run')
    ap.add_argument('--no-open', action='store_true', help="don't open the dashboard in a browser")
    for k, v in DEFAULTS.items(): ap.add_argument('--' + k.replace('_', '-'), type=type(v), default=v)
    a = ap.parse_args()
    cat = get_catalog(); lab = Lab(cat)
    if a.report:
        print(write_report(os.path.join(DATA, lab.runs()[0] + '.sqlite'), cat, a.min_games)); return
    threading.Thread(target=lab.impact_loop, daemon=True).start()
    settings = {k: getattr(a, k) for k in DEFAULTS}
    if a.headless:
        lab.start(settings, fresh=a.fresh); t0 = time.time()
        try:
            while lab.status != 'idle' and (not a.hours or time.time() - t0 < a.hours * 3600):
                time.sleep(10); print(f'  {lab.games:,} games, {lab.rate[-1] if lab.rate else 0} games/s', flush=True)
        except KeyboardInterrupt: pass
        lab.stop()
        while lab.status != 'idle': time.sleep(0.5)
        print(write_report(lab.path, cat, a.min_games)); return
    if not a.no_open: threading.Timer(1.0, lambda: webbrowser.open(f'http://localhost:{a.port}')).start()
    try: serve(lab, a.port)
    except KeyboardInterrupt: lab.stop()


if __name__ == '__main__':
    main()
