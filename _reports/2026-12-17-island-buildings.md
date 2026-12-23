# Island buildings: Grok islets replace the huts (17 Dec 2026)

Branch `mft/island-buildings` from `mft/launch-2026-12` (`a37a4dc`). No save change. Production deploys: 0.

## Done
- The six code-drawn huts on the painted Menagerie island are now Eugene's six Grok buildings, each a small floating islet:
  Meadow cottage (the hub, a touch larger), Ember forge, Stone crystal dome, Frost igloo, Tide shell hut, Grove mushroom.
- Cut-outs: `tools/art/cut_buildings.py` (originals copied to `assets/_reference/world/buildings/<zone>_grok.jpg`, untouched).
  Border-flooded near-white key, 2 px soft edge coloured from the nearest solid pixel (no white halo), largest piece only
  (the Grok mark goes with the background, never painted over; the bottom-right 12% x 6% box is asserted transparent).
  Tide: its grey drop shadow is keyed out too. Frost: tightest key (white on white) plus the crystals' blue haze turned
  into a real translucent glow; checked on the night colours and magenta (`/home/claude/mft-isl-shots/cutouts-on-dark-and-magenta.png`).
  Stray pebbles under Frost and Stone float free in the source, so they were dropped.
- Shipped as `assets/world/buildings/<zone>.webp`, 320 px tall (Meadow 352), 12.7-24.2 KB each (about 2x the largest
  draw at the zoom cap on a DPR-3 phone). Lazy: named only in `assets/world/island-fx.js` (already loaded after first
  paint); `tools/build-single.mjs` adds their `?v=` hash and precaches them for offline. The hut stays until a picture
  loads, or for good if it fails (tested).
- Placement: the islet's foot is the zone's anchor, hovering 4 units over a soft contact shadow; back-row anchors (Ember,
  Stone) come forward just enough to stay on the picture. Bob 3 world units (about 2 px at fit), 4.2-5.8 s, phase per
  building, in the island's existing frame loop (it stops off screen, on another tab, hidden); none under reduced motion.
  The bob moves in whole device pixels, all islets on one frame, at most 20 times a second (measured cheaper than every
  frame or a 3D layer). CSS backgrounds, not `<img>`, so the tab's image keeper never moves them on a tick.
- `js/world_art.js`: Ember's second anchor `[800, 140]` -> `[835, 150]` and Stone's first wander spot `[1000, 185]` ->
  `[1055, 215]` so a creature doesn't stand on an islet (same byte count).
- Tests: new `world island buildings:` (swap, on the picture, bob, taps on each islet open its zone, reduced motion still,
  a failed picture keeps the hut); `openPage` takes `routes`; the two existing building taps use `tapBuilding()` (a
  visible spot, as a player taps, since the taller islet's centre can sit behind a creature's tap box).

## Numbers (390x844, DPR 3, test Chromium, all six zones, 4 creatures each; the other helper's tests were running)
- First download: 1,033,631 bytes before and after (1009 KiB of 1024). `dist-moved/` unchanged (442,486).
- fps (3 x 6 s): before 59.0-59.3, sd 2.2 ms, p95 16.8 ms; after 57.8-59.2, sd 2.0-4.1 ms, p95 16.8 ms. Main thread
  (task time) about +4% (549 -> 573 ms/s, script and style unchanged); load average about 4 during both.
- Taps: all six islets open their own zone. Reduced motion: islets shown, no transform.

## Needs Eugene
- None to merge. To check by playing on the S24: islet size (ring 52 units, Meadow 64; `ISLE_H`/`H0` in island-fx.js)
  and whether the bob reads as gentle.

## Playbook
- When a page re-uses `<img>` elements by src on each render (an image keeper), draw added pictures as CSS backgrounds.
