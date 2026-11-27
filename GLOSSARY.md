# Glossary

The shared language for Monster Fusion Tycoon. Use these exact terms in code, data, docs, commit messages and chat. If a new concept appears, add it here first, then name the code after it.

## Creatures
| Term | Meaning | In code |
| --- | --- | --- |
| **Creature** | One individual the player owns | `creature` (`creature.js`) |
| **Species** | One of the 125 element × body type × class combinations | `species` |
| **Element** | Ember, Stone, Frost, Tide, Grove | `element`, `ELEMENTS`, `ELEMENT_CYCLE` |
| **Body type** | Beast, Wyrm, Avian, Crawler, Construct (the art body base) | `type`, `TYPES`, `TYPE_KEYS`. Legacy: `archetype` (pre-v5 saves only) |
| **Class** | Brute, Guardian, Tender, Seer, Trickster: gear plus a tycoon role | `cls` (the creature field; `class` is a JS reserved word), `CLASSES`, `CLASS_KEYS` |
| **Rarity** | Common, uncommon, rare, epic, legendary, mythic ("legendary+" = legendary and mythic) | `rarity`, `CONFIG.rarity.order` |
| **Trait** | A boon or a burden. Counts per rarity are in `CONFIG.traits.countsByRarity` (uncommon/rare roll one boon; burdens start at epic) | `traits`, `TRAITS`, `rollTraits()` (`traits.js`) |
| **Boon / Burden** | A helpful / harmful trait. Legendary+ always has at least one burden | `boon`, `burden` |
| **Gen** | Generation: 1 + the higher parent's Gen; wild-born is Gen 1 | `generationOf()` (derived from the lineage, never stored) |

## Fusion
| Term | Meaning | In code |
| --- | --- | --- |
| **Fusion** | Two parents are consumed to make one child | `fusion.js` |
| **Breeding Den** | The screen where fusion happens | `ui_den.js` |
| **Feeds** | Neighbouring elements on the cycle: the child takes the fed element plus a stat bonus | `feedsTarget()` |
| **Overcomes** | Elements two apart: a volatile roll with a mutation chance | `overcomesTarget()` |
| **Volatile** | An overcomes pairing (⚡) | `bond === 'volatile'` (`elementBond()`) |
| **Mutation** | The child's element becomes one neither parent has | `mutated`, `mutationChance` |
| **Class recipe** | The 5×5 table giving the child's class | `CLASS_RECIPES` |
| **Fusion odds** | The single source of truth for preview and roll | `fusionOdds()` |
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
| **Coins / Essence / Relics** | Soft currency / fusion currency / premium material (earned only from milestones) | `coins`, `essence`, `relics` |
| **Egg / Radiant egg** | Shop hatch, common/uncommon only / guaranteed rare+, locked until enough fusions | `buyEgg()`, `buyRadiantEgg()`, `radiantEggUnlocked()` |
| **Mercy rule** | Eggs are free when the player has fewer than 2 creatures | `eggPrice()` |

## Records
| Term | Meaning | In code |
| --- | --- | --- |
| **Lineage** | Append-only ancestry ledger, childId → parent snapshots | `S.lineage`, `lineage.js` |
| **Dex / Collection** | The 125-slot species list | `ui_collection.js` |
| **Share string** | Offline export of one creature (MFT2; MFT1 legacy) | `share.js` |
| **Objectives** | Date-seeded dailies and lifetime milestones | `objectives.js` |
| **Schema version / Migration** | Save format version and its forward upgrade steps | `CONFIG.save.schemaVersion`, `MIGRATIONS` |
