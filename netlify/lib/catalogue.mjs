// ============================================================================
// netlify/lib/catalogue.mjs — the cash store's catalogue and limits (brief 096, docs/design/store-and-ads.md
// sections 3 and 7). THE one place prices live. The server reads it to build every Stripe Checkout Session and to
// check every paid event; the game only shows what the server's `store` function sends it and only ever sends an
// item id, never a price.
//
// Prices are the design doc's PROPOSALS (Eugene, report 092 E6: real prices wait for the price re-model). Edit them
// here only. Amounts are in cents (AUD, GST included).
// ============================================================================

export const CURRENCY = 'aud';

/** The seven items (design section 3; five on sale, see onSale). `once`: one per account. `contents`: what a paid purchase grants.
 *  `entitlement`: a lasting flag read from the purchase record (not from the save). */
export const ITEMS = Object.freeze([
  { id: 'pouch', name: 'Pouch of Essence', cents: 299, contents: { essence: 100 } },
  { id: 'satchel', name: 'Satchel of Essence', cents: 999, contents: { essence: 400 } },
  { id: 'chest', name: 'Chest of Essence', cents: 1999, contents: { essence: 1000 } },
  { id: 'relic-trio', name: 'Relic trio', cents: 799, contents: { relics: 3 } },
  { id: 'relic-hoard', name: 'Relic hoard', cents: 1999, contents: { relics: 8 } },
  // Purchases review 2 H3 (Eugene yes, 20 Dec 2026): held off sale until their art exists (the founder banner and the
  // Lantern Night theme aren't drawn anywhere yet). The ids stay reserved: past purchases, refunds and entitlements
  // still find them; only the store list and new checkouts leave them out.
  { id: 'starter', name: 'Keeper\'s starter pack', cents: 499, once: true, contents: { essence: 200, relics: 2 }, entitlement: 'founderBanner', onSale: false },
  { id: 'lantern-night', name: 'Habitat theme: Lantern Night', cents: 399, once: true, contents: {}, entitlement: 'lanternNight', onSale: false },
].map(Object.freeze));

/** Design section 7: a monthly cap per account (A$100), counted in Australia's month (prices are AUD). */
export const LIMITS = Object.freeze({
  monthlyCapCents: 10000,
  capTimeZone: 'Australia/Sydney',
  // A checkout that is still open counts toward the cap until it expires (Stripe's shortest expiry is 30 minutes),
  // so two quick checkouts can't both slip under it.
  checkoutExpiresMinutes: 30,
  // Review 097 F1: the store keeps listing grants already claimed for this long, so a save that lost one (the cloud
  // save kept at sign-in, a backup restored, an import) applies it again, once (the save's grantsApplied decides).
  claimedWindowDays: 90,
});

export function itemById(id) {
  return typeof id === 'string' ? ITEMS.find(i => i.id === id) || null : null;
}
