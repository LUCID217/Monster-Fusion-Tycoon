# Dev kit

In-game testing tools (brief 027). Use them to jump straight to any creature, stage, element or fusion instead of playing there.

## Opening it
- Add `?dev=1` to the game's address, for example `https://deploy-preview-<PR>--<game-site>.netlify.app/?dev=1` (a deploy preview of the game's Netlify site; release builds have the kit off).
- Two round buttons appear on the right, above the tab bar:
  - **🛠️** opens the kit.
  - **🐞** is "Report this".
- The phone remembers the kit for that address, so plain links keep it.
- To turn it off, open the address with `?dev=0`.
- **Release builds:** the kit exists only while `DEV_KIT_BUILD = true` in `js/config.js`. `check.sh` fails on `main` while it's true, so a release never carries the kit.

## Two saves
- **Dev save:** while the kit is on, the game plays a separate **dev save** (`mft_dev_save`), and your real save (`mft_save`) isn't touched.
- **Which one is live:** the panel's top line says which save is live. **Switch to real save / dev save** swaps them, and the page reloads.
- **On the real save:** the buttons that change the game (spawn, resources, time, progress) are greyed out. The gallery, the fusion tester, the toggles, export and the bug note still work.

## What each part does
- **🖼️ Art gallery:** every image the game can show, 625 in all:
  - 375 body × class × stage × element
  - 250 hybrid pair × class × element

  Codes show `pouncer` where the game's internal key is `wyrm` (ADR 0010), as in the art files (brief 029).

  Filter by body, class, element, stage ("hybrid" is a stage here) or status. Each tile says APPROVED, PROVISIONAL or MISSING. Tap a tile to see:
  - the image large and at 64px
  - the image on all six habitat backgrounds
  - **Copy code**, for chat
- **🥚 Spawn:** pick body, class, element, tier and rarity.
  - The tier list shows which stage each tier draws.
  - **Fused with** (optional) makes it a hybrid of two bodies, so it draws the hybrid art.
  - **Spawn it** adds one creature to the reserve pen. **One of every stage** adds a baby, a kid and a teen.
- **🧬 Fusion tester:** pick two parents from your den, or build them with the dropdowns.
  - **Fuse (preview)** shows the child, the body and element odds, and which image it draws. Nothing is spent or used up; it rolls the same seed a real fusion would right now.
  - **Run all pairs:** pick a class and an element. It fuses every body × body combo and shows a 5 × 5 table of the result images. A red MISSING cell means that hybrid has no image, so the child draws a fallback. Tap a cell to see its image.
- **💰 Resources:** + buttons for coins, essence and relics, or type a number and press **Set**.
- **⏩ Time:**
  - **+1 hour / +1 day** run the economy (earnings and upkeep) and the fusion timer forward.
  - **+1 day** also gives a fresh set of dailies and resets today's paid Ring wins. The dailies are still seeded by today's real date, so they're the same three, unclaimed again.
  - Eggs hatch instantly, so there's no hatch timer to skip.
  - **Pause upkeep:** stops coins draining while revenue still comes in. It lasts for this visit only.
- **🏁 Progress:**
  - Unlock the whole dex (all 375 species, hybrids included).
  - Add one habitat of each missing biome.
  - Finish or reset the tutorial.
  - Mark dailies done or not done.
  - Clear milestone claims.
- **💾 Save tools:**
  - The save version, slot and build id.
  - Reset the DEV save, or reset the REAL save. Each has a confirm step that names it.
  - **Export** puts the live save in the text box and copies it. **Import** loads pasted save text into the live slot, after a confirm.
- **🎚️ Toggles** (this visit only, not saved):
  - Show or hide the TEST ART badge.
  - Allow provisional art.
  - Show each creature's image code under every card.

## Sending a bug note to chat
1. Open the creature that looks wrong. Its detail view must have been opened, so its code is included.
2. Tap **🐞**.
3. Type what's wrong on the last line and tap **Copy**. If copying is blocked, select the text and copy it by hand.
4. Paste it into the Monster Fusion chat.

The note gives:
- the build id
- the save version and slot
- the screen
- the creature's name, rarity, tier, stage and id
- the image code it should draw, and the image it actually draws (with its status)
- whether provisional art is on
- the page address
