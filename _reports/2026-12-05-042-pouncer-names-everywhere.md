# 042: Brief 029, Pouncer names everywhere, names that match the art

**Date:** 2026-12-05 · **Branch:** `claude/project-thread-nejp24` (pushed, draft PR 19, not merged) · **Build:** `21ba6728b9`

## Why Eugene saw "Wyrm"
The game's own text already said Pouncer (brief 024). "Wyrm" reached the screen in three ways:
1. **Dev kit codes.** The gallery, fusion tester, pairs table, bug note and the "show creature codes" switch all showed the raw image keys, e.g. `hybrid_avian_wyrm_seer_ember`.
2. **Old saves.** A creature keeps the name it was made with. Pouncers made before brief 024 still said "Scorchcoil Brute", and so did "Fused from" lines and lineage cards.
3. **Hybrids had no names of their own.** A hybrid took its child body's species name, so an Avian + Pouncer winged cat could be called "Flarewing Seer".

## Step 1: every hit (js/, index.html, css, dist; `_archive/`, `output/`, briefs, reports and tests skipped)
| where | what | kind | action |
|---|---|---|---|
| `config.js` `TYPES.wyrm`, `BODY_ENABLED.wyrm`, `BODY_NAMES[*].wyrm` | the body key | internal (ADR 0010) | left; labels and values already say Pouncer and cat names |
| `config.js` `LEGACY_ARCHETYPE_MAP` `Drake`, `Wyrm`, `Serpent`, `Basilisk` | MFT1 share and v4-save lookup | internal, never shown | left |
| `art.js` comments and `type === 'wyrm'` checks | code | internal | left |
| `art_creatures.js` keys `wyrm_*`, `hybrid_*_wyrm_*` | image lookup keys | internal, **but shown in the dev kit** | dev kit, creature codes and bug notes now show `pouncer` (`shownCode()`); lookups keep `wyrm` |
| stored `c.name`, `c.parents`, lineage snapshot names (old saves) | e.g. "Scorchcoil Brute" | player-visible | shown from config at render time (`displayName()`, `freshName()`); stored data unchanged |
| `c.legacyName` on Pouncers from v4-era saves | "Formerly known as … Drake / Wyrm / Serpent" | player-visible | hidden for Pouncers (detail screen and lineage tooltip) |
| Ring battle log (`battle.js`) | fighter names | player-visible | uses `displayName()` |
| "scale" hits (`scales with level`, viewport `initial-scale`) | unrelated | none | none |

No Wyrm or reptile word in the tutorial, help, objectives, shop, Ring rival names (built fresh from `BODY_NAMES`), share card, toasts or alt text.

## Step 2: replacements
- **Body label:** every screen reads `TYPES.wyrm.label` ("Pouncer" 🐈); nothing hard-codes it. A cross-body hybrid's body line now reads both bodies, e.g. "🪶 Avian × 🐈 Pouncer", because that is what its art shows. This applies to **all 10 pairs**, not only Pouncer pairs.
- **Species names:** Emberclaw, Pebblepaw, Frostwhisker, Tidepounce, Fernprowl, from `BODY_NAMES`.
- **Hybrid family names** (`HYBRID_FAMILY_NAMES` in config.js). A creature fused from these two bodies is "<family> <class>", whichever body it rolls:

  | pair | family |
  |---|---|
  | Avian + Pouncer | Griffkit |
  | Pouncer + Beast | Chimurr |
  | Pouncer + Crawler | Carapurr |
  | Pouncer + Construct | Cogwhisker |

  Fusion stores this name (synchronous, from the parents' bodies, so fusion stays deterministic). The UI works it out again at render time from the same pair the art resolver uses (`hybridPairOf`, the lineage ledger). The den preview adds a line: "Hybrid · a Griffkit, whatever body it takes".
- **The 20 names this makes** (the game uses families, not generated parts): Griffkit Brute, Griffkit Guardian, Griffkit Tender, Griffkit Seer, Griffkit Trickster, Chimurr Brute, Chimurr Guardian, Chimurr Tender, Chimurr Seer, Chimurr Trickster, Carapurr Brute, Carapurr Guardian, Carapurr Tender, Carapurr Seer, Carapurr Trickster, Cogwhisker Brute, Cogwhisker Guardian, Cogwhisker Tender, Cogwhisker Seer, Cogwhisker Trickster.
- **Descriptions and lore:** none of these exist per body in the game, so there was nothing to rewrite.

## Step 3: tests (3 new, all green)
- **Names follow the art:** all 875 codes (375 body × class × stage × element, plus 20 ordered body pairs × 25). For each one, the name, the body label and the image key come from the same pair. No reptile word appears, Pouncer art always carries the Pouncer label, and Pouncer pairs always carry their family name. A real fusion stores the same name the UI shows. An old save's "Scorchcoil Brute" shows as "Emberclaw Brute", and the stored name is unchanged.
- **No Wyrm on screen:** an old save with Wyrm-era names, a legacy "Air Wyrm", a Griffkit and its lineage. Four tabs, two detail screens and the lineage tree are rendered with codes switched on. Text, titles, alt text and codes are scanned: no reptile word, and Griffkit Seer, Frostwhisker Seer and `pouncer_` codes are present.
- **Built bundle:** the HTML and CSS never say "wyrm". Each code line in the bundled modules that does is checked against a short allowlist of internal keys. The two image tables are skipped because they hold lookup keys only.
- I changed one existing check. The playtest's share round-trip now expects the body's species name, because lineage doesn't travel in share strings: an imported Griffkit draws its body image, so it takes that body's name.
- `bash tools/check.sh`: all green, CHECK: OK.

**Saves:** display-only. No schema bump, no migration, ADR 0010 still holds, and the ledger is untouched.

## Step 4: the names on screen
These are real dev-kit spawns and real fusions (startFusion → tryResolveFusion) in the `?dev=1` dev save, 390px wide, with zero console errors. The overview is `_reports/2026-12-05-042-names-sheet.png`.
- Pouncer, one per stage: `042-pouncer-baby.png`, `042-pouncer-kid.png`, `042-pouncer-teen.png` (all Frostwhisker Seer, tiers 1 / 4 / 7)
- Fusions: `042-fuse-pouncer-avian.png` (Griffkit Guardian, winged cat), `042-fuse-pouncer-beast.png` (Chimurr Guardian), `042-fuse-pouncer-crawler.png` (Carapurr Guardian, shell cat), `042-fuse-pouncer-construct.png` (Cogwhisker Guardian, clockwork cat)

## Files touched
`js/config.js`, `js/creature.js`, `js/fusion.js`, `js/art.js`, `js/battle.js`, `js/devkit.js`, `js/ui.js`, `js/ui_battle.js`, `js/ui_den.js`, `js/ui_hatch.js`, `js/ui_lineage.js`, `js/ui_menagerie.js`, `js/ui_share.js`, `tests/run.mjs`, `dist/monster-fusion-tycoon.html`, `README.md`, `DEVKIT.md`, `NOTES.md`, brief 029, this report and its screenshots. No prompt file was edited. The four modified prompt files and the untracked briefs 028/030-032 in the working tree are not mine and were left uncommitted.

## Needs Eugene
- **The other 6 hybrid pairs** (Avian + Beast, Beast + Crawler, …) still use the child body's species name, e.g. an Avian + Beast hybrid can be "Flarewing Seer". Should they get family names too? If so, they need names from the chat.
- **Family names drop the element** ("Griffkit Seer" in all 5 elements); the element shows on the icons and the species line. Say if you'd rather have "Ember Griffkit Seer".
- **v4-era "Formerly known as" lines** are hidden for Pouncers only. A v4-era Crawler can still say "Formerly known as … Basilisk" (old saves only).
- Play check: on the preview with `?dev=1`, fuse a Pouncer with each body and look at the name, the body line and the den preview's "Hybrid" line.

## Follow-up (Eugene, same day): all 10 pairs have families
Avian + Beast **Skyhoof**, Avian + Construct **Cogwing**, Avian + Crawler **Chitterwing**, Beast + Construct **Ironhide**, Beast + Crawler **Manticor**, Crawler + Construct **Boltbug**. They follow the same rules: no element in the name, and the den preview shows the family before fusing. The names test now requires a family for every pair and no element word in any of them. A real fusion is checked for all 10 pairs, in both parent orders. check.sh: all green.
