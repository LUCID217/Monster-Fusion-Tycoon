# 030: Markup-to-fix tool (circle it, chat writes the fix, ComfyUI repaints only that area)

**Written:** 2026-12-05 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Status:** done (2026-12-05, see report `_reports/2026-12-05-046-markup-fix-tool.md`). Committed on `dev` (Eugene, 2026-12-05).
**Workflow (Eugene, 2026-12-05):**
1. Eugene opens a creature image in any image editor, draws a **red circle or loop** around what's wrong, and saves a copy.
2. He sends it to chat with a note.
3. Chat writes a fix file.
4. Code runs it: ComfyUI repaints only the circled area and makes a sheet of options.
5. Eugene picks one.

## Build `tools/art/fix_from_markup.py`
- **Input:** a fix file `_fixes/<code>_fNN.json` (written by chat), with these fields:
  - `code`
  - `markup_image`, Eugene's marked copy, saved in `_fixes/markup/`
  - `prompt` and `negative` for the repaint
  - `denoise` (default 0.75)
  - `grow_px` (default 24)
  - `seeds` (default [2222, 3333, 4444, 8888])
  - `notes`
- **Mask from the markup:**
  1. Find the strong red strokes (for example R>180, G<80, B<80, tolerant of anti-aliasing).
  2. Fill each closed loop to make the mask. If a loop isn't closed, use the convex hull of the stroke.
  3. Grow the mask by `grow_px` and feather it.
  4. Line the markup up with the clean source image. If the sizes differ, scale; if the markup was cropped, align by template match, and stop with an error if alignment confidence is low.
- **Source:** the current `_raw.png` of the creature (no outline).
- **Run:** a ComfyUI inpaint workflow with the same checkpoint and style settings as the style pass (`configs/mft_style_v2.json`), the prompt from the fix file, and only the masked area changed. Then apply the usual 14px outline.
- **Output:**
  - `_final_art/_provisional/fixes/<code>_fNN_<seed>.png`, plus the raw
  - a sheet `_REVIEW_SHEETS/fix_<code>_fNN.png` showing: the original, the markup, the mask, the 4 options large, and each at 64px
- **Applying a fix:** `--apply <code> <fix> <seed>` copies the chosen option over the creature's provisional or final image. It keeps the previous version as `<code>_prev_<date>.png`, reruns that creature's colour swaps if it has any, and logs it in `_fixes/LOG.md`.
- **Safety:** never touch other creatures. A dry-run flag shows the mask without generating anything.

## Test it
Make a quick test fix on any provisional creature, with a circle drawn by the script itself, to prove the whole loop works. Report the sheet.

## Housekeeping
Commit on `claude/project-thread-nejp24`, run check.sh green, push. Write a short `_fixes/README.md` for Eugene: how to circle (pure red, closed loop, any editor), where to save, and what to send chat.
