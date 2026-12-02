"""Brief 011: draw the dark-plum outline in code, around a cut-out's silhouette.

An outer stroke only: the alpha mask is dilated with a disc (rounded joins), the edge of the
stroke is anti-aliased from the exact distance to the figure, and the original figure is put
back on top, so no pixel inside the figure changes. No inner linework.

  python tools/art/outline.py <in.png> <out.png> [--px 14] [--colour #2A2238]

Needs Pillow, numpy and scipy: run it with ComfyUI's venv Python.
"""
import argparse

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

ALPHA_CUT = 128  # alpha at or above this counts as figure when measuring the stroke


def add_outline(im, px, colour='#2A2238'):
    """Return a new RGBA image: `im` with an outer stroke `px` pixels wide."""
    im = im.convert('RGBA')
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
    a = ap.parse_args()
    add_outline(Image.open(a.src), a.px, a.colour).save(a.dst)


if __name__ == '__main__':
    main()
