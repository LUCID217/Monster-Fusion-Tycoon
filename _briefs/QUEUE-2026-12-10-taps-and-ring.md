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

## Summary (written by review 074, 2026-12-10)
- **072** done: report 094 (taps land under the tick, two tabs, faster check, cuts).
- **073** done: report 095 (the Ring feels live, counter-moves; two win-rate lines about 2 points off).
- **074** done: report 096, safe to release, nothing Critical or High.
- Needs Eugene:
  - 094 E1 keep the tutorial test counting (rec. yes); E2 check limits 780 < 840 < 900 s (rec. yes); E3 close brief 014 (rec. yes).
  - 095 E1 accept the closest win-rate set (rec. yes); E2 signalled hit ×2.3 (rec. yes for now); E3 element specials ×1.5 (rec. yes); E4 dodged specials leave no effect (rec. yes); E5 Cleanse heals 35% (rec. yes).
  - 096 E1 fix the 073 UI test that edits the live fight, about 1 in 3 failures (rec. yes); E2 stop a background tab reloading the tab in use every 20 s (rec. yes); E3 Brute and Tender spam beats answering, keep for now and add a spam line to the next tuning (rec. yes); E4 accept the closest win-rate set, re-measured (rec. yes).
- Check times: 072 7 min 32 s, 12 min 59 s with `MFT_RELEASE=1`; 073 7 min 39 s; 074 `MFT_RELEASE=1` 13 min 35 s (failed: the 073 UI test, 096 F1) and 13 min 2 s (`CHECK: OK`).
- Branch: `feat/taps-and-ring` pushed to origin by review 074 (no PR, no merge, no deploy).
