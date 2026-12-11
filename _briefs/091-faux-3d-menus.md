# 091: Faux-3D look for menus and screens

**Status:** done (report 111, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). Scheduled cloud run.
**Eugene, 11 Dec:** "we also have to make the menus and habitats faux 3d as well", and build it now, refine or cut later.

## Before you start
- Fetch `origin/feat/cards`. Start only if `_briefs/090-creature-cards-rollout.md` on it is marked done; otherwise stop, push nothing, end with "090 not done; 091 not started".
- `git switch -c feat/menus-3d origin/feat/cards`.

## Do
1. **One depth system** in CSS custom properties (`--depth-*`, `--light-*`), shared with 090's cards so everything has the same light direction (top-left), edge thickness and shadow. Document it in a short `docs/design/faux-3d.md`.
2. Apply it to: the bottom tab bar, panels and modals (raised, with an edge and soft shadow), primary buttons (press-down on tap), the currency bar, the Ring screen frame and the shop. Flat 2D art throughout; depth from transforms, gradients, edges and shadows only.
3. Performance rules as 090: animate only `transform`/`opacity`; no blur or `backdrop-filter`; nothing per-frame on layout. Reduced motion: no animated depth.
4. A `CONFIG.ui.faux3d` switch, **on**, so it can be cut in one line.
5. Tests: zero console errors; no overflow at 390 px; 390 px before/after screenshots of every main tab and one modal; phone-profile frame times on tab switches.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`; `dist/` rebuilt; no save change.

## Out of scope
Habitat islands (092); new art; balance.

## Rules and housekeeping
About 90 minutes; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; push `feat/menus-3d` only; report (Production deploys: 0); mark done; NOTES and milestone line.
