# 0016: The shop rotation is seeded, on UTC, 4 hours long, and never sells a hybrid

**Date:** 2026-12-11 · **Status:** Accepted (Eugene, plan report 100 E4; economy sheet Q7, Q8, 11 Dec; brief 087) · **Builds on:** ADR 0003, ADR 0004, ADR 0013 · Design: `docs/design/store-and-ads.md` section 4

(Brief 087 asked for "ADR 0015"; 0015 was taken by the address move in brief 085, so this is 0016.)

**Decision:** the Shop's monster shop (`js/rotating_shop.js`) changes stock every 4 hours on UTC: rotation
`r = floor(UTC seconds / CONFIG.limits.windowSeconds)`, the same number as every allowance's window (`windowNo()`),
so every keeper sees the same stock at the same moment and nothing about it is stored per keeper except what they
bought.
- **Order.** The 125 base species (`BASE_SPECIES`, element × body type × class) are dealt in a seeded shuffle per
  cycle: `mulberry32(hashStr('shop-cycle-' + k))`, Fisher-Yates (`rng.js`). Slot `s` of rotation `r` is position
  `p = r × slots + s`, entry `p mod 125` of cycle `floor(p / 125)`. Every species appears once per cycle.
- **Swap rule.** A new cycle's first `2 × slots − 1` entries are never any of the old cycle's last `2 × slots − 1`: an
  entry that is gets swapped with the first entry from the middle of the cycle that isn't. So nothing shows twice in
  one rotation or in two rotations in a row, and a cycle's tail is always its raw shuffle, so no cycle depends on more
  than the one before it.
- **Never a hybrid.** A hybrid's species key comes from its lineage record (ADR 0013); a bought hybrid would need a
  made-up ledger record, and the ledger is append-only and true (ADR 0004). Fusion stays the only way to get one.
- **What's sold.** A copy is common, tier 1, level 1, with no traits (commons carry none), seeded from
  `hashStr('shop|r|slot|copyIndex')`. `shopCopy()` makes both the copy the Shop shows and the copy a buy hands over,
  so what the keeper sees is what they get (no chance in a shop buy). Paid through `spend()`, `CONFIG.shop.rotating`
  coins or essence; at most `copiesPerRotation` a slot a rotation, coins and essence together. Logged in the Dex like a
  hatch (`registerDiscovery(c, { bounty: false })`), with no discovery essence.
- **Clock guard.** The rotation is read through `limits.js`: while the clock is behind (`clockBehind()`), the shop
  stays on the last rotation it saw (`S.shop.r`) and sells nothing. A later window starts a new rotation with nothing
  bought; going back and forward again never resets `S.shop.bought`. A rotation stored by a clock the guard no longer
  accepts (its 24-hour hold has come down, brief 079) comes back to now. A clock moved forward can reach later
  rotations sooner (accepted in the design, 4d): it gets nothing cheaper, no hybrid and no more than the limit.
- **Save.** v13 adds `shop: { r, bought }` (one count per slot).

**The feeding guard and its test.** Buying copies, feeding them (`feeding.js`) and selling the result must always
lose coins. The most one fed copy can add to a sell value is
`max over steps (sellValue[next] − sellValue[step]) / copiesPerStep[step]` (440 coins today, epic → legendary);
`copyCoins` and `copyEssence × coinsPerEssence` must stay above it (4,000 and 1,000 today). The test "shop copies
can't be fed for profit" checks that from CONFIG, checks that mutations which break it are caught, and plays it
through the game for every step, coins and essence: own one at that rarity, buy the copies the step needs, feed them,
sell the result; the keeper ends with less than selling what they started with gives. Bought copies carry no XP, so
feeding them pays nothing into the XP pool, and a buy pays no essence.

**Don't:** sell a hybrid, use `Math.random()` or the device's time zone for the rotation, let a preview differ from
the copy sold, reset a rotation's bought counts when the clock moves, or lower a price below the feeding guard.
Cash (a server-side rotation) is a later batch: the server will say which rotation it is.
