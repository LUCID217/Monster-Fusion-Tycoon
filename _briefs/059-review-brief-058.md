# 059: Fresh review of brief 058 (levels, save v11, stage cards)

**Status:** done (2026-12-08, report `_reports/2026-12-08-081-review-brief-058.md`, branch `feat/levels-v11`)
**Written:** 2026-12-08 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED (the overnight queue prompt counts).

## Goal
A fresh review, by a session that didn't build 058, of the second save change in a week. The 10 → 11 step runs once on every save and can't be rolled back, so it has to be right first time. Use the `ets-code-review` skill, at high effort. **Report only.** Skip and say so if 058 isn't marked done.

## Do
1. **Save step.** Can any v10 save lose creatures, coins, essence, relics, lineage, Dex entries or milestones, pay anything twice, or land on "start fresh"? Check the E1 starting levels against today's tier bands. A pending fusion. A v10 save loaded twice. A v99 save left untouched. The backup. The 9 → 10 replay and `computeChild()` / `fusionOdds()` still unchanged (diff them).
2. **Shipped bundle.** Run 9 → 10 → 11 and 10 → 11 in `dist/` over http with the service worker in control, on the frozen fixtures and one save with every tier band.
3. **Rules.** Stage from level at the band edges, XP and the daily count, the fused child's level and 25% refund (no loop: fuse → refund → level → fuse), "Lv · rarity" cards, fusion depth where E4 puts it, the Dex stage cards (E7 for hybrids).
4. **Economy loops and clock:** XP from fights (the daily count across midnight and a moved clock), the refund, the teen milestones.
5. Re-run 058's mutation list. `bash tools/check.sh` at the start and end.

## Done when
The report answers 1-5 with `file:line` evidence and Confirmed/Likely, and the tree is clean afterwards.

## Out of scope
Fixing anything. Builds B and C. No push, no PR, no deploy, no checkout of `main`.

## Read first
`CLAUDE.md`, `REVIEW.md`, `docs/design/ring-and-growth.md`, `_briefs/058-levels-save-v11-stage-cards.md`, its report, `docs/adr/0004-*`, `docs/adr/0013-*`, then the diff of brief 058.

## Housekeeping
Branch `feat/levels-v11`. Commit the report only; don't push. Report in `_reports/` (next free number, `ets-code-review` format, production deploys: 0). Mark this brief done; update `NOTES.md`.
