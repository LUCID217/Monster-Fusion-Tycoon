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
  src: 'assets/world/island-r1.webp',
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
      anchors: [[470, 140], [800, 140], [640, 105]],
      wander: [[510, 198], [635, 198], [760, 198], [525, 265], [650, 265], [770, 265]],
      label: [390, 225],
    },
    stone: {
      poly: [[915, 190], [935, 140], [1000, 105], [1080, 75], [1170, 40], [1240, 45], [1305, 105], [1390, 150], [1415, 195], [1390, 245], [1310, 265], [1220, 270], [1140, 265], [1070, 235], [990, 225]],
      anchors: [[1000, 130], [1320, 125], [1180, 105]],
      wander: [[1000, 185], [1125, 185], [1250, 185], [1375, 185], [1170, 255], [1295, 255]],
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
export const ISLAND_PICTURE_WORLD = { w: 640, h: Math.round(640 * ISLAND_PICTURE.size[1] / ISLAND_PICTURE.size[0] * 100) / 100 };
