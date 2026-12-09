# Reports

One file per run: `YYYY-MM-DD-NNN-short-name.md` (matching the brief). Eugene reads these in the morning, so keep each one short:

1. **Done:** what changed, with the commit hash.
2. **Blocked:** anything that failed twice, and why.
3. **Needs Eugene:** decisions only he can make (one-way doors, big blast radius, anything to publish, send, spend or delete).
4. **Playbook:** a better way of working that other games would benefit from: what changed, why, and which files (playbook section 11). Write "none" if there's nothing. Never edit `_playbook/` from here.

List any Netlify production deploy the run caused (each merge to `main` is one, 15 credits from the shared pool). Normally the answer is none.

`NOTES.md` stays the project's living state (what's built, interpretations, balance, known bugs). Update it as well, but the report is what Eugene reads first.

**Number 080 is used twice:** `2026-12-08-080-brief-058` (this branch and `main`) and `2026-12-08-080-brief-060` (on `tools/clip-pipeline`). Both stay as they are; when the branches meet, refer to them by brief number.
