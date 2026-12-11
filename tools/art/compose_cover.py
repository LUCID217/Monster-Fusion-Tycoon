"""Monster Fusion Tycoon store/site cover (brief 094).

Lays a ComfyUI trio cut-out (the outlined <name>.png from a comfy_style_v2.py run, transparent
background) onto the cover background with the wordmark across the top. 16:10, 1600x1000.

  python tools/art/compose_cover.py <run_png> [<run_png> ...] --out-dir <folder>

Writes <folder>/<name>_cover.jpg for each input and <folder>/cover_sheet.jpg (numbered, 2 across).
Needs Pillow and numpy only (ComfyUI's venv Python has both).
"""
import argparse, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORDMARK = os.path.join(ROOT, 'assets', '_reference', 'marketing', 'mft_wordmark.png')
W, H = 1600, 1000
TOP, BOT = (42, 22, 96), (16, 84, 88)                        # deep purple to teal
GLOWS = [(0.22, (255, 120, 40)), (0.5, (90, 210, 90)), (0.78, (120, 200, 255))]  # ember, grove, frost
BORDER = (110, 214, 60, 255)


def background():
    y = np.linspace(0, 1, H)[:, None, None]
    g = (np.array(TOP) * (1 - y) + np.array(BOT) * y) * np.ones((1, W, 1))
    yy, xx = np.mgrid[0:H, 0:W]
    vignette = 1 - 0.35 * (((xx - W / 2) / (W * .75)) ** 2 + ((yy - H * .55) / (H * .8)) ** 2)
    c = Image.fromarray(np.clip(g * vignette[..., None], 0, 255).astype(np.uint8)).convert('RGBA')
    for fx, col in GLOWS:
        layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        cx, cy, r = W * fx, 780, 300
        ImageDraw.Draw(layer).ellipse((cx - r, cy - r, cx + r, cy + r), fill=col + (120,))
        c.alpha_composite(layer.filter(ImageFilter.GaussianBlur(r * .45)))
    rng = np.random.default_rng(7)
    dots = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(dots)
    for _ in range(70):
        x, yv, r = rng.uniform(0, W), rng.uniform(0, H), rng.uniform(1.5, 5)
        d.ellipse((x - r, yv - r, x + r, yv + r), fill=(255, 240, 200, int(rng.uniform(60, 190))))
    c.alpha_composite(dots.filter(ImageFilter.GaussianBlur(1)))
    return c


def add_wordmark(c):
    wm = Image.open(WORDMARK).convert('RGBA')
    ImageDraw.Draw(wm).rounded_rectangle((9, 9, wm.width - 10, wm.height - 10), radius=36, outline=BORDER, width=7)
    w = int(W * .86)
    wm = wm.resize((w, int(wm.height * w / wm.width)), Image.LANCZOS)
    x, y = (W - wm.width) // 2, 165 - wm.height // 2
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    a = Image.new('L', (W, H), 0)
    a.paste(wm.getchannel('A').point(lambda v: int(v * .55)), (x + 6, y + 14))
    shadow.putalpha(a)
    c.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)))
    c.alpha_composite(wm, (x, y))


def add_trio(c, path):
    m = Image.open(path).convert('RGBA')
    m = m.crop(m.getbbox())
    s = min(1480 / m.width, 660 / m.height)
    m = m.resize((int(m.width * s), int(m.height * s)), Image.LANCZOS)
    x, base = (W - m.width) // 2, 975
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse((x + 40, base - 26, x + m.width - 40, base + 18), fill=(10, 0, 30, 150))
    c.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(16)))
    c.alpha_composite(m, (x, base - m.height))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('inputs', nargs='+')
    ap.add_argument('--out-dir', required=True)
    a = ap.parse_args()
    os.makedirs(a.out_dir, exist_ok=True)
    outs = []
    for p in a.inputs:
        c = background()
        add_wordmark(c)
        add_trio(c, p)
        name = os.path.splitext(os.path.basename(p))[0]
        dst = os.path.join(a.out_dir, name + '_cover.jpg')
        c.convert('RGB').save(dst, quality=90)
        outs.append((name, dst))
        print(dst)
    tw, th = 640, 400
    rows = (len(outs) + 1) // 2
    sheet = Image.new('RGB', (2 * tw + 30, rows * (th + 40) + 10), (20, 20, 24))
    d = ImageDraw.Draw(sheet)
    for i, (name, dst) in enumerate(outs):
        x, y = 10 + (i % 2) * (tw + 10), 10 + (i // 2) * (th + 40)
        sheet.paste(Image.open(dst).resize((tw, th), Image.LANCZOS), (x, y))
        d.text((x, y + th + 8), f'{i + 1}  {name}', fill='white')
    sheet.save(os.path.join(a.out_dir, 'cover_sheet.jpg'), quality=85)
    print(os.path.join(a.out_dir, 'cover_sheet.jpg'))


if __name__ == '__main__':
    main()
