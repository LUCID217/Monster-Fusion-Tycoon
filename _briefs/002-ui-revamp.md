# 002: Mobile UI revamp

**Status:** done (2026-11-28, commit b7623c0; report `_reports/2026-11-28-002-ui-revamp.md`). Backfilled after the fact: this job was briefed in chat.

**Goal:** make the game easy to follow on a phone, using the README as the design bible. Problems found at 390px: rulebook modal on first load, tall header, tabs off-screen, controls before creatures, a 6,000px dex, jargon.

**Done when:** bottom tab bar, slim resource strip, 3-step welcome, creatures-first habitats, side-by-side den, per-element 5×5 dex; no overflow and zero console errors at 390px; `tools/check.sh` passes.

**Out of scope:** balance, CONFIG values, save schema, fusion logic.
