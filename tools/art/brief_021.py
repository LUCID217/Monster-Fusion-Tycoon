"""Brief 021: Wyrm review phase 1. Approve 18, 3 re-picks (provisional), 4 r02 design passes, sheet.

  <ComfyUI venv python> tools/art/brief_021.py approve   step 1 (CPU)
  <ComfyUI venv python> tools/art/brief_021.py gpu       steps 2-4 (needs ComfyUI)

The other 10 r02 snake files (kids, teens) are NOT run here: they wait for phase 2.
The 12 hybrids that use a Wyrm brute/tender/trickster Ember teen are on hold (not touched).
"""
import os, sys

sys.path.insert(0, os.path.dirname(__file__))
import overnight_015 as ov  # noqa: E402
import comfy_style_v2 as v2  # noqa: E402
import review_ops as ro  # noqa: E402

BRIEF = '021'
APPROVE = ['wyrm_brute_baby', 'wyrm_guardian_baby', 'wyrm_seer_baby',
           'wyrm_brute_kid', 'wyrm_guardian_kid', 'wyrm_seer_kid',
           'wyrm_brute_frost_teen', 'wyrm_brute_tide_teen',
           'wyrm_guardian_ember_teen', 'wyrm_guardian_stone_teen', 'wyrm_guardian_tide_teen',
           'wyrm_seer_ember_teen', 'wyrm_seer_stone_teen', 'wyrm_seer_frost_teen', 'wyrm_seer_tide_teen',
           'wyrm_seer_grove_teen', 'wyrm_tender_frost_teen', 'wyrm_tender_tide_teen']
REPICKS = [('wyrm_brute_stone_teen', 3333), ('wyrm_brute_grove_teen', 2222), ('wyrm_guardian_frost_teen', 4444)]
DESIGNS = [('wyrm_tender_baby', 'r02'), ('wyrm_trickster_baby', 'r02'),
           ('wyrm_brute_ember_teen', 'r02'), ('wyrm_guardian_grove_teen', 'r02')]


def gpu():
    ov.wait_for_comfy(max_min=2)
    st = ov.load_state()
    cfg, wf = v2.load()
    v2.load_outline(cfg)
    ov.log(f'=== brief {BRIEF} (Wyrm review phase 1) ===')
    for code, seed in REPICKS:
        ro.repick(code, seed, cfg, st, BRIEF)
    for code, rev in DESIGNS:
        ro.design_only(code, rev, cfg, wf, BRIEF)
    ov.write_index(st)
    ro.fix_sheet(REPICKS, DESIGNS, 'Brief 021 Wyrm fixes: re-picks (NEW left, OLD right) and r02 design passes '
                 '(legless snake babies, perentie, frill-necked lizard): chat picks', 'wyrm_fixes.png', BRIEF)
    ov.overview_sheet('wyrm', ov.body_codes('wyrm'), os.path.join(ro.SHEETS, '00_wyrm_overview.png'))
    ov.log(f'=== brief {BRIEF} GPU steps done ===')


if __name__ == '__main__':
    {'approve': lambda: ro.approve(APPROVE), 'gpu': gpu}[sys.argv[1]]()
