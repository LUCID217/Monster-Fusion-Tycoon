# 051: After the 046 release: record it, sync the kit, test the save step in the shipped build

**Status:** done (2026-12-07, report 072)
**Written:** 2026-12-07 by Claude (chat). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Brief 046 (storybook Dex, save schema 10) is live: Eugene merged PR #21 on 2026-12-07 (merge commit `d0263bc`, one production deploy) and confirmed his own phone save on the live site. Close it out properly, bring the kit up to the playbook (2026-12-07), and add the shipped-bundle save test review 070 asked for (E2).

## Do
1. **Git.** `git fetch origin`. Fast-forward local `main` to `origin/main` (`d0263bc`) without checking it out if you can (`git fetch origin main:main`); if that fails, stop and report. Create branch `chore/after-046` from `origin/main` and work there. Never push, never merge.
2. **Release report.** In `_reports/` (next free number): PR #21 merged by Eugene 2026-12-07 about 09:28 AEDT, merge commit `d0263bc`, **Production deploys: 1**; Eugene checked his own phone save on the live site and confirmed it. Run `tools/check_deploy.sh` against the live site (read-only http) and record the build id and header result. Note that the deferred items from reviews 067 and 070 are still open (list them, one line each).
3. **Rollback floor.** In `CLAUDE.md` (the sign-off list) and `NOTES.md`: after PR #21, a production rollback to PR #20 shows players a fresh game with saving off (their v10 save is kept, review 067 E6). So: never roll production back past PR #21; problems are fixed forward. Keep the existing "never before PR #20" line as history.
4. **Kit sync to the playbook (2026-12-07).** Read `Documents\Claude\_playbook\PLAYBOOK.md` (changelog entries 2026-12-06 and 2026-12-07) and `_playbook/templates/`. Bring the game's kit files in line, adapting wording to this game:
   - one Claude Code session per game folder at a time (2026-12-06);
   - a player's save never reaches a preview: reports never list "your own save on a preview" as a merge step; a save change is proved in the shipped bundle on test saves, and Eugene checks his own save on live after the merge (2026-12-07, section 9a). Put this in `REVIEW.md` and the release lines of `CLAUDE.md`;
   - one review round after fixes, then ship unless Critical or High; tiny fixes go into the next brief (2026-12-07);
   - review 070 E3: `tools/check.sh` and `tools/hook_check.sh` get an overall timeout, and `hook_check.sh` keeps its `stop_hook_active` escape. Match the templates if they have these; if they don't, add a timeout and say so in the Playbook section of the report.
   Set `Kit synced to playbook: 2026-12-07` in `CLAUDE.md`.
5. **Shipped-bundle save test (review 070 E2).** Add a test to the check that serves `dist/` over http with its service worker in control, seeds the frozen v9 fixture (`tests/fixtures/dex_v9_save.json`) and the P2 probe (`tests/fixtures/dex_v4_probe_p2.json`), boots, and compares the migrated save's Dex, `dexV9`, owed milestones and backups with what the source modules give. Start from review 070's `probe_dist.mjs` (shared notes folder, `review-070-probes/`). It must fail if `dist/` is stale against the sources (show this once in the report by building, editing a source file without rebuilding, and running it).
6. **Briefs folder.** Commit `_briefs/047-creature-cards.md` and `_briefs/IDEAS.md` as they are (both written by Claude in chat). In `_briefs/047-creature-cards.md`, change nothing; add one line at the top of `IDEAS.md`'s growth section only if it's missing: "047's stage cards wait for the Ring and growth design (brief 052)."

## Done when
The release report exists with Production deploys: 1, `CLAUDE.md` shows the new rollback line and `Kit synced to playbook: 2026-12-07`, the new shipped-bundle test passes and is shown failing on a stale `dist/`, and `bash tools/check.sh` passes.

## Out of scope
- Any game code or `CONFIG` change. The 046 follow-ups (review 067 F6–F8, the `null` creature and string-"9" save quirks, flaky `brief 039 B`) stay open.
- Editing `_playbook/` (Claude in chat does that).
- `git push`, merging, checking out `main` to work on it, any deploy or Netlify action.

## Read first
`CLAUDE.md`, `NOTES.md` (top), `REVIEW.md`, `_playbook/PLAYBOOK.md` (sections 3, 9a, 11 and the changelog), `_playbook/templates/`, `_reports/2026-12-06-070-review-briefs-048-049.md` (E2, E3, F1, F2), `tools/check.sh`, `tools/hook_check.sh`, `tools/check_deploy.sh`.

## Housekeeping
Branch `chore/after-046` (from `origin/main`). Commit; don't push. Report in `_reports/` (Done, Blocked, Needs Eugene, Playbook, production deploys: 0 for this run; the release report itself records the 1 from PR #21). Mark this brief done; update `NOTES.md` and the milestone line.
