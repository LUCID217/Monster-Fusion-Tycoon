# 0004: Saves never break; the lineage ledger is append-only

**Date:** 2026-07 · **Status:** Accepted

**Decision:** Any change to saved data bumps `CONFIG.save.schemaVersion` and adds a forward step in `MIGRATIONS` plus a migration test. Lineage records are never rewritten or dropped, and lineage doesn't travel in share strings.

**Why:** players lose trust instantly if a save or a family tree disappears. This is a one-way door, so it needs Eugene's sign-off.
