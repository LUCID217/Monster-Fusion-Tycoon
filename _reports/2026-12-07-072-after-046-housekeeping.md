# 072: Brief 051: after the 046 release (record, kit sync, shipped-bundle save test)

Branch: `chore/after-046` (from `origin/main` = `d0263bc`), not pushed. Production deploys this run: **0** (the release report 071 records PR #21's 1).
Check: passed (`bash tools/check.sh`: 112 tests, `All green.`, `CHECK: OK`; `brief 039 B` passed this run; `dist/` unchanged)

## Done
1. **Git.** `git fetch origin main:main` fast-forwarded local `main` to `d0263bc` without checking it out. Branch `chore/after-046` cut from `origin/main` (upstream tracking removed, so a bare `git push` can't go to `main`).
2. **Release report:** `_reports/2026-12-07-071-release-pr21.md`. PR #21, `d0263bc`, Production deploys: 1, Eugene's own phone save confirmed on live. Live `check_deploy.sh`: `DEPLOY HEADERS: OK`, deployed build `4c9effa85e` = local `dist/`. The open items from reviews 067 and 070 are listed one line each.
3. **Rollback floor.** `CLAUDE.md` sign-off list and `NOTES.md`: never roll production back past PR #21; fix forward. The PR #20 line is kept as history.
4. **Kit sync to the playbook (2026-12-07).**
   - `CLAUDE.md` Scope: one Claude Code session per game folder at a time; a player's save never reaches a preview (save changes are proved in the shipped bundle on test saves; Eugene checks his own save on live after the merge). The release pre-flight row says the same.
   - `REVIEW.md`: the save rule, and one review round after fixes, then ship unless Critical or High; tiny fixes go into the next brief. `CLAUDE.md`'s end-of-run paragraph has the review-round rule too.
   - Review 070 E3: the templates have **no** timeout (see Playbook). Added: `tools/check.sh` reruns itself under `timeout --kill-after=30 ${CHECK_TIMEOUT_S:-1500}` (25 min; exit 124 with a plain FAIL line); `tools/hook_check.sh` wraps the check in a 30-minute `timeout` and says so when it fires. Its `stop_hook_active` escape is unchanged (piped `{"stop_hook_active": true}`: exit 0). Shown: `CHECK_TIMEOUT_S=8 bash tools/check.sh` → `FAIL: tools/check.sh hit its 8 s time limit`, exit 124, no headless browser left running.
   - `Kit synced to playbook: 2026-12-07`; the milestone line is rewritten shorter (the full history is in `NOTES.md`).
5. **Shipped-bundle save test (review 070 E2):** `shipped build over http (051)` in `tests/run.mjs`, built from review 070's `probe_dist.mjs`.
   - First it builds the sources with `--out` into a temp folder and requires `dist/`'s page, `sw.js` and `_headers` to match byte for byte (the build is deterministic).
   - Then, for the frozen v9 save, the P2 probe (v4) and an owed-step save (20 base species, old steps 3 and 8 claimed, so step 60 is owed): `dist/` over http with its service worker controlling the page, and the sources on the main test server. Storage is cleared and the save seeded before the page's script runs. Compared: version, `discovered`, `dexV9`, `milestonesOwed`, `milestonesClaimed`, relics, `dexRebuild`, and the backup (one each, byte for byte the seeded save). It also checks the seeded save is what loaded (`dexV9` holds its entries) and 0 console errors. About 7 s.
   - **Shown failing on a stale `dist/`:** built, then changed `js/save.js` without rebuilding (`oldFound >= old` → `oldFound > old` in the 9 → 10 step), then ran it:
     - as committed: `✗ … dist/monster-fusion-tycoon.html is stale: it is not what the sources build now (run node tools/build-single.mjs and commit dist/)`
     - with the byte check switched off for the demo only, the behaviour check catches it on its own: `owed20: owed differs between dist/ and the sources: dist {"discovery_60":true} source {}`
     - `js/save.js` and the test restored afterwards (`git status` clean for both).
6. **Briefs folder.** `_briefs/047-creature-cards.md` and `_briefs/IDEAS.md` committed as they were; then one line added at the top of IDEAS' growth section: "047's stage cards wait for the Ring and growth design (brief 052)."

## Blocked
Nothing.

## Needs Eugene
- E1 Push `chore/after-046` when you're happy (docs, tests and tools only: no game code, no `dist/` change, so its merge would deploy the same game). Merging it to `main` would still cost one production deploy, so it can wait and ride with the next release.
- E2 `_briefs/052-ring-and-growth-design.md` is still untracked (the brief named only 047 and IDEAS). The milestone line lists 052 as open.
- E3 `dev` is behind PR #21 (it was rebased onto the PR #20 `main`, not pushed). Rebase it before the next dev-kit work.

## Playbook
- **Check timeout (for `templates/tools/hook_check.sh` and every game's `check.sh`):** the templates have no time limit, so a hung browser or server stalls the Stop hook for ever. What worked here: `check.sh` reruns itself once under `timeout --kill-after=30 "${CHECK_TIMEOUT_S:-1500}"` (guarded by an env var, so it wraps once) and prints a plain FAIL on 124/137; `hook_check.sh` wraps the call in its own longer `timeout` and keeps the `stop_hook_active` escape first. Both fall back to no limit where `timeout` isn't installed (Git Bash has it).
- **Shipped-bundle drift test:** for a game whose build is deterministic, one test that rebuilds into a temp folder and compares bytes with the committed bundle catches a stale bundle even when the test suite is run without `check.sh`. Pair it with a behaviour comparison of anything save-related (seed before the page's script runs).
