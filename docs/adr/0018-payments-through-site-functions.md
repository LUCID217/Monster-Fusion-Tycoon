# 0018: Payments through the site's own functions, granted only from the server record

**Date:** 2026-12-13 · **Status:** Accepted (Eugene: sheet Q6, Q10, Q11 and E6, 11 Dec; brief 096). Built switched off
and in Stripe test mode.

**Decision:** cash purchases go through three Netlify Functions on the game's own site (`netlify/functions/`:
`create-checkout`, `stripe-webhook`, `store`), never Stripe or the purchase tables from the page. The page sends the
keeper's Supabase access token and an item id (or grant ids to claim), never a price. Prices and contents live in one
server-side file, `netlify/lib/catalogue.mjs`. A purchase is "paid" only from a `checkout.session.completed` event with a
valid Stripe signature, for a session the server made, at the catalogue's amount and currency; it makes one grant per
session. The game learns of purchases only from the `store` function, never from the return address.

**Network rule (extends ADR 0017):** `net.js` stays the one module that calls out; it now also calls the site's own
`/.netlify/functions/` (same origin). `accounts.js` and `payments.js` import it; only `ui_store.js` imports
`payments.js`; game logic never does. The static scan and the brief 094/096 tests enforce it.

**Applying grants:** claimed under a claim id written to `mft_store` before asking; the same id is resent until an
answer comes (the server returns what that id claimed, so a lost answer loses nothing and doubles nothing). Each grant
goes through `wallet.js`, and its id goes into the save's `grantsApplied` (added in schema 12 for this) in the same save;
the claim is marked done only after that save is written. No save format change.

**Lasting items** (starter pack's banner, Lantern Night) are read from the purchase record each time, so a refund takes
them back and an edited save can't create them (design 6e). Lantern Night is also earned at 60 species.

**Limits:** A$100 a month per account in Australia's month, counting open checkouts, enforced in `create-checkout`. A
refund cancels an unclaimed grant and removes a one-off item; applied essence and relics stay (design 6d). A dispute
pauses purchases on the account.

**Switches:** `CONFIG.payments.enabled` (page, shipped `false`) and `PAYMENTS_ENABLED` (site environment). The functions
refuse any Stripe key that isn't a test key and ignore live-mode events in this build; live mode is a later brief.

**Known limits:** the monthly cap is checked when a checkout is made; two checkouts made in the same instant from two
tabs could both pass (each still counts once open). A second paid one-off (two checkout pages open past their expiry)
is recorded `duplicate` with no grant, for a manual refund. The keeper-lowered limit (design 7) is not built yet.

**Don't:** take a price, amount, currency or contents from the client; grant from the return address; grant from an
unsigned or live-mode event; put a Stripe or service-role key anywhere but Netlify environment variables.
