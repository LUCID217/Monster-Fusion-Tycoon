// ============================================================================
// netlify/store/games/mft.mjs — Monster Fusion Tycoon's catalogue (moved from the MFT repo's netlify/lib/catalogue.mjs,
// 21 Dec 2026). THE one place this game's prices live. The server reads it to build every Stripe Checkout Session and
// to check every paid event; the game only shows what the `store` function sends it and only ever sends an item id.
//
// Prices are the design doc's PROPOSALS (Eugene, report 092 E6: real prices wait for the price re-model). Edit them
// here only. Amounts are in cents, AUD.
// `once`: one per account for this game. `contents`: what a paid purchase grants. `entitlement`: a lasting flag read
// from the purchase record (not from the save). `onSale: false`: listed nowhere and refused at checkout, id reserved.
// ============================================================================

export const ITEMS = Object.freeze([
  { id: 'pouch', name: 'Pouch of Essence', cents: 299, contents: { essence: 100 } },
  { id: 'satchel', name: 'Satchel of Essence', cents: 999, contents: { essence: 400 } },
  { id: 'chest', name: 'Chest of Essence', cents: 1999, contents: { essence: 1000 } },
  { id: 'relic-trio', name: 'Relic trio', cents: 799, contents: { relics: 3 } },
  { id: 'relic-hoard', name: 'Relic hoard', cents: 1999, contents: { relics: 8 } },
  // Purchases review 2 H3 (Eugene yes, 20 Dec 2026): held off sale until their art exists.
  { id: 'starter', name: 'Keeper\'s starter pack', cents: 499, once: true, contents: { essence: 200, relics: 2 }, entitlement: 'founderBanner', onSale: false },
  { id: 'lantern-night', name: 'Habitat theme: Lantern Night', cents: 399, once: true, contents: {}, entitlement: 'lanternNight', onSale: false },
].map(Object.freeze));
