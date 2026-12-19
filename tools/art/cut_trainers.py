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

Run from the repo root: python3 tools/art/cut_trainers.py [--check /tmp/shots]
"""
import os
import sys
import numpy as np
from PIL import Image
import scipy.ndimage as nd

SRC = 'assets/_reference/trainers/{}-trainer.jpg'
OUT = 'assets/world/trainers/{}-{}.webp'
ORDER = ['ember', 'stone', 'frost', 'tide', 'grove']
TIERS = [128, 360]
BG, SOFT, KEEP_MIN = 10, 42, 0.0015
P = {'frost': dict(bg=7, soft=30)}  # pale blue on white: a tighter flood
QUALITY = 80


def cut(name):
    p = P.get(name, {})
    bgt, soft = p.get('bg', BG), p.get('soft', SOFT)
    rgb = np.asarray(Image.open(SRC.format(name)).convert('RGB')).astype(np.float32)
    H, W = rgb.shape[:2]
    border = np.concatenate([rgb[:6].reshape(-1, 3), rgb[-6:].reshape(-1, 3), rgb[:, :6].reshape(-1, 3), rgb[:, -6:].reshape(-1, 3)])
    bgc = np.median(border, 0)
    d = np.abs(rgb - bgc).max(2)
    # The floor shadow: the background colour, only darker (every channel scaled about the same), in the lower part.
    ratio = rgb / np.maximum(bgc, 1)
    flat = (ratio.max(2) - ratio.min(2)) < 0.15
    low = np.zeros(d.shape, bool); low[int(H * 0.80):] = True
    cand = (d <= bgt) | (low & (d <= bgt * 2.2)) | (flat & low & (ratio.mean(2) > 0.45))
    lab, _ = nd.label(cand)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bg = np.isin(lab, edge[edge > 0])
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
        sheet(big, os.path.join(d, 'trainers-cutout.png'))
        print('wrote', os.path.join(d, 'trainers-cutout.png'))
