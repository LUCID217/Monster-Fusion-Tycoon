# 084: Release review of brief 082, save transfer (scheduled cloud session)

**Status:** done 2026-12-11 (report 105, report only; safe to release, nothing Critical or High)
**Written:** 2026-12-11 by Claude (chat). It runs as a one-off scheduled cloud session that chat set up on Eugene's standing yes (10 Dec, playbook 3a, unattended runs).

## Goal
The one fresh review before the release that carries save transfer. Saves are a one-way risk for players, so this review looks hardest at them.

## Before you start
- Fetch `origin/main` and `origin/feat/save-transfer`.
- If `_briefs/082-save-transfer.md` on that branch isn't marked done, stop. Write nothing and push nothing. End with "082 not ready; nothing reviewed". That counts as a clean stop.

## Do
1. Use the `ets-code-review` skill on `origin/main..origin/feat/save-transfer`, report only. You built none of it.
2. Run `MFT_RELEASE=1 bash tools/check.sh` at the start and at the end. A single failure that passes 6 of 6 alone is noted as flaky, not a stop; say which test.
3. Look closest at:
   - import always asks first and backs up the current save
   - newer-version, corrupt and non-save imports are refused and change nothing
   - export → import round-trips a v12 save exactly (apart from `deviceId`)
   - restore from backup asks first and backs up first
   - the null-creature and string-version boot fixes
   - whether the save format changed (it shouldn't)
   - the two load-flaky tests from report 103 now pass 8 of 8 four at a time
4. Run the hunt list's saves-and-shares group in full.
5. Verdict: is it safe to release?

## Done when
- Commit the report on `feat/save-transfer` and push that branch (never `main`, no PR, no merge). Chat opens the PR.

## Rules (playbook 3a)
- Time box: about 60 minutes. Past it, commit what you have, mark the report "time box reached", push, stop.
- Report only: fix nothing. Two strikes and stop.
- Don't start another session, helper agent or scheduled task, and don't write briefs.
- No merge, PR, deploy or Netlify action.
