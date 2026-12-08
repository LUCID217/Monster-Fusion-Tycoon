# 052: Ring and growth design (paper only)

**Status:** done (2026-12-07, report 073, `docs/design/ring-and-growth.md`)
**Written:** 2026-12-07 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Design, on paper, the next big system for Monster Fusion Tycoon: creatures grow through sparring, duplicates raise rarity, and the Ring, trainers, habitat stores and an XP pool tie it together. The output is a design document Eugene can read on his phone and decide in one sitting, plus a build plan of 2-3 briefs with **one** save change. **No code, test, CONFIG or save change in this brief.**

## Eugene's calls (in chat, 2026-12-07, his words)
- "The monsters fuse or hatch from eggs and to unlock kids and teens you level them up through sparring."
- "We can have the 5 tiers and the 15 levels players are used to... if you get the same monster again it contributes to the tier class going from common to uncommon etc."
- His notes (in `_briefs/IDEAS.md`): levels 1-5, 5-10, 10-15; an energy bar you tap to fill, with store items adding tap multipliers ×3, ×5, ×10; trainers for the five elements who teach monsters new skills; a store and items for each habitat that boost fusion, production, sparring power or earned XP; try an XP pooling system.

## Do
Write `docs/design/ring-and-growth.md` covering:
1. **How it works today.** Short and factual, from the code: tier (fusion depth: cost, time, max tier, stage art via `CONFIG.art`), rarity (rolled by the fusion dice), the Sparring Ring and battles (`js/sparring.js`, `js/battle.js`), traits, the economy (coins, essence, relics), shops, milestones. Cite `file:line`.
2. **The two ladders.**
   - **Rarity tiers (5):** how duplicates raise rarity. Answer: does fusion still roll rarity, or only duplicates raise it? Is a duplicate used up (fed in) or only counted? Per creature or per species? How many duplicates per step? What happens to selling duplicates for coins (and why it can't bring back the old free-egg sell loop)?
   - **Levels (1-15):** XP sources (sparring wins and losses, the XP pool, items), the XP curve, and the stage bands (baby, kid, teen). Settle the band edges (1-5, 5-10, 10-15 overlap at 5 and 10).
   - **What today's "T1, T2" tier becomes,** so a card never shows three confusing numbers. Give 2-3 options and recommend one.
3. **Existing creatures and saves.** What level and rarity each existing creature starts at so nobody's teen turns back into a baby. One save change (schema 11) for the whole system: list every new field, the migration, and what it does to `dexV9`, the Dex and milestones. A save change is one-way: mark it for Eugene's sign-off.
4. **Tap energy.** The bar, the standard tap value, the ×3, ×5 and ×10 items (cost and currency), caps, and what stops an auto-clicker or a moved clock from breaking it (playbook section 12's hunt list: economy loops, clock).
5. **Trainers.** Five, one per element: what a "skill" is in this game (fit it to the existing traits and battle code where possible), how a monster learns one, the cost, and limits.
6. **Habitat stores and the XP pool.** Items per habitat that boost fusion, production, sparring power or XP; how the pool fills and is spent. Show where each boost enters the numbers, so nothing stacks into a runaway loop.
7. **The Dex growth-stage cards.** The species card shows the baby, plus blacked-out kid and teen cards ("Level up by sparring to find out"), unlocked by the best level reached. Check `js/art_creatures.js` / the art pack: does every base species and every hybrid family have kid and teen art? List any gaps and the fallback.
8. **Economy table.** Every source and sink of coins, essence, relics and XP after the change, with rough rates for a first-week player and a heavy player. Flag anything that pays twice, can be farmed, or goes negative.
9. **Numbers.** One table of every proposed tuning number, written as the `CONFIG` keys it would become. Proposals only.
10. **Build plan.** 2-3 build briefs in order (for example: 1 levels + save v11 + Dex stage cards; 2 tap energy + Ring XP; 3 trainers + habitat stores + XP pool), each with its risk and what it needs from Eugene. Note where brief 047 (creature cards) fits, and that the economy tutorial is a separate brief.

Then write the report with **at most 7 decisions** for Eugene under Needs Eugene, each with options and a recommendation, worst-first, so he can reply "E1 B, E2 A".

## Done when
`docs/design/ring-and-growth.md` covers items 1-10 with `file:line` evidence for every claim about today's game, the report lists at most 7 decisions with recommendations, nothing outside `docs/design/`, `_reports/`, this brief and `NOTES.md` changed, and `bash tools/check.sh` still passes.

## Out of scope
- Any code, test, `CONFIG`, save or art change. No new art or prompt files.
- Floating-island habitats (brief 033), the economy tutorial (its own brief), brief 047's card visuals.
- No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `GLOSSARY.md`, `DESIGN_THESIS.md`, `README.md` (economy and fusion sections), `docs/adr/` (0002, 0003, 0004, 0008, 0009, 0013), `_briefs/IDEAS.md`, `js/config.js`, `js/sparring.js`, `js/battle.js`, `js/economy.js`, `js/fusion.js`, `js/traits.js`, `js/shop.js`, `js/objectives.js`, `js/save.js` (migrations), `js/art_creatures.js` (stage lookup only).

## Housekeeping
Branch `chore/after-046` (continue after brief 051; if 051 hasn't run, create it from `origin/main`). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
