# 075: Two small fixes before the taps-and-ring release

**Status:** done (report 097, 2026-12-10)
**Written:** 2026-12-10 by Claude (chat), from review 096. Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Fix review 096's E1 and E2 on `feat/taps-and-ring` so the release goes out in a single deploy. Both fixes are two-way and small. No `CONFIG` value, balance or save change.

## Do
1. **096 E1 / F1: the 073 UI test edits its live fight.**
   - In `tests/run.mjs` (`brief 073 UI`), stop writing `energy = 60` into `fightRecord().b`. Either set the start energy before the fight, the way the test already does for 100, or tap from the real start energy.
   - Add a check to the runner: a grep for any assignment to `fightRecord().b.` in `tests/run.mjs`, which fails the check if one is found.
   - Run the test alone 10 times. All 10 must pass.
2. **096 E2 / F2: a background tab reloads the tab in use every 20 s.**
   - Per 096's fix: a tab reloaded for another tab's save skips its boot save only while it is hidden or unfocused. Once it has focus, it saves once. The background tab, without focus, then stops autosaving and only reloads when it gets focus, so the two tabs can't loop.
   - Extend the 072 two-tab test: tab B hidden and unfocused, tab A idle for 45 s. A must not reload.
   - The existing 056 and 058 newer-save tests must still pass.

## Done when
- `MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt.
- The report gives the 10 reruns and the 45 s result.

## Out of scope
- Everything else, including 096 E3 (spam lines: next tuning brief) and any win-rate number.
- Any merge, PR or deploy.

## Housekeeping
- Branch `feat/taps-and-ring`. Commit, then push the branch (never `main`, no PR). Chat checks it and opens the PR.
- Report with the next free number (097). Sections: Done, Blocked, Needs Eugene, Production deploys: 0.
- Mark this brief done. Update the CLAUDE.md milestone line.
