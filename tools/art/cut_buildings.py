#!/usr/bin/env python3
"""Cuts Eugene's six Grok building concepts out of their white backgrounds for the Menagerie island (17 Dec 2026).

Reads  assets/_reference/world/buildings/<element>_grok.jpg  (1408 x 1408, white background, Grok mark bottom right;
       the originals are never changed)
Writes assets/world/buildings/<element>.webp  (the islet alone on transparency, cropped, about 2x its largest draw size)
       and, with --check DIR, a contact sheet of every cut-out on the island's night colours and on magenta.

The watermark rule: the Grok mark is never painted over. It is a separate grey island in the corner, so it goes with the
background: (1) the background is the near-white connected to the picture's border (a tight threshold, flooded from the
border only, so white snow inside the outline is never touched); (2) a soft 1-2 px edge takes its alpha from the
colour distance to white and its colour from the nearest solid pixel (no white halo); (3) only the largest connected
piece is kept, which drops the mark (and any stray pebble that floats free). The bottom-right 12% x 6% corner box is
asserted fully transparent afterwards.
Tide has a soft grey drop shadow on its right: there, neutral grey connected to the background counts as background too
(the game draws its own contact shadow).

Run from the repo root: python3 tools/art/cut_buildings.py [--check /tmp/shots]
"""
import sys
import numpy as np
from PIL import Image
import scipy.ndimage as nd

SRC = 'assets/_reference/world/buildings/{}_grok.jpg'
OUT = 'assets/world/buildings/{}.webp'
ORDER = ['meadow', 'ember', 'stone', 'frost', 'tide', 'grove']
# Per building: bg = max(255 - channel) at or under this is background (if connected to the border); soft = the edge
# ramps to opaque by this distance; shadow = neutral grey (chroma under 13) up to this distance also counts as
# background where it touches it (Tide's drop shadow); glow = Frost's crystals sit in a pale blue haze (blue over red
# by 5+, distance under this) that touches the background: it becomes a real translucent glow instead of a pale sticker edge (alpha from the distance to white); height = the shipped height in px.
P = {
    'meadow': dict(bg=8, soft=40, shadow=0, height=352),
    'ember': dict(bg=8, soft=40, shadow=0, height=320),
    'stone': dict(bg=8, soft=40, shadow=0, height=320),
    'frost': dict(bg=6, soft=26, shadow=0, glow=60, height=320),  # white on white: tightest flood, short ramp
    'tide': dict(bg=8, soft=40, shadow=90, height=320),
    'grove': dict(bg=8, soft=40, shadow=0, height=320),
}
QUALITY = 78


def cut(name):
    p = P[name]
    rgb = np.asarray(Image.open(SRC.format(name)).convert('RGB')).astype(np.float32)
    H, W = rgb.shape[:2]
    d = (255 - rgb).max(2)                       # distance from white (0 = pure white)
    chroma = rgb.max(2) - rgb.min(2)
    cand = d <= p['bg']
    if p['shadow']:
        cand |= (d <= p['shadow']) & (chroma < 13)
    lab, _ = nd.label(cand)                      # 4-connected: no diagonal leaks through a 1 px outline
    edge_ids = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bg = np.isin(lab, edge_ids[edge_ids > 0])
    fg = ~bg
    # Keep the largest piece only: the mark and stray pebbles are separate islands.
    lab, n = nd.label(fg, structure=np.ones((3, 3)))
    sizes = nd.sum(fg, lab, range(1, n + 1))
    keep = lab == (1 + int(np.argmax(sizes)))
    keep = nd.binary_fill_holes(keep)
    # Soft edge: the outer 2 px of the kept shape take alpha from their distance to white; everything deeper is solid.
    inner = nd.binary_erosion(keep, iterations=2)
    band = keep & ~inner
    a = np.where(inner, 1.0, 0.0)
    ramp = np.clip((d - p['bg']) / (p['soft'] - p['bg']), 0, 1)
    a[band] = np.maximum(ramp[band], 0.0)
    # The band's colour comes from the nearest solid pixel: no white fringe on a dark background.
    _, (iy, ix) = nd.distance_transform_edt(~inner, return_indices=True)
    out = rgb.copy()
    out[band] = rgb[iy[band], ix[band]]
    # Shrink the band by half a pixel visually: a light blur of alpha only along the edge.
    a_soft = nd.gaussian_filter(a, 0.6)
    a = np.where(inner, 1.0, np.minimum(a_soft, a + 0.25) * keep)
    if p.get('glow'):
        blue = rgb[..., 2] - rgb[..., 0]
        hz = (d <= p['bg']) | ((d < p['glow']) & (blue >= 5))
        lab, _ = nd.label(hz)
        ids = np.unique(lab[bg & hz]); ids = ids[ids > 0]
        haze = np.isin(lab, ids) & keep & ~nd.binary_erosion(keep, iterations=40)  # only near the outline
        ga = np.clip((d - p['bg']) / (p['glow'] - p['bg']), 0, 1) ** 1.2
        out[haze] = rgb[haze]  # its own pale colour: on the night sky it reads as light, never a grey smudge
        a[haze] = np.minimum(a[haze], ga[haze])
    rgba = np.dstack([out, a * 255]).clip(0, 255).astype(np.uint8)
    # Watermark corner (bottom right 12% x 6% of the original) must be fully transparent.
    cy, cx = int(H * 0.94), int(W * 0.88)
    assert rgba[cy:, cx:, 3].max() == 0, f'{name}: the Grok corner is not transparent'
    ys, xs = np.nonzero(rgba[..., 3])
    box = (xs.min() - 2, ys.min() - 2, xs.max() + 3, ys.max() + 3)
    im = Image.fromarray(rgba, 'RGBA').crop(box)
    h = p['height']
    w = round(im.width * h / im.height)
    small = im.resize((w, h), Image.LANCZOS)
    small.save(OUT.format(name), 'WEBP', quality=QUALITY, method=6, alpha_quality=90)
    return small, im.size


def sheet(cuts, path):
    bgs = [(26, 20, 52), (59, 47, 99), (255, 0, 255)]  # the island's night sky, its purple rock, magenta
    cw, ch = 360, 380
    S = Image.new('RGB', (cw * len(cuts), ch * len(bgs)))
    for j, col in enumerate(bgs):
        for i, im in enumerate(cuts):
            tile = Image.new('RGBA', (cw, ch), col + (255,))
            tile.alpha_composite(im, ((cw - im.width) // 2, (ch - im.height) // 2))
            S.paste(tile.convert('RGB'), (i * cw, j * ch))
    S.save(path)


if __name__ == '__main__':
    import os
    cuts = []
    for n in ORDER:
        im, src = cut(n)
        cuts.append(Image.open(OUT.format(n)).convert('RGBA'))
        print(f'{n}: {im.width}x{im.height} from {src[0]}x{src[1]}, {os.path.getsize(OUT.format(n))} bytes')
    if '--check' in sys.argv:
        d = sys.argv[sys.argv.index('--check') + 1]
        os.makedirs(d, exist_ok=True)
        sheet(cuts, os.path.join(d, 'cutouts-on-dark-and-magenta.png'))
        print('wrote', os.path.join(d, 'cutouts-on-dark-and-magenta.png'))
