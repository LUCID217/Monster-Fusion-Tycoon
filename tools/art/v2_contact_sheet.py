"""Contact sheet for one brief-009 monster run: the seeds side by side on a checkerboard,
labelled, with a 64px row underneath (the in-game size check).

  python tools/art/v2_contact_sheet.py <run folder with manifest.json> [out.png]
"""
import json, os, sys
from PIL import Image, ImageDraw


def checker(w, h, s=12):
    im = Image.new('RGB', (w, h), '#ffffff')
    d = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2:
                d.rectangle([x, y, x + s - 1, y + s - 1], fill='#e4e4ec')
    return im


def main():
    run = sys.argv[1]
    m = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(run, f"{m['monster']}_sheet.png")
    cell, small, pad, head = 300, 64, 6, 28
    n = len(m['images'])
    W, H = n * cell, head + cell + 20 + small + 16
    sheet = Image.new('RGB', (W, H), '#2A2238')
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), f"{m['title']}  ({m['style']} candidate, {m['element']})", fill='white')
    for i, im_info in enumerate(m['images']):
        im = Image.open(os.path.join(run, im_info['file'])).convert('RGBA')
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        x = i * cell
        bg = checker(cell - 2 * pad, cell - 2 * pad)
        big = im.copy()
        big.thumbnail((cell - 4 * pad, cell - 4 * pad))
        bg.paste(big, ((bg.width - big.width) // 2, (bg.height - big.height) // 2), big)
        sheet.paste(bg, (x + pad, head))
        d.text((x + pad + 4, head + 4), f"seed {im_info['seed']}", fill='#2A2238')
        sm = im.copy()
        sm.thumbnail((small, small))
        sbg = checker(small, small, 8)
        sbg.paste(sm, ((small - sm.width) // 2, (small - sm.height) // 2), sm)
        sheet.paste(sbg, (x + (cell - small) // 2, head + cell + 10))
    sheet.save(out)
    print(out, sheet.size)


if __name__ == '__main__':
    main()
