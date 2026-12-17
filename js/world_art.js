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
