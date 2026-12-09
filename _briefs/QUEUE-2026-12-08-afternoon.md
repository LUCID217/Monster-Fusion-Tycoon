# Step-by-step queue, 2026-12-08 afternoon

Written by Claude (chat). Eugene starts it with one prompt that says CONFIRMED; that prompt approves every brief listed here, in this order, and nothing else.

## Before it starts
- **No other Claude Code session may be open on this folder.** Sessions on the same folder share one checkout (2026-12-08: three ran at once and tangled it). If another one is running, stop and say so.
- The main folder is on `feat/levels-v11` (tidied by Eugene; a stash "clash leftovers 2026-12-08" holds duplicate copies and can be ignored).

## Order
1. `_briefs/059-review-brief-058.md`: fresh review of the levels build. **First check whether it already ran:** if `_reports/` has a review of brief 058 or the brief is marked done, skip it and say so. A leftover review worktree exists at `.claude/worktrees/review-059-bf716d` (branch `claude/review-059-bf716d`): if it holds a finished report, commit that report to `feat/levels-v11`; otherwise run the review fresh. Only in a session that didn't build 058.
2. `_briefs/061-flaky-shipped-tests-and-browser-floor.md`: only after 059 is done and found nothing Critical or High. If 059 found something Critical or High, stop the queue: that comes first.

## Rules
- One brief per session, in order.
- Never push, merge, open a PR, check out `main`, or deploy. No Netlify action.
- Never answer a Needs Eugene question yourself: write it in the report.
- A brief that fails twice or is blocked: commit what works, write the blocker, leave it open, stop the queue.
- Every brief ends with `bash tools/check.sh` passing.
- At the end, append a "Summary" to this file: each brief done, skipped or blocked, its report, and the Needs Eugene items in one line each.

## Summary (2026-12-08)
- **059, done.** Report `_reports/2026-12-08-081-review-brief-058.md`, commit `6f98be5` on `feat/levels-v11`. The leftover worktree `review-059-bf716d` had no report, so the review ran fresh. No Critical or High; 2 Medium, 3 Low; check.sh passed at start and end.
  - E1 (Medium, before release): creatures that migrate in as kids and teens earn about +17% and +34% coins from the first v11 load. Accept it, or count only earned levels.
  - E2 (Medium): README still says schema 10, with nothing on levels. Next brief.
  - Still open from report 080: E1-E4.
- **061, blocked.** Report `_reports/2026-12-08-082-brief-061.md`, commits `39d57d4` and `ad12bb7` on `chore/steady-tests-2`; the brief is left open. The browser floor (Chrome 89 / iOS 16.4) and `browser_floor.sh` (scans the service worker, refuses an old floor line) are done. The flaky tests are not steadied: 043 F1a failed 7/20 and F3/F4 1/20 before, and two fix attempts still flaked. check.sh passed twice.
  - E1 (Medium, blocks 061): localhost answers reach Chrome 10 s or more late on this PC. The suspect is Avast Web Shield; not proven. Options: (a) check or exclude localhost in Avast and re-measure (recommended), (b) accept the flakes with one rerun, (c) a further brief.
  - E2 (Low): iOS 13.4-16.3 gets a blank page because of the import map. A shim isn't worth it now.
  - The worktrees wt060, wt060d and wtB, and the branch `chore/steady-tests`, can be removed (none removed).
- Queue stopped at 061 (blocked). Nothing pushed, merged or deployed; production deploys: 0.
