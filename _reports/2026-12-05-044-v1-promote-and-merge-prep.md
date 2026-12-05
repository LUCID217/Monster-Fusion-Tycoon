# 044: Brief 032, v1 promote and merge prep

**Date:** 2026-12-05 · **Branch:** `claude/project-thread-nejp24` (pushed) · **PR:** https://github.com/LUCID217/Monster-Fusion-Tycoon/pull/19 (ready for review, not merged)

## Before the brief (Eugene's pre-steps)
- **`crawler_brute_stone_teen` re-picked to r02 seed 4444** (style pass + 14px outline), using the brief 026 single re-pick mode. The run state and manifest record it as Eugene's pick (pre-032), replacing seed 3333.
- `_fixes/V1_KNOWN_ISSUES.md` includes Eugene's line: "crawler_trickster_frost_teen: weevil snout a bit pig-like at small size".

## Done
1. **Promoted to final (v1):** 135 creatures (Pouncer 35, Crawler 35, Construct 15, hybrids 50) copied with their `_raw.png` into `_final_art/creatures/<body>/`, and **420 colour swaps** into the new `_final_art/swaps/<body>/` (Avian 40, Beast 40, Construct 60, Crawler 40, hybrids 200, Pouncer 40). With the 70 Avian and Beast creatures already final, that's 205 drawn creatures. Construct teens in other elements are swaps, so brief 009 counts 225. The old Beast provisional duplicates were ignored. Script: `tools/art/promote_v1.py` (`--check` counts without writing; safe to re-run).
2. **Brief 009: 225/225 ticked**, with the 155 new items carrying `Approved (v1, 2026-12-05, Eugene): provisional set accepted; fixes via brief 030 markup`. `_briefs/009-part3-pouncer.md` (a loose copy of items 71-105) is not ticked; it duplicates the main file.
3. **INDEX and gallery:** 135 rows added to `_final_art/creatures/INDEX.md` (205 rows in all). `gallery.png` rebuilt with 205 creatures.
4. **Known issues:** `_fixes/V1_KNOWN_ISSUES.md` holds chat's list and Eugene's weevil note. Brief 031's species check flagged nothing.
5. **Test art off:** `ART_ALLOW_PROVISIONAL = false`. The art pack has **625 images: 625 approved, 0 provisional**. I checked all 625 keys the game can ask for (5 bodies × 5 classes × 3 stages × 5 elements, plus 10 pairs × 5 classes × 5 elements of hybrids): every one resolves to approved art, and **none falls back**.
6. **Dev kit off:** `DEV_KIT_BUILD = false` as well. Without it, the main-branch guard the brief requires fails (report 041 said both flags go false before a release). The kit never loads in this build, even with `?dev=1`.

## Tests
- `bash tools/check.sh`: **all 50 green**, and `release_guard.sh` passes as `main` (`MFT_CHECK_BRANCH=main`).
- The body-switch test assumed "no Pouncer art approved yet". It now checks both cases: an old Wyrm draws its approved Pouncer image, and one with its image hidden draws the placeholder.
- The dev-kit UI tests now run on a test "dev build" (the test server serves `config.js` with `DEV_KIT_BUILD = true`). A new test checks that the release build never shows the kit, even with `?dev=1`.

## Preview #19 check (fresh browser, 390px)
- No TEST ART badge, no dev kit (with or without `?dev=1`), zero console errors, no "wyrm" anywhere on screen.
- A fresh save shows the new art: the starter Emberclaw Tender is the new tabby kitten Pouncer. The Dex has a 🐈 Pouncer row. Screenshot: `_reports/2026-12-05-044-preview-home.png`.

## PR #19
- New title and description (225 creatures and 420 swaps all v1, Wyrm replaced by Pouncer, dev kit off, no save format change, Start over after merge). Marked **Ready for review**. **Not merged:** Eugene presses Merge on GitHub himself, and a merge deploys to production.

## Needs Eugene
- **The dev kit is off in this build.** If you want it on the preview for phone testing before merging, say so. Turning it back on makes the main guard fail, so it has to go off again before merge.
- After merge: use ⚙️ → Start over on existing live saves.
- `_final_art/_provisional/` is still there (the art pack prefers final art). Deleting it needs your OK.
