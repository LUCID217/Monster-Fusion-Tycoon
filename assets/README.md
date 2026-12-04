# Monster Fusion art assets

Generated in Grok (project "Monster fusion tycoon", 24–28 Nov 2026) from the locked **Vinyl Toy** direction: thick dark-plum outline `#2A2238`, chunky rounded forms, glossy highlight, flat/2-tone shading. Original IP only.

**Status: files only, not wired into the game yet.** `js/art.js` still draws the procedural SVG parts. Swapping them for these images is a separate task that needs a plan (see CLAUDE.md: `generateCreatureArt()` stays the single art boundary, and the game must stay playable if art never loads).

`_contact_sheet.png` shows everything at once.

## What's here

| Folder | Files | Format | Notes |
|---|---|---|---|
| `bodies/` | `body_{beast,avian,crawler,construct}.png` (Wyrm archived, brief 025) | transparent PNG, ≤512px | Greyscale bases. Recolour per element with a gradient map using the element palette below. |
| `gear/` | `gear_{class}_{piece}.png` ×10 | transparent PNG, ≤384px | Hand prop + head piece per class. Mid-grey areas are the recolour zones. |
| `fx/` | `fx_{element}.png` ×5 | transparent PNG, ≤512px | Element overlays that sit on top of the body. |
| `habitats/` | `habitat_{meadow,ember,stone,frost,tide,grove}.jpg` | 1280×720 JPG | Backgrounds for habitat cards. Lower-middle is left open for creatures. |
| `eggs/` | `egg_{mystery,radiant,ember,stone,frost,tide,grove}.png` | transparent PNG, ≤384px | Shop eggs. |
| `icons/` | `icon_{coin,essence,relic}.png`, `icon_{brute,guardian,tender,seer,trickster}.png` | transparent PNG, ≤256px | Currency and class icons. |
| `_reference/` | approved gear sets, fit checks on the Beast, alternate Beast | JPG | Not shipped. For anchoring future Grok work. |

### Gear pieces
| Class | Hand prop | Head piece |
|---|---|---|
| Brute | `gear_brute_axe` | `gear_brute_headband` |
| Guardian | `gear_guardian_shield` | `gear_guardian_helm` |
| Tender | `gear_tender_basket` | `gear_tender_sprout` |
| Seer | `gear_seer_orb` | `gear_seer_gem` |
| Trickster | `gear_trickster_mask` (face) | `gear_trickster_hat` |

### Element palette (light / mid / dark)
| Element | Light | Mid | Dark |
|---|---|---|---|
| Ember | `#FFB36B` | `#F2673A` | `#A8322A` |
| Stone | `#D9C7A7` | `#A88B62` | `#6B5640` |
| Frost | `#E6F6FF` | `#9FD4F2` | `#4E8FC7` |
| Tide | `#7FE0D8` | `#2BA6B5` | `#19607A` |
| Grove | `#B8E07A` | `#6BB34A` | `#2F6E3A` |

## How these were made
1. Generated in the Grok project thread; Eugene approved each batch.
2. Downloaded from Grok as JPGs on white with a "Grok" watermark.
3. `tools/art/process_grok_exports.py` crops the watermark, keys the white background to transparent (only white connected to the image edge, so white details inside a piece stay), trims, resizes, and splits each approved side-by-side gear set into its two pieces. Habitats are cropped to 16:9 clear of the watermark.
4. `tools/art/contact_sheet.py` rebuilds `_contact_sheet.png`.

The gear pieces are cut from the approved side-by-side sets rather than re-generated singly, because single-piece re-renders drifted from the approved designs.

## Open for Eugene
- **Beast body:** two candidates were in the Grok history. `bodies/body_beast.png` is the one that matches the Beast in the fit checks; the other is `_reference/beast_alt.jpg`. Swap if wrong.
- The Seer fit check (`_reference/fit_seer.jpg`) came out sitting rather than standing. It's reference only, so it wasn't re-run.
