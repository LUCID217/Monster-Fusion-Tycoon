# 0020: Ads through one module, and the ad provider script as the one exception to "no external scripts"

**Date:** 2026-12-21 · **Status:** Accepted (numbered 0020: 0019 is the studio-store ADR on another branch; Eugene, 21 Dec 2026: "Monster Fusion needs a way of making money, build in
the ads now"; design `docs/design/store-and-ads.md` section 5).

**Decision:** `js/ads.js` is the only code that talks to an ad provider. `js/ui_ads.js` loads it after first paint
(`import()`), gives the tabs their reward buttons and calls the natural breaks; game logic never imports either
(`fusion.js` stays synchronous and offline, hard rule 1). Providers:
- **web** (our own site): Google H5 Games Ads (Ad Placement API: `adConfig`, `adBreak`). Off until
  `CONFIG.ads.web.client` holds the AdSense publisher id (Eugene enters it; agents never do).
- **crazygames** (`--portal crazygames` build): the CrazyGames SDK v3 only (its script was already in that page's head;
  async since 22 Dec 2026, so a slow SDK never delays the game). `adsDisabled` hides the reward buttons for the session.
- **none**: itch.io (the itch build carries no ad code at all), unknown hosts, switches off, a blocked or failing
  script. No reward buttons, no breaks, zero console errors; the game plays the same.
- **fake** (preview only): `?ads=fake` (also `fake-quick`, `fake-nofill`, `fake-error`) on localhost or a Netlify deploy
  preview, the dev kit's host fence (`devHost()`). Never on the live host or a portal.

**Exception to hard rule 7 ("no external fetches or CDNs"):** exactly one: on the own-site build with a publisher id
set, `ads.js` adds Google's `adsbygoogle.js` script tag (async, after first paint). The CrazyGames SDK tag in the
portal copy predates this ADR (portal packages, 20 Dec 2026). Nothing else is fetched; the static source scan allows
the provider address only in `ads.js`. The service worker ignores other origins, so it never caches or breaks the
ad script.

**Rules (all numbers in `CONFIG.ads`):**
- Rewarded: fixed rewards only (+10 essence, 3 a day; the free tap charge went with tap charges, 22 Dec 2026, ADR 0022). Started only by the keeper's
  tap on a button that names the reward first and shows how many are left today; the button is hidden whenever no ad
  can be delivered. Paid exactly once, only after the ad was watched to the end; closed early or failed pays and costs
  nothing. Never eggs, fusion rolls, radiant eggs or relics.
- Interstitials: only after the keeper closes a Ring result or a fusion reveal; at most every 3rd break, 180 s apart
  (kept across reloads), 6 a session, none in the first 3 sessions, never during the tutorial (or before it is
  finished), a fight, a hatch, a reveal or with a window open. CrazyGames: a midgame ad is requested at the same
  breaks and their SDK paces it.
- While an ad is up the game tick stops (no away report for an ad) and the sound is muted; afterwards exactly the
  keeper's own sound setting comes back (the stored choice is never touched).
- Consent (web): as Orbit Rush. Nothing is configured or requested until Google's consent message (AdSense > Privacy
  & messaging) reports `CONSENT_DATA_READY`; with no message after `consentWaitSec`, test mode goes on and live mode
  requests nothing.
- A break whose ad never opens lets go after `breakTimeoutSec`; an ad on screen is waited for however long it is, so the
  game never runs underneath it (22 Dec 2026).
- `adFree()` is the hook for a paid ad-free pass (none exists): true means rewards without the ad and no breaks.

**Counters** (rewards used today, sessions, last interstitial time) live under `CONFIG.ads.storageKey` (`mft_ads`)
beside the save, through `storeGet`/`storeSet` (`storageOk()`): no save-schema change. A day turns by the dailies' rule
(`dayMayTurn`: only forward, held while the clock is behind).
