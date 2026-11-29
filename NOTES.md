# NOTES: Monster Fusion Tycoon

The living state of the project. `README.md` is the design reference; this file is what the last run did and what's outstanding. Each run updates it.

## Next up
- Brief 006 (`_briefs/006-sparring-ring.md`): Sparring Ring battle mode (1v1 auto-battle with special taps, 4 moves from element + class, energy bar; battlers stop earning; moves show on cards). Parked by Eugene for another day; rewards still to decide. Barcode-scanner monsters still wanted, needs its own brief.
- Hybrid classes (parked with the secret recipes). Ads idea discussed (rewarded ads for eggs/fusions, needs an ADR to relax the no-network rule), not started.

## State (2026-11-29, branch `feature/sparring-ring`, PR open)
- Brief 006 done: Sparring Ring (🥊 Ring tab). 1v1 auto-battles vs seeded rivals, tap specials, 20 moves (element + class), energy, element matchups, traits as ring passives, paid wins capped at 5/day, losing free, fighter earns nothing while it fights, moves on the creature detail view. Save schema v8. ADR 0009. Report 012.

## State (2026-11-28, branch `art/beast-class-designs`, PR open)
- Brief 005 done: 25 body × class designs replace the class gear; two-tone legendary/mythic fusions (accent = other parent's element, markings layer); save schema v7. Report 011.

## State (2026-11-28, branch `fix/tour-hatch`, PR open)
- Replay tour no longer strands an unhatched egg: hatch step shows whenever an egg waits; Cinder steps aside otherwise. Report 010.

## State (2026-11-28, branch `fix/tutorial-follow`, PR open)
- Tutorial: "Follow me →" on screen changes, auto-return to Cinder's screen, no double-tap zoom. Report 009.

## State (2026-11-28, branch `feature/cinder-tutorial`, PR open)
- Cinder's first-run tutorial, tap-to-hatch eggs, 500 starting coins + 800 farewell gift, save schema v6. Report 008.

## State (2026-11-28, branch `ui/build-habitat-visible`, PR open)
- Bottom of every tab was hidden behind the tab bar on phones (hid "Build a new habitat"). Fixed + build box moved above the reserve pen. Report 007.

## State (2026-11-28, branch `ui/reveal-flash`, PR open)
- Fusion reveal card no longer flashes every tick; pops 3 times then stays still (`CONFIG.ui`). Report 006.

## State (2026-11-28, branch `art/class-traits`, PR open)
- Worn head gear replaced by grown class traits (horns, crest, sprout, third eye, antennae) + greyscale props, all recoloured per element; Trickster has no prop. Report 004. Rebased on the bright theme. Waiting on Eugene's merge.

## State (2026-11-28, bright theme merged)
- Light candy-pastel UI theme replaced the dark one (report 005, PR #5).

## State (2026-11-28, merged and live)
- On `main` and live at https://monster-fusion-0125bf.netlify.app. Netlify is linked to this repo: every merge to `main` deploys `dist/` automatically (`netlify.toml`).
- Done today (briefs 002–004): mobile UI revamp, real vinyl-toy art (`assets/` → `js/art_assets.js`, ADR 0006), review fixes N1 (sell floor + mercy counts pending fusion, ADR 0008), N2 (rarity odds from `fusionOdds()`), N5 (imports view-only, ADR 0007), N6 (bad saves start fresh with timestamped backups; newer-version saves never overwritten).
- `tools/check.sh`: 23 test groups green.
- ETS site (`LUCID217/ets-site`) lists Monster Fusion as live with Play now.

## State (2026-11-27)
- 5/5/5 restructure done, save schema v5 with v4→v5 migration, lineage ledger, shop, objectives, share strings (MFT2, MFT1 legacy import).
- `node tests/run.mjs`: 9 groups green (smoke, fusion rules, migration, share strings, balance guards, static hard-rule scan, sealed fusion across reload, 60-fusion playtest, dist over file://).
- Agent kit added: `GLOSSARY.md`, `CODING_STANDARDS.md`, `REVIEW.md`, `docs/adr/`, `_briefs/`, `_reports/`, `tools/check.sh`, `.claude/settings.json`.

## Open questions
- Moved out of the Solar Surfer repo into `LUCID217/Monster-Fusion-Tycoon` on 28 Nov 2026, history kept. Open this repo's folder in Claude Code so `.claude/settings.json` applies.

## Review
- 2026-11-28, report 002 (`_reports/2026-11-28-002-ui-revamp.md`): mobile UI revamp (bottom nav, welcome, creatures-first habitats, A+B den, per-element 5×5 dex). UI only. Its element-egg note was wrong and is corrected in report 003.
- 2026-11-28, brief 001 (`_reports/2026-11-28-001-fresh-review.md`). Fixed: glossary identifiers (`cls`, Exotic = rare+, `generationOf()`), double save on the Save button, share.js/ui_den.js/ui_help.js now read CONFIG, stale comments. Added tests for legendary+ burdens, a static hard-rule scan and a sealed fusion across a reload. check.sh now fails on a stale committed bundle.
- Fixed 2026-11-28 (report 003, fresh-reviewed): N1, N2, N5, N6, plus the share-link-over-welcome bug the reviewer found. Still waiting on Eugene: N3 tuning numbers outside CONFIG, N4 README vs code (trait counts, mutation on same-element pairs), N7 interpretations below, N8 remaining test gaps.

## Interpretations
(Rules the README left unclear, and how the code reads them. Recorded by review 001; Eugene to confirm.)
- New creatures (eggs, radiant eggs, starters) are seeded by `freshSeed()` (Date.now ^ Math.random), so only fusion is sealed. The UI saves straight after each purchase.
- `baseMutationChance` (and the Trickster bonus) applies to every pairing, including same-element pairs. README only mentions mutation for overcomes pairs.
- Body type with rarity and tier fully tied: 50/50 coin flip.
- Seer egg luck counts only Seers placed in a habitat (not the reserve pen).
- Uncommon and rare creatures roll one boon (`CONFIG.traits.countsByRarity`); README says traits are epic+.
- Element-guaranteed eggs cost +50% (`CONFIG.shop.elementEggSurcharge`), confirmed by Eugene 28 Nov.
- Imports are view-only (no adopt), decided by Eugene 28 Nov.
- Two-tone: when the child's element mutated away from both parents, parent A's element is the accent (brief 005 only covered the matching case).

## Known bugs

## Process notes
- 28 Nov broke "one task per session" (revamp, art, fixes and deploy in one session) and briefs were backfilled afterwards. Next time: write the brief in `_briefs/` before starting.
- For art changes, use the `mft-art-pipeline` skill and look at gear placement on all 25 body × class combos.
- Open for Eugene's eye: creature outlines come out as dark element tones, not true plum #2A2238 (review L4); gear sizes in `GEAR_LAYOUT` are a first pass.

## Ideas
- Sparring Ring follow-ups (not scheduled): team battles (2v2/3v3, "feeds" ally effects), a rival ladder, the barcode-scanner hatch (own brief).
- Barcode-scan creature hatching paired with NFC sticker collectibles (brand/affiliate play). Not scheduled.
- Hidden secret recipes after the 125 base species (shown as ??? dex slots).
- A reusable creature-spec skill: draft art-pipeline skill proposed 28 Nov; refine after speccing one creature together.
