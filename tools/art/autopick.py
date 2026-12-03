"""Brief 015 section 2: score a design pass's seeds and pick one automatically.

Hard checks (fail = not eligible), on each seed's cut-out WITHOUT outline (<name>_raw.png):
  - single figure: the largest alpha component is at least 85% of all alpha area
  - not clipped: no alpha within 8px of any edge
  - sensible size: alpha covers 12-75% of the canvas
Score: CLIP similarity (x100) between the image on white and the prompt file's `positive`
(openai/clip-vit-base-patch32 through transformers, on the CPU so it never competes with
ComfyUI for VRAM). Non-Ember files lose ORANGE_PENALTY x the fraction of orange or red-orange
figure pixels (hue 10-35, saturation above 0.45).
Pick: the highest-scoring eligible seed. The caller runs fallback seeds when none is eligible.

  python tools/art/autopick.py <design_run_dir> [<more run dirs>] --prompt-file <file>

Prints every seed's checks and score, and the pick. Needs ComfyUI's venv Python
(Pillow, numpy, scipy, torch, transformers).
"""
import argparse, json, os, sys

import numpy as np
from PIL import Image
from scipy.ndimage import label

sys.path.insert(0, os.path.dirname(__file__))
from colour_swap import orange_fraction  # noqa: E402

ALPHA_CUT = 128
SINGLE_MIN = 0.85
EDGE_PX = 8
AREA_MIN, AREA_MAX = 0.12, 0.75
ORANGE_PENALTY = 40.0   # score points per 100% orange: 10% orange costs 4 points
CLIP_MODEL = 'openai/clip-vit-base-patch32'
CLIP_LOCAL = os.path.join(os.path.dirname(__file__), '..', '..', 'output', 'clip', 'clip-vit-base-patch32')  # git-ignored
FALLBACK_SEEDS = (1212, 3434, 5656, 7878)

_clip = None


def hard_checks(im):
    """Returns (eligible, details) for an RGBA cut-out."""
    a = np.asarray(im.convert('RGBA'))[..., 3] >= ALPHA_CUT
    total = int(a.sum())
    h, w = a.shape
    if total == 0:
        return False, {'single': 0.0, 'clipped': False, 'area': 0.0, 'fails': ['empty']}
    lab, n = label(a)
    largest = int(np.bincount(lab.ravel())[1:].max()) if n else 0
    single = largest / total
    e = EDGE_PX
    clipped = bool(a[:e].any() or a[-e:].any() or a[:, :e].any() or a[:, -e:].any())
    area = total / (h * w)
    fails = []
    if single < SINGLE_MIN:
        fails.append(f'single {single:.2f} < {SINGLE_MIN}')
    if clipped:
        fails.append(f'alpha within {EDGE_PX}px of an edge')
    if not AREA_MIN <= area <= AREA_MAX:
        fails.append(f'area {area:.2f} outside {AREA_MIN}-{AREA_MAX}')
    return not fails, {'single': round(single, 3), 'clipped': clipped, 'area': round(area, 3),
                       'components': int(n), 'fails': fails}


def clip_model():
    global _clip
    if _clip is None:
        import torch
        from transformers import CLIPModel, CLIPProcessor
        torch.set_grad_enabled(False)
        # A local copy (save_pretrained) loads offline; the Hub cache alone does not, because the
        # safetensors weights sit on a conversion branch (HF_HUB_OFFLINE=1 in run_015.cmd).
        src = CLIP_LOCAL if os.path.isfile(os.path.join(CLIP_LOCAL, 'model.safetensors')) else CLIP_MODEL
        _clip = (CLIPModel.from_pretrained(src, use_safetensors=True).eval(), CLIPProcessor.from_pretrained(src))
    return _clip


def on_white(im):
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
    bg.alpha_composite(im.convert('RGBA'))
    return bg.convert('RGB')


def clip_scores(images, text):
    """Cosine similarity x100 of each image with the text (truncated to CLIP's 77 tokens)."""
    import torch
    model, proc = clip_model()
    inp = proc(text=[text], images=[on_white(i) for i in images], return_tensors='pt',
               padding=True, truncation=True)
    out = model(**inp)
    img = out.image_embeds / out.image_embeds.norm(dim=-1, keepdim=True)
    txt = out.text_embeds / out.text_embeds.norm(dim=-1, keepdim=True)
    return [float(x) for x in (img @ txt.T).squeeze(-1) * 100]


def score_runs(run_dirs, positive, element):
    """Score every image in the given design run folders. Returns a list of per-seed records."""
    recs, ims = [], []
    for run in run_dirs:
        m = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
        for info in m['images']:
            raw = os.path.join(run, info.get('raw_file', info['file']))
            im = Image.open(raw).convert('RGBA')
            ok, det = hard_checks(im)
            orange = orange_fraction(im) if element != 'ember' else 0.0
            recs.append({'seed': info['seed'], 'run': run, 'raw': raw, 'file': os.path.join(run, info['file']),
                         'eligible': ok, 'checks': det, 'orange': round(orange, 4)})
            ims.append(im)
    for r, s in zip(recs, clip_scores(ims, positive) if ims else []):
        r['clip'] = round(s, 3)
        r['score'] = round(s - ORANGE_PENALTY * r['orange'], 3)
    return recs


def pick(recs):
    """(record, reason). Highest eligible score; with none eligible, the best score, flagged."""
    elig = [r for r in recs if r['eligible']]
    if elig:
        best = max(elig, key=lambda r: r['score'])
        return best, f"highest score among {len(elig)} eligible seed{'s' if len(elig) != 1 else ''}"
    best = max(recs, key=lambda r: r['score'])
    return best, 'NO ELIGIBLE SEED: best score taken anyway'


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('runs', nargs='+')
    ap.add_argument('--prompt-file', required=True)
    a = ap.parse_args()
    pf = json.load(open(a.prompt_file, encoding='utf8'))
    from comfy_style_v2 import file_element
    recs = score_runs(a.runs, pf['positive'], file_element(pf))
    for r in recs:
        print(f"seed {r['seed']}: eligible={r['eligible']} clip={r['clip']:.2f} orange={r['orange']:.3f} "
              f"score={r['score']:.2f} {r['checks']}")
    best, why = pick(recs)
    print(f"PICK seed {best['seed']}: {why}")


if __name__ == '__main__':
    main()
