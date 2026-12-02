# 012: Sparring Ring (brief 006)

Branch `feature/sparring-ring`. Screenshot of a fight at 390px: `2026-11-29-012-sparring-ring.png`.

## Done
- **New 🥊 Ring tab** (6th tab). Pick a creature, see its 4 moves and what a win pays, tap **Spar!**. The fight plays in a dialog: both creatures' art, HP and energy bars, status icons, a short fight log, and three special buttons.
- **Auto-battle with taps.** The element builder fires on its own every 0.75 s and fills energy. Tapping a special queues it for your next move (it fizzles to a basic if you can no longer afford it). The rival picks its own specials from the seed.
- **20 moves**: each element has a builder and a special (burn, big hit, chill, lifesteal, thorns), each class has two (Brute: Heavy Slam, Armour Break · Guardian: Bulwark, Taunt · Tender: Mend, Cleanse · Seer: Weaken, Foresight · Trickster: Energy Drain, Switcheroo). All numbers are in `CONFIG.battle`.
- **Stats**: vitality → HP, power → damage, charm → energy gain and crit. **Element cycle**: overcomes = ×1.3 damage, the reverse = ×0.8. **Traits as passives**: boons help (Prodigy +10% damage, Frugal cheaper specials…), burdens hurt (Fragile −20% HP, Hoarder dearer specials…). Biome traits stay habitat-only.
- **Rivals**: same rarity and tier as your fighter, stats copied × 0.88 ± 10%, random species, all from the seed.
- **Rewards (your approved default)**: a win pays 25 🪙 + 10 per tier above 1, plus 3 💠, for the first 5 wins a day. Losing costs nothing. Leaving mid-fight or reloading = no reward, no penalty, not counted. Win/loss record and streaks are kept.
- **Fighters stop earning**: `revenuePerSec()` is 0 for the creature in the ring (upkeep unchanged; commons and meadows still pay none). A fusion that finishes during a fight waits until it ends so the reveal doesn't cover the ring.
- **Moves on cards**: the creature detail view has a "Sparring moves" panel (4 moves with costs, HP, energy per basic, crit chance, ring passives). In-game help has a Sparring Ring section.
- **Determinism (ADR 0009)**: `battle.js` is pure (no DOM, no `S`, no `Math.random`). Same seed + same taps = same fight. Payout re-runs the simulation from the stored seed + taps, so it can't disagree with the rules.
- **Save v8**: adds `S.battle` (wins, losses, streak, bestStreak, dailyDate, dailyWins, active). The v7→v8 step only adds that record; creatures and the lineage ledger are untouched (tested).
- **Tests**: 5 new groups (v7→v8 migration, 20 moves + determinism + energy/HP bounds over 150 fights, element advantage + trait passives + tapping beats idling, rewards paid once + daily cap + loss free + fighter stops earning + balance guard, the ring UI end to end at 390px). Smoke/layout now include the Ring tab. `tools/check.sh`: 32 groups green.

## Follow-up from Eugene's play-test (29 Nov)
- **Big win banner**: a gold "VICTORY!" card with a bouncing trophy, falling confetti, the reward in large pills (+25 🪙, +3 💠), the win streak, and a **Fight again** button. Screenshot: `2026-11-29-012-banner-win.png`.
- **Losses are never called losses**: a purple card titled "So close!", "Nearly had it!" or "Almost!" when the rival was at 35% HP or less (it says how low), otherwise "What a fight!", "Good scrap!" or "Great effort!". Each has a tip and a **Rematch** button. The ring's record says "close calls" instead of "lost". Screenshot: `2026-11-29-012-banner-close.png`.
- New test: plays up to 16 fights to see both banners, checks neither ever says lost/loss/defeat, and checks for no overflow at 390px.

## Balance notes
- Simulated 2,000 fights per rarity: a keeper who taps specials wins about 58–67%, one who never taps about 39–48%. Fights last ~20 actions (~15 s).
- Guard test: a full day of paid wins even at max tier (5 × 135 🪙) is less than one hour of the weakest common's base income, so battles never out-earn habitats. Early game: 125 🪙 + 15 💠 a day at most.

## Interpretations (Eugene to confirm)
- Element matchups also *resist* (×0.8 when the defender overcomes the attacker); the brief only named the bonus.
- Upkeep keeps billing while a creature fights (only its revenue stops). Fights are ~15 s, so it's tiny.
- "Switcheroo" swaps your debuffs onto the rival and takes its buffs (thorns, foresight, shield).

## Needs Eugene
- Merge the PR (a merge deploys). Play a few fights on the deploy preview and say if the pace (0.75 s per move) or the 5 paid wins a day feel right; both are one number in `CONFIG.battle`.
