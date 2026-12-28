"""Golden Dusk, baked (Eugene, 28 Dec 2026): the day set of every painting, made from the night originals so phones pay for no
live colour layer. assets/ui/day-<name>.webp beside each <name>.webp; the originals are Night mode and are never changed.
The sky is one painting scaled to the width in every scene, so the grade is keyed to the width (the live-* sprites get it at the
place they were cut from, or they would show against it): a screen blend that lifts navy to blue, lavender and peach, nothing over the
island itself (it is lit already), then a little more light and colour all over.
    python3 tools/art/bake_dusk.py [names | world]
"""
import os, re, sys
import numpy as np
from PIL import Image
UI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'ui')
# y in % of the width -> the light screened over it
STOPS = [(0, '3f86ab'), (6.7, '3f86ab'), (34.7, '7b76b4'), (56, '9a6684'), (74, '5a3038'), (87, '000000'), (115, '000000'), (141, 'a0607a'), (171, 'cf8a78'), (200, 'd8948a')]
LIGHT, COLOUR = 1.08, 1.14
# the sprites' places in the painting (x, y in % of its width; tools/art/cut_sky.py)
AT = {'live-left': 38, 'live-right': 33, 'live-castle': 68, 'live-castle-sky': 68, 'live-puff1': 40, 'live-puff2': 38, 'live-puff3': 62}
SPAN = {'live-left': 38, 'live-right': 40, 'live-castle': 22, 'live-castle-sky': 22, 'live-puff1': 30, 'live-puff2': 30, 'live-puff3': 29}


def grade(im, y0=0, span=100):
    im = im.convert('RGBA')
    a = np.asarray(im).astype(np.float32)
    y = y0 + (np.arange(im.height) + .5) / im.width * span
    lay = np.stack([np.interp(y, [s[0] for s in STOPS], [int(s[1][k:k + 2], 16) for s in STOPS]) for k in (0, 2, 4)], -1)[:, None]
    rgb = 255 - (255 - a[..., :3]) * (255 - lay) / 255
    rgb = np.clip(rgb * LIGHT, 0, 255)
    grey = (rgb @ np.array([.213, .715, .072], np.float32))[..., None]
    rgb = np.clip(grey + (rgb - grey) * COLOUR, 0, 255)
    return Image.fromarray(np.dstack([rgb, a[..., 3:]]).round().astype(np.uint8), 'RGBA')


HULL = [(380, 120), (430, 60), (540, 30), (600, 15), (660, 40), (740, 60), (870, 130), (905, 130), (960, 90), (1040, 15), (1110, 60), (1190, 10), (1280, 50),
        (1420, 140), (1435, 220), (1400, 300), (1460, 255), (1560, 265), (1622, 384), (1650, 440), (1702, 505), (1700, 600), (1630, 710), (1540, 810), (1380, 875), (1240, 740),
        (1235, 830), (1150, 942), (610, 942), (530, 780), (560, 700), (430, 860), (340, 790), (230, 720), (130, 650), (82, 545), (92, 490), (112, 418), (165, 326), (235, 258), (360, 250)]


def world_map():
    """The World map: islands on one night sky. Only the sky is lit (found by colour, from the picture's edges in), so the
    islands and the moving bits cut from them (island-fx.webp) still match to the pixel."""
    import cv2
    d = os.path.join(UI, '..', 'world'); im = np.asarray(Image.open(os.path.join(d, 'island-r1.webp')).convert('RGB')).astype(np.float32)
    h, w = im.shape[:2]; r, g, b = im[..., 0], im[..., 1], im[..., 2]
    hull = np.zeros((h, w), np.uint8)   # a loose line round the islands: everything past it is sky or cloud
    cv2.fillPoly(hull, [np.array(HULL, np.int32)], 1)
    lum = .3 * r + .59 * g + .11 * b
    navy = ((b > r * 1.45) & (b > g * 1.22) & (lum < 72) & (b > 20)).astype(np.uint8)   # inside it, only the night's own navy
    navy[620:720, 700:1085] = 0; navy[350:470, 1395:1510] = 0   # the Tide's deep water, the Frost's cave
    navy = cv2.morphologyEx(navy, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    m = ((hull == 0) | (navy > 0)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    m = np.isin(lab, [k for k in range(1, n) if st[k][4] > 700]).astype(np.uint8)       # not the odd dark blue shadow on an island
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - m)
    m = np.where(np.isin(lab, [k for k in range(1, n) if st[k][4] < 400]), 1, m).astype(np.uint8)   # the stars
    m = cv2.dilate(m, np.ones((3, 3), np.uint8))
    m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.6)[..., None]
    y = np.linspace(0, 1, h)
    lay = np.stack([np.interp(y, [0, .35, .7, 1], c) for c in ([70, 122, 178, 214], [146, 124, 122, 146], [190, 200, 168, 150])], -1)[:, None]
    lit = 255 - (255 - im) * (255 - lay) / 255
    out = im + (lit - im) * m
    p = os.path.join(d, 'day-island-r1.webp')
    Image.fromarray(np.clip(out, 0, 255).round().astype(np.uint8)).save(p, 'WEBP', quality=88, method=6)
    print('day-island-r1', os.path.getsize(p) // 1024, 'KB')


if __name__ == '__main__':
    if sys.argv[1:] == ['world']: world_map(); sys.exit()
    names = sys.argv[1:] or sorted(f[:-5] for f in os.listdir(UI) if re.match(r'(meadow|zone-|live-)', f))
    for n in names:
        src = os.path.join(UI, n + '.webp'); im = Image.open(src)
        out = grade(im, AT.get(n, 0), SPAN.get(n, 100))
        if im.mode != 'RGBA': out = out.convert('RGB')
        p, q = os.path.join(UI, f'day-{n}.webp'), 86
        while True:   # never heavier than the night picture by more than a tenth
            out.save(p, 'WEBP', quality=q, method=6)
            if os.path.getsize(p) <= os.path.getsize(src) * 1.1 or q <= 70: break
            q -= 3
        print(f'day-{n}', im.size, f'q{q}', os.path.getsize(src) // 1024, '->', os.path.getsize(p) // 1024, 'KB', flush=True)
    if not sys.argv[1:]: world_map()
