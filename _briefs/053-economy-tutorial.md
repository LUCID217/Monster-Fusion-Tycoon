# 053: Explain coins, essence and relics to players

**Status:** done (report 074, 2026-12-07)
**Written:** 2026-12-07 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED (the overnight queue prompt counts).

## Goal
Eugene (notes, 2026-12-07): "Add or create a tutorial that makes the economics of coins, essence and relics clear to players." Today a new player isn't told what each currency is for. Make it clear in a short, friendly way that fits Cinder's existing tutorial style. Two-way and display-led: no balance change.

## Do
1. Work out from the code (cite `file:line` in the report) every way each currency is **earned** and **spent** today: coins, essence, relics.
2. Add a **"How money works"** section to the Help screen (`js/ui_help.js`): one short card per currency with its icon, how you get it, what it's for, and one tip. Numbers shown in the text come from `CONFIG` (no hard-coded numbers).
3. Add a **one-time hint** the first time a player gets each currency they haven't seen explained yet (most players: essence after the first discovery, relics after the first milestone claim). A small toast or Cinder bubble in the existing tutorial style, with a "More" link to the Help section. It shows once per currency and never during Cinder's main tutorial steps.
4. Seen-flags: store them the way brief 048 stored `milestonesOwed` (a default in `freshState()`, filled in on load) so **no save schema bump** is needed. If that isn't possible without a schema bump, stop and put it under Needs Eugene instead of bumping.
5. Tests through public entry points: each hint shows once, not during the main tutorial, not again after reload; Help shows all three cards; numbers in the text match `CONFIG`.
6. Screenshots at 390px wide of the Help section and each hint, in the report folder.

## Done when
The tests above pass, the screenshots are in the report folder, no `CONFIG` balance value changed, the save schema is still 10, and `bash tools/check.sh` passes.

## Out of scope
- Balance or price changes; new currencies; the Ring and growth design (brief 052) and anything it proposes (XP, energy).
- Changing Cinder's existing tutorial steps.
- No push, no PR, no deploy.

## Read first
`CLAUDE.md`, `GLOSSARY.md`, `README.md` (economy), `js/ui_help.js`, `js/ui_tutorial.js`, `js/economy.js`, `js/shop.js`, `js/objectives.js`, `js/fusion.js` (`registerDiscovery`), `js/state.js`, the brief 048 step 4 change in `js/save.js` (default-filled fields).

## Housekeeping
Branch `chore/after-046` (continue on it). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the milestone line.
