# 027: Dev kit (in-game testing tools)

**Status:** done (2026-12-05, see report `_reports/2026-12-05-041-dev-kit.md` and `DEVKIT.md`)

**Written:** 2026-12-04 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Why:** testing 225 creatures, every stage and element, and the fusion paths by hand would take far too long. Eugene and his wife need tools to jump straight to anything.

## Ground rules
- **Off for normal players.** The kit only appears when the URL has `?dev=1` (or a stored dev flag that was set through that URL). Production on `main` must never show it: add a check.sh test that fails if the dev kit is reachable without the flag. It's fine to strip it out of production builds if that's simpler.
- **No changes to save format or game rules.** The kit only calls existing game functions, or adds clearly separated debug helpers in `js/devkit.js`.
- **Separate dev saves.** Anything the kit creates goes into a separate save slot (e.g. `mft_dev_save`), so a real save is never polluted. Add a "Switch to dev save / real save" toggle.
- Keep it simple and mobile-friendly. It's a slide-out panel with big buttons, so it can be used on a phone.

## Features
1. **Art gallery:** a grid of every creature image the game can show, filterable by body / class / element / stage / hybrid.
   - Each tile shows its status: APPROVED, PROVISIONAL or MISSING (fallback).
   - Tapping a tile shows the image large, at 64px, and on each habitat background.
   - There's a "copy code" button, so Eugene can tell chat exactly which creature is wrong.
2. **Spawn:** pick body, class, element and fusion tier (or stage), plus rarity, then add that creature to the den. Also a "spawn one of every stage" button for a chosen body and class.
3. **Fusion tester:** pick two creatures (or two body/class/element combos) and see the result without spending anything.
   - There's also a "run all pairs" table: every body × body combo for one class, with the resulting image and status. It catches hybrids that are missing or show the wrong art.
4. **Resources:** add coins, essence and relics, and set any currency to a value.
5. **Time:** fast-forward upkeep, timers and hatch times by 1h / 1 day, and pause upkeep.
6. **Progress:** unlock the whole dex, finish or reset the tutorial, set objectives done or undone, and unlock all habitats.
7. **Save tools:** reset the dev save, reset the real save (with a confirm step that says which one), export and import a save as text, and show the save version.
8. **Toggles:**
   - show/hide the TEST ART badge
   - allow provisional art on/off (dev only, not saved)
   - show creature codes under every creature in the den and menagerie
9. **Bug notes:** a "Report this" button on any screen copies the current screen, the selected creature's code and stage, and the build hash to the clipboard, ready to paste to chat.

## Tests and docs
- Tests:
  - the kit is hidden without the flag
  - spawn creates valid creatures that pass the save validator
  - dev and real saves stay separate
  - the "run all pairs" table covers every body pair
- Add a short `DEVKIT.md`: how to open it, what each button does, and how to send a bug note to chat.

## Housekeeping
Commit on `claude/project-thread-nejp24`, run check.sh green, and don't push or deploy except as brief 026 allows. Report what was built, with screenshots of the panel and the gallery, and any feature skipped and why.
