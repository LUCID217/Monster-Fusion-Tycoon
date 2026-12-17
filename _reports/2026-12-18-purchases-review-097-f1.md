# Launch ship item 12: purchases fixed (review 097 F1), on `mft/purchases`
Branch: `mft/purchases` from `mft/launch-2026-12` @ `cb26e3b`   Check: **RED**: check.sh stops at the page budget before the test suite, so the full suite has not run on this branch. The 27 account, payment and review 097 tests (`TEST_GREP`) are green. The page is 1,123,436 bytes, over the 1 MB first-load budget (launch was 1,046,377 with 2 KiB left; the inlined accounts + payments modules add about 75 KiB as base64). See Blocked   Production deploys: 0   Save schema: 14, no change

## Done
- **Merged `feat/payments` (c6b694f: accounts briefs 094/101, payments brief 096, review 097) onto the launch code.** Conflicts resolved for the launch: launch economy text, fusion reveal and egg juice kept; brief 101's rarity escapes carried into the launch versions (`ui.js` creature window, `ui_hatch.js`); tests merged by hand (the 094/096 block, `openPage` takes both `routes` and `setup`, net.js scan rule). One merged test expected schema 13; now 14. No save format change: `grantsApplied` has been in the save since v12.
- **Critical F1 fixed (a paid grant lost when the keeper keeps the cloud save).** Two parts, as review 097 recommended:
  - The game never claims or applies while the save may be replaced: the store waits for the sign-in comparison (`cloudCheckDone()`), and does nothing while the account holds the save (the "which save?" choice is open, or the cloud's save is newer). After "keep this device's" it asks again; after "keep the cloud save" the reload does. The Store window says purchases wait until a save is chosen.
  - The save's `grantsApplied` is the source of truth: the `store` function also lists grants claimed in the last 90 days whose purchase is still paid (`LIMITS.claimedWindowDays`). The game applies any that the current save lacks, once. This also covers a backup restore, an import, or a crash between the server's claim and the save write. Refunded purchases are left out.
- **Also fixed (cheap, same files):** F2 (Medium): checkout needs an explicit `STORE_RETURN_URL` and no longer falls back to Netlify's production `URL`. F4 (Low): the webhook is gated by `PAYMENTS_ENABLED` too. No High was found in review 097.
- **Tests added (4):** keep-cloud at sign-in (nothing claimed while choosing; the kept save gets +400 once across reloads); an older save restored after claiming (re-applied once, the refunded one left out); an interrupted grant (server claimed, save never written) plus two tabs loading at once (applied once); store and checkout refuse without a return address. Without the fix, the first two fail.

## Blocked
- **First-load budget (brief 028): `tools/check.sh` fails only this check.** The build inlines every module as a base64 data URL, so the five account and store modules (54 KB of source) add about 75 KiB to the page, even while switched off. Recommended fix (about 30 min, next run): build these five modules as separate cached files that load only when `CONFIG.accounts.enabled` is on (a dynamic import in `main.js`, and the build emits them next to the pictures), so the launch page stays the same size as before. Other options: raise the budget (Eugene's call), or strip comments from the inlined modules (affects the whole build). Not done here because it changes the build and the budget is spent.

## Switch-on: stays OFF (`CONFIG.accounts.enabled` and `CONFIG.payments.enabled` false)
Purchases can't be switched on without real settings. Accounts needs the Supabase project URL and anon key. The functions need `PAYMENTS_ENABLED`, a Stripe test key, the webhook secret and `STORE_RETURN_URL`, and both SQL migrations must be run. While these switches are off, nothing runs and the Store stays hidden. This includes the web copies: the only payment path is these site functions, and no other provider was built.

## Needs Eugene   (yes/no)
- E1 Make the Supabase project, run the two migrations, set the Netlify env vars (test keys, `STORE_RETURN_URL` per deploy context), then switch both configs on in a switch-on brief. Recommend **yes, after launch**. Purchases aren't needed for the launch build to ship.
- E2 Report 121 E1 is still open: the banner and Lantern Night are on sale but not drawn yet. Recommend **take both off sale** (catalogue) before any live money, unless their art lands first.
- E3 A fresh review of this branch (money, so heavy process) before any switch-on. Recommend **yes**.

## Still open (not fixed here)
Review 097 F3 (the Dex escaping test is narrower than its name; test-only gap), F5 (a won dispute leaves the account paused), the same-instant cap race (ADR 0018), and `live_deps.mjs` never run against real Supabase or Stripe (the new `claimedGrants` query is unproved live too).

## Playbook
A claimed purchase must be re-derivable from the server. Also, apply nothing into a save that a pending choice may replace.
