# 0004: Saves never break; the lineage ledger is append-only

**Date:** 2026-07 · **Status:** Accepted

**Decision:** Any change to saved data bumps `CONFIG.save.schemaVersion` and adds a forward step in `MIGRATIONS` plus a migration test. Lineage records are never rewritten or dropped, and lineage doesn't travel in share strings.

**Why:** players lose trust instantly if a save or a family tree disappears. This is a one-way door, so it needs Eugene's sign-off.

**Addendum (2026-12-05, brief 036): no production rollback past PR #20.** Production must never be rolled back to a Netlify deploy from before PR #20 (brief 035, commit `2b69f63`). That older code meets a save from a newer version, copies it to the single `mft_save.backup` key and then saves a fresh game over `mft_save`; the newer code never reads that key, so the save is lost to the player. From PR #20 on, a save the page can't use switches saving off instead. A rollback that is ever needed goes under Needs Eugene first.
