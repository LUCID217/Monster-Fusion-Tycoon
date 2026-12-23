"""Ship item 5 (one card everywhere): the full-size card's picture tier, assets/creatures/1024/<key>.webp.

Run from the repo root after tools/art/build_creature_art.py:  python3 tools/art/build_creature_art_hi.py
(Grok hybrids only, faster:  python3 tools/art/build_creature_art_hi.py --only hybrid_grok --jobs 2)
The masters in _final_art/ are 1024 px, so 1024 is the largest picture there is. Only the full-size card asks for
it (js/art.js creatureArtUrl(key, 1024)); lists and the Dex keep 128/512, and the first page is unchanged.
It never touches the 128/512 files or js/art_creatures.js: the 1024 file comes from the same master as the 512 file,
so the 512 hash in the manifest (?v=) already changes whenever this picture does. Keys come from the manifest, so a
creature the manifest has no entry for gets no file. Same crop, fit and budget table as the game sizes.
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(__file__))
from build_creature_art import ROOT, IMG_DIR, BUDGETS, game_key, sources, webp_bytes as base_webp_bytes  # noqa: E402

HI = 1024


def webp_bytes(path, size, q):
    """The master cropped to the figure and fitted into a square, as build_creature_art.webp_bytes does (same budget
    table, same lowest quality; never softened)."""
    return base_webp_bytes(path, size, q)


def _encode(job):
    key, path, q = job
    data, used = webp_bytes(path, HI, q)
    return key, data, used


def main(q=85, only=None, jobs=1, resume=False):
    """only: a folder name under _final_art (e.g. hybrid_grok) to redo just that folder's pictures (the rest and the
    stale-file sweep are left alone); jobs: encoder processes (the 1024 budget fallback is slow on busy pictures)."""
    manifest = open(os.path.join(ROOT, 'js', 'art_creatures.js'), encoding='utf8').read()
    keys = set(json.loads(re.search(r'export const CREATURE_ART = (\{.*?\});', manifest, re.S).group(1)))
    d = os.path.join(IMG_DIR, str(HI))
    os.makedirs(d, exist_ok=True)
    done, todo, lowered, total = set(), [], [], 0
    for _tag, folder in sources():
        for f in sorted(os.listdir(folder)):
            if not f.endswith('.png') or f.endswith('_raw.png'):
                continue
            key = game_key(f[:-4])
            if key is None or key not in keys or key in done:
                continue
            done.add(key)
            target = os.path.join(d, key + '.webp')
            if resume and os.path.isfile(target) and os.path.getmtime(target) > os.path.getmtime(os.path.join(folder, f)):
                continue  # --resume: already made from this master (a run that was cut short)
            if only is None or os.path.basename(folder) == only:
                todo.append((key, os.path.join(folder, f), q))
    pool = None
    if jobs > 1:
        from multiprocessing import Pool
        pool = Pool(jobs)
    results = pool.imap_unordered(_encode, todo, chunksize=1) if pool else map(_encode, todo)
    for key, data, used in results:  # each picture is written as soon as it is done
        if used != q:
            lowered.append(f'{key} q{used}')
        target = os.path.join(d, key + '.webp')
        if not (os.path.isfile(target) and open(target, 'rb').read() == data):
            with open(target, 'wb') as fh:
                fh.write(data)
        total += len(data)
    if pool:
        pool.close()
    if only is None:
        for f in os.listdir(d):  # drop pictures whose creature is gone
            if f.endswith('.webp') and f[:-5] not in done:
                os.remove(os.path.join(d, f))
    missing = sorted(keys - done)
    print(f'assets/creatures/{HI}: {len(todo)} pictures written, {total / 1024 / 1024:.1f} MB'
          + (f'; {len(lowered)} re-saved under q{q} to fit {BUDGETS[HI] // 1024} KB' if lowered else '')
          + (f'; NO MASTER for {len(missing)}: {missing[:5]}' if missing else ''))


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', help='redo one _final_art folder only, e.g. hybrid_grok')
    ap.add_argument('--jobs', type=int, default=1)
    ap.add_argument('--resume', action='store_true', help='skip pictures newer than their master')
    a = ap.parse_args()
    main(only=a.only, jobs=a.jobs, resume=a.resume)
