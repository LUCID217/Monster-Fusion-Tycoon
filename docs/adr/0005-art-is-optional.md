# 0005: The game is playable if art never loads

**Date:** 2026-07, updated 2026-11-28 · **Status:** Accepted

**Decision:** `generateCreatureArt()` in `art.js` is the single async art boundary. Since 28 Nov 2026 it draws the real vinyl-toy art (see ADR 0006); the procedural SVG parts remain the fallback when any layer is missing. Real image APIs go through a server proxy only; no keys in the client.

**Don't:** block gameplay on art, or call an image API from the browser.
