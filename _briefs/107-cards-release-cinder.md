# 107: Release branch: list cards (102) + the new Cinder, without the particle effects

**Status:** done (2026-12-13, report 125)
**Written:** 2026-12-13 by Claude (chat). Scheduled cloud run.
**Eugene's answer (13 Dec, in chat):** the particle effects from brief 104 look like "a disorganised mess at the high tiers"; they're being redone as layered element backdrop art and stay off `main`. Ship today: the list cards (brief 102, review 122 merge yes) **and** the new Cinder (the baby Cinderhound Tender picture, built in brief 104). Presentation only.

## Do
1. `git switch -c release/2026-12-13-cards origin/feat/list-cards`. Copy this brief in from `origin/brief/107-cards-release` and commit it.
2. Port **only the Cinder change** from `origin/feat/card-effects` (commit `9a0f318` and anything after it that touches Cinder): `js/ui_tutorial.js` (Cinder uses the creature picture `beast_tender_baby_ember` through the normal art path, 🔥 fallback kept), the Cinder fallback rule in `css/style.css`, and Cinder's test in `tests/run.mjs`. Don't bring over anything else from brief 104: no `CONFIG.cards.effects`, no effect layer, no card-fx CSS, and the foil stays exactly as it is on `feat/list-cards`. If the Cinder hunks can't be separated cleanly, stop and report rather than bring effects along.
3. Rebuild `dist/` (and `dist-moved/` if the branch has it) and commit.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK` (Playwright and Chromium outside the repo), `git diff origin/feat/list-cards --stat` lists only the Cinder files, `dist/` and this brief, and a screenshot of the first tutorial step at 390 px shows the Cinderhound picture (put it in the report folder).

## Housekeeping
About 45 minutes; two strikes and stop. No other sessions, agents, scheduled tasks or briefs. Push `release/2026-12-13-cards` only (never `main`, no merge, no deploy, no PR: chat opens it). Report `_reports/2026-12-13-NNN-cards-release.md` (next free number across every branch): Done, the diff stat, Blocked, Needs Eugene, run time, Production deploys: 0. Mark this brief done.
