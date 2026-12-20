# 2026-12-20 UI direction C "twilight" (lane 2, UI/layout)

Branch `mft/launch-2026-12` (PR #32 draft). Presentation only: no save, economy, odds or gameplay change. Production deploys: 0.

## Done
- Whole UI re-themed from the parchment/leather journal to twilight through the token layer in `css/style.css`: deep indigo-to-violet sky, frosted glass panels (semi-opaque gradients) with thin warm-gold rims and a soft inner light, gold display headings (Alegreya SC subset, now `MFT Display`), cream system-sans body text, crystal accents. Covers panels, windows, dialogs, top bar (compact glass currency pills), slim frosted Collect banner, frosted tab bar of glass tiles (open tab gold-rimmed with glow), buttons (glass pill / polished gold), Shop, Fusion Chamber, Bestiary, Ring frame, tutorial bubble, toasts, islands, chest/Keeper panel.
- Cards and creature tiles: crystal glass face, rarity-coloured metal rim (tier colours unchanged), dusk-glow picture window, jewel plaque, gem pips; stats bars in crystal.
- Sky: fixed gradient layer at once; baked star tiles `assets/ui/stars.webp` (4.4 KB) and `twinkle.webp` (3.0 KB) after first paint (`html.tex`, `tools/art/make_twilight_stars.py`, seeded). Twinkle = opacity only, `steps(14)` over 7 s (about 2 changes/s, compositor), off under reduced motion. The painted island keeps its own canvas twinkle (ETSAO capped).
- No backdrop-filter anywhere (the 091 test forbids it on the top bar; fake frosting is cheaper on phones).
- Removed: `assets/ui/leather.webp`, `assets/ui/parchment.webp`, `assets/fonts/journal-body.woff2` (no longer referenced). Kept: `journal-display.woff2` (the gold headings) and `glyphs.json`. `tools/ui/build_journal_assets.py` still builds the coin icons and display font (it would also recreate the removed tiles if re-run; they would be unused).
- Fixes found on the way: Shop element-egg row overflowed 7-9 px at 360 px (fixed); "Look" button 34 px tall (now 44 px).
- theme-color / manifest colour #1a1046.
- Test `journal look` re-pointed to twilight: no parchment/leather tokens left, star tiles and font not in the first download, AA contrast on glass (ink 11.8, dim 7.7/6.6, glass button 6.8, gold button 10.2/5.5, gold heading 10.0).
- `tools/shots-ui.mjs`: phone screenshots of every main screen at 412x915, 360x740, 390x844, with overflow and small-tap notes. Contact sheet `_reports/shots/ui-twilight.jpg`.

## Page size
First page 782 KiB -> 785 KiB (budget 1024 KiB).

## Icons that clash (follow-up art pass, no new art made)
1. `js/ui_icons.js` engraved set: dark brown ink outline (#3a2615) vanishes on dark glass at small sizes; the gold fill carries it, but a cream or violet outline would read better.
2. Relic currency icon (`relic-48/96.webp`): grey-bronze, reads dull on dark glass next to the coin and essence.
3. Cinder's loading flame (data URI in `css/style.css`, `.tut-cinder.art-loading`): same brown outline.
4. Favicon is still the emoji in a data URI (browser tab only).

## Needs Eugene
- E1 (yes/no): look at the contact sheet / preview and say yes to twilight as shipped, or list changes. Recommendation: yes; the icon outline recolour (list above) as a small art follow-up.

## Playbook
- A presentation pass is cheapest as tokens + one skin block; tests that read token names (contrast) should read opaque look-alike tokens for translucent glass (`--paper` = lightest glass over the sky).
