# 2026-12-19: Grok hybrid art wired into the launch build

Lane 2, on `mft/launch-2026-12` (PR #32 draft). Eugene approved the Grok hybrids on 19 Dec at 07:38. No save, economy or gameplay change. Production deploys: 0.

## Done
- **All 250 hybrid pictures are now Grok art**, at 128/256/1024 px (10 families × 5 classes × 5 elements). No old hybrid art is left in the launch build. Source: `_art/grok-2026-12-18/hybrids/` on `art/grok-creatures` (`75c600b`, 325 PNGs).
- **s1 used everywhere.** Every s1 was checked on contact sheets and none is broken (no extra limbs, no cropped bodies), so no s2 swaps were made. `SWAP_TO_S2` in the script is empty, ready for later batches.
- **Bramblehoof (beast + galloper):** completed after the xAI top-up (`75c600b`, 48 more PNGs); all 25 keys wired from s1 (s1 and s2 compared side by side on a dark sheet, no s1 broken).
- **Cut, the same way as the 125 Grok base species:**
  1. Flood the smooth near-white background in from the border, soft ground shadow included.
  2. Cut out the white holes enclosed by the figure (between legs, inside wind-up keys).
  3. Drop small specks far from the figure (watermarks).
  4. Erode 1 px, feather 0.8 px, then decontaminate the white edge. No outline is added.
  5. Fit the result into a 1024 px square. Half the sources are 1024×547, so those figures are scaled up.
- **New script, `tools/art/grok_hybrid_cut.py`:** it writes the masters to `_final_art/creatures/hybrid_grok/hybrid_<a>_<b>_<cls>_<element>.png`. `build_creature_art.sources()` reads that folder before the old `hybrid/` one, so a Grok picture wins wherever one exists and every other key keeps its old art. The script is re-runnable (`--only <substring>` for one family): run it on a new folder, then the two builds (commands in the script's docstring).
- **`tools/art/build_creature_art_hi.py`:**
  - The quality search is now a halving search, giving the same result as stepping down one quality at a time. Checked: a base picture and a hybrid came out byte-identical.
  - New `--only <folder>`, `--jobs N` and `--resume` options. Every hybrid needed the 60 KB fallback at 1024 px, so a full stepping run was too slow to finish (one was cut off).
- **Contact sheets** on parchment, one per element: `_reports/shots/hybrid-art-<element>-parchment.jpg`.

## Sizes (first download and lazy tiers)
| | before | after |
|---|---|---|
| First page `dist/monster-fusion-tycoon.html` | 800,786 B (782 KiB) | 800,786 B (782 KiB), unchanged |
| Hybrid 128 px tier, all 250 | 1.65 MB | 1.89 MB (avg 7.6 KB) |
| Hybrid 256 px tier | 3.96 MB | 5.26 MB (avg 21.0 KB) |
| Hybrid 1024 px tier (full card only) | 13.95 MB | 14.84 MB |

- Every picture is WebP and at most 60 KB.
- Pictures are still loaded on demand: none is in the first page, and a picture loads only when its card is on screen, the same as for the base species.

## Check
`bash tools/check.sh`: budgets line page 782 KiB, creature pictures all ≤ 60 KiB. One run had 1 of 237 fail, `brief 096: a claim whose answer is lost is retried` ("no pending claim kept", 3.0 s instead of the usual 6 s); purchase code untouched here, the test passed 3 of 3 on its own and the next full run is the one quoted in the commit. Flaky: for the next build brief.

## Known limits
- **Ground shadows:** some sources have a warm or textured ground patch (ash, sparks), for example the Ember trickster pairs. A faint light sliver can stay under their feet. The cut keeps white paws and fur intact rather than chase that sliver.
- **Scaled-up sources:** the 1024×547 sources are scaled up about 1.8× for the 1024 tier. At card size they look clean.

## Needs Eugene
- None to merge this. Optional: glance at the contact sheets on the preview.

## Playbook
- Grok-on-white cut: a strict flood, plus a looser shadow test only in a band at the feet, using local texture (std) rather than colour. White fur survives this; a global loose threshold ate the frost creatures' bodies.
