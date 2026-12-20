#!/usr/bin/env python3
"""Cuts Eugene's five Grok trainer concepts out of their backgrounds for the trainers (trainers brief, 20 Dec 2026).

Reads  assets/_reference/trainers/<element>-trainer.jpg  (1408 x 1408, flat cream or white background, a soft grey
       floor shadow, the Grok mark bottom right; from branch art/npc-concepts, _art/concepts/npc-2026-12-17/; the
       originals are never changed)
Writes assets/world/trainers/<element>-<h>.webp for each height in TIERS: 128 (standing on the island) and 360 (the
       lesson window's portrait), transparent, cropped; and with --check DIR a contact sheet on the night sky and magenta.

How (like cut_buildings.py): (1) the background colour is the median of the picture's border; a pixel within BG of it
counts as background only if it is connected to the border (so pale inside the figure is kept); the soft floor shadow
(low colour, within SHADOW of the background) counts as background too where it touches it, so the game draws its own
contact shadow; (2) pieces kept: the largest (the trainer) plus any floating piece of at least KEEP_MIN of its size
(Ember's flames, Frost's crystals, Stone's pebbles, Tide's water); the Grok mark is a small grey island in the corner,
under KEEP_MIN and also inside the corner box, so it goes; (3) a soft 2 px edge takes alpha from the colour distance and
colour from the nearest solid pixel (no pale fringe). The corner box is asserted fully transparent.

Run from the repo root: python3 tools/art/cut_trainers.py [--kind keeper] [--check /tmp/shots]
"""
import os
import sys
import numpy as np
from PIL import Image
import scipy.ndimage as nd

# --kind keeper cuts the five Keeper characters (Keepers on the islands, 20 Dec 2026) the same way:
# assets/_reference/keepers/<element>-keeper.jpg -> assets/world/keepers/<element>-<h>.webp
KIND = sys.argv[sys.argv.index('--kind') + 1] if '--kind' in sys.argv else 'trainer'
assert KIND in ('trainer', 'keeper'), KIND
SRC = 'assets/_reference/' + KIND + 's/{}-' + KIND + '.jpg'
OUT = 'assets/world/' + KIND + 's/{}-{}.webp'
ORDER = ['ember', 'stone', 'frost', 'tide', 'grove']
TIERS = [128, 360]
BG, SOFT, KEEP_MIN = 10, 42, 0.0015
P = {'frost': dict(bg=7, soft=30)}  # pale blue on white: a tighter flood
if KIND == 'keeper':
    P = {'frost': dict(bg=7, soft=30, rows=True, hull_below=0.72), 'tide': dict(bg=7, soft=30, rows=True), 'grove': dict(holes=1000)}  # pale ice and glassy water on white
QUALITY = 80


def cut(name):
    p = P.get(name, {})
    bgt, soft = p.get('bg', BG), p.get('soft', SOFT)
    rgb = np.asarray(Image.open(SRC.format(name)).convert('RGB')).astype(np.float32)
    H, W = rgb.shape[:2]
    border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    bgc = np.median(border, 0)
    if p.get('rows'):
        # A background that shades top to bottom (Frost): each row's own background, from its left and right edges.
        side = np.concatenate([rgb[:, :6], rgb[:, -6:]], 1)
        bgc = nd.median_filter(np.median(side, 1), size=(41, 1), mode='nearest')[:, None, :]
    d = np.abs(rgb - bgc).max(2)
    # The floor shadow: the background colour, only darker (every channel scaled about the same), in the lower part.
    ratio = rgb / np.maximum(bgc, 1)
    flat = (ratio.max(2) - ratio.min(2)) < 0.15
    low = np.zeros(d.shape, bool); low[int(H * 0.80):] = True
    cand = (d <= bgt) | (low & (d <= bgt * 2.2)) | (flat & low & (ratio.mean(2) > 0.45))
    lab, _ = nd.label(cand)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bg = np.isin(lab, edge[edge > 0])
    if p.get('holes'):
        # Background seen through a gap inside the figure (Grove: under the cap brim): large enclosed background areas.
        hl, hn = nd.label(cand & ~bg & (d <= bgt))
        hs = nd.sum(np.ones_like(d), hl, range(1, hn + 1))
        bg |= np.isin(hl, [i + 1 for i, z in enumerate(hs) if z >= p['holes']])
    fg = ~bg
    lab, n = nd.label(fg, structure=np.ones((3, 3)))
    sizes = nd.sum(fg, lab, range(1, n + 1))
    big = sizes.max()
    cy, cx = int(H * 0.93), int(W * 0.86)
    keep = np.zeros_like(fg)
    for i, sz in enumerate(sizes, 1):
        if sz < big * KEEP_MIN:
            continue
        ys, xs = np.nonzero(lab == i)
        if ys.min() >= cy and xs.min() >= cx:
            continue  # the Grok mark
        keep |= lab == i
    if p.get('hull_below'):
        # A snow plinth nearly the background's colour (Frost): the plinth is the convex hull of the main piece below
        # this height, so its pale top is not torn into flakes.
        from scipy.spatial import ConvexHull
        from PIL import ImageDraw
        y0 = int(H * p['hull_below'])
        main = lab == (int(np.argmax(sizes)) + 1)
        ys, xs = np.nonzero(main[y0:] & (d[y0:] >= soft * 1.5))  # strong colour only: not the floor shadow
        pts = np.stack([xs, ys + y0], 1)
        hull = pts[ConvexHull(pts).vertices]
        m = Image.new('L', (W, H), 0)
        ImageDraw.Draw(m).polygon([tuple(map(int, q)) for q in hull], fill=255)
        hm = np.asarray(m) > 0
        weak = np.zeros_like(keep); weak[y0:] = d[y0:] < soft
        keep = (keep & ~(weak & ~hm)) | hm  # the floor shadow beside the plinth goes
        d = np.where(hm, np.maximum(d, soft), d)
    if not p.get('holes'):
        keep = nd.binary_fill_holes(keep)
    inner = nd.binary_erosion(keep, iterations=2)
    band = keep & ~inner
    a = np.where(inner, 1.0, 0.0)
    ramp = np.clip((d - bgt) / (soft - bgt), 0, 1)
    a[band] = ramp[band]
    _, (iy, ix) = nd.distance_transform_edt(~inner, return_indices=True)
    out = rgb.copy()
    out[band] = rgb[iy[band], ix[band]]
    a_soft = nd.gaussian_filter(a, 0.6)
    a = np.where(inner, 1.0, np.minimum(a_soft, a + 0.25) * keep)
    rgba = np.dstack([out, a * 255]).clip(0, 255).astype(np.uint8)
    assert rgba[cy:, cx:, 3].max() == 0, f'{name}: the Grok corner is not transparent'
    ys, xs = np.nonzero(rgba[..., 3] > 8)
    im = Image.fromarray(rgba, 'RGBA').crop((xs.min() - 2, ys.min() - 2, xs.max() + 3, ys.max() + 3))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    outs = []
    for h in TIERS:
        w = round(im.width * h / im.height)
        small = im.resize((w, h), Image.LANCZOS)
        small.save(OUT.format(name, h), 'WEBP', quality=QUALITY, method=6, alpha_quality=90)
        outs.append(small)
    return outs


def sheet(cuts, path):
    bgs = [(26, 20, 52), (59, 47, 99), (255, 0, 255)]
    cw, ch = 300, 400
    S = Image.new('RGB', (cw * len(cuts), ch * len(bgs)))
    for j, col in enumerate(bgs):
        for i, im in enumerate(cuts):
            tile = Image.new('RGBA', (cw, ch), col + (255,))
            tile.alpha_composite(im, ((cw - im.width) // 2, (ch - im.height) // 2))
            S.paste(tile.convert('RGB'), (i * cw, j * ch))
    S.save(path)


if __name__ == '__main__':
    big = []
    for n in ORDER:
        outs = cut(n)
        big.append(outs[-1])
        print(n, ', '.join(f'{o.width}x{o.height} {os.path.getsize(OUT.format(n, h))} B' for o, h in zip(outs, TIERS)))
    if '--check' in sys.argv:
        d = sys.argv[sys.argv.index('--check') + 1]
        os.makedirs(d, exist_ok=True)
        sheet(big, os.path.join(d, KIND + 's-cutout.png'))
        print('wrote', os.path.join(d, KIND + 's-cutout.png'))
