"""The five element chests (Grok, 23 Dec 2026; masters 2048 px on white, kept in ets-manager/shots/mft-chests) -> one sprite row.
Usage: python tools/art/cut_chests.py --src <folder>   writes assets/ui/chests.webp (5 cells of 256 px: ember stone frost tide grove)"""
import os, sys
import cv2, numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
S, PAD = 256, 6


def cut(p):
    im = cv2.imread(p).astype(np.float32); mn, sat = im.min(2), im.max(2) - im.min(2)
    pale = ((mn >= 225) & (sat <= 14)).astype(np.uint8)
    n, lab = cv2.connectedComponents(pale, connectivity=4)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    bg = np.isin(lab, edge[edge > 0])
    a = np.where(bg, 0, 255).astype(np.uint8)
    a = cv2.GaussianBlur(cv2.erode(a, np.ones((5, 5), np.uint8)), (0, 0), 1.6)
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 20).astype(np.uint8)); a[lab != 1 + int(np.argmax(st[1:, 4]))] = 0
    ys, xs = np.where(a > 20); box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    out = Image.fromarray(np.dstack([im[:, :, ::-1], a]).astype(np.uint8), 'RGBA').crop(box)
    k = (S - 2 * PAD) / max(out.size)
    return out.resize((round(out.width * k), round(out.height * k)), Image.LANCZOS)


src = sys.argv[sys.argv.index('--src') + 1]
row = Image.new('RGBA', (S * 5, S), (0, 0, 0, 0))
for i, el in enumerate(('ember', 'stone', 'frost', 'tide', 'grove')):
    c = cut(os.path.join(src, f'chest_{el}.png')); row.alpha_composite(c, (i * S + (S - c.width) // 2, S - PAD - c.height))
row.save(os.path.join(ROOT, 'assets', 'ui', 'chests.webp'), quality=86, method=6)
print(os.path.getsize(os.path.join(ROOT, 'assets', 'ui', 'chests.webp')))
