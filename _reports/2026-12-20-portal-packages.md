# Portal packages: CrazyGames and itch.io uploads ready for 28 Dec

Branch `mft/portal-pack` from `mft/launch-2026-12` @ `f3af2bb`. Pushed, no PR, no merge. **No save change** (schema 15 as before). Production deploys: 0.

## Done
1. **One command builds both uploads:** `bash tools/build-portals.sh` (Git Bash). It writes `out/crazygames/`, `out/itch/` and the two zips `out/monster-fusion-tycoon-crazygames.zip` and `out/monster-fusion-tycoon-itch.zip`. `out/` is gitignored. It checks each portal's limits and stops on a breach. Then it runs `tools/test-portals.mjs` in Chromium. Use `--no-test` to skip the test step.
2. **The packages now fit the file-count limits.** The plain `--portal` build wrote 1,980 files, which both portals would have refused. The portal builds now pack the 1024 px card pictures into 75 pack files (one per element and body, or element and hybrid pair; 5 to 15 pictures each, about 0.5 MB). `js/art.js` `creatureHiSrc()` reads a picture out of its pack when a full card opens. It keeps the 4 most recent packs in memory. The itch.io copy also leaves out the 128 px thumbnails, so the 256 px pictures stand in for them (same look, a little more download).

   | | Files | Unzipped | Largest file | Zip | Limits |
   |---|---|---|---|---|---|
   | CrazyGames | 1,419 | 52.3 MB | 0.9 MB | 51.7 MB | 1,500 files, 250 MB total, initial download ≤ 50 MB (≤ 20 MB for the mobile homepage) |
   | itch.io | 794 | 48.3 MB | 0.9 MB | 47.6 MB | 1,000 files, 500 MB total, 200 MB per file, paths < 240 chars (longest 66) |

   The initial download is the page (~820 KiB) plus the first view's pictures. Ship item 8 measured that at about 3.7 MB, well under 20 MB. CrazyGames counts it until our `gameplayStart`. CrazyGames has only 81 files of headroom: if more art adds files, pack the 256 px tier too.
3. **What a portal copy leaves out or forces off** (all behind `--portal`):
   - **Store, sign-in and payments.** `CONFIG.accounts.enabled`, `CONFIG.payments.enabled` and `DEV_KIT_BUILD` are rewritten to `false` in the portal copy, whatever `js/config.js` says. The build stops if any of those switches is not found exactly once. `main.js` also never opens the Store when a portal name is set. The lazy account/Store/payment files (`assets/js/`) are not shipped at all.
     - About `DEV_KIT_BUILD`: the brief asked for the build to *refuse* when it is true. The launch branch has it `true` today, so refusing would block every package until release. The build forces it off in the portal copy instead, and the test checks that it is off. Say if you'd rather have the refusal.
   - **Add to Home Screen.** No manifest, no apple-touch link, no icons, no install prompt (the game never had one).
   - **Offline worker.** Off: no `sw.js`, and the page never registers one. Not needed inside a portal's iframe, and partitioned storage makes it unreliable there.
   - Also left out: Netlify `_headers`, and the second copy of the page. Only `index.html` sits at the root.
   - **Links off the site:** none in the game. The test checks there are no off-site `<a href>`.
4. **CrazyGames SDK v3:** the script tag is in the CrazyGames copy only. The adapter (ship item 8) calls `init`, then `gameplayStart`, then `gameplayStop`/`gameplayStart` on hide/show. New: **CrazyGames' own mute (`settings.muteAudio` + `addSettingsChangeListener`) wins while it is on.** The keeper's own choice comes back when it turns off and is never overwritten in storage (`setMuted(on, { device: false })`). `loadingStart/Stop` and `happytime` are optional and not used. Ads: none (Basic Launch disallows them anyway).
5. **Saves:** localStorage works inside the portal iframe (tested, cross-origin sandboxed iframe). The CrazyGames **Data module** (cloud saves across devices) was **not implemented**. It takes over saving (`SDK.data.getItem/setItem`, 1 MB cap, a one-time migration of existing keys) and needs the "Progress Save" toggle at submission. That is a save-path change, so it needs its own brief and Eugene's sign-off. **Leave "Progress Save" off when submitting.**
6. **Our own site is unchanged in behaviour.** With no portal name and `PORTAL_ART` null, every new branch is skipped. A rebuilt `dist/` differs only in the five touched modules (`art`, `main`, `portal`, `sound`, `ui_card`) and the build id. Same files, same picture paths, same worker list.

## Tests
- `tools/test-portals.mjs`: **4/4 pass** (CrazyGames and itch.io, each at 412x915 and 1366x768). Each package runs inside a sandboxed cross-origin iframe (`allow-scripts allow-same-origin allow-popups allow-forms allow-pointer-lock allow-downloads`) on a stand-in portal page. The SDK is stubbed, with no network. Each run checks:
  - it loads with no Store, no manifest and no off-site links, and accounts, payments and the dev kit are off
  - the first hatch works through Cinder's tour
  - a 1024 px picture comes out of its pack
  - the save survives a reload
  - the mute switch works, and CrazyGames' muteAudio mutes and gives the keeper's choice back without storing it
  - a hidden tab pauses: the CrazyGames calls are exactly `init,start,stop,start`, and coins don't move while hidden
  - no sideways overflow, 0 console errors, 0 requests outside the package (plus the SDK URL for CrazyGames)
  - Weak spot: coins could also stay still because nothing earns in a fresh save, so the coins line is a weak check on its own. The existing `ship item 8` hidden-tab test is the real proof of the pause.
- Targeted suite runs (`TEST_GREP`): `ship item 8` (portal adapter, mute, hidden pause, first fusion), `ship item 5` (full card 1024 px), `shipped build over http`, `add to home screen`, `tutorial`: 24 tests, all passed. `browser_floor.sh` and `release_guard.sh` pass. The full `check.sh` was not run: the box has 2 CPUs shared with two reviewers, as briefed.

## Limits checked (20 Dec 2026)
- CrazyGames technical: https://docs.crazygames.com/requirements/technical/
- CrazyGames gameplay: https://docs.crazygames.com/requirements/gameplay/
- CrazyGames covers: https://docs.crazygames.com/requirements/game-covers/
- CrazyGames SDK: https://docs.crazygames.com/sdk/game/ and https://docs.crazygames.com/sdk/data/
- itch.io HTML5: https://itch.io/docs/creators/html5

What each portal allows:
- **CrazyGames**
  - Cross-promotion: none. App-store links are never allowed in the game. Links to other games in the same series are allowed. A "More games by Ebon Tide Studios" link is effectively not allowed, so none was added.
  - Payments: no in-game purchases or outside payments (Basic Launch).
  - Fullscreen: no custom fullscreen button (we have none).
  - Content: PEGI 12, English required.
  - Sitelock: none (we have none).
  - iOS: audio must resume on a tap (the game already does).
- **itch.io**
  - HTTPS only for outside requests (we make none).
  - A "More games" link is allowed but not built: no need, the itch page itself links our profile.
  - A missing file answers 403, not 404 (the test server copies that).

## Eugene's 28 Dec steps (by hand; agents never make accounts or enter payout details)
0. In Git Bash, from the game folder: `bash tools/build-portals.sh`. It must end with `PORTALS: OK`. Build from the release you are shipping.
1. **CrazyGames** (Developer Portal, https://developer.crazygames.com):
   - Sign up in the company's name.
   - Submit the CrazyGames zip as HTML5, SDK v3 integrated, **Progress Save: off**.
   - Orientation: **portrait** (it plays in landscape on desktop with side space).
   - Category: Casual (or Idle/Clicker if offered); tags: monster, fusion, collecting, idle, tycoon, breeding.
   - Age: suitable for 13+ (PEGI 12 compliant: cartoon creature battles, no blood).
   - Covers, all three, no borders, title text only: **1920x1080, 800x1200, 800x800**.
   - Preview video, both versions: 15-20 s, silent, ≤ 50 MB, 1080p **landscape 16:9 and portrait 2:3**, cover as the first frame. Make these on the laptop under the clip rules.
   - Controls: "Tap or click. Tap the egg to crack it, drag to pan the island, pinch or wheel to zoom."
2. **itch.io:**
   - Create the project as Kind **HTML** and upload the itch zip, ticking **This file will be played in the browser**.
   - Embed: **Click to launch in fullscreen**, or Embed in page at 412x915. Tick **Mobile friendly** (orientation: portrait) and leave the **Fullscreen button** on.
   - Pricing: free / no payments.
   - Genre: Simulation (or Strategy); tags: monster-collection, idle, tycoon, fusion, casual.
   - Age: not adults-only.
   - Cover: **630x500** (itch's edit page asks for this; confirm there), plus 3-5 screenshots (`node tools/shots-ui.mjs` or phone captures).
3. **Description draft** (both portals):
   > **Monster Fusion Tycoon.** Hatch an egg. Fuse two monsters. Meet something nobody has seen yet.
   > Five elements, five body types, five classes, and 375 species to find, every one painted by hand. Each fusion is sealed the moment you press Fuse, so what you breed is yours. Grow them, train them with the element masters, send them to the Ring, and build a floating menagerie that keeps earning while you're away.
   > Short sessions, long collections. Fair odds, no tricks.
   > *From Ebon Tide Studios.*

## Needs Eugene
- E1 (yes/no): keep `DEV_KIT_BUILD` forced off in portal copies (as built), rather than refusing to build while it is true?
- E2 (yes/no): a later brief for CrazyGames Data module cloud saves (save-path change, own review)? Not needed for 28 Dec.
- Covers and videos: to make on the laptop (sizes above).

## Blocked
Nothing.

## Playbook
- Portal file-count limits (itch.io 1,000, CrazyGames 1,500) bite any game with per-picture files. Pack large on-demand tiers into a few files with an offset index, served as blob: URLs, and do it in the portal build only. The web build keeps its per-file caching.
- Test portal packages inside a cross-origin sandboxed iframe served by Playwright routes on two fake HTTPS hosts. Chrome blocks a loopback page inside another loopback origin (`ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`), so 127.0.0.1-in-localhost does not work.
