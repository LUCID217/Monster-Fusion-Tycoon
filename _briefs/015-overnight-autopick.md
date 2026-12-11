# 015: Overnight auto-pick chain (Beast, Wyrm, Construct, Crawler, hybrids)

**Status:** closed 2026-12-11, superseded (Eugene, plan report 100 E9); was open (written 2026-12-03 with Eugene). Runs unattended overnight. Eugene reviews in the morning.

**Why:** Avian taught us the method (see `_prompts/LEARNINGS.md`). Each stage needs the previous stage's pick, so overnight the **runner picks automatically**. Eugene reviews finished sets in the morning, and any reject reruns only its own branch. Every seed is kept, so a re-pick only needs a style pass and the stages after it.

## Inputs
170 prompt files, all `"batch": "overnight-autopick"`:
- `_prompts/beast/`, `_prompts/wyrm/` and `_prompts/crawler/`: 5 babies, 5 kids and 25 teens each.
- `_prompts/construct/`: 5 babies, 5 kids and 5 Ember teens. The other Construct teens are colour swaps.
- `_prompts/hybrid/`: 50 hybrids.

Send every file exactly as written. Don't edit `_prompts/`. If a file can't run, log it and move on.

## 1. Order and dependencies
Per body, in the order **beast → wyrm → crawler → construct**: the 5 babies → the 5 kids (each needs its baby) → the teens (each needs its kid). After all four bodies, the 50 hybrids (each needs both parents' Ember teens; Avian parents come from `_final_art/creatures/avian/`).

**Make the run resumable.** Skip any output that already exists, so a crash, sleep or restart picks up where it left off.

## 2. Auto-pick (new: `tools/art/autopick.py`)
For each design pass (4 seeds), score each cut-out:
1. **Hard checks** (fail = not eligible):
   - Single figure: the largest alpha component is at least 85% of the total alpha area.
   - Not clipped: the alpha doesn't touch any edge within 8px.
   - Sensible size: alpha covers 12–75% of the canvas.
2. **Score:** CLIP similarity between the image and the file's `positive` (open_clip ViT-L-14 or ViT-B-32, whichever runs on the laptop). For non-Ember files, subtract a penalty for the fraction of orange or red-orange pixels (hue about 10–35°, saturation above 0.45).
3. Pick the highest-scoring eligible seed. If no seed is eligible, run 4 extra seeds (1212, 3434, 5656, 7878). If those fail too, take the best score anyway and **flag** it.
4. Record every seed's checks and scores, plus the pick and the reason, in the manifest.

Then run the file's `style_pass` on the pick, add the 14px #2A2238 code outline, and keep `_raw.png`.

## 3. Where results go
- **`_final_art/_provisional/creatures/<body>/<code>.png`** plus `_raw.png`. That's the next stage's IP-Adapter ref (the prompt files already point there). Hybrids go to `_final_art/_provisional/creatures/hybrid/`.
- **Don't** put anything in `_final_art/creatures/`, and **don't** tick anything in brief 009. Only Eugene's morning approval promotes a creature.
- `_final_art/_provisional/INDEX.md` lists one row per creature: code, pick seed, score, flags.

## 4. Colour swaps (CPU only, so run them first, before the GPU starts)
Add `tools/art/colour_swap.py`. It takes a finished Ember image (raw) and remaps warm hues (about 0–45°) onto each element palette (Stone #D9C7A7/#A88B62/#6B5640, Frost #E6F6FF/#9FD4F2/#4E8FC7, Tide #7FE0D8/#2BA6B5/#19607A, Grove #B8E07A/#6BB34A/#2F6E3A). It keeps lightness steps and leaves whites, greys, blacks, eyes and the outline alone. Then it re-adds the 14px outline.
- **Avian babies and kids (10 finished creatures):** swap to Stone/Frost/Tide/Grove. Output to `_final_art/_provisional/swaps/avian/<code>_<element>.png`, plus a sheet.
- **After the GPU run:** swap every provisional baby and kid (4 bodies) and the 5 Construct Ember teens. Those teen swaps are brief 009 items 117–120, 122–125, 127–130, 132–135 and 137–140.

## 5. Morning review sheets (`output/monster-fusion/brief015/sheets/`)
For each body: one sheet for babies, one for kids, and one per class for teens. Hybrids get one sheet per pair.
- Each row: the style result large, labelled with its code and **AUTO seed N**, then the 4 design seeds small, with the picked one outlined in a colour. Add the 64px version.
- Also make one **overview sheet per body**: every provisional creature, 64px and 256px, in the same grid as the Avian gallery.
- Put the colour-swap sheets next to them.

## 6. Report
`_reports/015-overnight.md` covers:
- Counts done, failed and flagged.
- Every flag: fallback seeds used, no eligible seed, a file error, a missing ref.
- The lowest 10 CLIP scores (the likeliest bad picks).
- Total runtime.

## 7. Housekeeping
- Commit after each body finishes and after hybrids, on the current branch. Don't push.
- Run `check.sh` once at the end only, not between steps. The flaky tutorial test is brief 014. Rerun it once if it fails, and note it in the report.
- If `assets/_reference/wyrm_master/wyrm_master_v1_clean.png` is missing, use `assets/_reference/style_v1/mft_ref_v1_wyrm.png` and flag it.
- Expected time: about 5–6 hours (around 870 images at roughly 22s, plus CPU steps).
