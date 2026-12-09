# Brief 067 mutation check: undo one rule at a time, run the brief 067 tests, expect a failure, restore.
# Run from the repo root: python3 _reports/2026-12-09-087-brief-067/mutate_067.py
import os, subprocess, sys

MUTATIONS = [
    ('M1 replay ignores the sealed boost', 'js/sparring.js',
     "spar.seed, taps, spar.boost ?? null);", "spar.seed, taps, null);"),
    ('M2 no per-action tap cap', 'js/battle.js',
     "Math.max(0, Math.min(T.perActionCap, Math.floor(Number(taps) || 0)));", "Math.max(0, Math.floor(Number(taps) || 0));"),
    ('M3 no energy cap per action', 'js/battle.js',
     "energy: Math.min(counted * T.energy * mult, T.energyCapPerAction) };", "energy: counted * T.energy * mult };"),
    ('M4 the page multiplier is trusted', 'js/battle.js',
     "return boost && Object.prototype.hasOwnProperty.call(mults, boost.charge) ? mults[boost.charge] : 1;",
     "return boost && Object.prototype.hasOwnProperty.call(mults, boost.charge) ? mults[boost.charge] : 10;"),
    ('M5 rival builders give the fighter gain', 'js/battle.js',
     "const base = f.side === 'you' ? m.gain : CONFIG.battle.rivalBuilderGain;", "const base = m.gain;"),
    ('M6 charge not used up at beginSpar', 'js/sparring.js',
     "if (charge !== null) S.items[charge] = tapChargesOwned(charge) - 1;", ""),
    ('M7 charge bought without essence check', 'js/sparring.js',
     "if (!spend({ essence: CONFIG.shop.tapCharges[key].essence })) return { ok: false, why: 'Not enough essence.' };",
     "S.resources.essence -= CONFIG.shop.tapCharges[key].essence;"),
    ('M8 no sell floor on feeding', 'js/feeding.js',
     "if (ownedCount() <= CONFIG.shop.mercyMinCreatures) {", "if (false) {"),
    ('M9 feeding climbs to mythic', 'js/feeding.js',
     "return i >= 0 && i < rarityIdx(CONFIG.rarityUp.maxRarity);", "return i >= 0 && i < rarityIdx('mythic');"),
    ('M10 rarer duplicates allowed', 'js/feeding.js',
     "|| rarityIdx(food.rarity) > rarityIdx(target.rarity)) return", ") return"),
    ('M11 traits not re-rolled', 'js/feeding.js',
     "c.traits = rollTraits(c);", ""),
    ('M12 fighting duplicate allowed', 'js/feeding.js',
     "if (inSparringRing(food)) return 'That duplicate is fighting in the Ring.';", ""),
    ('M13 no XP refund', 'js/feeding.js',
     "S.xpPool = (Number.isFinite(S.xpPool) ? S.xpPool : 0) + toPool;", ""),
    ('M14 copies per step off by one', 'js/feeding.js',
     "if (copies < need) {", "if (copies <= need) {"),
    ('M15 the step pays a discovery', 'js/feeding.js',
     "  c.copies = 0;\n", "  c.copies = 0;\n  S.resources.essence += CONFIG.economy.discoveryEssenceBonus;\n"),
    ('M16 tap pop shown for taps that do not count', 'js/ui_battle.js',
     "if (add <= 0) return; // past", "if (false) return; // past"),
]

env = dict(os.environ, TEST_GREP='brief 067')
caught = 0
for name, path, old, new in MUTATIONS:
    src = open(path, encoding='utf-8', newline='').read()
    if src.count(old) != 1:
        print(f'?? {name}: anchor not found once'); continue
    open(path, 'w', encoding='utf-8', newline='').write(src.replace(old, new))
    try:
        r = subprocess.run(['node', 'tests/run.mjs'], env=env, capture_output=True, text=True, encoding='utf-8')
        ok = r.returncode != 0
        caught += ok
        print(('CAUGHT  ' if ok else 'MISSED  ') + name)
    finally:
        open(path, 'w', encoding='utf-8', newline='').write(src)
print(f'{caught} of {len(MUTATIONS)} caught')
