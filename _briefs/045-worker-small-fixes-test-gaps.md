# 045: Worker small fixes and the remaining http test gaps

**Status:** done (report 061, 2026-12-06: commits `a72d9d5`, `026901b`, `7d38bdf`, `a378eb4`; check green, 98 tests)
**Written:** 2026-12-06 by Claude (chat), from report 059 (fresh review of briefs 037–041). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Small things from report 059 that ride in the same push. The worker ignores a redirect once a phone has a cached copy (F5). The page timeout covers only the first bytes (F6, to be written down, not fixed). Six deliberate breakages still pass the tests (F7, besides P1, which brief 043 covers). Plus the review's nits.

## Do
1. **F5:** in `tools/sw.template.js`, return the network answer when it's a redirect as well: `first.ok || first.type === 'opaqueredirect'`. http test: installed worker, the page answers 302 → the tab ends on the new address. Add a line to ADR 0012: move the game's address by redirect only after a worker that follows redirects has shipped.
2. **F6:** write the limit down in ADR 0011: the 3 s page timeout covers the wait for headers, not a slow body.
3. **F7 tests** (each must fail on its mutation from report 059's table):
   - P3: the Dex warm test runs at 3× with an unowned discovered species;
   - P4: assert at most `decodedCache` warm decodes;
   - P5: after a fusion, the newborn's card picture is decoded at idle;
   - W6: test (3) also asserts an unchanged picture is still in `mft-art` after an update;
   - W9: after the 503, the cached page is still the game;
   - K2: the kill switch reloads open tabs (assert it, or state in ADR 0012 that it may not);
   - test (4): wait until the server has seen the request for the missing file and the install has settled, instead of a fixed 2.5 s.
4. **Nits:** change "silhouette" to "loading shape" in `docs/adr/0011-art-files-on-demand.md` and the `js/art.js` header comment. Commit the untracked `_briefs/033-island-menu.md` and `_briefs/042-picture-urls-small-fixes.md`.
5. Rebuild `dist/`.

## Done when
Each listed mutation fails a test, the F5 test passes, and `bash tools/check.sh` passes.

## Out of scope
Stall and retry logic (043), headers (044), push or deploy.

## Read first
Report 059 F5, F6, F7, the nits and the mutation table, plus `mutate_sw.cjs` in its folder. `tools/sw.template.js`, `tests/run.mjs` (http block, Dex warm test, test (4)), ADR 0011, ADR 0012.

## Housekeeping
Branch `perf/art-delivery` (pre-release: ships in the same single deploy as PR #20). One commit per finding. Commit only; don't push, merge or deploy. Report in `_reports/` (Done with commit hashes, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the `CLAUDE.md` milestone line.
