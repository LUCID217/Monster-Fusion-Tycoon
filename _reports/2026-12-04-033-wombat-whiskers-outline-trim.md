# 033: Brief 019, wombat whiskers + outline thin-bit trim

**Date:** 2026-12-04 · **Branch:** `claude/project-thread-nejp24` (not pushed) · **Runner:** `tools/art/brief_019.py`

## Headline: the trim also blunts real pointed tips
On approved art, the 9px opening removes more than hair-thin strays. It also rounds off **sharp tips that are genuine features**: bull horn tips, the emu's crest, owl ear-tuft points, tail tufts, the elephant's tail and trunk tip, and the baby bear's hair curl. The changes are small (a few px per tip), but they show on the diff sheet. **Approved art was not overwritten.** The trim is now on by default for every future outline (`configs/mft_style_v2.json` `outline.trim_px: 9`; `trim_px: 0` turns it off), so chat and Eugene should decide whether to keep it at 9, use a smaller kernel, or apply it only where it's asked for (as for the wombat).

## Done
1. **Outline trim** (`tools/art/outline.py`): `trim_thin()` takes an opening of the alpha (≥128) with a 9px disc, keeps pixels within 2px of it, and sets everything else to alpha 0 (removed, not redrawn). It runs inside `add_outline()` before the stroke, so the v2 pipeline, colour swaps and sheets all use it. The settings are in the v2 config and recorded in run manifests.
   - Re-outlined all **69** approved creatures from `_raw.png` into `output/monster-fusion/brief019/retrim/` (with `report.json`). **20 are over 0.2%:** avian_guardian_stone_teen 0.87%, avian_trickster_tide_teen 0.76%, avian_trickster_ember_teen 0.56%, beast_tender_ember_teen 0.55%, avian_brute_stone_teen 0.45%, avian_brute_ember_teen 0.42%, beast_brute_ember_teen 0.41%, avian_seer_ember_teen 0.39%, beast_trickster_stone_teen 0.39%, avian_seer_grove_teen 0.36%, beast_guardian_baby 0.33%, beast_tender_frost_teen 0.31%, beast_trickster_tide_teen 0.30%, beast_seer_baby 0.30%, beast_trickster_kid 0.28%, avian_trickster_kid 0.26%, beast_brute_grove_teen 0.26%, beast_brute_frost_teen 0.25%, avian_trickster_grove_teen 0.22%, avian_seer_stone_teen 0.21%.
   - Sheet: `_final_art/_provisional/_REVIEW_SHEETS/outline_trim_diff.png` (before | after | changed pixels in red).
2. **Wombat** (`beast_tender_stone_teen`, provisional):
   - The trim removed the far-side whiskers (1,349 px).
   - The near-side whiskers were inpainted: the mask is thin strokes more than 22 below an 11px median luminance, in the cheek box x 226–425, y 474–540, outside 44px of the nose centre, dilated 2px (2,347 px).
   - Outlined at 14px #2A2238, then 3 whiskers per side drawn in code on top: 4px #2A2238, lengths 90/110/90, angles +15/0/−15°, a 10% tip droop, roots ±44px from the nose-pad centre (192, 526), mirrored about x=192, anti-aliased by 4× supersampling.
   - The provisional `.png` and `_raw.png` (the cleaned raw) are replaced. All settings are in `output/monster-fusion/brief019/wombat/manifest.json`, along with a copy of the brief 018 source, the mask, the cleaned raw and the final.
3. **Sheet:** `_final_art/_provisional/_REVIEW_SHEETS/beast_wombat_whiskers.png` (old, the cleaned raw with the red mask as a muzzle zoom, the new version large, and 64px). **Not approved:** item 57 waits for Eugene.

## Didn't behave as described
- **OpenCV isn't installed** in ComfyUI's venv or the system Python. Adding it is a new dependency, which needs Eugene's sign-off, and it could pull a numpy change that breaks ComfyUI. So the inpaint is a numpy/scipy onion-peel fill plus diffusion smoothing instead of `cv2.inpaint` TELEA. The result is clean, but the fill left a slightly **squared-off edge on the cream cheek blaze** where the whiskers crossed it. It's hard to see at game size.
- I tuned the mask on a dry run. With 50px nose clearance a whisker stub was left at the nose pad, 1px dilation left pinkish fringes, and a box top of y=466 clipped the eye's lower lid. The final settings are listed above.
- The whiskers' 3/4 view: the far-side roots sit on the silhouette edge, so they cross the outline and stick out beyond it, as the brief asks.

## Checks
- `bash tools/check.sh`: all green, CHECK: OK. No game code changed.

## Needs Eugene / chat
- Decide on the trim default (see the headline).
- Approve or reject the wombat (item 57).
