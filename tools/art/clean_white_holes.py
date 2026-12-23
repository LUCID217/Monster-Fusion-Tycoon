"""Playtest 23 Dec 2026 (Eugene): white left inside the creature cut-outs (between legs, in key rings, tail loops).

The cut-outs keyed only the white that touched the picture's border. This removes the enclosed white listed in
tools/art/white_holes.json ({master: [[x, y, w, h, area, 1 if greyer], ...]}, each one looked at: eye shine, teeth and snowy fur are not in it),
with the grey floor shadow it fades into, and the shadow scraps left under the feet of dark creatures. White is turned
into transparency (colour to alpha), so shadow stays as a soft see-through shadow and edges keep their anti-aliasing.
Run once per batch of masters, from the repo root, then rebuild the pictures (build_creature_art.py, build_creature_art_hi.py).
Usage: python tools/art/clean_white_holes.py [--out DIR]   (default: writes the masters in place)
"""
import json, os, sys
from multiprocessing import Pool
import cv2, numpy as np

HOLES = json.load(open(os.path.join(os.path.dirname(__file__), 'white_holes.json')))
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
K3, K5 = np.ones((3, 3), np.uint8), np.ones((5, 5), np.uint8)


def reach(seed, allowed):
    """The parts of `allowed` connected to `seed`."""
    n, lab = cv2.connectedComponents((allowed | seed).astype(np.uint8), connectivity=4)
    keep = np.zeros(n, bool); keep[np.unique(lab[seed])] = True; keep[0] = False
    return keep[lab]


def clean(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED); bgr = im[:, :, :3].astype(np.float32); a = im[:, :, 3].astype(np.float32)
    mn, mx = bgr.min(2), bgr.max(2); sat = mx - mn; solid = a > 120
    clear = a < 40
    flat = np.where(clear, 245, mn).astype(np.float32)   # the cut edge itself is not a gradient
    blur = cv2.GaussianBlur(flat, (3, 3), 0)
    grad = np.hypot(cv2.Sobel(blur, cv2.CV_32F, 1, 0), cv2.Sobel(blur, cv2.CV_32F, 0, 1)) / 8
    core = (mn >= 250) & (sat <= 5) & solid
    core = cv2.morphologyEx(core.astype(np.uint8), cv2.MORPH_OPEN, K3)
    n, lab, st, _ = cv2.connectedComponentsWithStats(core, connectivity=8)
    grey = cv2.morphologyEx(((mn >= 236) & (sat <= 16) & solid).astype(np.uint8), cv2.MORPH_OPEN, K5)
    _, glab, gst, _ = cv2.connectedComponentsWithStats(grey, connectivity=8)
    seeds_dark, seeds_light = np.zeros(mn.shape, bool), np.zeros(mn.shape, bool)
    for x, y, w, h, ar, *soft in HOLES.get(path, []):
        L, T = (glab, gst) if soft else (lab, st)
        i = 1 + int(np.argmin([abs(int(s[0]) - x) + abs(int(s[1]) - y) + abs(int(s[2]) - w) + abs(int(s[3]) - h) for s in T[1:]]))
        m = L == i; mu = m.astype(np.uint8)
        ring = (cv2.dilate(mu, np.ones((17, 17), np.uint8)) > 0) & ~(cv2.dilate(mu, K5) > 0) & solid
        light = ring.any() and np.percentile(mn[ring], 35) > 165
        (seeds_light if light else seeds_dark)[m] = True
    smooth = solid & (sat <= 12) & (grad < 5) & (mn >= 140)
    region = reach(seeds_dark, smooth) if seeds_dark.any() else np.zeros(mn.shape, bool)
    # shadow scraps under the feet: pale, colourless and smooth, touching the cut edge in the lowest part of the picture
    body = solid & (a > 250); ys = np.where(a > 40)[0]; top, bot = ys.min(), ys.max()
    pale = np.median(mn[body]) >= 150
    # Frost and Tide have white feet; everyone else stands on dark ones, so there the (warm-tinted) floor can go whole.
    care = pale or 'frost' in os.path.basename(path) or 'tide' in os.path.basename(path)
    tint = 12 if care else 36
    floor = int(top + (bot - top) * (.86 if pale else .70))
    edge = (cv2.dilate(clear.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0) & (a >= 40) & (mn >= (225 if pale else 185)) & (sat <= (5 if pale else tint))
    edge[:floor] = False
    if edge.any():
        low = (a >= 40) & (sat <= (6 if pale else tint)) & (grad < (3 if pale else 5)) & (mn >= (175 if pale else 125)); low[:floor] = False
        scrap = reach(edge, low)
        # only what has nothing of the creature under it: never white fur above a hoof or a paw
        body_px = cv2.morphologyEx((solid & ~scrap & ~region).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
        under = cv2.dilate((np.cumsum(body_px[::-1], axis=0)[::-1] > 0).astype(np.uint8), np.ones((1, 7), np.uint8)) > 0
        region |= (scrap & ~under) if care else scrap
    if region.any(): region = (cv2.morphologyEx(region.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8)) > 0) & (a >= 40) & (sat <= 40) & (mn >= 110)
    band = (cv2.dilate(region.astype(np.uint8), K5) > 0) & solid & (mn > 60) if region.any() else region
    if pale: band &= cv2.dilate(seeds_dark.astype(np.uint8), np.ones((61, 61), np.uint8)) > 0
    else:  # the thin white line the old key left round darker creatures
        band |= (cv2.dilate(clear.astype(np.uint8), K5) > 0) & (a >= 40) & (mn >= 185) & (sat <= 28)
    if seeds_light.any():
        lr = reach(seeds_light, solid & (sat <= 6) & (mn >= 247)); region |= lr
        # pale fur: only a one-pixel soft edge, so the fur itself is never eaten
        rim = (cv2.dilate(lr.astype(np.uint8), K3) > 0) & ~lr & solid
        a[rim] *= .55; a[lr] = 0; band = band & ~lr & ~rim
    t = (region | band) & (a > 0)
    al = 1 - mn / 255
    c = np.where(t & (al > .004), al, 0)
    out = bgr.copy()
    ok = c > 0
    for ch in range(3):
        out[:, :, ch][ok] = np.clip((bgr[:, :, ch][ok] - (1 - c[ok]) * 255) / c[ok], 0, 255)
    # inside the hole white goes fully; on the rim keep whichever is more opaque of the unmixed value and a little of the original
    na = a.copy(); na[region] = np.minimum(a[region], np.clip((c[region] - .05) * 255 * 1.05, 0, 255))
    edge = band & ~region
    na[edge] = np.minimum(a[edge], np.clip(c[edge] * 255 * 1.35, 0, 255))
    keep = edge & (na >= a); out[keep] = bgr[keep]
    # hairlines of floor left between the cleared parts, only down at the feet
    op = na > 60; thin = op & ~(cv2.morphologyEx(op.astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)) > 0)
    thin &= (sat <= 24) & (mn >= 130); thin[:int(top + (bot - top) * .84)] = False
    na[thin] = 0
    res = np.dstack([out, na]).round().astype(np.uint8)
    dst = path if not OUT else os.path.join(OUT, os.path.basename(path))
    cv2.imwrite(dst, res)
    return path, int((a > 120).sum() - (na > 120).sum())


if __name__ == '__main__':
    if OUT: os.makedirs(OUT, exist_ok=True)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import build_creature_art as B
    masters = {}
    for _, d in B.sources():
        for f in sorted(os.listdir(d)):
            k = B.game_key(f[:-4]) if f.endswith('.png') and not f.endswith('_raw.png') else None
            if k: masters.setdefault(k, os.path.relpath(os.path.join(d, f), B.ROOT))
    with Pool() as p: R = p.map(clean, sorted(masters.values()), 8)
    print(len(R), 'pictures cleaned; median pixels cleared', int(np.median([r[1] for r in R])))
