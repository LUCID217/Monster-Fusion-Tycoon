"""Grok hybrids (approved 2026-12-19): white-background PNGs -> cut-out RGBA masters the game build reads.

Run from the repo root (any Python with Pillow + numpy + scipy), then the two usual builds:
  python3 tools/art/grok_hybrid_cut.py --src <folder of Grok hybrids>
  python3 tools/art/build_creature_art.py && python3 tools/art/build_creature_art_hi.py
The source folder is `_art/grok-2026-12-18/hybrids/` on branch `art/grok-creatures` (git archive it somewhere first).
Re-runnable: run it again on the same folder after the xAI top-up adds files; it (re)writes every key it finds and
leaves the rest alone, so a key with no Grok picture keeps the older hybrid art in _final_art/creatures/hybrid/.

Source names: <element>_<pairA>-<pairB>_<class>_s<n>.png. Art pair names: galloper = game body `crawler`,
pouncer = game body `wyrm` (build_creature_art maps art `pouncer` -> `wyrm`, so here galloper -> `crawler` and
pouncer stays `pouncer`). s1 is used unless the key is listed in SWAP_TO_S2 (s1 clearly broken).

Writes _final_art/creatures/hybrid_grok/hybrid_<a>_<b>_<cls>_<element>.png (1024 px square, RGBA, no outline,
like the Grok base species of 2026-12-18). build_creature_art.sources() reads this folder before the older hybrids.

Cut, the same steps as the base species: smooth near-white region flooded from the border (soft ground shadow
included), enclosed pure-white holes (between legs, inside wind-up keys) removed, small far-away specks (a
watermark) dropped, 1 px erode, 0.8 px feather, white decontaminated from the edge colour.
"""
import argparse, glob, os, re
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, '_final_art', 'creatures', 'hybrid_grok')
ART_PAIR = {'avian': 'avian', 'beast': 'beast', 'construct': 'construct', 'galloper': 'crawler', 'pouncer': 'pouncer'}
NAME = re.compile(r'^(ember|frost|grove|stone|tide)_([a-z]+)-([a-z]+)_(brute|guardian|seer|tender|trickster)_s(\d+)\.png$')
# Cut with pale=True: every Frost hybrid, and two whose white steam was bitten. NOSE: {key: box on the 1024 master} where the
# hole step took a flat white patch of the face.
PALE = {'stone_beast-construct_tender', 'ember_construct-pouncer_tender'}
NOSE = {'frost_avian-galloper_guardian': (300, 220, 460, 400), 'frost_beast-galloper_guardian': (60, 260, 260, 420), 'frost_beast-construct_trickster': (140, 340, 340, 470)}
SWAP_TO_S2 = set()  # keys 'element_pairA-pairB_class' whose s1 is broken (none in the 18 Dec batch)
SIZE = 1024


def cut(path, pale=False, holes=True, like=None):
    """pale: for snow-white creatures (PALE below). Only flat paper white counts as background and the flood can't creep
    through hairline gaps, so it never bites into white fur (Eugene, 23 Dec 2026: a pony had a hole in its nose)."""
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = rgb.shape
    mx, mn = rgb.max(2), rgb.min(2)
    sat = mx - mn
    lum = rgb.mean(2)
    gy, gx = np.gradient(ndi.gaussian_filter(lum, 1.0))
    grad = np.hypot(gx, gy)
    smooth = grad < 3.0
    # 1. background: near-white, grey-neutral and smooth, connected to the border
    def flood(cand):
        lab, _ = ndi.label(cand)
        border = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
        return np.isin(lab, border[border > 0])
    strict = (mn >= 236) & (sat <= 14) & smooth
    if pale:
        flat = (mn >= 249) & (sat <= 5) & (ndi.maximum_filter(mn, 5) - ndi.minimum_filter(mn, 5) < 6)
        strict = ndi.binary_opening(flat, iterations=3)
    rows = np.arange(h)[:, None] >= int(h * (0.93 if pale else 0.55))
    bg = flood(strict | (rows & (lum >= 150) & (lum <= 242) & (sat <= 12) & smooth))
    # soft ground shadow (can be warm-tinted): a looser test, only in the band around the feet
    ys = np.nonzero((~bg).any(1))[0]
    if len(ys):
        top, bot = ys.min(), ys.max()
        band = np.arange(h)[:, None] >= bot - int(0.12 * (bot - top))
        m = ndi.uniform_filter(lum, 5)
        std = np.sqrt(np.maximum(ndi.uniform_filter(lum * lum, 5) - m * m, 0))
        bg = flood(bg | (band & (lum >= 140) & (sat <= 30) & (std < 2.6)))
    # 2. enclosed holes: pure white, flat, big enough not to be an eye highlight
    hole = (mn >= 251) & (sat <= 4) & smooth & ~bg
    hl, n = ndi.label(hole)
    if n and holes:
        sizes = ndi.sum(hole, hl, range(1, n + 1))
        bg |= np.isin(hl, np.nonzero(sizes >= 800)[0] + 1)
    fg = ~bg
    fg = ndi.binary_opening(fg, iterations=1)
    # thin light slivers left at the shadow's edge: what a 3 px opening removes, if it is light and neutral
    thin = fg & ~ndi.binary_opening(fg, iterations=3)
    fg &= ~(thin & (lum >= 170) & (sat <= 24))
    # 3. keep the figure and anything near it (sparks, steam); drop small far specks (watermark)
    fl, n = ndi.label(fg)
    if n > 1:
        sizes = ndi.sum(fg, fl, range(1, n + 1))
        main = int(np.argmax(sizes)) + 1
        ys, xs = np.nonzero(fl == main)
        pad = 40
        y0, y1, x0, x1 = ys.min() - pad, ys.max() + pad, xs.min() - pad, xs.max() + pad
        keep = np.zeros(n + 1, bool)
        for i, sl in enumerate(ndi.find_objects(fl), 1):
            if i == main or sizes[i - 1] >= 0.02 * sizes[main - 1]:
                keep[i] = True
            elif sl[0].start >= y0 and sl[0].stop <= y1 and sl[1].start >= x0 and sl[1].stop <= x1:
                keep[i] = True
        fg = keep[fl]
    # 4. 1 px erode, 0.8 px feather
    fg = ndi.binary_erosion(fg, iterations=1)
    a = np.clip(ndi.gaussian_filter(fg.astype(np.float32), 0.8), 0, 1)
    a[a < 0.02] = 0
    # 5. white decontamination on the soft edge: C = a F + (1 - a) W  ->  F
    edge = (a > 0) & (a < 0.999)
    ae = np.maximum(a, 0.35)[..., None]
    fix = np.clip((rgb - (1 - ae) * 255.0) / ae, 0, 255)
    out = rgb.copy()
    out[edge] = fix[edge]
    rgba = np.dstack([out, a * 255.0]).round().astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    bb = like or im.getbbox()  # like: the crop of the first cut, so a re-cut picture sits exactly where the old one did
    cut.box = bb
    im = im.crop(bb)
    k = (SIZE - 32) / max(im.size)  # fit, up or down (half the sources are 547 px tall)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    sq = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    sq.paste(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2), im)
    return sq


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True, help='folder of Grok hybrid PNGs')
    ap.add_argument('--only', help='substring filter on the source name (for a quick look)')
    a = ap.parse_args()
    picks = {}
    for f in sorted(glob.glob(os.path.join(a.src, '*.png'))):
        m = NAME.match(os.path.basename(f))
        if not m:
            continue
        el, pa, pb, cls, s = m.groups()
        if a.only and a.only not in os.path.basename(f):
            continue
        k = f'{el}_{pa}-{pb}_{cls}'
        want = 2 if k in SWAP_TO_S2 else 1
        if k not in picks or int(s) == want:
            picks[k] = (f, int(s), el, pa, pb, cls)
    os.makedirs(OUT, exist_ok=True)
    for k, (f, s, el, pa, pb, cls) in sorted(picks.items()):
        A, B = sorted((ART_PAIR[pa], ART_PAIR[pb]))
        name = f'hybrid_{A}_{B}_{cls}_{el}.png'
        im = cut(f)
        if el == 'frost' or k in PALE:
            box = cut.box
            im = cut(f, pale=True, like=box)
            if k in NOSE:
                b = NOSE[k]; im.paste(cut(f, pale=True, holes=False, like=box).crop(b), b[:2])
        im.save(os.path.join(OUT, name), optimize=False, compress_level=6)
        print(f'{os.path.basename(f)} -> {name}' + (' (s2)' if s != 1 else ''))
    print(f'{len(picks)} hybrids written to {os.path.relpath(OUT, ROOT)}')


if __name__ == '__main__':
    main()
