"""Brief 026: Pouncer fixes. Re-picks, 7 hybrid r02 rewrites, colour swaps for every hybrid, sheets.

  <ComfyUI venv python> tools/art/brief_026.py gpu      everything (needs ComfyUI); resumable
  <ComfyUI venv python> tools/art/brief_026.py sheets   the review sheets only
  <ComfyUI venv python> tools/art/brief_026.py repick <code> <seed> <revision>
        Eugene's later re-pick of one creature: the style pass on a saved design seed, outline, and (for a
        hybrid) its colour swaps redone; then the sheets. Stays provisional.
  (tools/art/run_026.cmd runs `gpu`, log in output/monster-fusion/brief026/console.log)

1. Re-picks: the r01 style pass on chat's `review.pick` (a saved r01 design seed); stays provisional.
2. r02 rewrites: design, auto-pick, style, outline. Extra auto-pick rule: a seed whose cut-out has more
   than one separate opaque blob bigger than 2% of the image is not eligible; if no seed is left, the best
   score is taken and flagged on the sheet.
3. Colour swaps (Stone, Frost, Tide, Grove) for the re-picked and rewritten hybrids (redone) and for
   every hybrid that has none yet.
Refs come only from each prompt file's ipadapter block (brief_025's check runs on every pass).
Prompt files are never edited. Nothing is approved here.
"""
import json, os, sys, time, traceback

sys.path.insert(0, os.path.dirname(__file__))
import brief_025  # noqa: E402,F401  (installs the strict ref check on overnight_015.resolve_refs)
import overnight_015 as ov  # noqa: E402
import comfy_style_v2 as v2  # noqa: E402
import review_ops as ro  # noqa: E402
import autopick  # noqa: E402

BRIEF = '026'
REPICKS = {'pouncer_tender_frost_teen': 3333, 'pouncer_brute_frost_teen': 3333,
           'hybrid_avian_pouncer_tender': 2222, 'hybrid_avian_pouncer_trickster': 2222,
           'hybrid_pouncer_beast_brute': 2222, 'hybrid_pouncer_crawler_seer': 2222}
REWRITES = ['hybrid_avian_pouncer_seer', 'hybrid_pouncer_beast_guardian', 'hybrid_pouncer_beast_tender',
            'hybrid_pouncer_beast_seer', 'hybrid_pouncer_beast_trickster', 'hybrid_pouncer_crawler_tender',
            'hybrid_pouncer_crawler_trickster']
BLOB_MIN = 0.02     # a blob counts when it is more than 2% of the figure (all opaque pixels). The brief says
                    # "2% of the image area", but the r01 case it is meant to catch (crawler seer 4444: a bug
                    # beside the cat) is 1.3% of the image and 7.9% of the figure, so the figure is the measure.
ALPHA_MIN = 128     # "opaque"
ELEMENTS_OTHER = ['stone', 'frost', 'tide', 'grove']


def big_blobs(raw_path):
    """Number of separate opaque blobs (8-connected) larger than BLOB_MIN of the figure's opaque area."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage
    a = np.array(Image.open(raw_path).convert('RGBA'))[:, :, 3] >= ALPHA_MIN
    lab, n = ndimage.label(a, structure=np.ones((3, 3), bool))
    if n == 0:
        return 0
    sizes = np.bincount(lab.ravel())[1:]
    return int((sizes > BLOB_MIN * sizes.sum()).sum())


_pick = autopick.pick


def pick_one_blob(recs):
    """autopick.pick, after making seeds with more than one big blob ineligible."""
    for r in recs:
        n = big_blobs(r['raw'])
        r.setdefault('checks', {})['big_blobs'] = n
        if n > 1 and r['eligible']:
            r['eligible'] = False
            r['checks'].setdefault('fails', []).append(f'{n} separate blobs > {BLOB_MIN:.0%}')
    best, why = _pick(recs)
    if not best['eligible']:
        why = 'ALL SEEDS FAILED (hard checks or more than one blob): best score taken; ' + why
    return best, why


def repick(code, cfg, st):
    rec = st['creatures'][code]
    seed = REPICKS[code]
    pf = json.load(open(ro.prompt_path(code, 'r01'), encoding='utf8'))
    if pf['review'].get('pick') != seed:
        raise RuntimeError(f"{code}: review.pick {pf['review'].get('pick')} != brief 026 seed {seed}")
    if rec.get('pick') == seed and any(h.get('brief') == BRIEF for h in rec.get('history', [])):
        return False
    ro.repick(code, seed, cfg, st, BRIEF, revision='r01')
    st['creatures'][code]['brief'] = BRIEF
    ov.save_state(st)
    return True


def rewrite(code, cfg, wf, st):
    rec = st['creatures'].get(code, {})
    if rec.get('prompt_file', '').endswith('_r02.json') and rec.get('status') == 'done' and os.path.isfile(ro.prov(code)):
        return False
    autopick.pick = pick_one_blob
    try:
        ro.auto_creature(code, 'r02', cfg, wf, st, BRIEF)
    finally:
        autopick.pick = _pick
    st['creatures'][code]['brief'] = BRIEF
    ov.save_state(st)
    return True


def swap_names(code):
    return [os.path.join(ov.PROV, 'swaps', 'hybrid', f'{code}_{e}{s}') for e in ELEMENTS_OTHER for s in ('.png', '_raw.png')]


def hybrid_swaps(st, redo):
    """Redo the swaps of `redo`; make them for every hybrid that has none."""
    for code in redo:
        for f in swap_names(code):
            if os.path.isfile(f):
                os.remove(f)
        st.get('swaps', {}).pop(code, None)
    todo = [('hybrid', c, ro.prov(c, '_raw.png')) for c in ov.hybrid_codes() if os.path.isfile(ro.prov(c, '_raw.png'))]
    ov.SHEETS = ro.SHEETS
    ov.swaps(todo, st, 'hybrid swaps (brief 026)')  # skips hybrids whose 4 swaps exist; writes hybrid_colour_swaps.png


def gpu():
    ov.take_lock()
    ov.wait_for_comfy(max_min=5)
    st = ov.load_state()
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    autopick.clip_model()
    t0 = time.time()
    ov.log(f'=== brief {BRIEF}: Pouncer fixes, pid {os.getpid()} ===')
    failed, changed = [], []
    for code in list(REPICKS) + REWRITES:
        try:
            if (repick(code, cfg, st) if code in REPICKS else rewrite(code, cfg, wf, st)):
                changed.append(code)
        except SystemExit:
            raise
        except Exception as e:
            failed.append(code)
            ov.log(f'{code}: FAILED {type(e).__name__}: {e}')
            with open(ov.LOG, 'a', encoding='utf8') as f:
                f.write(traceback.format_exc())
    # Swaps of a re-picked or rewritten hybrid are redone once (marked, so a resumed run doesn't redo them).
    redo = [c for c in list(REPICKS) + REWRITES if c.startswith('hybrid_') and c not in failed
            and not st.get('swaps', {}).get(c, {}).get('brief026')]
    hybrid_swaps(st, redo)
    for c in redo:
        if st['swaps'].get(c, {}).get('status') == 'done':
            st['swaps'][c]['brief026'] = True
    ov.save_state(st)
    ov.write_index(st)
    sheets()
    ov.log(f'=== brief {BRIEF} finished in {(time.time() - t0) / 60:.0f} min, {len(failed)} failed: {failed} ===')


def sheets():
    st = ov.load_state()
    ro.sheet([('repick', c, BRIEF) for c in REPICKS] + [('auto', c) for c in REWRITES],
             'Brief 026 Pouncer fixes: re-picks (NEW styled | OLD) and hybrid r02 rewrites (auto-pick; seeds with '
             'more than one blob > 2% of the figure fail). Provisional, needs Eugene', 'pouncer_fixes.png')
    rows = []
    for c in ov.hybrid_codes():
        names = [os.path.join(ov.PROV, 'swaps', 'hybrid', f'{c}_{e}.png') for e in ELEMENTS_OTHER]
        if os.path.isfile(ro.prov(c)) and all(os.path.isfile(n) for n in names):
            rows.append((c, ro.prov(c), names))
    ov.swap_sheet('hybrid', rows, os.path.join(ro.SHEETS, 'hybrid_colour_swaps.png'))
    ov.swap_sheet('hybrid', [r for r in rows if 'pouncer' in r[0]], os.path.join(ro.SHEETS, 'hybrid_pouncer_colour_swaps.png'))
    print(f'hybrid swap rows: {len(rows)}')


def repick_one(code, seed, revision):
    ov.take_lock()
    ov.wait_for_comfy(max_min=5)
    st = ov.load_state()
    cfg, _ = v2.load()
    v2.load_outline(cfg)
    autopick.clip_model()
    seed = int(seed)
    if not os.path.isfile(os.path.join(ov.RUNS, f'{code}_{revision}', f'{code}_{revision}_s{seed}_raw.png')):
        raise SystemExit(f'{code}: no saved {revision} design seed {seed}')
    ro.repick(code, seed, cfg, st, BRIEF, revision=revision)
    rec = st['creatures'][code]
    rec['brief'] = BRIEF
    rec['pick_reason'] = f'Eugene pick (brief {BRIEF}, after review)'
    ov.save_state(st)
    if code.startswith('hybrid_'):
        hybrid_swaps(st, [code])
        st['swaps'][code]['brief026'] = True
        ov.save_state(st)
    ov.write_index(st)
    sheets()
    ov.log(f'=== brief {BRIEF}: {code} re-picked to {revision} seed {seed} ===')


if __name__ == '__main__':
    if sys.argv[1] == 'repick':
        repick_one(*sys.argv[2:5])
    else:
        {'gpu': gpu, 'sheets': sheets}[sys.argv[1]]()
