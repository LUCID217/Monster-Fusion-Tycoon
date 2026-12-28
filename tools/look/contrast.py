"""Look test: contrast of the text the shots recorded, measured on the real pixels around each word.
python3 tools/look/contrast.py <shots-dir> [look ...]   Lists every text under 4.5:1 (large text, 24 px or 18.66 px bold: 3:1)."""
import json, re, sys
import numpy as np
from PIL import Image
def lum(c):
    c = np.asarray(c, float) / 255
    c = np.where(c <= .03928, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return c @ np.array([.2126, .7152, .0722])
d, K = sys.argv[1], 2.5
for look in sys.argv[2:] or ['today', 'a', 'b']:
    for name, texts in json.load(open(f'{d}/text-{look}.json')).items():
        im = np.asarray(Image.open(f'{d}/{name}-{look}.png').convert('RGB'))
        low, body = [], []
        for t in texts:
            c = [float(x) for x in re.findall(r'[\d.]+', t['c'])][:3]
            x0, y0, x1, y1 = (int(v * K) for v in (t['x'] - 1, t['y'], t['x'] + t['w'] + 1, t['y'] + t['h']))
            x0, y0 = max(x0, 0), max(y0, 0); box = im[y0:y1, x0:x1]
            edge = np.concatenate([box[0], box[-1], box[:, 0], box[:, -1]])
            a, b = lum(c), lum(edge)
            r = float(np.percentile((np.maximum(a, b) + .05) / (np.minimum(a, b) + .05), 10))  # the worst tenth, not the average
            big = t['px'] >= 24 or (t['px'] >= 18.66 and t['wt'] >= 700)
            if not big: body.append(r)
            if r < (3 if big else 4.5): low.append(f"{t['t']!r} {r:.1f}")
        g = np.asarray(Image.open(f'{d}/{name}-{look}.png').convert('L'))
        print(f"{look:6}{name:9} brightness {g.mean() / 2.55:4.0f}  lowest body text {min(body):.1f}  under the line: {', '.join(low) or 'none'}")
