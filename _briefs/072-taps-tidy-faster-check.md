# 072: Taps always land, tidy, faster check

**Status:** done (report 094, 2026-12-10, `feat/taps-and-ring`, not pushed)
**Written:** 2026-12-10 by Claude (chat), from audit report 093. Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.
**Eugene's answer to report 093 E1-E8 (10 Dec):** "Yes".

## Goal
Fix what players feel today and make every later brief cheaper:
- every press lands
- a second tab can't roll the save back
- the check is shorter and doesn't fail on known flakes
- the dead code and stale docs go
- Build B is recorded as live

No `CONFIG` value, balance or save-format change.

## Do
0. **Branch.**
   - `git fetch origin`, then `git switch -c feat/taps-and-ring origin/main` (main is `bccf598`, PR #24, Build B live).
   - Before switching, if the current branch is `design/store-and-ads`, push that branch to origin as a backup (it holds `docs/design/store-and-ads.md` and report 092, which aren't on GitHub). Push only; no PR.
1. **Dropped taps (093 F1, E1).**
   - In `renderActiveTab()` (`js/ui.js:46-67`, called each tick from `js/main.js:262`), skip the rebuild while a pointer is down inside the panel, the same way it already skips while a text box has focus (`js/ui.js:51`). Run the skipped rebuild on release (pointerup, pointercancel, or the pointer leaving the window).
   - Add a test: hold a press on a tab button across a tick, release, and expect the action to happen. Run it at 100, 200 and 400 ms holds.
   - Re-run the tutorial test that flaked (`tutorial: a new keeper is walked through every core action by doing it`) 8 times and report the count.
2. **Two tabs (093 F4).**
   - Listen for the `storage` event on the save key. When another tab has written the save, this tab reloads without saving first.
   - Add the audit's two-tab test: tab A open, tab B buys 2 eggs, tab A must not write its older save over B's.
   - No save-format change (the `rev` counter waits for the economy brief).
3. **Check time and flakes (093 Part 4, E7).**
   - `tests/run.mjs`: print each test's name and seconds as it finishes.
   - Mark the five long-wait picture tests (`043 F3, F4`; `043 F1c`; `054 N5`; `054 F2`; `054 N14`) as release-only. Run them only when `MFT_RELEASE=1` (for example `MFT_RELEASE=1 bash tools/check.sh`). Without the flag, the check prints one line saying they were skipped.
   - Quarantine `brief 039 B`, `043 F1a` and `043 F3, F4`: they still run (when their group runs), and a failure prints `QUARANTINED FAIL: <name>` but doesn't fail the check. List them in one place at the top of `tests/run.mjs` with the reason (reports 082, 093).
   - One hook limit that can fire. `.claude/settings.json:4` is 900 s, `tools/check.sh` is 1,500 s and `tools/hook_check.sh` is 1,800 s. Make the outer one the longest, so the inner limits can report a hang. Update the "normally 7 to 10 minutes" comment in `check.sh:12` to the measured time.
4. **Cuts 2a (093 Part 2, E6).** No behaviour change:
   - Delete the 15 one-off brief runners and the 5 unreferenced scripts in `tools/art/` listed in report 093 Part 2.
   - Delete the committed `tools/art/__pycache__/` and add `__pycache__/` to `.gitignore`.
   - Delete `DESIGN_THESIS.md`. Fold any line still true into README.
   - Delete the dead CSS (`.log-grid`, `.log-entry`, `.lname`, `.lmeta`, `.dex-unknown`), after a grep shows nothing uses them.
   - Delete the dead config keys `devkit.addCoins/addEssence/addRelics/gallerySize` and `creatures.variantThresholds`, plus `VARIANT_LABELS` and `variantOf` in `js/creature.js`.
   - Combine: `devkit.js copyText` with `ui.js:601`; the owned-creature count (`economy.js sellCreature`, `shop.js ownedCreatureCount()`, `feeding.js ownedCount()`) into one function.
   - Keep the 8 "hand-run, unsure" art scripts and everything report 093 marks KEEP. Don't touch `art.js`'s old drawing paths (that needs Cinder's own picture first; later brief).
5. **Docs diet and records (093 F8, Part 4).**
   - CLAUDE.md:
     - Cut the milestone line to about 80 words. It must say: PR #24 (`bccf598`, Build B) is live since 2026-12-10, schema 11, the rollback floor is PR #23, plus the open briefs and anything waiting on Eugene.
     - Fix `CLAUDE.md:9` and `:74-75` (art): creatures are 625 finished pictures from `js/art_creatures.js`; the vinyl library (`js/art_assets.js`) is eggs, habitats, FX and icons; the procedural SVG is the fallback.
   - `NOTES.md`: cut to open items and still-true interpretations, newest first. History stays in git and `_reports/`.
   - Correct these stale lines:
     - `GLOSSARY.md:49`, `README.md:104-105` (relics can be forged)
     - `GLOSSARY.md:52,94-95` (symbols no longer in code)
     - the README file map (add `feeding.js`, `growth.js`, `lineage.js`, `ui_lineage.js`, `ui_money.js`)
     - `README.md:29,261` (colour variants)
     - `docs/design/ring-and-growth.md:3` (builds A and B are live)
6. **Process rule in CLAUDE.md.** Add this section, word for word:
   > **Process has to earn its cost (Eugene, 10 Dec 2026).** Any process added or tightened (an extra review, a gate, a split brief, a stricter test, another report step) states where it applies, why (the real risk, with evidence) and roughly what it costs (1.5×, 3×, 5×, 10×). Eugene decides. Heavy process is for one-way risks to players (saves, money, odds, what's on their phones). Defaults: one fresh review per release, not per brief; one build brief per feature with small fixes folded in; flaky tests fixed or quarantined; Claude Code may push the working branch (never main, never merge); short reports with yes/no Needs Eugene items; a release is recorded by the release, not a later brief.

## Done when
- The new tap and two-tab tests pass, and the 8 tutorial reruns are reported.
- `bash tools/check.sh` gives `CHECK: OK` without the flag, and the report gives its time.
- `MFT_RELEASE=1 bash tools/check.sh` also passes, and the report gives its time.
- `dist/` is rebuilt and committed with the source.
- The report lists lines and files removed.

## Out of scope
- Any `CONFIG` value, balance or save-format change.
- `art.js` drawing paths and the 44 vinyl parts (later brief, after Cinder's picture).
- The art masters (`_final_art`, `_archive`).
- The Ring (brief 073).
- The economy, store, address or login work.
- `computeChild()`, `fusionOdds()`.
- Any merge, PR, deploy or Netlify action.

## Read first
- `CLAUDE.md`
- `_reports/2026-12-10-093-high-level-audit.md` (on `origin/audit/2026-12-10`: `git show origin/audit/2026-12-10:_reports/2026-12-10-093-high-level-audit.md`)
- `js/ui.js`, `js/main.js`, `js/save.js`
- `tests/run.mjs` (the runner, and the tests named above)
- `tools/check.sh`, `tools/hook_check.sh`, `.claude/settings.json`

## Housekeeping
- Branch `feat/taps-and-ring`. Commit; don't push (brief 074 pushes).
- Report in `_reports/` with the next free number on any branch (`git log --all --name-only -- _reports`; 093 is taken). Sections: Done, Blocked, Needs Eugene (yes/no with a recommendation), Playbook, Production deploys: 0.
- Mark this brief done; update `NOTES.md`.
