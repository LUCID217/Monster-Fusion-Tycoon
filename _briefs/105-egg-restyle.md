# 105: Restyle the 7 eggs in the monsters' game-art style (pictures only)

**Status:** done 2026-12-13 (report 125); waiting on Eugene's picks
**Written:** 2026-12-13 by Claude (chat). Run on Eugene's laptop (ComfyUI), from a prompt he pastes that says CONFIRMED, **after brief 103 has finished** (both use the GPU).
**Eugene's answer (13 Dec, in chat):** replace the old Grok-era eggs; "same idea, new style": keep each egg's design (flame, snowflake, leaf, pebbles, droplet, question-mark crack, gold swirls) redrawn cel-shaded with the plum outline, to match the monsters. This brief makes the options to pick from. Nothing in the game changes yet.

## On this branch
`art/egg-restyle` (from `main`) holds this brief and 7 prompt files written by Claude (chat): `_prompts/eggs/egg_<element>/egg_<element>_r01.json` for ember, frost, grove, stone, tide, mystery and radiant. Each is img2img from the current egg (`assets/eggs/egg_<element>.png`) at denoise 0.55 and 0.65, 3 seeds, with the style reference and weight in the file.

## Before you start
1. No other Claude Code session may be open on this folder, and brief 103 must not be running. Note the branch the folder is on now; you will switch back to it at the end.
2. If `git status` shows a change to a tracked file, stop and list them. `git fetch origin art/egg-restyle` and `git switch art/egg-restyle`.
3. ComfyUI must answer at `http://127.0.0.1:8188`; if not, stop: "Start ComfyUI, then run 105 again."

## Do
1. Run each prompt file with the ComfyUI venv python: `tools/art/comfy_style_v2.py --prompt-file _prompts/eggs/egg_<element>/egg_<element>_r01.json`. The init images have transparent backgrounds: composite them onto plain white before encoding, as the files say (if the tool doesn't do that already, do it in a scratch copy outside `assets/`, never by editing the original egg). Never edit a prompt file; if one looks wrong, report it.
2. Cut out and add the usual 14 px plum outline, the same as the creatures.
3. **One sheet:** `output/eggs/egg_restyle_r01_sheet.png`. One row per egg: the current egg, then the 6 options (3 seeds × 2 denoise), labelled, each at least 256 px, plus each at 64 px (shop size) under it.
4. Your pick per egg, marked as yours, not Eugene's: same design as the old egg, reads clearly at 64 px, matches the monsters' style, one clean egg shape.

## Done when
All 7 files have run, the sheet exists, `git status` shows no tracked game file changed, and `bash tools/check.sh` passes.

## Out of scope
Replacing `assets/eggs/` or anything the game loads (that waits for Eugene's picks), game code, other art, editing prompt files, any push other than this branch, `main`, Netlify.

## Rules and housekeeping
About 45 minutes. Two strikes and stop. No other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions. Commit this brief marked done and the report on `art/egg-restyle` and push that branch only; the pictures stay in `output/` and aren't committed. Report `_reports/2026-12-13-NNN-egg-restyle.md` (next free number across every branch): Done, the sheet path, your picks, Needs Eugene (pick per egg, or "none good, why"), Playbook, run time, Production deploys: 0. Switch the folder back to the branch it was on at the start.
