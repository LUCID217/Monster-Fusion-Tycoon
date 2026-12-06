# 043: Stalled downloads and used-up retries never leave a dead card

**Status:** done (report 060, 2026-12-06: commits `b696b7b`, `6065a91`, `bc227e5`; check green, 95 tests)
**Written:** 2026-12-06 by Claude (chat), from report 059 (fresh review of briefs 037–041). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
A picture whose download hangs past 3 s and then fails gets drawn, pooled, and never asked for again (report 059 F1, High). After the three retries are used up, only an `online` event brings a picture back, and a weak signal never fires one (F3). Meanwhile, replaced cards pile up in the waiting list (F4). Fix all three in the same `ui.js` code. The rule: a picture is drawn and kept only after its bytes arrive.

## Do
1. **F1:** `decodeImage` (`js/ui.js`) keeps the image's own load going after `decodeTimeoutMs` and reports "still coming" instead of handing back the image. `paintArt` leaves the loading shape on the card and pools nothing. It waits on that same download: drawn when it arrives, `artFailed` (the retry schedule) when it fails.
   **Test expectation change (report 059 E1):** brief 034 fix 4's test changes from "a stall is drawn at 3 s" to "a stall keeps the loading shape". This needs Eugene's approval of E1: if the CONFIRMED prompt doesn't say E1 is approved, stop and ask.
2. **F3:** after the last `retryMs` wait, keep asking at that last wait (15 s) for cards that are on screen, through the observer as now, so nothing off screen is asked for. Treat `visibilitychange` to visible like `online`: a fresh set of retries. No new CONFIG key.
3. **F4:** drop disconnected entries from `retryBoxes` whenever a card is added (or key it so a rebuilt card replaces its old one).
4. Add a hold-then-close mode to the http test server (from `_reports/2026-12-06-059-review-037-041/review_harness.cjs`). Tests, all at the phone's 3× ratio:
   - held 6 s then closed, then the server recovers: never a picture node for a file that didn't arrive, and the picture is on the card within the retry schedule with no reload;
   - held 6 s then sent: loading shape until it arrives, then the picture, with one request;
   - held forever: loading shape, never a blank card or a broken-picture icon;
   - host down 30 s with no online event: the picture is back within one last-wait after the host recovers, and no requests are made while the card is off screen;
   - (F7 P1) retries used up, then `online` fires: the picture is drawn;
   - F4: after 60 s of ticks with the host down, detached `.art` boxes stay under `sweepAt`.
   Each new test must fail on `5b07ca7`.
5. Report 045's tick test (0 new art nodes, 0 requests) stays green. Add the CODING_STANDARDS line: "A picture is drawn and kept only after its bytes arrived; a timeout shows the loading shape and never stands in for success." Rebuild `dist/`.

## Done when
The new tests fail on `5b07ca7` and pass after the fixes, and `bash tools/check.sh` passes.

## Out of scope
Cache headers (044), worker fixes and other test gaps (045), push or deploy.

## Read first
Report 059 F1, F3, F4 and F7 (P1), with its folder's harness and screenshots. `js/ui.js` (`decodeImage`, `paintArt`, `artFailed`, `retryFailed`, `mountArt`), `CONFIG.artDelivery`, `tests/run.mjs` (brief 034 fix 4, brief 039 tests, http block).

## Housekeeping
Branch `perf/art-delivery` (pre-release: ships in the same single deploy as PR #20). One commit per finding. Commit only; don't push, merge or deploy. Report in `_reports/` (Done with commit hashes, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the `CLAUDE.md` milestone line.
