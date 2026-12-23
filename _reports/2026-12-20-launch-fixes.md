# Launch fixes, 2026-12-20 (lane 2 fixer, `mft/launch-2026-12`, PR #32 draft)

Inputs: the early launch review (`ets-manager/plans/mft-launch-review-early-2026-12-20.md`) and purchases review 2
(`ets-manager/plans/mft-purchases-review-2-2026-12-20.md`). No save format change (schema 15). Page budget held.
Production deploys: 0. Portal packaging (H1, portal file counts, forcing payments off in portal builds) is the
portal helper's lane (`mft/portal-pack`) and was not touched.

## Done

- **Launch H2 (dev kit).** `DEV_KIT_BUILD = false` in `js/config.js`. `node tools/build-single.mjs` refuses to build
  while it is true unless `--dev` is given; `--dev` bakes it on into that build only and never goes with `--portal`,
  `--moved` or `--offline`. The kit now also needs a dev host (`js/devflags.js`): localhost, or a Netlify deploy
  preview (`deploy-preview-<n>--<site>.netlify.app`). On a deploy preview `?dev=1` opens the kit even in the release
  build, so Eugene keeps testing PR previews with `?dev=1` as before. On the live site, a branch deploy or a portal,
  `?dev=1` does nothing (nothing is stored either). Tests: host rules, a dev-kit build on a non-dev host, the preview
  opt-in, and the build refusal.
- **Purchases H1 (test mode only on previews).** The functions refuse a test-mode store in Netlify's `production`
  context, when `STORE_RETURN_URL` is not a preview/localhost/`.test` host, or when the request itself comes to another
  host (store, create-checkout and the webhook). A live key was already refused everywhere. The page keeps accounts and
  the store off while payments are on in test mode on any other host (`js/net.js`). Test covers all four refusals, a
  preview that works, and the page on a "live" host (no Store button, no request).
- **Launch M3 (the 1 s tab rebuild).** The tick now calls `renderActiveTab({ tick: true })`. Renderers set their markup
  through `tabHTML()` (`js/ui.js`): on a tick, unchanged markup is kept, and markup that differs only in text or
  attribute values (coins, timers, chest bars, a button's `disabled`) is patched in place on the nodes of the last full
  set; every patch first checks the node still holds the old value, and anything else is a full rebuild. Creature cards
  added after the markup (menagerie, fusion, ring) are a key of their own (what a card draws). Actions still rebuild.
  Safety net: a picture box released off screen that is back in view makes that tick a full rebuild. The island ambient
  canvas no longer forces a layout (`offsetWidth`) or calls `matchMedia` every frame (`assets/world/island-fx.js`).
- **Flaky tests (deterministic now, nothing they prove weakened).**
  - `brief 096: a claim whose answer is lost…`: the race was in the test. The sign-in's own store refresh (waiting on
    the cloud comparison) could still be running when the purchase landed, so the old page claimed and lost the answer
    and the reloaded page retried before the test started polling. The test now waits for that refresh, then proves
    exactly one claim was sent and lost. 4 of 4 under 4 parallel runs.
  - `report 115 F5`: an upload in flight wrote its in-memory record back over the test's single token expiry, and an
    upload with the old token left nothing to upload. Each poll now expires the token and changes the coins again; the
    waits are on the refresh answers the fake served (`fake.refreshServed`), not on 2.5 s/4 s clocks. 4 of 4 parallel.
  - `shipped build over http (039)`: could not reproduce (11 of 11 under load). The likeliest step is the shared
    installed-worker helper's 10 s poll for pictures in `mft-art`; it now polls up to 30 s on the same condition. The
    rebuild-free tick also takes load off these runs.
- **Purchases M1.** `serviceHeaders()` in `netlify/lib/live_deps.mjs`: an `sb_secret_` key goes on `apikey` only; the
  legacy `service_role` JWT keeps both headers. Test.
- **Lows:** L3 the chill move text comes from its own number (Blizzard: "cuts rival energy gain to 40%"; Hailstorm still
  "halves"); L4 a disabled trainer XP button shows its reason as text under it; L8 test comment says v16.

## Long tasks (shipped bundle, 412 x 915, CPU x4, 24-creature save, idle on the island, 60 s)

| | long tasks | max | frames over 50 ms | p99 frame |
|---|---|---|---|---|
| Before (`f3af2bb`) | 64 | 127 ms | 65 | 133 ms |
| After | 1 / 6 / 33 (three runs; the 33 on a busy host) | 50-71 ms | 3 / 6 / 31 | 33-50 ms |

Full rebuilds on an idle tab over 20 s: before 20 (every tick) on every tab; after 0 on all six tabs (menagerie and shop
patch their numbers in place). Fusion and Ring were already unchanged at idle; den was 50 long tasks a minute before.

## Findings table (early launch review)

| Finding | Status |
|---|---|
| H1 portal zips over file-count limits | Not this lane (portal helper, `mft/portal-pack`) |
| H2 `DEV_KIT_BUILD` can reach production | **Fixed** (off; build refuses; host guard) |
| M1 flaky purchases test (brief 096 lost claim) | **Fixed** (race in the test) |
| M2 portal saves only in the iframe's storage | Open, portal lane (Basic Launch + Export line) |
| M3 every tab rebuilt each second | **Fixed** (render on change; see table above) |
| L1 first-load hitch (586 ms boot task) | Open (not a one-liner: defer island canvas and warm-up to idle) |
| L2 CrazyGames mute setting ignored | Open, portal lane |
| L3 Frost signature text | **Fixed** |
| L4 hover-only trainer XP reason | **Fixed** |
| L5 clock forward farms windows | Accepted earlier (report 101 E1); no action |
| L6 shop copy pictures new id each tick | **Fixed in effect**: the shop is no longer rebuilt on a tick (its slot pictures mount only on a real change). Keying the preview by (r, slot, copy) not needed now |
| L6 rotation reset after clock > 24 h ahead | Open, harmless (copies at full price, gains nothing) |
| L7 island-strip Mediums (swipe-swallowed tap, side islands redrawn) | Moot while `CONFIG.ui.world` is on (strip unused); not changed |
| L8 stale test comment | **Fixed** |
| Report 109 E4 shop clock-guard test window | Already fixed (review verified) |

Purchases review 2: H1 **fixed**; H2 portal guard done in the portal lane (merged); H3 **fixed** (Eugene yes: starter pack
and Lantern Night held off sale, ids reserved); M1 **fixed**; M2 (cards only) via the Stripe dashboard (checklist B4) or a one-line
`payment_method_types` change, not done; **M3 rate limit not done** (a real per-account limit needs a small Supabase
table or Netlify's rate-limit config; over the 30 min box; live-only, not needed for the test run); M4 live-only.

## Other notes

- `trainers: a keeper who wants a trainer…` (objectives sim) failed once in a grep run under load ("first lesson at
  null") and passed 3 of 3 alone and on `f3af2bb`; it rolls random creatures, so it can miss in 60 virtual minutes.
  Watch it; not changed.
- The `screenSettled` helper (brief 092 tests) now checks picture boxes within 400 px of the window: boxes scrolled far
  below are released by the observer and drawn as they come near, and the every-second rebuild that used to redraw
  them is gone.

## Needs Eugene

- E1 (no action, info): to use the dev kit on a PR preview, open the preview with `?dev=1`. It no longer works on the
  live site.
- E2 Purchases H3: take Lantern Night and the founder banner off sale before any live money? Rec: yes (waiting on you).

## Playbook

- "Render on change": a tick should patch text/attribute values in place, never rebuild an unchanged screen. The
  `tabHTML()` pattern (verify old value, else rebuild) is reusable in any DOM-string UI.
- Dev tools gated by host (localhost / deploy preview) as well as a build flag; the build refuses the flag unless asked.
- Flaky tests: wait on the event the fake served (a counter), never a fixed clock; and wait for the page's own
  background work (a refresh) to finish before starting the step under test.
