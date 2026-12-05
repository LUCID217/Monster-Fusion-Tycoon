# 031: Brief 017, Beast review fixes

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed) · **Runner:** `tools/art/brief_017.py`

## Done
1. **32 Beast creatures approved.** `<code>.png` and `_raw.png` were copied to `_final_art/creatures/beast/`. Brief 009 items 36–70 are ticked except 50, 57 and 66, each with an "Approved:" line (design seed, style seed and denoise). There are 32 new rows in `_final_art/creatures/INDEX.md` and `gallery.png` was rebuilt. **Brief 009 ticks: 67** (Avian 35 + Beast 32). The Beast colour swaps were not touched.
2. **Re-picks** (r01 `style_pass` as written, seed 1111, denoise 0.65):
   - `beast_trickster_ember_teen`: 8888 → **3333**. New style run: `output/monster-fusion/brief015/runs/beast_trickster_ember_teen_r01_style_s3333/`.
   - `beast_brute_grove_teen`: 8888 → **4444**. New style run: `.../beast_brute_grove_teen_r01_style_s4444/`.
   - Each manifest's `style_pass.picked_by` records Eugene's re-pick and the replaced seed. `state.json` keeps a `history` entry pointing at the old style run, and the old runs are kept.
   - **Downstream hybrids** were rerun with the new kangaroo as a parent ref and auto-picked: avian_beast 8888→2222, wyrm_beast 4444→2222, beast_construct 3333→4444, beast_crawler 3333→4444. The old run folders were renamed `*_pre017`, not deleted.
3. **Wombat r02** (`beast_tender_stone_teen_r02.json`): design pass only, seeds 2222/3333/4444/8888, in `output/monster-fusion/brief015/runs/beast_tender_stone_teen_r02/`. Not picked and not styled. All 4 seeds are low and on all fours (r01 gave upright quokkas). 3333 and 4444 read most like a wombat; 2222 and 8888 lean toward capybara.
4. **Sheets**, all in `_final_art/_provisional/_REVIEW_SHEETS/`:
   - `beast_fixes.png` (the re-picks with new and old side by side, plus the 4 wombat seeds)
   - `hybrid_avian_beast.png`, `hybrid_wyrm_beast.png`, `hybrid_beast_construct.png`, `hybrid_beast_crawler.png`
   - `00_beast_overview.png` and `00_hybrid_overview.png` were also refreshed.
5. **Housekeeping:** `_final_art/_provisional/INDEX.md` had **no duplicate rows**: 170 rows, one per code, checked with `uniq -d`. Nothing needed removing. The index now shows the new picks, with the re-picks flagged. No prompt file was edited.

## Checks
- `bash tools/check.sh`: all green, CHECK: OK. No game code changed.

## Notes / blocked
- ComfyUI Desktop is currently on **port 8189**, not 8188. `brief_017.py` defaults to 8189 (it can be overridden with `COMFY_API`). `overnight_015.py` still hard-codes 8188.
- The `_REVIEW_SHEETS/` folder (about 55 MB of PNGs) is **not committed**. It was untracked before this brief. Committing it is Eugene's call.

## Needs Eugene / chat
- Confirm the 2 re-picks from `beast_fixes.png` (then Code approves them and ticks items 50 and 66).
- Pick a wombat r02 seed (then Code runs the style pass).
- The 4 rerun Trickster hybrids get reviewed along with the other hybrids.
