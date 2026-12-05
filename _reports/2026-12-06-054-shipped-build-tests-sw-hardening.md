# 054: Brief 037, shipped-build tests and service worker hardening
Branch: `perf/art-delivery` (PR #20), on top of `3095f04`   Check: `bash tools/check.sh` CHECK: OK before the first commit and after every commit   Pushed: no   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the overnight chain prompt, 2026-12-05): brief 037 only.

## For Eugene (plain English)
**The check now runs the game the way Netlify serves it, service worker included, and the three worker problems from review 053 are fixed.** Before, a green check said nothing about offline play or updates. Now 8 new tests load `dist/` over http and prove: the worker installs; the game works offline with its pictures; a new deploy takes over on the first reload and cleans out the old cache; a deploy with a missing file doesn't break anything.

What changes for players (once this ships with PR #20):
- **Weak signal:** if the server takes more than 3 seconds, the game opens from the phone's copy instead of hanging (before: a 10 s server meant 10 s of blank screen). A server error page (503) now opens the game from the copy too.
- **Opening a picture in a new tab** no longer replaces the offline copy of the game with that picture.
- The worker's cache writes now always finish, even if the phone stops it right after.

Nothing to check by playing that you couldn't before; the phone re-test of PR #20 covers it.

## Done
| Commit | Finding | What | Test (each failed on `71dc393` code before its fix) |
|---|---|---|---|
| `ea85403` | F6 | "Shipped build over http" block in `tests/run.mjs`, run by `check.sh`. `dist/` served like Netlify (`/` rewrite, ETag/304, the three cache-header classes); second builds are the patched page and `sw.js` in a temp folder outside the repo, laid over `dist/`. Tests (1) installs, precaches and controls; (2) offline reload, 0 console errors, every shown picture in `mft-art`; (3) a build with one picture hash changed: first reload shows the new page, old `mft-shell-*` gone, the changed picture's old entry gone; (4) a precache entry that 404s (a URL never fetched): old worker stays, game loads, a later good build installs; (9) all 625 manifest hashes equal sha1 of the 256+128 bytes, `ART_VERSIONS` equals the manifest, every `/assets/` request the page and worker make carries the right `?v=`. | Mutation: removing `self.skipWaiting()` makes (3) fail (old shell kept, new worker waiting). Checked on the old template and again on the final one, then restored. |
| `e9c115f` | F3 | The page fetch races `NAV_TIMEOUT_MS` (3000, named constant in `tools/sw.template.js`). Timer wins or the server answers an error status, and a copy is cached: the copy is served. The network answer still finishes in `event.waitUntil` and is stored when it arrives. Nothing cached yet: waits for the network as before. | Page delayed 10 s: game on screen within `NAV_TIMEOUT_MS` + 1 s, and the late page then reaches the cache (before: 10,052 ms). Page 503: game loads from the cache (before: the error page). |
| `7cfe46d` | F4 | A navigation is handled only when its path is the scope root or ends with `/PAGE`; it is stored only when ok and `text/html`. Other navigations go straight to the network. | Picture opened in a second tab, offline, reload: the game loads (before: the cached page was `image/webp`). |
| `4bf02d0` | F9 | The picture write is `event.waitUntil(art.put(...).catch(() => {}))`. The page write has been inside `event.waitUntil(... .catch)` since `e9c115f`. | Covered by (2) and (3). |

`dist/sw.js` rebuilt and committed with each worker change. To keep every commit green, the F3 and F4 tests were committed with their fixes; both were first run against the unchanged template and failed as listed. Brief 037 marked done; NOTES and the milestone line updated (last commit).

## Blocked
None.

## Needs Eugene
- Nothing new from this brief. PR #20 still waits on the rest of the chain (038, 039, 041), brief 040 (headers, your call on E3), a push, and your phone re-test.

## Notes for the next briefs
- The build id is a hash of the page only, so a worker-only change (like this brief) keeps the same `mft-shell-<build>` name. That is harmless here (the new worker precaches the same files into the same cache) but brief 038's kill switch should not rely on the shell name changing.
- The http block adds about 1.5 minutes to `check.sh` (full run about 5.5 minutes on this PC). `TEST_GREP="shipped build over http"` runs just the block.
- Brief 039 and 038 can add their http tests to this block: `shippedServer()`, `shippedBuild()`, `shippedInstalled()` and `swState()` are reusable.

## Playbook
- **Commit a fix's failing test with the fix, not before it, when the kit says every commit must pass the check.** Run the new test against the old code first and record that it failed (report table), then commit test and fix together. The record proves the test catches the bug; the history stays green.
- **Lay a patched second build over the real one instead of copying it** (serve from a temp folder first, then `dist/`): an update test needs only the page and the worker changed, and it avoids copying 1,300 files per run.

## How it was tested
`bash tools/check.sh` with `NODE_PATH=$APPDATA/npm/node_modules` (Playwright 1.65.2, Chromium): passed at the start (`3095f04`) and after each of the four commits, `All green.` `CHECK: OK`; dist rebuilt with no further diff. Chromium on this PC, 390×844 at 3× pixel ratio; no real phone.
