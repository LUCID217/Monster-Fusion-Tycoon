# 0022: Favourites are refused in the logic, one Bestiary goal, and tap charges are retired (save v16)

**Date:** 2026-12-22 · **Status:** Accepted (Eugene approved building save schema 16)

**Decision:**
- A favourite is refused where a creature would be used up (`sellCreature`, `canFuse`/`startFusion`, `cantFeedWith`), so
  no screen, stale window or later feature can get round it. It is free and has no other effect.
- A keeper has one goal, stored as a Dex key (`S.target`), never a pair: the best pair is worked out from the roster when
  asked. Its chances come only from `fusionOdds()`, and it never starts a fusion.
- Tap charges are retired. Each one held, and the one in an active fight, is paid back once at the 10 essence it cost.
  The payment is part of the 15 -> 16 step, so it can only happen on the way out of v15.

**Why:** losing a loved creature to a mis-tap can't be undone. Storing a pair would go stale at the first sale. Charges
sold relief from a control the Ring no longer needs.

**Don't:** check `favourite` only in a screen, show a chance from any other table, or pay stray `items` outside the step.
