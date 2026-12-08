# 061: Steady the flaky shipped-build tests, and correct the browser floor

**Status:** open (blocked 2026-12-08, report 082: Do 4, 5, 6 done; the flaky tests are not steadied, see report E1)
**Written:** 2026-12-08 by Claude (chat). Renumbered from 060 (the clip pipeline brief keeps 060). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Two shipped-build tests fail now and then on unchanged code when the PC is busy (`shipped build over http (043 F3, F4)`: "the service worker never controlled the page", reports 076 and 078; `shipped build over http (043 F1a)`, report 075 E3). Every random failure costs a rerun or stops an overnight brief. Also fix review 078's E1 and E2: the browser floor written in brief 056 is wrong, and the browser check misses the service worker. Tests, tools and docs only.

## Do
1. **Find why each test flakes.** Reproduce under load (run the test 20 times alone, and 20 times while something keeps the CPU busy, for example a second `check.sh` or a busy loop). Record the failure rate before.
2. **Fix the waits, not the checks.** Replace fixed sleeps and polls with the real events (`navigator.serviceWorker.ready`, `controllerchange`, a reload once the worker is active, the server's own request log) and give them a clear time limit with a message that names what didn't happen. Don't add blind retries, and don't loosen what a test asserts. If a test is wrong in what it assumes, say so and fix the assumption.
3. **Prove it.** Each fixed test passes 20 of 20 alone and 20 of 20 under load, and still fails with its fix undone (the mutation the test exists for). Put the numbers in the report.
4. **Browser floor (review 078 E1).** The shipped page loads through an import map, so the real floor is Chrome / Android WebView 89 and Safari / iOS 16.4. Correct the line in `CODING_STANDARDS.md`. Make `tools/browser_floor.sh` fail if `index.html` uses an import map while that line names an older floor.
5. **Service worker in the browser check (review 078 E2).** `tools/browser_floor.sh` also scans `tools/sw.template.js` (and `dist/sw.js`).
6. Under Needs Eugene, one line: iPhones on iOS 13.4-16.3 get a blank page today (old, not caused by this). Supporting them would need an import-map fallback (for example a small shim script); give its size and cost, and recommend whether it's worth it.

## Done when
The failure rates before and after are in the report, each fixed test passes 20/20 alone and under load and fails with its fix undone, `browser_floor.sh` refuses a planted old floor line and a planted `.at(` in `tools/sw.template.js` (shown once each), and `bash tools/check.sh` passes twice in a row.

## Out of scope
- Any game code change, `CONFIG` change or save change. The import-map fallback itself.
- Other tests, unless they share the same broken wait (then fix the shared helper and list them).
- No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `CODING_STANDARDS.md`, `_reports/2026-12-07-075-brief-054.md` (E3), `_reports/2026-12-07-076-review-053-054.md`, `_reports/2026-12-08-078-review-brief-056.md` (E1, E2, Blocked), `tests/run.mjs` (the two tests, their helpers, and any brief 058 test that flaked: the fused-child test failed once on a busy PC), `tools/browser_floor.sh`, `tools/check.sh`, `index.html`.

## Housekeeping
Branch `chore/steady-tests-2`, made from `feat/levels-v11` after review 059 (the next release carries both). An earlier, interrupted run left three uncommitted files in the worktree `C:/Users/eugen/AppData/Local/Temp/claude/s/744925649331/scratchpad/wt060` (branch `chore/steady-tests`): `CODING_STANDARDS.md`, `tools/browser_floor.sh`, `tools/check.sh`. Read them, reuse what is sound, and list in the report whether that worktree can be removed (don't remove it yourself). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
