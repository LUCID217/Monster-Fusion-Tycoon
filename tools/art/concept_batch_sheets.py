"""Contact sheets for a comfy_concept_batch.py batch (reads <batch>/manifest.json).

  sheet_<element>.png : rows = 5 types, columns = the 10 seeds (seed labels), one per element
  sheet_overview.png  : rows = 5 elements, columns = 5 types, seed 1 of the list only
Missing or failed images show as a labelled blank cell. Needs Pillow (use ComfyUI's venv Python).

  python tools/art/concept_batch_sheets.py --batch "<Claude outputs>/mft-concepts-2026-12-02"
"""
import argparse, json, os
from PIL import Image, ImageDraw, ImageFont

PLUM, CHECK = '#2A2238', '#e4e4ee'
CELL, LABEL_W, HEAD = 220, 120, 40


def font(size):
    for f in ('arial.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def checker(w, h, s=12):
    im = Image.new('RGB', (w, h), 'white'); d = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2:
                d.rectangle([x, y, x + s - 1, y + s - 1], fill=CHECK)
    return im


def cell(batch, m, el, typ, seed, f):
    bg = checker(CELL - 4, CELL - 4)
    e = m['images'].get(f'{typ}_{el}_s{seed}')
    if e and os.path.exists(os.path.join(batch, e['path'])):
        im = Image.open(os.path.join(batch, e['path'])).convert('RGBA')
        im.thumbnail((CELL - 12, CELL - 12), Image.LANCZOS)
        bg.paste(im, ((bg.width - im.width) // 2, (bg.height - im.height) // 2), im)
    else:
        ImageDraw.Draw(bg).text((10, bg.height // 2 - 8), 'FAILED' if f'{typ}_{el}_s{seed}' in m['failures'] else 'missing',
                                fill='#b00020', font=f)
    return bg


def grid(batch, m, title, rows, cols, pick, out):
    f, fb = font(16), font(22)
    W, H = LABEL_W + CELL * len(cols), HEAD * 2 + CELL * len(rows)
    sheet = Image.new('RGB', (W, H), PLUM); d = ImageDraw.Draw(sheet)
    d.text((10, 8), title, fill='white', font=fb)
    for i, c in enumerate(cols):
        d.text((LABEL_W + i * CELL + 8, HEAD + 10), str(c), fill='white', font=f)
    for j, r in enumerate(rows):
        y = HEAD * 2 + j * CELL
        d.text((8, y + CELL // 2 - 10), str(r), fill='white', font=f)
        for i, c in enumerate(cols):
            sheet.paste(cell(batch, m, *pick(r, c), f), (LABEL_W + i * CELL + 2, y + 2))
    sheet.save(out); print(out, sheet.size)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--batch', required=True)
    a = ap.parse_args()
    m = json.load(open(os.path.join(a.batch, 'manifest.json'), encoding='utf8'))
    styles = ', '.join(f"{t} {m['styles'][s]['style'].replace('mft_style_', '')}" for t, s in m['style_for_type'].items())
    for el in m['elements']:
        grid(a.batch, m, f"{m['batch']} | {el} | {m['mode']} mode | {styles}", m['types'],
             [f's{s}' for s in m['seeds']], lambda typ, s, el=el: (el, typ, int(s[1:])),
             os.path.join(a.batch, f'sheet_{el}.png'))
    s1 = m['seeds'][0]
    grid(a.batch, m, f"{m['batch']} | overview, seed {s1} | {styles}", m['elements'], m['types'],
         lambda el, typ: (el, typ, s1), os.path.join(a.batch, 'sheet_overview.png'))


if __name__ == '__main__':
    main()
