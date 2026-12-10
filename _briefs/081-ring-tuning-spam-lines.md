# 081: Ring tuning: answers beat spamming

**Status:** done (report 102, 2026-12-10)
**Written:** 2026-12-10 by Claude (chat). It runs as a one-off scheduled cloud session (Eugene, 10 Dec: "yes E1-E3" to plan report 100, E1 = tonight's chain). Earlier yes: review 096 E3, "next tuning brief".

## Goal
Pressing Brute's or Tender's answer move whenever it's affordable beats waiting for the signal (review 096 E3 / F3). Answering at the right time should be the best line for every class. Balance numbers in `CONFIG.battle` only.

## Before you start
- Check out `fix/clock-guard`.
- If `_briefs/079-clock-guard-fixes.md` on it isn't marked done, stop: write nothing, push nothing, and end with "079 not done; 081 not started". That counts as a clean stop.
- Work on top of 079, in **separate commits**, so review 080 can pass 079 without this brief (plan R9).

## Do
1. Extend the 073 win-rate script (report 095) with a **spam line per class**: press the class answer move whenever it's affordable, signal or not.
2. Tune, in `CONFIG.battle` only:
   - **Cleanse heal:** 35% down to 20-25%.
   - **Brute's Heavy Slam cost or power:** so spamming it is worse than timing it.

   Two rounds at most. Then report the closest set and stop (brief 073's rule).
3. **Targets** (4,000 fights a line, commons at level 1):
   - Every 073 band still holds:
     - doing nothing 38-46%
     - only button 4: 65% or less
     - answering: 75% or more, and 10+ points above "only button 4"
     - each class's answer beats doing nothing by 10+ points
   - **New:** for each class, answering on signals beats that class's spam line by at least 5 points.
4. Update the win-rate band test to include the spam lines.

## Done when
- The table (every line against its target) is in the report.
- `MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt.

## Out of scope
- Anything outside `CONFIG.battle` and the win-rate tests.
- The save format.
- 079's work.

## Rules (playbook 3a)
- Time box: about 90 minutes.
- Two strikes and stop.
- Don't start other sessions, helper agents or scheduled tasks, and don't write briefs.

## Housekeeping
- Commit, then push `fix/clock-guard` (never `main`, no PR, no merge).
- Report with the next free number (Production deploys: 0, run time). Mark this brief done.
