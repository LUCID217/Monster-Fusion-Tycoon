"""Style redo sheet: per monster, the design pick, then every style pass it has had, oldest first.

  python tools/art/style_history_sheet.py <code> [<code> ...] --out sheet.png

For each code, reads every output/monster-fusion/brief009/<code>_rNN_style/ run. The first cell is
the design pick of the newest style run (outlined, as on the design sheet); then each style result,
labelled with its revision and denoise. 64px row underneath. Needs Pillow: ComfyUI's venv Python.
"""
import argparse, glob, json, os, sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from v2_contact_sheet import ROOT, ROW_H, CELL, PLUM, draw_row  # noqa: E402

RUNS = os.path.join(ROOT, 'output', 'monster-fusion', 'brief009')


def row(code):
    runs = sorted(glob.glob(os.path.join(RUNS, f'{code}_r[0-9][0-9]_style')))
    if not runs:
        raise SystemExit(f'No style runs for {code}.')
    ms = [(r, json.load(open(os.path.join(r, 'manifest.json'), encoding='utf8'))) for r in runs]
    sp = ms[-1][1]['style_pass']
    pick = Image.open(os.path.join(ROOT, sp['design_run'], sp['design_file'])).convert('RGBA')
    design_rev = os.path.basename(sp['design_run']).rsplit('_', 1)[-1]
    cells = [{'image': pick, 'lab': f"design {design_rev} s{sp['pick']}"}]
    for run, m in ms:
        for i in m['images']:
            cells.append({'image': Image.open(os.path.join(run, i['file'])).convert('RGBA'),
                          'lab': f"{m['revision']} style d{i['denoise']:g}"})
    return code, cells


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('codes', nargs='+')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    rows = [row(c) for c in a.codes]
    sheet = Image.new('RGB', (max(len(c) for _, c in rows) * CELL, ROW_H * len(rows)), PLUM)
    d = ImageDraw.Draw(sheet)
    for n, (code, cells) in enumerate(rows):
        draw_row(sheet, d, None, {}, n * ROW_H, f'{code}: design pick, then each style pass', cells,
                 lambda info: info['lab'])
    sheet.save(a.out)
    print(a.out, sheet.size)


if __name__ == '__main__':
    main()
