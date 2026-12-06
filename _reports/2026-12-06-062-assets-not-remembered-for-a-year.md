# 062: Brief 044, a missing file is never remembered for a year
Branch: `perf/art-delivery` (PR #20), on top of `399b2a1`   Check: `bash tools/check.sh` CHECK: OK (99 tests, all green) on `21d06a4`; the report commit is docs only   Pushed: yes, `c905b76` (Eugene approved in the thread); this commit pushed too   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the chain prompt, step 3; report 059 E2 Option A). Scope: report 059 F2 (Option A) and F8. Not Option B's worker guard or hashed names (brief 042).

## For Eugene (plain English)
**A picture that is ever missing on the server can no longer get stuck as "missing" on a phone for a year.** Netlify was putting the "keep this for a year, never ask again" label on its *not found* answers under `/assets/` too. Pictures under `/assets/` are now labelled "check for a newer copy" (`no-cache`), like the page. Players lose almost nothing: the game's own offline store (the service worker) still serves pictures it has seen without asking the server, and a check-for-newer on a picture that hasn't changed is a tiny "still the same" answer.

**The deploy check is stricter.** `check_deploy.sh` now also asks for two pictures that don't exist and fails if their 404 would be kept, wants `/assets/` fresh, and prints the build on the preview next to the build in this folder, warning when they differ (so it can't pass against a preview that hasn't rebuilt yet).

**Brief 042 must not turn the year-long rule back on** without hashed file names and the worker's ask-again guard. That's written in ADR 0011, NOTES and brief 042 already carries it as step 4.

## Done
| Commit | What |
|---|---|
| `d44a717` | **F2 Option A.** `tools/build-single.mjs`: the `/assets/*` rule in `dist/_headers` is `Cache-Control: no-cache` (was `public, max-age=31536000, immutable`); comment says why and when it may change. `dist/_headers` rebuilt. `sw.js` and the page stay `no-cache`. The build id is unchanged (`ef38514b3b`): `_headers` is not part of it. |
| `27879af` | **F2/F8 in `tools/check_deploy.sh`.** `/assets/*` checked like the page (no-cache or max-age=0, never immutable). New `missing` probe: `/assets/creatures/256/zz_nope.webp?v=00000000` and `/assets/game/zz-nope.webp` must answer 404 with no `immutable` and no `max-age`/`s-maxage` above 0. Reads `BUILD` from local `dist/sw.js`, prints `Build:  deployed X, local dist/ Y`, and prints a `WARN` (exit code unchanged) when they differ or either is missing. Tests: brief 040's header test now wants `/assets/*` no-cache and no `immutable` or long `max-age` anywhere in `dist/_headers`; new test **brief 044** runs the script (async `execFile`, so the in-process server can answer) against the shipped-build server. The server's 404s now carry the path's Cache-Control rule as Netlify's do, and `st.cc` can override a header per path and status. CLAUDE.md command row updated. |
| `fc279c0` | ADR 0011: the cache-header line (why no-cache, the condition for `immutable`, brief 042 must carry the guard). |
| (this commit) | This report and its folder, brief 044 marked done (the brief file was untracked; committed now), NOTES, milestone line. |

### The new test catches the old rule
The **brief 044** test checks: (1) on `dist/` as built, `DEPLOY HEADERS: OK`, no `WARN`, both missing probes print `ok`; (2) a second build laid over `dist/` (a different `BUILD`): `WARN … not the one in dist/`, still exit 0; (3) 404s under `/assets/` sent `public,max-age=31536000,immutable`: exit 1, only the `missing` lines fail; (4) 404s sent `max-age=86400`: exit 1; (5) every `/assets/` answer a year and immutable: `creature` and `vinyl` fail.
Mutation: `dist/_headers` line 2 put back to `public, max-age=31536000, immutable` → both the brief 040/044 header test and the brief 044 test fail (creature, vinyl and both missing probes print FAIL). Restored by rebuilding.

### Deploy check
- **Before the push** (`check_deploy_before.txt`): preview build `09f55f530b`, local `ef38514b3b`, `WARN` shown; page and `sw.js` ok; creature, vinyl and both missing-file 404s FAIL with `public,max-age=31536000,immutable`. `DEPLOY HEADERS: FAIL`, as expected for the old build. This also confirms report 059 F2 on today's preview.
- **After the push:** see the section "After the push" below.

### Test (3) raced once the pictures were no-cache (fixed in the test)
After the report commit, the Stop hook's check run failed **shipped build over http (3)** once ("the changed picture's old entry is still in mft-art"). Repeat runs of that test alone: 2 failures in 7 with `/assets/*` no-cache, 0 in 10 with the old immutable rule. Cause: the test read `mft-art` as soon as the old shell cache was gone, but the worker's activate step deletes old shells first and sweeps `mft-art` after, so the test could read mid-sweep; no-cache pictures make the page's network traffic slower and that window easier to hit. A first guess (a late picture write from the replaced worker) was tried in the worker and did not stop the failures (1 in 12), so it was taken out. Fix: the test now waits until the new worker is `activated` (its whole activate step, sweep included, has finished) before reading `mft-art`. 14 in 14 pass; with the sweep's delete removed from the worker the test still fails (`…still in mft-art: …construct_seer_baby_ember.webp?v=fa3796e7…`). No worker or game code changed for this.

## Blocked
Nothing.

## Needs Eugene
- Nothing new from this brief. Next: the planned fresh review (chain step 4), the phone re-test and the merge.
- Not new, for the release: `check_deploy.sh` must print `DEPLOY HEADERS: OK` with matching build ids on the preview before merging.

## Playbook
- Before giving any path a long cache life, ask the host for a missing address on that path and look at what its 404 sends (Netlify applies `_headers` rules to 404s). A deploy check should probe one missing address on every long-lived path. (Report 059 retro, now in the script.)
- A deploy check should print the deployed build id next to the local one and warn when they differ, so it can't pass against a preview that is still the previous push.
- A test that runs a shell script against an in-process test server must spawn it asynchronously (`execFile`, not `spawnSync`), or the server can't answer.

## After the push
Pushed `perf/art-delivery` at `c905b76` with Eugene's OK in the thread (preview only, no credits). The preview served build `ef38514b3b` on the third poll (about 30 s). `bash tools/check_deploy.sh https://deploy-preview-20--monster-fusion-0125bf.netlify.app` (`check_deploy_after.txt`): build ids match (`deployed ef38514b3b, local dist/ ef38514b3b`); page, `/monster-fusion-tycoon.html`, `/sw.js`, the creature and vinyl pictures all `no-cache`; both missing-file probes `404 Cache-Control: no-cache`. **`DEPLOY HEADERS: OK`.**
Note: the build id is made from the page and pictures, not `_headers`, so a headers-only change keeps the same id. Here the switch from `immutable` to `no-cache` on the same preview shows the new deploy is live. Production deploys this run: 0.
