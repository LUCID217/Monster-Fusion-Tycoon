"""Full-frame scene img2img on a local ComfyUI (world art, e.g. the island). Job 261217-1855.

  python tools/art/comfy_scene.py --prompt-file _prompts/world/island/island_r01.json --out _art/island/r01

Unlike comfy_style_v2.py (creatures) there is no BiRefNet cut-out, no code outline and no IP-Adapter:
this is a whole scene. Model and sampler (checkpoint, steps, cfg, sampler, scheduler) come from
configs/mft_style_v2.json; the prompt file's `positive` / `negative` go to the text nodes verbatim.

1. The prompt file's init_image is resized (Lanczos, plain resize, no crop) to 1344x768 (SDXL 16:9).
2. One img2img per seed x denoise from the file -> <out>/base/<name>_1344.png.
3. 2x upscale to 2688x1536: Lanczos 2x, then tiled img2img (3x3 tiles of 1344x768, 50% overlap,
   same prompt and seed, denoise 0.2), tiles feather-blended -> <out>/<name>.png.
   (No upscale model is installed in ComfyUI, so this is the tiled fallback the prompt file names.)
Resumable: finished files are skipped. Writes <out>/manifest.json.
Needs ComfyUI's venv Python (Pillow, numpy).
"""
import argparse, hashlib, io, json, os, sys, time, urllib.parse, urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from comfy_url import comfy_url  # noqa: E402
from comfy_style_v1 import ROOT, sha256, upload_ref, queue_and_wait  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

BASE_W, BASE_H = 1344, 768
UP = 2
UPSCALE_DENOISE = 0.2


def graph(cfg, pos, neg, seed, denoise, init_name, prefix):
    s, m = cfg['sampler'], cfg['model']
    return {
        '4': {'class_type': 'CheckpointLoaderSimple', 'inputs': {'ckpt_name': m['checkpoint']}},
        '6': {'class_type': 'CLIPTextEncode', 'inputs': {'text': pos, 'clip': ['4', 1]}},
        '7': {'class_type': 'CLIPTextEncode', 'inputs': {'text': neg, 'clip': ['4', 1]}},
        '100': {'class_type': 'LoadImage', 'inputs': {'image': init_name}},
        '101': {'class_type': 'VAEEncode', 'inputs': {'pixels': ['100', 0], 'vae': ['4', 2]}},
        '3': {'class_type': 'KSampler', 'inputs': {
            'seed': seed, 'steps': s['steps'], 'cfg': s['cfg'], 'sampler_name': s['sampler_name'],
            'scheduler': s['scheduler'], 'denoise': denoise, 'model': ['4', 0],
            'positive': ['6', 0], 'negative': ['7', 0], 'latent_image': ['101', 0]}},
        '8': {'class_type': 'VAEDecode', 'inputs': {'samples': ['3', 0], 'vae': ['4', 2]}},
        '9': {'class_type': 'SaveImage', 'inputs': {'filename_prefix': prefix, 'images': ['8', 0]}},
    }


def run(api, cfg, pos, neg, seed, denoise, img, tag):
    """img2img one PIL image; returns the PIL result (same size)."""
    tmp = os.path.join(ROOT, 'output', 'scene_tmp')
    os.makedirs(tmp, exist_ok=True)
    p = os.path.join(tmp, tag + '.png')
    img.save(p)
    upload_ref(api, p, tag + '.png')
    out = queue_and_wait(api, graph(cfg, pos, neg, seed, denoise, tag + '.png', f'monster-fusion/scene/{tag}'))
    q = urllib.parse.urlencode({'filename': out['filename'], 'subfolder': out['subfolder'], 'type': out['type']})
    data = urllib.request.urlopen(f'{api}/view?{q}', timeout=120).read()
    return Image.open(io.BytesIO(data)).convert('RGB')


def ramp(n, lo, hi):
    """1D blend weights: ramps up over the left overlap (if lo) and down over the right (if hi)."""
    w = np.ones(n, np.float32)
    k = n // 2
    if lo:
        w[:k] = np.linspace(0.02, 1, k)
    if hi:
        w[-k:] = np.linspace(1, 0.02, k)
    return w


def tiled_upscale(api, cfg, pos, neg, seed, base, tag):
    big = base.resize((BASE_W * UP, BASE_H * UP), Image.LANCZOS)
    W, H = big.size
    xs = [0, BASE_W // 2, W - BASE_W]
    ys = [0, BASE_H // 2, H - BASE_H]
    acc = np.zeros((H, W, 3), np.float32)
    wsum = np.zeros((H, W, 1), np.float32)
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            t = time.time()
            tile = run(api, cfg, pos, neg, seed, UPSCALE_DENOISE, big.crop((x, y, x + BASE_W, y + BASE_H)), f'{tag}_t{j}{i}')
            w = np.outer(ramp(BASE_H, j > 0, j < len(ys) - 1), ramp(BASE_W, i > 0, i < len(xs) - 1))[..., None]
            acc[y:y + BASE_H, x:x + BASE_W] += np.asarray(tile, np.float32) * w
            wsum[y:y + BASE_H, x:x + BASE_W] += w
            print(f'  tile {j}{i}: {time.time() - t:.0f}s', flush=True)
    return Image.fromarray(np.clip(acc / wsum, 0, 255).round().astype(np.uint8))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--prompt-file', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--no-upscale', action='store_true')
    a = ap.parse_args()
    path = os.path.join(ROOT, a.prompt_file)
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    if pf.get('status') != 'ready':
        sys.exit(f"{a.prompt_file}: status is {pf.get('status')!r}, not 'ready'.")
    cfg = json.load(open(os.path.join(ROOT, 'configs', 'mft_style_v2.json'), encoding='utf8'))
    api = comfy_url()
    out = os.path.join(ROOT, a.out)
    os.makedirs(os.path.join(out, 'base'), exist_ok=True)
    code = os.path.splitext(os.path.basename(path))[0]
    init_src = os.path.join(ROOT, pf['init_image'])
    init = Image.open(init_src).convert('RGB').resize((BASE_W, BASE_H), Image.LANCZOS)
    pos, neg = pf['positive'], pf['negative']
    man = {'prompt_file': a.prompt_file, 'prompt_file_sha256': hashlib.sha256(raw).hexdigest(),
           'comfy_url': api, 'positive': pos, 'negative': neg,
           'init_image': pf['init_image'], 'init_sha256': sha256(init_src),
           'init_prep': f'RGB, Lanczos resize (no crop) {Image.open(init_src).size} -> {BASE_W}x{BASE_H}',
           'model': cfg['model']['checkpoint'], 'sampler': {k: cfg['sampler'][k] for k in ('steps', 'cfg', 'sampler_name', 'scheduler')},
           'cutout': False, 'outline': False, 'ipadapter': None,
           'upscale': None if a.no_upscale else f'Lanczos {UP}x then tiled img2img 3x3 tiles {BASE_W}x{BASE_H}, 50% overlap, '
                                                 f'denoise {UPSCALE_DENOISE}, same prompt and seed, feather blend (no upscale model installed)',
           'started': time.strftime('%Y-%m-%dT%H:%M:%S'), 'images': []}
    for seed in pf['seeds']:
        for d in pf['denoise']:
            name = f'{code}_s{seed}_d{d}'
            bp = os.path.join(out, 'base', name + '_1344.png')
            t = time.time()
            if not os.path.isfile(bp):
                run(api, cfg, pos, neg, seed, d, init, f'{name}_base').save(bp)
            print(f'{name} base: {time.time() - t:.0f}s', flush=True)
            entry = {'seed': seed, 'denoise': d, 'base': os.path.relpath(bp, out).replace('\\', '/'), 'base_sha256': sha256(bp)}
            if not a.no_upscale:
                fp = os.path.join(out, name + '.png')
                if not os.path.isfile(fp):
                    tiled_upscale(api, cfg, pos, neg, seed, Image.open(bp).convert('RGB'), name).save(fp)
                entry.update(file=name + '.png', sha256=sha256(fp), size=list(Image.open(fp).size))
                print(f'{name} upscaled: {time.time() - t:.0f}s', flush=True)
            man['images'].append(entry)
    man['finished'] = time.strftime('%Y-%m-%dT%H:%M:%S')
    with open(os.path.join(out, 'manifest.json'), 'w', encoding='utf8', newline='\n') as f:
        json.dump(man, f, indent=1, ensure_ascii=False)
    print(os.path.join(out, 'manifest.json'))


if __name__ == '__main__':
    main()
