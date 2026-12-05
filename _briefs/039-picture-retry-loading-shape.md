# 039: Failed pictures retry; a loading shape that doesn't look broken

**Status:** done (2026-12-06, report 056; commits 31dbee8, b46a933, 2d850f6, not pushed)
**Written:** 2026-12-05 by Claude (chat), from report 053 (fresh review of PR #20). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
A creature picture that fails to load once (signal drops for a moment) is drawn and pooled anyway, so it's never asked for again and stays broken for the session (report 053 F2, High). The loading placeholder is also a near-black body with a "?", which reads as "unknown" or broken, especially next to the Dex's undiscovered cells (root cause B). Fix both. The page owns every placeholder.

## Do
1. **F2, page:** in `paintArt` (`js/ui.js`), if any `decodeImage` result is null, don't call `showArt`. Leave the loading shape, set `data-art-state="waiting"`, and retry after `CONFIG.artDelivery.retryMs` (new key: [2000, 5000, 15000]) and on the window `online` event. Never pool a node whose picture failed.
2. **F2, worker:** in `tools/sw.template.js`, a failed picture fetch returns `Response.error()`, not a 200 SVG. Remove `SILHOUETTE`.
3. **B, loading shape:** replace `silhouetteSVG()` as the loading state with a pale rounded block in the card's own colours and a soft shimmer: a CSS class on the art box, no body shape, no "?", and no animation under `prefers-reduced-motion`. After retries are exhausted or while offline, show the same block with a small "no signal" mark. Keep "?" for undiscovered Dex cells only. `placeholderSVG()` (no-art bodies) stays as it is.
4. Add GLOSSARY terms: **loading shape**, **no-signal shape**, **undiscovered cell**. Update ADR 0011's offline line: the page, not the worker, draws the silhouette.
5. Tests:
   - Source build: abort the first request for a creature picture → the box keeps the loading shape, has no `<image>`, and the pool has no entry; allow requests → the picture is drawn within the first retry, with no reload and no tab switch.
   - http (037's block): offline with the worker, a never-shown creature shows the no-signal shape; back online it shows the picture, and `mft-art` holds it.
   - A waiting box has the loading class and no `<text>` or dark fill; an undiscovered Dex cell still shows "?".
   All fail on `71dc393` where they can.
6. Report 045's tick test (0 new art nodes, 0 requests) must stay green.
7. Rebuild `dist/`. Put a screenshot of the loading shape in a Den card and in the Dex (phone size) in the report, for Eugene's eye check.

## Done when
The tests above pass, the tick test is green, and `bash tools/check.sh` passes.

## Out of scope
Pre-decoding and the fade (041), the average-colour tint (only if Eugene asks), push or deploy.

## Read first
Report 053 F2 and root cause B, plus the screenshots in its folder. `js/ui.js` (`decodeImage`, `paintArt`, `reusableArt`, `mountArt`), `js/art.js` (`silhouetteSVG`, `placeholderSVG`), `js/ui_collection.js`, `css/style.css`, `tools/sw.template.js`, GLOSSARY.md, ADR 0011.

## Housekeeping
Branch `perf/art-delivery` (pre-release: ships in the same single deploy as PR #20). One commit per finding. Commit only; don't push, merge or deploy. Report in `_reports/` (Done with commit hashes, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the `CLAUDE.md` milestone line.
