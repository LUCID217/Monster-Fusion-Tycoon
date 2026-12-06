# 060: Brief 043, stalled downloads and used-up retries never leave a dead card
Branch: `perf/art-delivery` (PR #20), on top of `7051e8e`   Check: `bash tools/check.sh` CHECK: OK (95 tests, all green, 6 m 21 s) on `bc227e5`; this commit is the report and docs only   Pushed: no   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the chain prompt, 2026-12-05): brief 043 only, with report 059 E1 approved, including the brief 034 test-expectation change.

## For Eugene (plain English)
**A picture now goes on a card only once it has actually downloaded.** Before, a download that hung for more than 3 s was put on the card anyway; if the signal then dropped (a tunnel, a lift, wifi handing over), the card kept a dead picture (flames only or the broken-picture icon) until a reload. Now the card keeps the pale loading shape while it waits, shows the picture when it arrives, and tries again if it fails.

**Pictures come back on a weak signal without a reload.** After the three quick retries (2, 5 and 15 s) the game keeps asking every 15 s for cards on screen, and at once when you switch back to the tab. Before, it waited for the phone to say "back online", which a phone with bars but no data never says. Cards off screen are never asked for.

**Memory stays flat while pictures can't load.** Replaced cards no longer pile up (392 dead boxes after a minute before, 50 now).

**What to look at on the phone re-test:** in a weak-signal spot the cards should show the pale loading shape (or the no-signal shape), never flames-only or a broken icon, and fill in by themselves once the signal is back.

## Done
| Commit | What |
|---|---|
| `b696b7b` | **F1.** `decodeImage()` (`js/ui.js`) no longer hands back the image at `CONFIG.artDelivery.decodeTimeoutMs`: it resolves `{ stillComing }`, a promise on the same download, and keeps the cache entry so a re-mount (every income tick) joins that one download; the entry is marked ready if the bytes arrive and dropped if they fail. `paintArt()` waits on it with the loading shape on the card: drawn when the bytes arrive, `artFailed()` (the retry schedule) when it fails; nothing is drawn or pooled before. The timeout now only stops warming from waiting (comment in `CONFIG`, value unchanged). The http test server gains picture modes (`close`, `holdclose`, `holdsend`, `hold`, from report 059's harness) and records what it sent. **Test expectation change (E1):** brief 034 fix 4's test now expects a stall to keep the loading shape with no picture node, a second card to wait on the same download, and both to be drawn when it arrives, with one request. New tests at 3×: **043 F1a** held 6 s then closed, server recovers; **043 F1b** held 6 s then sent, one request each; **043 F1c** never answered. CODING_STANDARDS line added. |
| `6065a91` | **F3.** After the last `retryMs` wait, `artFailed()` keeps asking at that last wait (15 s), still through the observer, so only boxes on screen are asked for; the no-signal shape shows once the list is used up (`tries > retryMs.length`). `visibilitychange` to visible gives a fresh set of retries, like `online` (shared `retryAllNow()`). No new CONFIG key. GLOSSARY "No-signal shape" and the `retryMs` comment updated. New tests: **043 F3** host down past every retry, no online event: no picture requests while the cards are on another tab for 17 s, then drawn within one last wait of the host coming back; **043 F3, P1** retries used up, then `online` (report 059 P1) or the tab shown again draws the picture within 1.5 s (the next timed ask is 3 s away; the test shortens `retryMs` at run time, as the battle tests do with `stepMs`). |
| `bc227e5` | **F4.** `waitToRetry()` drops disconnected boxes from `retryBoxes` whenever one is added (`artFailed`, the observer, `mountArt`). The F3 host-down test now runs 60 s of income ticks first and counts detached `.art` boxes after a forced GC: must stay under `sweepAt` (300). |
| (this commit) | This report, brief 043 marked done (the brief file was untracked; committed now), NOTES, milestone line. |

### Each new test fails on `5b07ca7`
Run on a `git archive` copy of `5b07ca7` with the new `tests/run.mjs`, rebuilt, never the repo:
| Test | On `5b07ca7` | Now |
|---|---|---|
| brief 034 fix 4 (brief 043) | fails: `{"loading":false,"image":true}` past the timeout | passes |
| 043 F1a held then closed | fails: 7 picture nodes for files never sent (`beast_tender_baby_ember`) | passes |
| 043 F1b held then sent | fails: 7 picture nodes before the files arrived | passes |
| 043 F1c never answered | fails: 7 picture nodes for files never sent | passes |
| 043 F3, F4 host down | fails: 392 detached boxes (want under 300), and 15 s + 2.5 s after the host is back 4 of 6 cards still show the no-signal shape | passes (50 detached; 122 with F3 alone) |
| 043 F3, P1 | fails: the tab shown again does not draw the picture | passes |
The `online` half of the P1 test passes on `5b07ca7` by design (it guards report 059's mutation P1); with the `online` listener removed from today's code it fails (`online: ... not drawn within 1500 ms`).

Report 045's tick test ("art delivery (brief 028 fix): 10 income ticks ... no new picture requests and no new art nodes") stays green, as do the brief 039 tests.

## Blocked
Nothing.

## Needs Eugene
- Nothing new to decide. E1 (the test-expectation change) was approved in the chain prompt and is applied as described above.
- Still owed before release (report 059 E7): the phone re-test on the preview after briefs 044 and 045, your eye check of the loading and no-signal shapes, and `check_deploy.sh` on the final preview.
- Production deploys this run: 0. Not pushed (brief 044's thread pushes).

## Notes for the next briefs
- The check now takes about 6.5 minutes (was about 5.5): the six new http tests run in real time against the real `retryMs` (the host-down test alone is about 100 s). Only the P1 test shortens the waits.
- Report 059's nit stands: two boxes for one creature at two sizes share one retry counter. Not touched.
- `watched` still holds detached boxes until `sweepAt` (report 049 #9); the 50 measured here is that set between sweeps.

## Playbook
- **A promise that races a timeout must say which side won.** Here the timeout resolved with the same value as success (the image), so every caller treated "still downloading" as "arrived". Resolve a timeout with its own marker and let each caller decide whether to keep waiting.
- **A retry schedule ends in a slow repeat, not in silence.** Repeat at the last wait for what is on screen, and restart on the tab being shown again; "wait for the online event" never fires on a phone with bars but no data.
- **A waiting list keyed by element sweeps disconnected entries on every add**, or it holds every card a re-render replaces.

## How it was tested
- `bash tools/check.sh` (`NODE_PATH=$APPDATA/npm/node_modules`) before each commit: `b696b7b` 93 tests, `6065a91` 95, `bc227e5` 95; each `All green.`, `CHECK: OK`, exit 0. dist rebuilt and committed with each source change.
- Fails-on-old: the table above, on a scratch copy of `5b07ca7`. Detached-box counts for `bc227e5` and `6065a91` from the same test with its limit set to 0 in a scratch copy, to print the number.
- Everything is Playwright Chromium at 390×844, 3× (the shipped build with its service worker for the http tests). No real phone, no Safari.
