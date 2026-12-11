# 095: Security and release review of 094 (login and cloud saves)

**Status:** done (report 115, 2026-12-11). Was open. Scheduled cloud run on Eugene's standing yes (10 Dec, playbook 3a). This is the focused security pass promised for accounts: one-way risk (players' saves and identity).

## Before you start
Fetch `origin/feat/accounts`. If `_briefs/094-accounts-cloud-saves.md` on it isn't marked done, stop: "094 not ready; nothing reviewed". Find its base in 094's report.

## Do
`ets-code-review` on `<094's base>..origin/feat/accounts`, report only; `MFT_RELEASE=1 bash tools/check.sh` at the start and end. Look hardest at: no secret anywhere in the client or the repo; row-level security really limits each user to their own row (read the SQL); the conflict choice never loses a save without a backup; a newer-schema cloud save is never overwritten; no network call from game logic; the game is byte-for-byte today's with the switch off; magic-link redirect can't be pointed elsewhere. Hunt list: saves-and-shares in full. Commit the report on `feat/accounts`, push it only.

## Rules
About 60 minutes; report only; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; no merge, PR, deploy, Netlify or Supabase action.
