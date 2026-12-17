// ============================================================================
// world_art.js — the one asset map for the Menagerie's world island (ui_world.js).
//
// Every picture the island uses is named here, so the real art (Eugene's Grok island concept) drops in by filling
// the `src` fields: nothing else changes. A `src` left null keeps the placeholder drawn in code for that layer.
// Coordinates are world units: the island's world is WORLD.w x WORLD.h, top left 0,0 (see ISLAND_ART.md).
// Layers draw back to front: backdrop (behind the camera, fills the viewport), base (the island), each zone's
// overlay, the habitat buildings at their anchors, then the creatures.
// Presentation only: nothing here is saved.
// ============================================================================

export const WORLD = { w: 640, h: 480 };

export const WORLD_ART = {
  // Fills the whole viewport behind the island (object-fit: cover, centred); does not pan or zoom.
  backdrop: { src: null },
  // The island itself (rock, soil, grass), drawn over the full world rect.
  base: { src: null, rect: [0, 0, 640, 480] },
  // One entry per element zone. center/rx/ry: the zone's ground (tap area, creature area, placeholder patch).
  // overlay: an optional picture over the zone (its rect in world units). anchors: where habitat buildings stand,
  // as [x, y] = the building's bottom-centre; the first anchors are used first, extra habitats share the last one.
  zones: {
    ember: { center: [320, 110], rx: 104, ry: 58, overlay: { src: null, rect: [206, 40, 228, 136] }, anchors: [[262, 84], [378, 84], [320, 70]] },
    stone: { center: [500, 180], rx: 98, ry: 54, overlay: { src: null, rect: [392, 114, 216, 128] }, anchors: [[448, 156], [556, 156], [502, 142]] },
    frost: { center: [430, 318], rx: 100, ry: 54, overlay: { src: null, rect: [320, 254, 220, 128] }, anchors: [[378, 294], [486, 294], [432, 280]] },
    tide:  { center: [210, 318], rx: 100, ry: 54, overlay: { src: null, rect: [100, 254, 220, 128] }, anchors: [[158, 294], [266, 294], [212, 280]] },
    grove: { center: [140, 180], rx: 98, ry: 54, overlay: { src: null, rect: [32, 114, 216, 128] }, anchors: [[88, 156], [196, 156], [142, 142]] },
  },
  // A habitat building per biome (bottom-centre on its anchor), size in world units. null: the code-drawn hut.
  buildings: { size: [58, 50], src: { meadow: null, ember: null, stone: null, frost: null, tide: null, grove: null } },
};
