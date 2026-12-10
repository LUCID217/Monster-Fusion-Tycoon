# 077: Release review of brief 076 (economy floor, schema 12)

**Status:** done (report 099, 2026-12-10: safe to release, nothing Critical or High; `feat/economy-floor` pushed, no PR)
**Written:** 2026-12-10 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Run the one fresh review before the release that changes saves and money (CLAUDE.md "Process has to earn its cost": saves and money are where heavy process earns its cost). Run it only in a session that didn't build 076.

## Do
1. Use the `ets-code-review` skill on `origin/main..feat/economy-floor`, report only. Run `MFT_RELEASE=1 bash tools/check.sh` at the start and at the end.
2. Look closest at:
   - the v11 → v12 migration (backup first, v99 untouched, a reload changes nothing, old charges converted fairly)
   - every currency change going through `grant()` and `spend()`
   - the 4-hour allowances and the 2-refill cap
   - the clock guard both ways
   - round trips losing value
   - the Shop's limit text matching `CONFIG`
3. Run the hunt list's economy, clock and saves groups in full.
4. Verdict: safe to release? If nothing Critical or High is open, push `feat/economy-floor` (never `main`, no PR, no merge). Chat opens the PR.

## Done when
- The report is written with a verdict.
- The check has run at the start and the end.
- The branch is pushed, or the report says why it wasn't.

## Out of scope
- Fixing anything (report only).
- Any merge, PR or deploy.

## Housekeeping
Report with the next free number (Production deploys: 0). Commit it on `feat/economy-floor` before the push. Mark this brief done.
