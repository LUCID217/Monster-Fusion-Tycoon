#!/usr/bin/env python3
"""Journal look (UI pass, 17 Dec 2026): subset the two OFL fonts, paint the two texture tiles and cut out the three
currency icons.

  python3 tools/ui/build_journal_assets.py <AlegreyaSC-ExtraBold.ttf> <Alegreya[wght].ttf>

Writes assets/fonts/journal-display.woff2 (Alegreya SC ExtraBold), assets/fonts/journal-body.woff2 (Alegreya, variable
weight), assets/fonts/glyphs.json (the code points each subset covers; tests/run.mjs checks every UI character against
it), assets/ui/parchment.webp + assets/ui/leather.webp (seamless tiles) and assets/ui/{coin,essence,relic}-{48,96}.webp
(from the Grok masters in assets/_reference/ui/). Re-run after adding new symbols to UI strings.
Needs fonttools + brotli, Pillow + numpy + scipy.
"""
import json, sys, unicodedata
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
SKIP = {'art_creatures.js', 'art_assets.js', 'devkit.js'}


def wanted():
    chars = set(chr(c) for c in range(0x20, 0x7f))
    chars |= set('–—‘’“”…·×→←−•✓°½€£éèêáàäöüñçÉ')
    for f in [ROOT / 'index.html', *sorted((ROOT / 'js').glob('*.js'))]:
        if f.name in SKIP:
            continue
        for ch in f.read_text('utf8'):
            o = ord(ch)
            if o < 0x20 or o in (0xfe0f, 0x200d):
                continue
            if unicodedata.category(ch) == 'So' or o >= 0x1f000 or 0x2600 <= o <= 0x27bf or 0x2b00 <= o <= 0x2bff:
                continue  # emoji and pictographs: the system emoji font draws them
            chars.add(ch)
    return chars


def make(src, out, chars):
    font = TTFont(src)
    have = set(font.getBestCmap())
    uni = sorted(ord(c) for c in chars if ord(c) in have)
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['kern', 'liga', 'tnum', 'lnum', 'pnum']
    opts.notdef_outline = True
    s = subset.Subsetter(opts)
    s.populate(unicodes=uni)
    s.subset(font)
    font.flavor = 'woff2'
    font.save(out)
    missing = ''.join(sorted(c for c in chars if ord(c) not in have))
    print(f'{out.name}: {len(uni)} glyphs, {out.stat().st_size // 1024} KiB; not in the font: {missing!r}')
    return uni


def tile(size, seed, base, dark, fibres, out, q):
    rng = np.random.default_rng(seed)

    def smooth(scale):  # seamless low-frequency noise: a random field blurred in the frequency domain (wraps)
        f = np.fft.fft2(rng.standard_normal((size, size)))
        ky, kx = np.meshgrid(np.fft.fftfreq(size), np.fft.fftfreq(size), indexing='ij')
        f *= np.exp(-(kx ** 2 + ky ** 2) * (size / scale) ** 2)
        n = np.real(np.fft.ifft2(f))
        return (n - n.mean()) / (n.std() + 1e-9)

    n = 0.55 * smooth(3) + 0.3 * smooth(10) + 0.15 * rng.standard_normal((size, size))
    if fibres:  # faint paper fibres
        n += 0.5 * smooth(60) * (np.abs(np.sin(np.arange(size) * 0.9))[:, None] > 0.97)
    t = np.clip(0.5 + n * 0.16, 0, 1)[..., None]
    img = np.array(base) * (1 - t) + np.array(dark) * t
    Image.fromarray(np.clip(img, 0, 255).astype('uint8')).save(out, 'WEBP', quality=q, method=6)
    print(f'{out.name}: {out.stat().st_size // 1024} KiB')


def icon(master, name, ui, boost=1.0, bright=1.0, color=1.0, warm=None):
    """Cut a currency master out of its white background: only white joined to the border goes clear, so interior
    highlights stay; the biggest shape is kept and cropped tight, which leaves the corner watermark behind."""
    a = np.asarray(Image.open(master).convert('RGB')).astype(np.int16)
    white = (a.min(axis=2) > 222) & (a.max(axis=2) - a.min(axis=2) < 24)
    lab, _ = ndimage.label(white)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = ndimage.binary_opening(np.isin(lab, list(edge)), iterations=2)
    fg = ndimage.binary_opening(~bg, iterations=6)
    lab2, n = ndimage.label(fg)
    if n > 1:
        sizes = ndimage.sum(fg, lab2, range(1, n + 1))
        fg = lab2 == (1 + int(np.argmax(sizes)))
    alpha = np.clip(ndimage.gaussian_filter(fg.astype(np.float32), 1.6), 0, 1)
    ys, xs = np.where(alpha > .05)
    pad = 12
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad, a.shape[1]), min(ys.max() + pad, a.shape[0]))
    rgba = Image.fromarray(np.dstack([a.astype(np.uint8), (alpha * 255).astype(np.uint8)]), 'RGBA').crop(box)
    w, h = rgba.size
    side = max(w, h)
    sq = Image.new('RGBA', (side, side))
    sq.paste(rgba, ((side - w) // 2, (side - h) // 2))
    if boost != 1.0 or bright != 1.0 or color != 1.0:  # a little contrast so the detail holds at 24-32 px
        rgb = ImageEnhance.Contrast(sq.convert('RGB')).enhance(boost)
        # Twilight (20 Dec 2026): the relic's grey stone read dull on the dusk glass next to the gold coin and the
        # glowing essence, so it is lifted and warmed (bright, color) without new art.
        rgb = ImageEnhance.Color(ImageEnhance.Brightness(rgb).enhance(bright)).enhance(color)
        if warm:  # a warm sandstone cast (r, g, b gains) so it sits in the coin's gold family
            rgb = Image.fromarray(np.clip(np.asarray(rgb).astype(np.float32) * np.array(warm), 0, 255).astype(np.uint8), 'RGB')
        rgb.putalpha(sq.getchannel('A'))
        sq = rgb
    for px in (48, 96):
        out = ui / f'{name}-{px}.webp'
        small = sq.resize((px, px), Image.LANCZOS)
        if px == 48:
            small = ImageEnhance.Sharpness(small).enhance(1.4)
        small.save(out, 'WEBP', quality=82, method=6)
        print(f'{out.name}: {out.stat().st_size} B')


if __name__ == '__main__':
    fonts, ui, ref = ROOT / 'assets' / 'fonts', ROOT / 'assets' / 'ui', ROOT / 'assets' / '_reference' / 'ui'
    fonts.mkdir(parents=True, exist_ok=True)
    ui.mkdir(parents=True, exist_ok=True)
    chars = wanted()
    d = make(sys.argv[1], fonts / 'journal-display.woff2', chars)
    b = make(sys.argv[2], fonts / 'journal-body.woff2', chars)
    (fonts / 'glyphs.json').write_text(json.dumps({'display': d, 'body': b}))
    icon(ref / 'coin-master.jpg', 'coin', ui, boost=1.18)
    icon(ref / 'essence-master.jpg', 'essence', ui)
    icon(ref / 'relic-master.jpg', 'relic', ui, boost=1.15, bright=1.42, color=1.15, warm=(1.02, 1.0, 1.06))
    tile(256, 7, (246, 233, 204), (214, 190, 146), True, ui / 'parchment.webp', 55)
    tile(128, 11, (112, 70, 42), (74, 44, 26), False, ui / 'leather.webp', 50)
