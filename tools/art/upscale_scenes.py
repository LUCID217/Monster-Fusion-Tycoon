"""Sharper copies of the screen-filling paintings for dense and large screens (Eugene, 23 Dec 2026).
The originals are 941 to 1080 px wide; a 3x phone draws them about 1,370 px wide. Real-ESRGAN (BSD-3, github.com/xinntao/
Real-ESRGAN) redraws each larger, then it is brought down to 1,620 px wide: assets/ui/<name>-hi.webp. --eggs does the
seven eggs in place (352 -> 704 px, shape and alpha kept).
    python3 tools/art/upscale_scenes.py realesr-general-x4v3.pth [names | --eggs]   (torch + spandrel)
"""
import os, sys
import numpy as np, torch
from PIL import Image
from spandrel import ModelLoader
UI = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'ui')
model = ModelLoader(device='cpu').load_from_file(sys.argv[1])
K, net = model.scale, model.model.eval()
W, TILE, PAD = 1620, 256, 16


def enlarge(rgb):
    h, w = rgb.shape[:2]
    x = torch.from_numpy(rgb.copy()).permute(2, 0, 1)[None].float() / 255
    x = torch.nn.functional.pad(x, (PAD,) * 4, mode='reflect')
    out = np.zeros((h * K, w * K, 3), np.uint8)
    with torch.inference_mode():
        for y0 in range(0, h, TILE):
            for x0 in range(0, w, TILE):
                th, tw = min(TILE, h - y0), min(TILE, w - x0)
                t = x[:, :, y0:y0 + th + 2 * PAD, x0:x0 + tw + 2 * PAD]
                t = torch.nn.functional.pad(t, (0, -t.shape[3] % 4, 0, -t.shape[2] % 4), mode='replicate')
                r = net(t)[0, :, K * PAD:K * (PAD + th), K * PAD:K * (PAD + tw)].clamp(0, 1)
                out[y0 * K:(y0 + th) * K, x0 * K:(x0 + tw) * K] = (r.permute(1, 2, 0).numpy() * 255 + .5).astype(np.uint8)
    return Image.fromarray(out)


if '--eggs' in sys.argv:
    from scipy.ndimage import gaussian_filter
    d = os.path.join(UI, '..', 'eggs')
    for f in sorted(os.listdir(d)):
        if f.startswith('twilight-'):
            im = Image.open(os.path.join(d, f)).convert('RGBA')
            if im.width > 352:
                continue
            a = im.getchannel('A')                            # colour is carried past the edge, so no dark rim is drawn in
            pre = np.asarray(im).astype(np.float32); al = pre[..., 3:] / 255
            fill = pre[..., :3] * al; wgt = al.copy(); c = pre[..., :3].copy(); have = al[..., 0] > .5
            for r in (2, 4, 8, 16, 32, 64):
                b = np.stack([gaussian_filter(fill[..., k], r) for k in range(3)], -1)
                w = gaussian_filter(wgt[..., 0], r)
                new = ~have & (w > .02); c[new] = (b / np.maximum(w, 1e-4)[..., None])[new]; have |= new
            hi = enlarge(np.clip(c, 0, 255).astype(np.uint8)).resize((704, 704), Image.LANCZOS).convert('RGBA')
            hi.putalpha(a.resize((704, 704), Image.LANCZOS))
            hi.save(os.path.join(d, f), 'WEBP', quality=86, method=6)
            print(f, os.path.getsize(os.path.join(d, f)) // 1024, 'KB', flush=True)
    sys.exit()
for name in sys.argv[2:] or ['meadow', 'zone-fusion', 'zone-ember', 'zone-stone', 'zone-frost', 'zone-tide', 'zone-grove']:
    im = Image.open(os.path.join(UI, name + '.webp')).convert('RGB')
    hi = enlarge(np.asarray(im)).resize((W, round(W * im.height / im.width)), Image.LANCZOS)
    p = os.path.join(UI, name + '-hi.webp')
    hi.save(p, 'WEBP', quality=84, method=5)
    print(name, im.size, '->', hi.size, os.path.getsize(p) // 1024, 'KB', flush=True)
