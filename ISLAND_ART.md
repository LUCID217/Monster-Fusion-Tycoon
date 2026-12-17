# Island art: what the Menagerie island needs

The Menagerie is one floating island (`js/ui_world.js`). Every picture it uses is named in one file,
`js/world_art.js` (`WORLD_ART`). Fill a `src` with a path under `assets/` and that layer uses it; leave it `null`
and the code-drawn placeholder stays. No other file changes for the art pass.

## World units
- The world is **640 x 480 units**, top left is 0,0. At zoom 1 the whole world fits the viewport; zoom goes to 3x.
- Supply pictures at **3x** (the max zoom) so they stay sharp: 1 unit = 3 px. PNG or WebP with transparency.

## Layers (back to front)
| Layer | `WORLD_ART` key | Picture size | Placed |
|---|---|---|---|
| Backdrop (galaxy, clouds, far mountains) | `backdrop.src` | 1920 x 1080, no transparency | Fills the viewport (cover, centred). Doesn't pan or zoom, so keep the middle interesting and the edges croppable (phones show a near-square middle). |
| Island base (rock, soil, grass, no zone colours) | `base.src`, `base.rect` | 1920 x 1440 (the full world at 3x) | Over `base.rect` = `[x, y, w, h]` in world units (default the whole world). |
| Zone overlay, one per zone (`ember`, `stone`, `frost`, `tide`, `grove`) | `zones.<z>.overlay.src`, `.rect` | rect size x 3 (e.g. 228 x 136 units → 684 x 408 px) | Over its `rect`. Zones are tapped by the ellipse `center` / `rx` / `ry`, so keep the painted zone inside it. |
| Habitat buildings, one per biome (`meadow`, `ember`, `stone`, `frost`, `tide`, `grove`) | `buildings.src.<biome>` | `buildings.size` x 3 (58 x 50 units → 174 x 150 px) | Bottom-centre on an anchor. |
| Creatures | (their own pictures) | 50 units | Feet on fixed slots in front of the zone centre; they wander a few units. |

## Anchors
`zones.<z>.anchors` is a list of `[x, y]` world points: the **bottom-centre** of a habitat building. The zone's first
habitat takes the first anchor, and so on; habitats past the last anchor stand just beside it. Three per zone today
(a player has at most 10 habitats). Move anchors to where the art has flat ground; keep them in the back half of the
zone so creatures (front half) don't cover the buildings.

## Locked zones
A zone with no habitat gets a grey see-through cover and a lock label on top of whatever is drawn there, so
paint each zone overlay in its open look; the game greys it while it's locked.

## Checking
`SHOT_WORLD=<folder> node tests/run.mjs` with `TEST_GREP="world island"` saves the island at 390 x 844 and 1366 x 768
with a 50-creature test save.
