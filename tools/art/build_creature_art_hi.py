"""Ship item 5 (one card everywhere): the full-size card's picture tier, assets/creatures/1024/<key>.webp.

Run from the repo root after tools/art/build_creature_art.py:  python3 tools/art/build_creature_art_hi.py
(Grok hybrids only, faster:  python3 tools/art/build_creature_art_hi.py --only hybrid_grok --jobs 2)
The masters in _final_art/ are 1024 px, so 1024 is the largest picture there is. Only the full-size card asks for
it (js/art.js creatureArtUrl(key, 1024)); lists and the Dex keep 128/256, and the first page is unchanged.
It never touches the 128/256 files or js/art_creatures.js: the 1024 file comes from the same master as the 256 file,
so the 256 hash in the manifest (?v=) already changes whenever this picture does. Keys come from the manifest, so a
creature the manifest has no entry for gets no file. Same crop, fit and 60 KB budget as the game sizes.
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(__file__))
from build_creature_art import ROOT, IMG_DIR, BUDGET, game_key, sources  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402
import io  # noqa: E402

HI = 1024


def webp_bytes(path, size, q):
    """As build_creature_art.webp_bytes (crop, fit, square, 60 KB budget), at WebP method 4: about 10x faster
    than method 6 for the same look at 1024 px, within about 3% of the size. Quality steps down to 20 if needed."""
    im = Image.open(path).convert('RGBA')
    bb = im.getbbox()
    if bb:
        im = im.crop(bb)
    im.thumbnail((size, size), Image.LANCZOS)
    sq = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    sq.paste(im, ((size - im.width) // 2, (size - im.height) // 2), im)
    def enc(img, qq, **kw):
        buf = io.BytesIO()
        img.save(buf, 'WEBP', quality=qq, **kw)
        return buf.getvalue()

    def first_fit(img, qs, **kw):
        """The first quality in qs (high to low) whose file fits the budget, as stepping down one by one would find
        (file size rises with quality), in a few encodes: try the lowest, then halve the range (2026-12-19: the
        226 busy Grok hybrids took ~30 s each stepping)."""
        lo = enc(img, qs[-1], **kw)
        if len(lo) > BUDGET:
            return None, lo
        good, i, j = (qs[-1], lo), 0, len(qs) - 1  # qs[j] fits; find the smallest index that fits
        while i < j:
            m = (i + j) // 2
            d = enc(img, qs[m], **kw)
            if len(d) <= BUDGET:
                good, j = (qs[m], d), m
            else:
                i = m + 1
        return good, lo

    fit, _ = first_fit(sq, list(range(q, 19, -5)), method=4, exact=False)
    if fit:
        return fit[1], fit[0]
    # a very busy picture: method 6 (smaller, slower), stepping on down until the budget holds
    fit, _ = first_fit(sq, list(range(40, 0, -5)), method=6, exact=False)
    if fit:
        return fit[1], fit[0]
    # still over (fine moss/fur noise and a busy edge): soften 0.7 px and encode the edge at alpha quality 30
    soft = sq.filter(ImageFilter.GaussianBlur(0.7))
    fit, lowest = first_fit(soft, list(range(40, 0, -5)), method=6, alpha_quality=30, exact=False)
    return (fit[1], fit[0]) if fit else (lowest, 5)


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
          + (f'; {len(lowered)} re-saved under q{q} to fit {BUDGET // 1024} KB' if lowered else '')
          + (f'; NO MASTER for {len(missing)}: {missing[:5]}' if missing else ''))


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', help='redo one _final_art folder only, e.g. hybrid_grok')
    ap.add_argument('--jobs', type=int, default=1)
    ap.add_argument('--resume', action='store_true', help='skip pictures newer than their master')
    a = ap.parse_args()
    main(only=a.only, jobs=a.jobs, resume=a.resume)
