# 094: Login and cloud saves, built behind a switch (batch 5)

**Status:** done (report 114, 2026-12-11)
**Written:** 2026-12-11 by Claude (chat). Scheduled cloud run.
**Eugene's answers:** plan report 100 E5 and sheet Q10 yes (11 Dec): Supabase login and cloud saves, Netlify Functions, one network module (report 093 E5). **11 Dec:** build everything now, refine later. Eugene hasn't created the Supabase project yet, so this ships **off** and is proved against a local fake.

## Before you start
- Fetch `origin/feat/islands`. Start only if `_briefs/092-habitat-islands.md` on it is marked done; if not, start from the furthest done branch of `feat/islands`, `feat/menus-3d`, `feat/cards`, `feat/rotating-shop` (in that order) and say which in the report.
- `git switch -c feat/accounts <that branch>`.

## Do
1. **ADR 0016 "One network module":** every call to anything outside the page goes through `js/net.js`. `fusion.js` and all game logic stay synchronous with no network (hard rule 1). The game plays the same offline and with accounts off.
2. `CONFIG.accounts.enabled = false`. Supabase URL and anon (public) key read from config; **no secret in the client** (hard rule 6). Server-only secrets live in Netlify environment variables, named in the report, never committed.
3. **Login:** email magic link (Supabase), plus "continue without an account" (the game today). Settings shows the account state.
4. **Cloud save:** the local save stays the source of truth while playing. On login: if the cloud has no save, upload; if both exist, show both (creatures, coins, last played) and ask which to keep, backing up the other locally first (brief 082's backup path). Upload on a timer and on hide, never in the tick. A save from a newer schema is never overwritten (ADR 0004).
5. **Server side:** a Supabase table with row-level security (a user can read and write only their own row), the SQL in `supabase/migrations/`, and a Netlify Function only if one is needed. Nothing is created on any real service in this run.
6. **Tests against a local fake** of the Supabase API: login, first upload, conflict choice, backup before replace, newer-schema refusal, offline play, switch off = today's game exactly.
7. **Setup notes for Eugene** in the report: what to create in Supabase (project, table, policies, auth settings, redirect URL `monsterfusion.ebontidestudios.com`), what to put in Netlify environment variables. Chat walks him through them.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`; `dist/` rebuilt; report says first whether the save format changed and how.

## Out of scope
Payments (096); creating any real account or project; turning the switch on.

## Rules and housekeeping
About 90 minutes; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions; push `feat/accounts` only; report (Production deploys: 0); mark done; NOTES and milestone line.
