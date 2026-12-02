"""Comparison sheet for the v1.2 Wyrm candidates: columns chosen by --cols (default master | v1 Wyrm | E | F).

Rows: Ember and Frost at seeds 1111/2222/3333 (sprite mode), then a 64px row per element (seed 1111)
showing each image as the game would at 64px (shown at 64px and at 2x nearest-neighbour).
Needs Pillow (use ComfyUI's venv Python).

  python tools/art/wyrm_v1_2_sheet.py --runs "<Claude outputs>/mft-comfy-2026-12-02" --out <sheet.png>
"""
import argparse, os
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
MASTER = os.path.join(ROOT, 'assets', '_reference', 'wyrm_master', 'wyrm_master_v1_clean.png')
COLUMN = {'master': ('Wyrm master (ref)', None), 'v1': ('v1 Wyrm', 'wyrm_v1_sprite'),
          'e': ('E: master alone', 'wyrm_v1_2_e_sprite'), 'f': ('F: master + v1 ref', 'wyrm_v1_2_f_sprite'),
          'g': ('G: F + strong style & composition', 'wyrm_v1_2_g_sprite')}
COLS = []  # set from --cols
ELEMENTS, SEEDS = ['ember', 'frost'], [1111, 2222, 3333]
CELL, LABEL_W, HEAD, ROW64 = 300, 150, 34, 150
PLUM, CHECK = '#2A2238', '#e4e4ee'


def checker(w, h, s=12):
    im = Image.new('RGB', (w, h), 'white'); d = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2:
                d.rectangle([x, y, x + s - 1, y + s - 1], fill=CHECK)
    return im


def load(runs, col, el, seed):
    path = MASTER if col is None else os.path.join(runs, col, f'wyrm_{el}_s{seed}.png')
    return Image.open(path).convert('RGBA')


def fit(im, size, resample=Image.LANCZOS):
    im = im.copy(); im.thumbnail((size, size), resample); return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--runs', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--cols', default='master,v1,e,f', help=f"comma list of: {','.join(COLUMN)}")
    a = ap.parse_args()
    COLS[:] = [COLUMN[c] for c in a.cols.split(',')]
    rows = [(el, s) for el in ELEMENTS for s in SEEDS]
    W = LABEL_W + CELL * len(COLS)
    H = HEAD + CELL * len(rows) + HEAD + ROW64 * len(ELEMENTS)
    sheet = Image.new('RGB', (W, H), PLUM); d = ImageDraw.Draw(sheet)
    for i, (title, _) in enumerate(COLS):
        d.text((LABEL_W + i * CELL + 8, 10), title, fill='white')
    y = HEAD
    for el, seed in rows:
        d.text((8, y + CELL // 2 - 6), f'{el} s{seed}', fill='white')
        for i, (_, col) in enumerate(COLS):
            bg = checker(CELL - 4, CELL - 4); im = fit(load(a.runs, col, el, seed), CELL - 12)
            bg.paste(im, ((CELL - 4 - im.width) // 2, (CELL - 4 - im.height) // 2), im)
            sheet.paste(bg, (LABEL_W + i * CELL + 2, y + 2))
        y += CELL
    d.text((8, y + 10), 'In-game size: 64px (left) and the same 64px at 2x (right), seed 1111', fill='white')
    y += HEAD
    for el in ELEMENTS:
        d.text((8, y + ROW64 // 2 - 6), f'{el} @64px', fill='white')
        for i, (_, col) in enumerate(COLS):
            bg = checker(CELL - 4, ROW64 - 4)
            small = fit(load(a.runs, col, el, 1111), 64)
            big = small.resize((small.width * 2, small.height * 2), Image.NEAREST)
            bg.paste(small, (20, (ROW64 - 4 - small.height) // 2), small)
            bg.paste(big, (110, (ROW64 - 4 - big.height) // 2), big)
            sheet.paste(bg, (LABEL_W + i * CELL + 2, y + 2))
        y += ROW64
    sheet.save(a.out); print(a.out, sheet.size)


if __name__ == '__main__':
    main()
