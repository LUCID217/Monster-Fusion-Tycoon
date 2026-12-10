# 079: Clock guard fixes (time zones, a clock set forward) and the flaky two-tab test

**Status:** done (report 101, 2026-12-10)
**Written:** 2026-12-10 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene's answers (10 Dec, "yes" to every recommendation):**
- review 099 E1: yes
- review 099 E2: yes
- report 098 E1: yes, the Ring guard is per window
- report 098 E2: no ×10 refund
- report 098 E3: yes, the "of 20" limit text

## Goal
Close the two clock holes review 099 found, before Stripe and the shop. Code only, no save change.

## Before you start
This runs as a one-off scheduled **cloud** session (Eugene, 10 Dec: "yes E1-E3" to plan report 100). Branch `fix/clock-guard` already exists on GitHub, cut from `origin/main` (`84453c6`, PR #26 live, schema 12) with this brief and 080 on it. Check it out and build on it.

## Do
0. **Flaky tests first** (plan report 100 R10). These come before the other steps, because a failing Stop hook costs a strike:
   - The 072 two-tab test (099 F4) waits for the game's reload before reading the page.
   - The `brief 069 UI` test ("taps that won't count should pop nothing", 2 failures in 10 in the cloud): fix it if the cause is a test race; otherwise quarantine it with the reason.
   - Run each alone 10 times and report the counts. If either still fails, quarantine it.
1. **099 E1 / F1: time zones.**
   - Count the dailies and the Ring's XP fights by a day number that only moves forward, like the allowances' `w`. Store the day the dailies were rolled as a UTC-based day index, or refuse a new local date that sorts before the stored one (report 099 F1; pick one and say why).
   - Test: one save booted in `Pacific/Kiritimati`, then `Pacific/Pago_Pago`, then Kiritimati gets one set of dailies and one set of XP fights.
2. **099 E2 / F2: a clock set forward, then back.**
   - Cap how long the guard holds: once the clock has read behind `maxSeen` for `CONFIG.clock.holdMaxSec` (86400 = 24 hours of play), accept the device clock (set `maxSeen` and each `w` back to now).
   - While the guard holds, the limit line reads "your clock moved back" instead of a refill time.
   - Test: clock a year ahead, then back, then 25 hours on. The allowance refills, and the text is right while the guard holds.
   - Extend 076's clock-guard test (`tests/run.mjs` near 6467) so it also checks that refills come back later.
3. **Records (docs only).**
   - In the CLAUDE.md milestone line, record PR #26 (`84453c6`, economy floor, schema 12) as live since 10 Dec, and move the rollback floor to PR #26.
   - Land `docs/design/store-and-ads.md` and report 092 from `origin/design/store-and-ads` (`git checkout origin/design/store-and-ads -- <paths>`), so the shop brief can cite them.
   - If step 1 or 2 adds a saved field, that's a schema bump (hard rule 5): say so first in the report (plan R7).

## Done when
- The new tests pass, and both flaky tests are fixed (10 of 10) or quarantined with a reason.
- `MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt.

## Out of scope
- Any `CONFIG` value other than `clock.holdMaxSec`.
- Rates and limits, the save format, Stripe, the shop and art.

## Rules for this run (playbook 3a)
- Time box: about 90 minutes. Past it, stop and report where you got to.
- Two strikes and stop.
- Don't start another session, helper agent or scheduled task, and don't write new briefs.

## Housekeeping
- Commit, then **push `fix/clock-guard`** (never `main`, no PR, no merge). The release review (brief 080) runs as a scheduled cloud session and reads the pushed branch.
- Report with the next free number. Sections: Done, Blocked, Needs Eugene (yes/no with a recommendation), Playbook, run time, Production deploys: 0.
- Mark this brief done; update NOTES.
