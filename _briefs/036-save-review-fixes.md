# 036: Save safety fixes from the review of brief 035

**Status:** done (2026-12-05, report 050; commits 731184d, 31425da, 21181c6, f2efa07, not pushed)
**Written:** 2026-12-05 by Claude (chat), from report 048 (review of commit `2b69f63`). Eugene approved E1, E2 and E3.
Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Rules
- Work on `perf/art-delivery` (PR #20), one commit per item. Do not merge, push, deploy or touch main.
- No change to the save schema, `schemaVersion`, migrations, share strings or the lineage ledger.
- Save-data change: Eugene reviews before PR #20 merges. Read report 048 first.

## Do
1. **E1: no rollback past PR #20 (docs only).** Add a rule to ADR 0004, the README and `CLAUDE.md`: production must never be rolled back to a deploy from before PR #20, because that code backs a newer save up to the single `mft_save.backup` key and then saves a fresh game over it. A rollback that's ever needed goes under Needs Eugene.
2. **E2: storage full.**
   - Prune old backups down to `CONFIG.save.maxBackups - 1` **before** writing the new backup, so a full store can make room. If the write still fails, saving turns off as now.
   - **Wipe save while saving is off:** first download the save being protected as a file (`mft-save-<time>.json`, the raw text exactly as stored), then ask the player to confirm, saying plainly that this deletes the only copy in the browser. Only after they confirm, remove it and start fresh with saving on. If they cancel, nothing changes. Today's "Fresh start" message that deletes nothing must go.
   - Don't let the same failure repeat silently on every reload: the message says what's wrong and points to Wipe.
3. **E3: prune by write order, not the clock.** Backups dated in the future (phone clock once ahead) must not outlive real ones. Prune by the order they were written (for example a counter in the key, or sort with future-dated keys treated as oldest), keeping the newest `maxBackups` actually written. The old untimestamped `mft_save.backup` key stays untouched and uncounted.
4. **Test gaps (Low, from report 048).**
   - The autosave wait comes from `CONFIG` (the autosave interval plus a margin), not a hard-coded 21 s.
   - The "never overwrite a backup" test forces the timestamp collision (fake clock or stubbed time) instead of relying on startup being fast.
5. **Tests for 2 and 3:** full storage with 3 old backups → oldest pruned, new backup written, fresh game saves; Wipe while saving is off → download offered with the exact raw text, cancel leaves everything unchanged, confirm deletes and turns saving on; a future-dated backup is pruned before a real one. Run each new test against the code before your fix and confirm it fails.

## Done when
- Every new test fails on the pre-fix code and passes after; `tools/check.sh` is green.
- Report in `_reports/`: commits, the before/after test results, and anything left under Needs Eugene.

## Out of scope
- Two-tab saving (separate brief after the merge), a restore-from-backup screen, brief 034's perf work, any merge, push or production deploy.
