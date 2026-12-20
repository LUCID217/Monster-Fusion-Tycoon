# ADR 0019: the cash store moves to the studio site

**Date:** 21 Dec 2026. **Decided by:** Eugene. **Supersedes** the "functions on this site" part of ADR 0018; everything
else in 0018 (server is the only truth, grants claimed once, `grantsApplied`, refunds, the cap) stands.

**Decision.** Payments go through the studio site (repo `LUCID217/ets-site`, https://ebontidestudios.com), not each
game. The Netlify Functions `store`, `create-checkout` and `stripe-webhook`, the catalogue and the Supabase migrations
moved there; this repo keeps none. One Stripe account, one webhook, one Supabase project, three secrets, set up once.

**How the game uses it.** `CONFIG.store` names the game (`mft`) and the store address per host (`testBase` on previews and
localhost, `liveBase` on the live host, none on portals). Calls are cross-origin with `?game=mft`; the studio site keeps
an allow-list of this game's origins and returns the keeper to the calling origin after Checkout. Cloud saves carry
`game` (key `(user_id, game)`). No save-schema change.

**Why.** Every new game would otherwise need its own keys, webhook and database (ets-site `docs/store.md`).
