# Report 008: Cinder's tutorial, tap-to-hatch, starting coins (2026-11-28)

## Why
Danni (first-time player): confusing and hard to navigate; the first couple of minutes felt thin on coins. Eugene asked for a ~90 s guided tour by a fire beast that spells out every action the player has to do.

## Done
- **Cinder's tutorial** (`js/ui_tutorial.js`): an Ember Beast (game art, no gear) in a speech bubble, 22 steps: hello, what to expect, Collect, Den, Shop, buy an egg (first free), hatch it, Auto-place, pick two parents, Fuse (first free, 5 s), the reveal, place the newborn (Meadows charge no upkeep), build a habitat, the ⚙️ gear, goodbye, then the "almost forgot!" 800-coin gift. Each action step spotlights the real button and waits for the tap; other taps are blocked (the bubble nudges). Skip button pays the gift too. Progress saves, so a reload resumes. ⚙️ → "Tour with Cinder" replays it as a relaxed tour (Next everywhere, no rewards repeated). Replaces the old 3-step welcome pop-up.
- **Tap-to-hatch** (`js/ui_hatch.js`): every egg (mystery, element, radiant) opens a wobbling egg; 3 taps crack it and reveal the creature. Presentation only: the creature is decided at purchase, closing early loses nothing.
- **Coins**: `startingCoins` 250 → 500; `CONFIG.tutorial.farewellGiftCoins` 800 (once per save). A full tour ends at ~900 coins with 2 habitats and positive income.
- **Save schema v6**: `S.tutorial`. Migration marks existing saves done with every new-player reward used, so existing keepers see no change.
- **Auto-place** now places the rarest reserve creatures first (they cost upkeep even in reserve). Found because the tutorial's fusion can make a rare.
- README updated (first run, CONFIG.tutorial/ui, schema v6).

## Tested
`tools/check.sh` green. New tests: the full tour played by tapping (blocked tap, free egg, 3-tap hatch, free fusion, build, gift paid once, no tutorial after reload, replay pays nothing), skip, and the v6 migration (old keepers: no tutorial, no gift). Screenshot of every step: `_reports/2026-11-28-008-cinder-tutorial.png`.

## Needs Eugene
- Play it fresh on a phone (or ⚙️ → Start over). Check Cinder's lines and pacing (~90 s).
- Signed off in chat: schema bump, starting coins 500, 800 gift.
