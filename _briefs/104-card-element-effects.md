# 104: Element effects behind the monster on every card (5 elements × 5 classes), replacing the foil

**Status:** done (report 124, 2026-12-13)
**Written:** 2026-12-13 by Claude (chat). Scheduled cloud run.
**Eugene's answers (13 Dec, in chat):** also swap Cinder (step 8) for the baby Cinderhound Tender. each card shows an element effect behind the monster, 5 elements × 5 classes = 25 looks; the effect gets stronger with rarity; **remove the foil shine** (it sits over the whole picture and reads as a rendering error, not as special); animate in the windows only, with a still frame of the same effect on list cards; class motions as below. Presentation only: no save, odds, economy or balance change.

## Before you start (gate)
- Fetch `origin/feat/list-cards` (brief 102: mini cards in the menagerie and Dex) and `origin/brief/104-card-effects`. Start only if brief 102 is marked done on `feat/list-cards` **and** its release review report there says merge yes with nothing Critical or High open. Otherwise push nothing and end with "102 not clean; 104 not started", quoting the verdict line.
- `git switch -c feat/card-effects origin/feat/list-cards`; copy this brief in from `origin/brief/104-card-effects` and commit it.
- Read `CLAUDE.md`, `REVIEW.md`, `CODING_STANDARDS.md`, `docs/design/faux-3d.md`, `js/ui_card.js`, the `CONFIG.cards` block, and brief 102's report.

## The 25 looks
**Element sets what it is** (element palette from the existing element colours):
- **Ember:** flames and rising embers.
- **Tide:** wave curls and bubbles.
- **Stone:** drifting dust and small pebbles.
- **Frost:** snowflakes and an icy shimmer.
- **Grove:** leaves and pollen in a soft meadow glow.

**Class sets how it moves:**
- **Brute:** big, roaring, rising from the bottom of the card.
- **Guardian:** a steady ring or wall around the monster.
- **Tender:** soft, slow wisps.
- **Seer:** sparks orbiting the head.
- **Trickster:** flickering, jumping around unpredictably.

So a Frost Trickster has snowflakes that blink in and out at random; an Ember Guardian has a calm ring of fire. A hybrid or mixed-element creature uses its dominant element (the same one its card colour uses) and its class.

## Do
1. **Layer:** the effect sits **behind the creature layer and in front of the card background**, inside the card frame, so it never covers the monster's face or body. Drawn in code (CSS and/or inline SVG shapes), no new picture files, no network.
2. **Build it from parts, not 25 hand-made effects:** one small set of element shapes and palettes, one set of class motion patterns, combined. All counts, sizes, speeds and opacities live in `CONFIG.cards.effects` (read by full name, no fallback defaults).
3. **Rarity scales it:** one intensity per rarity tier in `CONFIG` (common faint and slow, the top tier full and bright), applied as particle count, opacity and size. Rarity must still be clear at a glance from the effect plus the existing frame and label.
4. **Remove the foil:** delete the foil sheen rendering and its `CONFIG.cards.foil*` keys. Keep the tilt, glare and parallax in the windows, and check the glare never washes over the creature more than it does today.
5. **Where it moves:** animated in the creature window, the hatch reveal, the Dex window and the shop preview (one card on screen). On list cards (menagerie, Dex pages) show a still frame of the same effect: no animation, no timers, no per-tick work. Under `prefers-reduced-motion` the windows show the still frame too. Pause animation when the window closes or the tab is hidden.
6. **Phones:** transforms and opacity only (no layout-changing animation), a capped particle count in `CONFIG`, and the menagerie tick test from brief 102 (a tick on unchanged art makes 0 art nodes and 0 picture requests) must still pass with effects on. No listener or observer added per render.
7. **Switch:** `CONFIG.cards.effects.enabled` (true). Off gives brief 102's cards with no effect and no foil.
8. **Cinder, the tutorial guide (Eugene, 13 Dec, folded in here because it's the same card and art code):** replace the old generated Cinder (`ui_tutorial.js`, `generateCreatureArt({ id: 'cinder', ... })`, the Grok-era vinyl look) with the approved creature picture of the **baby Cinderhound Tender** (`beast_tender_baby_ember`), loaded through the normal creature art path (`creatureArtUrl` / `mountArt`, the same file the game already ships), so it's cached like any creature. Keep the 🔥 fallback if the picture can't load. Cinder's name and lines stay as they are. Test: the tutorial bubble shows that creature picture and makes no call to the old generator for Cinder; screenshot of the first tutorial step at 390 px in the report.
9. **Tests:** every element × class pair renders an effect layer behind the creature (DOM order, and the creature layer stays fully visible); rarity changes intensity; list cards have no running animation; reduced motion gives a still frame; switch off gives no effect layer; no foil element exists anywhere; the tick test. **Screenshots** in `_reports/<report>/`: a 5×5 sheet (rows elements, columns classes) of window cards at one rarity, plus one creature at every rarity tier, at 390 px wide, light and dark.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK` (about 16 minutes; Playwright and Chromium outside the repo, never in `package.json`), `dist/` rebuilt and committed, and the report says first: "Save format changed: no".

## Out of scope
Creature art, new picture files, the card frame design, odds, economy, saves, sound, the islands and habitats, perf tuning beyond step 6.

## Rules and housekeeping
About 90 minutes; past it, stop, commit what works, push and report. Two strikes and stop. No other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions. Push `feat/card-effects` only (never `main`, no PR, no merge, no deploy). Report in `_reports/` with the next free number across every branch: Done, Blocked, Needs Eugene as yes/no with a recommendation (include "does each of the 25 read as its element and class?" for Eugene's eye), Playbook, files changed with any outside the Do list flagged, run time, Production deploys: 0. Mark this brief done; update `NOTES.md` and the milestone line.
