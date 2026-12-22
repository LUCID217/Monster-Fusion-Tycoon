# 0021: The Ring is about reading the rival and countering it

**Date:** 2026-12-22 · **Status:** Accepted (Eugene played the prototype and liked it) · **Builds on:** ADR 0009 (seeded, replayed) · **Replaces:** tapping the energy bar, tap charges, four buttons and "fired up" (briefs 067, 069, 073, 081)

**Decision:**
- **Choose knowing the rival.** The lobby shows the rival, its element and its big move before the keeper picks a fighter. The rival comes from a seed the lobby holds; New rival draws another, and choosing a fighter only rescales it.
- **Energy is automatic.** Basics charge it. The keeper has three actions: the class **counter**, the other class skill and the element special. An action is queued for the fighter's next turn and a second tap cancels it.
- **The counter works only on a warning.** The rival warns one action before its element special. Used in time the counter blocks, interrupts, dodges, wards or drains it, and the rival is left exposed. `exposeRival()` is the one place a counter is counted, so one that did nothing is never counted.
- **Every fight has a warning early on.** Until its first warning a rival keeps to basics and saves for its big move. It isn't hidden help: the same rule holds in every fight, and the rival still gets its move.
- **A warning never throws away the keeper's choice.** What was queued stays queued and is named; one tap on the counter replaces it.
- **The first warning is a lesson.** It waits until the keeper answers (`S.battle.coached`), and in such a fight energy is topped up to the counter's cost. "Practise the counter" and Cinder's Ring tour bring it back. A practice is a normal fight with the normal caps, so it never pays extra.
- **What is sealed:** `S.battle.active` = id, creatureId, seed, startedAt, coach, rival. `finishSpar()` replays from that and the choices alone. A rematch passes the same rival; `isRivalFor()` accepts it only if the seed really makes it for this fighter, now or at a level it has passed.
- **No ad between a result and a rematch or practice.** The break point is on closing the result only (ADR 0020).

**Why:** under the old rules more tapping barely helped and the special alone won 71% of fights, so there was little to decide. Now the wins come from answering warnings and spending the energy that is left over. Win rates over 10,000 level-1 commons: doing nothing 16%, half the warnings 71%, only the counter 78%, all of it 89%. The test "ring balance" holds the bands.

**Don't:** sell or gift anything that changes a fight, count or pay from what the page showed, clear the keeper's queue for them, let a counter work off a warning, or add a second timing for warnings beside `CONFIG.battle.warningMs`.
