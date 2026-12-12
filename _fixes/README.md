# Fixing art by circling it (brief 030)

## You (Eugene)
1. Open the creature's picture in any image editor. Use the file from `_final_art/creatures/<body>/<code>.png`, or a screenshot of it. Phone editors are fine.
2. Draw a **pure red** (#FF0000) **closed loop** around what's wrong, a few pixels thick. Circle a bit more than the problem: the repaint needs room. Only the area inside the loop changes. Several loops are fine.
3. Save it as a copy, named `<code>_fNN.png` (for example `crawler_trickster_frost_teen_f01.png`), into `_fixes/markup/`. Don't paint over the original.
4. Send chat the marked picture and one line on what should be there instead (for example "weevil snout, thin and pointed, not a pig nose").

Tips: the whole picture works best, but a crop works too (it gets lined up automatically). A loop that isn't quite closed is treated as the shape it outlines. If the tool says it can't line the markup up, send the uncropped picture.

## Chat
Writes `_fixes/<code>_fNN.json`: `code`, `fix` ("fNN"), `status: "ready"`, `markup_image`, `prompt`, `negative`, and optionally `denoise` (0.75), `grow_px` (24), `seeds` ([2222, 3333, 4444, 8888]) and `notes`. Code never writes or edits these.

## Code
- `<ComfyUI venv python> tools/art/fix_from_markup.py _fixes/<code>_fNN.json --dry-run` makes the mask only (preview in `_final_art/_provisional/fixes/`).
- `... tools/art/fix_from_markup.py _fixes/<code>_fNN.json` repaints only the circled area, 4 options. Sheet: `_final_art/_provisional/_REVIEW_SHEETS/fix_<code>_fNN.png`.
- After Eugene picks: `... tools/art/fix_from_markup.py --apply <code> fNN <seed>` replaces the creature's picture, keeps the old one as `<code>_prev_<date>.png`, redoes its colour swaps and logs it in `_fixes/LOG.md`. Then rebuild the game art (`tools/art/build_creature_art.py`) and run `tools/check.sh`.

`V1_KNOWN_ISSUES.md` is the list of known weak spots to work through.
