// ============================================================================
// tests/dex_seed.mjs — the seeded Dex test script for brief 046 (storybook Dex).
//
// buildDexTestSave() runs IN THE PAGE (pass it to page.evaluate). It plays a fixed
// script through the real game functions (hatch, fuse, sell). Beside it, it keeps
// its own tally of what the Dex should hold with hybrids in their own slots:
// `truth`, made from each creature at the moment it was made, never from the ledger.
//
// Two uses:
//   - Played on today's game (save v10+), the live Dex must equal `truth`: hybrids
//     are filed under their own keys as they are made.
//   - Played on the v9 game (commit b2b98c5) it left the save frozen in
//     tests/fixtures/dex_v9_save.json, where hybrids sit in base slots. The v9 -> v10
//     save step (js/dex.js rebuildDex) must give that same `truth` from the save alone.
//     Never regenerate that file with newer code.
//
// The script covers what brief 046 asks for, and two more:
//   a base discovery; a hybrid still owned; a hybrid that was fused away; a base slot
//   that both a base creature and a hybrid filled; base slots that only a hybrid filled;
//   a hybrid that was SOLD; a hybrid waiting in the den as a pending fusion's parent;
//   a same-body fusion (not a hybrid).
// Used by tests/run.mjs and the report 065 scripts.
// ============================================================================

export async function buildDexTestSave() {
  const { CONFIG } = await import('/js/config.js');
  const state = await import('/js/state.js');
  const { makeBaseCreature, speciesName, pairOfTypes } = await import('/js/creature.js');
  const { startFusion, tryResolveFusion, registerDiscovery } = await import('/js/fusion.js');
  const { sellCreature, ensureStarterHabitat } = await import('/js/economy.js');

  state.setState(state.freshState());
  const S = state.S;
  ensureStarterHabitat();
  S.tutorial.done = true; // no free tutorial fusion: every fusion below is an ordinary one
  S.resources.coins = 1e9; S.resources.essence = 1e9;

  const truth = { base: {}, hybrid: {} }; // key -> count, as each creature is made
  const note = (c, pair) => {
    const key = `${c.element}|${pair ? 'hybrid:' + pair : c.type}|${c.cls}`;
    const side = pair ? truth.hybrid : truth.base;
    side[key] = (side[key] || 0) + 1;
    return key;
  };
  let seed = 4600;
  /** Hatch a common base creature of exactly this species (as an egg would, with a fixed seed). */
  const hatch = (element, type, cls) => {
    const c = { ...makeBaseCreature({ element, rarity: 'common', seed: seed++ }), type, cls, traits: [] };
    c.name = speciesName(c);
    S.creatures[c.id] = c;
    registerDiscovery(c);
    S.counters.eggsBought++;
    note(c, null);
    return c;
  };
  /** Fuse two owned creatures through the real pipeline and return the child. */
  const fuse = (a, b) => {
    const pair = pairOfTypes(a.type, b.type);
    const started = startFusion(a.id, b.id, state.spend);
    if (!started.ok) throw new Error('fusion refused: ' + started.why);
    S.pendingFusion.resolveAt = 0;
    const child = tryResolveFusion();
    return { child, pair, key: note(child, pair), baseKey: `${child.element}|${child.type}|${child.cls}` };
  };

  const made = {};
  // 1. Base discoveries that stay base (never touched by a hybrid).
  made.base = hatch('tide', 'crawler', 'seer');
  hatch('tide', 'crawler', 'seer'); // seen twice
  // 2. A hybrid that is still owned (Skyhoof: Avian x Beast).
  made.owned = fuse(hatch('ember', 'avian', 'guardian'), hatch('ember', 'beast', 'guardian'));
  // 3. A hybrid that is fused away (Griffkit: Avian x Pouncer), into a same-body child (not a hybrid).
  //    Brute x Guardian makes a Seer, so this hybrid sits in a base slot no base creature ever filled.
  made.fusedAway = fuse(hatch('ember', 'avian', 'brute'), hatch('ember', 'wyrm', 'guardian'));
  made.sameBody = fuse(made.fusedAway.child, hatch('ember', made.fusedAway.child.type, 'brute'));
  // 4. A base slot both a base creature and a hybrid filled: hatch the owned hybrid's own base species.
  made.sharedBase = hatch(made.owned.child.element, made.owned.child.type, made.owned.child.cls);
  // 5. A hybrid that is sold (Boltbug: Construct x Crawler): the save keeps only its parents.
  //    Tender x Seer makes a Brute: again a base slot only this hybrid filled.
  made.sold = fuse(hatch('frost', 'construct', 'tender'), hatch('frost', 'crawler', 'seer'));
  const sale = sellCreature(made.sold.child);
  if (!sale.ok) throw new Error('the sale was refused: ' + sale.why);
  // 6. A second Skyhoof of the first one's class and element, so that slot is seen twice.
  made.again = fuse(hatch('ember', 'avian', 'guardian'), hatch('ember', 'beast', 'guardian'));
  // 7. A hybrid (Ironhide: Beast x Construct) left in the den as a parent of a fusion still pending.
  made.pendingParent = fuse(hatch('grove', 'beast', 'seer'), hatch('grove', 'construct', 'seer'));
  const mate = hatch('grove', 'crawler', 'seer');
  const pending = startFusion(made.pendingParent.child.id, mate.id, state.spend);
  if (!pending.ok) throw new Error('pending fusion refused: ' + pending.why);

  const brief = x => ({ id: x.child.id, key: x.key, baseKey: x.baseKey, pair: x.pair,
    element: x.child.element, type: x.child.type, cls: x.child.cls, rarity: x.child.rarity, tier: x.child.tier, seed: x.child.seed });
  return {
    version: CONFIG.save.schemaVersion,
    truth,
    made: {
      owned: brief(made.owned), fusedAway: brief(made.fusedAway), sameBody: brief(made.sameBody),
      sold: brief(made.sold), again: brief(made.again), pendingParent: brief(made.pendingParent),
      sharedBase: `${made.sharedBase.element}|${made.sharedBase.type}|${made.sharedBase.cls}`,
    },
    save: JSON.stringify(S),
  };
}
