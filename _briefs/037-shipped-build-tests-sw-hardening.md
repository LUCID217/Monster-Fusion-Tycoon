# 037: Shipped-build tests and service worker hardening

**Status:** done (2026-12-06, report 054; commits ea85403, e9c115f, 7cfe46d, 4bf02d0, not pushed)
**Written:** 2026-12-05 by Claude (chat), from report 053 (fresh review of PR #20). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
The check never runs the shipped build over http, so nothing proves the service worker's install, update, offline or fallback behaviour (report 053 F6). Add that test block, then use it to fix three worker problems: no timeout or fallback on a slow or failing page fetch (F3), any navigation being stored as "the page" (F4), and unawaited cache writes (F9). Every worker change after release costs a deploy, so these go in now.

## Do
1. **F6, tests first.** Add a "shipped build over http" block to `tests/run.mjs`, run by `tools/check.sh`. Base it on `_reports/2026-12-05-053-review-pr20/sw_harness.cjs`: a Netlify-like local server for `dist/` (the `/` rewrite, ETag/304), plus a second build made by patching a temp copy outside the repo. Tests (1)–(4) and (9) from F6:
   - (1) the worker installs and controls the page;
   - (2) an offline reload boots with 0 console errors and the shown pictures come from `mft-art`;
   - (3) second build with one picture hash changed: the first reload shows the new page, the old `mft-shell-*` cache is gone, and the changed picture's old entry is gone;
   - (4) a precache entry that 404s (use a URL the browser has never fetched, see F6's note): the old worker stays, the game loads, and a later good build installs;
   - (9) static: every manifest hash equals the sha1 of its 256 and 128 bytes, and every `/assets/` request the built page makes carries `?v=`.
   Confirm that removing `self.skipWaiting()` from the template makes (3) fail, then restore it.
2. **F3:** in `tools/sw.template.js`'s navigate branch, race the fetch against `NAV_TIMEOUT_MS` (a named constant in the template, 3000). If the timer wins and `caches.match(PAGE)` has a copy, answer with the copy and let the fetch finish in `event.waitUntil` so the cache still updates. Also fall back to the cached page when `!res.ok` and a copy exists. Tests: page delayed 10 s → game on screen from the cache within `NAV_TIMEOUT_MS` + 1 s; page answers 503 → game loads from the cache.
3. **F4:** store a navigation as the page only when its path is the scope root or ends with `PAGE` **and** its `content-type` starts with `text/html`. Other navigations go straight to the network. Test: open a picture URL in a second tab, go offline, reload → the game loads.
4. **F9:** wrap both `cache.put(...)` calls in `event.waitUntil(... .catch(() => {}))`. Covered by tests (2) and (3).
5. Rebuild `dist/`.

## Done when
The http block runs in `bash tools/check.sh`. The F3 and F4 tests fail on `71dc393` and pass after the fixes. The skipWaiting mutation is caught. `bash tools/check.sh` passes.

## Out of scope
Kill switch (038), picture retry and placeholders (039), headers (040), any `ui.js` change, any push or deploy.

## Read first
`_reports/2026-12-05-053-review-pr20.md` (F3, F4, F6, F9, "How it was tested") and its folder, `tools/sw.template.js`, `tools/build-single.mjs`, `tests/run.mjs`, ADR 0011.

## Housekeeping
Branch `perf/art-delivery` (pre-release: ships in the same single deploy as PR #20). One commit per finding. Commit only; don't push, merge or deploy. Report in `_reports/` (Done with commit hashes, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the `CLAUDE.md` milestone line.
