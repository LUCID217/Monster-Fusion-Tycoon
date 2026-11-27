# 0001: Vanilla JS modules, shipped as one HTML file

**Date:** 2026-07 · **Status:** Accepted

**Decision:** Plain HTML/CSS/JS ES modules in `js/`, no framework, no dev build step. `tools/build-single.mjs` bundles them into `dist/monster-fusion-tycoon.html`, which is what players load (Netlify, and over `file://`).

**Why:** a mobile browser game this size doesn't need a framework; one file deploys anywhere and works offline.

**Don't:** add a framework, a CDN or a dependency the bundle needs at runtime. Never let `dist/` drift from `js/` (`tools/check.sh` rebuilds it).
