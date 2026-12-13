# 125: Brief 107, cards release branch (list cards + the new Cinder, no particle effects)
Branch: `release/2026-12-13-cards` from `origin/feat/list-cards` (`9732e05`), pushed, no PR (chat opens it).
Check: `MFT_RELEASE=1 bash tools/check.sh` → `CHECK: OK`, 186 tests, 937 s.   Save format changed: no (schema 13).   Production deploys: 0.

## Done
- Brief 107 copied in from `origin/brief/107-cards-release` and committed first.
- Ported only the Cinder part of brief 104 (`9a0f318`; nothing after it touched Cinder):
  - `js/ui_tutorial.js`: Cinder is mounted through `mountArt` as the baby Cinderhound Tender (`beast_tender_baby_ember`), the normal creature art path; the old `generateCreatureArt` Cinder is gone.
  - `css/style.css`: the `.tut-cinder` rules only (img sizing, 🔥 while the picture loads or can't).
  - `tests/run.mjs`: the brief 104 Cinder test only.
- Not brought over: `CONFIG.cards.effects`, the effect layer, card-fx CSS, the foil removal and the 090/102 test edits. The foil is exactly as on `feat/list-cards`. The hunks separated cleanly.
- `dist/` and `dist-moved/` rebuilt and committed.
- Screenshot: `2026-12-13-125-cards-release/cinder-tutorial-step1-390.png` (first tutorial step at 390 px with the Cinderhound picture, 0 page errors).

## Diff stat (`git diff origin/feat/list-cards --stat`, before this report)
`_briefs/107` 16, `css/style.css` 6, `dist-moved/index.html` 8, `dist-moved/monster-fusion-tycoon.html` 8, `dist/monster-fusion-tycoon.html` 10, `dist/sw.js` 2, `js/ui_tutorial.js` 18, `tests/run.mjs` 19: 8 files, +69 −18. With this commit: this report, its screenshot, NOTES, CLAUDE.md milestone and the brief marked done.

## Blocked
Nothing.

## Needs Eugene
E1 Open the PR for `release/2026-12-13-cards` → `main` and merge when you're ready (the merge is the release). Yes/no.
Still open from review 122: E1 (trait icons back on menagerie cards) and E2 (names cut at 390 px); they ride with this release as they were.

## Playbook
Nothing new.

Run time: about 40 minutes (the release check alone took 15.6 min).
