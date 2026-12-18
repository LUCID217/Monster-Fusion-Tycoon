#!/usr/bin/env python3
"""Cuts the Menagerie island's animation sprites out of assets/world/island-r1.webp (ISLAND_ART.md, "Animation").

Writes assets/world/island-fx.webp: one atlas (loaded after the page, never in the first download) with
  - the seven big Grove mushrooms, each cut with a soft (feathered) mask so a few percent of squash blends in place;
  - the Ember lava glow (the bright cracks and drips, half resolution, blurred);
  - two Tide caustic frames (light lines inside the water only, half resolution) that cross-fade into a shimmer.
Prints the atlas rects and the sky's brightest stars as JS to paste into ISLAND_FX in js/world_art.js.
Run from the repo root: python3 tools/art/build_island_fx.py
"""
import json, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC = 'assets/world/island-r1.webp'
OUT = 'assets/world/island-fx.webp'
im = Image.open(SRC).convert('RGB')
A = np.asarray(im).astype(np.float32)

# Mushrooms: cap box [x0, y0, x1, y1], stem width, base [x, y] (picture pixels).
MUSH = [
    ([245, 262, 390, 348], 52, [318, 388]),
    ([252, 376, 356, 448], 36, [300, 490]),
    ([356, 345, 426, 389], 26, [391, 415]),
    ([185, 449, 312, 536], 46, [248, 586]),
    ([316, 497, 398, 553], 30, [360, 592]),
    ([360, 431, 437, 486], 28, [400, 518]),
    ([433, 479, 504, 531], 26, [466, 551]),
]
F = 4  # feather, px

sprites = []
for cap, sw, base in MUSH:
    x0, y0 = cap[0] - F * 2, cap[1] - F * 2
    x1, y1 = cap[2] + F * 2, base[1] + F
    w, h = x1 - x0, y1 - y0
    m = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(m)
    d.ellipse([cap[0] - x0, cap[1] - y0, cap[2] - x0, cap[3] - y0 + (cap[3] - cap[1]) * 0.15], fill=255)
    cx = (cap[0] + cap[2]) / 2 - x0
    d.rounded_rectangle([cx - sw / 2, (cap[1] + cap[3]) / 2 - y0, cx + sw / 2, base[1] - y0 - 1], radius=sw // 3, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(F / 2))
    s = im.crop((x0, y0, x1, y1)).convert('RGBA')
    s.putalpha(m)
    sprites.append((s, [x0, y0, w, h], [base[0] - x0, base[1] - y0]))

def glow(box, mask, half=True, blur=2.0, color=(255, 190, 70)):
    x0, y0, x1, y1 = box
    a = Image.fromarray((np.clip(mask, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
    g = Image.new('RGBA', a.size, color + (0,)); g.putalpha(a)
    if half: g = g.resize((a.width // 2, a.height // 2), Image.LANCZOS)
    return g

R, G, B = A[..., 0], A[..., 1], A[..., 2]
# Lava: bright orange-yellow in the Ember chunk and its drips.
LB = [365, 30, 875, 415]
sub = (slice(LB[1], LB[3]), slice(LB[0], LB[2]))
lava = ((R[sub] > 200) & (G[sub] > 70) & (B[sub] < 120) & (R[sub] - B[sub] > 130)).astype(np.float32)
lava_s = glow(LB, lava, blur=2.5)

# Tide water: the turquoise pools (not the falls), times a caustic line pattern; two phases.
WB = [555, 595, 1230, 815]
sub = (slice(WB[1], WB[3]), slice(WB[0], WB[2]))
water = ((B[sub] > 90) & (G[sub] > 70) & (B[sub] - R[sub] > 60) & (B[sub] > G[sub] - 25)).astype(np.float32)
water = np.asarray(Image.fromarray((water * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))) / 255.0
yy, xx = np.mgrid[WB[1]:WB[3], WB[0]:WB[2]].astype(np.float32)
caus = []
for ph in (0.0, 2.4):
    c = np.abs(np.sin(0.075 * xx + 1.6 * np.sin(0.05 * yy + ph)) + np.sin(0.11 * yy + 1.2 * np.sin(0.04 * xx - ph)))
    lines = np.clip(1 - c / 0.28, 0, 1) * water * 0.9
    caus.append(glow(WB, lines, blur=1.0, color=(235, 255, 255)))

# Atlas: mushrooms in a row, then lava, then the two caustic frames.
parts = [s for s, _, _ in sprites] + [lava_s] + caus
W = max(sum(p.width for p in parts[:7]) + 7 * 2, lava_s.width + caus[0].width * 2 + 6)
H = max(p.height for p in parts[:7]) + 2 + max(lava_s.height, caus[0].height)
atlas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
rects, x = [], 0
top_h = max(p.height for p in parts[:7]) + 2
for p in parts[:7]:
    atlas.paste(p, (x, 0)); rects.append([x, 0, p.width, p.height]); x += p.width + 2
x = 0
for p in parts[7:]:
    atlas.paste(p, (x, top_h)); rects.append([x, top_h, p.width, p.height]); x += p.width + 2
atlas.save(OUT, 'WEBP', quality=80, method=6, alpha_quality=80)

# Stars: bright local maxima in the sky (top band and the gaps between chunks), spaced apart.
lum = 0.3 * R + 0.59 * G + 0.11 * B
sky = (B > R + 20) & (lum < 90)
skyd = np.asarray(Image.fromarray((sky * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(9))) > 0
mx = np.asarray(Image.fromarray(lum.astype(np.uint8)).filter(ImageFilter.MaxFilter(7))).astype(np.float32)
cand = np.argwhere((lum >= mx) & (lum > 150))
stars = []
for y, x in sorted(cand.tolist(), key=lambda p: -lum[p[0], p[1]]):
    if y > 620 or not skyd[max(0, y - 6):y + 7, max(0, x - 6):x + 7].sum() > 60: continue
    if all((x - sx) ** 2 + (y - sy) ** 2 > 40 ** 2 for sx, sy, _ in stars):
        stars.append((x, y, round(float(lum[y, x]) / 255, 2)))
    if len(stars) >= 48: break

print('// atlas', OUT, atlas.size)
print('mush:', json.dumps([{'src': r, 'at': [s[1][0], s[1][1]], 'base': s[2]} for r, s in zip(rects[:7], sprites)]))
print('lava:', json.dumps({'src': rects[7], 'at': LB[:2], 'scale': 2}))
print('water:', json.dumps({'src': rects[8:10], 'at': WB[:2], 'scale': 2}))
print('stars:', json.dumps([[x, y] for x, y, _ in stars]))
