# 0011: Pictures ship as files, loaded on demand, cached for offline play

**Date:** 2026-12-05 · **Status:** Accepted (Eugene, brief 028) · **Replaces:** the single-file packaging of brief 025 part C, and the "inline" parts of ADR 0001 and ADR 0006

**Decision:** The default build (`node tools/build-single.mjs` → `dist/`) is a small page plus picture files:
- `monster-fusion-tycoon.html` holds the code, CSS and the image *tables* (keys and paths), with a 1 MB budget enforced by `check.sh`.
- Creature pictures are `assets/creatures/256/<key>.webp` (game size) and `assets/creatures/128/<key>.webp` (thumbnails), each at most 60 KB. They're exported by `tools/art/build_creature_art.py` from the 1024px masters in `_final_art/`, which are never shipped. `js/art_creatures.js` is a manifest (key → source, content hash), and `art.js` builds the path (`creatureArtUrl()`), with `?v=<hash>` busting caches.
- The vinyl library (`js/art_assets.js`) stays inline in the source. The build writes its pictures to `dist/assets/game/` and swaps in paths.
- Cards draw a picture only when their box nears the screen and release it far offscreen (`mountArt` in `ui.js`, IntersectionObserver). Boxes up to 128 device pixels get the 128px file (`CONFIG.artDelivery`). The one exception (brief 041): at an idle moment after boot, a hatch or a fusion, the pictures of the keeper's own creatures (newest first, at most `CONFIG.artDelivery.warmMax`) and of the Dex page it opens on are downloaded and decoded ahead, so a first visit to a screen shows no loading shape (`warmSoon()` in `ui.js`).
- `dist/sw.js` (from `tools/sw.template.js`) precaches the page and the vinyl library, caches each creature picture the first time it's shown, and is versioned by the build id. Offline, a picture never shown gets the loading shape, drawn by the page, not the worker (brief 039): the worker answers a failed picture fetch with a network error, and the page shows the no-signal shape and asks again when the phone is back online.
- **Known limit (report 059 F6, brief 045):** the worker's 3 s page timeout (`NAV_TIMEOUT_MS`, brief 037) covers the wait for the page's headers, not a slow body. A changed page whose headers arrive at once and whose body crawls is handed to the tab as it streams, and the cached copy is not used (12 s in the review's test). Racing the whole body would mean reading the page into memory in the worker first; not worth it for a ~530 KiB page unless the phone re-test shows it.
- `node tools/build-single.mjs --offline` still makes the everything-inlined single file (`dist-offline/`, not committed) for emailing or archiving.

**Why:** at 625 creature pictures the single file was 8.2 MB and would keep growing. Every picture was held in memory as text from the start. Phones only need the pictures on screen.

**Still true:** no external fetches or CDNs (only same-origin files), no secrets, art stays optional (a missing picture draws the page's loading or no-signal shape, or the older design), saves and IDs unchanged. The dev server and the source-based tests load the same paths from `assets/creatures/`.

**Don't:** inline creature pictures in the default build, ship the masters, or hand-edit `js/art_creatures.js`, `dist/sw.js` or anything under `assets/creatures/`.
