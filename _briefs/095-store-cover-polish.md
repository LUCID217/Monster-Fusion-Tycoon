# 095: Store cover polish pass (#10)

**Status:** done (report 116, 2026-12-12)
**Written:** 2026-12-12 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Eugene picked cover #10 from brief 094 (red panda, parrot, snow leopard; `mft_cover_v5`, denoise 0.55). The faces stayed calm, so this pass redraws that pick at stronger settings to get big open "oh yeah!" grins. 6 images.

## Do
1. Stay on branch `art/store-cover`. If brief 094's work isn't committed yet, commit it first.
2. Run the prompt file exactly as written:
   `python tools/art/comfy_style_v2.py --prompt-file _prompts/marketing/mft_cover_v5/mft_cover_v5_r02.json`
3. Lay out all 6 results (the outlined `<name>.png`, not `_raw`):
   `python tools/art/compose_cover.py <the 6 outlined pngs> --out-dir output/monster-fusion/brief095`
4. Copy `output/monster-fusion/brief095/cover_sheet.jpg` and the 6 `*_cover.jpg` into `_reports/brief095/` and commit.

## Done when
`_reports/brief095/cover_sheet.jpg` shows 6 numbered covers, and `bash tools/check.sh` passes.

## Out of scope
Editing prompt files, picking a winner, `_final_art/`, game code, `dist/`, the studio site.

## Read first
This brief only.

## Housekeeping
Branch `art/store-cover`. Commit, then push this branch when done (never `main`, no PR, no merge). Time box: about 30 minutes; past it, stop and report. If a step fails twice, stop and report. Don't start another session, helper agent or scheduled task, and don't write new briefs. Short report in `_reports/` (Done, Blocked, Needs Eugene, files changed, run time, production deploys: 0). Mark this brief done; update `NOTES.md`.
