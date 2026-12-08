# Overnight queue, 2026-12-07

Written by Claude (chat). Eugene starts it with one prompt that says CONFIRMED; that prompt approves every brief listed here, in this order, and nothing else.

## Order
1. `_briefs/052-ring-and-growth-design.md` (paper only)
2. `_briefs/053-economy-tutorial.md`
3. `_briefs/054-art-download-hang-and-test-gaps.md`
4. `_briefs/055-review-briefs-053-054.md`: **only in a fresh session that built neither 053 nor 054.** If the chain can't give it a fresh session, skip it and say so.

## Rules for the night (Eugene is asleep: nobody can answer a question)
- One brief per session, in order, all on branch `chore/after-046`. One session in the folder at a time.
- Never push, merge, open a PR, check out `main`, or deploy. No Netlify action.
- Never answer a Needs Eugene question yourself: write it in the report and carry on with the rest of that brief, if the rest doesn't depend on it.
- A brief that fails twice or is blocked: commit what works, write the blocker in its report, leave the brief open, and go on to the next brief. 055 reviews only the briefs marked done.
- Every brief ends with `bash tools/check.sh` passing. If it can't pass, the brief is blocked (rule above).
- No `CONFIG` balance change, no save schema change and no art or prompt-file change unless the brief names it.
- At the end, append a "Morning summary" to this file: for each brief, done or blocked, its report file name, and the Needs Eugene items in one line each.

## Morning summary (2026-12-07, written by the brief 055 session)
All four briefs are done. Everything is on `chore/after-046`, committed and not pushed. Production deploys: 0. Save schema still 10.

- **052, Ring and growth design (paper only): done.** Report `_reports/2026-12-07-073-ring-and-growth-design.md`.
  - E1: save schema 11, and the level each existing creature starts at (A recommended: keep today's picture). One-way. Review 067 F6 must be fixed first.
  - E2: how duplicates raise rarity (A recommended: feed duplicates, up to legendary, refused at the sell floor).
  - E3: the level a fused child starts at (A recommended: level 1, 25% of the parents' XP to the pool).
  - E4: what "T3" becomes (A recommended: "Lv 7 · rare" on cards, tier shown as fusion depth).
  - E5: stage band edges (A recommended: baby 1-5, kid 6-10, teen 11-15).
  - E6: tap energy multipliers (A recommended: one-fight charges bought with essence).
  - E7: hybrid kid and teen art, 500 pictures that don't exist (A recommended: one picture at every level, with stage chips).
- **053, explain coins, essence and relics: done.** Report `_reports/2026-12-07-074-economy-tutorial.md`.
  - E1: look at the screenshots and the card and hint wording.
  - E2: old saves see the essence and relic hints once (a one-line change hides them instead).
  - E3: hint placement in the toast area, which can stack with other toasts.
- **054, a picture download that never ends: done.** Report `_reports/2026-12-07-075-brief-054.md`.
  - E1: a phone re-test of a hung picture (walk into a dead spot, come back: pictures return within about 15 s).
  - E2: the service worker's give-up wasn't named in the brief. It's needed for the fix to work in the shipped game; review 076 checked it and recommends keeping it.
  - E3: `shipped build over http (043 F1a)` flakes on this PC, on unchanged code too. A small brief to look at it is proposed.
- **055, fresh review of 053 and 054: done.** Report `_reports/2026-12-07-076-review-053-054.md`. Safe to release; nothing Critical, High or Medium.
  - E1 [Low]: `.at()` in the picture loader (`js/ui.js:183`) means a phone browser from before 2022 would load no creature pictures. One-line fix plus a check grep.
  - E2 [Low]: Help and Cinder say fusions cost "from 50 🪙 / 5 💠", but Fertile parents pay less (35/4 or 24/2). Wording only; batch it with 053 E1.
