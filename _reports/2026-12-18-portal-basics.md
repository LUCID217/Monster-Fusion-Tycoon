# Ship item 8: portal basics (CrazyGames + itch.io) and the ETSAO core

Branch `mft/portal-basics` from `mft/launch-2026-12` @ `cb26e3b`. Pushed, no PR, no merge. **No save change** (schema 14 as before). Production deploys: 0.

## Done
1. **One click to play:** the game already opened straight into play (Cinder's first line on the Menagerie, no window or gate). A test now holds it: the first playable screen at 390x844 DPR 3 shows in about 0.7 s with nothing in front of it.
2. **Guided first fusion inside 3 minutes:** new timed test from a fresh save: 17 taps and 8.5 s of game waits, so about 77 s for a keeper at 4 s a tap (limit 180 s). The shipped page with the reveal on, scripted at phone size, gets from load to the first fusion's card in 26 s with 0 console errors.
3. **Mute anywhere + pause when hidden:** a 🔊 switch (`js/sound.js`) fixed above every tab, Cinder's tour (never blocked), the hatch and the fusion reveal. It is a device setting under its own key (`mft_muted`), never in the save, and survives a reload. A hidden tab stops the tick and suspends sound. Coming back runs the same away logic as a boot (`applyOfflineProgress` with its cap, the "While you were away" panel, chests wait for the tap). Before this, a hidden tab lost time beyond 5 s a tick.
4. **First download:** the page is now **740 KiB** (was 1022 KiB). The build strips comments from the bundled modules (`tools/strip-comments.mjs`, scanner-based; the sources keep their comments). Everything a fresh phone visit downloads in its first 12 s (the page, the worker's precache and the first view's pictures) is **3.68 MB in 113 files**, far under 20 MB. The 1 MB page budget is unchanged.
5. **Portal adapter:** `js/portal.js` calls CrazyGames `init`, `gameplayStart` (first playable screen and tab shown) and `gameplayStop` (tab hidden). It does nothing when there is no SDK, and every call is guarded. Only `node tools/build-single.mjs --portal crazygames` (or `--portal itch`, no SDK) adds the SDK script, writing to `dist-portal/<name>/` (gitignored, with `index.html`, no offline worker). Our own `dist/` never names it, and a test holds that.
6. **ETSAO core:** `js/etsao.js` with `CONFIG.etsao`. It probes frame times 1.5 s after boot and samples while effects play. The p90 of each 30 frames steps four tiers (render scale 1/0.8/0.6/0.5, density 1/0.75/0.5/0.35, pacing 60 (120 on fast screens)/60/60/30) down after two slow windows and up after four calm ones. Render scale shrinks only the hatch and reveal effect canvases' backing store, which the browser then upscales; the UI stays native. Density thins the hatch chips, hatch sparkles and reveal sparkles. Idle capping: Cinder's spotlight loop (which ran every frame) is now paced and drops to 30 fps after 3 s untouched. A test covers stepping down, stepping back up, the idle cap and the unscaled UI. No telemetry (no IDs or network in this item).

## Check
`bash tools/check.sh` green (see the commit). New tests: five `ship item 8` / `ETSAO core` tests.

## Needs Eugene
- None blocking. Real-phone feel on the S24 before release, as usual.

## Playbook
- Stripping comments from bundled modules at build time (scanner-based, sources untouched) took 280 KiB off a 1 MB page. Other web games with inlined modules can do the same.
