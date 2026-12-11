# 094: Store and site cover (5 versions)

**Status:** done (report 115, 2026-12-12)
**Written:** 2026-12-12 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
A new cover for Monster Fusion Tycoon, used on the studio site's game card and later as the store graphic. Eugene asked for the wordmark with an Ember, a Grove and a Frost monster in front with an "oh yeah!" expression, five versions, and he picks the best. ComfyUI redraws approved monsters (img2img) with happy open-mouth faces; code adds the background and wordmark.

## Do
1. Check out branch `art/store-cover` (already pushed by chat; it holds this brief, the prompt files, the starting images and the layout script).
2. Make sure ComfyUI is running, then run the five prompt files as one batch, exactly as written:
   `python tools/art/comfy_style_v2.py --batch _prompts/marketing/mft_cover_v1/mft_cover_v1_r01.json _prompts/marketing/mft_cover_v2/mft_cover_v2_r01.json _prompts/marketing/mft_cover_v3/mft_cover_v3_r01.json _prompts/marketing/mft_cover_v4/mft_cover_v4_r01.json _prompts/marketing/mft_cover_v5/mft_cover_v5_r01.json`
   That is 10 images (5 versions × denoise 0.45 and 0.55, seed 1111).
3. Lay out all 10 as covers (use the outlined `<name>.png` from each run folder, not `_raw`):
   `python tools/art/compose_cover.py <the 10 outlined pngs> --out-dir output/monster-fusion/brief094`
4. Copy `output/monster-fusion/brief094/cover_sheet.jpg` and the 10 `*_cover.jpg` files into `_reports/brief094/` and commit them, so chat can see them from the branch.

## Done when
`_reports/brief094/cover_sheet.jpg` shows 10 numbered covers, each with the wordmark on top and three monsters below, and `bash tools/check.sh` passes.

## Out of scope
- Prompt files: never edit or reword them. If one looks wrong, report it.
- Picking a winner, `_final_art/`, the game's code, `dist/` and the studio site. Eugene picks from the sheet in chat.
- Frozen style configs and workflows.

## Read first
`_prompts/README.md`, `tools/art/compose_cover.py`.

## Housekeeping
Branch `art/store-cover`. Commit, then push this branch when done (never `main`, no PR, no merge). Time box: about 60 minutes; past it, stop and report where it got to. If a step fails twice, stop and report. Don't start another session, helper agent or scheduled task, and don't write new briefs. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, files changed with any outside the Do list flagged, run time, production deploys: 0). Mark this brief done; update `NOTES.md`.
