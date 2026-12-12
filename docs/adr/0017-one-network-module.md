# 0017: One network module, and cloud saves that never write blind

**Date:** 2026-12-11 · **Status:** Accepted (Eugene: plan report 100 E5 and sheet Q10, 11 Dec; brief 094). Numbered
0017 because brief 087 already took 0016 (the shop rotation); the brief called it "ADR 0016".

**Decision:** every call to anything outside the page goes through `js/net.js`, and only to the Supabase project named
in `CONFIG.accounts` (email magic-link sign-in and the keeper's own `cloud_saves` row). Extended by ADR 0018 (brief 096): also the site's own payment functions, `/.netlify/functions/`, imported by `payments.js`. Only `accounts.js` imports
`net.js`; only `ui_account.js` imports `accounts.js`. Game logic (fusion, the economy, the Ring, saving) never
touches the network and stays synchronous (hard rule 1). The static source scan and the brief 094 tests enforce this.

**Switch:** `CONFIG.accounts.enabled` (shipped `false`). Off, nothing in `accounts.js` runs: no Account button, no
request, no timer, no sign-in key; a sign-in fragment in the address is left alone. That is the game as it was.

**Secrets:** the page carries the project's address and its **public anon key** only. Row-level security
(`supabase/migrations/`) lets a signed-in keeper read, create and change only their own row; nobody can delete one
through the API. A server secret (the service-role key) never goes in the client (hard rule 6); it lives in Netlify
environment variables when a server function needs it (payments, brief 096). Brief 094 needs no function.

**Cloud saves:**
- The save in this browser stays the source of truth while playing. A copy goes up on a timer
  (`uploadEverySeconds`, only when the save changed) and as the page hides; never in the game tick.
- At sign-in: no cloud save → upload; the row this browser last wrote → carry on; another save → show both
  (creatures, coins, last played) and ask; the save not kept is backed up in this browser first (the brief 082 backup
  path), and keeping the cloud save loads it through `replaceSave()` (the import path, new `deviceId`, reload).
- Every write names the `stamp` it last saw (a PATCH filtered on it). A device never writes over a save another device
  wrote meanwhile: it gets nothing back, stops uploading and asks the keeper again.
- A cloud save from a newer schema is never written over (the write is filtered on `version <= ours`, and a trigger in
  the database refuses a lower version) nor loaded here (ADR 0004). Uploads stop and Settings says why.
- The sign-in (tokens, who, the last stamp) is kept under `mft_account`, outside the save: no save format change.

**Why:** login and cloud saves were approved with Supabase + Netlify Functions and one network module (report 093 E5).
One module and a switch keep the offline game exactly as it is, make every outside call easy to audit, and let the
feature ship dark until the project exists.

**Known limits:** the save is still the keeper's own data, so a doctored save can be uploaded to their own row (no
worse than an import, ADR 0014); server checks on the save's contents come with the store. Tokens are kept in
localStorage, as Supabase's own client does. A magic link must be opened in the browser that asked for it (PKCE, brief 101); opened anywhere else it signs nothing in.

**Don't:** call `fetch` (or any network API) outside `net.js`; import `net.js` from game logic; upload from the tick;
write the cloud row without its stamp filter; put a service-role key or any secret in `js/`; accept a session this
browser didn't start (brief 101, report 115 F1: sign-in links use PKCE, only a `?code=` swapped once with the secret
this browser kept is taken, and session tokens arriving in the address are refused).
