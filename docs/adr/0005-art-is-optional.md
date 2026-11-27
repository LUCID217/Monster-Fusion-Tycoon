# 0005: The game is playable if art never loads

**Date:** 2026-07 · **Status:** Accepted

**Decision:** `generateCreatureArt()` in `art.js` is the single async art boundary. Procedural SVG parts stand in until real vinyl-toy art (Grok/ChatGPT, 5 greyscale bodies + 5 gear sets + 5 element FX) replaces them. Real image APIs go through a server proxy only; no keys in the client.

**Don't:** block gameplay on art, or call an image API from the browser.
