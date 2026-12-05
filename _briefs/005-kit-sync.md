# 005: Kit sync to the playbook

**Status:** done (2026-12-05, see report `_reports/2026-12-05-046-kit-sync.md`). Synced to the 2026-12-05 changelog entry, not only 2026-11-29 (Eugene, in chat).

**Goal:** bring this game's kit up to `_playbook/` (all changelog entries dated 2026-11-29).
- Replace `tools/hook_check.sh` with `_playbook/templates/tools/hook_check.sh` (adds the `stop_hook_active` escape, so a failing check can't loop the agent forever).
- `CLAUDE.md`: add the playbook-sync rule (template rule 9), "Medium effort by default", and `Kit synced to playbook: <date>` in the milestone/status text.
- Reports gain a **Playbook** heading (`_reports/README.md`).
- Copy `_playbook/templates/.gitattributes` into the repo, then `git add --renormalize .` and commit it on its own (LF line endings whatever the editor).
- `tools/check.sh`: start by checking for `node` and stop with "Node not found: install Node LTS from nodejs.org" (playbook section 10 step 1).
- **Netlify credits (playbook rule 12, section 9a):** copy the new sentence from `_playbook/templates/CLAUDE.md` rule 6 into this `CLAUDE.md`. `netlify.toml` deploys every merge to `main` to production (15 credits each, shared pool), so add: work on a branch, merge to `main` only for a release Eugene has approved. Reports list any production deploy.
- Compare `CODING_STANDARDS.md` with playbook section 6; add any rule missing here (e.g. check plugin/API calls against pinned type definitions; touch, mouse and keyboard).

**Done when:** the files match; `bash tools/check.sh` passes.

**Out of scope:** any change to `js/`, `css/`, `assets/`, `dist/` or `netlify.toml`. Never push or merge to `main`.
