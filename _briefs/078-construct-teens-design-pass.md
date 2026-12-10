# 078: Construct teens, design pass (own body shape per element)

**Status:** done (report 100, 2026-12-10)
**Written:** 2026-12-10 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene, 10 Dec:** "construct its more work but each one should have its own body shape comfy ui".

## Goal
Today each Construct class uses one teen bot, recoloured for all five elements. This brief runs the design pass for 20 new teens (Frost, Grove, Stone and Tide for each class), so Eugene can pick one seed per creature from the sheets. Art only: no game code changes, and every result stays provisional.

## Do
1. ComfyUI must be running on this PC (`tools/art/comfy_url.py` finds it). If it isn't, stop and say so.
2. Run the 20 prompt files exactly as written. **Never edit, reword or rewrite a prompt file.** If one fails or looks wrong, report it. Run one batch per class, so each sheet is one class across four elements:
   ```
   python tools/art/comfy_style_v2.py --batch _prompts/construct/construct_brute_{frost,grove,stone,tide}_teen/*_r01.json --out output/monster-fusion/brief078/construct_brute_teens.png
   ```
   Then the same for guardian, seer, tender and trickster.
3. Add the existing Ember teen at the left of each row for comparison (`_final_art/_provisional/creatures/construct/construct_<class>_ember_teen.png`), using `tools/art/v2_contact_sheet.py` or a copy of the sheet.
4. No style pass, no auto-pick, nothing moved into `_final_art/`.

## Done when
- There are 5 contact sheets in `output/monster-fusion/brief078/`, each showing 4 elements × 4 seeds with seed labels, plus the Ember teen.
- The report lists the sheet paths and any run that failed.

## Out of scope
- Prompt files (Claude in chat writes them).
- Style passes and picks (they come after Eugene picks).
- Game code, `js/`, `dist/`, `_final_art/`.
- Any push, merge or deploy.

## Housekeeping
- Branch `art/construct-teens` from `origin/main`. Commit the 20 prompt files (written by chat; commit them unchanged) and the report.
- Outputs stay out of git, as for every art run.
- Report with the next free number (Production deploys: 0). No `tools/check.sh` is needed: no code changes.
- Mark this brief done.
