"""Brief 011: draw the dark-plum outline in code, around a cut-out's silhouette.

An outer stroke only: the alpha mask is dilated with a disc (rounded joins), the edge of the
stroke is anti-aliased from the exact distance to the figure, and the original figure is put
back on top, so no pixel inside the figure changes. No inner linework.

Brief 019: before the stroke, hair-thin bits that stick out of the silhouette (whiskers, stray
strands) are trimmed: a morphological opening of the alpha mask with a ~9px disc, keeping only
pixels that survive it or lie within 2px of it. Trimmed pixels are removed (alpha 0), not redrawn,
so they no longer turn into thick outlined spikes. Brief 020: OFF by default (trim=0), because a 9px
opening also blunts real horn, crest and tail tips. It is switched on per creature by an
`"outline": {"trim_px": N}` block in that creature's prompt file (read by comfy_style_v2.generate).

  python tools/art/outline.py <in.png> <out.png> [--px 14] [--colour #2A2238]

Needs Pillow, numpy and scipy: run it with ComfyUI's venv Python.
"""
import argparse

import numpy as np
from PIL import Image
from scipy.ndimage import binary_opening, distance_transform_edt

ALPHA_CUT = 128  # alpha at or above this counts as figure when measuring the stroke
TRIM_PX = 9      # brief 019: opening kernel (disc diameter) at 1024
TRIM_KEEP_PX = 2  # pixels within this distance of the opened mask are kept


def disc(d):
    r = (d - 1) / 2.0
    y, x = np.mgrid[:d, :d] - r
    return x * x + y * y <= r * r + 0.5


def trim_mask(alpha, trim=TRIM_PX, keep=TRIM_KEEP_PX):
    """Boolean keep-mask for an alpha array (0..1): the opened silhouette plus `keep` px around it."""
    inside = alpha >= ALPHA_CUT / 255.0
    pad = int(trim) + 2
    opened = binary_opening(np.pad(inside, pad), structure=disc(int(trim)))[pad:-pad, pad:-pad]
    if not opened.any():
        return np.ones_like(inside)
    return distance_transform_edt(~opened) <= keep


def trim_thin(im, trim=TRIM_PX, keep=TRIM_KEEP_PX):
    """Return (trimmed RGBA image, boolean mask of the pixels whose alpha was removed)."""
    im = im.convert('RGBA')
    arr = np.asarray(im).copy()
    k = trim_mask(arr[..., 3].astype(np.float32) / 255.0, trim, keep)
    removed = (~k) & (arr[..., 3] > 0)
    arr[..., 3][~k] = 0
    return Image.fromarray(arr, 'RGBA'), removed


def add_outline(im, px, colour='#2A2238', trim=0, keep=TRIM_KEEP_PX):
    """Return a new RGBA image: `im` with an outer stroke `px` wide (thin bits trimmed first if trim > 0)."""
    im = im.convert('RGBA')
    if trim:
        im, _ = trim_thin(im, trim, keep)
    rgba = np.asarray(im).astype(np.float32) / 255.0
    a = rgba[..., 3]
    inside = a >= ALPHA_CUT / 255.0
    pad = int(px) + 2
    # Pad so a figure touching the border still gets a full stroke.
    inside_p = np.pad(inside, pad)
    dist = distance_transform_edt(~inside_p)[pad:-pad, pad:-pad]
    stroke = np.clip(px + 0.5 - dist, 0.0, 1.0)  # 1 inside the disc dilation, soft 1px edge
    h = colour.lstrip('#')
    plum = np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], np.float32)
    # Figure over the stroke (alpha-over): where the figure is opaque, it is unchanged.
    out_a = a + stroke * (1.0 - a)
    safe = np.where(out_a > 0, out_a, 1.0)[..., None]
    out_rgb = (rgba[..., :3] * a[..., None] + plum * stroke[..., None] * (1.0 - a[..., None])) / safe
    out = np.dstack([out_rgb, out_a])
    return Image.fromarray(np.round(np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--px', type=float, default=14)
    ap.add_argument('--colour', default='#2A2238')
    ap.add_argument('--trim', type=int, default=0, help='thin-bit trim kernel px (0 = off, the default; 9 in brief 019)')
    a = ap.parse_args()
    add_outline(Image.open(a.src), a.px, a.colour, a.trim).save(a.dst)


if __name__ == '__main__':
    main()
