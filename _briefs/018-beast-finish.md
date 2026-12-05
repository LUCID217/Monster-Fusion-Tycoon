# 018: Finish Beast (3 fixes), then two small tooling fixes

**Status:** done (2026-12-04, see report `_reports/2026-12-04-032-beast-finish.md`)

**Written:** 2026-12-04 by Claude (chat). **CONFIRMED** by Eugene, 2026-12-04: pasting this prompt into Claude Code counts as his approval.
**Context:** `_reports/2026-12-04-031-beast-review-fixes.md`, `_REVIEW_SHEETS/beast_fixes.png`.

## 1. Approve the 2 re-picks
`beast_trickster_ember_teen` (seed 3333) and `beast_brute_grove_teen` (seed 4444) are approved. Copy `<code>.png` and `<code>_raw.png` into `_final_art/creatures/beast/`, then tick brief 009 items **66** and **50** with an "Approved:" line.

## 2. Wombat style pass
Run the `style_pass` from `_prompts/beast/beast_tender_stone_teen/beast_tender_stone_teen_r02.json` on design **seed 3333**, exactly as written (denoise 0.70). Add the outline and save the result in `_final_art/_provisional/creatures/beast/`. Put the result (large) next to the 3333 design on a sheet: `_REVIEW_SHEETS/beast_wombat_style.png`. **Don't approve it yet.** Chat and Eugene confirm it first (item 57).

## 3. Update the gallery
Add the 2 new rows to `_final_art/creatures/INDEX.md` and rebuild `gallery.png`. Brief 009 should then show 69 ticked.

## 4. Tooling
- **ComfyUI port:** stop hard-coding it. Read it from `configs/mft_style_v2.json` (key `comfy_url`; add it if it's missing, set to `http://127.0.0.1:8189`), and let an env var `COMFY_URL` override it. Every runner should use this, including the overnight runner and `brief_017.py`.
- **_REVIEW_SHEETS:** don't commit it. Add `_final_art/_provisional/_REVIEW_SHEETS/` to `.gitignore`. The sheets are regenerable working files, and 55 MB+ of images doesn't belong in git.

## 5. Housekeeping
Commit on `claude/project-thread-nejp24` and don't push. Don't edit any prompt file. Report the sheet path and the tick count.
