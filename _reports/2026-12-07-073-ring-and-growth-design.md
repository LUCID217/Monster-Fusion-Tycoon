# 073: Brief 052: Ring and growth design (paper only)

Branch: `chore/after-046`, not pushed. Production deploys this run: **0**.
Check: see the last line of this report.

## Done
- **`docs/design/ring-and-growth.md`** covers the brief's items 1 to 10, with `file:line` for every claim about today's game.
- **The proposal in short:**
  - A creature gets its species from a fusion or an egg, then climbs two ladders.
  - **Levels 1 to 15** come from sparring XP (30 a win, 12 a loss, full XP for 15 fights a day). They set the stage (baby 1-5, kid 6-10, teen 11-15) and give up to +42% to stats where they're read. Fusion still reads the stored stats, so growth never compounds.
  - **Rarity** still comes from the fusion dice, which are frozen for the 9 → 10 save step. On top of that, feeding 2/3/4/5 duplicates of the same species moves a creature one step, as far as legendary. Mythic stays fusion-only, which gives Eugene's "5 tiers".
  - The **tap-to-fill** energy bar has a per-action cap, so an auto-clicker gains nothing a keen player can't. Multipliers are essence charges, one per fight.
  - **Five trainers** teach their element's special as a learned move (slots at levels 6 and 11).
  - **One fixture per habitat** (fusion cost, production, sparring power or XP), each entering one named formula.
  - **An XP pool** that can't take a creature across a stage line, so kid and teen are always reached in the Ring.
  - Today's "T3" stays as **fusion depth** and leaves the cards.
  - **One save change, schema 11**, with every field for all three build briefs.
- **Found while reading:**
  - The 250 hybrid species have **one picture each and no kid or teen**. That's 500 pictures missing for stage cards (E7). All 375 base stage pictures exist and are approved.
  - Any fixture or boost must stay out of `fusionOdds()`. The 9 → 10 step replays old fusions with today's dice (ADR 0013), so a boost read from the save inside the odds would change that replay.
- **Housekeeping:** brief 052 marked done and committed (it was untracked). `NOTES.md` and the milestone line in `CLAUDE.md` are updated.
- **Nothing else changed:** no code, test, `CONFIG`, save, art or prompt-file change.

## Blocked
Nothing.

## Needs Eugene
Worst first. Reply like "E1 A, E2 A, …".

- **E1 Save schema 11, and the level each existing creature starts at.** This is one-way, so it needs your sign-off.
  - A (recommended): the level that keeps today's picture. Tier 1-3 starts at level 1, tier 4-6 at level 6, tier 7+ at level 11, with no XP or relics paid for those levels. Nobody's teen turns back into a baby.
  - B: everyone starts at level 1, and today's look is kept as a floor in a separate field. More fields, and a "level 1 teen" to explain.
  - C: everyone starts at level 1 with no floor. Teens turn back into babies.
  - Whichever you pick, review 067 F6 (an old open page overwrites a newer save) must be fixed first, or a v10 tab could wipe levels.
- **E2 How duplicates raise rarity.**
  - A (recommended): fusion still rolls rarity as today. Feeding duplicates of the same species into one creature also moves it up a step (2, 3, 4, 5 duplicates a step), as far as legendary. The duplicate is used up, and mythic stays fusion-only. Feeding is refused at the sell floor, so the free-egg loop stays closed.
  - B: duplicates are only counted per species (the Dex count), not used up. That's free progress from every egg, which is a loop.
  - C: only duplicates raise rarity, and fusion stops rolling it. That breaks the frozen dice (the 9 → 10 replay) and takes away the reason to fuse.
- **E3 The level a fused child starts at.**
  - A (recommended): level 1 (a baby), with 25% of the parents' lifetime XP going to the XP pool. This matches your "fuse or hatch, then level up by sparring".
  - B: half the parents' average level, capped at kid.
  - C: level 1 with nothing back.
- **E4 What today's "T3" becomes.**
  - A (recommended): cards show "Lv 7 · rare". Tier stays as data (fusion cost, time and the tier-12 stop) and is shown as "Fusion depth 3" in the creature window, the den and the lineage tree.
  - B: cards show "Lv 7 · T3 · rare", which is three numbers.
  - C: level replaces tier everywhere. That changes fusion costs and the frozen dice.
- **E5 Stage band edges.**
  - A (recommended): baby 1-5, kid 6-10, teen 11-15, so a creature grows on reaching 6 and 11.
  - B: baby 1-4, kid 5-9, teen 10-15, so a creature grows on reaching 5 and 10. Teen is then the longest band.
- **E6 Tap energy multipliers.**
  - A (recommended): ×3, ×5 and ×10 are charges for one fight, bought with essence (5, 12, 30). Taps count up to 4 an action and 40 energy an action. Builders give 10 on their own (was 25), and the rival keeps 25.
  - B: permanent multipliers bought with relics. That's power creep, and it spends the scarce currency.
  - C: a separate tap bar outside fights that trains XP. That's a second mechanic, and the Ring stays as today.
- **E7 Hybrid kid and teen art (500 pictures don't exist).**
  - A (recommended): a hybrid shows its one picture at every level. Its Dex window shows the picture once with stage chips (baby ✓, kid 🔒, teen 🔒) instead of silhouette cards. No art cost.
  - B: commission 250 kid and 250 teen hybrid pictures through the art pipeline. That's weeks of runs and review.
  - C: hybrids don't level at all. That's two rules for players to learn.

Not decisions, but needed before brief C: names and looks for the five element trainers. Their portraits are art-pipeline work.

The numbers in section 9 of the design are proposals. They get tuned in the build briefs.

## Build plan (from the design, section 10)
1. **Brief A:** fix F6 first. Then levels, save v11 (every field), the Dex stage cards, fight XP and the card label. Risk: high (the save). Needs E1, E3, E4, E5, E7.
2. **Brief B:** tap energy and charges, and feeding duplicates. Risk: medium (the fight replay and the economy). Needs E2, E6.
3. **Brief C:** trainers, habitat stores and fixtures, and the XP pool. Risk: medium. Needs the trainer characters.

Brief 047's Part B comes after brief A. The economy tutorial (053) is separate and gets an XP card after brief C.

## Playbook
- **Design briefs: grep the art pack before promising art-driven UI.** Counting the keys in `js/art_creatures.js` showed in a minute that hybrids have no stages, which settled a whole design section. Worth a line in the design-brief template: "list the assets each new screen needs, and check they exist".
- **Frozen code paths constrain later design.** A migration that replays game logic (here the 9 → 10 Dex rebuild) freezes that logic for every later feature. Design briefs should read the "Frozen" notes in the ADRs first.

## Check
Passed: `bash tools/check.sh` gave 112 tests, `All green.`, `CHECK: OK`, exit 0. `dist/` is unchanged.
