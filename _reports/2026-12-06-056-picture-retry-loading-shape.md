# 056: Brief 039, failed pictures retry; a loading shape that doesn't look broken
Branch: `perf/art-delivery` (PR #20), on top of `853dc8e`   Check: `bash tools/check.sh` CHECK: OK (85 tests, all green) on the code before its commits; the last commit is docs only   Pushed: no   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the overnight chain prompt, 2026-12-05): brief 039 only.

## For Eugene (plain English)
**A creature picture that fails to load (signal drops for a moment) now fixes itself.** Before, it stayed broken until a reload. Now the card keeps a loading block and asks again after 2, 5 and 15 seconds, and again the moment the phone comes back online. No reload, no tab switch.

**The black blob with a "?" is gone.** While a picture loads, the card shows a pale rounded block tinted with the creature's rarity colour, with a soft shimmer (still if the phone asks for reduced motion). If the picture can't be fetched (offline, or every retry used up), the block stops shimmering and shows a small "no signal" mark. "?" now only means "species not found yet" in the Dex.

**Please look at the screenshots** (phone size, in `_reports/2026-12-06-056-picture-retry-loading-shape/`): `loading-shape-den.png` (Den cards), `loading-shape-dex.png` (Dex), and `no-signal-dex.png` / `no-signal-den.png` (offline). Say if the block should be lighter, darker or less tinted. On your phone re-test, the quickest way to see it is the Dex right after opening a new element tab.

## Done
| Commit | What |
|---|---|
| `31dbee8` | **F2 worker.** `tools/sw.template.js`: a picture fetch that throws returns `Response.error()`; `SILHOUETTE` removed; header comment says the page draws every placeholder. `dist/sw.js` rebuilt. `tools/measure_delivery.cjs` comment updated (it already reported "network error"). |
| `b46a933` | **F2 page + B** (one commit: both live in the same `ui.js` functions, so they could not be split cleanly). `paintArt`: if any `decodeImage` result is null, `artFailed()` runs instead of `showArt`: nothing drawn or pooled, `data-art-state="waiting"`, loading shape kept, retry after `CONFIG.artDelivery.retryMs` (new key `[2000, 5000, 15000]`), and on the window `online` event (every failure gets a fresh set of retries). Retries go through the IntersectionObserver (unobserve + observe), so only boxes near the screen ask; a box on a hidden screen asks when it comes into view. A failure record per creature (`failedArt`, bounded by `nodePool`) means a card rebuilt by an income tick keeps waiting instead of asking again every tick. After the last retry, or while `navigator.onLine` is false, the box shows the no-signal shape; the `offline` event adds the mark to boxes already waiting. **B:** `silhouetteSVG()` removed from `art.js`; the loading shape is `.art-loading` on the art box (`showLoading()`): `color-mix` of the card's `--rarity` at 12% into `--bg-card`, a white gradient shimmer (`artshimmer`, 1.4 s), no children at all; `.art-nosignal` stops the shimmer and adds a small bars-with-a-slash mark (an inline CSS data-URI SVG, no fetch); `prefers-reduced-motion: reduce` stops the shimmer. `placeholderSVG()` unchanged. Three tests (below). `dist/` rebuilt. |
| `2d850f6` | GLOSSARY: **loading shape**, **no-signal shape**, **undiscovered cell** (Art section). ADR 0011: the offline line now says the page, not the worker, draws it; the "Still true" line says loading or no-signal shape. README art section: "loading shape" instead of "silhouette". |
| (this commit) | Report, screenshots, brief 039 marked done, NOTES, milestone line. |

### Tests (all in `tests/run.mjs`, all in `check.sh`)
1. **brief 039 F2 (source):** the first creature-picture request is aborted → the box has the loading class, no `<image>`/`<img>`, state `waiting`, and a second box for the same creature gets no picture node (so the pool has no entry). Requests allowed → the picture is drawn within the first retry (2 s + 2.5 s margin), with the same page (no reload) and the same tab.
2. **brief 039 B (source):** with pictures never answering, a found Dex cell has `.art-loading`, no `<text>`, no text content, no SVG/body nodes, no dark fill, background luminance > 0.8, animation `artshimmer`; under `reducedMotion: 'reduce'` its animation is `none`; every undiscovered cell shows "?" and never the loading class. Then offline: a new box gets `.art-nosignal` with its `::after` mark and no shimmer; back online the picture is drawn.
3. **shipped build over http (039):** installed worker, offline, a never-shown creature (mounted through the page's own import map) shows the no-signal shape with no picture node; back online it shows the picture and `mft-art` holds it.

**All three fail on `71dc393`** (report 053's base), run from a `git archive` copy with the new `tests/run.mjs`: test 1 fails on the missing `retryMs`, and with `retryMs` patched in it fails on behaviour (`{"image":true,"loading":false,"state":"shown","pooled":true}`); test 2 fails (the cell has the black silhouette: 2 text items, 3 shape nodes, 2 dark fills); test 3 fails (no no-signal shape: the worker's 200 SVG was drawn).

Report 045's tick test (10 income ticks: 0 new art nodes, 0 requests, 0 blank frames) stays green, as do all of brief 034's tests and brief 037/038's http tests.

## Blocked
None.

## Needs Eugene
- **Eye check of the loading and no-signal shapes** (screenshots above; then on the phone re-test). Colour, strength of the tint and the mark are easy to change in `css/style.css` (`.art-loading`).
- Nothing else new. PR #20 still waits on brief 041 (next in the chain), brief 040 (your call), a push, and your phone re-test.

## Notes for the next briefs
- **Console errors in the failure tests are filtered.** Chromium logs a failed picture request as "Failed to load resource: net::ERR_…" (and the worker's error answer as a FetchEvent network error). That is the browser reporting the failure the test causes, not a game error, so the three new tests ignore exactly those messages and still fail on any other console error. In normal online play nothing changed: the smoke test and every other test still require 0 console errors. Offline on a phone, a never-shown picture now logs that browser line where the old worker hid it behind a 200 SVG; that's the trade the brief asked for (the page sees the failure).
- **Not covered, by design:** a download that *stalls* past `decodeTimeoutMs` (brief 034 fix 4) is still put in and pooled, because `decodeImage` returns the image, not null; if that stalled download later fails, the box shows a broken picture until it is re-mounted with the pool missing. Brief 039 only covers null (failed) results. If wanted, brief 041 (same functions) could re-check `img.complete && !img.naturalWidth` after a stall.
- `failedArt` is keyed like the node pool (creature id or art identity, plus thumb), so a Den card and the creature window for the same creature share one retry schedule.
- Brief 041 touches the same `ui.js` functions (`paintArt`, `drawIfReady`, `mountArt`). The loading shape is now `showLoading(el, noSignal)`; anything that used to set `silhouetteSVG()` should call it.

## Playbook
- **A placeholder must not look like a state the game already uses.** The loading block looked like the Dex's "unknown" cell and read as broken. Name each placeholder in the glossary (loading, no-signal, unknown) and give each a test that checks what it must *not* contain.
- **Retry through the visibility observer, not straight from a timer.** Re-observing a waiting box makes the observer decide, so a retry never downloads pictures for screens nobody is looking at.

## How it was tested
- `TEST_GREP="brief 039|\(039\)|brief 034|brief 028 fix|smoke" node tests/run.mjs`: all green.
- Same new tests against a `git archive 71dc393` copy: all three fail (above).
- `NODE_PATH=$(npm root -g) bash tools/check.sh`: 85 tests, `All green.`, `CHECK: OK`, exit 0 (dist rebuilt, budgets and freshness pass).
- Screenshots: a scratch Playwright script (390×844, DPR 2) against the source build, pictures held back (loading) and then offline (no-signal).
- Emulated Chromium on this PC only; no phone.
