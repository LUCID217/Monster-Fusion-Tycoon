# 017: Beast review: approve 32, 2 re-picks, 1 rewrite

**Status:** done (2026-12-04, see report `_reports/2026-12-04-031-beast-review-fixes.md`)

**Written:** 2026-12-04 by Claude (chat). **CONFIRMED** by Eugene, 2026-12-04: pasting this prompt into Claude Code counts as his approval.
**Context:** `_briefs/016-handoff-art-review.md`, `_reports/015-overnight.md`. The review verdicts are in each `_prompts/beast/*/..._r01.json` `review` block (chat filled them in; don't edit them).

## 1. Approve 32 Beast creatures
Copy `<code>.png` and `<code>_raw.png` from `_final_art/_provisional/creatures/beast/` into `_final_art/creatures/beast/` for every Beast code **except** these three:
`beast_brute_grove_teen`, `beast_tender_stone_teen`, `beast_trickster_ember_teen`.
- Tick brief 009 items **36–70 except 50, 57 and 66**.
- Update `_final_art/creatures/INDEX.md` and regenerate `gallery.png`.
- Leave the Beast colour swaps where they are. They haven't been reviewed yet.

## 2. Re-picks (style pass and outline only, from the saved design seed)
| code | new seed | was |
|---|---|---|
| `beast_trickster_ember_teen` | 3333 | 8888 |
| `beast_brute_grove_teen` | 4444 | 8888 |
Use the r01 file's `style_pass` exactly as written (same denoise), with the seed image from `output/monster-fusion/brief015/runs/<code>_r01/`. Output goes to `_final_art/_provisional/creatures/beast/`, replacing the old pick. Record the change in the run manifest.

**Downstream:** `beast_trickster_ember_teen` is a parent reference for the 4 Beast Trickster hybrids. Rerun these with the new teen once step 2 is done: `hybrid_avian_beast_trickster`, `hybrid_wyrm_beast_trickster`, `hybrid_beast_construct_trickster`, `hybrid_beast_crawler_trickster`. Auto-pick them as before, because hybrids haven't been reviewed yet. (`beast_brute_grove_teen` isn't Ember, so nothing depends on it.)

## 3. Rewrite: `beast_tender_stone_teen_r02.json` (wombat)
Run the **design pass only** (4 seeds). Don't auto-pick or style it. Chat picks the seed from the sheet.

## 4. Sheets
- Make one sheet with the 2 re-picks (large) next to their old picks, and the r02 wombat design seeds. Save it as `_final_art/_provisional/_REVIEW_SHEETS/beast_fixes.png`.
- Regenerate `hybrid_avian_beast.png`, `hybrid_wyrm_beast.png`, `hybrid_beast_construct.png` and `hybrid_beast_crawler.png` after the reruns.
- **From now on, every review sheet goes straight into `_final_art/_provisional/_REVIEW_SHEETS/`.**

## 5. Housekeeping
- `_final_art/_provisional/INDEX.md` lists the first 6 Beast rows twice. Remove the duplicates.
- Commit on `claude/project-thread-nejp24`. Don't push.
- Don't edit any prompt file.

## Report back
Report the paths of the new sheets, anything that failed, and the brief 009 tick count (Avian 35 + Beast 32 = 67).
