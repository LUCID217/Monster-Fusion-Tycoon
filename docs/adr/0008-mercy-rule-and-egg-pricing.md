# 0008: Mercy rule has a sell floor; element eggs cost +50%

**Date:** 2026-11-28 · **Status:** Accepted (Eugene approved)

**Decision:**
- Eggs are free while the keeper owns fewer than `CONFIG.shop.mercyMinCreatures` (2) creatures, counting a pending fusion's child as one.
- Selling is refused at or below that count (`canSell()`), so free eggs can't be sold for coins.
- Picking an egg's element costs `CONFIG.shop.elementEggSurcharge` (+50%) via `eggPrice(element)`.

**Why:** review 001 (N1) turned 0 coins into 9,240 by looping free egg → sell, which also fed egg and coin milestones. A fresh review found no hard softlock with the floor in place.

**Don't:** let UI modules charge or refund coins directly; prices come from `eggPrice()`.
