# 100: Hatch clips: keep the odds line and page text out of the egg frames (W52 re-make)

**Status:** done (report 119, 2026-12-12)
**Written:** 2026-12-12 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene, 12 Dec:** "MFT recrop yes" and "start both now", after Claude (chat) flagged the odds line on the W52 hatch clips.

## Goal
In every W52 hatch clip the egg-tapping frames (before and between the reveals) show the game's odds line at the bottom of the frame ("…odds: rare 70%, epic 25% or legendary 5%. Rare creatures cost real upkeep.") and page text poking out at the top left behind the hook ("Coming up", "Eggs"). The clip rules (README, briefs 087 and 098) say the odds are never shown. Fix the framing in the tool so it can't come back, then re-make only the 9 W52 hatch clips.

## Evidence
- `output/clips/2026-W52/mft-2026-W52-01-hatch/strip.jpg`, frames at 0 s and 1 s: the odds line across the bottom; "oming up" / "ggs" at the top left behind "WHAT HATCHES FROM YOURS?". In the 1 s frame "nt odds: rare 70%, epic 25% or legendary 5%. Rare creatures cost real upkeep." is fully readable.
- `output/clips/2026-W52/sheet.jpg`: the same on all 9 hatch clips (01, 03, 04, 06, 07, 09, 11, 12, 14). Clip 14 also shows the coin counter ("4,000") and "Radiant egg unlocks after 15 fusions" in its egg frames.
- Report 118 changed the reveal framing to the new creature card (`revealYCard`) after PR #29; the egg-tap framing was not changed, and `verify.mjs` has no check for game text in hatch egg frames (its odds check is for fusion clips only).
- Fusion and Dex clips look clean on the sheet: leave them.

## Do
1. `git fetch --all`. Check out `tools/clip-pipeline` and pull it. This brief file is expected as an untracked file; any other uncommitted change: stop and report (don't stash, commit or discard anything). Never pop, apply or drop the stash `pre-098`. Commit this brief on `tools/clip-pipeline` first.
2. **Capture:** in `capture.mjs`, for each hatch egg event, record the boxes (CSS px) of the game's text and counters around the egg screen that must never be shown: the odds line, any price or unlock line, the page heading ("Coming up", "Eggs") and the coin/currency counters. Use the game's own selectors, as `boxesOf` already does for the card text.
3. **Framing:** in the hatch plan (`recipes.mjs` / `cut.mjs`, numbers in `config.json` with an `_about` line), frame the egg-tap pieces so the crop window keeps clear of those boxes, with the egg still at least 40% of the frame width (README rule). Tighten the zoom or move the window as needed; reveal framing (`revealY`, `revealYCard`) stays as it is.
4. **Self-check:** `verify.mjs` fails a hatch clip if any frame's crop window overlaps a recorded no-show box. Add a `selftest.mjs` case with a capture whose crop overlaps the odds box, and show it fails on the old framing and passes on the new.
5. **Re-make the 9 hatch clips only**, with the same week and seed (`--week 2026-W52 --seed 52`): add a small `make.mjs` option to re-make named clips (for example `--only 01,03,04`) that keeps the other clips' files and rebuilds `handoff.md`, `sheet.jpg`, `manifest.json` and `_upload/` for the whole week. Move the old hatch cuts to `_replaced/`. Music letters stay with their clip numbers. If a clip fails its self-check twice, drop it and say so.
6. After `SELF-CHECK: OK`, run `clean.mjs --week 2026-W52` and say how much space was freed.

## Done when
`node tools/clips/verify.mjs --week 2026-W52` ends `SELF-CHECK: OK` with the new check in it, the new selftest case fails on the old framing (paste the output) and passes now, the 9 new hatch `strip.jpg` files show no odds line, price line, heading or counter, and `bash tools/check.sh` passes.

## Out of scope
The game itself (`js/`, `css/`, `dist/`, saves), fusion and Dex clips, W51 files (but look at W51's hatch strips and say in the report whether they show the same line: a yes/no for Eugene), hook lines, music, ID/FIL strings, posting or scheduling anything, the `pre-098` stash.

## Read first
`tools/clips/README.md`, `_reports/2026-12-12-118-brief-099.md`, `tools/clips/capture.mjs` (hatch part), `tools/clips/recipes.mjs`, `tools/clips/verify.mjs`.

## Housekeeping
Branch `tools/clip-pipeline`. Commit, then push this branch when done (never `main`, no PR, no merge). Time box: about 75 minutes; past it, stop, commit what works, push and report where it got to. Two strikes and stop. Don't start another session, helper agent or scheduled task, and don't write new briefs. Report in `_reports/` (next free number across every branch on GitHub, 119 if nothing newer; Done, Blocked, Needs Eugene as yes/no with a recommendation, Playbook, files changed with any outside the Do list flagged, run time, production deploys: 0). Mark this brief done; update `NOTES.md`. At the end, leave the folder on the branch it was on when you started.
