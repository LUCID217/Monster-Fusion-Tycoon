"""Contact sheet for brief-009 runs: one row per run (monster), its seeds side by side on a
checkerboard, labelled "<code> <revision>", each seed under its image, plus a 64px row
underneath (the in-game size check).

  python tools/art/v2_contact_sheet.py <run folder> [<run folder> ...] [--out sheet.png]

One folder: the sheet goes into it as <code>_<revision>_sheet.png. A batch of 5: pass all 5
folders (rows in the order given) and --out.
"""
import argparse, json, os, sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))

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


def draw_row(sheet, d, run, m, y0, title=None, images=None, cell_label=None):
    d.text((8, y0 + 8), title or label(m)[0], fill='white')
    for i, info in enumerate(images if images is not None else m['images']):
        im = info['image'] if 'image' in info else Image.open(os.path.join(run, info['file'])).convert('RGBA')
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        x = i * CELL
        bg = checker(CELL - 2 * PAD, CELL - 2 * PAD)
        big = im.copy()
        big.thumbnail((CELL - 4 * PAD, CELL - 4 * PAD))
        bg.paste(big, ((bg.width - big.width) // 2, (bg.height - big.height) // 2), big)
        sheet.paste(bg, (x + PAD, y0 + HEAD))
        d.text((x + CELL // 2 - 24, y0 + HEAD + CELL - PAD + 6), cell_label(info) if cell_label else f"seed {info['seed']}", fill='white')
        sm = im.copy()
        sm.thumbnail((SMALL, SMALL))
        sbg = checker(SMALL, SMALL, 8)
        sbg.paste(sm, ((SMALL - sm.width) // 2, (SMALL - sm.height) // 2), sm)
        sheet.paste(sbg, (x + (CELL - SMALL) // 2, y0 + HEAD + CELL + SEED_H))


def style_rows(run, m):
    """Brief 013: the design pick (as shown on the design sheet) next to the style result."""
    sp = m['style_pass']
    pick = Image.open(os.path.join(ROOT, sp['design_run'], sp['design_file'])).convert('RGBA')
    cells = final_ref_cells(m) + [{'image': pick, 'seed': sp['pick'], 'lab': f"design seed {sp['pick']}"}]
    cells += [dict(res, lab=f"style s{res['seed']} d{res['denoise']:g}") for res in m['images']]
    return [(f"{label(m)[0]} style pass (pick {sp['pick']})", cells, lambda info: info['lab'])]


def img2img_rows(run, m):
    """Brief 012: the outlined init image first, then one row per denoise value."""
    from outline import add_outline
    i2i, o = m['img2img'], m['outline']
    src = Image.open(os.path.join(ROOT, i2i['init_image'])).convert('RGBA')
    init = add_outline(src, o['px'], o['colour']) if o.get('enabled') else src
    code = label(m)[0]
    rows = [(f"{code}  init: {os.path.basename(i2i['init_image'])}" + (' (outline added)' if o.get('enabled') else ''),
             [{'image': init, 'seed': None}], lambda info: 'init image')]
    for den in i2i['denoise']:
        imgs = [i for i in m['images'] if abs(i['denoise'] - den) < 1e-9]
        rows.append((f'{code}  denoise {den:g}', imgs, None))
    return rows


def single_row(run, m):
    """Batch of img2img runs (e.g. kids from babies): one row each, the outlined init first,
    then every result in denoise order, then seed order."""
    from outline import add_outline
    i2i, o = m['img2img'], m['outline']
    src = Image.open(os.path.join(ROOT, i2i['init_image'])).convert('RGBA')
    init = add_outline(src, o['px'], o['colour']) if o.get('enabled') else src
    cells = [{'image': init, 'seed': None, 'lab': 'init (outlined)'}]
    cells += [dict(i, lab=f"d{i['denoise']:g} s{i['seed']}")
              for i in sorted(m['images'], key=lambda i: (i['denoise'], i['seed']))]
    return [(f"{label(m)[0]}  from {os.path.basename(i2i['init_image'])}", cells, lambda info: info['lab'])]


def with_final_ref(m):
    """A design run whose IP-Adapter ref is an approved _final_art image (e.g. a kid from its baby)
    starts its row with that final, outlined image for comparison."""
    return final_ref_cells(m) + m['images']


def final_ref_cells(m):
    cells = []
    for ref in m.get('ipadapter_ref_details', []):
        if ref.get('source') == '_final_art':
            final = os.path.join(ROOT, ref['path'].replace('_raw.png', '.png'))
            if os.path.isfile(final):
                code = os.path.splitext(os.path.basename(final))[0]
                cells.append({'image': Image.open(final).convert('RGBA'), 'seed': None, 'lab': f'{code} (final)'})
    return cells


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('runs', nargs='+', help='run folders, each with manifest.json')
    ap.add_argument('--out')
    a = ap.parse_args()
    rows = [(r, json.load(open(os.path.join(r, 'manifest.json'), encoding='utf8'))) for r in a.runs]
    if any('img2img' in m for _, m in rows):
        if len(rows) > 1 and not a.out:
            raise SystemExit('A sheet of several runs needs --out.')
        # Style passes: pick next to result. One img2img run: init, then a row per denoise.
        # Several img2img runs: one row per run (init, then every result).
        def rows_for(run, m):
            if m.get('pass') == 'style':
                return style_rows(run, m)
            return img2img_rows(run, m) if len(rows) == 1 else single_row(run, m)
        parts = [(run, m, p) for run, m in rows for p in rows_for(run, m)]
        out = a.out or os.path.join(rows[0][0], label(rows[0][1])[1] + '_sheet.png')
        sheet = Image.new('RGB', (max(len(p[1]) for _, _, p in parts) * CELL, ROW_H * len(parts)), PLUM)
        d = ImageDraw.Draw(sheet)
        for n, (run, m, (title, imgs, cl)) in enumerate(parts):
            draw_row(sheet, d, run, m, n * ROW_H, title, imgs, cl)
        sheet.save(out)
        print(out, sheet.size)
        return
    if len(rows) > 1 and not a.out:
        raise SystemExit('A batch sheet needs --out.')
    out = a.out or os.path.join(rows[0][0], label(rows[0][1])[1] + '_sheet.png')
    W = max(len(with_final_ref(m)) for _, m in rows) * CELL
    sheet = Image.new('RGB', (W, ROW_H * len(rows)), PLUM)
    d = ImageDraw.Draw(sheet)
    for n, (run, m) in enumerate(rows):
        draw_row(sheet, d, run, m, n * ROW_H, images=with_final_ref(m),
                 cell_label=lambda info: info.get('lab') or f"seed {info['seed']}")
    sheet.save(out)
    print(out, sheet.size)


if __name__ == '__main__':
    main()
