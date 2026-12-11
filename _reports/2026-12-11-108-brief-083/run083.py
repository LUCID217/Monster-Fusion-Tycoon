"""Brief 083 runner.
Part A: style pass for the 078 picks (r01 files have a reference image, so the normal
        comfy_style_v2.run_style_pass path is used, one --out per pick).
Part B: design pass for the 16 r02 files, one batch per class. They list ipadapter.refs: [],
        which comfy_style_v2.py refuses, so they run the report 107 way: review_ops._no_ipadapter
        drops the IP-Adapter nodes from an in-memory workflow copy only. Prompt files, workflows and
        config are unchanged; sha256 of every prompt file is checked before and after.
Resumable: a run folder with a manifest.json is skipped."""
import glob, hashlib, json, os, sys, time, types
ROOT = r'C:\Users\eugen\Documents\Claude\Monster Fusion Tycoon'
sys.path.insert(0, os.path.join(ROOT, 'tools', 'art'))
import comfy_style_v2 as v2
import review_ops as ro
from comfy_url import comfy_url
API = comfy_url()
# review_ops imports overnight_015, which points v2.PROMPT_OUT at brief015/runs; the 078 design
# passes (the style-pass inits) live in the default brief009 folder.
v2.PROMPT_OUT = os.path.join(ROOT, 'output', 'monster-fusion', 'brief009')
OUT = os.path.join(ROOT, 'output', 'monster-fusion', 'brief083')
BYPASS = 'prompt file lists refs: []; IP-Adapter nodes removed from the in-memory workflow (review_ops._no_ipadapter); workflow files unchanged'
PICKS = [('construct_trickster_grove_teen', 4444), ('construct_seer_frost_teen', 2222),
         ('construct_seer_frost_teen', 3333), ('construct_brute_grove_teen', 3333),
         ('construct_seer_tide_teen', 2222)]
os.makedirs(OUT, exist_ok=True)


def log(s):
    print(time.strftime('%H:%M:%S'), s, flush=True)


def h(p):
    return hashlib.sha256(open(p, 'rb').read()).hexdigest()


cfg, wf = v2.load()
all_files = sorted(glob.glob(os.path.join(ROOT, '_prompts', 'construct', '*', '*_r0[12].json')))
before = {f: h(f) for f in all_files}

# Part A: style passes
style_runs = []
for code, pick in PICKS:
    path = os.path.join(ROOT, '_prompts', 'construct', code, f'{code}_r01.json')
    out = os.path.join(OUT, f'{code}_r01_style_s{pick}')
    style_runs.append(out)
    if os.path.isfile(os.path.join(out, 'manifest.json')):
        continue
    try:
        t = time.time()
        v2.run_style_pass(types.SimpleNamespace(api=API, out=out), cfg, path, pick)
        log(f'style {code} from {pick}: {time.time()-t:.0f}s')
    except BaseException as e:
        log(f'STYLE FAILED {code} from {pick}: {e!r}')
try:
    v2.make_sheet([r for r in style_runs if os.path.isfile(os.path.join(r, 'manifest.json'))],
                  os.path.join(OUT, 'construct_teen_style_picks.png'))
    log('style sheet done')
except BaseException as e:
    log(f'STYLE SHEET FAILED: {e!r}')

# Part B: r02 design passes, no reference
keep = v2.set_refs
v2.set_refs = ro._no_ipadapter
for cls in ['brute', 'guardian', 'seer', 'tender', 'trickster']:
    files = sorted(glob.glob(os.path.join(ROOT, '_prompts', 'construct', f'construct_{cls}_*_teen', '*_r02.json')))
    runs = []
    for path in files:
        raw = open(path, 'rb').read(); pf = json.loads(raw.decode('utf8'))
        out = os.path.join(OUT, f"{pf['code']}_{pf['revision']}")
        if pf.get('status') != 'ready' or pf['ipadapter'].get('refs'):
            log(f"SKIP {pf['code']}: status {pf.get('status')!r}, refs {pf['ipadapter'].get('refs')}"); continue
        if not os.path.isfile(os.path.join(out, 'manifest.json')):
            try:
                m = v2.base_manifest(cfg, path, raw, pf, [], {})
                m.update(**{'pass': 'design', 'seeds': pf['seeds'], 'brief': '083', 'ipadapter_bypassed': BYPASS})
                jobs = [(s, None, f"{pf['code']}_{pf['revision']}_s{s}") for s in pf['seeds']]
                t = time.time(); v2.generate(API, wf, cfg, [], pf['positive'], pf['negative'], jobs, out, m, {})
                log(f"design {pf['code']}: {len(jobs)} in {time.time()-t:.0f}s")
            except BaseException as e:
                log(f"DESIGN FAILED {pf['code']}: {e!r}"); continue
        runs.append(out)
    try:
        v2.make_sheet(runs, os.path.join(OUT, f'construct_{cls}_teens_r02.png'))
        log(f'{cls} sheet done ({len(runs)} rows)')
    except BaseException as e:
        log(f'{cls} SHEET FAILED: {e!r}')
v2.set_refs = keep

after = {f: h(f) for f in all_files}
changed = [f for f in all_files if before[f] != after[f]]
log(f'prompt files unchanged: {not changed} {changed}')
log('ALL DONE')
