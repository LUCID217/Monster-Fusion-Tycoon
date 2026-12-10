# 082: Save transfer: export, import, restore from backup

**Status:** open
**Written:** 2026-12-10 by Claude (chat). It runs as a one-off scheduled cloud session.
**Eugene's answers (10 Dec, "yes E1-E3" to plan report 100):**
- E1: tonight's chain
- E2: export as a file and a copy-paste code; import always asks first and backs up the save it replaces; an imported save gets a new device id; add the restore-from-backup button; fix the two known bad-save boot bugs
- E3: the game's new address is `monsterfusion.ebontidestudios.com` (used by brief 083, not here)

## Goal
Let a player move their whole save between browsers and addresses. This is the step before the game moves to its new address (audit 093 E4, plan batch 2). It's one-way for players' saves, so it gets its own review and release.

## Before you start
- Fetch `origin/fix/clock-guard`.
- Start only if it has review 080's report with a verdict of safe to release (nothing Critical or High). Otherwise stop: write nothing, push nothing, and end with "080 not clean; 082 not started".
- Then `git switch -c feat/save-transfer origin/fix/clock-guard`.

## Do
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
- The address move (brief 083).
- Login and cloud saves.
- Any `CONFIG` balance value.

## Rules (playbook 3a)
- Time box: about 90 minutes.
- Two strikes and stop.
- Don't start other sessions, helper agents or scheduled tasks, and don't write briefs.

## Housekeeping
- Commit, then push `feat/save-transfer` (never `main`, no PR, no merge).
- Report with the next free number (Production deploys: 0, run time). Mark this brief done.
- Its release review is scheduled separately by chat.
