"""Rebuild _final_art/creatures/gallery.png: every approved creature, grouped by body, with its
code under it and a 64px row. Run it every time something is added to _final_art (brief 013).

  python tools/art/build_final_gallery.py

Reads _final_art/creatures/<body>/<code>.png (the outlined files; *_raw.png are skipped).
Needs Pillow: run it with ComfyUI's venv Python.
"""
import os, sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from v2_contact_sheet import checker, PLUM  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CREATURES = os.path.join(ROOT, '_final_art', 'creatures')
BODIES = ['avian', 'beast', 'pouncer', 'crawler', 'construct', 'hybrid']  # brief 009 order; others after
CELL, SMALL, PAD, HEAD, LAB, PER_ROW = 220, 64, 6, 26, 20, 7


def fit(im, box):
    bbox = im.getbbox()
    im = (im.crop(bbox) if bbox else im).copy()
    im.thumbnail((box, box))
    return im


CLASSES = ['brute', 'guardian', 'tender', 'seer', 'trickster']
ORDER = ['baby', 'kid', 'ember', 'stone', 'frost', 'tide', 'grove']


def brief_order(filename):
    """Brief 009 order within a body: by class, then baby, kid, then the teens by element."""
    parts = os.path.splitext(filename)[0].split('_')
    cls = next((CLASSES.index(p) for p in parts if p in CLASSES), len(CLASSES))
    stage = next((ORDER.index(p) for p in parts if p in ORDER), len(ORDER))
    return (cls, stage, filename)


def collect():
    groups = []
    if not os.path.isdir(CREATURES):
        return groups
    found = sorted(d for d in os.listdir(CREATURES) if os.path.isdir(os.path.join(CREATURES, d)))
    for body in [b for b in BODIES if b in found] + [b for b in found if b not in BODIES]:
        files = sorted((f for f in os.listdir(os.path.join(CREATURES, body))
                        if f.endswith('.png') and not f.endswith('_raw.png') and '_prev_' not in f),  # brief 030 backups skipped key=brief_order)
        if files:
            groups.append((body, [os.path.join(CREATURES, body, f) for f in files]))
    return groups


def main():
    groups = collect()
    row_h = CELL + LAB + SMALL + 14
    lines = [(body, files[i:i + PER_ROW]) for body, files in groups for i in range(0, len(files), PER_ROW)]
    W = PER_ROW * CELL
    H = 34 + sum(HEAD for body, _ in groups) + row_h * len(lines) or 60
    sheet = Image.new('RGB', (W, max(H, 60)), PLUM)
    d = ImageDraw.Draw(sheet)
    total = sum(len(f) for _, f in groups)
    d.text((8, 10), f'MFT final art: {total} approved creature{"s" if total != 1 else ""}', fill='white')
    y, last_body = 34, None
    for body, files in lines:
        if body != last_body:
            n = len(dict(groups)[body])
            d.text((8, y + 6), f'{body.capitalize()} ({n})', fill='white')
            y += HEAD
            last_body = body
        for c, path in enumerate(files):
            im = Image.open(path).convert('RGBA')
            x = c * CELL
            bg = checker(CELL - 2 * PAD, CELL - 2 * PAD)
            big = fit(im, CELL - 4 * PAD)
            bg.paste(big, ((bg.width - big.width) // 2, (bg.height - big.height) // 2), big)
            sheet.paste(bg, (x + PAD, y))
            code = os.path.splitext(os.path.basename(path))[0]
            d.text((x + PAD + 2, y + CELL - PAD + 4), code, fill='white')
            sm = fit(im, SMALL)
            sbg = checker(SMALL, SMALL, 8)
            sbg.paste(sm, ((SMALL - sm.width) // 2, (SMALL - sm.height) // 2), sm)
            sheet.paste(sbg, (x + (CELL - SMALL) // 2, y + CELL + LAB - 4))
        y += row_h
    out = os.path.join(CREATURES, 'gallery.png')
    os.makedirs(CREATURES, exist_ok=True)
    sheet.save(out)
    print(out, sheet.size)


if __name__ == '__main__':
    main()
