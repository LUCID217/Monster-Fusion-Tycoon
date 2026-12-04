"""Brief 025 part B: the Pouncer overnight chain. Unattended and resumable.

  <ComfyUI venv python> tools/art/brief_025.py gpu      the whole chain (needs ComfyUI)
  <ComfyUI venv python> tools/art/brief_025.py sheets   rebuild the review sheets only
  (tools/art/run_025.cmd runs `gpu` with the log in output/monster-fusion/brief025/console.log)

Order, and the only revisions it runs:
 1. Babies: brute, tender and trickster r01 have chat's pick in `review.pick`; only the style pass runs, on
    that seed of the brief 023 design run. guardian and seer r02: design pass, auto-pick, style.
 2. Kids r01 x5 (ref: the new baby raw), 3. teens r01 x25 (ref: the new kid raw),
 4. colour swaps of the babies and kids, 5. hybrids r01 x20 (refs: the Ember teens), then their swaps,
 6. provisional INDEX, 7. review sheets in _final_art/_provisional/_REVIEW_SHEETS/.

Refs: ONLY the refs in each prompt file's `ipadapter` block, as written. resolve_refs() has no substitutes
(no Wyrm master or Wyrm fallback), and check_refs() stops a creature whose refs differ from its file.
Prompt files are never edited. Nothing is approved and brief 009 is not ticked here.
"""
import json, os, shutil, sys, time, traceback

sys.path.insert(0, os.path.dirname(__file__))
import overnight_015 as ov  # noqa: E402
import comfy_style_v2 as v2  # noqa: E402
import review_ops as ro  # noqa: E402

BRIEF = '025'
CLASSES = ['brute', 'guardian', 'tender', 'seer', 'trickster']
ELEMENTS = ['ember', 'stone', 'frost', 'tide', 'grove']
CHAT_PICKS = {'pouncer_brute_baby': 8888, 'pouncer_tender_baby': 8888, 'pouncer_trickster_baby': 4444}  # brief 025 B1
R02_BABIES = ['pouncer_guardian_baby', 'pouncer_seer_baby']
KIDS = [f'pouncer_{c}_kid' for c in CLASSES]
TEENS = [f'pouncer_{c}_{e}_teen' for c in CLASSES for e in ELEMENTS]
PAIRS = ['avian_pouncer', 'pouncer_beast', 'pouncer_crawler', 'pouncer_construct']
HYBRIDS = [f'hybrid_{p}_{c}' for p in PAIRS for c in CLASSES]
BABIES = [f'pouncer_{c}_baby' for c in CLASSES]
REV = {**{c: 'r01' for c in CHAT_PICKS}, **{c: 'r02' for c in R02_BABIES},
       **{c: 'r01' for c in KIDS + TEENS + HYBRIDS}}
FORBIDDEN = (ov.WYRM_MASTER, ov.WYRM_FALLBACK)  # compared against, never read as a file


def check_refs(code, rev, refs):
    """The refs going to ComfyUI must be exactly the prompt file's refs, in order, with no Wyrm art."""
    pf = json.load(open(ro.prompt_path(code, rev), encoding='utf8'))
    want = pf['ipadapter'].get('refs', [])
    got = [r['repo_path'] for r in refs]
    if got != want:
        raise RuntimeError(f'{code} {rev}: refs {got} differ from the prompt file {want}')
    bad = [r for r in got if r in FORBIDDEN or 'wyrm' in r.lower()]
    if bad:
        raise RuntimeError(f'{code} {rev}: Wyrm ref {bad} refused (brief 025)')


_resolve = ov.resolve_refs


def strict_resolve(cfg, pf, flags):
    refs, ip = _resolve(cfg, pf, flags)
    check_refs(pf['code'], pf['revision'], refs)
    return refs, ip


ov.resolve_refs = strict_resolve  # every pass in this chain goes through the check


def done(st, code):
    r = st['creatures'].get(code, {})
    return (r.get('status') == 'done' and r.get('brief') == BRIEF
            and os.path.isfile(ro.prov(code)) and os.path.isfile(ro.prov(code, '_raw.png')))


def style_chat_pick(code, cfg, st):
    """B1: the r01 style pass on chat's pick (review.pick) from the brief 023 design run."""
    import autopick
    rev = 'r01'
    path = ro.prompt_path(code, rev)
    raw = open(path, 'rb').read()
    pf = json.loads(raw.decode('utf8'))
    seed = pf['review'].get('pick')
    if seed != CHAT_PICKS[code]:
        raise RuntimeError(f'{code}: review.pick is {seed}, brief 025 says {CHAT_PICKS[code]}')
    refs, ip_inputs = ov.resolve_refs(cfg, pf, [])
    run = os.path.join(ov.RUNS, f'{code}_{rev}')
    m023 = json.load(open(os.path.join(run, 'manifest.json'), encoding='utf8'))
    if m023.get('ipadapter_refs') != [r['repo_path'] for r in refs]:
        raise RuntimeError(f'{code}: the brief 023 design run used other refs than the prompt file')
    scored = autopick.score_runs([run], pf['positive'], v2.file_element(pf))
    best = next(r for r in scored if r['seed'] == seed)
    ov.log(f'{code} {rev}: style pass on chat pick {seed} (brief {BRIEF})')
    out = os.path.join(ov.RUNS, f'{code}_{rev}_style')
    png, png_raw = ov.style(cfg, path, raw, pf, refs, ip_inputs, best, out)
    mpath = os.path.join(out, 'manifest.json')
    m = json.load(open(mpath, encoding='utf8'))
    m['brief'] = f'{BRIEF} chat pick'
    m['style_pass']['picked_by'] = f'chat (review.pick in {os.path.basename(path)}, brief {BRIEF})'
    json.dump(m, open(mpath, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
    st['creatures'][code] = {'code': code, 'body': 'pouncer', 'status': 'done', 'brief': BRIEF, 'flags': [],
                             'prompt_file': ro.rel(path), 'pick': seed, 'pick_reason': 'chat pick (review.pick)',
                             'score': best['score'], 'clip': best['clip'],
                             'seeds': [ro._seed_rec(r) for r in scored], 'design_runs': [ro.rel(run)],
                             'style_run': ro.rel(out), 'denoise': pf['style_pass']['denoise'], 'started': ro.TODAY}
    os.makedirs(os.path.dirname(ro.prov(code)), exist_ok=True)
    shutil.copyfile(png_raw, ro.prov(code, '_raw.png'))
    shutil.copyfile(png, ro.prov(code))
    ov.save_state(st)


def run_one(code, cfg, wf, st, failed):
    if done(st, code):
        return
    t = time.time()
    try:
        os.makedirs(os.path.dirname(ro.prov(code)), exist_ok=True)
        if code in CHAT_PICKS:
            style_chat_pick(code, cfg, st)
        else:
            ro.auto_creature(code, REV[code], cfg, wf, st, BRIEF)
            st['creatures'][code]['brief'] = BRIEF
        st['creatures'][code]['seconds'] = round(time.time() - t)
        ov.save_state(st)
    except SystemExit:
        raise
    except Exception as e:
        failed.append(code)
        ov.log(f'{code}: FAILED {type(e).__name__}: {e}')
        with open(LOG, 'a', encoding='utf8') as f:
            f.write(traceback.format_exc())
        st['creatures'][code] = {'code': code, 'body': ov.body_of(code), 'status': 'failed', 'brief': BRIEF,
                                 'flags': [f'error: {type(e).__name__}: {e}'], 'started': ro.TODAY}
        ov.save_state(st)


LOG = ov.LOG


def swaps(st):
    ov.SHEETS = ro.SHEETS  # the swap strip sheets go with the other review sheets
    stage = [('pouncer', c, ro.prov(c, '_raw.png')) for c in BABIES + KIDS if os.path.isfile(ro.prov(c, '_raw.png'))]
    ov.swaps(stage, st, 'pouncer swaps')
    hy = [('hybrid', c, ro.prov(c, '_raw.png')) for c in HYBRIDS if os.path.isfile(ro.prov(c, '_raw.png'))]
    if hy:
        ov.swaps(hy, st, 'pouncer hybrid swaps')  # writes hybrid_colour_swaps.png: renamed below
        src = os.path.join(ro.SHEETS, 'hybrid_colour_swaps.png')
        if os.path.isfile(src):
            os.replace(src, os.path.join(ro.SHEETS, 'hybrid_pouncer_colour_swaps.png'))


def gpu():
    ov.take_lock()
    ov.wait_for_comfy(max_min=5)
    st = ov.load_state()
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    import autopick
    autopick.clip_model()
    t0 = time.time()
    ov.log(f'=== brief {BRIEF}: Pouncer overnight chain, pid {os.getpid()} ===')
    failed = []
    for code in BABIES:
        run_one(code, cfg, wf, st, failed)
    for code in KIDS:
        run_one(code, cfg, wf, st, failed)
    for code in TEENS:
        run_one(code, cfg, wf, st, failed)
    ov.log('--- pouncer colour swaps ---')
    swaps(st)
    ov.write_index(st)
    sheets()
    for code in HYBRIDS:
        run_one(code, cfg, wf, st, failed)
    ov.log('--- pouncer hybrid colour swaps ---')
    swaps(st)
    ov.write_index(st)
    sheets()
    st.setdefault('brief025', {})['last_session_seconds'] = round(time.time() - t0)
    ov.save_state(st)
    ov.log(f'=== brief {BRIEF} chain finished in {(time.time() - t0) / 60:.0f} min, '
           f'{len(failed)} failed: {failed} ===')


def sheets():
    st = ov.load_state()
    S = ro.SHEETS
    ov.review_sheet(BABIES, st, 'Pouncer babies (brute/tender/trickster: chat pick; guardian/seer r02: auto-pick)',
                    os.path.join(S, 'pouncer_babies.png'))
    ov.review_sheet(KIDS, st, 'Pouncer kids r01', os.path.join(S, 'pouncer_kids.png'))
    for c in CLASSES:
        ov.review_sheet([t for t in TEENS if t.startswith(f'pouncer_{c}_')], st, f'Pouncer {c} teens r01',
                        os.path.join(S, f'pouncer_{c}_teens.png'))
    ov.overview_sheet('pouncer', BABIES + KIDS + TEENS, os.path.join(S, '00_pouncer_overview.png'))
    rows = []
    for c in BABIES + KIDS:
        names = [os.path.join(ov.PROV, 'swaps', 'pouncer', f'{c}_{e}.png') for e in ELEMENTS[1:]]
        if os.path.isfile(ro.prov(c)) and all(os.path.isfile(n) for n in names):
            rows.append((c, ro.prov(c), names))
    if rows:
        ov.swap_sheet('pouncer', rows, os.path.join(S, 'pouncer_colour_swaps.png'))
    for p in PAIRS:
        ov.review_sheet([h for h in HYBRIDS if h.startswith(f'hybrid_{p}_')], st, f'hybrid {p} r01',
                        os.path.join(S, f'hybrid_{p}.png'))


if __name__ == '__main__':
    {'gpu': gpu, 'sheets': sheets}[sys.argv[1]]()
