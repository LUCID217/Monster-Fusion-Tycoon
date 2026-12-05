# 057: Brief 041, first-visit smoothness (no 60 ms delay, warm at idle, Dex, shorter fade)
Branch: `perf/art-delivery` (PR #20), on top of `0728fad`   Check: `bash tools/check.sh` CHECK: OK (89 tests, all green) on the last code commit `db13808`; this commit is the report and docs only   Pushed: no   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the overnight chain prompt, 2026-12-05): brief 041 only.

## For Eugene (plain English)
**The first visit to a screen no longer shows loading blocks.** Before, the first time you opened the Den, the Ring or the Dex after starting the game, some cards showed the loading block for 0.1 to 0.25 s. Now, a moment after the game starts (and after every hatch or fusion), the game quietly gets your own creatures' pictures ready, plus the Dex page it opens on. In the measurements every first visit drew all its pictures before the first frame, on the PC profile and the phone profile.

**Every tab switch is quicker to settle.** The fade-in is half as long (0.09 s instead of 0.18 s) and no longer slides up 4 pixels.

**The cost:** on start-up the game now downloads your own creatures' pictures (up to 24) and one Dex page (up to 25 small ones) in the background, up to about 500 KB (report 053's estimate: about 14 KB per picture) that you would otherwise download on your next tab switches. On a simulated slow 4G phone the opening screen was not slower (5.45 to 5.5 s with it, 5.0 to 5.5 s without). Once the offline cache has them they cost nothing.

**On your phone re-test:** start the game, wait a second, then open Den, Ring and Dex. No card should show the pale loading block. Everything measured here is emulation on this PC, not a real phone.

## Done
| Commit | What |
|---|---|
| `32a7f8d` | **5a.** Why the 60 ms timer existed: `git log -S` shows it came with the very first art stub (`529cf10`, stage 2, 2026-07-20), commented "small artificial latency keeps the async path honest in the UI". It guarded nothing but making callers handle a pending result: no test, ADR or report relies on it. So `generateCreatureArt()` now resolves on the next microtask when the creature has its own picture (still never synchronous), and only the drawn fallback keeps the 60 ms. Test (below). |
| `bf46527` | **5b.** `warmArt(creatures, { thumb, max })` and `warmSoon()` in `ui.js` (`mountArt`'s module). `warmSoon()` runs at the next idle moment (`requestIdleCallback`, longest wait `CONFIG.artDelivery.warmIdleMs` = 1000; browsers without it, such as Safari, wait that long with a timer). It warms the keeper's own creatures, newest first, at most `CONFIG.artDelivery.warmMax` (24): works out the art through `generateCreatureArt()` (still the single async boundary), decodes every picture with the existing `decodeImage()` (same cache, same stall timeout), and records the size in `lastSize`, so `drawIfReady()` draws an on-page or off-page card at once. The size is the one creature cards use, measured once per warm on a hidden probe card (`.creature-card .art`, 84 px today × pixel ratio → 128 or 256). Skipped: offline, and creatures whose picture is waiting on a brief 039 retry. Called after boot (`main.js`), at the start of a hatch (`showHatch`, so the card is ready by the time the egg is tapped open) and when a fusion resolves (`onFusionResolved`). Calls while one is queued are merged. New `CONFIG.artDelivery` keys: `warmMax: 24`, `warmIdleMs: 1000` (not balance). Regression test (below). |
| `2e11c30` | **Dex.** After the own creatures, the warm decodes the 128 px thumbnails of the found cells on the Dex element page last opened (before any, the page the Dex opens on: the first element with a find), one page at most (25), and never more than the decoded-picture cache has left after the own creatures (48 − warmed), so the second warm never pushes out the first. `ui_collection.js` registers the list with `setDexWarmList()` (same pattern as `setLineageOpener`); `dexElement()` and `dexCreature()` keep the warm and the grid on one definition. GLOSSARY: new **Warming** row. ADR 0011: one line naming warming as the exception to "pictures load near the screen". Test (below). |
| `db13808` | **Fade.** `css/style.css`: `fadein` .18 s with a 4 px slide → .09 s, opacity only. Test (below). |
| (this commit) | Report and measurement scripts and output, brief 041 marked done, NOTES, milestone line. |

Each commit has its own rebuilt `dist/`; the last one equals the build measured below.

### Tests (all in `tests/run.mjs`, all in `check.sh`; all four fail on `0728fad`)
1. **brief 041 5a:** a creature with its own picture: its art resolves within 10 ms, never synchronously, and holds the picture; a creature with no picture (drawn fallback) still resolves asynchronously. On `0728fad`: "should resolve within 10 ms".
2. **brief 041 5b (the brief's regression test):** report 049's seeded save (4 habitats, 16 creatures, 12 placed), saved and reloaded; after `warmIdleMs` + 1.5 s, click Den and sample every frame for 1 s from before the first paint: 0 on-screen cards with the loading shape or without a picture, and 0 creature picture requests. On `0728fad`: "39 loading-shape boxes over 62 frames".
3. **brief 041 warming cap + Dex:** `warmArt` on `warmMax + 6` creatures warms exactly `warmMax`; after a new discovery and `warmSoon()`, a 128 px box for that Dex cell draws its picture at once on `mountArt` (before any frame). On `0728fad`: `warmArt` does not exist.
4. **brief 041 fade:** the active screen's animation is `fadein`, at most .1 s, and its keyframes change opacity and no transform. On `0728fad`: .18 s with `translateY(4px)`.

Report 045's tick test (10 income ticks: 0 new art nodes, 0 requests, 0 blank frames) stays green, as do brief 034's tab tests, brief 039's retry tests and the brief 037/038 http tests.

## Measurements (emulation only: Playwright Chromium on this PC)
Method: report 053's `measure_feel.cjs`, kept as `measure_feel_041.cjs` in this report's folder. It is the same seeded save, the same two profiles (PC 1280×800 at 1.25×; phone 390×844 at 3× with CPU 4× slower), 40 ms per creature picture, and it counts frames where an on-screen art box has no picture. The only change is that it measures built `dist/` folders as they are instead of patching one, because 053's patches target code that briefs 039 and 041 changed. Before = `dist/` at `0728fad`; after = `dist/` at `db13808`. Two runs each. Raw output: `out_feel_before.json`, `out_feel_after.json`.

| Profile, build | First visits: grey frames per run | Grey until | Den / Ring / Dex first visit (run 1) | Repeat visits | Tap handler |
|---|---|---|---|---|---|
| PC, before | 9 / 9 | 137 ms | Den 5 of 10 boxes, 9 frames · Ring 0 · Dex 0 | 0 / 0 | 1–1.5 ms |
| **PC, after** | **0 / 0** | 0 | Den 0 · Ring 0 · Dex 0 | 0 / 0 | 0.9–2.2 ms |
| Phone, before | 24 / 24 | 111–247 ms | Den 2 of 6, 9 frames · Ring 1 of 9, 6 frames · Dex 5 of 5, 9 frames | 0 / 0 | 5–8.7 ms |
| **Phone, after** | **0 / 0** | 0 | Den 0 · Ring 0 · **Dex 0** | 0 / 0 | 5.8–13.9 ms |

**Targets met:** PC first visits 0 grey frames (target 0); phone Den and Ring 0 (target 0), Dex 0 (target ≤ 3). Tap handler and first-frame times are within the before ranges.

**Extra check, slow network** (`measure_first_screen.cjs`, raw `out_first_screen.json`, 3 runs each): a returning keeper with the same save reloads with no HTTP cache and no service worker on Lighthouse "slow 4G" (1.6 Mbps, 562 ms RTT, CPU 4×, phone size). Time until every on-screen card of the opening screen has its picture: before 5,018 / 5,467 / 5,536 ms, after 5,453 / 5,492 / 5,499 ms, so no measurable slowdown. Creature picture requests in the first 10 s: before 8–9, after 20–21 (16 own creatures + the Dex page's 5). That is the warm's cost on a cold start; with the service worker installed they come from its cache.

## Blocked
None.

## Needs Eugene
- Nothing new to approve. The brief ran as written; `warmMax` (24) and `warmIdleMs` (1000) are delivery settings in `CONFIG.artDelivery`, not balance.
- **Phone re-test (already on the list for PR #20):** first visits to Den, Ring and Dex right after start should show no loading block. If start-up on mobile data feels slower, `warmMax` is the knob (lower it, or 0 to switch warming off).
- PR #20 still waits on brief 040 (your call, not run), a push and your phone re-test. The overnight chain (037, 038, 039, 041) is complete.

## Notes for the next briefs
- **Not done, out of scope:** a download that stalls past `decodeTimeoutMs` (report 056's note) is still handled the old way; warming does not mark a stalled picture as ready, so it neither helps nor hurts that case. Whole-screen rebuild per tick (049 #6), card blur (049 #8) and the decode cache size were not touched.
- **More than 24 creatures:** only the 24 newest are warmed, so the oldest ones can still show a short loading block on a first visit. The Dex warm also shrinks as the own warm grows, to stay inside the 48-picture decode cache; at 24 own creatures it has room for 24 of a page's 25 cells.
- **Safari and iPhone** have no `requestIdleCallback`, so the warm starts `warmIdleMs` (1 s) after boot there. A Den visit within that first second can still show loading blocks.
- **Size probe:** warming assumes every creature card's art box is the same size (84 px today in Den, Menagerie and Ring). If a screen ever gets a different card art size, warm that size too, or its first visit shows the loading shape again.

## Playbook
- **Measure what a fix costs on a cold, slow start, not only what it saves on a warm one.** Pre-loading off-screen pictures can starve the first screen on a slow network. A 3-run "reload with no cache on slow 4G, time to first screen" check costs a minute and settles the question.
- **When an old review script patches the build to try a fix, keep a variant that measures the build as it is.** Once the fix lands, the patch targets are gone and the script stops working; `measure_feel_041.cjs` takes labelled `dist/` folders instead.
- **Before deleting a "deliberate" delay, check where it came from.** `git log -S` found the 60 ms in the first stub's commit with a one-line reason. That made it a decision the code could take, not one for Eugene.

## How it was tested
- `TEST_GREP` runs of the new tests on the new code (green) and with `js/` and `css/` at `0728fad` (all four fail, messages above).
- Targeted runs at each intermediate commit (`brief 041|art delivery|brief 034|brief 039 F2|Dex|smoke`): green.
- `NODE_PATH=$APPDATA/npm/node_modules bash tools/check.sh` on `db13808`: 89 tests, `All green.`, `CHECK: OK`, exit 0; budgets pass (page 530 KiB); dist fresh.
- `measure_feel_041.cjs` and `measure_first_screen.cjs` as above. Emulated Chromium only; no phone.
