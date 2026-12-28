// ============================================================================
// world_art.js — the one asset map for the Menagerie's world island (ui_world.js).
//
// Every picture the island uses is named here, so the real art (Eugene's Grok island concept) drops in by filling
// the `src` fields: nothing else changes. A `src` left null keeps the placeholder drawn in code for that layer.
// Coordinates are world units: the island's world is WORLD.w x WORLD.h, top left 0,0 (see ISLAND_ART.md).
//
// The island is a cog (Eugene, 17 Dec 2026): the MEADOW is the round hub in the centre, and the five element zones
// are ring segments around it, each segment's inner edge curving around the hub. Seen in a 3/4 view, so every
// circle is squashed vertically by ISLAND.squash: a point at angle a (degrees, 0 = east/right, 90 = towards the
// viewer) and radius r (world units, measured across) is at
//   x = ISLAND.center[0] + r * cos(a),   y = ISLAND.center[1] + r * sin(a) * ISLAND.squash.
// Layers draw back to front: backdrop (behind the camera, fills the viewport), base (the island), each zone's
// overlay (clipped to its segment or the hub: the mask), the habitat buildings at their anchors, then the creatures.
// Presentation only: nothing here is saved.
// ============================================================================

export const WORLD = { w: 640, h: 480 };

/** The cog's geometry. hub: the Meadow's radius. ring: the segments' inner and outer radius, and the path between
 *  two neighbouring segments (gapDeg degrees wide). Each segment spans 72 degrees around its `angle`, less the gap. */
export const ISLAND = {
  center: [320, 222],
  squash: 0.6,
  hub: 112,
  ring: { inner: 126, outer: 298, gapDeg: 5 },
};

export const WORLD_ART = {
  // Fills the whole viewport behind the island (object-fit: cover, centred); does not pan or zoom.
  backdrop: { src: null },
  // The island itself (rock, soil, paths), drawn over the full world rect.
  base: { src: null, rect: [0, 0, 640, 480] },
  // The Meadow hub. overlay: a picture over `rect`, clipped to the hub's ellipse. anchors: where Meadow habitat
  // buildings stand, as [x, y] = the building's bottom-centre; the first anchors are used first, extra habitats stand
  // beside the last one.
  hub: { overlay: { src: null, rect: [204, 151, 232, 142] }, anchors: [[262, 212], [378, 212], [320, 200]] },
  // One entry per element zone (a ring segment). angle: the segment's middle, in degrees (-90 = the back, 90 = the
  // front). overlay: a picture over `rect` (the segment's bounding box), clipped to the segment's curved shape.
  // anchors: as for the hub; buildings stand on the outer rim, creatures on the inner part of the segment. On the two
  // segments facing the viewer (Frost, Tide) the buildings are drawn in front of the creatures.
  zones: {
    ember: { angle: -90, overlay: { src: null, rect: [152, 39, 336, 124] }, anchors: [[237, 68], [403, 68], [320, 53]] },
    stone: { angle: -18, overlay: { src: null, rect: [394, 78, 228, 196] }, anchors: [[538, 127], [590, 222], [588, 170]] },
    frost: { angle: 54, overlay: { src: null, rect: [321, 244, 282, 161] }, anchors: [[538, 317], [403, 376], [486, 359]] },
    tide:  { angle: 126, overlay: { src: null, rect: [37, 244, 282, 161] }, anchors: [[237, 376], [102, 317], [154, 359]] },
    grove: { angle: 198, overlay: { src: null, rect: [18, 78, 228, 196] }, anchors: [[50, 222], [102, 127], [52, 170]] },
  },
  // A habitat building per biome (bottom-centre on its anchor), size in world units. null: the code-drawn hut.
  buildings: { size: [58, 50], src: { meadow: null, ember: null, stone: null, frost: null, tide: null, grove: null } },
};


// --- The painted island (Eugene's art, 17 Dec 2026) -------------------------------------------------------------------
// ONE picture of the whole island: the fenced Meadow hub in the centre, dirt paths out to five floating chunks (Ember
// top left, Stone top right, Frost right, Tide bottom, Grove left) on a starry sky. When `src` loads, the island IS this
// picture and everything below drives the layout; if it fails to load (or src is null) the code-drawn cog above is the
// fallback. All points are in the PICTURE's pixels as traced on a `size` picture (1792 x 942); the game scales them
// to world units (the picture is ISLAND_PICTURE_WORLD units wide). A sharper copy of the same layout only needs a new
// src (the points scale by `size`); a new layout needs re-tracing (ISLAND_ART.md).
//   poly:    the zone's tappable ground, the flat walkable top of its chunk (the Meadow inside its fence). Paths and sky
//            belong to no zone.
//   anchors: where habitat buildings stand (bottom-centre), first used first, on flat ground inside poly.
//   wander:  up to six spots (feet) where the zone's creatures bob, inside poly.
//   label:   the zone label's top centre (just under the chunk's front edge).
export const ISLAND_PICTURE = {
  src: 'assets/world/island-r1.webp',         // Night mode
  day: 'assets/world/day-island-r1.webp',     // Golden Dusk: the same picture with its sky lit (tools/art/bake_dusk.py world)
  size: [1792, 942],
  zones: {
    meadow: {
      poly: [[705, 425], [735, 370], [800, 335], [880, 322], [960, 322], [1030, 345], [1075, 390], [1085, 440], [1060, 485], [1010, 520], [940, 545], [860, 548], [780, 525], [720, 480]],
      anchors: [[790, 385], [1020, 385], [905, 365]],
      wander: [[780, 440], [905, 440], [1030, 440], [765, 505], [890, 505], [1015, 505]],
      label: [905, 540],
    },
    ember: {
      poly: [[385, 195], [410, 140], [470, 95], [540, 70], [640, 75], [720, 95], [800, 120], [850, 150], [862, 200], [835, 245], [770, 275], [680, 295], [580, 290], [490, 265], [420, 240]],
      anchors: [[470, 140], [835, 150], [640, 105]],
      wander: [[510, 198], [635, 198], [760, 198], [525, 265], [650, 265], [770, 265]],
      label: [390, 225],
    },
    stone: {
      poly: [[915, 190], [935, 140], [1000, 105], [1080, 75], [1170, 40], [1240, 45], [1305, 105], [1390, 150], [1415, 195], [1390, 245], [1310, 265], [1220, 270], [1140, 265], [1070, 235], [990, 225]],
      anchors: [[1000, 130], [1320, 125], [1180, 105]],
      wander: [[1055, 215], [1125, 185], [1250, 185], [1375, 185], [1170, 255], [1295, 255]],
      label: [1300, 40],
    },
    frost: {
      poly: [[1215, 485], [1235, 440], [1290, 405], [1340, 375], [1390, 330], [1470, 295], [1560, 305], [1620, 360], [1670, 430], [1685, 510], [1630, 560], [1550, 600], [1450, 625], [1330, 620], [1250, 595], [1225, 560]],
      anchors: [[1295, 415], [1600, 420], [1440, 360]],
      wander: [[1320, 470], [1445, 470], [1570, 470], [1320, 545], [1445, 545], [1570, 545]],
      label: [1420, 615],
    },
    tide: {
      poly: [[555, 730], [590, 670], [660, 620], [760, 595], [870, 615], [960, 600], [1060, 605], [1150, 640], [1215, 700], [1220, 750], [1160, 780], [1050, 790], [930, 820], [800, 820], [680, 800], [590, 775]],
      anchors: [[660, 690], [1130, 690], [900, 640]],
      wander: [[770, 690], [895, 690], [1020, 690], [830, 765], [955, 765], [1080, 765]],
      label: [900, 815],
    },
    grove: {
      poly: [[100, 530], [125, 440], [165, 370], [240, 300], [330, 285], [430, 320], [520, 375], [560, 430], [555, 500], [515, 560], [440, 610], [350, 650], [260, 640], [170, 600]],
      anchors: [[230, 400], [450, 410], [340, 360]],
      wander: [[215, 470], [340, 470], [465, 470], [265, 545], [390, 545], [510, 545]],
      label: [330, 640],
    },
  },
};
/** The painted island's world size in units: 640 wide like the cog, so buildings and creatures keep their size. */
/** The island picture for the mode in use (null when there is none: the drawn cog stands in). */
export const islandSrc = () => ISLAND_PICTURE.src && (document.documentElement.classList.contains('night') ? ISLAND_PICTURE.src : ISLAND_PICTURE.day);
export const ISLAND_PICTURE_WORLD = { w: 640, h: Math.round(640 * ISLAND_PICTURE.size[1] / ISLAND_PICTURE.size[0] * 100) / 100 };

// --- The island's ambient animation (Eugene, 17 Dec 2026; assets/world/island-fx.js, ISLAND_ART.md "Animation") ---------------
// Every point is in the painted picture's pixels (ISLAND_PICTURE.size), like the zones above. `src` is one atlas cut
// from the picture by tools/art/build_island_fx.py (re-run it, and paste its output here, for a new picture); it loads
// when the island is first on screen, never in the first download. Rects into the atlas are [x, y, w, h].
// zoomCap: zoom-in stops where one picture pixel would cover more than `picPx` device pixels (soft past that), but
// never below `floor` x, so a DPR-3 phone can still zoom in a little.
export const ISLAND_FX = {
  src: 'assets/world/island-fx.webp',
  code: 'assets/world/island-fx.js', // the animation itself (loaded later, like the pictures)
  zoomCap: { picPx: 1.25, floor: 1.5 },
  // The ambient canvas's backing store is at most this many device pixels per CSS pixel (ETSAO's effectDpr below it):
  // its glows, snow and sparks are soft, and a DPR-3 canvas uploaded every frame cost a phone ~600 ms a second
  // (lane 2 perf, 20 Dec 2026). The island picture, buildings, creatures and UI stay at device pixels.
  dprMax: 2,
  // Grove mushrooms, back to front: atlas rect, where the cut-out's top left sits, its base (the stem's foot, inside
  // the cut-out) that it squashes and sways about.
  mush: [
    { src: [0, 0, 161, 138], at: [237, 254], base: [81, 134] }, { src: [163, 0, 120, 126], at: [244, 368], base: [56, 122] },
    { src: [285, 0, 86, 82], at: [348, 337], base: [43, 78] }, { src: [618, 0, 93, 99], at: [352, 423], base: [48, 95] },
    { src: [373, 0, 143, 149], at: [177, 441], base: [71, 145] }, { src: [713, 0, 87, 84], at: [425, 471], base: [41, 80] },
    { src: [518, 0, 98, 107], at: [308, 489], base: [52, 103] },
  ],
  // Ember: the glow of the cracks and drips (half-size in the atlas), a slow band of brighter lava running down it,
  // and sparks rising from the crater.
  lava: { src: [0, 151, 255, 192], at: [365, 30], scale: 2 },
  crater: [600, 62],
  // Tide: two caustic frames clipped to the water (half-size) cross-fade into a shimmer; the falls stream down
  // (streaks clipped to each fall's outline).
  water: { src: [[257, 151, 337, 110], [596, 151, 337, 110]], at: [555, 595], scale: 2 },
  falls: [[[627, 805], [690, 798], [700, 942], [620, 942]], [[822, 828], [878, 820], [886, 942], [818, 942]], [[1072, 772], [1142, 766], [1150, 942], [1080, 942]]],
  // Frost: snow falls over the chunk only, [x0, y0, x1, y1] (it fades out near the bottom).
  snow: [1180, 230, 1700, 690],
  // Crystal tips on Stone and Frost that twinkle.
  crystals: [[1065, 70], [1080, 110], [1270, 95], [1330, 160], [1350, 195], [985, 180], [1225, 245], [1190, 170],
    [1300, 390], [1360, 420], [1415, 410], [1485, 425], [1370, 465], [1305, 500], [1255, 520], [1340, 555], [1515, 525], [1560, 500], [1640, 475], [1550, 330], [1470, 380]],
  // Meadow fireflies drift over this ellipse: centre, radii.
  flies: [895, 440, 160, 85],
  // The sky's brightest painted stars (found by the tool); more stars are scattered past the picture's edges.
  stars: [[56, 19], [1572, 44], [1374, 15], [1644, 11], [877, 43], [1716, 302], [236, 140], [1644, 161], [778, 60], [1651, 110], [105, 37], [183, 135], [370, 22], [1691, 266],
    [1764, 180], [683, 6], [1589, 277], [1720, 151], [309, 220], [149, 161], [181, 15], [1435, 21], [135, 78], [34, 62], [1529, 21], [829, 31], [846, 77], [1525, 243],
    [1709, 227], [1533, 175], [1709, 22], [1532, 84], [267, 189], [246, 10], [333, 82], [1325, 54], [944, 19], [290, 122], [504, 22], [115, 278], [1589, 83], [1436, 167], [726, 53], [1605, 316]],
  // The whole island's outline, undersides included (a little generous): drifting clouds are drawn only outside it,
  // so they pass behind the island, never over its tops.
  island: [[88, 540], [108, 420], [150, 345], [235, 258], [300, 244], [368, 246], [370, 180], [398, 108], [468, 66], [545, 22], [612, 26], [662, 52], [732, 78], [832, 102],
    [878, 148], [900, 110], [935, 96], [1000, 50], [1115, 10], [1212, 12], [1272, 52], [1368, 98], [1428, 158], [1436, 262], [1460, 258], [1562, 266], [1648, 366],
    [1704, 480], [1698, 572], [1652, 652], [1602, 722], [1556, 822], [1462, 824], [1402, 874], [1328, 852], [1288, 782], [1236, 790], [1162, 902], [1152, 950],
    [618, 950], [600, 870], [560, 790], [545, 722], [505, 736], [455, 792], [405, 856], [385, 842], [335, 792], [230, 746], [150, 656], [98, 604]],
};

// The five element trainers (trainers brief, 20 Dec 2026): Eugene's Grok concepts cut by tools/art/cut_trainers.py.
// sm stands on the island (128 px tall), lg is the lesson window's portrait (360 px). Loaded only when drawn.
// `spot` is where each trainer stands on the painted island (feet, in ISLAND_PICTURE pixels), at its zone's edge.
export const TRAINER_ART = {
  ember: { sm: 'assets/world/trainers/ember-128.webp', lg: 'assets/world/trainers/ember-360.webp', spot: [745, 170] },
  stone: { sm: 'assets/world/trainers/stone-128.webp', lg: 'assets/world/trainers/stone-360.webp', spot: [1385, 238] },
  frost: { sm: 'assets/world/trainers/frost-128.webp', lg: 'assets/world/trainers/frost-360.webp', spot: [1640, 505] },
  tide:  { sm: 'assets/world/trainers/tide-128.webp',  lg: 'assets/world/trainers/tide-360.webp',  spot: [650, 748] },
  grove: { sm: 'assets/world/trainers/grove-128.webp', lg: 'assets/world/trainers/grove-360.webp', spot: [178, 522] },
};

// The five element Keepers (Keepers on the islands, Eugene 20 Dec 2026): his Grok Keeper concepts cut by
// tools/art/cut_trainers.py --kind keeper. sm stands beside the Keeper's hut on the island (128 px tall); lg (360 px)
// is the small portrait on the habitat's Keeper line. Loaded only when drawn. Meadow has no Keeper character.
// `spot`: the Keeper's post on the painted island (feet, ISLAND_PICTURE pixels), beside the zone's first hut (anchor 0),
// picked by hand clear of the huts' pictures, the labels and the trainer, between creature spots.
export const KEEPER_ART = {
  ember: { sm: 'assets/world/keepers/ember-128.webp', lg: 'assets/world/keepers/ember-360.webp', spot: [705, 298] },
  stone: { sm: 'assets/world/keepers/stone-128.webp', lg: 'assets/world/keepers/stone-360.webp', spot: [928, 226] },
  frost: { sm: 'assets/world/keepers/frost-128.webp', lg: 'assets/world/keepers/frost-360.webp', spot: [1236, 572] },
  tide:  { sm: 'assets/world/keepers/tide-128.webp',  lg: 'assets/world/keepers/tide-360.webp',  spot: [655, 800] },
  grove: { sm: 'assets/world/keepers/grove-128.webp', lg: 'assets/world/keepers/grove-360.webp', spot: [328, 628] },
};
