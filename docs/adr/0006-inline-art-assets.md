# 0006: Art ships inline, generated from assets/

**Date:** 2026-11-28 · **Status:** Accepted

**Decision:** The Grok vinyl-toy library lives in `assets/` (source PNG/JPG). `tools/art/build_game_art.py` packs it into `js/art_assets.js` as small inline WebP data URIs (~290 KB), which the single-file bundle embeds. Creatures are composed in `art.js` as one SVG: element FX behind, the greyscale body recoloured by an SVG gradient-map filter (one shared `<defs>` in the page), and class gear placed on measured `BODY_ANCHORS` via `GEAR_LAYOUT`.

**Why:** keeps ADR 0001 (one file, works over file://, no fetches or CDNs) and hard rule 7. 15 parts still make 125 species (the base species; hybrids came later, ADR 0013).

**Don't:** hand-edit `js/art_assets.js`, load images from a URL, or ship full-size art. If a body image changes, re-measure its anchors.
