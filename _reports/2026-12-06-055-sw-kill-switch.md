# 055: Brief 038, service worker kill switch
Branch: `perf/art-delivery` (PR #20), on top of `9cc09d2`   Check: `bash tools/check.sh` CHECK: OK (82 tests, all green) on the code before its commits; the last commit is docs only   Pushed: no   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the overnight chain prompt, 2026-12-05): brief 038 only.

## For Eugene (plain English)
**If a future update ever breaks the offline cache on phones, one deploy now removes it.** `node tools/build-single.mjs --kill-sw` builds a recovery release. Its worker deletes the game's caches, removes itself and reloads any open game tab, which then loads normally from the internet. Saves are not touched (they live in the browser's storage, not in the cache). The next normal release puts the offline cache back.

Using it costs one production deploy (15 credits), and only you can approve it: that's now on the Needs Eugene list in `CLAUDE.md`, and the procedure is in ADR 0012. Nothing changes for players in a normal build, and nothing to check by playing.

## Done
| Commit | What |
|---|---|
| `7f80994` | `tools/sw.kill.js`: `install` → `skipWaiting()`; `activate` → delete every cache starting `mft-`, `registration.unregister()`, then `clients.matchAll({ type: 'window' })` and `client.navigate(client.url)` for each (a tab that can't be navigated is skipped; it is cleaned up on its next visit). No fetch handler. `build-single.mjs --kill-sw` copies it unchanged as `sw.js` and stamps the page meta `data-no-sw="1"`; `registerOfflineCache()` (`js/main.js`) skips registering when it sees that. `--out <dir>` builds to another folder (the test uses it so `dist/` is never touched); `--kill-sw --offline` is refused. Normal build unchanged except the one `main.js` check (`dist/` rebuilt and committed). |
| `6753812` | Two tests in brief 037's http block. **kill 1:** the real `--kill-sw` build's `sw.js` equals `tools/sw.kill.js`, its page equals the normal page plus `data-no-sw`, and committed `dist/` is the normal worker without the stamp. **kill 2:** install the normal build, switch the server to the kill build, reload → worker unregistered and no `mft-` caches; reload again → no registration, no controller, no `mft-` caches, page fetched from the network, pictures shown, `sw.js` never requested again, 0 console errors; then switch back to the normal build → the worker registers and controls again. |
| `902df7f` | ADR 0012 "Service worker recovery": the `/sw.js` URL never changes and is never cached (`no-cache` in `netlify.toml`); the kill build is the recovery path; one production deploy, Eugene approves; how to run it and roll forward. `CLAUDE.md` Needs Eugene: any kill-switch deploy. README: one line each in "What ships" and the file map. |
| (this commit) | Report, brief 038 marked done, NOTES, milestone line. |

Mutation checks (run, then restored): removing `self.registration.unregister()` from the kill worker fails kill 2 ("reg": true after reload 1); removing the `data-no-sw` check from `main.js` fails kill 2 (the kill page asked for `sw.js`, which on a phone would mean a reload loop). The second mutation was not caught by the first draft of the test, so the `sw.js` request check was added.

## Blocked
None.

## Needs Eugene
- Nothing new to decide. A kill-switch deploy, if one is ever needed, is yours to approve (ADR 0012). PR #20 still waits on the rest of the chain (039, 041), brief 040 (your call), a push, and your phone re-test.

## Notes for the next briefs
- The kill build's page has the same build id as the normal build of the same sources (the id hashes the page before the meta stamp). That's harmless: the kill worker doesn't use the build id.
- `check.sh` already fails if a kill build is committed with unchanged sources (the committed `dist/` page wouldn't match a fresh normal build). No extra guard added.
- The kill test builds the full kill `dist/` into the test temp folder (about 1,300 picture copies), so the two tests add some time to the check (not timed separately).

## Playbook
- **Give every recovery path a real-build test, plus a mutation run for each way it could silently fail.** The first draft of the kill test passed even when the kill page still registered a worker, because the kill worker removed itself again within the same second; only the mutation run showed it. Checking for a request that must never happen (`sw.js`) caught it.
- **Build flags that tests exercise should take an output folder** (`--out`), so a test can run the real build without touching the committed bundle.

## How it was tested
- `TEST_GREP="kill" node tests/run.mjs`: both pass; the two mutations above each fail kill 2.
- `NODE_PATH=$(npm root -g) bash tools/check.sh`: 82 tests, `All green.`, `CHECK: OK`, exit 0, including brief 037's 8 http tests (a normal build still registers, installs and updates).
- Emulated Chromium on this PC only; no phone.
