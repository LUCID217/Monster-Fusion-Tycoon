# 090: Creature cards, faux 3D, everywhere (brief 047 parts A and B together)

**Status:** done (report 110, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). Scheduled cloud run.
**Eugene, 11 Dec:** "I want all the work scheduled to run and be completed once it exists we can start refining or cutting it." So 047's two parts run as one: build the cards for every creature now; Eugene and Danni refine or cut after.

## Before you start
- Fetch `origin/feat/rotating-shop`. Start only if `_briefs/087-rotating-shop.md` on it is marked done; otherwise stop, push nothing, end with "087 not done; 090 not started".
- `git switch -c feat/cards origin/feat/rotating-shop`.
- Read `_briefs/047-creature-cards.md` (on main): it is the design. This brief overrides only its "stop after part A" and dev-flag rules.

## Do
1. Build 047's card exactly as its part A describes (frame from element colours, rarity edge, name/class, art window, power/charm/vitality bars, data blurbs; tilt, parallax layer, glare, foil on rare+, edge and moving shadow; `transform`/`opacity` only; off under `prefers-reduced-motion`; keyboard and touch). ETS's own design: no Pokémon or Yu-Gi-Oh layout or symbols.
2. Use it in the creature window, the hatch reveal, the Dex window and the rotating shop's copy preview. Habitat grid cards stay light (no tilt), as 047 says.
3. **Growth-stage cards** (Eugene, 8 Dec): in the Dex, a baby card plus blacked-out kid and teen cards with an unlock hint.
4. A `CONFIG.cards.enabled` switch, **on**, so it can be cut in one line.
5. Measure on the phone profile (390×844, CPU 4×): frame times while tilting; opening the window is not slower than before. Report the numbers.
6. Tests: the card renders for a base, a hybrid and Cinder; reduced motion turns tilt off; zero console errors; 390 px screenshots of each place it's used.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`; `dist/` rebuilt; report says first whether the save format changed (it shouldn't).

## Out of scope
New art; any `CONFIG` balance value; menus and habitats (091, 092).

## Rules and housekeeping
About 90 minutes; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; commit and push `feat/cards` only (never `main`, no PR); report with the next free number (Production deploys: 0); mark this brief and 047 done; NOTES and the milestone line.
