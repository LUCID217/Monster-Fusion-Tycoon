"""Brief 011 test: outline existing run images at several thicknesses, on one comparison sheet.

  python tools/art/outline_compare.py output/monster-fusion/brief009/avian_brute_baby_r03 \
      --seeds 2222,3333 --px 10,14,18

One row per seed: the raw cut-out, then each thickness, each with its 64px version underneath.
Writes the outlined PNGs and the sheet to output/monster-fusion/brief011/<run name>/.
Reads the run's images only; nothing in the run folder or `_prompts/` changes.
Needs Pillow, numpy and scipy: run it with ComfyUI's venv Python.
"""
import argparse, json, os, sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from outline import add_outline  # noqa: E402
from v2_contact_sheet import checker, PLUM  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CELL, SMALL, PAD, HEAD, LAB = 300, 64, 6, 28, 22
ROW_H = LAB + CELL + 10 + SMALL + 16


def fit(im, box):
    bbox = im.getbbox()
    im = im.crop(bbox) if bbox else im
    im = im.copy()
    im.thumbnail((box, box))
    return im


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('run')
    ap.add_argument('--seeds', required=True)
    ap.add_argument('--px', default='10,14,18')
    ap.add_argument('--colour', default='#2A2238')
    a = ap.parse_args()
    seeds = [int(s) for s in a.seeds.split(',')]
    pxs = [float(p) for p in a.px.split(',')]
    m = json.load(open(os.path.join(a.run, 'manifest.json'), encoding='utf8'))
    by_seed = {i['seed']: i for i in m['images']}
    name = os.path.basename(os.path.normpath(a.run))
    out = os.path.join(ROOT, 'output', 'monster-fusion', 'brief011', name)
    os.makedirs(out, exist_ok=True)

    cols = ['raw (no outline)'] + [f'{p:g}px' for p in pxs]
    sheet = Image.new('RGB', (len(cols) * CELL, HEAD + ROW_H * len(seeds)), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), f"{m.get('code', name)} {m.get('revision', '')}: code outline {a.colour}, px on the 1024 image",
           fill='white')
    record = {'source_run': os.path.relpath(a.run, ROOT).replace(os.sep, '/'), 'colour': a.colour,
              'px': pxs, 'method': 'disc dilation of alpha>=128 (exact distance), 1px anti-aliased edge, '
                                   'figure composited on top unchanged', 'images': []}
    for r, seed in enumerate(seeds):
        raw = Image.open(os.path.join(a.run, by_seed[seed]['file'])).convert('RGBA')
        versions = [raw]
        for p in pxs:
            o = add_outline(raw, p, a.colour)
            fn = f'{name}_s{seed}_outline{p:g}.png'
            o.save(os.path.join(out, fn))
            record['images'].append({'seed': seed, 'px': p, 'file': fn})
            versions.append(o)
        y0 = HEAD + r * ROW_H
        for c, (label, im) in enumerate(zip(cols, versions)):
            x = c * CELL
            d.text((x + PAD + 2, y0 + 4), f'seed {seed}  {label}', fill='white')
            bg = checker(CELL - 2 * PAD, CELL - 2 * PAD)
            big = fit(im, CELL - 4 * PAD)
            bg.paste(big, ((bg.width - big.width) // 2, (bg.height - big.height) // 2), big)
            sheet.paste(bg, (x + PAD, y0 + LAB))
            sm = fit(im, SMALL)
            sbg = checker(SMALL, SMALL, 8)
            sbg.paste(sm, ((SMALL - sm.width) // 2, (SMALL - sm.height) // 2), sm)
            sheet.paste(sbg, (x + (CELL - SMALL) // 2, y0 + LAB + CELL + 4))
    sheet_path = os.path.join(out, f'{name}_outline_compare.png')
    sheet.save(sheet_path)
    with open(os.path.join(out, 'outline_test.json'), 'w', encoding='utf8') as f:
        json.dump(record, f, indent=1)
    print(sheet_path, sheet.size)


if __name__ == '__main__':
    main()
