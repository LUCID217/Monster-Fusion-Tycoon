# 103: Expressions and actions pilot (5 Avians), repaint only, nothing applied

**Status:** done (report 122, 2026-12-13)
**Written:** 2026-12-13 by Claude (chat). Run on Eugene's laptop (ComfyUI needs his GPU), from a prompt he pastes that says CONFIRMED.
**Eugene's answers (13 Dec, in chat):** four faces for every monster (happy/cute, mischievous, sleepy, fierce), shown in the game as reactions to events; actions as two-frame loops where only the moving part is repainted; pilot on 5 Avians before anything scales. This brief only makes the pictures to judge by eye. No game code changes.

## What's on this branch
`art/expressions-pilot` (from `main`) holds:
- `tools/art/fix_from_markup.py` and `_fixes/README.md`, copied unchanged from `origin/dev` (brief 030's circle-to-repaint tool);
- 30 request files `_fixes/<code>_f10.json` … `_f15.json` and their markups in `_fixes/markup/`, written by Claude (chat). Per creature: f10 happy, f11 mischievous, f12 sleepy, f13 fierce (face only), f14 wings raised (wings only), f15 blink (eyes only). The markups were drawn on the 256 px ember game pictures, shown at 512 px; the tool lines them up with the 1024 source by scale.
- Creatures: `avian_brute_baby`, `avian_guardian_kid`, `avian_tender_baby`, `avian_seer_kid`, `avian_trickster_ember_teen`.
- **Plus one real fix from Eugene's fix board:** `_fixes/avian_guardian_tide_teen_f01.json` (the tide teen pelican's neck plate reads as a second beak). Run it like the others: options and a sheet only (`pilot_103_fix_avian_guardian_tide_teen.png`, original | markup | mask | 4 options), **never `--apply`**; Eugene picks first.

## Before you start
1. No other Claude Code session may be open on this folder. Note the branch the folder is on now; you will switch back to it at the end.
2. If `git status` shows any change to a tracked file, stop and list them (untracked files are fine). `git fetch origin art/expressions-pilot` and `git switch art/expressions-pilot`.
3. ComfyUI must answer at `http://127.0.0.1:8188`. If it doesn't, stop: "Start ComfyUI, then run 103 again."
4. For each creature code, confirm the tool finds its source picture and prompt file (`_final_art/creatures/` or `_provisional/`, `INDEX.md`). The art masters may have moved since brief 030: if the tool can't find one, look for where the 1024 masters live now (NOTES.md, `_final_art/creatures/INDEX.md`), and if it's only a path setting, point the tool there with the smallest change (an environment variable or one path constant), say so in the report and carry on. If a code simply has a different file name (for example the teen may be `avian_trickster_teen_ember`), pass the matching name the tool needs without editing the request files, and list the mapping.

## Do
1. **Masks first:** run `--dry-run` on all 31 request files and make one contact sheet of the masks over the source (`_final_art/_provisional/_REVIEW_SHEETS/pilot_103_masks.png`). If the tool reports low alignment confidence for a file, skip that file and list it. Don't redraw or move any markup.
2. **Repaint:** run all 31 with the ComfyUI venv python, 4 seeds each, as the request files say. **Never run `--apply`**: these are new frames, not fixes, and the creatures' current pictures must not change. Never edit a request file or its prompt words; if one looks wrong, report it.
3. **Review sheets, one per creature:** `_final_art/_provisional/_REVIEW_SHEETS/pilot_103_<code>.png`, the original on the left, then one row per frame (happy, mischievous, sleepy, fierce, wings up, blink) with the 4 seeds large enough to judge a face (at least 256 px each), labelled with the seed.
4. **Loop previews:** for wings up and blink, a small GIF per creature (`pilot_103_<code>_wingflap.gif`, `_blink.gif`) showing the 4 seeds side by side, each alternating original ↔ new frame (wings: 0.35 s each; blink: original 1.6 s, closed 0.15 s), so Eugene can see the loop move on his phone.
5. **Expression strip:** `pilot_103_<code>_faces.png`, the original plus the best-looking seed of each face in a row at game size (256 px). "Best" is your pick by the rule: same creature, face clearly reads as the expression, nothing outside the circle changed. Mark it as your pick, not Eugene's.

## Done when
All 31 requests have run (or are listed as skipped with the reason), the sheets and GIFs exist, `git status` shows no tracked game file changed, and `bash tools/check.sh` passes.

## Out of scope
`--apply`, any game code, `js/art_creatures.js`, `assets/`, colour swaps, other creatures, prompt or request wording, any push other than this branch, `main`, Netlify.

## Rules and housekeeping
About 120 minutes (124 generations); past it, stop and report what's done. Two strikes and stop. No other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions. Commit this brief marked done and the report (and the tool path change if one was needed) on `art/expressions-pilot`, push that branch only. The pictures stay in `_final_art/_provisional/` and aren't committed. Report `_reports/2026-12-13-NNN-expressions-pilot.md` (next free number across every branch): first line "Creatures' current pictures changed: no", then Done, Skipped, the five sheet paths, your picks, Needs Eugene (for each creature: which seed per frame, or "none good"), Playbook, run time, Production deploys: 0. Finish by switching the folder back to the branch it was on at the start.
