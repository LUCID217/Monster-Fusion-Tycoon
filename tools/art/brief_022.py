"""Brief 022: Wyrm phase 2. Approve 2, style chat's 3 picks, snake chain with a leg check, 2 design
passes (one without IP-Adapter), rerun the 12 held Wyrm hybrids, sheets.

  <ComfyUI venv python> tools/art/brief_022.py approve   step 1 (CPU)
  <ComfyUI venv python> tools/art/brief_022.py gpu       steps 2-6 (needs ComfyUI); resumable
"""
import os, sys

sys.path.insert(0, os.path.dirname(__file__))
import overnight_015 as ov  # noqa: E402
import comfy_style_v2 as v2  # noqa: E402
import review_ops as ro  # noqa: E402

BRIEF = '022'
APPROVE = ['wyrm_brute_stone_teen', 'wyrm_guardian_frost_teen']
PICKS = [('wyrm_tender_baby', 2222), ('wyrm_trickster_baby', 2222), ('wyrm_brute_ember_teen', 3333)]
KIDS = ['wyrm_tender_kid', 'wyrm_trickster_kid']
TEENS = ['wyrm_tender_ember_teen', 'wyrm_tender_stone_teen', 'wyrm_tender_grove_teen',
         'wyrm_trickster_ember_teen', 'wyrm_trickster_stone_teen', 'wyrm_trickster_frost_teen',
         'wyrm_trickster_tide_teen', 'wyrm_trickster_grove_teen']
DESIGNS = [('wyrm_brute_grove_teen', 'r02'), ('wyrm_guardian_grove_teen', 'r03')]
PAIRS = ['avian_wyrm', 'wyrm_beast', 'wyrm_construct', 'wyrm_crawler']
HYBRIDS = [f'hybrid_{p}_{c}' for p in PAIRS for c in ('brute', 'tender', 'trickster')]


def done_in_brief(st, code, rev):
    r = st['creatures'].get(code, {})
    return r.get('prompt_file', '').endswith(f'_{rev}.json') and any(h.get('brief') == BRIEF for h in r.get('history', []))


def gpu():
    ov.wait_for_comfy(max_min=2)
    st = ov.load_state()
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    ov.log(f'=== brief {BRIEF} (Wyrm phase 2) ===')
    for code, seed in PICKS:
        ro.repick(code, seed, cfg, st, BRIEF, revision='r02')
    for code in KIDS + TEENS:  # kids first: the teens' refs are the new kid raws
        if not done_in_brief(st, code, 'r02'):
            ro.auto_creature(code, 'r02', cfg, wf, st, BRIEF, leg_check=True)
    for code, rev in DESIGNS:
        if not os.path.isfile(os.path.join(ov.RUNS, f'{code}_{rev}', 'manifest.json')):
            ro.design_only(code, rev, cfg, wf, BRIEF)
    for code in HYBRIDS:
        ro.rerun_auto(code, cfg, wf, st, BRIEF)
    ov.write_index(st)
    sheets()
    ov.log(f'=== brief {BRIEF} GPU steps done ===')


def sheets():
    ro.sheet([('repick', c, BRIEF) for c, _ in PICKS] + [('auto', c) for c in KIDS + TEENS] +
             [('design', c, r) for c, r in DESIGNS],
             'Brief 022 Wyrm phase 2: styled picks (provisional) | snake chain auto-picks with P(legless) '
             '(green >= 0.6) | design passes (chat picks)', 'wyrm_phase2.png')
    st = ov.load_state()
    for p in PAIRS:
        codes = [c for c in ov.hybrid_codes() if c.startswith(f'hybrid_{p}_')]
        ov.review_sheet(codes, st, f'hybrid {p} (brute/tender/trickster rerun in brief 022)',
                        os.path.join(ro.SHEETS, f'hybrid_{p}.png'))
    ov.overview_sheet('wyrm', ov.body_codes('wyrm'), os.path.join(ro.SHEETS, '00_wyrm_overview.png'))
    ov.overview_sheet('hybrid', ov.hybrid_codes(), os.path.join(ro.SHEETS, '00_hybrid_overview.png'))


if __name__ == '__main__':
    {'approve': lambda: ro.approve(APPROVE), 'gpu': gpu, 'sheets': sheets}[sys.argv[1]]()
