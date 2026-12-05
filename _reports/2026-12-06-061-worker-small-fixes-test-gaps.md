# 061: Brief 045, worker small fixes and the remaining http test gaps
Branch: `perf/art-delivery` (PR #20), on top of `276c1aa`   Check: `bash tools/check.sh` CHECK: OK (98 tests, all green) on `a378eb4`; this commit is the report and docs only   Pushed: no   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the chain prompt; report 059 E3 to E6 approved to ride in this release). Scope: report 059 F5, F6, F7 and its nits. Not F8 or F2 (brief 044), not the stall and retry logic (brief 043, done).

## For Eugene (plain English)
**The game can move to a new web address later without phones getting stuck on the old one.** Before, a phone that had the game cached ignored a redirect and kept showing the cached copy at the old address. Now it follows the redirect. Nothing redirects today, so players see no change. ADR 0012 now says: only move the address after this version has shipped.

**One known limit is written down, not fixed.** The 3-second page timeout only covers the wait for the server to start answering. A server that answers at once and then sends the page very slowly is still waited on. Fixing it means reading the whole page into memory first; not worth it unless the phone re-test shows it (ADR 0011).

**Six ways the code could break without a test noticing are now caught**, and one test no longer leans on a fixed 2.5 s wait. Nothing a player sees changes.

**One small thing found on the way** (not fixed, outside this brief): the idle warm-up counts creatures, but the memory it fills also holds each element's flame picture, so with 24 own creatures and a full Dex page two or three own cards can still show the loading shape for a moment. Details under "Found on the way".

## Done
| Commit | What |
|---|---|
| `a72d9d5` | **F5.** `tools/sw.template.js`: the page branch returns the network answer when it is OK *or* an opaque redirect (`first.ok \|\| first.type === 'opaqueredirect'`), so a 302 on the game's address reaches the tab even when a cached copy exists. The http test server gains `st.redirect`. New test **shipped build over http (F5)**: installed worker, the page answers 302 to `/moved.html`, the tab ends on `/moved.html`. With the old line it fails: `the tab should end on the new address, it is on http://localhost:23758/ (the worker served its cached copy)`. ADR 0012 gains the line: move the game's address by redirect only after a worker that follows redirects has shipped. dist rebuilt. |
| `026901b` | **F6.** ADR 0011 "Known limit": the 3 s page timeout covers the wait for headers, not a slow body; why it is not raced. |
| `7d38bdf` | **F7.** Tests (below); `openPage()` gains a `scale` option for 3× pages. |
| `a378eb4` | **Nits.** "silhouette" → "loading shape" in ADR 0011 and the `js/art.js` header comment (the other "silhouette" words in `art.js` describe body outlines and the no-art placeholder, so they stay). `_briefs/033-island-menu.md` and `_briefs/042-picture-urls-small-fixes.md` committed. dist rebuilt (comment only). |
| (this commit) | This report and its folder, brief 045 marked done (the brief file was untracked; committed now), NOTES, milestone line. |

### F7: each report 059 mutation now fails a test
Run with `mutate_045.cjs` (report 059's runner with the greps pointed at the changed tests) on this working copy: one string replacement, rebuild, run the matching tests, restore. The files were restored after every run (`git status` clean apart from my uncommitted test edits).
| Id | Breakage | Test that catches it | Failing assertion |
|---|---|---|---|
| P3 | Dex page not warmed | brief 041 warm test, now at 3× with an ember species seen but not owned (at 3× cards use the 256px file, so only the Dex warm can ready the 128px one) | `the Dex page's found cell should be warmed at 128px and draw at once: {... "thumbReady":false,"now":false}` |
| P4 | Dex warm not capped | new **brief 041 (report 059 P4)**: 24 own creatures (frost, tide), all 25 ember species seen as legendaries (so every Dex cell has a seed the boot warm never saw); after one warm at most `decodedCache - warmMax` (24) Dex thumbnails are worked out | `the Dex warm worked out 25 thumbnails; the own warm took 24, so at most 24 fit in decodedCache (48)` |
| P5 | No warm after a fusion | new **brief 041 (report 059 P5)**: a real fusion resolved by the main loop on the Shop tab (nothing shows the newborn); after the idle wait its card draws at once | `the newborn's card should draw at once after the idle warm: {"drawn":false,"picture":false}` |
| W6 | Update deletes every cached picture | test (3) now caches an unchanged picture that is not on screen before the update, and asserts it is still in `mft-art` afterwards | `an unchanged picture was dropped from mft-art by the update: assets/creatures/256/avian_brute_baby_ember.webp?v=0325f3be` |
| W9 | Error page stored as the page | F3 503 test reads the cached page afterwards | `after the 503 the cached page is no longer the game (false)` |
| K2 | Kill switch does not reload open tabs | kill 2: after reload 1 the server sees a second page request with no hand reload | `the kill switch did not reload the open tab by itself` |
| W5 | Install swallows a failed precache (kept as the check on test (4)) | test (4), which now waits until the server has seen the missing file and the install has settled (none installing, the active worker `activated`) instead of 2.5 s | `the old worker's shell cache should be intact: {"mft-shell-buildC0000":0}` |
Baseline (no change): the 12 matching tests pass. Raw output: `out_mutations_first.txt`, `out_mutations_final.txt`.

Two first attempts were not good enough and were changed before committing, both found by the mutation run: (1) the P4 test first counted picture requests, but a Dex picture decoded at boot makes no new request, so the mutation passed; (2) test (4) first settled on "no worker installing", which a swallowed install reaches before it finishes activating, so W5 passed. Both now fail on their mutation.

## Found on the way (not fixed: outside this brief)
**The warm cap counts creatures, but the decoded cache also holds each element's flame picture.** `warmSoon()` gives the Dex warm `decodedCache - own` creatures, where `own` is the number of own creatures warmed. Each creature's art also draws its element's FX picture (`js/art.js:409`), and those are decoded into the same `decodedCache` (48). With 24 own creatures of two elements and a full Dex page of a third, one warm puts about 51 pictures into a 48-entry cache, and 2 of the 24 own cards no longer draw at once (seen in a first version of the P4 test that checked every own card after the warm; it failed on unchanged code, so the test was changed to check the cap itself). Effect: on a big roster, a couple of own cards can show the loading shape for a moment on first visit, then draw from the browser's memory cache. Severity Low. Fix idea for a later brief: count distinct pictures rather than creatures (or leave a few entries spare for the FX pictures). No brief created.

## Blocked
Nothing.

## Needs Eugene
- Nothing new to decide. E5 and E6 (report 059) are done here except F8 (`check_deploy.sh` build id), which is in brief 044.
- Optional: say whether the "Found on the way" item gets a small brief (after the release is fine).
- Still owed before release (report 059 E7): the phone re-test on the preview after brief 044, your eye check of the loading and no-signal shapes, and `check_deploy.sh` on the final preview.
- Production deploys this run: 0. Not pushed (brief 044's thread pushes).

## Playbook
- **Run the mutation against the new test before calling it done.** Two of the eight new checks here passed their own mutation on the first try (a request count that a warm cache hides, and an "install settled" condition reached mid-activation). A test written from the finding's wording is not yet proof.
- **To prove "something was not done", make the thing fresh.** Counting network requests or cache misses goes wrong when an earlier step already did part of it; give the test data a key nothing before it has seen (here, legendary Dex cells with new seeds).
- **Waiting on an event beats a fixed sleep, but wait for the end state** (here the active worker `activated`), not for the first sign of progress.

## How it was tested
- `bash tools/check.sh` (`NODE_PATH=$(npm root -g)`) on `a378eb4`: 98 tests (95 + F5, P4, P5), 0 failed, `All green.`, `CHECK: OK`, exit 0; dist rebuilt with no diff.
- F5 fails-without-fix: the template's old line put back, rebuilt, `TEST_GREP='over http \(F5\)'` → fails as quoted above; restored and rebuilt.
- F7: the table above.
- Everything is Playwright Chromium (the http tests at 390×844, 3×, the shipped build with its service worker). No real phone, no Safari.
