# 007: Old review cleanup (fresh review N3, N4, N7, N8)

**Status:** done 29 Nov 2026 (report 013, branch `chore/review-cleanup`). N7 answers still with Eugene.

Approved by Eugene in the project chat on 29 Nov 2026 ("Yes please").

## Goal
Close the open items from `_reports/2026-11-28-001-fresh-review.md` without changing how the game plays.

- **N3:** move balance numbers that still live outside `CONFIG` into `config.js` (hard rule 3).
- **N4:** make README.md say what the code does wherever the two disagree.
- **N7:** list the rule interpretations in NOTES.md plainly so Eugene can confirm or change each one. Don't decide them.
- **N8:** fill the open test gaps (390px checks on modals, lineage tree, den preview; radiant egg unlock at exactly 15 fusions; rare+ in a meadow).

## Done means
- Pure refactor: same seeds give the same creatures, fusions, traits and text (checked with a before/after fingerprint).
- No save schema change.
- `tools/check.sh` green, with new tests for N3 (a static scan) and N8.
- Report in `_reports/`, NOTES.md updated, PR open for Eugene.

## Out of scope
- Any balance change, including any N4 or N7 answer that would change behaviour. Those come after Eugene decides.
