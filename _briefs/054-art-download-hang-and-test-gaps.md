# 054: A picture download that never ends, the card pile-up, and test gaps (report 063 E2, E3)

**Status:** done (report 075, 2026-12-07)
**Written:** 2026-12-07 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED (the overnight queue prompt counts).

## Goal
Fix report 063's F1 to F4, all Low, two-way, left for after the PR #20 release: a download that hangs without closing is never asked for again, cards pile up in memory while it hangs, five deliberate breakages still pass the tests, and one test fails on a busy PC.

## Do
Follow report 063's Findings exactly (`_reports/2026-12-06-063-review-043-045.md`, F1 to F4: Where, Fix, Acceptance):
1. **F1.** In `decodeImage` (`js/ui.js`), a download still going after one more last-`retryMs` wait (15 s, no new CONFIG key) is cancelled (clear the image's `src`), dropped from `decodedImages` and resolved as failed, so the card joins the normal retry schedule.
2. **F2.** No per-card waiting: one waiting list per download (box → job, swept of boxes that left the page, as `waitToRetry` does); paint the boxes still on the page when the download ends.
3. **Tests (F1, F2):** 043 F1c extended: downloads held with no end; after the server answers new requests (old ones still held) the on-screen pictures are drawn within one last retry wait plus 2.5 s; and over 60 s of ticks with the downloads held, detached `.art` boxes stay under `CONFIG.artDelivery.sweepAt`.
4. **F3.** The N14 retry-pace test (host down 40 s: requests for one on-screen picture within the schedule plus one spare); N5: assert with the repeat wait raised for the test (or state why not in the test's comment); N3: a failed picture inside the creature window is asked again after its wait with ticks paused.
5. **F4.** The brief 041 (report 059 P4) test reads how many own creatures were actually warmed and compares against that. No product change.
6. Run each new test against its mutation (N3, N5, N14, and undo F1 and F2 one at a time) and list the results.

## Done when
Every new test fails with its fix undone and passes with it, the mutation list is in the report, and `bash tools/check.sh` passes (run it twice: report whether `brief 039 B` flaked).

## Out of scope
- Brief 042 (hashed names, worker guard, `immutable`) and report 063 E4. The product side of F4.
- Any new `CONFIG` key or value change. Any save change.
- No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `docs/adr/0011-art-files-on-demand.md`, `docs/adr/0012-service-worker-recovery.md`, `_reports/2026-12-06-063-review-043-045.md` (F1 to F4 and the mutation table), `js/ui.js` (`decodeImage`, `paintArt`, `waitToRetry`, `retryAllNow`, `warmSoon`), the 039, 041, 043 and 045 tests in `tests/run.mjs`, report 063's probe scripts in `_reports/2026-12-06-063-review-043-045/`.

## Housekeeping
Branch `chore/after-046` (continue on it). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
