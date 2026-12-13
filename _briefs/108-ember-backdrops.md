# 108: Ember card backdrops, 6 rarity stages, with mock cards (pictures only)

**Status:** open
**Written:** 2026-12-13 by Claude (chat). Run on Eugene's laptop (ComfyUI), from a prompt he pastes that says CONFIRMED. One GPU job at a time: not while brief 105 or 106 is running.
**Eugene's answers (13 Dec, in chat):** the brief 104 particle effects read as "a disorganised mess at the high tiers". Redo cards as stitched layers: element backdrop art (illustrated in ComfyUI) per element × rarity stage, a soft glow, the clean monster cut-out, a frame by tier; class shown by its badge only. **Pilot: Ember, all stages, before the other elements.** Nothing in the game changes.

## On this branch
`art/ember-backdrops` (from `main`) holds this brief and 6 prompt files written by Claude (chat): `_prompts/backdrops/backdrop_ember_<n>_<tier>/…_r01.json`, n = 1 common … 6 mythic.

## Before you start
No other Claude Code session open on this folder; no other GPU brief running. Note the current branch and switch back at the end. Stop if any tracked file has uncommitted changes. `git fetch origin art/ember-backdrops`, `git switch art/ember-backdrops`. ComfyUI answers on port 8188 (set `COMFY_URL`; don't change the config).

## Do
1. Run each prompt file's design pass with `tools/art/comfy_style_v2.py --prompt-file …` (6 seeds). No cut-out, no outline: backdrops are full-bleed rectangles. Never edit a prompt file. If the style reference pulls a creature or face into the picture, rerun that file once with the IP-Adapter off (scratch copy outside `_prompts/`) and say so.
2. **Backdrop sheet** `output/backdrops/ember_r01_sheet.png`: one row per stage (common → mythic), the 6 seeds at least 256 px each, labelled.
3. **Mock cards** (a quick composite, not game code): for every image, crop to the card's art window shape (read its aspect ratio from `css/style.css`), then stack: backdrop → a soft dark-to-transparent oval glow behind the centre → the 1024 cut-out of `beast_tender_baby_ember` (the creature picture the game ships, centred, about 70% of the window height) → a plain placeholder border by tier (common none, uncommon bronze, rare silver, epic gold, legendary gold with a thin bright inner line, mythic a rainbow-tinted gold). Sheet `output/backdrops/ember_r01_mock_cards.png`: same rows and labels, each mock at 256 px, plus one row of your pick per stage at 96 px (list-card size) to check it still reads small.
4. **Your pick per stage,** marked as yours, not Eugene's, by the rule: the centre stays clear so the monster pops; each stage looks clearly richer than the one before it; nothing reads as noise; no creature, face or text in the backdrop.

## Done when
All 6 files have run, both sheets exist, `git status` shows no tracked game file changed, and `bash tools/check.sh` passes.

## Out of scope
Game code, `assets/`, the other 4 elements, any frame art beyond the placeholder border, editing prompt files, downloading anything, any push other than this branch, `main`, Netlify.

## Rules and housekeeping
About 45 minutes. Two strikes and stop. No other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions. Commit this brief marked done and the report on `art/ember-backdrops` and push that branch only; pictures stay in `output/` and aren't committed. Report `_reports/2026-12-13-NNN-ember-backdrops.md` (next free number across every branch): Done, the two sheet paths, your picks, Needs Eugene (a pick per stage, or "none good, why"), Playbook, run time, Production deploys: 0. Switch the folder back to the branch it was on.
