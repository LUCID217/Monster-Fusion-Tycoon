"""Cut a Grok body x class sheet (5 designs side by side, accent markings in flat magenta) into
game-ready layers. Brief 005.

    python3 tools/art/process_class_sheet.py <sheet.jpg> <body>      e.g.  grok_raw/beast_class_sheet.jpg beast

Writes, for each class left to right (brute, guardian, tender, seer, trickster):
  assets/designs/design_<body>_<cls>.png   greyscale creature, magenta filled back in with body grey
  assets/markings/marks_<body>_<cls>.png   greyscale markings only (transparent elsewhere), same canvas
Both layers share one canvas so they stay registered when the game stacks them.
"""
import os, sys
import numpy as np, cv2
from PIL import Image
from scipy import ndimage

CLASSES = ['brute', 'guardian', 'tender', 'seer', 'trickster']
MARK_GREY = 160   # markings land on the accent element's mid tone in the gradient map (reads at 64px)
PAD = 12


def magenta_strength(rgb):
    """0..1: how strongly each pixel reads as the #FF00FF marker (handles anti-aliased edges)."""
    a = rgb.astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # magenta = red and blue both well above green; scale so pure #FF00FF -> 1
    s = (np.minimum(r, b) - g) / 255.0
    return np.clip((s - 0.12) / 0.55, 0, 1)


def background_mask(rgb, tol=24):
    """White connected to the border = background (interior whites like eye glints stay)."""
    a = rgb.astype(int)
    white = (a.min(axis=2) >= 255 - tol) & ((a.max(axis=2) - a.min(axis=2)) < 18)
    lab, _ = ndimage.label(white)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    return np.isin(lab, list(border))


def split_designs(fg, n):
    """Label each design as its own mask: the n largest shapes seed the designs, and smaller
    detached bits (antenna tips, tail curls) join the nearest seed. Masks, not column boxes,
    because neighbouring designs can overlap in x (a tail under the next creature)."""
    lab, k = ndimage.label(fg, structure=np.ones((3, 3)))
    sizes = ndimage.sum(fg, lab, range(1, k + 1))
    seeds = list(np.argsort(sizes)[::-1][:n] + 1)
    if len(seeds) != n: raise SystemExit(f'expected {n} designs, found {len(seeds)}')
    seeds.sort(key=lambda i: np.where(lab == i)[1].mean())      # left to right
    dist = [ndimage.distance_transform_edt(lab != i) for i in seeds]
    nearest = np.argmin(np.stack(dist), axis=0)
    return [fg & (nearest == j) for j in range(n)]


def main(sheet, body):
    rgb = np.array(Image.open(sheet).convert('RGB'))
    H, W = rgb.shape[:2]
    # Grok watermark: bottom-right corner, clear of the creatures on a 16:9 sheet
    rgb[int(H * 0.92):, int(W * 0.86):] = 255
    bg = background_mask(rgb)
    fg = ~bg
    # drop specks (jpeg noise) so they don't create phantom columns
    lab, n = ndimage.label(fg)
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    fg = np.isin(lab, np.where(sizes >= 400)[0] + 1)

    m = magenta_strength(rgb) * fg
    hard = m > 0.35
    # body layer: remove the magenta and inpaint from the surrounding grey shading
    inpaint_mask = ndimage.binary_dilation(m > 0.05, iterations=1).astype(np.uint8) * 255
    grey = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    body_grey = cv2.inpaint(grey, inpaint_mask, 4, cv2.INPAINT_TELEA)
    # keep the plum outline around streaks: dark pixels in the original stay dark
    body_grey = np.where(grey < 70, grey, body_grey)
    body_rgb = np.repeat(body_grey[..., None], 3, axis=2)

    # markings: flat light grey, alpha from marker strength; the outline edge stays on the body
    mark_alpha = np.clip(m * 1.15, 0, 1)
    mark_alpha[grey < 70] = 0

    alpha = np.where(fg, 255, 0).astype(np.uint8)
    edge = ndimage.binary_dilation(~fg) & fg
    alpha[edge] = 160

    os.makedirs('assets/designs', exist_ok=True); os.makedirs('assets/markings', exist_ok=True)
    for cls, mask in zip(CLASSES, split_designs(fg, len(CLASSES))):
        ys, xs = np.where(mask); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        box = (slice(y0, y1), slice(x0, x1))
        h, w = y1 - y0, x1 - x0
        a = np.where(mask[box], alpha[box], 0)
        d = np.zeros((h + 2 * PAD, w + 2 * PAD, 4), np.uint8)
        d[PAD:PAD + h, PAD:PAD + w, :3] = body_rgb[box]
        d[PAD:PAD + h, PAD:PAD + w, 3] = a
        k = np.zeros_like(d)
        k[PAD:PAD + h, PAD:PAD + w, :3] = MARK_GREY
        k[PAD:PAD + h, PAD:PAD + w, 3] = (mark_alpha[box] * (a > 0) * 255).astype(np.uint8)
        Image.fromarray(d, 'RGBA').save(f'assets/designs/design_{body}_{cls}.png', optimize=True)
        Image.fromarray(k, 'RGBA').save(f'assets/markings/marks_{body}_{cls}.png', optimize=True)
        print(cls, f'{w}x{h}', f'marker px {int((hard[box] & mask[box]).sum())}')


if __name__ == '__main__':
    if len(sys.argv) != 3: raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
