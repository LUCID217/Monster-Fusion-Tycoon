# Glossary

The shared language for Monster Fusion Tycoon. Use these exact terms in code, data, docs, commit messages and chat. If a new concept appears, add it here first, then name the code after it.

## Creatures
| Term | Meaning | In code |
| --- | --- | --- |
| **Creature** | One individual the player owns | `creature` (`creature.js`) |
| **Species** | One of the 375 kinds in the Dex: a base species or a hybrid species (below) | `speciesSignature()` (`creature.js`) |
| **Element** | Ember, Stone, Frost, Tide, Grove | `element`, `ELEMENTS`, `ELEMENT_CYCLE` |
| **Body type** | Beast, Pouncer, Avian, Galloper, Construct (the art body base). Pouncer's key is still `wyrm` (ADR 0010); Galloper's is `crawler` (18 Dec 2026) | `type`, `TYPES`, `TYPE_KEYS`. Legacy: `archetype` (pre-v5 saves only) |
| **Class** | Brute, Guardian, Tender, Seer, Trickster: gear plus a tycoon role | `cls` (the creature field; `class` is a JS reserved word), `CLASSES`, `CLASS_KEYS` |
| **Rarity** | Common, uncommon, rare, epic, legendary, mythic ("legendary+" = legendary and mythic) | `rarity`, `CONFIG.rarity.order` |
| **Trait** | A boon or a burden. Counts per rarity are in `CONFIG.traits.countsByRarity` (uncommon/rare roll one boon; burdens start at epic); effect sizes in `CONFIG.traits.effects` | `traits`, `TRAITS`, `rollTraits()` (`traits.js`) |
| **Boon / Burden** | A helpful / harmful trait. Legendary+ always has at least one burden | `boon`, `burden` |
| **Gen** | Generation: 1 + the higher parent's Gen; wild-born is Gen 1 | `generationOf()` (derived from the lineage, never stored) |
| **Fusion depth** | What the tier is called on screen: the higher parent's tier + 1, capped at 12; eggs are 1. Drives fusion cost and time, sell value and Ring coins; no longer on cards (brief 058, E4) | `tier`, `depthText()` (`ui.js`) |
| **Level** | 1 to 15, raised by XP (mostly sparring). Multiplies stats where they are read (revenue, happiness, the Ring), never the stored stats fusion reads. Cards show "Lv 7 · rare" (brief 058) | `level`, `levelOf()`, `growthMult()`, `grownStats()` (`creature.js`) |
| **Growth stage** | Baby (levels 1-5), kid (6-10), teen (11-15): which picture a creature shows. Something with no level (an old lineage snapshot, an import) shows the stage its tier gives | `stageOf()`, `stageForLevel()` (`art.js`), `CONFIG.growth.stageMinLevel` |
| **XP / XP pool** | Experience a creature earns toward its next level (`xp`, lifetime `xpTotal`) / the keeper's shared XP store, filled by Tend, refunds (25% of fused parents' XP) and XP past level 15; since v15 the **trainers' XP pool**, spent at a trainer on any monster up to its next level | `addXp()`, `payFightXp()` (`growth.js`), `S.xpPool` |
| **Full-XP fights** | The first 15 fights a day (all creatures together) give XP; after that, fights are for fun | `S.battle.xpFights`, `CONFIG.battle.xp` |

## Fusion
| Term | Meaning | In code |
| --- | --- | --- |
| **Fusion** | Two parents are consumed to make one child | `fusion.js` |
| **Breeding Den** | The screen where fusion happens | `ui_den.js` |
| **Feeds** | Neighbouring elements on the cycle: the child takes the fed element plus a stat bonus | `feedsTarget()` |
| **Overcomes** | Elements two apart: a volatile roll with a mutation chance | `overcomesTarget()` |
| **Volatile** | An overcomes pairing (⚡) | `bond === 'volatile'` (`elementBond()`) |
| **Mutation** | The child's element becomes one neither parent has. A small base chance applies to every pairing (same-element too), raised by volatile pairs and Trickster parents | `mutated`, `mutationChance` |
| **Class recipe** | The 5×5 table giving the child's class | `CLASS_RECIPES` |
| **Fusion odds** | The single source of truth for preview and roll, including rarity (`rarityOdds`: per rarity, from the middle of the two parents; ADR 0025) | `fusionOdds()` |
| **Child seed** | The seed that seals the outcome when Fuse is pressed | `childSeed` |
| **Secret recipe** | Planned hidden species (later) | not built |

## Tycoon
| Term | Meaning | In code |
| --- | --- | --- |
| **Menagerie** | The player's zoo of habitats | `ui_menagerie.js` |
| **Habitat** | A biome enclosure creatures live and earn in | `habitat` |
| **Biome** | A habitat's type; Meadow plus the elemental biomes | `biome` |
| **Sanctuary** | A Meadow habitat: zero upkeep, exotic rare+ earn 50% | `isSanctuary()` |
| **Exotic** | A rare-or-better creature (the ones with real upkeep). Not about biome match | `isExotic()` |
| **Upkeep** | Ongoing cost per second ("maintenance" in config and some UI text) | `upkeepPerSec()`, `maintenancePerSec()`, `rarityMaintenancePerSec` |
| **Revenue** | Earnings per second | `revenuePerSec()` |
| **Happiness** | Scales revenue; boosted by biome match, Guardians, decorations | `happinessOf()`, `happinessBreakdown()` |
| **Keeper's Advisor** | UI that names every money-loser and why | `moneyIssueOf()` |
| **Coins / Essence / Relics** | One job each (brief 076): coins run the menagerie / essence is time and fusions / relics are rare. Relics come from milestones, and the Shop forges them from `CONFIG.shop.relicCostEssence` essence or sells them for `relicCostCoins` coins (1 every 12 hours) | `coins`, `essence`, `relics`, `forgeRelic()`, `buyRelic()` |
| **Grant / spend** | The only way a currency changes: a whole amount above zero, with a reason; anything else is refused (brief 076) | `wallet.js`: `grant()`, `spend()`, `spendCost()`, `earnCoins()`, `drainUpkeep()` (upkeep only) |
| **Window** | A 4-hour slice of UTC time, numbered `floor(UTC seconds / 14,400)`; limits refill at each new one (brief 076) | `windowNo()`, `CONFIG.limits.windowSeconds` |
| **Allowance** | How much of a limited thing is left (essence buys, Collect essence, paid wins, the relic buy); refills by one refill each window (the relic: each 12 hours), holding at most 2 refills (the relic: 1) | `S.limits`, `allowanceLeft()`, `useAllowance()`, `CONFIG.limits.allowances` |
| **Clock guard** | A device clock more than 10 minutes behind the latest time seen starts no new window or day and pays no offline time (report 093 F3), for at most 24 hours of the device clock; a day only moves forward (brief 079) | `S.clock.maxSeen`, `noteClock()`, `clockBehind()`, `dayMayTurn()` |
| **Egg / Radiant egg** | Shop hatch, common/uncommon only / guaranteed rare+ (odds shown, 70/25/5), locked until enough fusions | `buyEgg()`, `buyRadiantEgg()`, `radiantEggUnlocked()`, `radiantEggOdds()` |
| **Mercy rule** | Eggs are free when the player owns fewer than `mercyMinCreatures` (2), a pending fusion's child counting as one | `eggPrice()`, `ownedCreatureCount()` |
| **Sell floor** | Selling (and feeding) is refused at or below `mercyMinCreatures` owned, so mercy eggs can't be farmed (ADR 0008) | `sellCreature()`, `ownedCreatureCount()` |
| **Monster shop / rotation** | The Shop's rotating stock (brief 087, ADR 0016): each 4-hour window is a rotation (its number is the window number); it shows `slots` (2) common base species from a seeded shuffle of all 125 per cycle, each once a cycle, never a hybrid, never in two rotations in a row. Coins or essence only; at most `copiesPerRotation` a slot a rotation. While the clock guard holds it shows the last rotation it saw and sells nothing | `rotating_shop.js`: `shopRotation()`, `rotationStock()`, `buyShopCopy()`, `S.shop`, `CONFIG.shop.rotating` |
| **Shop copy** | One creature the monster shop sells: common, tier 1, level 1, seeded from (rotation, slot, copy index), so the copy shown is the copy bought. Logged in the Dex like a hatch, with no discovery essence | `shopCopy()`, `copySeed()` |
| **Feeding guard** | The rule that buying shop copies, feeding them and selling the result always loses coins: each copy's price (and its essence price at the sell rate) is above the most one fed copy adds to a sell value | test "shop copies can't be fed for profit" |
| **Element egg** | An egg whose element you pick, +50% (`CONFIG.shop.elementEggSurcharge`) | `eggPrice(element)`, `buyEgg(element)` |

## Records
| Term | Meaning | In code |
| --- | --- | --- |
| **Lineage** | Append-only ancestry ledger, childId → parent snapshots | `S.lineage`, `lineage.js` |
| **Dex / Collection** | The species list: 375 slots, 75 an element | `ui_collection.js`, `S.discovered` |
| **Favourite** | A creature the keeper has locked with its star, free: it can't be sold, fused or fed to another | `creature.favourite`, `setFavourite()`, `isFavourite()` (`favourite.js`) |
| **Bestiary goal** | The one unfound species the keeper has pinned, with the best owned pair's real chance or why there is none | `S.target`, `goalPlan()`, `setGoal()` (`goal.js`), `openGoal()` (`ui_goal.js`) |
| **Suggestion ("Try next")** | One new species the keeper can make now: the likeliest from any owned pair | `suggestedGoal()` |
| **Trained** | A creature with XP, a level above 1 or lessons; fusing one asks first | `isTrained()` (`goal.js`) |
| **Busy screen** | A tour, hatch, fusion, fight or open window; hints and low-priority toasts wait or are dropped | `screenBusy()`, `toast(…, { low: true })` (`ui.js`) |
| **Stage cards** | A Dex species window's baby, kid and teen pictures, an unreached stage blacked out; a hybrid shows its one picture with stage chips instead (brief 058, E7). Opened by the species' `bestLevel`. With showcase cards on they are small showcase cards, a blacked-out one with its unlock hint (brief 090) | `stageCardsHtml()` (`ui_collection.js`), `bestLevel` |
| **Faux 3D** | Depth drawn on flat 2D art: one light from the top left, an edge below, a soft shadow down and right, made from gradients, edges and shadows only and moved only by `transform`/`opacity`. The showcase card and the menus (panels, windows, tab bar, currency bar, shop, Ring frame, primary buttons that press down) share its tokens; still under `prefers-reduced-motion` (briefs 090, 091) | `--depth-*` / `--light-*` in `css/style.css`, `html.faux3d`, `CONFIG.ui.faux3d`, docs/design/faux-3d.md |
| **Habitat island** | A habitat drawn as a faux 3D floating island on the Habitats tab: its art on the top surface, a rocky underside, a soft shadow and a gentle bob, its residents standing on it (empty places show a pad). Swipe, the arrows or the dots move between islands; tapping the middle island opens its **detail** (the habitat with Manage and the residents' cards) below it. Views: **3/4** (from above at an angle, default) and **5/5** (straight on), a UI setting outside the save. Placeholder island art until the island art exists (brief 092) | `ui_islands.js`, `islandArt()`, `CONFIG.ui.islands` |
| **Showcase card** | A creature shown as a collectible card: its picture in a window inside a frame of its element colours, rarity on the edge, name and class, power / charm / vitality bars and a blurb from data, with a faux 3D tilt (parallax, glare, foil on rare and up), still under `prefers-reduced-motion`. In the creature window, hatch reveal, Dex window and shop copy preview (briefs 047, 090). A **list card** is the small, still version (no tilt or glare; rare and up keep a still foil) in the menagerie grid and on the Dex pages (brief 102, `CONFIG.cards.lists`) | `mountShowcase()` (ui.js), `ui_card.js`, `CONFIG.cards` |
| **Base species** | One of the 125 element × body type × class combinations (ADR 0002). Dex key `element|type|cls` | `speciesSignature()`, `speciesName()` |
| **Hybrid species** | Element × hybrid family × class (250), for a creature fused from two different bodies. Dex key `element|hybrid:<pair>|cls` (ADR 0013). It never fills a base slot | `speciesSignature()`, `isHybridKey()`, `creatureName()` |
| **Hybrid family** | The name of a pair of bodies (Cloudhorn = Avian × Beast; 10 families; renamed 18 Dec 2026). The pair is the two body keys sorted, e.g. `avian_beast` | `HYBRID_FAMILY_NAMES`, `hybridPairOf()`, `pairOfTypes()` |
| **Dex page / Storybook Dex** | Each element's Dex is three pages turned by swipe, drag, arrows, dots or arrow keys: Base, Hybrids I, Hybrids II (five rows of five classes each) | `DEX_PAGES`, `DEX_TOTAL` (`dex.js`), `renderBook()` (`ui_collection.js`) |
| **Dex rebuild** | What the save's 9 → 10 step does once: works out from a v9 save's creatures, ledger and discovery log which hybrid species the keeper has made and which base slots only a hybrid filled. A sold hybrid is found by replaying its sealed fusion | `rebuildDex()`, `applyDexRebuild()` (`dex.js`) |
| **v9 Dex log** | The discovery log as it was before the Dex rebuild, kept unchanged inside the save so a later version can run a corrected rule | `S.dexV9` |
| **Share string** | Offline export of one creature (MFT2; MFT1 legacy). Imports are **view-only** (ADR 0007) | `share.js` |
| **Save transfer** | Export save (a `.json` file or an `MFTS1.` code) and Import save / Restore backup, which **replace** the save: always asked first, the current save always backed up first (ADR 0014, brief 082). Not a share string | `transfer.js`, `ui_transfer.js` |
| **Save backup** | A save kept as `mft_save.backup.<stamp>` (the last `CONFIG.save.maxBackups` written; stamps rise in write order): an unreadable save, a save as it was before a re-filing migration step (brief 046), or the save an import or restore replaced (brief 082). One shared pool that rotates: an import or a restore never prunes one that can't be read, and the import and restore confirms name the backup a full pool loses (brief 085). A newer-version save switches saving off instead | `save.js` |
| **Account / cloud save** | Signing in with an emailed link (Supabase magic link) and the keeper's one save row in the cloud: the local save uploads on a timer and as the page hides; at sign-in a different cloud save means **the save choice** (both shown, the one not kept backed up here first). Off by `CONFIG.accounts.enabled` (brief 094, ADR 0017) | `accounts.js`, `ui_account.js`, `mft_account` |
| **Net module** | `js/net.js`, the only code that calls anything outside the page (ADR 0017) | `net.js` |
| **Stamp** | A random token the cloud row gets on every write; a device writes only over the stamp it last saw, so it never overwrites another device's save | `stamp`, `updateCloudSave()` |
| **Hand-over page** | The old address's only page after the address move (brief 085, ADR 0015): reads the stored save and offers **Take my save**, which opens the new address with the save code in the fragment (`#import=`); no game code runs there | `moved.js`, `dist-moved/` |
| **Objectives** | Date-seeded dailies and lifetime milestones | `objectives.js` |
| **Schema version / Migration** | Save format version and its forward upgrade steps | `CONFIG.save.schemaVersion`, `MIGRATIONS` |
| **Dev kit** | In-game testing tools, only with `?dev=1` in a `DEV_KIT_BUILD` (brief 027, `DEVKIT.md`) | `devkit.js`, `devKitOn()` |
| **Dev save / real save** | The dev kit's separate save slot (`mft_dev_save`) vs the keeper's normal save (`mft_save`) | `devSlot()`, `saveKey()` |

## Sparring Ring
| Term | Meaning | In code |
| --- | --- | --- |
| **Sparring Ring** | The 1v1 battle mode tab (brief 006) | `ui_battle.js`, `sparring.js` |
| **Fight / spar** | One battle: the keeper's creature vs a rival, simulated from a seed + the keeper's choices | `battle.js` (`simulateBattle()`), `beginSpar()`, `finishSpar()` |
| **Fighter / Rival** | The keeper's creature / the seeded AI opponent (same rarity and tier) | `you` / `foe` sides, `makeOpponent()` |
| **Move** | One of a creature's 4: element builder + element special + 2 class specials (20 in all) | `movesOf()`, `CONFIG.battle.moves` |
| **Builder / Special** | A move that fires automatically and builds energy / a move the keeper chooses that spends energy | `builder: true` / `cost` |
| **Energy** | 0..`maxEnergy` bar; builders fill it (charm speeds it up), specials spend it | `energy`, `energyGainOf()` |
| **Action** | One of the keeper's three choices in a fight: the counter, the other class skill, the element special. Queued for the fighter's next turn; recorded per fighter action so a fight replays exactly | `taps`, `actionsOf()` (`ui_battle.js`) |
| **Warning** | The rival announcing its element special one action ahead ("winding up" in code) | `foe.signal`, `CONFIG.battle.warningMs` |
| **Counter** | A class's move that beats a warned big move and can be used only on a warning; counted when it took effect, and it leaves the rival **exposed** | `counterOf()`, `moves.*.answer`, `b.counters` |
| **Lesson pause / practice** | The first warning waiting until the keeper answers it: in a keeper's first fight, after Cinder's Ring tour, or when they ask to practise (not a trainer's Lesson) | `S.battle.coached`, `coach`, `setCoached()` |
| **Tap charge** | Retired with save v16 (22 Dec 2026): was a one-fight multiplier on bar taps; every one held was paid back as 10 essence | `MIGRATIONS[15]` (`save.js`) |
| **Feed / duplicate** | Feeding a creature of the same species (not rarer) into another; it is used up, and enough of them move the target one rarity step up, to legendary (brief 067) | `feeding.js` (`feedDuplicate()`), `creature.copies`, `CONFIG.rarityUp` |
| **Paid win** | A win that pays coins + essence, while the `paidWins` allowance lasts (1 every 4 hours, up to 2; brief 076) | `paidWinsLeft()`, `S.limits.paidWins` |

## Art
| Term | Meaning | In code |
| --- | --- | --- |
| **Art library** | The Grok vinyl-toy source images | `assets/` (see `assets/README.md`) |
| **Art module** | Generated inline WebP version of the library; never hand-edit | `js/art_assets.js`, `tools/art/build_game_art.py` |
| **Element filter** | SVG gradient map that recolours a greyscale body to its element palette | `mf-<element>`, `ELEMENT_PALETTES` |
| **Loading shape** | What an art box shows while its creature picture is on its way: a pale rounded block in the card's own colours with a soft shimmer (still under `prefers-reduced-motion`). No body shape, no "?" (brief 039) | `.art-loading` (style.css), `showLoading()` (ui.js) |
| **No-signal shape** | The loading shape, still, with a small no-signal mark: the picture failed and every retry in `CONFIG.artDelivery.retryMs` is used up, or the phone is offline. Drawn by the page, never the service worker; while the box is on screen the picture is asked for again at the last wait, and at once when the phone comes back online or the tab is shown again (brief 043) | `.art-nosignal`, `artFailed()` (ui.js) |
| **Warming** | At an idle moment after boot, a hatch or a fusion: working out the art of the keeper's own creatures (newest first, at most `CONFIG.artDelivery.warmMax`) and of the Dex page it opens on, and decoding their pictures at the size their cards use, so a first visit to a screen draws them before its first frame (brief 041) | `warmSoon()`, `warmArt()` (ui.js) |
| **Undiscovered cell** | A Dex cell for a species the keeper hasn't found yet: an empty dashed cell with a "?". The only place "?" means "unknown" | `.dex-cell:not(.found)` (ui_collection.js) |
| **Trainer** | One per element island (Ember, Stone, Frost, Tide, Grove; none in the Meadow), standing there once a habitat of that element has a Keeper. Teaches lessons and spends the XP pool (trainers brief, 20 Dec 2026) | `trainerPresent()` (`trainers.js`), `openTrainer()` (`ui_trainers.js`), `CONFIG.trainers` |
| **Lesson** | An upgrade to a monster's element special (the Ring's third action) from its element's trainer, at Lv 5, 10 and 15; the third makes it the element's **signature move**. The first lesson a player ever takes is free | `learnLesson()`, `lessonRank()` (`battle.js`), `creature.skills` `{ id, rank }` |
| **Mastered** | A monster that has taken all three lessons; its card shows the ⭐ Mastered mark | `isMastered()` (`battle.js`), `.sc-mastered` |

## Ads (ADR 0020)
| Term | Meaning | In code |
| --- | --- | --- |
| **Ad provider** | Who serves the ads on this copy: `web` (Google H5 Games Ads on our own site, needs the publisher id), `crazygames` (the CrazyGames SDK in that portal copy), `none` (itch.io, switches off, blocked script, unknown host) or `fake` (preview only, `?ads=fake` on localhost or a deploy preview) | `adProvider()` (`ads.js`) |
| **Rewarded ad** | An ad the keeper chooses with a button that names a fixed reward first (+10 essence, 3 a day); paid once, only when watched to the end; the button is hidden when no ad can be delivered | `rewardedReady()`, `showRewarded()`, `adButtonHtml()` (`ui_ads.js`), `CONFIG.ads.rewarded` |
| **Natural break / interstitial** | Closing a Ring result or a fusion reveal; an interstitial may show there under the pacing rules (every 3rd break, 180 s apart, 6 a session, not in the first 3 sessions, never while busy) | `breakPoint()`, `CONFIG.ads.interstitial` |
| **Ad-free pass** | Hook for a paid pass (none exists): rewards without the ad, no breaks | `adFree()` |
| **Golden Dusk / Night mode** | The two looks of the whole game: Golden Dusk (warm evening, cream cards) is what everybody starts on, Night mode (deep blue) is a switch in Settings, kept on the device and never in the save (ADR 0026) | `js/mode.js` |
