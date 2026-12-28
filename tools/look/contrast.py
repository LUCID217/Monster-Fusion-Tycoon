"""Contrast of every text tools/look/screens.mjs found.  python3 tools/look/contrast.py <out-dir> [--all]
The pixels behind the words are real (the .bare.png shot); the worst quarter of them counts (a box is a little bigger than its words). 4.5:1, or 3:1 for large text
(24 px, or 18.66 px bold)."""
import json, re, sys
import numpy as np
from PIL import Image
def lum(c):
    c = np.asarray(c, float) / 255
    return np.where(c <= .03928, c / 12.92, ((c + .055) / 1.055) ** 2.4) @ np.array([.2126, .7152, .0722])
d = sys.argv[1]; J = json.load(open(d + '/text.json')); K = J['K']; bad = n = 0
for name, texts in J['notes'].items():
    im = np.asarray(Image.open(f'{d}/{name}.bare.png').convert('RGB')); low = {}
    for t in texts:
        v = [float(x) for x in re.findall(r'[\d.]+', t['c'])]
        c = np.array(v[:3]) * (255 if t['c'].startswith('color(') else 1); a = v[3] if len(v) > 3 else 1
        x, y, w, h = (int(q * K) for q in (t['x'], t['y'], t['w'], t['h']))
        box = im[y:y + h, x:x + w].reshape(-1, 3)[::3]
        if not len(box): continue
        ink = c * a + box * (1 - a); p, q = lum(ink), lum(box)
        r = float(np.percentile((np.maximum(p, q) + .05) / (np.minimum(p, q) + .05), 25)); n += 1
        if r < (3 if t['px'] >= 24 or (t['px'] >= 18.66 and t['wt'] >= 700) else 4.5): low[f"{t['t']!r}<{t['k'][:18]}>"] = round(r, 1); bad += 1
    grey = np.asarray(Image.open(f'{d}/{name}.png').convert('L')).mean() / 2.55
    if low or '--all' in sys.argv: print(f'{name:20} light {grey:3.0f}  {low or ""}')
print(f'{n} texts on {len(J["notes"])} screens, {bad} under the line')
