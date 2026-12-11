"""Brief 089 one-off runner. The store t01 files list refs: [], which comfy_style_v2.py refuses,
so this runs them the way brief 022/037 ran the no-ref species tests (review_ops._no_ipadapter):
IP-Adapter dropped from an in-memory workflow copy only; prompt files and workflows unchanged.
Design pass = file seeds; style pass = file style_pass on every design seed, at every denoise."""
import glob, json, os, sys, time
ROOT = r'C:\Users\eugen\Documents\Claude\Monster Fusion Tycoon'
sys.path.insert(0, os.path.join(ROOT, 'tools', 'art'))
import comfy_style_v2 as v2
import review_ops as ro
from comfy_style_v1 import sha256, upload_ref
from comfy_url import comfy_url
API = comfy_url()
OUT = os.path.join(ROOT, 'output', 'monster-fusion', 'brief089')
v2.set_refs = ro._no_ipadapter
BYPASS = 'prompt file lists refs: []; IP-Adapter nodes removed from the in-memory workflow (review_ops._no_ipadapter); workflow files unchanged'

def log(s):
    print(time.strftime('%H:%M:%S'), s, flush=True)

cfg, wf = v2.load()
files = sorted(glob.glob(os.path.join(ROOT, '_prompts', 'store', '*', '*_t01.json')))
design_runs = []
for path in files:
    raw = open(path, 'rb').read(); pf = json.loads(raw.decode('utf8'))
    out = os.path.join(OUT, f"{pf['code']}_{pf['revision']}")
    design_runs.append(out)
    if not os.path.isfile(os.path.join(out, 'manifest.json')):
        m = v2.base_manifest(cfg, path, raw, pf, [], {}); m.update(**{'pass': 'design', 'seeds': pf['seeds'], 'brief': '089', 'ipadapter_bypassed': BYPASS})
        jobs = [(s, None, f"{pf['code']}_{pf['revision']}_s{s}") for s in pf['seeds']]
        t = time.time(); v2.generate(API, wf, cfg, [], pf['positive'], pf['negative'], jobs, out, m, {})
        log(f"design {pf['code']}: {len(jobs)} in {time.time()-t:.0f}s")
v2.make_sheet(design_runs, os.path.join(OUT, 'store_items_design.png'))
log('design sheet done')

wf_i2i = v2.load_img2img_workflow(cfg)
for path, drun in zip(files, design_runs):
    raw = open(path, 'rb').read(); pf = json.loads(raw.decode('utf8')); sp = pf['style_pass']
    dm = json.load(open(os.path.join(drun, 'manifest.json'), encoding='utf8'))
    dens = [float(d) for d in (sp['denoise'] if isinstance(sp['denoise'], list) else [sp['denoise']])]
    for info in dm['images']:
        pick = info['seed']
        out = os.path.join(OUT, f"{pf['code']}_{pf['revision']}_style_s{pick}")
        if os.path.isfile(os.path.join(out, 'manifest.json')):
            continue
        try:
            os.makedirs(out, exist_ok=True)
            init = os.path.join(drun, info.get('raw_file', info['file']))
            init_name = f"{pf['code']}_{pf['revision']}_style_init_s{pick}.png"
            v2.prepare_init(init, os.path.join(out, init_name)); upload_ref(API, os.path.join(out, init_name), init_name)
            m = v2.base_manifest(cfg, path, raw, pf, [], {})
            m.update({'pass': 'style', 'brief': '089', 'positive': sp['positive'], 'negative': sp['negative'], 'seeds': [int(sp['seed'])],
                      'workflow': cfg['workflow_img2img']['path'], 'workflow_sha256': cfg['workflow_img2img']['sha256'],
                      'style_pass': {'pick': pick, 'picked_by': 'none (brief 089 style test: every design seed)', 'design_run': os.path.relpath(drun, ROOT), 'seed': int(sp['seed']), 'denoise': dens},
                      'img2img': {'init_image': os.path.relpath(init, ROOT), 'init_image_sha256': sha256(init), 'prepared_init': init_name}, 'ipadapter_bypassed': BYPASS})
            jobs = [(int(sp['seed']), d, f"{pf['code']}_from{pick}_s{sp['seed']}_d{round(d*100)}") for d in dens]
            t = time.time(); v2.generate(API, wf_i2i, cfg, [], sp['positive'], sp['negative'], jobs, out, m, {}, init_name)
            log(f"style {pf['code']} from {pick}: {len(jobs)} in {time.time()-t:.0f}s")
        except Exception as e:
            log(f"STYLE FAILED {pf['code']} from {pick}: {e!r}")
log('ALL DONE')
