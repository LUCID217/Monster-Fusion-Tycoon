# 055: Fresh review of briefs 053 and 054 (economy help, art download hang)

**Status:** done (report 076, 2026-12-07)
**Written:** 2026-12-07 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED (the overnight queue prompt counts).

## Goal
A fresh review, by a session that built neither 053 nor 054, before they ride in the next release. Use the `ets-code-review` skill. **Report only.** Run only the parts whose brief is marked done; say which were skipped.

## Do
1. **053 (economy help and hints).** Spec: every earn/spend claim in the Help text matches the code; numbers come from `CONFIG`. Hints show once each, never during Cinder's main tutorial, survive a reload as "seen". No save schema change: new fields default-filled on load, and an old v10 save loads with no hint storm. No economy loop or balance change slipped in.
2. **054 (art download hang).** The cancelled download frees the connection and joins the retry schedule; the waiting list can't grow without bound and paints only boxes still on the page; no new `CONFIG` key; the tick and tab-switch regression test (0 art nodes, 0 picture requests on unchanged art) still exists and passes. Re-run 054's mutation list.
3. Hunt list groups as in the skill, focused on saves, economy loops, asset delivery and the re-render loop.
4. Run `bash tools/check.sh` at the start and end.

## Done when
The report answers 1-4 with `file:line` evidence and Confirmed/Likely, and the tree is clean afterwards.

## Out of scope
Fixing anything. Brief 042, brief 052's design, the known open items (review 067 F6-F8, the `null` creature and string-"9" save quirks, flaky `brief 039 B`): one line each under Still open. No push, no PR, no deploy, no checkout of `main`.

## Read first
`CLAUDE.md`, `REVIEW.md`, `_briefs/053-economy-tutorial.md`, `_briefs/054-art-download-hang-and-test-gaps.md`, their reports, `_reports/2026-12-06-063-review-043-045.md` (F1-F4), then the diff since `chore/after-046`'s brief 051 commits.

## Housekeeping
Branch `chore/after-046`. Commit the report only; don't push. Report in `_reports/` (next free number, `ets-code-review` format, production deploys: 0). Mark this brief done; update `NOTES.md`.
