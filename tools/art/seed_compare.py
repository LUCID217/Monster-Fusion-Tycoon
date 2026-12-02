"""Side-by-side sheet of single seeds from different runs, all with the code outline.

  python tools/art/seed_compare.py output/monster-fusion/brief009/avian_brute_baby_r05:1111 \
      output/monster-fusion/brief009/avian_brute_baby_r06:1111 --out sheet.png

Runs that already have the outline on use their outlined image. Older runs get the outline
from configs/mft_style_v2.json applied here (the run folder is not changed). 64px row under each.
Needs Pillow, numpy and scipy: run it with ComfyUI's venv Python.
"""
import argparse, json, os, sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from outline import add_outline  # noqa: E402
from v2_contact_sheet import checker, PLUM  # noqa: E402
from outline_compare import fit, CELL, SMALL, PAD, HEAD, LAB  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('items', nargs='+', help='<run folder>:<seed>')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    o = json.load(open(os.path.join(ROOT, 'configs', 'mft_style_v2.json'), encoding='utf8'))['outline']
    sheet = Image.new('RGB', (len(a.items) * CELL, HEAD + LAB + CELL + 10 + SMALL + 16), PLUM)
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), f"code outline {o['px']:g}px {o['colour']} on every image", fill='white')
    for c, item in enumerate(a.items):
        run, seed = item.rsplit(':', 1)
        m = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
        info = next(i for i in m['images'] if i['seed'] == int(seed))
        im = Image.open(os.path.join(run, info['file'])).convert('RGBA')
        if not m.get('outline', {}).get('enabled'):
            im = add_outline(im, o['px'], o['colour'])
        x = c * CELL
        d.text((x + PAD + 2, HEAD + 4), f"{m.get('code', m.get('monster'))} {m.get('revision', '')}  seed {seed}",
               fill='white')
        bg = checker(CELL - 2 * PAD, CELL - 2 * PAD)
        big = fit(im, CELL - 4 * PAD)
        bg.paste(big, ((bg.width - big.width) // 2, (bg.height - big.height) // 2), big)
        sheet.paste(bg, (x + PAD, HEAD + LAB))
        sm = fit(im, SMALL)
        sbg = checker(SMALL, SMALL, 8)
        sbg.paste(sm, ((SMALL - sm.width) // 2, (SMALL - sm.height) // 2), sm)
        sheet.paste(sbg, (x + (CELL - SMALL) // 2, HEAD + LAB + CELL + 4))
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    sheet.save(a.out)
    print(a.out, sheet.size)


if __name__ == '__main__':
    main()
