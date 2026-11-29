"""Run tools/abtest.js across many seeds in parallel and print each variant's overall win rate.

  py tools/run_ab.py                          # 44 seeds x 4 games per pairing, Gold bots, all cores but one
  py tools/run_ab.py --seeds 110 --n 6 --tier 3
"""
import argparse, json, math, os, subprocess, time
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def run(seed, a):
    env = dict(os.environ, SEED=str(seed), N=str(a.n), TIER=str(a.tier), SET=a.set)
    p = subprocess.run(['node', os.path.join(ROOT, 'tools', 'abtest.js')], cwd=ROOT, env=env, capture_output=True, text=True,
                       creationflags=0x00004000 if os.name == 'nt' else 0)  # below-normal priority on Windows
    if p.returncode:
        return seed, None, (p.stderr or p.stdout).strip().splitlines()[-1:]
    return seed, json.loads(p.stdout.strip().splitlines()[-1]), None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--seeds', type=int, default=44)
    ap.add_argument('--n', type=int, default=4)
    ap.add_argument('--tier', type=int, default=2)
    ap.add_argument('--set', default='ww', help='variant set in tools/abtest.js: ww or butter')
    ap.add_argument('--workers', type=int, default=max(1, (os.cpu_count() or 2) - 1))
    a = ap.parse_args()
    print(f'{a.seeds} runs x {a.n} games per pairing, bot tier {a.tier}, {a.workers} workers', flush=True)
    tot, errs, t0 = {}, [], time.time()
    with ThreadPoolExecutor(a.workers) as ex:
        for i, f in enumerate(as_completed([ex.submit(run, s, a) for s in range(1, a.seeds + 1)]), 1):
            seed, res, err = f.result()
            if err:
                errs.append((seed, err))
            for k, (w, n) in (res or {}).items():
                t = tot.setdefault(k, [0, 0]); t[0] += w; t[1] += n
            if i % max(1, a.seeds // 4) == 0:
                print(f'  {i}/{a.seeds} done, {time.time() - t0:.0f}s', flush=True)
    print()
    for k, (w, n) in tot.items():
        p = w / max(1, n)
        print(f'  {k:28} {100 * p:5.1f}%  +/- {196 * math.sqrt(p * (1 - p) / max(1, n)):.1f}  ({n} games)')
    for seed, err in errs:
        print(f'  seed {seed} failed: {err}')


if __name__ == '__main__':
    main()
