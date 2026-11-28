# 005: Class built into the monster + two-tone legendaries/mythics

**Status:** done (2026-11-28, commits 6bacec6, 68acf45, 00f95e3, 7bb6f3a, 44ff7dd; report `_reports/2026-11-28-011-class-designs.md`). Decided with Eugene in chat, 28 Nov 2026.

**Goal:** replace the class trait/prop overlays with 25 hand-designed body × class monsters, and give legendary and mythic fusions a second accent colour.

## Decisions (locked)
1. **25 unique designs.** Each of the 5 bodies (beast, wyrm, avian, crawler, construct) gets 5 class versions (brute, guardian, tender, seer, trickster). The class is part of the anatomy, with no worn gear or held props. Each design is greyscale and gradient-mapped per element as now, so there are still 125 species. The 5/5/5 system and fusion rules (`CLASS_RECIPES`, `fusionOdds()`) are unchanged: a fusion yields its body × class design.
2. **No new hybrid classes yet.** Eugene wants hybrids eventually. They are parked with the planned secret recipes, after this lands.
3. **Two-tone colour: the result's element leads.** The main colour is the element the fusion produced. The accent is the other parent's element, as streaks, shards or flame marks. Example: a fire result from fire + ice parents is red with blue ice shards; an ice result from ice + fire parents is blue with flame streaks. Same-element parents give no accent.
4. **Two-tone only on legendary and mythic.** Keep it special. (An epic "teaser" was offered and not taken.)

## Approach
- **Art (follow the `mft-art-pipeline` skill):** for each body, generate all 5 class versions side by side on one Grok sheet so they read as one family. Also generate a matching greyscale *markings* layer per design (shapes only, transparent elsewhere), which the game tints with the accent element. Budget: ~25–35 images including redos (~$3).
- **Pilot first:** do the Beast line (Cinder's body) end to end and show Eugene before generating the other 4 bodies.
- **Code (`js/art.js`):** bodies are keyed `type_cls`; `GEAR_LAYOUT` and the trait/prop layers go away (keep the procedural SVG fallback). The markings layer gets a second gradient-map filter built from the accent element's palette. `BODY_ANCHORS` stays only if something still needs it (FX, Cinder).
- **Data:** creatures gain an optional `accentElement`, set in `computeChild()` only for legendary/mythic children whose parents had different elements. It must be deterministic from the sealed seed and parent snapshots (hard rule 1). This changes saved data, so: schema v7, a migration (existing creatures get no accent), and a migration test. Share strings (MFT2) need the field too, or a new format version.
- **Cinder:** an Ember Beast with no class. Pick one of the beast designs, or keep the plain body.

## Done when
- All 25 designs are in the game. A contact sheet shows every body × class × element (125) with no clipping and faces visible.
- Legendary/mythic two-element fusions show the accent. Tests cover: accent only on legendary/mythic, never on same-element parents, deterministic across a reload, survives save and share.
- `tools/check.sh` green; report in `_reports/`; NOTES and README updated.

## Out of scope
New hybrid classes, ads, balance changes.
