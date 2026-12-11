# 083: Construct teens, r02 design pass and style pass for the five picks

**Status:** done (report 108, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene, 11 Dec:** yes to chat's shortlist from the brief 078 sheets, and yes to r02 for the rest.

## Goal
Brief 078's sheets (report 100 on `art/construct-teens`) gave five usable designs. The other 16 Construct teens came out as generic humanoid bots. This brief runs (a) the design pass for the 16 r02 prompt files and (b) the style pass for the five picks. Art only; every result stays provisional until Eugene has seen it.

## Picks from 078 (style pass)
| Creature | Seed | Object |
|---|---|---|
| construct_trickster_grove_teen r01 | 4444 | cuckoo clock |
| construct_seer_frost_teen r01 | 2222 and 3333 (Eugene picks after the style pass) | snow globe |
| construct_brute_grove_teen r01 | 3333 | log golem |
| construct_seer_tide_teen r01 | 2222 | lighthouse |

## Do
1. ComfyUI must be running on this PC (`tools/art/comfy_url.py`). If it isn't, stop and say so.
2. **Style pass** for the picks above, exactly as each r01 file's `style_pass` says, the same way as earlier style passes (`_prompts/README.md`, brief 016). One output per pick (two for the Frost Seer). Put them on one sheet: `output/monster-fusion/brief083/construct_teen_style_picks.png`.
3. **Design pass** for the 16 r02 files, exactly as written. **Never edit, reword or rewrite a prompt file.** One batch per class, so each sheet is one class:
   ```
   python tools/art/comfy_style_v2.py --batch _prompts/construct/construct_brute_*_teen/*_r02.json --out output/monster-fusion/brief083/construct_brute_teens_r02.png
   ```
   Then the same for guardian, seer, tender and trickster (Seer and Trickster have only the r02 files that exist). The r02 files have no reference image (`ipadapter.refs` empty), like the Pouncer t01 files.
4. No auto-pick; nothing moved into `_final_art/`.

## Done when
- One style sheet and five r02 design sheets in `output/monster-fusion/brief083/`, with seed labels.
- The report lists the sheet paths and any run that failed, plus one line per r02 creature: does any seed read as the named object with a face (yes/no)?

## Out of scope
- Prompt files (chat writes them), game code, `js/`, `dist/`, `_final_art/`, `tools/check.sh`.
- Any push to `main`, merge or deploy.

## Housekeeping
- Branch `art/construct-teens`. Commit the 16 r02 files (written by chat; commit them unchanged), this brief and the report. Push that branch only.
- Outputs stay out of git, as for every art run.
- Report with the next free number after 103 (Production deploys: 0). Mark this brief done.
