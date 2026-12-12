# 102: Mini showcase cards in the menagerie and the Dex pages

**Status:** done (report 121, 2026-12-13)
**Written:** 2026-12-13 by Claude (chat). Scheduled cloud run.
**Eugene's answer:** 13 Dec 2026, in chat, after seeing the showcase cards (briefs 047, 090) live and in the W52 clips: "the cards look finished so lets add them to the dex and menagerie". Presentation only: no balance, odds, economy or save change.

## Goal
The menagerie grid and the Dex pages show each creature as a **small version of the showcase card** (frame, rarity, element colour, name), so the lists match the card the player sees in the creature window, the hatch reveal and the Dex window. Tapping one opens the same window as today.

## Before you start
- `git switch -c feat/list-cards origin/main` (`adcc746`, PR #29 live). Copy this brief in from `origin/brief/102-list-cards` and commit it.
- Read `CLAUDE.md`, `REVIEW.md`, `CODING_STANDARDS.md`, `docs/design/faux-3d.md`, ADR 0011 (art files on demand), then `js/ui_card.js` (the showcase card), `js/ui_menagerie.js`, `js/ui_collection.js` (the Dex book, `stageCardsHtml`, `showBookSpecies`: brief 090 already made small stage cards in the Dex window) and the art pool and `keepImages` in `js/ui.js`.

## Do
1. **One mini-card builder** in `ui_card.js`, reusing the showcase card's frame, rarity and element styling and the existing art node pool. No second card style.
2. **Menagerie grid:** each creature tile becomes a mini card. **Dex pages:** each found species becomes a mini card; unfound ones keep today's locked look in the same card shape.
3. **Lists stay still and cheap:** no tilt, glare or parallax in the lists (tilt stays in the windows, where one card is on screen). A rare-and-above mini card may show the foil sheen at rest, with no animation. Vertical scrolling and the Dex page swipe must work exactly as today; a tap still opens the window.
4. **The tick and re-render loop (brief 028's lesson):** the menagerie re-renders on the income tick and on tab switches. Mini cards must update in place: a tick on unchanged art makes 0 new art nodes and 0 picture requests (the existing regression test must still pass and must cover the menagerie with cards on). No new listeners or observers per render.
5. **Switch:** `CONFIG.cards.lists` (true), next to `CONFIG.cards.enabled`. Off, or with `cards.enabled` off, the lists are exactly today's tiles.
6. **Fit:** at 390 px wide the grid keeps at least today's number of creatures per row, or one fewer at most; names don't overflow (ellipsis); text through the existing strings.
7. **Tests:** a list card per creature in the menagerie and per found species on a Dex page; a tap opens the right window; switch off gives today's tiles; the tick test above; no console errors at 390×844 and 360×640. Screenshots of the menagerie and one Dex page at 390×844, cards on and off, in `_reports/<report>/`.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK` (about 16 minutes; Playwright and Chromium outside the repo, never in `package.json`), `dist/` rebuilt and committed, and the report says first: "Save format changed: no".

## Out of scope
Card art or frame redesign, the creature window and hatch reveal cards (already done), habitat rows and islands, the shop, any `CONFIG` value other than the new switch, saves, perf tuning beyond step 4 (timing work belongs to brief 034).

## Rules and housekeeping
About 90 minutes; past it, stop, commit what works, push and report. Two strikes and stop. No other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions. Push `feat/list-cards` only (never `main`, no PR, no merge, no deploy). Report in `_reports/` with the next free number across every branch (brief 101 is taking 120 today, so likely 121): Done, Blocked, Needs Eugene as yes/no with a recommendation, Playbook, files changed with any outside the Do list flagged, run time, Production deploys: 0. Mark this brief done; update `NOTES.md` and the milestone line.
