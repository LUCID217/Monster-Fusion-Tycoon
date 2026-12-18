"""Ship item 5 (one card everywhere): the full-size card's picture tier, assets/creatures/1024/<key>.webp.

Run from the repo root after tools/art/build_creature_art.py:  python3 tools/art/build_creature_art_hi.py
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
    while True:
        buf = io.BytesIO()
        sq.save(buf, 'WEBP', quality=q, method=4, exact=False)
        data = buf.getvalue()
        if len(data) <= BUDGET:
            return data, q
        if q <= 20:  # a very busy picture: method 6 (smaller, slower), stepping on down until the budget holds
            for q6 in range(40, 0, -5):
                buf = io.BytesIO()
                sq.save(buf, 'WEBP', quality=q6, method=6, exact=False)
                if len(buf.getvalue()) <= BUDGET:
                    return buf.getvalue(), q6
            # still over (fine moss/fur noise and a busy edge): soften 0.7 px and encode the edge at alpha quality 30
            soft = sq.filter(ImageFilter.GaussianBlur(0.7))
            for q6 in range(40, 0, -5):
                buf = io.BytesIO()
                soft.save(buf, 'WEBP', quality=q6, method=6, alpha_quality=30, exact=False)
                if len(buf.getvalue()) <= BUDGET or q6 <= 5:
                    return buf.getvalue(), q6
        q -= 5


def main(q=85):
    manifest = open(os.path.join(ROOT, 'js', 'art_creatures.js'), encoding='utf8').read()
    keys = set(json.loads(re.search(r'export const CREATURE_ART = (\{.*?\});', manifest, re.S).group(1)))
    d = os.path.join(IMG_DIR, str(HI))
    os.makedirs(d, exist_ok=True)
    done, lowered, total = set(), [], 0
    for _tag, folder in sources():
        for f in sorted(os.listdir(folder)):
            if not f.endswith('.png') or f.endswith('_raw.png'):
                continue
            key = game_key(f[:-4])
            if key is None or key not in keys or key in done:
                continue
            data, used = webp_bytes(os.path.join(folder, f), HI, q)
            if used != q:
                lowered.append(f'{key} q{used}')
            target = os.path.join(d, key + '.webp')
            if not (os.path.isfile(target) and open(target, 'rb').read() == data):
                with open(target, 'wb') as fh:
                    fh.write(data)
            total += len(data)
            done.add(key)
    for f in os.listdir(d):  # drop pictures whose creature is gone
        if f.endswith('.webp') and f[:-5] not in done:
            os.remove(os.path.join(d, f))
    missing = sorted(keys - done)
    print(f'assets/creatures/{HI}: {len(done)} pictures, {total / 1024 / 1024:.1f} MB'
          + (f'; {len(lowered)} re-saved under q{q} to fit {BUDGET // 1024} KB' if lowered else '')
          + (f'; NO MASTER for {len(missing)}: {missing[:5]}' if missing else ''))


if __name__ == '__main__':
    main()
