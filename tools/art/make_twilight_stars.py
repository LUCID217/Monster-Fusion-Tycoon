"""Bake the twilight UI's star layers (UI direction C, 20 Dec 2026) into two small seamless tiles.

assets/ui/stars.webp   - 384 px tile: many soft dim stars, the still sky.
assets/ui/twinkle.webp - 384 px tile: a few brighter four-point sparkles; CSS fades this layer in and out (stepped).
Seeded, so a rebuild gives the same bytes. Run: python3 tools/art/make_twilight_stars.py
"""
import math, random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[2] / 'assets' / 'ui'
N = 384


def safe_composite(img, g, x, y):
    # Image.alpha_composite needs the box inside the image: paste through a crop.
    W, H = img.size
    gw, gh = g.size
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + gw), min(H, y + gh)
    if x0 >= x1 or y0 >= y1:
        return
    part = g.crop((x0 - x, y0 - y, x1 - x, y1 - y))
    base = img.crop((x0, y0, x1, y1))
    img.paste(Image.alpha_composite(base, part), (x0, y0))


def soft(img, x, y, r, a, tint):
    s = int(r * 4 + 4)
    g = Image.new('RGBA', (s * 2 + 1, s * 2 + 1), (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    for i in range(s, 0, -1):
        k = max(0.0, 1 - i / s) ** 2.4
        d.ellipse([s - i, s - i, s + i, s + i], fill=tint + (int(a * k),))
    d.ellipse([s - r, s - r, s + r, s + r], fill=(255, 255, 255, a))
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            safe_composite(img, g, int(x - s + ox), int(y - s + oy))


def sparkle(img, x, y, L, a, tint):
    """A four-point sparkle: two thin tapered rays and a glow."""
    s = int(L + 6)
    g = Image.new('RGBA', (s * 2 + 1, s * 2 + 1), (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    for (dx, dy) in ((1, 0), (0, 1)):
        for t in range(-int(L), int(L) + 1):
            k = (1 - abs(t) / L) ** 1.6
            w = 1.3 * k + .2
            cx, cy = s + dx * t, s + dy * t
            d.ellipse([cx - w, cy - w, cx + w, cy + w], fill=(255, 255, 255, int(a * k)))
    g = Image.alpha_composite(g.filter(ImageFilter.GaussianBlur(.6)), g)
    soft(g, s, s, 1.6, a, tint)
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            safe_composite(img, g, int(x - s + ox), int(y - s + oy))


def main():
    rnd = random.Random(20261220)
    tints = [(255, 236, 196), (214, 200, 255), (190, 225, 255), (255, 255, 255)]
    still = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    for _ in range(70):
        soft(still, rnd.uniform(0, N), rnd.uniform(0, N), rnd.choice([.6, .7, .9, 1.1]), rnd.randint(70, 170), rnd.choice(tints))
    twinkle = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    for _ in range(7):
        sparkle(twinkle, rnd.uniform(0, N), rnd.uniform(0, N), rnd.uniform(5, 9), rnd.randint(190, 240), rnd.choice(tints))
    for _ in range(10):
        soft(twinkle, rnd.uniform(0, N), rnd.uniform(0, N), 1.3, rnd.randint(170, 230), rnd.choice(tints))
    OUT.mkdir(parents=True, exist_ok=True)
    still.save(OUT / 'stars.webp', 'WEBP', lossless=True, method=6)
    twinkle.save(OUT / 'twinkle.webp', 'WEBP', lossless=True, method=6)
    for f in ('stars.webp', 'twinkle.webp'):
        print(f, (OUT / f).stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
