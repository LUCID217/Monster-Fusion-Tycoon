"""The living sky (Eugene, 23 Dec 2026): sprites cut from our own painting (assets/ui/meadow-hi.webp), so they match every scene;
all seven paintings share this sky, scaled to their width. Positions are printed in % of the picture's width for js/live_scene.js.
  live-left.webp / live-right.webp   the two cloud banks (they sway over their painted selves, always covering the painted edge)
  puff1-3.webp             loose clouds that drift across
  castle.webp              the far island; castle-sky.webp the sky painted in behind it, so the island can bob
Usage: python tools/art/cut_sky.py"""
import os
import cv2, numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'ui')
im = np.asarray(Image.open(os.path.join(ROOT, 'assets', 'ui', 'meadow-hi.webp')).convert('RGB')).astype(np.float32)
H, W, _ = im.shape
ss = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
Y, X = np.mgrid[0:H, 0:W].astype(np.float32) / W * 100   # both in % of the width


def save(name, rgb, a, box, q=82, scale=.62):
    x0, y0, x1, y1 = [int(v / 100 * W) for v in box]
    s = Image.fromarray(np.dstack([rgb, a * 255])[y0:y1, x0:x1].round().astype(np.uint8), 'RGBA')
    s = s.resize((max(1, round(s.width * scale)), max(1, round(s.height * scale))), Image.LANCZOS)
    p = os.path.join(OUT, 'live-' + name); s.save(p, quality=q, method=6); print(name, box, s.size, os.path.getsize(p))


# clouds: pink to violet, where the open sky is far bluer than it is red
soft = cv2.GaussianBlur(im, (0, 0), 1.2)
cl = ss(soft[:, :, 0] / np.maximum(soft[:, :, 2], 1), .52, .74)
cl[(X > 9) & (X < 30) & (Y < 45)] = 0   # the moon and its glow
n, lab, st, _ = cv2.connectedComponentsWithStats((cl > .3).astype(np.uint8))   # stars
for i in range(1, n):
    if st[i][4] < 260: cl[cv2.dilate((lab == i).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0] = 0
# soft edges take the cloud's own colour, never the blue behind it
core = cv2.erode(((cl > .93) & (soft[:, :, 0] > 118)).astype(np.uint8), np.ones((13, 13), np.uint8)).astype(np.float32); wgt = cv2.GaussianBlur(core, (0, 0), 12)[..., None]
own = cv2.GaussianBlur(im * core[..., None], (0, 0), 12) / np.maximum(wgt, 1e-5)
mix = np.where(wgt > .0005, 1 - core[..., None], 0); im_c = im * (1 - mix) + own * mix
cl = np.minimum(1, cv2.GaussianBlur(ss(cl, .3, 1), (0, 0), 3) * 1.05)   # melts into the painted cloud it sways over
fade = lambda v, a, b: ss(v, min(a, b), max(a, b)) if a < b else 1 - ss(v, b, a)
save('left.webp', im_c, cl * fade(X, 0, 1.5) * fade(X, 38, 26) * fade(Y, 38, 42) * fade(Y, 68, 60), (0, 38, 38, 69))
save('right.webp', im_c, cl * fade(X, 100, 98.5) * fade(X, 60, 72) * fade(Y, 33, 37) * fade(Y, 67, 60), (60, 33, 100, 68))


def puff(name, box, cx, cy, rx, ry):
    d = np.hypot((X - cx) / rx, (Y - cy) / ry)
    save(name, im_c, cl * fade(d, 1, .62) * fade(X, 0, 12) * fade(X, 100, 88), box, scale=.5)


puff('puff1.webp', (0, 40, 30, 63), 11, 53, 17, 9)
puff('puff2.webp', (70, 38, 100, 66), 86, 54, 15, 11)
puff('puff3.webp', (51, 62, 80, 70), 63, 66, 12, 3)

# the far island
bx = (71, 68, 93, 84); x0, y0, x1, y1 = [int(v / 100 * W) for v in bx]; crop = im[y0:y1, x0:x1].astype(np.uint8); h, w = crop.shape[:2]
gc = np.full((h, w), cv2.GC_BGD, np.uint8); cv2.ellipse(gc, (int(w * .5), int(h * .5)), (int(w * .44), int(h * .46)), 0, 0, 360, cv2.GC_PR_BGD, -1)
cv2.ellipse(gc, (int(w * .5), int(h * .50)), (int(w * .34), int(h * .13)), 0, 0, 360, int(cv2.GC_FGD), -1); cv2.ellipse(gc, (int(w * .5), int(h * .36)), (int(w * .18), int(h * .2)), 0, 0, 360, int(cv2.GC_PR_FGD), -1)
cv2.grabCut(crop, gc, None, np.zeros((1, 65)), np.zeros((1, 65)), 8, cv2.GC_INIT_WITH_MASK)
m = ((gc == 1) | (gc == 3)).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(m); m = (lab == 1 + int(np.argmax(st[1:, 4]))).astype(np.uint8)
full = np.zeros((H, W), np.float32); full[y0:y1, x0:x1] = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.3)
save('castle.webp', im, full, bx, q=88, scale=1)
hole = cv2.dilate(m, np.ones((25, 25), np.uint8)); small = cv2.resize(crop, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA)
fill = cv2.inpaint(small, cv2.resize(hole, (small.shape[1], small.shape[0]), interpolation=cv2.INTER_NEAREST), 6, cv2.INPAINT_TELEA)
fill = cv2.resize(cv2.GaussianBlur(fill, (0, 0), 2.2), (w, h), interpolation=cv2.INTER_CUBIC)
sky2 = im.copy(); sky2[y0:y1, x0:x1] = fill; hf = np.zeros((H, W), np.float32); hf[y0:y1, x0:x1] = cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 7)
save('castle-sky.webp', sky2, np.clip(hf * 1.25, 0, 1), bx, q=80, scale=.5)
