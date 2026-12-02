"""Contact sheet for brief-009 runs: one row per run (monster), its seeds side by side on a
checkerboard, labelled "<code> <revision>", each seed under its image, plus a 64px row
underneath (the in-game size check).

  python tools/art/v2_contact_sheet.py <run folder> [<run folder> ...] [--out sheet.png]

One folder: the sheet goes into it as <code>_<revision>_sheet.png. A batch of 5: pass all 5
folders (rows in the order given) and --out.
"""
import argparse, json, os
from PIL import Image, ImageDraw

CELL, SMALL, PAD, HEAD, SEED_H = 300, 64, 6, 28, 22
ROW_H = HEAD + CELL + SEED_H + SMALL + 16
PLUM = '#2A2238'


def checker(w, h, s=12):
    im = Image.new('RGB', (w, h), '#ffffff')
    d = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2:
                d.rectangle([x, y, x + s - 1, y + s - 1], fill='#e4e4ec')
    return im


def label(m):
    if 'revision' in m:
        return f"{m['code']} {m['revision']}", m['code'] + '_' + m['revision']
    # Old template-built runs (brief 009 before brief 010).
    return f"{m['monster']} ({m.get('element', '')}, template prompt)", m['monster']


def draw_row(sheet, d, run, m, y0):
    d.text((8, y0 + 8), label(m)[0], fill='white')
    for i, info in enumerate(m['images']):
        im = Image.open(os.path.join(run, info['file'])).convert('RGBA')
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        x = i * CELL
        bg = checker(CELL - 2 * PAD, CELL - 2 * PAD)
        big = im.copy()
        big.thumbnail((CELL - 4 * PAD, CELL - 4 * PAD))
        bg.paste(big, ((bg.width - big.width) // 2, (bg.height - big.height) // 2), big)
        sheet.paste(bg, (x + PAD, y0 + HEAD))
        d.text((x + CELL // 2 - 24, y0 + HEAD + CELL - PAD + 6), f"seed {info['seed']}", fill='white')
        sm = im.copy()
        sm.thumbnail((SMALL, SMALL))
        sbg = checker(SMALL, SMALL, 8)
        sbg.paste(sm, ((SMALL - sm.width) // 2, (SMALL - sm.height) // 2), sm)
        sheet.paste(sbg, (x + (CELL - SMALL) // 2, y0 + HEAD + CELL + SEED_H))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('runs', nargs='+', help='run folders, each with manifest.json')
    ap.add_argument('--out')
    a = ap.parse_args()
    rows = [(r, json.load(open(os.path.join(r, 'manifest.json'), encoding='utf8'))) for r in a.runs]
    if len(rows) > 1 and not a.out:
        raise SystemExit('A batch sheet needs --out.')
    out = a.out or os.path.join(rows[0][0], label(rows[0][1])[1] + '_sheet.png')
    W = max(len(m['images']) for _, m in rows) * CELL
    sheet = Image.new('RGB', (W, ROW_H * len(rows)), PLUM)
    d = ImageDraw.Draw(sheet)
    for n, (run, m) in enumerate(rows):
        draw_row(sheet, d, run, m, n * ROW_H)
    sheet.save(out)
    print(out, sheet.size)


if __name__ == '__main__':
    main()
