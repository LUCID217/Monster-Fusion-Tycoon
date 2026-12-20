STATUS: done

# Studio store (21 Dec 2026)

## What a player can now do
- Nothing new on the live game (switches off). On the test preview a signed-in player can buy from the one studio store (Stripe test mode), paid for through ebontidestudios.com, not the game's own site.
- Every ETS game can plug into the same store with one catalogue file and one allow-list entry (ets-site `docs/store.md`).

## Branches, commits, PRs
- **ets-site** `store/studio-store` (from main `d269872`): `1bad9d4`. Draft PR #23 "Studio store (test mode; hold for review)": https://github.com/LUCID217/ets-site/pull/23. The preview built (Netlify status: success).
  - `netlify/functions/{store,create-checkout,stripe-webhook}.mjs` → logic in `netlify/store/core.mjs`, `live_deps.mjs`, `config.mjs` (test/live blocks), `catalogues.mjs`, `games/mft.mjs`.
  - `supabase/migrations/`: MFT's two files (unchanged, diff-checked) plus `20261221000000_studio_store.sql` (adds `game` to purchases, grants and cloud_saves; cloud_saves key becomes (user_id, game); guard trigger refuses a game change; RLS and revokes restated; the security check query is in a comment). Not applied.
  - `docs/store.md`, with a "Before live money" list. One README line.
- **MFT** `mft/studio-store` (from `981a450`, pushed, no PR, switches OFF, safe to merge into launch): `94096d2`, `2f7826a`, then the scan fix and NOTES/milestone. MFT no longer has `netlify/`, `supabase/` or functions config. `CONFIG.store` (`game`, `testBase`, `liveBase`, `liveHost`); `net.js` picks the address by host (none on portals or unknown hosts); every call is `?game=mft`; checkout sends an attempt id (one retry with the same id); cloud-save rows carry `game`; no "GST included" (store and design doc); ADR 0019; page tests route to `tests/studio_store/` (a copy of ets-site's server code for tests only).
- **MFT** `mft/studio-store-test` = the above + one commit (accounts and store on, test mode, `testBase` = ets-site preview 23, dist rebuilt). Draft PR #35 "DO NOT MERGE: studio store test preview": https://github.com/LUCID217/Monster-Fusion-Tycoon/pull/35. Preview: https://deploy-preview-35--monsterfusion-ets.netlify.app (already covered by the allow-list pattern).

## Behaviour (as briefed)
- Game check (only `mft`), then origin check: allow-list only, no `*`, refused origins get 403 and no CORS headers. Preflight is handled. The webhook gets no CORS.
- Return address = the caller's allow-listed origin + `/`. Nothing from the client is used, and a preview is never sent back to production.
- Mode comes from the key prefix. Test runs only in a known non-production context (`context.deploy.context`, falling back to `CONTEXT`); live runs only in production. Missing secrets, no Supabase project in the block, or a mismatch all answer 503 `{"error":"off"}`. The live block has no Supabase project, so production stays off.
- Idempotency-Key = hash(user, game, item, attempt). Expiry is rounded to the minute, so a retry sends identical parameters. A retry after the minute gets Stripe's error, never a second session. `payment_method_types[0]=card`.
- The cap is per account across games. Once-only and entitlements are per game. A dispute pauses the account. A claim ignores grant ids that aren't UUIDs (closes review 2 L7).

## Checks
- ets-site `node --test tests/*.test.mjs`: 28/28 pass. That covers the site's existing tests plus every moved payment test and the new ones: unknown game, origin refused with no CORS, return address, test keys in production and live keys outside it, idempotency key stable on retry (and live_deps sends it with cards only), bad signature, replay grants once, cross-game isolation, no secrets, migration shape.
- MFT targeted store, accounts and review tests (18): all green.
- MFT full `tools/check.sh` (247 tests, 990 s), two failures:
  1. Static scan flagged `https://ebontidestudios.com` in config.js. I fixed it with a narrow exception for that one address, and the test passes.
  2. `ship item 11`: fusion_5 reached at 5.3 virtual min against a limit of 5. It passed when run alone, so it's flaky and not related to this work (egg rolls vary).
  Both passed when rerun. The full suite was not run again after the one-line scan fix.
- Secret scan (`sk_`, `rk_`, `whsec_`, `service_role`, `sb_secret_`) of both repos, `dist/` and `dist-moved/`: only comments and fake test values.
- Page size 834 KiB (835 on the test branch).

## Not verified / open points
- I couldn't reach either preview from this sandbox (proxy). The functions have not been called live.
- Netlify bundling: the default bundler (as for the site's existing functions) traces `../store/*.mjs`. The preview build succeeded, but the functions haven't been run.
- The publish dir is `.`, so `netlify/store/*.mjs`, `docs/`, `tests/` and `supabase/` are served as static files. They hold no secrets (the anon key is public), but the catalogue and allow-list are readable.
- The functions read `context.deploy.context` (Netlify Functions v2 context). I couldn't check the docs (web was off).
- Requests with no `Origin` header (curl) get 403 `origin`. Send `-H "Origin: https://deploy-preview-35--monsterfusion-ets.netlify.app"` when checking by hand.
- Production test: the old MFT preview checklist (D: PAYMENTS_ENABLED, STORE_RETURN_URL, SUPABASE_URL, SUPABASE_ANON_KEY on the MFT site) is obsolete. Nothing is needed on the MFT Netlify site now.

## Needs Eugene
- None blocking. (Info: hard rule 7's "no external fetches" now has one stated exception, the studio store address, as his 21 Dec decision implies.)

## Playbook
- One studio store for all games: a game is a catalogue file + an allow-list entry + `?game=` on its calls. Origin allow-list doubles as the return-address list (no return URL variable to misconfigure).
- Mode from the key prefix fenced by deploy context, not by a separate on/off variable: fewer switches, same H1 guarantee.

## SWITCH-ON CARD (facts for the manager)
- Store backend (test): https://deploy-preview-23--ets-games.netlify.app (Netlify project `ets-games`, Deploy Previews context only).
- Game to test on: https://deploy-preview-35--monsterfusion-ets.netlify.app
- Stripe webhook endpoint (test): https://deploy-preview-23--ets-games.netlify.app/.netlify/functions/stripe-webhook. Events: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired, charge.refunded, charge.dispute.created (optionally charge.dispute.closed).
- Netlify variables on `ets-games` (Functions scope, Deploy Previews only; Production unset): `STRIPE_SECRET_KEY` (sk_test_/rk_test_), `STRIPE_WEBHOOK_SECRET` (whsec_), `SUPABASE_SERVICE_ROLE_KEY` (legacy service_role JWT or sb_secret_). Redeploy preview 23 afterwards.
- Supabase (test project dyfybxlumnlcqupbbwqv): run `supabase/migrations/20261221000000_studio_store.sql` from ets-site PR #23, then the check query in its header. Authentication → URL Configuration: Site URL `https://deploy-preview-35--monsterfusion-ets.netlify.app/`; Redirect URLs `https://deploy-preview-35--monsterfusion-ets.netlify.app/**`.
- Expected after setup: `GET <store backend>/.netlify/functions/store?game=mft` with Origin = the game preview and no token → 401 `{"error":"sign-in"}`. Production `https://ebontidestudios.com/.netlify/functions/store?game=mft` → 503 `{"error":"off"}` (only once PR #23 is merged; until then 404).
- Live later: fill `live.supabaseUrl`/`live.anonKey` in ets-site `netlify/store/config.mjs`; webhook `https://ebontidestudios.com/.netlify/functions/stripe-webhook`; the same three variables in the Production context; see docs/store.md "Before live money".

## Review fixes 21 Dec
- M1: the third migration (edited in place, not yet applied) now has `cloud_saves_game_id check (game in ('mft'))`, with a comment that each new game adds its id in its own migration. The migration-shape test checks this, and `docs/store.md` step 4 says so.
- L1: `_redirects` starts with `/netlify/*`, `/supabase/*`, `/tests/*`, `/docs/*`, `/_briefs/*` → `/404.html 404!`. A new test checks these lines, checks that no rule touches `/.netlify/`, and that the existing rules (`/games/*`, `/play/orbit-rush`, `/tt`) are still there. The redirects themselves are only read from the file; no deploy has served them yet.
- L5: the `access-control-allow-credentials: false` header is gone. A refused origin still gets 403 with no CORS headers.
- L3: the MFT `tests/studio_store/` copy was re-copied from ets-site `a6f2b9a`, and its README records that commit.
- Checks:
  - ets-site `node --test tests/*.test.mjs`: 29/29 pass.
  - MFT store, accounts, review and static-scan tests: 19/19 green. Full check not run, as you asked.
- Final commits:
  - ets-site `store/studio-store`: `a6f2b9a`, pushed (PR #23).
  - MFT `mft/studio-store`: `d900806`, pushed.
  - MFT `mft/studio-store-test`: `4455179` = `d900806` + the one switch-on commit, force-pushed (PR #35). Its dist is unchanged; only test files changed under it.
