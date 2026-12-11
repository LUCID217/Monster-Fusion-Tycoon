# 082: Save transfer: export, import, restore from backup

**Status:** done 2026-12-11 (report 104, `feat/save-transfer`, pushed, no PR)
**Written:** 2026-12-10 by Claude (chat), amended 2026-12-11 (starts from main after PR #27; step 0 added). It runs as a one-off scheduled cloud session.
**Eugene's answers (10 Dec, "yes E1-E3" to plan report 100):**
- E1: tonight's chain
- E2: export as a file and a copy-paste code; import always asks first and backs up the save it replaces; an imported save gets a new device id; add the restore-from-backup button; fix the two known bad-save boot bugs
- E3: the game's new address is `monsterfusion.ebontidestudios.com` (used by the address-move brief, not here)

**Eugene's answers (11 Dec), to record in NOTES in this run:** report 101 E1 yes (the hold counts device-clock hours); report 102 E4 yes, E5 yes (keep fired up at 70% and watch it), E6 no action; plan report 100 E4-E10 yes (E4 build the rotating shop; E5 Supabase + Netlify Functions + Stripe; E6 wait for the price re-model; E7 keep the single ×5 charge; E8 sound made in code; E9 close briefs 009, 015, 034; E10 one ets-site brief for the privacy page and the tracker fix). Review 080 is done (report 103, safe); PR #27 is live (merge `9b992f2`, schema 12, rollback floor still PR #26).

## Goal
Let a player move their whole save between browsers and addresses. This is the step before the game moves to its new address (audit 093 E4, plan batch 2). It's one-way for players' saves, so it gets its own review and release.

## Before you start
- Fetch `origin/feat/save-transfer` (chat cut it from `main` at `9b992f2`, after PR #27, with this amended brief and Eugene's `.claude/settings.json`) and work on it.

## Do
0. **Fix the two tests that fail under load** (report 103 F1, F2), first, in their own commit:
   - `tutorial: a new keeper is walked through every core action by doing it`: a click on a stored element handle lands after the tick redraws it ("Element is not attached to the DOM"). Use locators, or re-find the element right before each click.
   - `shipped build over http (039): offline with the worker ...`: harden whatever wait it races.
   - Done when each passes 8 of 8 run four at a time (`TEST_GREP`, 4 processes, twice). No assertion weakened.
1. **Export.**
   - Settings gets "Export save": a downloaded `.json` file, plus a copy-paste code (compressed, with a checksum so a typo is caught).
   - Both carry the whole save and its version.
2. **Import.**
   - Settings gets "Import save" (file or code).
   - Before anything changes, show what it holds: creatures, coins, essence, relics, schema version, export date. Ask "Replace your current save?".
   - On yes: back up the current save with the existing backup path (brief 035, ADR 0004), then adopt the import through the normal load and migration path (`adoptSave()` or the boot loader), and give it a new `deviceId`.
   - Refuse an import that is:
     - from a newer version (with a message)
     - corrupt, or with a bad checksum
     - not a save
   - A refused import changes nothing.
3. **Restore from backup.** Settings lists the kept backups (date, creature count) with "Restore". It asks first, and backs up the current save before restoring.
4. **Fix the two bad-save boot bugs** (plan R5; reviews 067 and 070):
   - a `null` creature entry stops the game at boot
   - a version written as a string (`"9"`) re-runs every migration

   Import makes both reachable for any player. Add tests for each.
5. **ADR 0014 "save transfer"**: how it differs from share strings (ADR 0007, view-only). A save import replaces the save, always asks first and always backs up.
6. **Tests:**
   - export, then import, round-trips a v12 save exactly (apart from `deviceId`)
   - a v99 import is refused and changes nothing
   - a corrupt code is refused
   - import backs up first
   - restore works
   - the two boot bugs are fixed
   - 390 px screenshots of the three screens

## Done when
- The tests pass, and `MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`.
- `dist/` is rebuilt.
- Say first in the report whether the save format changed (it shouldn't).

## Out of scope
- The address move (its own brief, later).
- Login and cloud saves.
- Any `CONFIG` balance value.

## Rules (playbook 3a)
- Time box: about 90 minutes.
- Two strikes and stop.
- Don't start other sessions, helper agents or scheduled tasks, and don't write briefs.

## Housekeeping
- Commit, then push `feat/save-transfer` (never `main`, no PR, no merge).
- Report with the next free number (Production deploys: 0, run time). Mark this brief done.
- In NOTES and the CLAUDE.md milestone line, record Eugene's 11 Dec answers above, close briefs 009, 015 and 034 (E9: mark them closed, "superseded"), and note `.claude/settings.json` (allow list, Eugene 11 Dec).
- Its release review (brief 084) is scheduled separately by chat.
