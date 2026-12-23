"""Second sweep, 23 Dec 2026 (Eugene): off-white floor and gaps that clean_white_holes.py was too strict for (the older Ember art
is on a greyer white). Every spot in floor_scraps.json ({master: [[x, y, w, h], ...]}) was looked at. Runs once, on the masters as
clean_white_holes.py left them. Ten pictures with a wider
slab of floor were then finished by hand-picked patches on the masters (same day). Usage: python tools/art/clean_floor_scraps.py [--out DIR]"""
import json, os, sys
import cv2, numpy as np

S = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'floor_scraps.json')))
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else None
K = lambda n: np.ones((n, n), np.uint8)
for path, spots in S.items():
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED); b = im[:, :, :3].astype(np.float32); a = im[:, :, 3].astype(np.float32)
    mn = b.min(2); sat = b.max(2) - mn; solid = a > 100; name = os.path.basename(path)
    care = 'frost' in name or 'tide' in name
    fl = np.where(a < 40, 245, mn).astype(np.float32); bl = cv2.GaussianBlur(fl, (3, 3), 0)
    g = np.hypot(cv2.Sobel(bl, cv2.CV_32F, 1, 0), cv2.Sobel(bl, cv2.CV_32F, 0, 1)) / 8
    core = cv2.morphologyEx(((mn >= 205) & (sat <= 34) & (a > 150) & (g < 6)).astype(np.uint8), cv2.MORPH_OPEN, K(3))
    _, lab, st, _ = cv2.connectedComponentsWithStats(core)
    seed = np.zeros(mn.shape, bool)
    for x, y, w, h in spots:
        seed |= lab == 1 + int(np.argmin(np.abs(st[1:, :4].astype(int) - [x, y, w, h]).sum(1)))
    # the floor fades to grey under the creature: follow it while it stays smooth and colourless
    can = solid & ((sat <= 7) & (g < 2.5) & (mn >= 170) if care else (sat <= 50) & (g < 6.5) & (mn >= 85))
    if care: can &= cv2.dilate(seed.astype(np.uint8), K(51)) > 0
    n, lab2 = cv2.connectedComponents((can | seed).astype(np.uint8), connectivity=4)
    keep = np.zeros(n, bool); keep[np.unique(lab2[seed])] = True; keep[0] = False
    region = cv2.morphologyEx(keep[lab2].astype(np.uint8), cv2.MORPH_CLOSE, K(5)) > 0
    region &= seed | ((sat <= 60) & (mn >= 80))
    band = (cv2.dilate(region.astype(np.uint8), K(5)) > 0) & ~region & solid & (mn > 60)
    c = 1 - mn / 255; ok = (region | band) & (c > .004)
    out = b.copy()
    for ch in range(3): out[:, :, ch][ok] = np.clip((b[:, :, ch][ok] - (1 - c[ok]) * 255) / c[ok], 0, 255)
    na = a.copy()
    na[region] = np.minimum(a[region], np.clip((c[region] - .08) * 255, 0, 255))
    na[band] = np.minimum(a[band], np.clip(c[band] * 255 * 1.35, 0, 255))
    same = band & (na >= a); out[same] = b[same]
    cv2.imwrite(path if not OUT else os.path.join(OUT, name), np.dstack([out, na]).round().astype(np.uint8))
print(len(S), 'pictures')
