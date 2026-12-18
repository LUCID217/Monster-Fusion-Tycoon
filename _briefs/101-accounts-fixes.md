# 101: Accounts fix build: PKCE sign-in, Dex escaping, false "which save?", racy test

**Status:** done 2026-12-12 (report 120)
**Written:** 2026-12-13 by Claude (chat). Scheduled cloud run.
**Eugene's answer:** 13 Dec 2026, in chat: "MFT-115 E1 Yes" on the morning report's recommendation: one fix build with 115 E1, E2, E3 and the Dex escaping from 113 E3, then payments (096) and its review (097). Logins stay **off**; nothing goes live in this brief. 115 E4 (real throwaway Supabase project) is not answered yet and is not part of this brief.

## Before you start
- Fetch `origin/feat/accounts` (this brief is committed on it, on top of review 095's report 115 at `cc1e6d8`) and work on that branch.
- Read `CLAUDE.md`, `REVIEW.md`, `docs/adr/0017-one-network-module.md` (and ADR 0014 on imports), `_reports/2026-12-11-115-review-094.md` (F1-F6) and `_reports/2026-12-11-113-review-093.md` (E3, F3).

## Do
1. **F1, PKCE (115 E1, High).** In `requestSignIn` make a random verifier, keep it pending under `mft_account`, and send `code_challenge` + `code_challenge_method=s256` to `/auth/v1/otp` (`js/net.js`). On return, take only `?code=…` and swap it at `/auth/v1/token?grant_type=pkce` with `auth_code` + `code_verifier`; clear the pending verifier after one use. **Refuse any `#access_token=…` fragment** (`js/accounts.js:263-277`) and strip it from the address. Add the ADR 0017 "Don't" line: never accept a session this browser didn't start. Test: a link carrying another account's tokens signs nothing in and sends no request; a `?code=` with no pending verifier does nothing; a verifier works once.
2. **113 E3, Dex escaping (Medium, was already live).** `esc()` the rarity in both places in `js/ui_collection.js` (Dex window and the Dex card's "Best:" line). Test: load a save with markup in every string field of `discovered` and `creatures`, open every tab and window, and find no injected element.
3. **F2, false "which save?" (115 E2).** Store `rec.pendingStamp = row.stamp` before sending; in `uploadNow` (on `[]`) and in `signedIn`, if the cloud row's stamp equals `pendingStamp`, adopt it as `rec.stamp` and carry on. Keep `{ userId, stamp }` across sign-out so the same account on the same browser isn't asked. Fake gains a "commit then drop the answer" switch; test: PATCH applied, answer dropped, reload → no choice.
4. **F3, racy test (115 E3).** `tests/run.mjs:8385`: `await A.page.waitForSelector('#acct-conflict', { state: 'hidden', timeout: 3000 })` instead of checking at once. Run it alone 5 times; all must pass. Don't quarantine it.
5. **Folded small items (two-way, small; don't let them hold up 1-4):** F5, sign out on a refresh only for 400/401 with `invalid_grant` or `refresh_token_not_found`, anything else is offline. F6, add `.env*` and `supabase/.temp/` to `.gitignore`. F4, in the migration SQL file only (nothing is applied anywhere): `revoke all on public.cloud_saves from anon, authenticated;` before the grant, and `set search_path = ''` with `public.`-qualified names on the trigger function. Leave the 4 MB cap alone (it waits for a measured save size).

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK` at the end (it takes about 16 minutes; Playwright and Chromium installed outside the repo, never added to `package.json`), `dist/` rebuilt and committed, and each new test fails when its fix is reverted in a scratch copy (paste the before/after in the report). The report says first whether the save format changed (it shouldn't: `mft_account` is outside the game save; if the game save changes, bump the schema with a migration and a test).

## Out of scope
Switching logins on; any real Supabase or Stripe project, key or URL; the 115 E4 switch-on proof; payments (096); `CONFIG` values; any other game change.

## Rules and housekeeping
About 90 minutes; past it, stop, commit what works, push and report. Two strikes and stop. No other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions. Push `feat/accounts` only (never `main`, no PR, no merge, no deploy, no Netlify, Supabase or Stripe action). Report `_reports/2026-12-13-120-brief-101.md` (next free number across every branch; 120 if nothing newer): Done, Blocked, Needs Eugene as yes/no with a recommendation, Playbook, files changed with any outside the Do list flagged, run time, Production deploys: 0, and a line **"115 F1 fixed: yes/no"** and **"Check: OK/failed"** near the top (brief 096's start gate reads them). Mark this brief done; update `NOTES.md` and the milestone line.
