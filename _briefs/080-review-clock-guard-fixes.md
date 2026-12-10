# 080: Release review of brief 079 (scheduled cloud session)

**Status:** done (report 103, 2026-12-11; run by chat after the scheduled session hung)
**Written:** 2026-12-10 by Claude (chat). It runs as a one-off scheduled cloud session that chat set up on Eugene's standing yes (10 Dec, playbook 3a, unattended runs).

## Goal
Run the one fresh review before the release that carries 079, in a session that didn't build it.

## Before you start
- Fetch `origin/fix/clock-guard`. If the branch doesn't exist, or brief 079 isn't marked done on it, stop. Write nothing and push nothing. Your final message should say "079 not ready; nothing reviewed". That counts as a clean stop.

## Do
1. Use the `ets-code-review` skill on `origin/main..origin/fix/clock-guard`, report only.
2. Run `MFT_RELEASE=1 bash tools/check.sh` once at the start and once at the end. If Playwright or Chromium can't run here, say so and mark the check NOT RUN.
3. Look closest at:
   - dailies and XP fights across time zones
   - the guard releasing after 24 hours of play, and never earlier for a clock moved back a few hours
   - the limit text while the guard holds
   - the two-tab test passing 10 of 10
4. Verdict: is it safe to release?

## Done when
- If nothing Critical or High is open: commit the report on `fix/clock-guard` and push that branch (never `main`, no PR, no merge). Chat opens the PR.
- Otherwise: commit and push the report only, and say so first in your final message.

## Rules (playbook 3a)
- Time box: about 60 minutes.
- Report only: fix nothing.
- Two strikes and stop.
- Don't start another session, helper agent or scheduled task, and don't write briefs.
- No merge, PR, deploy or Netlify action.
