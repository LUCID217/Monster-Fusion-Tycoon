# 033 – Island home menu (Phase 1) + ComfyUI island test

**Status:** done (brief 092, report 112, 2026-12-11): replaced by brief 092's habitat islands (one floating island per habitat on the Habitats tab, not a single home-screen island map). Part B's ComfyUI island art is brief 089's style test.

Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Replace the button-style home menu with a floating island map in 3/4 view. The player pans and pinch-zooms around it. Five element zones each have a building that opens an existing screen, with the fusion station in the centre. Creatures the player has placed in habitats bob around in their element's zone.

## Branch and base
- Build on top of brief 028 (`perf/art-delivery`). If 028 hasn't merged yet, branch from it and rebase once it lands.
- New branch `feature/island-menu`, opened as a draft PR so Eugene gets a Netlify deploy preview.
- Eugene merges. Do not touch main.

## Reference art (already in the repo)
`assets/_reference/island/grok/` holds Eugene's Grok batch:
- `grok_island_buildings_1.jpg`: **working pick.** Correct zone order, good buildings, five-colour fusion swirl. Watermark sits on white at the bottom right.
- `grok_island_buildings_4.jpg`: second choice. Correct order, but more detailed and with gold trim.
- `grok_island_buildings_2/3.jpg`: **rejected.** Grove and Frost are in the wrong places, and both have purple.
- `grok_island_base_1–4.jpg`: empty bases. `_4` has the clearest empty building pads.
- `grok_sky_3.jpg`: **working sky pick.** Peach to teal, no purple.
- `grok_sky_1/2.jpg`: **rejected** (lavender cloud shading). `_4` is too busy.

## Zone layout (fixed)
Clockwise from top-left, with the fusion station in the centre:

| Zone | Position | Building | Opens |
|---|---|---|---|
| Ember | top-left | Arena with torches | Ring |
| Stone | top-right | Quest shrine | Quests |
| Tide | right / lower-right | Shop dock | Shop |
| Grove | bottom | Keeper's hut | Habitats / Keeper |
| Frost | left / lower-left | Ice library | Dex |
| Centre | plaza | Fusion station | Fusion |

Put the zone polygons, building hotspots and walk areas in `js/config.js` as `ISLAND_LAYOUT`, in normalised 0–1 coordinates of the island image. Nothing goes hard-coded in the render code.

## Part A – Island screen (code)
1. **Home screen = island.** A full-screen sky backdrop with the island image on top, plus a gentle 2–3px idle bob on the island and the floating rocks.
2. **Pan and zoom.**
   - Drag to pan and pinch to zoom (wheel and ctrl-wheel on desktop). Zoom runs from 1× (whole island fits) to 3×.
   - Clamp panning so the island can't leave the screen.
   - Double-tap zooms to 2× on the tapped point, or back out to 1×.
   - Use CSS transforms on one container, not canvas redraws.
3. **Tap targets.**
   - Each building and the fusion station is a hotspot polygon from `ISLAND_LAYOUT` and opens the existing screen. A short tap opens it; a drag must not trigger it.
   - Each building gets a small label chip (icon plus name) that stays readable at 1×.
4. **Placeholder buildings.** Phase 1 uses `grok_island_buildings_1` with the buildings baked in.
   - Crop the watermark, key the border-connected white to transparent and upscale 2× (ComfyUI upscale or Lanczos).
   - Export as WebP. Target under 400 KB. This is a documented exception to 028's 60 KB budget; lazy-load it the 028 way.
5. **Creatures on the island.**
   - Only creatures the player has put in a habitat appear, each in the zone of its element.
   - Use the 128px thumbnails from 028, shown at about 48px at 1× and scaled with zoom.
   - Each creature wanders slowly to random points inside its zone's walk polygon, bobs, flips to face its direction and pauses now and then.
   - Draw creatures sorted by y. Walk polygons must avoid the baked buildings (creatures stay in front of everything in Phase 1).
   - Cap the island at 30 visible creatures, chosen at random each session, and keep the render cost low.
   - Tapping a creature opens its existing detail card.
6. **Shortcut bar.** Keep a slim bottom bar (Fusion, Habitats, Shop, Dex, Ring) for players who don't want to pan. Keep the currency and top bar as they are now.
7. **Performance.**
   - Pause wandering when the tab is hidden or another screen is open.
   - Use one `requestAnimationFrame` loop, with no per-creature timers.
   - Run at a steady 60 fps on a mid-range phone in the dev kit.
   - Use the art reuse pool from the PR #20 stutter fix. The income tick must never rebuild island creatures or the island image. Animate bob and walk with transform only, on nodes that persist. Add a test like the habitat one: 10 ticks with no new art nodes and no image requests.
8. **Old menu.** Keep the old button menu behind a flag, `ISLAND_MENU` (default true). Set it to false if something breaks.

## Part B – ComfyUI island test (art, run alongside)
The goal is a like-for-like comparison with the Grok batch.

1. Write prompt files `_prompts/island/island_base/island_base_r01.json` and `_prompts/island/sky/sky_r01.json` with style v2.
   - Design pass: "vinyl toy diorama of a floating island…". Style pass: "2D game background art of…".
   - Use the same zone description and order as the table above.
   - Negatives: purple, violet, lavender, magenta, text, watermark, characters, creatures.
2. Run the design pass on seeds 2222, 3333, 4444 and 8888, then the style pass on seed 1111. Use `grok_island_base_4.jpg` as the IP-Adapter reference at weight 0.3.
3. Skip outline and colour swaps; they're creature-only steps.
4. Build a side-by-side sheet, `_final_art/_provisional/_REVIEW_SHEETS/island_grok_vs_comfy.png`, with the 4 Comfy islands next to `grok_island_base_4` and `grok_island_buildings_1`. Do the same for the sky.
5. Don't wire any ComfyUI output into the game. Eugene picks from the sheet.

## Out of scope (later phases)
- **Phase 2:** separate building sprites so creatures can walk behind them. Plan: use the brief 030 inpaint tool to paint the buildings out of the picked island (giving the empty base) and cut each building out as its own sprite.
- **Phase 3:** purchased toys and buffs placed as sprites in the right zone, buildings that level up, ambient FX (lava glow, water shimmer, snow drift).

## Checks
- `tools/check.sh` is green. Add tests that:
  - `ISLAND_LAYOUT` has 5 zones plus the centre, in the order above
  - each hotspot opens the right screen
  - only habitat creatures render, in their own element's zone
  - the `ISLAND_MENU=false` fallback works
- Take screenshots at 390×844 at 1× and 3× zoom, plus one with 20 creatures placed. No console errors.
- Write a report in `_reports/033-island-menu.md` with the preview link, the screenshots and the Comfy vs Grok sheet path.
