"""Run test/bots.test.js many times in parallel, one seed per run, and print one short summary.

  py tools/run_bot_tests.py                       # 32 seeds, default size, all cores but one
  py tools/run_bot_tests.py --seeds 200 --games 300 --deep 6 --random 150 --workers 8

Each run is a separate node process (the game is single-threaded JavaScript), started at below-normal priority.
Failing seeds are listed with their first lines, so any one can be replayed: SEED=<n> node test/bots.test.js
"""
import argparse, os, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEST = os.path.join(ROOT, 'test', 'bots.test.js')


def run(seed, a):
    env = dict(os.environ, SEED=str(seed), GAMES=str(a.games), DEEP=str(a.deep), RANDOM=str(a.random))
    flags = 0x00004000 if os.name == 'nt' else 0  # BELOW_NORMAL_PRIORITY_CLASS on Windows
    t = time.time()
    p = subprocess.run(['node', TEST], cwd=ROOT, env=env, capture_output=True, text=True, creationflags=flags,
                       preexec_fn=(lambda: os.nice(10)) if os.name != 'nt' else None)
    return seed, p.returncode, p.stdout + p.stderr, time.time() - t


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--seeds', type=int, default=32)
    ap.add_argument('--first', type=int, default=1, help='first seed')
    ap.add_argument('--games', type=int, default=120)
    ap.add_argument('--deep', type=int, default=4)
    ap.add_argument('--random', type=int, default=60)
    ap.add_argument('--workers', type=int, default=max(1, (os.cpu_count() or 2) - 1))
    a = ap.parse_args()
    seeds = range(a.first, a.first + a.seeds)
    print(f'{a.seeds} runs (seeds {a.first}-{a.first + a.seeds - 1}) on {a.workers} workers; games {a.games}, deep {a.deep}, random {a.random}', flush=True)

    tot = dict(games=0, capped=0, checks=0, terrains=0, clashes=0, removal=0, late=0, hand=0)
    wins, bad, t0, done = {}, [], time.time(), 0
    with ThreadPoolExecutor(a.workers) as ex:
        for f in as_completed([ex.submit(run, s, a) for s in seeds]):
            seed, code, out, secs = f.result()
            done += 1
            m = re.search(r'(\d+) games \((\d+) hit the turn cap\), (\d+) checks', out)
            if m:
                tot['games'] += int(m[1]); tot['capped'] += int(m[2]); tot['checks'] += int(m[3])
            m = re.search(r'(\d+) Terrains played \((\d+) Clashes\), (\d+) removal Items, (\d+) games reached the late game, (\d+) hand-limit', out)
            if m:
                for k, v in zip(['terrains', 'clashes', 'removal', 'late', 'hand'], m.groups()):
                    tot[k] += int(v)
            for d, pct, n in re.findall(r'(bot-[\w-]+)\s+(\d+)% vs the pre-built decks \((\d+) games', out):
                w = wins.setdefault(d, [0, 0]); w[0] += round(int(pct) * int(n) / 100); w[1] += int(n)
            if code != 0:
                lines = [l for l in out.splitlines() if l.startswith('  ') and 'coverage' not in l and 'vs the pre-built' not in l]
                bad.append((seed, lines[:3] or out.strip().splitlines()[-3:]))
            if done % max(1, a.seeds // 8) == 0 or done == a.seeds:
                print(f'  {done}/{a.seeds} done, {len(bad)} failing, {time.time() - t0:.0f}s', flush=True)

    print(f"\n{tot['games']} games, {tot['checks']:,} checks, {tot['capped']} hit the turn cap, {time.time() - t0:.0f}s")
    print(f"coverage: {tot['terrains']} Terrains ({tot['clashes']} Clashes), {tot['removal']} removal Items, "
          f"{tot['late']} late games, {tot['hand']} hand-limit ends")
    for d, (w, n) in sorted(wins.items()):
        print(f'  {d:24} {100 * w / max(1, n):3.0f}% vs the pre-built decks ({n} games, Gold bots)')
    if bad:
        print(f'\nFAILING seeds ({len(bad)}):')
        for seed, lines in sorted(bad)[:20]:
            print(f'  seed {seed}: ' + ' | '.join(l.strip() for l in lines))
        sys.exit(1)
    print('\nall runs passed')


if __name__ == '__main__':
    main()
