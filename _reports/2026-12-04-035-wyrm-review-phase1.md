# 035: Brief 021, Wyrm review phase 1

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed) · **Runner:** `tools/art/brief_021.py` with the new shared `tools/art/review_ops.py` (approve, re-pick, design-only, fix sheet), which can be reused for Crawler, Construct and hybrids.

## Done
1. **18 Wyrm creatures approved** into `_final_art/creatures/wyrm/`. Brief 009 items 71, 72, 74, 76, 77, 79, 83, 84, 86, 87, 89, 93, 94, 96, 97, 98, 99, 100 are ticked with "Approved:" lines, there are 18 new INDEX rows and `gallery.png` is rebuilt. **Brief 009: 88 ticked.**
2. **Re-picks** (r01 `style_pass` as written, provisional; the history and manifests record the replaced seed):
   - `wyrm_brute_stone_teen`: 8888 → 3333 (denoise 0.65)
   - `wyrm_brute_grove_teen`: 8888 → 2222 (0.65)
   - `wyrm_guardian_frost_teen`: 2222 → 4444 (0.70)
3. **r02 design passes** (4 seeds each, no pick, no style) in `output/monster-fusion/brief015/runs/<code>_r02/`: `wyrm_tender_baby`, `wyrm_trickster_baby`, `wyrm_brute_ember_teen` (perentie), `wyrm_guardian_grove_teen` (frill-necked lizard). The other 10 r02 snake files were **not run** (they wait for phase 2).
4. **Sheet:** `_final_art/_provisional/_REVIEW_SHEETS/wyrm_fixes.png` (the re-picks with new and old side by side, and the 4 design passes, each with 64px previews). `00_wyrm_overview.png` was refreshed too.
5. **Hold:** the 12 hybrids that use the Wyrm brute, tender or trickster Ember teen were not touched.

## First look (for chat; not decisions)
- **Tender baby r02:** all 4 seeds are legless snakes. 2222 has a small leaf, and 4444 and 8888 are coiled.
- **Trickster baby r02:** 2222 is legless. 3333 is mostly legless (check its base). **4444 and 8888 grew legs.**
- **Perentie r02:** all 4 are clear monitor lizards on 4 legs.
- **Frill-necked lizard r02:** **no seed shows a neck frill.** 3333 has back spines, and 4444 leans toward crocodile.

## Failed
- Nothing. All steps ran first time.

## Checks
- `bash tools/check.sh`: all green, CHECK: OK.
