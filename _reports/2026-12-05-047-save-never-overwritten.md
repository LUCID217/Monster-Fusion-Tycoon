# Report 047: a save the game can't use is never overwritten (brief 035)

Branch `perf/art-delivery` (PR #20), not pushed, not merged. Code commit **`2b69f63`**.

## Done
- **Newer-version save → saving off for the session** (`js/save.js`). The game plays a fresh game in memory and `mft_save` is left byte for byte. While saving is off:
  - `saveGame()` returns false and writes nothing (boot save, autosave, every UI save, tab-hidden save, manual save).
  - `wipeSave()` resets the game in memory but doesn't remove the key.
  - `storeSet()` refuses the locked key and its backups, so the dev kit's import and slot tools can't write it either.
  - No backup is made: the save is still there, and reloading a current build picks it up.
- **The keeper is told** (`js/main.js`, same pattern as "Saving unavailable"): the ⚙️ save button reads "⚠️ Saving off" and a toast says the save belongs to a newer version, is safe and untouched, and nothing here will be saved: reload or update to get it back. The manual save toast gives the same reason. The texts sit in one small `SAVING_OFF_TEXT` table at the top of `main.js` (the game has no global strings table).
- **Unreadable or unmigratable save → timestamped backup.** The raw text goes to `mft_save.backup.<Date.now()>`. If that key exists, the time steps up until a free key is found, so an existing backup is never overwritten. The backup is read back and compared before anything else happens. Then backups are pruned to the newest `CONFIG.save.maxBackups` (new key, value 3). Only after that does the fresh game save over `mft_save`. The keeper gets a toast that the old save couldn't be read and a copy is kept.
- **Backup write fails (storage full)** → saving switches off as above (reason `backup-failed`, its own toast: free some storage and reload). Older backups aren't pruned in this case.
- **Glossary:** the "Save backup" row already matches the code. Unchanged.
- **Tests** (`tests/run.mjs`, 4 new, through the real boot):
  1. A newer save stays byte-identical through boot, 10 real ticks, a real 20 s autosave, a manual save click, a tab-hidden save, `wipeSave()`, `storeSet()` writes and deletes, and a reload. The warning and the "Saving off" button show, and no backup is made.
  2. Four unreadable saves in a row: the first backup holds the original raw text, and after four there are exactly 3, the newest three, with distinct timestamps. Saving is on after a confirmed backup.
  3. An unmigratable save (v0) is backed up, and backups already sitting on the current timestamps are never overwritten.
  4. Backup writes throw a quota error: `mft_save` is unchanged, no backups, saving off, and the keeper is told.
  - The existing N6 bad-save tests and the migration tests are unchanged and green.
- `bash tools/check.sh`: **CHECK: OK**, all green. `dist/` rebuilt and committed with the change. No schema, migration, share-string or lineage change.

Production deploys this run: **none**.

## Writers found (step 5)
Every path that can write `mft_save`, `mft_dev_save` or their backups:

| Writer | Where | Respects saving-off? |
|---|---|---|
| `saveGame()` | `save.js`; called by boot (`main.js`), the tick loop (fusion resolve + autosave), tab hidden, the manual save button, Start over, `ui_battle`, `ui_den`, `ui_menagerie`, `ui_objectives`, `ui_shop`, `ui_tutorial`, dev kit `refreshGame` and slot switch | Yes, returns false |
| `wipeSave()` → `localStorage.removeItem` | `save.js`; Start over (`main.js`), dev kit reset DEV/REAL when that slot is live | Yes, the key stays |
| `storeSet()` | `save.js`; dev kit import (`storeSet(saveKey(), raw)`), reset the *other* slot (`storeSet(D.saveKey / CONFIG.save.key, null)`), dev flags (`mft_dev`, `mft_dev_slot`) | Yes, refuses the locked key and its backups. Other keys still work. |
| `writeBackup()` → `setItem` / `removeItem` on `<key>.backup.*` | `save.js`, only from `startFreshKeepingBackup` | Runs only at load, before any lock |
| `storageAvailable()` | `save.js`, writes `__mft_test__` only | Not a save key |
| Service worker | `tools/sw.template.js` / `dist/sw.js` | No storage access |

Nothing else in `js/`, `index.html` or the service worker calls `localStorage` directly.

## Blocked
Nothing.

## Needs Eugene
- **Review before PR #20 merges** (the brief calls this a one-way-door save change).
- **Restore from backup:** do you want a "restore from backup" button later? Not built here. Today the backups can only be recovered by hand (dev tools, or the dev kit's import pasting the backup text).
- **Old single backup key:** players hit by the old code may have one `mft_save.backup` (no timestamp). It's left alone: not counted, not pruned, not deleted. Say if you want it folded into the new scheme.
- **Dev kit edge:** with saving off on the dev slot, the dev kit can still reset the *real* save (a different key, only by your explicit click). The locked key itself is never touched.

## Ideas
- **Two tabs:** two tabs of the game both autosave to `mft_save`, and the last writer wins, so progress made in one tab can be lost. A newer build in one tab and an older one in another also bounce the save. A tab lock (BroadcastChannel or a `storage` event check) would fix it. Not in scope.

## Playbook
- Save-safety tests are most useful when they drive the **real boot and the real timers** (a 20 s autosave wait), not just the loader. A loader-only test would have missed the boot `saveGame()` that caused the original bug. CODING_STANDARDS already says this; it's worth keeping in the playbook's version too.
