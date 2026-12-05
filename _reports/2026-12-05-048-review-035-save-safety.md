# 048: Fresh review of brief 035 (a save the game can't use is never overwritten)
Scope: brief 035, commit `2b69f63` only (report 047 read as claims)   Branch: `perf/art-delivery` @ `c50be81`
Check: passed at start and at end (`bash tools/check.sh`, CHECK: OK)   Production deploys this run: 0
Verdict: Safe to merge with PR #20 as far as the save key goes: I found no path that writes or removes `mft_save` / `mft_dev_save` while saving is off, and mutation runs show the new tests catch each guard being removed. The worst thing is a dead end: if a broken save can't be backed up because storage is full (often full of the game's own backups), saving stays off on every reload and "Wipe save" doesn't clear it. I need a decision from you on that, and on a rollback rule for production.

## Needs Eugene   (worst first; reply "approve E1, E2")
E1 [Medium · one-way · big · Likely] Rolling production back past PR #20 after a future schema bump wipes saves. Only builds from `2b69f63` on keep a newer save safe. Current production (`origin/main` 80909e3) still backs it up to the single `mft_save.backup` key and then saves a fresh game over it, and the new code never reads that key.
   Fix: a written rule: once PR #20 is live, never roll Netlify back to a deploy before it if a later build bumped `schemaVersion`. Put it in ADR 0004 and README "Save" (no code change).   Check: `release_guard.sh` could refuse a build whose save.js lacks `saveLock` (a cheap grep).   Detail: F1
E2 [Medium · two-way · big · Confirmed] An unreadable save plus full storage leaves saving off for good. The backup is written before old backups are pruned, so a full store fails even when deleting the oldest backup would make room. Every reload then hits the same save, the backup fails again and saving stays off. "Wipe save" says "Fresh start" but removes nothing.
   Fix: (a) when the backup write throws a quota error, prune the oldest backup and try again until it fits or no backups are left; (b) when saving is off because the backup failed, let "Wipe save" discard the broken save after a second, plain confirmation, or at least stop it saying "Fresh start". Your call on (b), because it deletes the only copy.   Check: a Playwright test that fills storage, then expects a backup and saving on (a), and the Wipe behaviour you choose (b).   Detail: F2, F3
E3 [Low · two-way · small · Confirmed] Backups dated in the future (the phone's clock was once ahead) are never pruned, so the next real failure deletes the previous real backup instead. Fix: prune by write order rather than wall-clock time (for example, push a future timestamp to the end of the list).   Check: test seeding 3 future-dated backups, then 2 failures, expecting both real backups to be kept.   Detail: F4

## Done
Nothing: report only. Scratch experiments and mutation runs were done in throwaway worktrees outside the repo; no code commits.

## Blocked
Nothing.

## Still open    (known before this review)
- Restore-from-backup button: not built. Asked in report 047 Needs Eugene.
- Old single `mft_save.backup` key left alone (not counted, pruned or read). Raised in report 047. It becomes the rollback hole in E1.
- Dev kit: with saving off on the dev slot, "Reset REAL" still deletes `mft_save` (devkit.js:393). This is a different key and needs your explicit click. Raised in report 047.
- Two tabs, last writer wins. Raised in report 047 Ideas.

## Findings
### F1 [Medium] A rollback to pre-035 code overwrites a newer save  (Likely)
File: `origin/main:js/save.js:213` (`return startFreshKeepingBackup(raw, 'save from a newer version');`) and `:202` (`localStorage.setItem(saveKey() + '.backup', raw)`), then the boot `saveGame()`. New code: `js/save.js:217` (`const prefix = key + '.backup.';`) never sees the old key.
Trigger: PR #20 ships at v9. A later build bumps to v10 and players' saves migrate. A bug forces a Netlify rollback to a deploy from before PR #20. That page meets a v10 save, copies it to `mft_save.backup` and saves a fresh v9 game over `mft_save`. Rolling forward again loads the fresh game, and the real save sits in a key nothing reads. A second bad load on old code overwrites that single key too. A rollback to any build at or after `2b69f63` is safe (saving goes off). Today both production and PR #20 are v9, so a rollback right after merging is safe.
Fix: process rule (ADR 0004 + README save section): no rollback past PR #20 once a schema bump has shipped. Optional: when restore-from-backup is built, have it list the legacy `mft_save.backup` too.
Retro: ADR line; `release_guard.sh` grep that the shipped save.js contains the saving-off lock.

### F2 [Medium] Backup fails on a full store although pruning would make room  (Confirmed)
File: `js/save.js:239-244`
```
localStorage.setItem(bk, raw);
if (localStorage.getItem(bk) !== raw) return null;
const all = listBackups(key);
for (const old of all.slice(0, ...)) { if (old.key !== bk) localStorage.removeItem(old.key); }
```
Trigger (reproduced): 3 backups of about 1 MB each, an unreadable 1 MB save and storage nearly full. The boot gives `savingOffReason() === 'backup-failed'` with the 3 old backups still there. Deleting the oldest would have freed enough room. Big lineage saves (lineage.js:13 estimates about 400 KB per 1000 fusions) plus 3 backups can reach the quota.
Fix: on a quota error, remove the oldest backup (never the live key) and retry, down to zero old backups. Fail only if the new copy still doesn't fit.
Retro: test as in E2 (a).

### F3 [Medium] Saving stays off on every reload, and "Wipe save" says it worked when it didn't  (Confirmed)
File: `js/save.js:319` (`if (HAS_STORAGE && !saveLock) {`), `js/main.js:100-108` (wipe → `toast('Fresh start. Welcome back, keeper. 🌱')`), `js/main.js:31-36` (toast "Free some browser storage and reload").
Trigger (reproduced): backup writes throw. Confirming "🗑️ Wipe save" leaves `mft_save` unchanged and shows the "Fresh start" toast, and after a reload `savingOffReason()` is still `'backup-failed'`. The only storage the player can free is the game's own backups, which they can't reach in-game, or by clearing site data, which deletes everything. The `newer` lock is fine as designed (update the game). The `backup-failed` lock has no in-game exit.
Fix: see E2 (b). At minimum, while saving is off, the wipe toast should say nothing was deleted and saving is still off.
Retro: test that Wipe while saving is off shows no success toast.

### F4 [Low] Future-dated backups are never pruned  (Confirmed)
File: `js/save.js:226` (`return out.sort((a, b) => a.t - b.t);`), `:242-243`
Trigger (reproduced): 3 backups dated about 4 months ahead, then 2 unreadable loads. After the first there are 4 backups (cap 3; the new one is "oldest" and skipped). After the second, the first real backup `{"b":1,` is deleted and the 3 future ones stay. The cap holds at maxBackups+1, and the real backups are the ones lost.
Fix: when ordering, treat `t > Date.now()` as older than any real one, or rank by write order.
Retro: test as in E3.

### F5 [Low] Test 3 can pass without exercising the collision step  (Likely)
File: `tests/run.mjs:812` (`const t = Date.now(); for (let i = -2; i < 2000; i++) localStorage.setItem(...'OLD')`)
Trigger: the seeded window covers about 2 s after the init script. If boot is slower (a busy CI machine), `writeBackup` gets a free key straight away and the test still passes: the newest backup is the save and the 2 kept are OLD. Under normal timing it does catch the overwrite (mutation M4 below).
Fix: pin `Date.now` in the init script (for example, `Date.now = () => T`) so every boot-time timestamp collides, then assert the new key's time is above the seeded range.
Retro: CODING_STANDARDS line: tests that depend on wall-clock windows pin the clock.

### F6 [Low] Test 1's "autosave" is mostly a direct call, and the real-loop wait is capped  (Likely)
File: `tests/run.mjs:765` (`const autosave = save.saveGame();`), `:776` (`await page.waitForTimeout(Math.min(autosaveMs, 21000) + 500);`)
Trigger: the loop's own autosave (main.js:191-195) does fire today (10.2 s + 20.5 s waited, autosave at 20 s, 1 s ticks), but nothing asserts it ran. If `CONFIG.save.autosaveSeconds` rises above about 30, the cap means the loop never reaches it and the test still passes. Coverage is real today because every writer goes through the guarded `saveGame()`. The test also adds about 31 s to the suite.
Fix: drop the 21 s cap, or assert the loop reached its autosave (for example, spy on `saveGame` calls from the interval).
Retro: none needed beyond the fix.

### F7 [Low] Docs don't describe saving off  (Confirmed)
File: `README.md:304` ("Unknown/newer versions fall back to a fresh game instead of crashing"); `docs/adr/0004-saves-never-break.md` doesn't mention saving off or backups. GLOSSARY:56 and CODING_STANDARDS:26 do match the code.
Fix: one line in README's save section, which E1's rollback rule would also go in.

Other Low items (2), not detailed: `listBackups` accepts odd suffixes (`Number('')` is 0, hex) (save.js:222), harmless because nothing writes them; and report 047's writer table says `writeBackup` "runs only at load", but the dev kit's import also calls `loadGame()` mid-session (devkit.js:404). That only happens after `storeSet` succeeded, so never on a locked key.

### Writers check (report 047's table, verified)
Every way to write or remove the live save key, checked by grep over `js/`, `index.html` and `tools/sw.template.js`:
- `saveGame()` (save.js:177-178) refuses when `saveLock` is set. Callers: boot main.js:153, fusion resolve :188, autosave :194, visibilitychange :205, manual :96, wipe :104, ui_battle/den/menagerie/objectives/shop/tutorial, devkit :263 and :330.
- `wipeSave()` (save.js:318-319) is refused, at main.js:102 and devkit.js:387/392 (followed by a reload, which is locked again).
- `storeSet()` (save.js:156) refuses the locked key and `<key>.backup*`. Callers: devflags.js:24-25/38 (flag and slot keys), devkit.js:388/393 (the *other* slot), :403 (import into the live key, refused).
- `writeBackup()` only from `startFreshKeepingBackup`, before any lock exists.
- `storageAvailable()` writes `__mft_test__` only.
- Service worker: Cache API only, no storage (`tools/sw.template.js`).
- No other `localStorage` / `sessionStorage` / `indexedDB` use in `js/` (generated art files excluded).
The lock is per page load and the slot is fixed per load (devflags.js:15), so `saveKey()` can't move away from the locked key mid-session.

### Tests: do they catch the old code and weakened code?
Ran the 4 brief-035 tests (copied verbatim) against the parent commit and against single-line mutations of `save.js` in a throwaway worktree:
| Code | T1 newer | T2 four failures | T3 unmigratable | T4 backup fails |
|---|---|---|---|---|
| Parent `2b69f63^` | fail | fail | fail | fail |
| M1 `saveGame` ignores lock | fail | pass | pass | fail |
| M2 `wipeSave` ignores lock | fail | pass | pass | pass |
| M3 `storeSet` ignores lock | fail | pass | pass | pass |
| M4 no collision step | pass | pass | fail | pass |
| M5 pruning keeps oldest | pass | fail | fail | pass |
| M6 no read-back check | pass | pass | pass | pass |
None can pass on the old code. Every guard removal is caught by at least one test, except the read-back check (M6), which no test covers: a read-back mismatch can't happen in a normal browser, so that's acceptable. Flakiness: T1 checks the boot toast right after load (toast lives 4.2 s, ui.js:397): fine. T3's 2000-key seed is small and fast; its timing caveat is F5.

## Hunt list
- Economy loops: n/a (no economy change)
- Clock: F4 (backup ordering by wall clock); offline progress unchanged
- Odds: n/a
- Saves and shares: F1, F2, F3, F4; no writer bypasses the lock; two tabs still open (047)
- Shipped build vs tested build: tests load the source modules; the dist bundle carries the same save.js (check.sh staleness gate passed). The rollback path (F1) is unprovable by tests.
- Service worker and caching: n/a for this commit (only the build id in `dist/sw.js` changed); the worker has no storage access
- Asset delivery and re-render loop: n/a
- Ads and billing: n/a
- Platform: the new code uses nothing newer than `localStorage.key()` and `Number.isFinite`: clean
- Kit hygiene: n/a for this commit (kit synced in brief 005)

## Playbook
- **Mutation-check save guards in reviews.** Remove each guard one line at a time in a throwaway worktree and re-run only the new tests: it showed in minutes which guard each test really protects (and that one has no test). Cheap enough to be a standard review step for save and odds code.
- **Rollback is a deploy too.** Once a game ships a "newer save → saving off" guard, rolling production back past that build makes saves unsafe again. The playbook's deploy section should say so.
