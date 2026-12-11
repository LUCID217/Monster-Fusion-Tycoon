# 089: Non-creature style test (store items)

**Status:** done (report 107, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene, 11 Dec:** yes to a non-creature style test, so the store's ~8 paid items (and later the library remake) can be made in ComfyUI.

## Goal
Find out whether style v2's two passes give clean, on-brand item icons (no creature, no face). Four test items, art only, all provisional.

## Do
1. ComfyUI must be running on this PC (`tools/art/comfy_url.py`). If it isn't, stop and say so.
2. **Design pass**, the four test files exactly as written (never edit or reword a prompt file):
   ```
   python tools/art/comfy_style_v2.py --batch _prompts/store/*/*_t01.json --out output/monster-fusion/brief089/store_items_design.png
   ```
3. **Style pass on every design seed** (this is a test, so there's no pick): for each file and each of its four seeds,
   ```
   python tools/art/comfy_style_v2.py --prompt-file _prompts/store/<code>/<code>_t01.json --style-pass --pick <seed>
   ```
   Each gives two results (denoise 0.55 and 0.65).
4. One sheet per item: the 4 design seeds on top, their style results below, labelled with seed and denoise, in `output/monster-fusion/brief089/`. Put an existing Grok item (the relic or essence icon from `assets/`) at the left of each row for comparison.
5. Nothing moves into `_final_art/` or `assets/`; no game code changes.

## Done when
- The design sheet and four style sheets are in `output/monster-fusion/brief089/`.
- The report lists the sheet paths, any run that failed, and one line per item: does any result read clearly at 48 px (yes/no)?

## Out of scope
- Prompt files (chat writes them), game code, `js/`, `dist/`, `assets/`, `_final_art/`, `tools/check.sh`.
- Any push to `main`, merge or deploy.

## Housekeeping
- Branch `art/store-style-test` from `origin/main`. Commit the four prompt files (unchanged), this brief and the report. Push that branch only.
- Outputs stay out of git. Report with the next free number (Production deploys: 0). Mark this brief done.
