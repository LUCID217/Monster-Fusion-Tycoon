# 106: Expressions test 2: code-drawn eyelids, sketch-then-repaint faces, exact masks (5 Avians)

**Status:** open
**Written:** 2026-12-13 by Claude (chat). Run on Eugene's laptop (ComfyUI), from a prompt he pastes that says CONFIRMED.
**Why:** report 122 (brief 103): repainting with words alone kept the mood and pose. Blink 0/20, sleepy 0/20, wings 0/20, faces 3/20. It also found the tool reads the birds' red-orange as marker strokes (F2). **Eugene's answer (13 Dec):** hold the rollout and try this second test; wings are parked. Also a stronger round 2 of his pelican fix (he judged f01 not enough of an improvement). Pictures only: nothing in the game changes and nothing is applied.

## Base
`git fetch origin art/expressions-test2` and work on it. It's `art/expressions-pilot` (the tool, the pinned inpaint workflow, the pilot's request files) plus this brief, `_fixes/eyes_pilot.json` (eye ellipses for the 5 pilot creatures, measured by Claude in chat) and `_fixes/avian_guardian_tide_teen_f02.json` (pelican round 2).

## Before you start
1. No other Claude Code session open on this folder; brief 105 not running (both use the GPU). Note the current branch; switch back at the end.
2. Stop if any tracked file has uncommitted changes. ComfyUI must answer (it's on port 8188: set `COMFY_URL`, as report 122 did; don't change the config).

## Do
1. **Exact masks (122 F2):** teach `tools/art/fix_from_markup.py` to take a `loops` field (a list of polygons, points normalized 0–1 to the picture) and build the mask straight from it, grown and feathered as now. Red-pixel detection stays only as a fallback when `loops` is missing. Test: a request with `loops` on the guardian kid gives a mask with no pixels outside the grown polygon. The fix board already saves every circle as such a polygon, so later requests use this path.
2. **Code-drawn eyelids, new script `tools/art/eyelids.py`:** input a creature's 1024 source (the same file the tool finds) and its eye ellipses from `_fixes/eyes_pilot.json`. Output, per creature:
   - **blink:** each eye filled with the colour sampled from the feathers just outside the ellipse (median of a ring), then a closed-eye curve (a gentle downward arc, like ‿) in the outline plum `#3a1f3d`, line weight matching the inner lines (measure it; about 5–7 px at 1024), with rounded ends;
   - **sleepy:** the top ~55% of each eye covered by a lid in that sampled colour, with a slightly drooping plum lid line across it; the pupil and its highlight stay visible below.
   Then the usual cut-out and 14 px outline. Make two versions of each: **code only**, and **code + light repaint** (the existing inpaint at denoise 0.35 inside the eye ellipses grown 12 px) to blend the lid into the style.
3. **Sketch-then-repaint faces:** for happy, mischievous and fierce, first draw a guide on a copy of the source inside the face area, in the outline plum at the inner-line weight:
   - **happy:** each eye replaced by a closed happy arc (like ^), with a small blush oval below each eye in a soft pink;
   - **mischievous:** a flat upper lid across the top ~40% of each eye, plus one raised brow stroke above the eye nearest the viewer;
   - **fierce:** thick brows angled down toward the beak above each eye (like \ /), plus a narrowed upper lid over the top ~30% of each eye.
   Then repaint inside the pilot's face circles (the f10–f13 request files' markup, but with `loops` built from the eye ellipses grown to cover brows and eyes) at denoise **0.45 and 0.6**, 4 seeds, keeping each pilot request's prompt words. Also keep the guide-only picture (no repaint) for each, as a "code only" option.
4. **Pelican round 2:** run `_fixes/avian_guardian_tide_teen_f02.json` (mask from its `loops`, denoise 0.9, 4 seeds). Options only.
5. **Sheets,** in `_final_art/_provisional/_REVIEW_SHEETS/`: per creature `test2_106_<code>.png`: the original, then rows blink, sleepy, happy, mischievous, fierce, each row with the code-only option first, then the repaints, each at least 256 px and labelled. A `test2_106_<code>_blink.gif` (original 1.6 s, blink 0.15 s) using your best blink. A `test2_106_<code>_faces.png` strip at 256 px with your pick for each of the five. The pelican: `test2_106_fix_avian_guardian_tide_teen.png` (original, f01 seed 2222, the 4 new options).
6. **Your picks,** marked as yours, not Eugene's, by the rule: the same creature; the expression reads at once at 256 px and at 64 px; nothing outside the face changed; no smeared lines.

## Done when
Every step ran (or is listed as skipped, with why), the sheets and GIFs exist, `git status` shows no tracked game file changed, and `bash tools/check.sh` passes.

## Out of scope
`--apply`; wings (parked); other creatures; game code, `assets/`, `js/art_creatures.js`; editing prompt or request files other than adding nothing; downloading any model or file; any push other than this branch; `main`; Netlify.

## Rules and housekeeping
About 90 minutes. Two strikes and stop. No other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions. Commit the tool change, `eyelids.py`, the guide-drawing code, this brief marked done and the report on `art/expressions-test2`; push that branch only. Pictures stay in `_final_art/_provisional/` and aren't committed. Report `_reports/2026-12-13-NNN-expressions-test2.md` (next free number across every branch): first line "Creatures' current pictures changed: no"; then a table of how many of the 5 creatures got a usable blink, sleepy, happy, mischievous and fierce (code only vs repaint), the sheet paths, your picks, Needs Eugene, Playbook, run time, Production deploys: 0. Switch the folder back to the branch it was on.
