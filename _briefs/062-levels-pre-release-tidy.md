# 062: Tidy before the levels release (README v11, wording, the migrated-boost rule)

**Status:** done (2026-12-08, report `_reports/2026-12-08-083-brief-062.md`, branch `chore/steady-tests-2`)
**Written:** 2026-12-08 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Close the open items from report 080 (brief 058) and review 081 so `feat/levels-v11` can be released. Docs, text and tests only: no rule, `CONFIG` value or save change.

## Eugene's calls (chat, 2026-12-08)
- Review 081 E1: chat recommended accepting that migrated kids and teens earn more from the first v11 load (+16.7% and +33.9%), as a thank-you to existing players. Eugene: "yes".
- Report 080: chat recommended "two freshly hatched monsters" for the fusion wording (E1), the XP pool staying hidden until build C (E2), and accepting `level` on new lineage records only (E3). Eugene agreed earlier in chat ("I agree with the findings").

## Do
1. **Migrated boost (081 E1, accepted).** One line in `docs/design/ring-and-growth.md` (section 3) and in `README.md`: existing creatures keep their stage and get its growth boost from the first v11 load; nothing is paid for those levels. Add a test that pins it: after the 10 → 11 step, a migrated tier-7 creature is level 11 and its `revenuePerSec` equals the growth rule for level 11.
2. **README to v11 (081 E2).** Save section: schema 11, every new v11 field, the 10 → 11 step and its backup, the frozen tier → level table. `CONFIG.growth` and `CONFIG.battle.xp` in the CONFIG section. Add a test that README's "schemaVersion: N" equals `CONFIG.save.schemaVersion`.
3. **Wording (080 E1).** Help and Cinder: "50 🪙 / 5 💠 for two freshly hatched monsters, less with 🌱 Fertile parents" (amounts still from `fusionCost()`; "freshly hatched" means fusion depth 1). Update the Help price test's expected text.
4. Rebuild `dist/`.

## Done when
The two new tests pass and fail with their part undone, the Help price test passes with the new words, and `bash tools/check.sh` passes.

## Out of scope
Any change to the 10 → 11 step, growth numbers, the XP pool's visibility or lineage records. Builds B and C. No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `README.md`, `docs/design/ring-and-growth.md` (sections 3, 9), `_reports/2026-12-08-080-brief-058.md` (Needs Eugene), `_reports/2026-12-08-081-review-brief-058.md` (E1, E2, F1, F2), `js/ui_help.js`, `js/ui_tutorial.js`, the brief 053, 056 and 058 tests in `tests/run.mjs`.

## Housekeeping
Continue on brief 061's branch `chore/steady-tests-2` (it holds the levels build plus 061's committed browser-floor fix; 061 itself stays open, blocked on the flaky tests, report 082). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
