# Step-by-step queue, 2026-12-10: economy floor

Written by Claude (chat). Eugene starts it with one prompt that says CONFIRMED. That prompt approves every brief listed here, in this order, and nothing else.

## Before it starts
- **No other Claude Code session may be open on this folder.**
- These three files are untracked when the queue starts. 076 commits them on `feat/economy-floor` first.

## Order
1. `_briefs/076-economy-floor-4h-clock.md`
2. `_briefs/077-review-economy-floor.md`: only after 076 is done, and only in a session that didn't build it. If it finds anything Critical or High, it doesn't push, and the queue stops.

## Rules
- One brief per session, in order.
- Never push `main`, merge, open a PR or deploy. No Netlify action. The only push is `feat/economy-floor`, by 077 on a clean review.
- Never answer a Needs Eugene question yourself: write it in the report.
- A brief that fails twice or is blocked: commit what works, write the blocker, leave it open, stop the queue.
- Every brief ends with `MFT_RELEASE=1 bash tools/check.sh` passing.
- At the end, append a Summary to this file:
  - each brief: done or blocked, with its report
  - Needs Eugene items, one line each
  - check times
  - whether the branch was pushed
