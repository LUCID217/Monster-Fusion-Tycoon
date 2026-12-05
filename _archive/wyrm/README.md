# Wyrm archive (brief 023, 2026-12-04)

**Why:** Eugene replaced the Wyrm body (snakes and lizards) with **Pouncer** (cats) on 2026-12-04. After three rounds of snake prompts, the model still couldn't draw clean chibi snakes (knots, extra eyes, closed loops, missing tails). Nothing here was deleted. Reptiles may come back later, so everything is kept as it was.

**Approved:** 20 of 35 Wyrm creatures (brief 009 items 71-105) were approved and ticked before the switch.

## What's here
| Path | What |
|---|---|
| `final/` | The 20 approved creatures (`<code>.png` with the 14px plum outline, `<code>_raw.png` cut-out), moved from `_final_art/creatures/wyrm/`. `final/INDEX.md` holds their 20 rows from `_final_art/creatures/INDEX.md`, word for word. `final/gallery.png` shows just these 20. |
| `provisional/creatures/` | Every provisional Wyrm creature from `_final_art/_provisional/creatures/wyrm/` (auto-picks and re-picks, never approved). The `*_pre022` runs (24 folders, the hybrid runs replaced in brief 022) are ComfyUI run folders and stay in `output/monster-fusion/brief015/runs/` with the other runs. |
| `provisional/hybrid/` | The 20 provisional Wyrm hybrids (`hybrid_avian_wyrm_*`, `hybrid_wyrm_beast_*`, `hybrid_wyrm_construct_*`, `hybrid_wyrm_crawler_*`) from `_final_art/_provisional/creatures/hybrid/`. |
| `provisional/swaps/` | The Wyrm colour swaps from `_final_art/_provisional/swaps/wyrm/`. |
| `provisional/INDEX.md` | The 55 Wyrm and Wyrm-hybrid rows from `_final_art/_provisional/INDEX.md`, word for word. |
| `prompts/` | `_prompts/wyrm/`, moved as is, with no edits. |
| `sheets/` | The Wyrm review sheets (`wyrm_*`, `00_wyrm_overview.png`, `hybrid_*wyrm*`) from `_final_art/_provisional/_REVIEW_SHEETS/`. These are untracked like every review sheet (gitignored, brief 018). |
| `game_assets/` | Brief 025: the game's snake art, moved out of the game. `bodies/body_wyrm.png`, `designs/design_wyrm_*.png` (5) and `markings/marks_wyrm_*.png` (5), moved with `git mv` from `assets/` (same folder names). `art_wyrm_fallback.js` is the procedural snake body (`BODIES.wyrm`) copied word for word from `js/art.js`. Nothing imports it. |
| `009-part3-wyrm.md` | Brief 009 Part 3 (Wyrm) with its ticks and Approved lines, word for word. It also keeps the old Part 6 concepts for the Wyrm hybrids and the old "Wyrm is snakes and lizards" decision line. |

## Hybrids
The Wyrm pairings were brief 009 items **181-185** (Wyrm + Beast), **191-195** (Avian + Wyrm) and **211-220** (Wyrm + Crawler, Wyrm + Construct). In brief 009 those items now carry `pouncer` codes, and chat is rewriting their concepts.

## Left where they were
- `assets/_reference/wyrm_master/` (the Grok Wyrm master) and the `mft_ref_v1(_1)_wyrm.png` style references, because configs hash them.
- `output/monster-fusion/` (all ComfyUI runs, including the Wyrm design and style runs, which hold the manifests).
- The game keeps the `wyrm` key: players see **Pouncer** (ADR 0010).
- **Brief 025:** the game makes no new `wyrm` creatures while `BODY_ENABLED.wyrm` is `false` in `js/config.js`. Creatures already in saves load fine and draw a grey "?" placeholder (`placeholderSVG()` in `js/art.js`), never snake art. `js/art_assets.js` no longer holds any Wyrm art.
