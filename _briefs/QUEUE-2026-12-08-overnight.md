# Overnight queue, 2026-12-08

Written by Claude (chat). Eugene starts it with one prompt that says CONFIRMED; that prompt approves every brief listed here, in this order, and nothing else.

## Before it starts
Done: `chore/after-046` was released on 2026-12-08 (PR #22), so brief 056's newer-save guard is live.

## Order
0. **Record the release first** (same session as brief 058, before it starts): PR #22 (`chore/after-046`: briefs 051, 053, 054, 056) was merged by Eugene on 2026-12-08 at about 11:43 AEDT, merge commit `90d77ee`, **Production deploys: 1**. Eugene checked the live game on his phone: his save loads and Help shows "How money works". Fast-forward local `main` to `origin/main` without checking it out (`git fetch origin main:main`), write a short release report in `_reports/`, and add one line to `NOTES.md`. Make branch `feat/levels-v11` from `origin/main` (it contains all of `chore/after-046`).
1. `_briefs/058-levels-save-v11-stage-cards.md` on a new branch `feat/levels-v11` from `chore/after-046` (blocked if brief 056 isn't on that branch).
2. `_briefs/059-review-brief-058.md`: **only in a fresh session that didn't build 058.** If the chain can't give it a fresh session, skip it and say so.

## Rules for the night (Eugene is asleep: nobody can answer a question)
- One brief per session, in order. One session in the folder at a time.
- Never push, merge, open a PR, check out `main`, or deploy. No Netlify action.
- Never answer a Needs Eugene question yourself: write it in the report and carry on with the rest of that brief, if the rest doesn't depend on it.
- A brief that fails twice or is blocked: commit what works, write the blocker in its report, leave the brief open, and stop the queue (059 has nothing to review).
- Every brief ends with `bash tools/check.sh` passing. If it can't pass, the brief is blocked.
- No art or prompt-file change. Only the `CONFIG` keys and the save change that brief 058 names.
- At the end, append a "Morning summary" to this file: for each brief, done or blocked, its report file name, and the Needs Eugene items in one line each.
