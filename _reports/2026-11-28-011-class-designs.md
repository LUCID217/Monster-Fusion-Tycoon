# 011: Class designs + two-tone legendaries/mythics (brief 005)

Branch `art/beast-class-designs`. Contact sheet of all 125 species (plus a two-tone example and 64px check per design): `2026-11-28-011-class-designs.jpg`.

## Done
- **25 hand-designed body × class creatures** (6bacec6, 00f95e3). One Grok sheet per body, so each body's five classes read as one family. Class is grown on: Brute horns and bulk, Guardian back shell and ridge, Tender sprout and ruff, Seer third eye and long ears or plumes, Trickster antennae and curly tail. Beast was piloted first and approved by Eugene. Source sheets are in `assets/_reference/*_class_sheet.jpg`.
- **Markings layer**: Grok painted the accent streaks in flat magenta. `tools/art/process_class_sheet.py` cuts each sheet into a design (magenta inpainted back to body grey) and an aligned markings layer, so the two can never drift apart.
- **Art** (68acf45, 44ff7dd): `art.js` draws the design through the element gradient map. If the creature has an accent, it draws the markings through a second gradient map from the accent element. Removed: trait/prop overlays, `GEAR_LAYOUT` and `BODY_ANCHORS`. The gear PNGs stay in `assets/gear/` but are no longer packed. Cinder keeps the plain Beast body. Procedural SVG fallback unchanged. Fixed in passing: the art cache key ignored the accent.
- **Save v7** (7bb6f3a): `accentElementFor()` in fusion.js, which is pure and sealed with the fusion. It applies only to `CONFIG.fusion.twoToneRarities` (legendary and mythic) when the parents' elements differ. The v6→v7 migration gives existing creatures no accent. MFT2 share strings carry the optional field, and on import it is dropped on commons or same-element accents.
- **Tests**: every one of the 125 species is a designed creature; Cinder gets the plain body; accent only on legendary/mythic, never from same-element parents, deterministic; it survives a save and reload and a share round-trip; v4→v7 migration gives no accents. `tools/check.sh` all green. A 390px menagerie check showed zero console errors.
- Grok spend: 7 images (2 Beast, 4 bodies, 1 Avian redo), about 55–65¢.

## Interpretation (Eugene to confirm)
- If the element **mutated** away from both parents (e.g. ember + frost → tide), the accent comes from parent A (the den's first slot). The brief only covered the case where the result matches a parent.

## Needs Eugene
- Merge the PR (a merge deploys). The bundle grows ~200 KB net (≈550 KB art module); fine over the wire, flag if it matters.
- Accent streaks are bolder on Beast and Wyrm than on Crawler/Construct (Grok drew thinner markings there). A redo sheet per body is ~8¢ if they look too faint in play.
- `CLAUDE.md`'s art-direction line still says "5 class-gear sets"; update it if you want it to match.
- Clear the Grok `.tmp` files in Downloads.
