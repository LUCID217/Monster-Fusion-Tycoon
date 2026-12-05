# 020: Approve the wombat (Beast complete), outline trim off by default

**Status:** done (2026-12-04, see report `_reports/2026-12-04-034-beast-complete-trim-optin.md`)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Context:** `_reports/2026-12-04-033-wombat-whiskers-outline-trim.md`, `_REVIEW_SHEETS/beast_wombat_whiskers.png`, `_REVIEW_SHEETS/outline_trim_diff.png`.

## 1. Approve the wombat
Copy the brief 019 `beast_tender_stone_teen.png` and `_raw.png` (the cleaned raw) from `_final_art/_provisional/creatures/beast/` into `_final_art/creatures/beast/`. Tick brief 009 item **57** with an "Approved:" line that mentions the code-drawn whiskers (brief 019). Update `INDEX.md` and `gallery.png`. Beast is then 35/35 and brief 009 shows 70 ticked.
- Note: this creature's `_raw.png` has no whiskers, because they're drawn after the outline. Store the whisker settings next to it as `beast_tender_stone_teen_whiskers.json` (copied from the brief 019 manifest), so the final can be rebuilt from the raw.

## 2. Outline trim: off by default, switched on per creature
- Set `trim_px: 0` in `configs/mft_style_v2.json`. Default outlines must come out pixel-identical to before brief 019. Check by re-outlining 3 approved creatures (one with horns) and confirming a zero diff.
- Per-creature switch: the outline step reads an optional `"outline": {"trim_px": N}` block from the creature's prompt file, which overrides the config. Chat adds this block when a sheet shows thin bits sticking out. Code only reads it.
- Approved art stays as it is. Delete the temp re-outline folder from brief 019.

## 3. Housekeeping
Commit on `claude/project-thread-nejp24` and don't push. Don't edit any prompt file. Report the tick count and the zero-diff check.
