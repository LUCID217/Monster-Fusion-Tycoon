"""Brief 031: last art fixes before v1 (Crawler, plus one hybrid).

  <ComfyUI venv python> tools/art/brief_031.py gpu      everything (needs ComfyUI); resumable
  <ComfyUI venv python> tools/art/brief_031.py sheets   the review sheet only
  (tools/art/run_031.cmd runs `gpu`, log in output/monster-fusion/brief031/console.log)

1. Re-picks: the r01 style pass + outline on chat's `review.pick` (a saved r01 design seed). The hybrid's
   colour swaps are redone; Crawler teens have no swaps.
2. r02 rewrites: design, auto-pick, style, outline. Extra auto-pick rule (species check): a seed that CLIP
   scores closer to the wrong animal ("a turtle" / "a rhinoceros mammal") than to "a beetle insect" is not
   eligible. If no seed is left, the best score is taken and flagged BEETLE?.
3. Sheet: _REVIEW_SHEETS/v1_fixes.png.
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

BRIEF = '031'
REPICKS = {'crawler_trickster_frost_teen': 4444, 'hybrid_avian_beast_tender': 4444}
# code -> the wrong animal its r01 kept turning into; the right answer is always BEETLE.
REWRITES = {'crawler_guardian_grove_teen': 'a turtle', 'crawler_brute_stone_teen': 'a rhinoceros mammal'}
BEETLE = 'a beetle insect'
ELEMENTS_OTHER = ['stone', 'frost', 'tide', 'grove']

_pick = autopick.pick


def species_probs(images, wrong):
    """CLIP softmax over (BEETLE, wrong) for each RGBA image; returns P(beetle) per image."""
    import torch
    model, proc = autopick.clip_model()
    inp = proc(text=[BEETLE, wrong], images=[autopick.on_white(i) for i in images], return_tensors='pt', padding=True)
    probs = torch.softmax(model(**inp).logits_per_image, dim=-1)
    return [round(float(p[0]), 4) for p in probs]


def species_picker(wrong):
    """autopick.pick, after making seeds that read as `wrong` (P(beetle) < 0.5) ineligible."""
    from PIL import Image

    def pick(recs):
        for r, p in zip(recs, species_probs([Image.open(r['raw']).convert('RGBA') for r in recs], wrong)):
            r.setdefault('checks', {})['species'] = {'beetle': BEETLE, 'wrong': wrong, 'p_beetle': p, 'pass': p >= 0.5}
            if p < 0.5 and r['eligible']:
                r['eligible'] = False
                r['checks'].setdefault('fails', []).append(f'closer to "{wrong}" than "{BEETLE}" (P(beetle) {p:.2f})')
        best, why = _pick(recs)
        if not best['eligible']:
            why = 'BEETLE?: no seed passed the hard checks and the species check; best score taken; ' + why
        return best, why
    return pick


def repick(code, cfg, st):
    seed = REPICKS[code]
    pf = json.load(open(ro.prompt_path(code, 'r01'), encoding='utf8'))
    if pf['review'].get('pick') != seed:
        raise RuntimeError(f"{code}: review.pick {pf['review'].get('pick')} != brief {BRIEF} seed {seed}")
    rec = st['creatures'][code]
    if rec.get('pick') == seed and any(h.get('brief') == BRIEF for h in rec.get('history', [])):
        return False
    ro.repick(code, seed, cfg, st, BRIEF, revision='r01')
    st['creatures'][code]['brief'] = BRIEF
    ov.save_state(st)
    return True


def rewrite(code, cfg, wf, st):
    rec = st['creatures'].get(code, {})
    if rec.get('prompt_file', '').endswith('_r02.json') and rec.get('brief') == BRIEF and os.path.isfile(ro.prov(code)):
        return False
    autopick.pick = species_picker(REWRITES[code])
    try:
        ro.auto_creature(code, 'r02', cfg, wf, st, BRIEF)
    finally:
        autopick.pick = _pick
    rec = st['creatures'][code]
    rec['brief'] = BRIEF
    best = next(s for s in rec['seeds'] if s['seed'] == rec['pick'])
    if not best.get('checks', {}).get('species', {}).get('pass') or not best['eligible']:
        rec['flags'].append('BEETLE?')
    ov.save_state(st)
    return True


def redo_swaps(st, code):
    """Delete and remake the 4 colour swaps of a re-picked hybrid."""
    for e in ELEMENTS_OTHER:
        for s in ('.png', '_raw.png'):
            f = os.path.join(ov.PROV, 'swaps', 'hybrid', f'{code}_{e}{s}')
            if os.path.isfile(f):
                os.remove(f)
    st.get('swaps', {}).pop(code, None)
    ov.SHEETS = ro.SHEETS
    ov.swaps([('hybrid', code, ro.prov(code, '_raw.png'))], st, f'hybrid swaps (brief {BRIEF})')
    st['swaps'][code]['brief031'] = True
    ov.save_state(st)


def gpu():
    ov.take_lock()
    ov.wait_for_comfy(max_min=5)
    st = ov.load_state()
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    autopick.clip_model()
    t0 = time.time()
    ov.log(f'=== brief {BRIEF}: v1 art fixes, pid {os.getpid()} ===')
    failed = []
    for code in list(REPICKS) + list(REWRITES):
        try:
            repick(code, cfg, st) if code in REPICKS else rewrite(code, cfg, wf, st)
            if code.startswith('hybrid_') and not st.get('swaps', {}).get(code, {}).get('brief031'):
                redo_swaps(st, code)
        except SystemExit:
            raise
        except Exception as e:
            failed.append(code)
            ov.log(f'{code}: FAILED {type(e).__name__}: {e}')
            with open(ov.LOG, 'a', encoding='utf8') as f:
                f.write(traceback.format_exc())
    ov.write_index(st)
    sheets()
    ov.log(f'=== brief {BRIEF} finished in {(time.time() - t0) / 60:.0f} min, {len(failed)} failed: {failed} ===')


def sheets():
    ro.sheet([('repick', c, BRIEF) for c in REPICKS] + [('auto', c) for c in REWRITES],
             f'Brief {BRIEF} v1 fixes: re-picks (NEW styled | OLD) and Crawler r02 rewrites (auto-pick; seeds closer to '
             f'the wrong animal than "{BEETLE}" fail). Provisional, needs Eugene', 'v1_fixes.png')


if __name__ == '__main__':
    {'gpu': gpu, 'sheets': sheets}[sys.argv[1]]()
