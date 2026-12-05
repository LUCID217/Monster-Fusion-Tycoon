"""Brief 015 section 4: colour-swap a finished Ember creature to the other four elements.

Takes the Ember cut-out WITHOUT outline (<code>_raw.png), remaps the warm hues (red-orange to
yellow-orange, about 0-45 degrees) onto each element's light / mid / dark palette, and leaves
everything else alone: whites, greys, blacks, eyes that aren't warm and the background alpha.
Lightness steps are kept: a pixel's luminance is placed on Ember's own dark -> mid -> light ramp
and the same position is read off the element's ramp. Then the 14px #2A2238 code outline is
added again (tools/art/outline.py).

  python tools/art/colour_swap.py <ember_raw.png> <out_dir> <name_pattern> [--elements stone,frost]
      name_pattern contains {element}, e.g. avian_brute_baby_{element}
  writes <out_dir>/<name>.png (outlined) and <name>_raw.png

Needs Pillow, numpy and scipy: run it with ComfyUI's venv Python.
"""
import argparse, os, sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from outline import add_outline  # noqa: E402

PALETTES = {  # light / mid / dark, brief 009 "Element palettes"
    'ember': ('#FFB36B', '#F2673A', '#A8322A'),
    'stone': ('#D9C7A7', '#A88B62', '#6B5640'),
    'frost': ('#E6F6FF', '#9FD4F2', '#4E8FC7'),
    'tide': ('#7FE0D8', '#2BA6B5', '#19607A'),
    'grove': ('#B8E07A', '#6BB34A', '#2F6E3A'),
}
OTHERS = ('stone', 'frost', 'tide', 'grove')
OUTLINE_PX, OUTLINE_COLOUR = 14, '#2A2238'

# Warm-hue mask (degrees). Full weight from HUE_LO to HUE_HI, fading to 0 over FEATHER beyond.
HUE_LO, HUE_HI, FEATHER = -12.0, 42.0, 8.0
SAT_LO, SAT_HI = 0.18, 0.38   # below SAT_LO = white/grey/black, untouched; full weight from SAT_HI
VAL_MIN = 0.12                # very dark pixels (pupils, inner lines) are left alone


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)


def luma(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def hsv(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    safe = np.where(d == 0, 1, d)
    h = np.where(mx == r, ((g - b) / safe) % 6, np.where(mx == g, (b - r) / safe + 2, (r - g) / safe + 4)) * 60.0
    h = np.where(d == 0, 0, h)
    h = np.where(h > 180, h - 360, h)  # -180..180, so reds just below 0 sit next to orange
    s = np.where(mx == 0, 0, d / np.where(mx == 0, 1, mx))
    return h, s, mx


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def warm_mask(rgb):
    h, s, v = hsv(rgb)
    hue_w = smooth(h, HUE_LO - FEATHER, HUE_LO) * (1 - smooth(h, HUE_HI, HUE_HI + FEATHER))
    return hue_w * smooth(s, SAT_LO, SAT_HI) * smooth(v, VAL_MIN, VAL_MIN + 0.1)


def ramp(y, src, dst):
    """Piecewise-linear: luminance y on the src (dark, mid, light) ramp -> colour on dst ramp.
    Beyond dark it runs toward black, beyond light toward white, so shading steps survive."""
    sd, sm, sl = (luma(hexrgb(c)) for c in (src[2], src[1], src[0]))
    dd, dm, dl = (hexrgb(c) for c in (dst[2], dst[1], dst[0]))
    y = y[..., None]
    black, white = np.zeros(3, np.float32), np.ones(3, np.float32)
    below = black + (dd - black) * np.clip(y / sd, 0, 1)
    lo = dd + (dm - dd) * np.clip((y - sd) / (sm - sd), 0, 1)
    hi = dm + (dl - dm) * np.clip((y - sm) / (sl - sm), 0, 1)
    above = dl + (white - dl) * np.clip((y - sl) / (1 - sl), 0, 1)
    return np.where(y < sd, below, np.where(y < sm, lo, np.where(y < sl, hi, above)))


def swap(im, element):
    """Return the RGBA image with warm hues moved to `element`'s palette (no outline)."""
    arr = np.asarray(im.convert('RGBA')).astype(np.float32) / 255.0
    rgb, a = arr[..., :3], arr[..., 3:]
    w = warm_mask(rgb)[..., None]
    target = ramp(luma(rgb), PALETTES['ember'], PALETTES[element])
    out = rgb * (1 - w) + target * w
    return Image.fromarray(np.round(np.clip(np.dstack([out, a[..., 0]]), 0, 1) * 255).astype(np.uint8), 'RGBA')


def orange_fraction(im):
    """Share of figure pixels that still read as orange / red-orange (hue 10-35, sat > 0.45)."""
    arr = np.asarray(im.convert('RGBA')).astype(np.float32) / 255.0
    fig = arr[..., 3] > 0.5
    if not fig.any():
        return 0.0
    h, s, v = hsv(arr[..., :3])
    hit = (h >= 10) & (h <= 35) & (s > 0.45) & (v > 0.2) & fig
    return float(hit.sum() / fig.sum())


def swap_file(src, out_dir, pattern, elements=OTHERS):
    """Write <pattern>.png (outlined) and <pattern>_raw.png per element. Returns the paths."""
    os.makedirs(out_dir, exist_ok=True)
    base = Image.open(src).convert('RGBA')
    done = []
    for el in elements:
        name = pattern.format(element=el)
        raw = swap(base, el)
        raw.save(os.path.join(out_dir, name + '_raw.png'))
        add_outline(raw, OUTLINE_PX, OUTLINE_COLOUR).save(os.path.join(out_dir, name + '.png'))
        done.append(os.path.join(out_dir, name + '.png'))
    return done


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src')
    ap.add_argument('out_dir')
    ap.add_argument('pattern')
    ap.add_argument('--elements', default=','.join(OTHERS))
    a = ap.parse_args()
    for p in swap_file(a.src, a.out_dir, a.pattern, a.elements.split(',')):
        print(p, f'orange left: {orange_fraction(Image.open(p)):.3f}')


if __name__ == '__main__':
    main()
