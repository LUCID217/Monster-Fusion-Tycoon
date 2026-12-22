# Release audit, 22 Dec 2026
Scope: whole release PR #32, a10c16f..9865ff4   Check: passed (290/290) on 9865ff4; the 5 release-only picture tests passed too   Production deploys this run: 0
Verdict: safe to merge. Worst things found were five Mediums, all fixed in this branch. Two fresh reviewers, one for saves, money and odds, one for screens, ads, build and delivery.

## Needs Eugene
Nothing.

## Fixed (each with a test unless said)
- F1 Medium: clock moved while the tab is hidden paid a full set of chests every time (js/main.js resumeFromHidden).
- F2 Medium: hatch window's button off screen on a sideways phone (already live before this release).
- F3 Medium: the brewing helix kept drawing on hidden tabs.
- F4 Medium: markup in an imported save's daily goal could run as script (already live). Habitat ids escaped as well.
- F5 Medium: a double tap on a lesson bought two.
- Lows: a damaged monster turned its island's chest into NaN; the fusion card's closing tap pressed what was underneath (no own test); "FREE (+50%)" on the free element egg (no test); Keeper picture swallowing taps beside its button (no test).

## Still open (Low, next build)
- Restoring an old backup when all backup slots are full drops two backups instead of one (js/save.js replaceSave).
- Hand-damaged saves (a habitat stored as text, empty pendingFusion, null milestonesClaimed) still throw page errors; nothing is lost.
- Before accounts or the store are switched on: one test that imports a save with markup in every text field.
- README lines 80 and 129-130 describe the economy before v14; habitatQualityMult() and drainUpkeep() are unused.
- Sideways phone: the tab bar covers Collect on the home screen until you scroll. ads.js: an ad longer than 120 s would have the game resume under it (ads are off).

## Not covered
A real iPhone or Safari; Netlify's own environment variables (PAYMENTS_ENABLED should be unset); Supabase SQL was read, not run.
