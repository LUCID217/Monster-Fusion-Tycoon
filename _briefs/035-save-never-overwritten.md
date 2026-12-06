# 035: A save the game can't use is never overwritten

**Status:** done (2026-12-05, report 047, commit 2b69f63)
**Written:** 2026-12-05 by Claude (chat), from Fable's review of the ets-code-review skill, verified in the code.
Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Why
- When `adoptSave` meets a save from a newer version (`js/save.js:212-213`), or a save it can't read or migrate, it copies the raw save to one `.backup` key and starts a fresh game (`startFreshKeepingBackup`, `save.js:200-205`).
- Boot then calls `saveGame()` straight away (`js/main.js:136`), and the autosave keeps going. The fresh game overwrites the player's real save under `mft_save`.
- The backup is a single key, so the next failure overwrites it too. Nothing in the game restores it.
- `GLOSSARY.md` ("Save backup") promises something different: timestamped backups `mft_save.backup.<time>`, the newest `CONFIG.save.maxBackups` kept, and **a newer-version save switches saving off instead**. `CONFIG.save.maxBackups` doesn't exist in code.
- PR #20 adds a service worker, which makes this realistic: a phone that played a newer build can open an older cached page (for example offline), see a "newer" save, and wipe the player's progress.

## Rules
- Work on `perf/art-delivery` (PR #20), as its own commit, so the fix ships with the service worker. Do not merge, and do not touch main. Never push without Eugene.
- No change to the save schema, `schemaVersion`, migrations, share strings or the lineage ledger.
- This is a save-data change (one-way door, big blast radius): Eugene reviews it before PR #20 is merged.

## Do
1. **Newer-version save: saving switches off for the session.**
   - Leave `mft_save` exactly as it is, byte for byte. Play the fresh game in memory only.
   - `saveGame()` returns false and writes nothing while saving is switched off (boot save, autosave, manual save, the dev-kit slot logic included). `wipeSave()` must not remove the key in this state either.
   - Tell the player plainly, the same way as the existing "Saving unavailable" warning (`main.js:122-128`): their progress is safe but belongs to a newer version, so reload or update to get it back. Build the text from the strings table if the game has one.
2. **Unreadable or unmigratable save: timestamped backups.**
   - Write `mft_save.backup.<time>` (as GLOSSARY says), keep the newest `CONFIG.save.maxBackups` (add the key, value 3) and delete older ones. Never overwrite an existing backup.
   - If the backup write fails (storage full), switch saving off as in step 1 instead of overwriting the only copy.
   - Only after a backup is confirmed written may the fresh game save over `mft_save`.
3. **Glossary and code agree.** Update the "Save backup" row only if the code ends up different from it, and say why in NOTES.md.
4. **Tests** (in `tests/run.mjs`, through the public load/save entry points):
   - Newer-version save: after boot, 10 ticks, an autosave and a manual save, `mft_save` is byte-identical to before; the warning is shown.
   - Unreadable save: a timestamped backup holds the original raw text; four failures in a row leave exactly 3 backups, the newest three.
   - Backup write fails: `mft_save` is unchanged and saving is off.
   - Normal and older saves still load, migrate and save as before (existing tests stay green, none weakened).
5. **Check for other writers.** Search for every `localStorage.setItem` / `storeSet` that can touch `mft_save` or its backups, and confirm each one respects step 1. List them in the report.

## Done when
- The tests above pass and `tools/check.sh` is green.
- The report in `_reports/` lists: what changed (commit hash), every writer found in step 5, and under **Needs Eugene** whether he wants a "restore from backup" button later (not built here).

## Out of scope
- A restore-from-backup screen, cloud saves, two-tab locking (note it under Ideas if you see the risk), any service-worker change, brief 034's perf work, any merge, push or production deploy.
