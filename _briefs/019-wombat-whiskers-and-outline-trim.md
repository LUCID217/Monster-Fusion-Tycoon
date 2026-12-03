# 019: Wombat whiskers (mirrored, code-drawn) + outline trim for thin bits

**Status:** done (2026-12-04, see report `_reports/2026-12-04-033-wombat-whiskers-outline-trim.md`)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Context:** `_REVIEW_SHEETS/beast_wombat_style.png`. The style pass gave the wombat whiskers. The far-side ones stick out past the silhouette, so the 14px outline turned them into thick dark spikes. The near-side ones sit inside the body and stayed thin, so the two sides don't match. Eugene wants matching, mirrored whiskers.

## 1. Outline tool: trim thin bits before outlining (all creatures, from now on)
In the outline step (brief 011 code), before drawing the 14px #2A2238 outline, remove hair-thin parts that stick out of the silhouette. Do a morphological opening on the alpha mask, with a kernel of about 9px at 1024, and keep only pixels that survive it or are within 2px of the opened mask. Only the **outline mask** should be affected. The trimmed pixels are removed from the image, not redrawn.
- Re-outline every approved creature in `_final_art/creatures/` from its `_raw.png` into a temp folder. Report any creature where more than 0.2% of alpha pixels change. **Don't overwrite approved art.** List the affected ones on a sheet (`_REVIEW_SHEETS/outline_trim_diff.png`, before and after) so chat and Eugene can check them.

## 2. Wombat: matching whiskers
Work from `_final_art/_provisional/creatures/beast/beast_tender_stone_teen_raw.png` (the style-pass result, no outline).
1. **Remove the existing whiskers:**
   - Far side: the trim from step 1 removes the bits that stick out.
   - Near side: inpaint the thin dark lines across the cheek with the surrounding fur colour (OpenCV `inpaint`, TELEA, using a mask of thin dark strokes in the cheek area right of the nose). Show the mask on the sheet.
2. **Outline the cleaned raw** as usual (14px #2A2238).
3. **Draw the whiskers in code, after the outline, as an overlay:**
   - 3 per side, anti-aliased, 4px wide at 1024, colour #2A2238, roots at the muzzle just behind the nose pad.
   - Mirror them around a vertical axis through the centre of the nose pad. Use the same lengths (about 90, 110 and 90px) and the same angles each side (about +15°, 0° and −15° from horizontal, fanning outward).
   - Let the far-side set overlap the outline and sit just outside it. The near-side set crosses the cheek.
   - Use a gentle curve (slight droop at the tips), not straight lines.
4. Save it as the provisional `beast_tender_stone_teen.png`, keeping the cleaned raw as `_raw.png`. Put the whisker settings in the manifest.

## 3. Sheet
Make `_REVIEW_SHEETS/beast_wombat_whiskers.png` showing: the old version, the cleaned raw with the inpaint mask, the new whiskered version (large), and a 64px preview. **Don't approve it.** Item 57 waits for Eugene.

## 4. Housekeeping
Commit on `claude/project-thread-nejp24` and don't push. Don't edit any prompt file. Report the sheet paths, the outline-trim diff count, and anything that didn't behave as described.
