# 0014: Save transfer replaces the save, always asks first and always backs up

**Date:** 2026-12-11 · **Status:** Accepted (Eugene's E2, plan report 100, 10 Dec; brief 082)

**Decision:** a keeper can move their whole save between browsers and addresses: Settings → Export save (a `.json`
file and a compressed copy-paste code with a checksum), Import save (file or code) and Restore backup. An import or
a restore **replaces** the save. It:
- reads and checks the input first, through the boot loader's own tidy and migration path on a copy, and refuses,
  changing nothing, a save from a newer version, a bad checksum, a damaged code or anything that isn't a save;
- shows what it holds (creatures, coins, essence, relics, version, export date) and asks "Replace your current save?";
- backs up the current save with the brief 035 backup path before writing anything, and stops if that fails;
- is then loaded by the normal boot loader (the page reloads), so migrations run as for any stored save;
- gives an imported save a new `deviceId` (another browser is another device); a restore keeps its own.

**How it differs from share strings (ADR 0007):** a share string is public, carries one creature and is view-only: it
never changes `S`. A save transfer carries the keeper's own whole save and does change it, so it is a deliberate,
confirmed replace with a backup, never a merge or an "add this creature". ADR 0007 still holds: nothing from a share
string is ever adopted.

**Why:** the game is moving to a new address (`monsterfusion.ebontidestudios.com`), and a save in one browser's storage
can't follow it. A replace that always asks and always backs up keeps "saves never break" (ADR 0004) for a one-way
action on players' saves.

**Known limits (no server yet):** the save is the keeper's own data with a public checksum, so a hand-edited export
imports. That is no worse than editing localStorage; login and cloud saves will settle it. An import or restore can
also bring back an older save's coins and allowances (a keeper can always re-import an old export).

**Don't:** import without asking, without the backup, or by writing state directly (bypassing the boot loader); or
merge an import into the current save.
