"""Brief 028 (was brief 025 part C): export the per-creature art as game-size WebP files, plus a small manifest.

Run from the repo root after art changes:  python tools/art/build_creature_art.py
(any Python with Pillow; the ComfyUI venv works). Writes, all GENERATED (never hand-edit):
  assets/creatures/512/<key>.webp   game size (cards, creature modal), quality 85, alpha kept
  assets/creatures/128/<key>.webp   thumbnails (lists, Dex), quality 85
  js/art_creatures.js               key -> [source, content hash]; js/art.js builds the path from it
The 1024px PNG masters stay in _final_art/ and are never shipped. A file over its size's budget is re-saved at a
lower quality (down to 75) and listed. tools/build-single.mjs copies assets/creatures/ into dist/.

Sources, best first (the first one that has a key wins):
  1. approved   _final_art/creatures/<body>/<code>.png  and  _final_art/swaps/<body>/<name>.png (if any);
                 _final_art/creatures/hybrid_grok/ (Grok hybrids, tools/art/grok_hybrid_cut.py) is read first
  2. provisional _final_art/_provisional/creatures/<body>/<code>.png  and  _final_art/_provisional/swaps/<body>/
The outlined PNG is used (never *_raw.png), cropped to the figure, fitted into a square and saved as WebP.

Keys use the GAME's body keys (art code `pouncer` -> game key `wyrm`, ADR 0010):
  <type>_<cls>_<stage>_<element>         stage = baby | kid | teen
  hybrid_<typeA>_<typeB>_<cls>_<element>  typeA/typeB sorted alphabetically
Babies, kids, Construct teens and hybrids are drawn in Ember; their other elements are the colour swaps.
Each entry is [source, hash], source 'a' (approved) or 'p' (provisional): js/art.js drops 'p' entries
unless ART_ALLOW_PROVISIONAL is on. The hash (of both files) busts caches when an image changes.
"""
import argparse, hashlib, io, json, os, re
from multiprocessing import Pool
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'js', 'art_creatures.js')
IMG_DIR = os.path.join(ROOT, 'assets', 'creatures')
SIZES = (512, 128)
# Bytes per shipped image, by size (check.sh enforces the same numbers). Sharpness comes first (Eugene, 23 Dec 2026): the
# old flat 60 KB cap took a third of the detail off the busy 1024 px pictures.
BUDGETS = {128: 60 * 1024, 512: 100 * 1024, 1024: 260 * 1024}
MIN_QUALITY = 75
ART_BODY_TO_GAME = {'avian': 'avian', 'beast': 'beast', 'crawler': 'crawler', 'construct': 'construct',
                    'pouncer': 'wyrm'}
CLASSES = ('brute', 'guardian', 'tender', 'seer', 'trickster')
ELEMENTS = ('ember', 'stone', 'frost', 'tide', 'grove')
STAGE = re.compile(r'^(avian|beast|crawler|construct|pouncer)_(%s)_(baby|kid)(?:_(%s))?$' % ('|'.join(CLASSES), '|'.join(ELEMENTS)))
TEEN = re.compile(r'^(avian|beast|crawler|construct|pouncer)_(%s)_(%s)_teen$' % ('|'.join(CLASSES), '|'.join(ELEMENTS)))
HYBRID = re.compile(r'^hybrid_(avian|beast|crawler|construct|pouncer)_(avian|beast|crawler|construct|pouncer)_(%s)(?:_(%s))?$'
                    % ('|'.join(CLASSES), '|'.join(ELEMENTS)))


def game_key(code):
    """Art code -> game art key, or None for anything that is not a creature image."""
    m = STAGE.match(code)
    if m:
        body, cls, stage, el = m.groups()
        return f'{ART_BODY_TO_GAME[body]}_{cls}_{stage}_{el or "ember"}'
    m = TEEN.match(code)
    if m:
        body, cls, el = m.groups()
        return f'{ART_BODY_TO_GAME[body]}_{cls}_teen_{el}'
    m = HYBRID.match(code)
    if m:
        a, b, cls, el = m.groups()
        pair = '_'.join(sorted((ART_BODY_TO_GAME[a], ART_BODY_TO_GAME[b])))
        return f'hybrid_{pair}_{cls}_{el or "ember"}'
    return None


def sources():
    """(source tag, folder) in priority order."""
    for tag, base in (('a', os.path.join(ROOT, '_final_art')), ('p', os.path.join(ROOT, '_final_art', '_provisional'))):
        for kind in ('creatures', 'swaps'):
            d = os.path.join(base, kind)
            if not os.path.isdir(d):
                continue
            # hybrid_grok (tools/art/grok_hybrid_cut.py, approved 2026-12-19) goes before the older hybrid folder,
            # so a Grok hybrid wins and a key with no Grok picture yet keeps the older art
            for body in sorted(os.listdir(d), key=lambda b: (b != 'hybrid_grok', b)):
                if os.path.isdir(os.path.join(d, body)) and body != 'wyrm':
                    yield tag, os.path.join(d, body)


def webp_bytes(path, size, q):
    """The outlined master, cropped to the figure, fitted into a size x size square, as WebP bytes."""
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
        if len(data) <= BUDGETS[size] or q <= MIN_QUALITY:
            return data, q
        q -= 5


def _encode(job):
    key, path, q = job
    return key, [webp_bytes(path, size, q) for size in SIZES]


def build(q, jobs=1):
    out, origin, lowered, todo = {}, {}, [], []
    for tag, folder in sources():
        for f in sorted(os.listdir(folder)):
            if not f.endswith('.png') or f.endswith('_raw.png'):
                continue
            key = game_key(f[:-4])
            if key is None or key in out:
                continue
            out[key] = [tag, None]
            origin[key] = os.path.relpath(os.path.join(folder, f), ROOT).replace(os.sep, '/')
            todo.append((key, os.path.join(folder, f), q))
    with Pool(jobs) as pool:
        for key, files in pool.imap_unordered(_encode, todo, chunksize=4):
            h = hashlib.sha1()
            for size, (data, used) in zip(SIZES, files):
                if used != q:
                    lowered.append(f'{key} {size}px q{used}')
                d = os.path.join(IMG_DIR, str(size))
                os.makedirs(d, exist_ok=True)
                target = os.path.join(d, key + '.webp')
                if not (os.path.isfile(target) and open(target, 'rb').read() == data):
                    with open(target, 'wb') as fh:
                        fh.write(data)
                h.update(data)
            out[key][1] = h.hexdigest()[:8]
    out = dict(sorted(out.items()))
    for size in SIZES:  # drop images whose creature is gone (generated folder)
        d = os.path.join(IMG_DIR, str(size))
        for f in os.listdir(d):
            if f.endswith('.webp') and f[:-5] not in out:
                os.remove(os.path.join(d, f))
    nl = chr(10)
    src = nl.join([
        '// GENERATED by tools/art/build_creature_art.py from _final_art/. Do not edit by hand.',
        '// One image per creature (briefs 025, 028): key -> [source, hash]; source a = approved, p = provisional',
        '// (shown only while ART_ALLOW_PROVISIONAL is on). Files: assets/creatures/<size>/<key>.webp, loaded on demand.',
        f'export const CREATURE_ART_SIZES = {list(SIZES)};',
        "export const CREATURE_ART_DIR = 'assets/creatures';",
        '// Filled with data URIs only by the full offline build (node tools/build-single.mjs --offline).',
        'export const CREATURE_ART_INLINE = null;',
        'export const CREATURE_ART = ' + json.dumps(out, separators=(',', ':')).replace('],"', '],' + nl + '"') + ';',
        ''])
    with open(OUT, 'w', encoding='utf8', newline=nl) as fh:
        fh.write(src)
    n_a = sum(1 for v in out.values() if v[0] == 'a')
    total = {s: sum(os.path.getsize(os.path.join(IMG_DIR, str(s), k + '.webp')) for k in out) for s in SIZES}
    big = max((os.path.getsize(os.path.join(IMG_DIR, str(s), k + '.webp')), f'{k} {s}px') for k in out for s in SIZES)
    print(f'js/art_creatures.js: {len(out)} images ({n_a} approved, {len(out) - n_a} provisional), manifest {len(src) / 1024:.0f} KB')
    print('files: ' + ', '.join(f'{s}px {total[s] / 1024 / 1024:.1f} MB' for s in SIZES) + f'; largest {big[1]} {big[0] / 1024:.1f} KB')
    if lowered:
        print(f'{len(lowered)} re-saved under quality {q} to fit its budget: ' + ', '.join(lowered))
    return out, origin


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--quality', type=int, default=85)
    ap.add_argument('--list', action='store_true', help='print key -> source file')
    ap.add_argument('--jobs', type=int, default=1)
    a = ap.parse_args()
    out, origin = build(a.quality, a.jobs)
    if a.list:
        for k in out:
            print(k, origin[k])
