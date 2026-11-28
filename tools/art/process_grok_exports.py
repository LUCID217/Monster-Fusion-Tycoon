"""Clean Grok exports into game-ready PNGs: strip watermark, key out white bg, trim, split gear sets."""
import numpy as np, os
from PIL import Image
from scipy import ndimage

RAW = 'grok_raw'  # Grok downloads saved as NN.jpg (mapping in assets/README.md)
OUT = 'assets'

def load(n): return Image.open(f'{RAW}/{n:02d}.jpg').convert('RGB')

def kill_watermark_square(im):
    w, h = im.size
    if w == h:  # square Grok renders: logo sits at ~ (0.91w..0.99w, 0.96h..0.99h)
        a = np.array(im); a[int(h*0.955):, int(w*0.905):] = 255; return Image.fromarray(a)
    return im

def key_white(im, tol=24):
    a = np.array(im).astype(int)
    white = (a.min(axis=2) >= 255 - tol) & ((a.max(axis=2) - a.min(axis=2)) < 18)
    lab, _ = ndimage.label(white)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    # soften a 1px fringe so edges don't look jaggy
    edge = ndimage.binary_dilation(bg) & ~bg
    alpha[edge] = 160
    rgba = np.dstack([np.array(im), alpha])
    return Image.fromarray(rgba.astype(np.uint8), 'RGBA')

def trim(im, pad=12):
    bb = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
    im = im.crop(bb)
    out = Image.new('RGBA', (im.width + 2*pad, im.height + 2*pad), (0, 0, 0, 0))
    out.paste(im, (pad, pad)); return out

def cutout(n, size=512):
    im = trim(key_white(kill_watermark_square(load(n))))
    im.thumbnail((size, size), Image.LANCZOS); return im

def split_pair(n, size=384):
    """Side-by-side gear set -> (left piece, right piece), split at the widest empty column gap."""
    im = key_white(kill_watermark_square(load(n)))
    a = np.array(im.getchannel('A')) > 20
    cols = a.any(axis=0); xs = np.where(cols)[0]
    mid = (xs.min() + xs.max()) // 2
    empty = np.where(~cols[xs.min():xs.max()])[0] + xs.min()
    gap = empty[np.argmin(abs(empty - mid))] if len(empty) else mid
    pieces = []
    for box in [(0, 0, gap, im.height), (gap, 0, im.width, im.height)]:
        p = trim(im.crop(box)); p.thumbnail((size, size), Image.LANCZOS); pieces.append(p)
    return pieces

def save(im, rel):
    path = f'{OUT}/{rel}'; os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, optimize=True); return path

if __name__ == '__main__':
    # Bodies (greyscale, recoloured per element in game)
    for n, k in [(56, 'beast'), (54, 'avian'), (55, 'crawler'), (52, 'construct'), (53, 'wyrm')]:
        save(cutout(n), f'bodies/body_{k}.png')
    # Element FX overlays
    for n, k in [(47, 'ember'), (48, 'stone'), (49, 'frost'), (50, 'tide'), (51, 'grove')]:
        save(cutout(n), f'fx/fx_{k}.png')
    # Class gear: split approved side-by-side sets into hand prop + head piece
    for n, cls, (a, b) in [(14, 'brute', ('axe', 'headband')), (44, 'guardian', ('shield', 'helm')),
                           (26, 'tender', ('basket', 'sprout')), (30, 'seer', ('orb', 'gem')),
                           (13, 'trickster', ('mask', 'hat'))]:
        l, r = split_pair(n)
        save(l, f'gear/gear_{cls}_{a}.png'); save(r, f'gear/gear_{cls}_{b}.png')
    # Habitats: opaque, crop off the watermark corner keeping 16:9, resize for mobile
    for n, k in [(3, 'meadow'), (10, 'ember'), (19, 'stone'), (20, 'frost'), (6, 'tide'), (36, 'grove')]:
        im = load(n).crop((0, 0, 1664, 936)).resize((1280, 720), Image.LANCZOS)
        p = f'{OUT}/habitats/habitat_{k}.jpg'; os.makedirs(os.path.dirname(p), exist_ok=True)
        im.save(p, quality=88, optimize=True)
    # Eggs
    for n, k in [(5, 'mystery'), (2, 'radiant'), (16, 'ember'), (11, 'stone'), (46, 'frost'), (18, 'tide'), (27, 'grove')]:
        save(cutout(n, 384), f'eggs/egg_{k}.png')
    # Icons
    for n, k in [(22, 'coin'), (0, 'essence'), (45, 'relic'), (17, 'brute'), (32, 'guardian'),
                 (25, 'tender'), (12, 'seer'), (43, 'trickster')]:
        save(cutout(n, 256), f'icons/icon_{k}.png')
    # Reference sheets (not shipped): the approved gear sets and fit checks on the Beast
    for n, k in [(14, 'gearset_brute'), (44, 'gearset_guardian'), (26, 'gearset_tender'), (30, 'gearset_seer'),
                 (13, 'gearset_trickster'), (23, 'fit_brute'), (21, 'fit_guardian'), (33, 'fit_tender'),
                 (4, 'fit_seer'), (40, 'fit_trickster'), (57, 'beast_alt')]:
        im = kill_watermark_square(load(n)); im.thumbnail((768, 768))
        p = f'{OUT}/_reference/{k}.jpg'; os.makedirs(os.path.dirname(p), exist_ok=True); im.save(p, quality=85)
    print('done')
