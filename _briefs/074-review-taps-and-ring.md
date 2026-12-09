# 074: Release review of briefs 072 and 073

**Status:** done (report 096, 2026-12-10: safe to release, nothing Critical or High)
**Written:** 2026-12-10 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
This is the one fresh review before the release that carries 072 and 073 (CLAUDE.md "Process has to earn its cost": one review per release). Run it only in a session that built neither brief.

## Do
1. Use the `ets-code-review` skill, scoped to the diff `origin/main..feat/taps-and-ring`, report only.
2. Run `MFT_RELEASE=1 bash tools/check.sh` at the start and at the end, so the release-only tests run.
3. Pay particular attention to:
   - the tick and re-render loop (072 step 1)
   - the storage-event reload: it must never save over a newer save or loop
   - the quarantine list: nothing else is hidden in it
   - deleted files: nothing still imports or names them
   - the Ring replay staying identical
   - 073's win-rate table, re-run here independently
4. Verdict: is it safe to release?
5. If nothing Critical or High is open, push `feat/taps-and-ring` to origin (never `main`, no PR, no merge). Chat opens the PR.

## Done when
- The report is written with a verdict.
- The check passes with `MFT_RELEASE=1`, or each failure is listed.
- The branch is pushed, or the report says why it wasn't.

## Out of scope
- Fixing anything: report only.
- Any merge, PR, deploy or Netlify action.

## Housekeeping
- Report with the next free number (Production deploys: 0).
- Commit the report on `feat/taps-and-ring` before the push. Mark this brief done.
