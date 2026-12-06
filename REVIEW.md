# Review checklist

Run by a **fresh** agent that did not write the code (start a new session). Its job is to find problems, not to approve. Write the report in `_reports/`, then fix only what it's asked to fix.

**Report only by default** (playbook section 5): fix something only when the review brief says so, and only with `tools/check.sh` run after the fix. Anything an open brief in `_briefs/` already covers goes under **Needs Eugene**, never fixed in the review. Use the `ets-code-review` skill.

## 1. Spec review: did it build the right thing?
- [ ] Every rule in `README.md` ("The game", save schema, share format) matches what the code does. Where they disagree, list both and don't guess which is right.
- [ ] Nothing was built that the README or a brief didn't ask for.
- [ ] Every interpretation of an unclear rule is written down in `NOTES.md`.

## 2. Standards review: did it build it right?
- [ ] Follows every rule in `CODING_STANDARDS.md` and every hard rule in `CLAUDE.md`.
- [ ] Names match `GLOSSARY.md`.
- [ ] No tuning numbers hard-coded outside `CONFIG` (logic and UI text both).
- [ ] No `Math.random()` in game logic; the den preview and the roll both use `fusionOdds()`.
- [ ] Tests test behaviour, not internals; every hard rule and balance guard is covered.
- [ ] `tools/check.sh` passes, and the dist bundle matches the source.

## 3. Merge danger
Rate the change before it's accepted:
- **Door:** two-way (easy to undo) or one-way (hard to undo: save schema, share-string format, lineage ledger, deleted data, anything deployed or public).
- **Blast radius:** small (one creature rule, one screen) or big (fusion, economy, save data, every module).

Two-way and small: fine to accept after a quick play. One-way or big: Eugene reviews before it's accepted.

**Saves (playbook section 9a, 2026-12-07):** a player's save never reaches a preview (a preview is a different site address, so it can't see the live site's storage, and Chrome on Android blocks pasted `javascript:` code). A review never lists "your own save on a preview" as a merge step. Prove a save change in the shipped bundle on test saves instead: `dist/` over http with its service worker, saves seeded before the page's script runs (the `shipped build over http (051)` test is the pattern). Eugene checks his own save on the live site straight after the merge.

**One review round after fixes** (playbook, 2026-12-07): after the fixes for a review, one more review, then ship unless it finds something Critical or High. Tiny fixes (labels, wording) go into the next brief, not a session of their own.

## 4. Retro: make next time better
For every problem found, propose one of these, in order of preference:
1. An automated check (a test in `tests/run.mjs`, a check in `tools/check.sh`). Deterministic beats instructions.
2. A new rule in `CODING_STANDARDS.md`.
3. A new term in `GLOSSARY.md`.
4. A new decision record in `docs/adr/`.
