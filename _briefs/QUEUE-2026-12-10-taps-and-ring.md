# Step-by-step queue, 2026-12-10: taps, tidy, Ring

Written by Claude (chat). Eugene starts it with one prompt that says CONFIRMED. That prompt approves every brief listed here, in this order, and nothing else.

## Before it starts
- **No other Claude Code session may be open on this folder.** Sessions on the same folder share one checkout.
- The folder is on `design/store-and-ads`. Brief 072 step 0 backs that branch up to origin, then starts `feat/taps-and-ring` from `origin/main`. These four files are untracked when the queue starts: 072 commits them on `feat/taps-and-ring` first.

## Order
1. `_briefs/072-taps-tidy-faster-check.md`
2. `_briefs/073-ring-feels-live.md`: only after 072 is done.
3. `_briefs/074-review-taps-and-ring.md`: only after 073 is done, and only in a session that built neither brief. If 074 finds anything Critical or High, it doesn't push. The queue stops and the finding goes to Eugene.

## Rules
- One brief per session, in order.
- Never push `main`, merge, open a PR or deploy. No Netlify action. The only pushes allowed are the backup of `design/store-and-ads` (072 step 0) and `feat/taps-and-ring` (074, on a clean review).
- Never answer a Needs Eugene question yourself: write it in the report.
- A brief that fails twice or is blocked: commit what works, write the blocker, leave it open, stop the queue.
- Every brief ends with `bash tools/check.sh` passing (074 with `MFT_RELEASE=1`).
- At the end, append a "Summary" to this file:
  - each brief: done, skipped or blocked, with its report
  - Needs Eugene items, one line each
  - check times
  - whether the branch was pushed
