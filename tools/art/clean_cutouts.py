#!/usr/bin/env python3
"""RETIRED 23 Dec 2026: clean_white_holes.py cleans the masters instead, so a rebuild can never bring the white back
(this one ran on the shipped pictures, and a rebuild that morning undid it). Kept for the record; don't run it.

Clear studio backdrop left inside creature cut-outs (Eugene, 22 Dec 2026).

The Grok pictures were painted on white. The cutter flood-fills from the outside, so white stayed in enclosed gaps
(between legs, inside wind-up keys, behind manes) and as a pale floor under the feet. This runs on the shipped tiers
(assets/creatures/1024, 256, 128); run it again after build_creature_art*.py, which read the untouched masters.

  python3 tools/art/clean_cutouts.py            rewrite the affected pictures, print one line each
  python3 tools/art/clean_cutouts.py --dry DIR  write the 1024 results to DIR instead

White becomes clear and soft grey floor becomes a soft dark shadow. KEEP lists painted whites that look like
backdrop (eye sparkles, glowing hearts, frosty fur tips), checked by eye from contact sheets on 22 Dec 2026.
"""
import glob, hashlib, io, json, os, re, sys
import cv2, numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'creatures')
_K = json.load(open(os.path.join(os.path.dirname(__file__), 'clean_cutouts_keep.json')))
KEEP = _K['keep']          # {name: [[x, y, w, h] on 512]}: painted white, never cleared
NO_FLOOR = _K['no_floor']  # white hooves and paws the floor step would eat into
MAX = 60 * 1024

def spots(im, name):
    """Backdrop seen at 512 px: (sure white mask, floor mask)."""
    s = cv2.resize(im, (512, 512), interpolation=cv2.INTER_AREA)
    f, a = s[..., :3], s[..., 3]
    mn, mx = f.min(2), f.max(2)
    hard, floor = np.zeros((512, 512), np.uint8), np.zeros((512, 512), np.uint8)
    ys = np.where(a.max(1) > 30)[0]; y0, y1 = ys[0], ys[-1]
    n, l, st, c = cv2.connectedComponentsWithStats(((mn > 236) & (mx - mn < 12) & (a > 200)).astype(np.uint8), connectivity=4)
    for i in range(1, n):
        x, y, w, h, ar = st[i]
        if ar < 60: continue
        v = mn[l == i]
        if v.std() < 3.2 and v.mean() > 246 and [int(x), int(y), int(w), int(h)] not in KEEP.get(name, []): hard[l == i] = 1
    pale = 'frost' in name or 'stone' in name  # grey and white bodies: only near-white blobs count as floor there
    w8 = cv2.morphologyEx(((mn > 198) & (mx - mn < 16) & (a > 120)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, l, st, c = cv2.connectedComponentsWithStats(w8, connectivity=4)
    for i in range(1, n):
        if name in NO_FLOOR or st[i][4] < 90 or (c[i][1] - y0) / (y1 - y0) < .88: continue
        m = l == i
        if pale and (mn[m] > 247).mean() < .3: continue
        floor[m] = 1
    if floor.any():  # follow the floor into its own soft shadow, never into colour
        near = ((mn > (185 if pale else 150)) & (mx - mn < 22) & (a > 20)).astype(np.uint8)
        grow = floor.copy()
        for _ in range(26): grow = cv2.dilate(grow, np.ones((3, 3), np.uint8)) & (near | floor)
        floor = grow
    return hard, floor

def clean(im, name):
    hard, floor = spots(im, name)
    if not hard.any() and not floor.any(): return None
    H = im.shape[0]
    mask = cv2.resize((hard | floor), (H, H), interpolation=cv2.INTER_NEAREST)
    core = cv2.dilate(mask, np.ones((3, 3), np.uint8))
    ring = cv2.dilate(mask, np.ones((7, 7), np.uint8)) & (1 - core)
    f = im[..., :3].astype(np.float32); mn = f.min(2)
    dark = np.clip((255 - mn) / 255, 0, 1)
    keepA = np.ones((H, H), np.float32)
    keepA[core == 1] = np.where(mn > 140, np.clip(dark * 1.15 - .02, 0, 1), 1)[core == 1]
    keepA[ring == 1] = np.where(mn > 170, np.clip((255 - mn) / 85, 0, 1), 1)[ring == 1]
    ink = ((core == 1) & (mn > 140)).astype(np.float32)  # what is left there is shadow: near-black plum
    return keepA, ink

def to_tier(m, box, size, fill):
    """The mask in a small tier's framing: there the picture's own box fills the square (build_creature_art.py)."""
    x0, y0, x1, y1 = box; s = size / max(x1 - x0, y1 - y0)
    w, h = max(1, round((x1 - x0) * s)), max(1, round((y1 - y0) * s))
    out = np.full((size, size), fill, np.float32); x, y = (size - w) // 2, (size - h) // 2
    out[y:y + h, x:x + w] = cv2.resize(m[y0:y1, x0:x1], (w, h), interpolation=cv2.INTER_AREA)
    return out

def apply(im, keepA, ink, box=None):
    size = im.shape[0]
    k, i = (keepA, ink) if size == keepA.shape[0] else (to_tier(keepA, box, size, 1), to_tier(ink, box, size, 0))
    i = i[..., None]
    out = im.astype(np.float32)
    out[..., :3] = out[..., :3] * (1 - i) + np.array([46, 16, 28], np.float32) * i  # BGR
    out[..., 3] *= k
    return np.clip(out + .5, 0, 255).astype(np.uint8)

def save(im, path):
    """Quality 85 like the builders, lower only to stay inside the 60 KB picture budget (method 4: fast, same look)."""
    rgba = Image.fromarray(cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA))
    # The edge (alpha) is lossless by default and can be half the file on a busy fur edge: store it a little lossy first.
    for q, aq in (((85, 80), (70, 60), (58, 40), (46, 30), (36, 20), (26, 15), (16, 10)) if im.shape[0] == 1024 else ((85, 100), (70, 80))):
        b = io.BytesIO(); rgba.save(b, 'WEBP', quality=q, alpha_quality=aq, method=4)
        if b.tell() <= MAX: break
    open(path, 'wb').write(b.getvalue())

def one(p):
    """Clean one creature in every tier. Returns (name, new manifest version) or None when there is nothing to clear."""
    cv2.setNumThreads(1)
    name = os.path.basename(p)[:-5]
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED)
    if im is None or im.shape[2] < 4: return None
    r = clean(im, name)
    if r is None: return None
    if DRY: cv2.imwrite(os.path.join(DRY, name + '.png'), apply(im, *r)); return name, ''
    ys, xs = np.where(im[..., 3] > 0); box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    h = hashlib.sha1()  # the manifest's version, as build_creature_art.py makes it
    for tier in ('1024', '256', '128'):
        q = os.path.join(ROOT, tier, name + '.webp')
        save(apply(cv2.imread(q, cv2.IMREAD_UNCHANGED), *r, box), q)
        if tier != '1024': h.update(open(q, 'rb').read())
    return name, h.hexdigest()[:8]

DRY = sys.argv[2] if sys.argv[1:2] == ['--dry'] else None

if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(2) as pool: done = [d for d in pool.imap(one, sorted(glob.glob(os.path.join(ROOT, '1024', '*.webp'))), 4) if d]
    if not DRY:
        MAN = os.path.join(ROOT, '..', '..', 'js', 'art_creatures.js'); man = open(MAN, encoding='utf8').read()
        for name, v in done:
            man, k = re.subn(r'("%s":\["[ap]",")[0-9a-f]{8}' % name, lambda m: m.group(1) + v, man)
            assert k == 1, name
        open(MAN, 'w', encoding='utf8', newline='\n').write(man)
    print(len(done), 'pictures cleaned')
