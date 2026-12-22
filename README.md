# Monster Fusion Tycoon

A browser-based monster-fusion collection + tycoon game. Breed and fuse fantasy
creatures into unique hybrids, then run a menagerie that turns those creatures
into a self-sustaining economy — grind it, expand it, optimise it.

**How this repo is worked:** agents do the building, files do the remembering, `tools/check.sh` decides when work is done, a fresh agent reviews it, and Eugene makes the calls that are hard to undo. Money, odds and saves hide the worst bugs.

## Run it

```
cd monster-fusion-tycoon
python3 -m http.server 8000
# open http://localhost:8000
```

No build step, no dependencies, no network calls, no console errors.
Vanilla HTML + CSS + JS (ES modules). All persistence is `localStorage`.

## Deploy

`netlify.toml` publishes `dist/` and serves the game page at `/`. The game's address is **https://monsterfusion.ebontidestudios.com** (brief 085; plan report 100 E3; written once, in `moved.html`'s `mft-moved-to` meta). The Netlify site is linked to this repo, so every merge to `main` goes live there within a minute.

**The old address (brief 085):** https://monster-fusion-0125bf.netlify.app is frozen after the move. Its site publishes `dist-moved/` (`node tools/build-single.mjs --moved`, committed and rebuilt by `check.sh`): the hand-over page (`moved.html` + `js/moved.js`, no game code) at `/` and at `/monster-fusion-tycoon.html`, `sw.js` = the kill worker (`tools/sw.kill.js`, ADR 0012, so a phone holding the old worker drops it and loads the hand-over page), `_headers` (all no-cache) and `_redirects` (any other path → the page). The page reads the stored save as the boot loader does and offers **Take my save**: it opens the new address with the save code in the fragment (`#import=MFTS1.…`, never sent to a server). It also links to the new address and offers Export (file or code). The stored save at the old address is never changed. Cache headers come from `dist/_headers`, written by the build (brief 040); `bash tools/check_deploy.sh <url>` checks what a deploy actually sends.

**What ships (brief 028, ADR 0011):** `dist/monster-fusion-tycoon.html` (code, CSS and image tables; under 1 MB, enforced by `check.sh`), the picture files `dist/assets/creatures/{256,128}/<key>.webp` (each under 60 KB) and `dist/assets/game/` (the vinyl library), and `dist/sw.js` (offline cache). Creature pictures load only when their card nears the screen, and each is cached the first time it's shown, so the game works offline after the first play. `node tools/build-single.mjs --offline` makes the old everything-in-one file in `dist-offline/` (not committed) for emailing or archiving. If a shipped worker ever breaks, `node tools/build-single.mjs --kill-sw` builds the recovery release: its `sw.js` (`tools/sw.kill.js`) deletes the game's caches and unregisters itself, and the page never registers (brief 038, ADR 0012; deploying it needs Eugene's approval).

## The game

- **Base species: 5 × 5 × 5 = 125.** Every creature is an **element** (Ember,
  Stone, Frost, Tide, Grove) × a **body type** (Beast, Pouncer, Avian, Galloper (key `crawler`),
  Construct) × a **class** (Brute, Guardian, Tender, Seer, Trickster). The set
  is finite and knowable; dice, traits, growth and lineage depth keep
  individuals varied inside it.
- **Hybrid species: 250 more, 375 in all** (brief 046, ADR 0013). A creature
  fused from two different bodies is a hybrid species: element × hybrid family
  (10) × class. It has its own Dex slot and never fills a base slot.
- **Names follow the art** (brief 029; catalogue renamed 18 Dec 2026). A creature is "<body name> <class>",
  e.g. "Cindermira Brute" (`BODY_NAMES`). Body names (element: Beast, Pouncer, Avian, Galloper, Construct):
  Ember Cindermira, Emberpurr, Flarelark, Cinderwyn, Sparkwick; Stone Cragmira, Pebblepurr, Crystlark, Quartzwyn,
  Gravelwick; Frost Rimemira, Snowpurr, Frostlark, Flurrywyn, Icewick; Tide Reefmira, Tidepurr, Reeflark, Surfwyn,
  Bubblewick; Grove Mossmira, Bloompurr, Leaflark, Thistlewyn, Twigwick. A creature fused from two different
  bodies draws that pair's hybrid image and takes the pair's family name
  (`HYBRID_FAMILY_NAMES`, no element in it), whichever body it rolls: Avian +
  Pouncer **Griffkit**, Pouncer + Beast **Chimurr**, Pouncer + Galloper
  **Purrtrot**, Pouncer + Construct **Ticklepaw**, Avian + Beast **Cloudhorn**,
  Avian + Construct **Clocklark**, Avian + Galloper **Skyfoal**, Beast +
  Construct **Brasshorn**, Beast + Galloper **Bramblehoof**, Galloper + Construct
  **Cogcolt** ("Griffkit Seer"). Saved creatures and the ledger keep the name they were made with; every old name
  is in `RETIRED_BODY_NAMES` and shows as today's name. The den preview names the family before you
  fuse. Its body line reads "Avian × Pouncer". The UI
  shows names through `displayName()` (creature.js), worked out at render time
  from config and the art's pair, so creatures saved with Wyrm-era names show
  the current ones (the stored name is never changed). Share strings carry no
  lineage, so an imported hybrid draws its body image and takes that body's name.
- **Fusion Chamber** (bottom tab "Fusion"; internal key `den`, launch rename 17 Dec 2026) — pick two parents (the roster sorts by newest, level,
  fusion depth, rarity or power and filters by element), pay coins + essence, watch the
  ritual resolve. Parents are consumed. The child resolves **one axis at a time**:
  - *Element* follows the cycle Ember → Stone → Frost → Tide → Grove → Ember.
    Same element is kept, apart from the small base mutation chance
    (`CONFIG.fusion.baseMutationChance`, 4%, plus the Trickster bonus) that
    applies to **every** pairing, same-element included. A **feeds** pair (neighbours) gives the fed element
    plus a stat bonus. An **overcomes** pair (two apart: Ember > Frost,
    Stone > Tide, Frost > Grove, Tide > Ember, Grove > Stone) is ⚡ volatile:
    dice between the parents, a chance to mutate into a third element, a stat
    surge and a rarity bonus. (On a 5-cycle every distinct pair is one or the
    other, so the "weighted dice" fallback never fires with real elements.)
  - *Body type*: same is kept, otherwise 60/40 for the rarer parent's
    (higher rarity, then higher tier; a full tie is a 50/50 coin flip).
  - *Class*: a learnable, symmetric 5×5 recipe table (`CLASS_RECIPES`).
  Rarity can spike, stats inherit with variance. The outcome is sealed the
  moment you press Fuse (seeded RNG — no save-scumming). The den previews the
  odds on every axis, straight from the same `fusionOdds()` the roll uses.
- **Classes are tycoon roles**: 🪓 Brute earns ×1.3 but bills ×1.6 upkeep;
  🛡️ Guardian adds happiness to its whole habitat; 🧺 Tender cuts its own and
  its habitat-mates' upkeep; 🔮 Seer improves base-egg odds while on exhibit
  (still common/uncommon only) and rarity spikes as a parent; 🎭 Trickster
  raises a fusion's mutation chance. Numbers in `CONFIG.classes`.
- **Menagerie** — creatures live in biome habitats you build, upgrade, and
  decorate. They earn passively, scaled by rarity, happiness, habitat quality,
  and traits. **Meadows are sanctuaries**: residents bill zero upkeep (exotic
  rare+ creatures earn only 50% there) — the safe sandbox where a new player
  can buy eggs and fuse without going broke. **Elemental habitats** pay far
  more via biome-match happiness and theming, but charge maintenance whether
  or not the creature earns — powerful monsters are a liability unless placed
  deliberately. A Keeper's Advisor names every money-loser and why.
  🪄 **Auto-place** moves everyone out of the reserve pen, rarest first, into
  an element-matching habitat when one has room, otherwise any open slot.
- **Traits** — passive boons (auras, multipliers, fusion perks) and burdens
  (Ravenous upkeep, Tyrant sourness). Commons have none, uncommon and rare
  roll one boon, and epic+ carry boons *and* burdens
  (`CONFIG.traits.countsByRarity`). Legendary+ always has a burden: the strongest creature in the game is net-negative if you just
  hoard it. Some boons are biome-conditional (Nightbloom/Sunborn/Tidebound
  only fire in their matching habitat), tying the trait roll to placement.
  Effect sizes are in `CONFIG.traits.effects`; names, icons and biome locks
  are in `traits.js`, which builds the help text from the CONFIG numbers.
  Full list in the in-game ❓ help.
- **Shop** — eggs hatch common/uncommon only (fusion is the rarity engine;
  price creeps up; free when you're down to <2 creatures — the anti-softlock
  mercy rule), element eggs (pick the element for +50%,
  `CONFIG.shop.elementEggSurcharge`), radiant eggs (guaranteed rare+, locked
  until 15 fusions; the Shop shows their odds, rare 70%, epic 25%, legendary 5%,
  from `radiantEggOdds()`, the function that rolls them), lossy
  resource exchange (coins ⇄ essence ⇄ relics, below), and permanent staff hires
  gated behind progression. The **monster shop** (brief 087, ADR 0016) sells
  copies of two common base species a 4-hour rotation, to feed up a breed:
  rotation `r` = the window number, the 125 base species in a seeded shuffle
  per cycle (each once a cycle, never a hybrid, never twice in a row), each
  copy seeded from (rotation, slot, copy) and shown before the buy;
  `CONFIG.shop.rotating`: 4,000 coins or 40 essence a copy, at most 5 a slot a
  rotation. It lists the next 6 rotations and answers "when is my species
  next?". The clock guard holds: a clock moved back sells nothing new. Habitats can be upgraded, decorated, re-biomed,
  and expanded; creatures can be sold/retired for coins.
- **Bestiary goal** (22 Dec 2026, `goal.js`, `ui_goal.js`): tapping a "?" shows the owned pair with the best real
  chance of that species (every chance from `fusionOdds()`), or why no pair can make it yet, and pins it as the one
  goal. "Review this pair" only fills the Fusion Chamber's slots. The Bestiary also suggests one new species within
  reach; the home screen shows the goal; finding it clears it with a small celebration.
- **Favourites** (`favourite.js`): free. A favourite can't be sold, used as a fusion parent or fed to another; it can
  be fed, trained, moved and spar. Refused in the logic (`sellCreature`, `canFuse`, `cantFeedWith`), not the screens.
- **Trained parents**: fusing one asks first, naming what is lost and the exact XP that reaches the pool.
- **Collection** — the storybook Dex: 375 species, 75 an element. Each
  element is a book of three pages (Base, Hybrids I, Hybrids II; five rows of
  five classes) turned by swipe, drag, the arrows, the dots or the arrow keys.
  Base rows are body types; hybrid rows are families, named even before any is
  found. Undiscovered species show as "?". (Hidden secret recipes are a
  planned later pass.)
- **Objectives** — date-seeded dailies + lifetime milestones. Milestones pay
  relics; the Shop can also forge one from `CONFIG.shop.relicCostEssence`
  essence or sell one for `relicCostCoins` coins (1 every 12 hours).
- **The economy floor** (brief 076, save v12; Eugene 10 Dec). Each currency
  has one job: **coins run the menagerie** (eggs, fusions, habitats, upkeep),
  **essence is time and fusions** (fusions, trainer lessons), **relics are
  rare** (staff, radiant eggs). Every coin, essence and relic change goes
  through `grant()` / `spend()` in `wallet.js` with a reason; they refuse a
  negative, zero, fractional or NaN amount, and a test fails if any other
  module writes `S.resources` (upkeep, which bills fractions of a coin, goes
  through `drainUpkeep()`; Collect pays the pool's whole coins and keeps the
  fraction). **The 4-hour clock:** window `w = floor(UTC seconds / 14,400)`
  (`CONFIG.limits.windowSeconds`, the same rotation the shop will use). Each
  allowance refills by one refill at each new window and holds at most 2
  refills (`maxStoredRefills`); the relic buy has its own 12-hour period,
  holding 1. Daily objectives, the daily reward and `fullFightsPerDay` stay
  daily.

  | What | Rate | Limit |
  |---|---|---|
  | Coins → essence | 100 coins each (`essenceCostCoins`) | 10 per window, holds 20 |
  | Essence → coins | 25 coins each (`coinsPerEssence`) | none |
  | Forge relic | 120 essence (`relicCostEssence`) | none |
  | Break relic | 40 essence (`essencePerRelic`) | none |
  | Coins → relic | 12,000 coins (`relicCostCoins`) | 1 per 12 hours, holds 1 |
  | Collect essence | 1 a press (`essenceTricklePerCollect`) | 2 per window, holds 4 |
  | Ring paid wins | as before | 1 per window, holds 2 |

  Every round trip loses value (tests). The Shop, the Ring and the
  Menagerie show each limit as "7 of 20 left · refills in 2h 14m"; Help's
  "How money works" ends with the exchange table, drawn from `CONFIG`.
  **The clock guard** (report 093 F3): `S.clock.maxSeen` is the latest time
  the game has seen (each tick, boot and save). A clock more than
  `CONFIG.clock.backwardsToleranceSec` (600 s) behind it starts no new window
  or day and pays no offline time, and offline time counts from the later of
  `lastSeen` and `maxSeen`; an allowance's window number only moves forward,
  so stepping the clock back and forth can't refill twice. A forward jump
  can't be caught offline: it gets at most 2 refills of each allowance, one
  day's dailies and 2 hours of offline income (login will settle it).
  The guard holds for at most `CONFIG.clock.holdMaxSec` (86400 s, 24 hours by
  the device clock) from when the game first sees the clock behind: `maxSeen`
  comes down to that point, and when the hold ends the device clock is
  accepted (a window or day stored later than `maxSeen` comes back to now,
  refilling once and starting a new day). While it holds, the limit lines say
  "your clock moved back" instead of a refill time (brief 079, review 099 F2).
  A day only moves forward: a local date that sorts before the stored one (a
  time-zone change) starts no new dailies or XP fights (`dayMayTurn()`, brief
  079, review 099 F1).
- **Lineage** — every fusion is recorded in an append-only ancestry ledger
  (`S.lineage`, childId → parent snapshots, ~0.4 KB of JSON per fusion — a
  1000-fusion save spends ~400 KB of the ~5 MB localStorage budget). The 🌳
  button on any creature opens its family tree: focus creature at top, each
  ancestor pair indented beneath, walking back to wild-born roots (🥚).
  Ancestors still alive in the menagerie get a 🏡 jump button; consumed ones
  render from their snapshots, art regenerated deterministically from stored
  seeds. Generations beyond grandparents collapse behind native `<details>`
  expanders, so the vertical layout never overflows at 390px. A creature's
  Gen number (1 + max parent gen) shows in its modal and the tree header.
  Lineage is local history — it does not travel in share strings.
- **Trainers** (trainers brief, Eugene 20 Dec 2026; `CONFIG.trainers`) — one
  trainer per element island (Ember, Stone, Frost, Tide, Grove; none in the
  Meadow). A trainer stands on its island once any habitat of that element has
  a Keeper; tap it (or "Visit" in the zone panel) for its lesson window. It
  teaches a monster **of its element** three lessons on the element special
  (Ring button 4), which every monster still has from the start as before:
  lesson 1 at Lv 5 (×1.15 power), lesson 2 at Lv 10 (×1.3 power, ×0.9 cost),
  lesson 3 at Lv 15 turns it into the element's **signature move** (Inferno
  Burst, Landslide, Blizzard, Riptide, Thorn Citadel) with the same move id,
  so replays hold. All three: the card shows **⭐ Mastered**. Prices in
  coins + essence (400 + 10, 1,500 + 30, 5,000 + 80); the player's **first
  lesson ever is free**. Rivals take no lessons. The **trainers' XP pool**
  (`S.xpPool`: Tend +10, fusion and feeding refunds) is spent at any trainer
  on any monster, up to its next level a tap. Not during that monster's
  fight. A milestone track ("Trainer lessons taken": 1, 5, 15) and a one-time
  Cinder hint point the way to the first lesson.
- **Sparring Ring** (🥊 tab, brief 006) — 1v1 auto-battles against seeded AI
  rivals. Pick one of your creatures; a rival of the same rarity and tier
  (stats copied × `opponentStatMult` ± variance, random species) steps up.
  Each creature has **4 moves** from what it already is: its element's
  *builder* and *special*, plus its class's two specials (Brute: Heavy Slam,
  Armour Break · Guardian: Bulwark, Taunt · Tender: Mend, Cleanse · Seer:
  Weaken, Foresight · Trickster: Energy Drain, Switcheroo), 20 moves in all.
  Builders fire on their own and add a little **energy** (0–100, faster with
  charm): 10 for the keeper's fighter, 25 for a rival (brief 067). The keeper
  **taps the energy bar** to fill it: each tap adds 4 × the fight's charge
  multiplier toward the fighter's next move, only the first 4 taps of a move
  count and taps add at most 25 a move, so an auto-clicker gets nothing a keen
  player can't. **Tap charges** (one charge since brief 076: ×5 for 10 essence) are bought
  in the Ring before a fight; one is chosen per fight, sealed into the fight
  when it starts (`S.battle.active.boost`) and used up then, win, lose or walk
  away. Bar taps count on **basic turns only** (brief 069): the move is
  chosen from the energy before the taps, and on a move where a special
  fires the taps add nothing and aren't recorded. The fight shows **four
  buttons in a fixed order**: 1 the basic (lit as "auto"), 2 and 3 the
  class's moves, 4 the element special. The keeper **taps** a special to
  fire it on the next move (within a beat when it's already the fighter's
  turn, brief 073); tapping 1 Basic cancels it. **Counter-moves** (brief 073,
  Eugene's E8): the rival picks each move one action ahead. When that is its
  element special, its big move, it **signals** it ("Winding up" on its card,
  only when it can pay for it) and the hit lands `windup.powerMult` ×2.3. One
  class move per class **answers** it and glows while it stands: Guardian
  Bulwark blocks 80%, Brute Heavy Slam breaks it if it lands first (the move
  and its cost are lost), Seer Foresight dodges it and shows the rival's next
  2 moves, Tender Cleanse stops its after-effect, Trickster Energy Drain takes
  the energy it needs so it fizzles. A countered rival is **exposed** (×2
  damage for 3 of its actions). **Timing** (brief 081): an answer move used on
  a wind-up hits or heals `windup.timedBonus` ×1.5 ("Perfect timing!"); used
  with no wind-up, the rival is **fired up** and gains `windup.firedUp` 70% of
  the move's cost as energy, so answering beats pressing it whenever it's
  affordable. Cleanse heals 20%. Element specials cost ×1.5 (75, Rockslide 90)
  and rivals copy stats × 0.65. Hits shake the card, crits flash, damage and
  heal numbers float, and the bar shows a tap the moment it lands. Stats:
  vitality → HP, power → damage, charm → energy gain + crit. The element
  cycle matters: an element that overcomes the other hits ×1.3, the reverse
  is resisted ×0.8. Traits become ring passives (Prodigy +damage, Fragile
  −HP…; biome traits stay habitat-only), so legendaries carry a real
  trade-off. A **win** pays coins (`coinsBase` + `coinsPerTier` per tier) and
  essence while a paid win is left (the `paidWins` allowance: 1 every 4 hours,
  up to 2 saved up; brief 076, was 5 a day); losing costs nothing. The fighter **earns nothing** in its habitat while it fights.
  Fights are seeded: the same seed, specials, bar taps and charge replay the
  same fight (ADR 0009); the payout re-runs the simulation from the stored
  seed + taps, with the multiplier read from the sealed boost, never the page. Leaving
  mid-fight (or reloading) walks away with no reward and no penalty. Each
  creature's moves, HP, energy gain and crit show in its detail view.
- **Feeding duplicates** (brief 067, `docs/design/ring-and-growth.md` 2a) —
  from a creature's window, "Feed a duplicate" lists owned creatures of the
  same species (`speciesSignature()`, base or hybrid) that are not rarer and
  not fighting. The fed one is used up (25% of its lifetime XP goes to the XP
  pool); after 2 (common), 3 (uncommon), 4 (rare) or 5 (epic) the creature
  moves one rarity step up: each stored stat +8, traits re-rolled from its
  seed at the new rarity, `copies` back to 0, the Dex best specimen updated
  (no discovery bounty). Feeding stops at legendary (mythic stays a fusion
  prize), pays no coins and is refused at or below the sell floor
  (`mercyMinCreatures`), exactly like selling. The dialog shows the new
  rarity's upkeep before it confirms.
- **Sharing** (hidden for launch: `CONFIG.ui.sharing` false, 17 Dec 2026) — export any creature as an offline share string / URL; import
  and view someone else's (view-only: imports never join your game).

## Rendering choice: DOM + inline SVG

The game is management-UI-heavy (panels, lists, shops, logs) — DOM handles that
natively with layout and accessibility for free. Creature art is procedural
**inline SVG**: deterministic geometry derived from each creature's own data
(element, type, class, rarity, seed), composed in layers: body (5, by type) →
element palette (5) → class gear (5) — 15 parts that cover all 125 base species.
(This procedural SVG is now the fallback only; the shipped art is 25 body ×
class designs × 5 element palettes, see Art below.)
The layers are independent functions in `art.js` (`BODIES`, `paletteFor`,
`GEAR`), so a final style (vinyl toy or papercut/sticker) can replace them
part by part. SVG scales crisply at any size, costs
nothing to cache, and swaps trivially for real raster art later. Canvas would
buy nothing here and cost us layout.

## First run: Cinder's tutorial

A new keeper starts with **500 coins** and meets **Cinder**, an Ember Beast in a
speech bubble, who walks them through every core action by having them do it:
Collect → the Den → the Shop → buy an egg (the first is free) → tap the egg to
hatch it → Auto-place → pick two parents and Fuse (the first fusion is free and
takes 5 s) → place the newborn → build a habitat → the ⚙️ menu. Each step
spotlights the real button and blocks other taps so nobody gets lost. After the
goodbye, Cinder "almost forgets" a parting gift of **800 coins** (peak-end
effect). Skipping pays the gift too. Progress is saved, so a reload resumes the
tour. ⚙️ → *Tour with Cinder* replays it as a relaxed tour (Next on every
step, no rewards repeated). Every egg hatches by tapping it
(`CONFIG.tutorial.hatchTaps`).

**Ring tour (brief 008).** The first time a keeper opens the 🥊 Ring tab (after
the first-run tour is over), Cinder walks them through their first fight,
written for people who have never played a game: what the Ring is (friendly,
losing costs nothing) → pick a fighter → the 4 moves (one automatic, three
specials) → Spar! → the health and energy bars → the rival → elements (who
beats whom, listed from the cycle) → the specials light up when energy is
ready; when the rival is winding up, the class move that answers it glows
(brief 073) → what a win pays / rematches are free → ⚙️ replay → *Let's
fight!*. Strict order: the fight holds completely still for the whole tour and
only starts when the keeper taps *Let's fight!*; Cinder then steps aside for
the fight and the result. ⚙️ → *Ring tour with Cinder* replays it any time; it
always starts from the top.

## Folder structure

```
monster-fusion-tycoon/
  index.html         — page shell, tab layout, modal/toast containers
  css/style.css      — all styling (theme via CSS custom properties; the shared depth tokens `--depth-*` / `--light-*` and the faux 3D menus block, brief 091, docs/design/faux-3d.md)
  js/
    config.js        — THE tuning file: every balance knob, grouped & commented
    rng.js           — seeded deterministic RNG (mulberry32, FNV-1a hashing)
    creature.js      — creature model, species naming, base revenue/upkeep
    traits.js        — passive boons/burdens + aggregated effect queries
    art.js           — generateCreatureArt() async boundary (vinyl-toy art; procedural SVG fallback)
    art_assets.js    — GENERATED: the art in assets/ as inline WebP (tools/art/build_game_art.py)
    art_creatures.js — GENERATED: manifest (key -> source, hash) of the creature pictures in assets/creatures/{256,128}/ (tools/art/build_creature_art.py)
    fusion.js        — deterministic fusion + discovery log registration
    economy.js       — habitats, happiness, revenue/maintenance tick, offline
    shop.js          — eggs, resource exchange (limited per window), radiant odds, staff logic
    rotating_shop.js — the rotating monster shop: seeded 4-hour rotation, copies, schedule (brief 087, ADR 0016)
    wallet.js        — the one place currencies change: grant(), spend(), spendCost(), drainUpkeep() (brief 076)
    limits.js        — the 4-hour clock: window numbers, allowances, the moved-clock guard (brief 076)
    feeding.js       — feeding duplicates: a same-species copy moves a creature one rarity step up (brief 067)
    growth.js        — creature levels 1-15 from XP, growth stage and stat boost (brief 058)
    trainers.js      — the element trainers: presence (a Keeper on the island), lessons, the XP pool spend
    ui_trainers.js   — the trainer's lesson window and Cinder's one-time trainer hint
    lineage.js       — the append-only ancestry ledger (S.lineage)
    objectives.js    — dailies + milestones logic
    battle.js        — Sparring Ring simulation: pure, seeded (moves, rivals, one action per step)
    sparring.js      — Sparring Ring state: start/settle a fight, rewards once, paid-win allowance, record
    save.js          — schema-versioned localStorage + migrations
    legacy.js        — pre-v5 → 5/5/5 remap (shared by save migration + MFT1 import)
    share.js         — share-string encode/decode (view-only imports)
    transfer.js      — save transfer: export file and code, import checks (brief 082, ADR 0014)
    net.js           — the one network module: Supabase sign-in and the cloud save row (brief 094, ADR 0017)
    accounts.js      — sign-in and cloud saves: upload timer, the save choice, newer-version guard (brief 094)
    payments.js      — the cash store's game side: grants from the server record only, claimed once (brief 096, ADR 0018)
    ui_store.js      — ⚙️ → 💎 Store: seven items, days of play, the month's spending, one confirm per purchase (brief 096)
    state.js         — single owner of mutable state (S) + shared helpers
    ui.js            — UI core: tab registry, cards, modal, toasts, formatting
    ui_menagerie.js  — Menagerie tab
    ui_islands.js    — brief 092: the Habitats tab's habitats as faux 3D floating islands (swipe strip, 3/4 and 5/5 views, residents standing on each island); `islandArt()` is the one function island art replaces; under `CONFIG.ui.islands`
    ui_den.js        — Breeding Den tab
    ui_battle.js     — Sparring Ring tab + the fight screen (tap specials)
    ui_shop.js       — Shop tab
    favourite.js     — the favourite lock (22 Dec 2026)
    goal.js          — the Bestiary goal: best owned pair, why not, suggestion (22 Dec 2026)
    ui_goal.js       — the goal window, Bestiary goal line and celebration
    ui_collection.js — Collection tab: the storybook Dex (+ import box)
    dex.js           — storybook Dex (brief 046): the 375-species list and pages, and the Dex rebuild the save's 9 → 10 step runs once (ADR 0013)
    ui_objectives.js — Objectives tab (+ claimable badge)
    ui_share.js      — share/import modals, #c= URL handling
    ui_transfer.js   — Settings: Export save, Import save, Restore backup
    ui_account.js    — Settings → Account: sign in, account state, "which save do you want to keep?" (brief 094)
    ui_help.js       — "How to play" guide (⚙️ menu)
    ui_lineage.js    — the 🌳 family-tree view
    ui_money.js      — Cinder's one-time currency hints (brief 053)
    ui_hatch.js      — tap-to-hatch reveal for every egg
    ui_card.js       — the showcase card (briefs 047, 090): a creature as a collectible card with a faux 3D tilt, in the creature window, hatch reveal, Dex window and shop copy preview; `mountShowcase()` in ui.js. Brief 102: small, still list cards in the menagerie grid and on the Dex pages (`opts.list`, `mountListCard()` in ui.js)
    ui_tutorial.js   — Cinder's guided first run (spotlight + speech bubble)
    main.js          — bootstrap + 1s game loop + autosave
    devflags.js      — dev kit on/off (?dev=1) and which save slot is live (brief 027)
    devkit.js        — the dev kit panel: gallery, spawn, fusion tester, time, saves (see DEVKIT.md)
  tests/run.mjs      — Playwright regression suite (node tests/run.mjs)
  tests/fake_supabase.mjs — a local fake of the Supabase API the accounts tests run against (brief 094)
  supabase/migrations/ — the cloud_saves table, row-level security and its guard trigger (brief 094; not run anywhere yet)
  tests/dex_seed.mjs — the seeded Dex script (brief 046); tests/fixtures/dex_v9_save.json is the save it left on the v9 game (frozen)
  tools/build-single.mjs — builds dist/: the page, picture files and sw.js (from tools/sw.template.js); --offline for one file; --kill-sw for the kill switch (tools/sw.kill.js, ADR 0012); --moved for dist-moved/, the old address's hand-over build (brief 085)
  tools/measure_islands.cjs — brief 092: frame times while swiping the islands (3/4 and 5/5), sitting on the Habitats tab and switching to it, islands on vs off, on the phone profile (shipped build)
  tools/measure_menus.cjs — brief 091: tab-switch build and paint times and frame times while tapping through the tabs, faux 3D off vs on, on the phone profile (shipped build)
  moved.html, js/moved.js — the old address's hand-over page (brief 085; built only into dist-moved/)
```

Module rule: `state.js` owns all mutable state; logic modules mutate it through
their own functions; `ui_*.js` renders and calls logic — no stray globals.

## CONFIG tuning knobs (`js/config.js`)

Everything a designer would tune, in one block, grouped:

| Group | What lives there |
|---|---|
| `CONFIG.fusion` | fusion coin/essence costs + per-tier scaling, resolve time, stat variance (±25%), per-tier stat growth, max tier, and the per-axis rules: feeds stat bonus, volatile odds/mutation/stat/rarity bonuses, base mutation chance, the rarer-parent type weight and the full-tie type weight |
| `CONFIG.classes` | Brute revenue/upkeep multipliers, Guardian happiness, Tender upkeep cuts, Seer egg luck + rarity bonus, Trickster mutation bonus |
| `CONFIG.economy` | economy v14 (brief A, on trial): per-rarity earnings and upkeep per minute, +4% a level, the three happiness bands (Grumpy/Content/Joyful and their multipliers, Joyful chest +25%), Tend (+20 happiness, +10 pool XP once per island per 4 h), chest size by Keeper level and Keeper prices and unlock, vitality upkeep discount, happiness drivers (biome match, crowding and the fill where it starts, charm, decorations), offline cap (4 h; chests are the real cap) + the shortest absence reported, the longest live tick, starting resources |
| `CONFIG.creatures` | base egg/starter stat roll (min, range, + per rarity step) |
| `CONFIG.traits` | how many boons/burdens each rarity rolls (`countsByRarity`) and every trait's effect size (`effects`) |
| `CONFIG.rarity` | rarity ladder, spike/downgrade odds, per-rarity UI colors, egg odds |
| `CONFIG.habitats` | base capacity, capacity/quality per level, upgrade cost + exponential growth, new-habitat cost + growth, decoration cost/slots, themed-exhibit bonus, re-biome cost, sanctuary biomes + the exotic revenue cut, the rarity where "exotic" starts, biome list |
| `CONFIG.shop` | egg price (+50 an egg, capped at 1,000), element-egg surcharge, mercy rule, all exchange rates (deliberately lossy; brief 076: buy essence 100, sell 25, forge 120, break 40, `relicCostCoins` 12,000), radiant egg price/gate/odds, staff prices/effects and unlock gates, `rotating` (brief 087: the monster shop's slots, rarity, `copyCoins` 4,000, `copyEssence` 40, `copiesPerRotation` 5, `scheduleRotations` 6) |
| `CONFIG.limits` | the 4-hour clock (brief 076): `windowSeconds` 14,400, `maxStoredRefills` 2, and `allowances` (each `refill`, `periodSeconds`, `maxStoredRefills`): `buyEssence` 10, `collectEssence` 2, `paidWins` 1, `buyRelic` 1 per 43,200 s holding 1 |
| `CONFIG.clock` | the moved-clock guard: `backwardsToleranceSec` 600, `holdMaxSec` 86400 (the longest it holds) |
| `CONFIG.objectives` | daily count + rewards, the possible targets per daily kind, milestone thresholds, relic payout |
| `CONFIG.battle` | Sparring Ring: HP/damage/energy/crit formulas, matchup ×1.3/×0.8, rival scaling + AI chance, fight length cap, `windup` (brief 073: `chance` 0.75 the rival picks its big move when it can pay, `powerMult` 2.3, `exposed` ×2 for 3) and each class answer as `moves.*.answer`, UI pacing `stepMs`/`fireMs`/`signalSteps`, the 20 moves (`moves`, `elementMoves`, `classMoves`), trait passives, win rewards (paid wins: `CONFIG.limits.allowances.paidWins`), `rivalBuilderGain` 25 and `tap` (brief 067: `energy` 4 a tap, `perActionCap` 4 taps, `energyCapPerAction` 25 (brief 070; was 40), `multipliers` (one since brief 076: `tapX5` ×5); the fighter's builders give their `moves.*.gain` 10), and `xp` (brief 058): XP a settled fight gives the fighter (`win` 30, `loss` 12; walking away gives nothing) for the first `fullFightsPerDay` (15) fights a day, all creatures together |
| `CONFIG.growth` | creature levels (brief 058, `docs/design/ring-and-growth.md` 2b): `maxLevel` 15, `stageMinLevel` (kid from 6, teen from 11), the XP curve (`xpBase` 40 × `xpGrowth` 1.25 per level), `statPerLevel` 0.03 (stats are read × (1 + 0.03 × (level − 1)) for revenue, happiness and the Ring, ×1.42 at level 15; fusion and upkeep read the stored stats), `fusionXpRefund` 0.25 (share of the parents' lifetime XP a fusion pays into the XP pool), `feedXpRefund` 0.25 (the same for a fed duplicate, brief 067) |
| `CONFIG.trainers` | the five element trainers (trainers brief, 20 Dec 2026; `js/trainers.js`, `js/ui_trainers.js`): one per element island, present once a habitat there has a Keeper; names, titles and greetings (placeholders); `lessons` (Lv 5 / 10 / 15, coins + essence, power and cost multipliers; the third swaps in the element's `signature` move); `firstLessonFree`; the Mastered label. Pictures: `assets/world/trainers/` (`tools/art/cut_trainers.py`), named in `js/world_art.js` `TRAINER_ART` |
| `CONFIG.rarityUp` | feeding duplicates (brief 067): `copiesPerStep` (common 2, uncommon 3, rare 4, epic 5) and `maxRarity` (legendary); a step adds `creatures.baseStatPerRarity` to each stored stat |
| `CONFIG.tutorial` | Cinder's farewell gift, the free tutorial fusion's length, taps to hatch an egg |
| `CONFIG.ui` | presentation: `faux3d` (true; brief 091: raised panels, windows, tab bar, currency bar, shop and Ring frame, press-down primary buttons; false puts the flat look back everywhere), `islands` (true; brief 092: the Habitats tab as floating islands; false brings the list back) with `islandViewDefault`, `islandBobMs`, `islandBobPx`, `islandTurnMs`, `islandSwipeFraction`, `islandTapSlopPx`, `islandEdgeDrag`, timings (fusion reveal pops, how often the empty-treasury warning may show) |
| `CONFIG.cards` | showcase cards (briefs 047, 090; presentation, not balance): `enabled` (true; false puts the plain picture back everywhere), `lists` (true, brief 102: the menagerie grid and the Dex pages show small, still list cards; false, or `enabled` false, gives the old tiles and cells), the tilt (`maxTiltDeg`, `parallaxPx`, `edgePx`, `shadowPx`, `perspectivePx`, `spring`, `damping`), the glare and foil sheen (`glareTravelPct`, `glareMax`, `foilTravelPct`, `foilRest`, `foilMax`, `foilFrom` rare), and the blurb word lists (`blurb.element`, `blurb.body`, `blurb.cls`) |
| `CONFIG.save` | localStorage key, **schemaVersion**, autosave interval |

Identity data sits below CONFIG in the same file: `ELEMENT_CYCLE` +
`ELEMENTS` (icons, palettes), `TYPES`, `CLASSES`, the `CLASS_RECIPES` table,
`BODY_NAMES` (25 element × type names; the class is the title, e.g.
"Cindermira Brute"), and the `LEGACY_*` maps used to remap pre-v5 data.

## The `generateCreatureArt()` boundary (`js/art.js`)

All creature visuals come from **one** async function:

```js
generateCreatureArt(creature) -> Promise<{ kind: 'svg', svg } | { kind: 'url', url }>
```

It composes the **vinyl-toy art** (assets/, generated in Grok) as one SVG:
element FX behind, then the creature's **body × class design** (25 hand-designed
greyscale creatures, `assets/designs/`, the class grown into the anatomy — no
worn gear or props), recoloured by an SVG gradient-map filter to the element
palette. The map's darkest stop is the dark-plum outline (#2A2238) for every
element; only the procedural fallback outlines in each element's dark tone. **Two-tone:** a creature with an `accentElement` (legendary/mythic
fusions of different-element parents, see Save schema) also draws its
markings layer (`assets/markings/`, cut from the same render so it lines up)
through a second gradient map built from the accent element. Class-less Cinder
uses the plain Beast body. The images are inline WebP data
URIs in `js/art_assets.js`; the build writes them out as files in `dist/assets/game/` (brief 028), and the game
still works over file://. If any layer is missing, the old procedural SVG is
drawn instead. Callers always show the loading shape first (GLOSSARY) and swap in the art
when the promise resolves; the game is fully playable if art never loads.

**Changing the art:** replace files in `assets/`, run
`python3 tools/art/build_game_art.py`, then rebuild the bundle. A body × class
sheet from Grok (5 designs side by side, markings in flat magenta #FF00FF) is
cut with `python3 tools/art/process_class_sheet.py <sheet.jpg> <body>`; the
source sheets are kept in `assets/_reference/`.

**To wire a real image API (e.g. xAI Grok Imagine) later:**
1. Stand up a *server-side proxy* that holds the API key and exposes an
   endpoint like `POST /art { prompt }` → image URL. The key never ships to
   the client (see the `// TODO: route through server proxy` marker in art.js).
2. Replace the body of `generateCreatureArt()` with a fetch to that proxy,
   building the prompt from `creature.element / type / cls / rarity`, and
   resolve `{ kind: 'url', url }`.
3. Done — no caller changes. `mountArt()` in ui.js already renders both kinds,
   keeps the loading shape on failure and retries (brief 039), and caches by creature identity.

## Save schema

- The save is the whole state object from `state.js` (resources, creatures,
  habitats, pending fusion, discovery log, upgrades, counters, objectives,
  `lastSeen` for offline progress).
- Key: `mft_save`; current **schemaVersion: 16**.
- Migrations live in `save.js` (`MIGRATIONS[fromVersion]`), run forward one
  version at a time on load. v1→v2 backfilled creature `traits` (rolled
  deterministically from each creature's seed, so migrated saves match fresh
  rolls); v2→v3 added the discovery/upgrade lifetime counters; v3→v4 added
  the lineage ledger (empty on migration — pre-v4 fusions were never recorded,
  so existing creatures read as Gen-1 roots); v4→v5 is the 5/5/5 restructure
  (below); v5→v6 added `tutorial` (Cinder's first run). Existing saves are
  marked done with every new-player reward already used, so nothing about an
  old save changes. v6→v7 (brief 005) allows an optional creature
  `accentElement`; existing creatures get none. v7→v8 (brief 006) adds the
  `battle` record (`wins`, `losses`, `streak`, `bestStreak`, `dailyDate`,
  `dailyWins`, and `active`: the fight in progress, cleared on load);
  nothing else changes. v8→v9 (brief 008) adds `battle.tour` (Cinder's Ring
  tour: `done`, `step`, `base`), pending for every keeper so existing players
  meet it on their next Ring visit. v9→v10 (brief 046) gives hybrid species
  their own Dex slots (below). v10→v11 (brief 058) adds creature levels and
  every field the Ring and growth builds need (below). v11→v12 (brief 076) is
  the economy floor (below). v12→v13 (brief 087) adds `shop`, the rotating
  shop's state: `r`, the latest rotation the shop has seen, and `bought`, the
  copies bought from each slot in it (the step sets the rotation of the load
  time and nothing bought; it re-files nothing, so it writes no backup).
  v13→v14 (economy brief A, 17 Dec 2026) is the island economy: each habitat
  gains its chest `{ keeper, pool, kW, kBanked, tendW }` (pool 0, Keeper 0, or
  1 on every island when the save had bought the Auto-Collector); the global
  `collectPool` is paid into the purse (whole coins) and removed, as is
  `upgrades.autoCollector`; `trainers` `{}` is added (trainers brief B); each
  creature's `skills` gains its class's two moves at rank 1, so existing
  creatures keep all four moves. It backs up first. Coin balances are otherwise
  untouched. This release is the new rollback floor.
  v14→v15 (trainers brief, 20 Dec 2026) makes `trainers` `{ taught, hinted }`
  (lessons taken, the first being free; Cinder's trainer hint shown) and
  carries `xpPool` as the trainers' XP pool (a broken value becomes 0). Lessons
  are kept in `creature.skills` as `{ id: <element special>, rank: 1..3 }`, so
  no creature changes in the step. It backs up first.
- **v15→v16: player protection** (22 Dec 2026, ADR 0022). Every creature gains `favourite` (false), `target` (the
  Bestiary goal: a Dex key or null) and `battle.coached` (false) are added, and tap charges are retired: each one held,
  and the one an active fight had used, is paid back once as 10 essence, `items` is removed and that fight is closed
  unscored. Backed up first. On every load and import a `favourite` that isn't exactly `true` is false, a `target` that
  isn't an unfound species is null, and stray `items` are dropped without paying.
- **v9→v10: the Dex rebuild** (brief 046, ADR 0013). The Dex (`discovered`) is
  keyed by `speciesSignature()`: `element|type|cls` for a base species,
  `element|hybrid:<pair>|cls` for a hybrid species (the pair is the two body
  keys sorted, e.g. `avian_beast`; a hybrid entry also holds `pair`). Up to v9
  a hybrid was filed under the body it took after. The step keeps that log
  whole as `dexV9` (never changed afterwards) and rebuilds `discovered` from
  the creatures, the lineage ledger and the log (`rebuildDex()` in `dex.js`):
  each hybrid it can prove gets its slot, a base slot only hybrids filled goes
  back to undiscovered, a shared slot keeps the base sightings. A base slot
  whose base creature is still in the save stays found whatever the counts say
  (brief 048). The species total can go down (two hybrid-only base slots can
  become one hybrid slot; accepted, report 067 F1). A sold hybrid
  is found by replaying its sealed fusion (at most `CONFIG.save.dexReplayBudget`
  seeds tried); one that can't be proved gets no
  slot and its base slot stays found. Nothing is paid and nothing else in the
  save changes, except that a claimed discovery milestone also counts as
  claimed at its new step (the steps were scaled for 375), and a step reached
  but not claimed under the old numbers is marked owed at its new step in
  `objectives.milestonesOwed`: claimable at once, once (brief 048). If the rebuild
  throws, the Dex stays as it was and the save is marked `dexRebuild: 'retry'`.
  Before the step the save as stored is copied to `mft_save.backup.<stamp>`;
  if that fails the save migrates anyway, and the migrated save is written at
  once (giving up that backup if it only fits without it).
- **v10→v11: creature levels** (brief 058, `docs/design/ring-and-growth.md`
  section 3). New fields: on each creature `level` (1-15), `xp` (into the
  current level), `xpTotal` (lifetime XP, for the fusion refund), `copies` and
  `skills` (`[]`); on each habitat `fixture` (null); top level `xpPool` (0),
  `items` (`{ tapX3, tapX5, tapX10 }`, 0 each) and `clock.maxSeen` (the load
  time); `battle.xpFights` (full-XP fights today, reset with `dailyWins`;
  a fight on at migration gets `boost: null`); `bestLevel` on each Dex entry;
  and the counters `levelUps`, `feeds`, `skillsLearned`, `xpEarned`,
  `teensRaised` (0). Only `level`, `xp`, `xpTotal`, `xpPool`, `xpFights`,
  `bestLevel`, `levelUps`, `xpEarned` and `teensRaised` were used by build A;
  build B (brief 067) uses `copies`, `items`, `battle.active.boost` and
  `feeds`; the rest wait for build C, so none needs a further save change.
  Each creature starts at the level that keeps the picture it showed under
  v10, from a tier → level table frozen in `save.js` (`TIER_LEVEL_V11`, never
  read from `STAGE_TIERS` or `CONFIG.growth`):

  | Fusion tier | Stage under v10 | Level after v11 |
  |---|---|---|
  | 1-3 | baby | 1 |
  | 4-6 | kid | 6 |
  | 7+ | teen | 11 |

  XP 0 into that level and `xpTotal` 0: nothing is paid for the levels given
  (no XP, no fusion refund, no teen milestone; the "Creatures raised to teen"
  ladder starts at 0). **Existing creatures keep their stage and get its growth
  boost from the first v11 load** (Eugene, review 081 E1, accepted as a thank-you
  to existing players): a migrated kid reads its stats ×1.15 and a teen ×1.30,
  so it earns about 17% and 34% more coins/sec straight away. A Dex entry's
  `bestLevel` is its best specimen's tier through the same table, raised by any
  owned creature of that species. Pending-fusion parent snapshots, the lineage
  ledger and `dexV9` are not touched; a snapshot with no `level` is drawn at its
  tier's stage. Lineage records written from v11 on keep each parent's
  `level` when it was fused away (report 080 E3); older records are never
  rewritten. Before the step the save as stored is copied to
  `mft_save.backup.<stamp>` once (`BACKUP_BEFORE_STEPS` was `[9, 10]`), as for
  v9→v10. Once v11 is live the production rollback floor moves to that release.
- **v11→v12: the economy floor** (brief 076). New fields: `limits` (the
  4-hour allowances, key → `{ left, w }`: what is left and the window it was
  last refilled for; each starts with one refill's worth, from a table frozen
  in `save.js`, `LIMITS_V12`: `buyEssence` 10, `collectEssence` 2, `paidWins`
  1, `buyRelic` 1, never read from `CONFIG.limits`); `rev` (0, +1 on every
  save), `deviceId` (32 random hex digits) and `grantsApplied` (`[]`), the
  last three unused until cloud saves and the store, added now so the format
  changes once (report 093 Part 1 b). `items` becomes `{ tapX5: n }`: **every
  charge held carries over as one ×5 charge** (×3, ×5 and ×10 alike; a fight
  on at migration keeps its boost as `tapX5`). `battle.dailyWins` is dropped
  (paid wins are the `paidWins` allowance). `clock.maxSeen` is kept and read
  from now on. Creatures, the ledger, the Dex and every balance are untouched.
  The save as stored is backed up first (`BACKUP_BEFORE_STEPS` is
  `[9, 10, 11]`). Once v12 is live the production rollback floor moves to that
  release.
- **A save the game can't use is never overwritten** (brief 035). A save
  from a newer version switches saving off for the session and stays
  untouched. An unreadable or unmigratable save is copied to a new
  `mft_save.backup.<stamp>` first (the last `CONFIG.save.maxBackups` written
  are kept; the stamp is the write time, or one past the newest stamp if that
  is later, so a phone clock that once ran ahead can't make old backups
  outlive new ones). Old backups are pruned down to `maxBackups - 1` before
  the write, so a full store makes room (brief 036). If the copy still can't
  be written, saving switches off. While saving is off for that reason, ⚙️ → Start over first
  starts a download of the save as `mft-save-<time>.json` (the raw text as
  stored), then asks the keeper to check they have the file (the page can't
  see whether a download worked) and offers 📋 Copy save text, saying it
  deletes the only copy in the browser. Only a confirm deletes it and turns
  saving back on, and only if the stored text is still exactly what was
  offered (another tab may have written since); Cancel changes nothing. While saving is off
  for a newer-version save, Start over deletes nothing: it repeats the
  "reload or update the game to get it back" message. The old single
  `mft_save.backup` key is left alone.
- **No production rollback past PR #20.** Never roll Netlify production back
  to a deploy from before PR #20: that code backs a newer save up to the
  single `mft_save.backup` key and then saves a fresh game over it. A rollback
  that's ever needed goes to Eugene first (ADR 0004).
- **Two-tone accent** (`accentElementFor()` in fusion.js): set at fusion only,
  for `CONFIG.fusion.twoToneRarities` (legendary, mythic) when the parents'
  elements differ. The result's element leads; the accent is the other
  parent's element. If the element mutated away from both parents, parent A
  (the den's first slot) supplies the accent. Pure, no dice, so it is sealed
  with the rest of the fusion.
- **v4→v5 remap** (`legacy.js`, maps in `config.js`). Elements: fire/light →
  Ember, earth/shadow → Stone, air/storm → Frost, water → Tide, nature → Grove;
  a multi-element creature takes its most common remapped element (ties broken
  from its seed). Archetypes → body + class: Drake → Wyrm Brute, Wyrm → Wyrm
  Seer, Serpent → Wyrm Trickster, Fang → Beast Brute, Stag → Beast Guardian,
  Imp → Beast Trickster, Moth → Avian Seer, Sprite → Avian Tender, Kraken →
  Crawler Brute, Basilisk → Crawler Guardian, Golem → Construct Guardian,
  Wisp → Construct Tender. Ids, seeds, stats, tier, rarity and traits are
  untouched; names are recomputed and the old one kept as `legacyName`. The
  lineage ledger keeps every record — snapshots are remapped in place — and
  the discovery log is re-keyed (merging entries that land on one species).
  Old elemental habitats convert to the matching new biome.

## Share-string format

```
MFT2.<payload>.<checksum>
```

- `MFT2` — format tag + version (v5 creatures).
- `<payload>` — base64url-encoded JSON of the creature's identity fields:
  `seed, element, type, cls, tier, rarity, stats, parents`, plus optional
  `accentElement` (still MFT2: older readers ignore it; on import it is kept
  only for legendary/mythic and when it differs from the element).
- Old `MFT1` strings (`elements, archetype`) still import: they are remapped
  by the same `legacy.js` code as old saves. Malformed strings of either
  version fail with a readable reason, never an exception.
- `<checksum>` — FNV-1a hash of the payload, base36 — catches paste mangling.
- Share URL = game URL + `#c=<string>`; the hash is parsed on boot, shown in a
  viewer modal, and cleared. Adopting costs essence (scaled by tier + rarity).
- Traits and species name are *not* encoded — they re-derive deterministically
  from the seed on import.
- Decoding validates and clamps every field (external input).
- **Future online gallery seam:** `share.js` is the module a gallery would
  build on — POST the same string to a server, list + import identically.
  Nothing in this build assumes a backend exists.

## Save transfer (brief 082, ADR 0014)

Settings (⚙️) has **Export save**, **Import save** and **Restore backup**. Unlike a share string (view-only), an
import or a restore **replaces** the save: it always asks first and always backs the current save up first.

- **File** (`.json`): `{ "mftSaveTransfer": 1, "exportedAt": <ms>, "version": <n>, "checksum": <base36>, "save": {…} }`;
  `checksum` is FNV-1a of `JSON.stringify(save)`.
- **Code**: `MFTS1.<payload>.<checksum>`; `<payload>` is base64url of the gzip (`CompressionStream`) of
  `JSON.stringify({ exportedAt, save })`, `<checksum>` FNV-1a (base36) of `<payload>`, so a typo is caught.
- A plain save file (the download offered before deleting an unreadable save, brief 036) imports too, with no date.
- **Import:** the input is read and dry-run through the boot loader's own tidy, migration and backfill path
  (`checkSaveObject()`, on a copy, no storage). Refused, changing nothing: a newer version (with a message), a bad
  checksum, a damaged or cut-short code, anything that isn't a save. Otherwise it shows creatures, coins, essence,
  relics, the save version and the export date and asks "Replace your current save?". On yes, `replaceSave()` saves
  the game in memory, copies it to a new `mft_save.backup.<stamp>` (brief 035 path; nothing changes if that fails),
  writes the import with a new `deviceId`, stops this page saving, and reloads: the boot loader adopts it (migrations
  included).
- **Restore backup** lists the kept backups (date written, creature count; one that can't be read can't be restored),
  asks first, and restores through the same `replaceSave()` (so the current save is backed up first). A restore
  keeps the backup's `deviceId` (same browser).
- **Boot fixes** (reviews 067, 070): a creature entry that isn't a creature (`null`, or an object with no `stats` or
  `rarity`: brief 085, report 105 E3) is dropped at load and in the import check, and a version written as digits
  (`"9"`) counts as that number.
- **Backups and transfers** (brief 085, report 105 E1): the backup pool (`CONFIG.save.maxBackups`) is shared by
  unreadable saves, updates, imports and restores. An import or a restore never prunes a backup that can't be read
  (the oldest readable one goes instead; the backups for an unreadable save or an update keep brief 036's oldest-first
  rule, so a full store can make room), and when the pool is full the import and restore
  confirms name the backup that will be removed (date, creatures).
- **Export while saving is off** (brief 085, report 105 E2): Export refuses, saying why, when the save is from a newer
  version or another tab has saved (the game in memory isn't the keeper's save then); when the save couldn't be read or
  backed up it offers the stored save exactly as stored instead.
- **Arriving from the old address** (brief 085): a `#import=<code>` fragment opens Import save with that code (same
  check, summary and "Replace your current save?"); the fragment is cleared from the address bar at once, whether the
  code is imported, refused or cancelled. Cinder's tour doesn't open over it.

## Accounts and cloud saves (brief 094, ADR 0017): built, switched off

`CONFIG.accounts.enabled` is `false` until Eugene has made the Supabase project; off, the game is exactly as before
(no Account button, no request, no timer). Switched on (with `supabaseUrl` and the public `anonKey`):

- **Sign in:** ⚙️ → 👤 Account → email → "Email me a link" (Supabase magic link, no password), or "Continue without an
  account". The link is PKCE-bound (brief 101): the page keeps a random secret and sends only its hash, so the link
  works only in the browser that asked for it. It comes back with `?code=…`, swapped once with that secret and then
  cleared from the address; session tokens arriving in the address are refused (nothing signed in, nothing sent). The
  sign-in is kept under `mft_account` (outside the save, never exported), with the account's last stamp kept across a
  sign-out so signing back in here doesn't ask which save to keep. Settings shows signed in / signed out, the
  last upload and why nothing uploads (offline, waiting for a choice, newer cloud save).
- **Cloud save:** one row per keeper (`cloud_saves`: the whole save as jsonb, plus version, rev, creatures, coins, last
  played, device id, stamp). The local save is the source of truth while playing; a copy uploads every
  `uploadEverySeconds` (only when it changed) and as the page hides, never in the tick.
- **At sign-in:** no cloud save → upload; another save → both shown (creatures, coins, last played): "Keep this
  device's" backs the cloud save up in this browser first, then writes over it; "Keep the cloud save" backs this
  browser's save up first and loads the cloud one through `replaceSave()` (reload, new `deviceId`); "Decide later"
  uploads nothing.
- **Never written over:** each write is filtered on the stamp it last saw and on `version <= ours`, so another
  device's newer save or a newer game's save is never overwritten (the page asks again or says why). A database
  trigger refuses a lower version too.
- **Offline:** nothing changes for play or saving; uploads wait and go when back online.
- **Server:** `supabase/migrations/20261211000000_cloud_saves.sql` (table, RLS: own row only, no deletes; trigger). No
  Netlify Function is needed for this; no server secret is in the client.

## Cash store (brief 096, ADR 0018): built, switched off, Stripe test mode

`CONFIG.payments.enabled` is `false` (and needs accounts on); off, there is no Store button and no request. The server
side is three Netlify Functions in `netlify/functions/` (logic in `netlify/lib/payments_core.mjs`), which refuse
everything unless the site's environment variables say `PAYMENTS_ENABLED=true` with a Stripe **test** key (`sk_test_…`);
a live key is refused in this build.

- **Catalogue:** the seven items of `docs/design/store-and-ads.md` section 3, prices and contents in one server-side
  file, `netlify/lib/catalogue.mjs` (proposals until the price re-model). The page shows what the `store` function sends
  and only ever sends an item id: never a price.
- **Buying:** ⚙️ → 💎 Store (signed in) → an item → one confirm (item, price in AUD, the month's total after it) →
  `create-checkout` builds a Stripe Checkout Session from the catalogue → Stripe's hosted page → back to `?checkout=done`,
  which only makes the game ask the server (it grants nothing).
- **Granting:** `stripe-webhook` checks Stripe's signature (and test mode, the amount, currency, item and keeper of a
  session it made) and on `checkout.session.completed` marks the purchase paid and makes one grant per session (a
  replay grants nothing). The game asks `store` on load, after a sign-in and after a checkout return; it claims new grants
  under a claim id kept in `mft_store` before asking (a lost answer is retried with the same id), adds them through
  `wallet.js` and records their ids in the save's `grantsApplied` (schema 12 field) in the same save.
- **Lasting items:** the starter pack (once per account; its founder banner) and Lantern Night are read from the
  purchase record, never from the save. Lantern Night is also earned at `CONFIG.payments.themeEarnedAtSpecies` (60)
  species. The banner and the theme's look are not drawn yet (placeholders, brief 096 report).
- **Limits:** A$100 a month per account (Australia's month), counting paid purchases and checkouts still open, enforced
  by `create-checkout`. A full refund marks the purchase refunded: an unclaimed grant is cancelled and a one-off item
  goes; essence and relics already applied stay (design 6d). A dispute pauses purchases on the account.
- **Server:** `supabase/migrations/20261213000000_payments.sql` (`purchases`, `grants`, `stripe_events`; RLS on with no
  policy: only the functions' service-role key reads or writes them). Not run anywhere yet.

## Tests

```
node tests/run.mjs
```

A self-contained Playwright suite (starts its own static server; needs only
the `playwright` package): smoke across every tab at 390px with zero console
errors, the 5/5/5 fusion rules (every feeds/overcomes pair, every recipe cell,
determinism, 125 unique base names and 50 hybrid names), the v4→…→v10 and v7→v8 migrations with lineage, the storybook Dex and the v9→v10 Dex rebuild on a frozen v9 save (brief 046), the Sparring Ring (20 moves, same seed + taps = same fight, energy bounds, element advantage, trait passives, tapping beats idling, rewards paid once with a daily cap, fighters stop earning, the ring UI at 390px), two-tone accents (legendary/mythic only, sealed, survives save + share), Cinder's
tutorial played through by tapping (and skipped), share
strings (MFT2, MFT1, garbage), balance guards (no early coin bleed, radiant
egg gate untouched, eggs never rare+ even with Seers), a 60-fusion playtest,
and the dist bundle over `file://`. Rebuild the bundle before running it. The review-cleanup tests add a
static scan that keeps balance numbers in CONFIG, radiant eggs unlocking at
exactly 15 fusions, rare+ creatures in a meadow, and 390px checks on the
creature modal, the lineage tree and the den preview.

## Security / content rules honored

- No API keys or secrets anywhere in shipped files.
- No external fetches, CDNs, or copyrighted art — everything is generated
  in-page from the creature's own data. The one exception is `js/net.js` (ADR 0017): with
  `CONFIG.accounts.enabled` on, it calls the game's own Supabase project (sign-in, the keeper's cloud save) with the
  public anon key only.
- Sharing is fully offline (string/URL encoding, no server).
