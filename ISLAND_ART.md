# Island art: what the Menagerie island needs

The Menagerie is one floating island (`js/ui_world.js`). Every picture it uses is named in one file,
`js/world_art.js`. No other file changes for an art pass.

## The painted island (17 Dec 2026): what players see
The island IS one painted picture: `assets/world/island-r1.webp` (1792 x 942, WebP quality 86, about 290 KB; from
Eugene's `island-r1.png`, already cropped clear of the generator's watermark). It is `ISLAND_PICTURE` in
`js/world_art.js`: the fenced Meadow hub in the centre, dirt paths out to five floating chunks (Ember top left, Stone
top right, Frost right, Tide bottom, Grove left) on a starry sky.

- **Shipping:** `tools/build-single.mjs` copies `assets/world/*` into `dist/assets/world/`. It is loaded when the
  Menagerie opens (a CSS background), not precached, so the first download is unchanged. The one-file offline build
  leaves it out; if the picture fails to load for any reason the code-drawn cog (below) is drawn instead.
- **World units:** the picture is 640 units wide (640 x 336.43), the same width as the cog, so buildings (58 x 50) and
  creatures keep their size (creatures are 40 units on the picture, 50 on the cog). 1 unit = 2.8 picture px.
- **Traced per zone, in picture pixels** (`ISLAND_PICTURE.zones.<zone>`):
  - `poly`: the tappable ground, the flat walkable top of the chunk (the Meadow inside its fence). Paths and sky belong
    to no zone. The locked zone's grey cover is this shape too.
  - `anchors`: 3 building spots (bottom-centre), first used first, at the back of the zone so creatures stand in front.
  - `wander`: 6 creature spots (feet), two rows at least 65 px apart and 125 px apart within a row, so every creature's
    picture stays tappable; nearer the viewer is drawn in front (z-order by y).
  - `label`: the zone label's top centre (labels also open their zone, since six creatures can cover a small zone).
- Past the picture's edges the viewport shows a gradient matching its sky with stars, and the picture's edges fade into
  it, so zooming out or a wide PC screen never shows blank space. On a phone the viewport takes the picture's shape.

### Swapping in a cleaner or sharper version
1. **Same layout, sharper or cleaner** (an upscale, a retouch, watermark-free regeneration of the same picture): save it
   as WebP (`python3 -c "from PIL import Image; Image.open('new.png').convert('RGB').save('assets/world/island-r2.webp', 'WEBP', quality=86, method=6)"`),
   point `ISLAND_PICTURE.src` at it and leave `size` at `[1792, 942]`: every point is in the traced picture's pixels and
   scales with it, whatever the new resolution (keep the aspect ratio). Delete the old file, rebuild, run the checks.
2. **New layout** (chunks moved or reshaped): re-trace. Set `size` to the new picture's pixels and redo each zone's
   `poly`, `anchors`, `wander` and `label`. A quick way to see them: draw the polygons and points over the picture with
   PIL and look (the trace for r1 was done that way). The `world island` tests then check that sample points of each
   zone land in it, that path and sky points land in none, that anchors and wander spots lie inside their zone and that
   each zone is at least 44 px on a 390 px phone; update the sample points in the "traced tap targets" test to the
   new picture.
3. Keep it under about 400 KB: it is the biggest single picture the game loads.

## The cog (fallback, 17 Dec 2026)
Drawn only when `ISLAND_PICTURE.src` is null or the picture fails to load. The island is shaped like a cog.
segments around it, each segment's inner edge curving around the hub, with sandy paths between them (a ring path
round the hub and a spoke between each pair of segments). The geometry is `ISLAND` in `js/world_art.js`:

| Key | Value | Meaning |
|---|---|---|
| `center` | `[320, 222]` | the cog's centre, world units |
| `squash` | `0.6` | the 3/4 view: every circle is squashed to 0.6 of its height |
| `hub` | `112` | the Meadow hub's radius (an ellipse 224 x 134 units) |
| `ring.inner`, `ring.outer` | `126`, `298` | the segments' inner and outer radius (the gap 112-126 is the ring path) |
| `ring.gapDeg` | `5` | the spoke path between two segments, in degrees |

A point at angle `a` (degrees; 0 = right, -90 = the back, 90 = towards the viewer) and radius `r` is at
`x = 320 + r·cos(a)`, `y = 222 + 0.6·r·sin(a)`. Each segment spans 72 degrees around its `angle`, less the gap:

| Zone | `angle` | Span (degrees) | Overlay rect `[x, y, w, h]` | Faces |
|---|---|---|---|---|
| `ember` | -90 | -123.5 to -56.5 | `[152, 39, 336, 124]` | the back |
| `stone` | -18 | -51.5 to 15.5 | `[394, 78, 228, 196]` | right side |
| `frost` | 54 | 20.5 to 87.5 | `[321, 244, 282, 161]` | the viewer (front right) |
| `tide` | 126 | 92.5 to 159.5 | `[37, 244, 282, 161]` | the viewer (front left) |
| `grove` | 198 | 164.5 to 231.5 | `[18, 78, 228, 196]` | left side |
| `meadow` (the hub, `WORLD_ART.hub`) | - | the whole ellipse | `[204, 151, 232, 142]` | up |

## World units (the cog)
- The cog's world is **640 x 480 units**, top left is 0,0. At zoom 1 the whole world fits the viewport; zoom goes to 3x.
- Supply pictures at **3x** (the max zoom) so they stay sharp: 1 unit = 3 px. PNG or WebP with transparency.

## Layers (back to front)
| Layer | `WORLD_ART` key | Picture size | Placed |
|---|---|---|---|
| Backdrop (galaxy, clouds, far mountains) | `backdrop.src` | 1920 x 1080, no transparency | Fills the viewport (cover, centred). Doesn't pan or zoom, so keep the middle interesting and the edges croppable (phones show a near-square middle). |
| Island base (rock, soil, grass, no zone colours) | `base.src`, `base.rect` | 1920 x 1440 (the full world at 3x) | Over `base.rect` = `[x, y, w, h]` in world units (default the whole world). |
| Island base (paths, rim, rock underneath) | | | The ring path and spokes show between the zones, so paint them as paths. |
| Meadow hub overlay | `hub.overlay.src`, `.rect` | rect size x 3 (232 x 142 units → 696 x 426 px) | Over its `rect`, **clipped to the hub's ellipse** (the mask): paint past the edge freely, it is cut to shape. |
| Segment overlay, one per element zone (`ember`, `stone`, `frost`, `tide`, `grove`) | `zones.<z>.overlay.src`, `.rect` | rect size x 3 (e.g. ember 336 x 124 units → 1008 x 372 px) | Over its `rect`, **clipped to the curved segment** (the mask). Taps follow the same shape, not the picture. |
| Habitat buildings, one per biome (`meadow`, `ember`, `stone`, `frost`, `tide`, `grove`) | `buildings.src.<biome>` | `buildings.size` x 3 (58 x 50 units → 174 x 150 px) | Bottom-centre on an anchor. |
| Creatures | (their own pictures) | 50 units | Feet on fixed slots in front of the zone centre; they wander a few units. |

## Anchors
`hub.anchors` and `zones.<z>.anchors` are lists of `[x, y]` world points: the **bottom-centre** of a habitat building.
The zone's first habitat takes the first anchor, and so on; habitats past the last anchor stand just beside it. Three
per zone today (a player has at most 10 habitats). In the segments the buildings stand on the outer rim and the
creatures (up to 6, two rows at radius 168 and 218) on the inner part; on Frost and Tide, which face the viewer, the
buildings are drawn in front of the creatures. In the hub the buildings stand at the back and the creatures in front.
Move anchors to where the art has flat ground, inside the zone's shape.

## Locked zones
A zone with no habitat gets a grey see-through cover and a lock label on top of whatever is drawn there, so
paint each zone overlay in its open look; the game greys it while it's locked.

## Checking
`SHOT_WORLD=<folder> node tests/run.mjs` with `TEST_GREP="world island"` saves the island at 390 x 844 and 1366 x 768
with a 50-creature test save (DPR 3 when shooting); `TEST_GREP="world island"` also checks that taps follow the traced
shapes, the clamps fit the picture and that the cog comes back without the picture.
