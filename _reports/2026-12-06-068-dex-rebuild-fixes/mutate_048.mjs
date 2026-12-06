// Report 068 (brief 048): report 066's mutation script, with the four mutations whose code text brief 048 moved
// updated (B19, M3, M4, M14), plus N1 to N9 for brief 048's own changes. Report 066: each Part B change in a scratch COPY of the game and check a test fails
// ("each test must fail before its change"). The copy is made here: the sources, tests/, tools/, assets/ and dist/.
// Usage (repo root):  NODE_PATH=$(npm root -g) node _reports/2026-12-06-066-storybook-dex-part-b/mutate_046b.mjs <empty-scratch-dir> [B1 B2 ...]
import { readFileSync, writeFileSync, cpSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const root = process.argv[2], only = process.argv.slice(3);
if (!root) { console.error('give a scratch folder'); process.exit(1); }
mkdirSync(root, { recursive: true });
for (const p of ['index.html', 'netlify.toml', 'js', 'css', 'tests', 'tools']) cpSync(join(repo, p), join(root, p), { recursive: true, force: true });
// The suite reads dist/ when it starts (the shipped-build tests); the tests run here load the sources, so a stale copy is fine.
for (const p of ['assets', 'dist']) if (!existsSync(join(root, p))) cpSync(join(repo, p), join(root, p), { recursive: true });
const GREP = 'brief 046|brief 048|unmigratable|migration: v4|smoke: every tab';
const muts = [
  // --- the species key and recording a discovery
  ['B1 a fused hybrid keeps its base key', 'js/creature.js', "return `${c.element}|${pair ? HYBRID_KEY_PREFIX + pair : c.type}|${c.cls}`;", "return `${c.element}|${pair && !c.id ? HYBRID_KEY_PREFIX + pair : c.type}|${c.cls}`;"],
  ['B2 registerDiscovery files a hybrid in a base slot', 'js/fusion.js', "  const pair = hybridPairOf(c);\n  const sig = speciesSignature(c, pair);", "  const pair = null;\n  const sig = speciesSignature(c, pair);"],
  ['B3 a hybrid entry does not hold its pair', 'js/fusion.js', "  if (pair) S.discovered[sig].pair = pair;", ""],
  ['B4 a better specimen does not bring its body', 'js/fusion.js', "entry.seed = c.seed; entry.type = c.type;", "entry.seed = c.seed;"],
  ['B5 the reveal asks about the base slot', 'js/main.js', "S.discovered?.[speciesSignature(child)]?.count === 1", "S.discovered?.[speciesSignature(child, null)]?.count === 1"],
  // --- the save step
  ['B6 schema not bumped', 'js/config.js', "schemaVersion: 10,", "schemaVersion: 9,"],
  ['B7 the step does not rebuild', 'js/save.js', "    applyDexRebuild(save);", "    save.dexV9 = JSON.parse(JSON.stringify(save.discovered));"],
  ['B8 dexV9 is not its own copy', 'js/dex.js', "save.dexV9 = JSON.parse(JSON.stringify(v9));", "save.dexV9 = v9;"],
  ['B9 dexV9 not kept', 'js/dex.js', "save.dexV9 = JSON.parse(JSON.stringify(v9));", ""],
  ['B10 no backup before the step', 'js/save.js', "const backsUp = BACKUP_BEFORE_STEPS.some(v => v >= save.version && v < CONFIG.save.schemaVersion);", "const backsUp = false;"],
  ['B11 a failed backup switches saving off (not E4)', 'js/save.js', "if (!migrationBackupKey) console.warn(`MFT: the backup before migrating ${key} could not be written; migrating anyway`);", "if (!migrationBackupKey) return lockSaving(key, 'backup-failed');"],
  ['B12 the backup never makes room for the migrated save', 'js/save.js', "  if (backupKey) {\n    try { localStorage.removeItem(backupKey); }", "  if (false) {\n    try { localStorage.removeItem(backupKey); }"],
  ['B13 the migrated save is not written at once', 'js/save.js', "  if (backsUp) persistMigrated(key, migrationBackupKey);", ""],
  ['B14 an unmigratable save is backed up twice', 'js/save.js', "`no migration from v${save.version}`, migrationBackupKey);", "`no migration from v${save.version}`);"],
  ['B15 a rebuild that throws is not marked', 'js/dex.js', "    save.dexRebuild = 'retry';", ""],
  ['B16 a rebuild that throws loses the Dex', 'js/dex.js', "    save.discovered = v9;\n    save.dexRebuild", "    save.discovered = {};\n    save.dexRebuild"],
  ['B17 the replay search has no budget', 'js/dex.js', "      if (--budget < 0) return false;", ""],
  ['B18 the migration backup is reported as a lost save', 'js/save.js', "    migrationBackupKey = writeBackup(key, raw);", "    migrationBackupKey = lastBackupKey = writeBackup(key, raw);"],
  // --- milestones and the tutorial (report 065 E5)
  ['B19 claimed discovery steps are not carried', 'js/save.js', "if (claimed[`discovery_${old}`]) claimed[`discovery_${now}`] = true;", ""],
  ['B20 discovery steps not scaled', 'js/config.js', "discoveryMilestones: [9, 24, 60, 150, 360],", "discoveryMilestones: [3, 8, 20, 50, 120],"],
  ['B21 the tutorial still says 125', 'js/ui_tutorial.js', "const SPECIES = DEX_TOTAL;", "const SPECIES = 125;"],
  ['B22 the dev kit fills base slots only', 'js/devkit.js', "for (const page of DEX_PAGES) for (const row of page.rows)", "for (const page of DEX_PAGES.slice(0, 1)) for (const row of page.rows)"],
  // --- the rebuild rule (report 065's mutations that still apply)
  ['M3 sold hybrids never replayed', 'js/dex.js', "if (answer && same) { fusions[i].child", "if (false) { fusions[i].child"],
  ['M4 hybrid-only base slots kept', 'js/dex.js', "if (count - h <= 0 && !proof) { moved.push(key); continue; }", ""],
  ['M8 trust check off', 'js/dex.js', "|| again.cls !== f.child.cls || again.rarity !== f.child.rarity) return false;", "|| again.cls !== f.child.cls || again.rarity !== f.child.rarity) { /* off */ }"],
  ['M9 dexPair honoured on real creatures', 'js/art.js', "if (c.id == null && c.dexPair) {", "if (c.dexPair) {"],
  ['M10 rebuild runs twice on its own answer', 'js/dex.js', "if (Object.keys(old).some(isHybridKey)) {", "if (false) {"],
  ['M11 shared slot keeps the hybrid as best', 'js/dex.js', "if (hybridSeeds[key].has(e.seed)) {", "if (false) {"],
  ['M14 hybrids not taken off shared slots', 'js/dex.js', "count: Math.max(count - h, 1) };", "count };"],
  // --- the storybook (now on the release build)
  ['M1 every drag turns the page', 'js/ui_collection.js', "const far = Math.abs(dx) > viewport.clientWidth * CONFIG.ui.dexSwipeFraction;", "const far = true;"],
  ['M5 no touch-action', 'css/style.css', "overflow: hidden; touch-action: pan-y;", "overflow: hidden;"],
  ['M6 keys work under a window', 'js/ui_collection.js', "if (!document.getElementById('modal-backdrop')?.classList.contains('hidden')) return;", ""],
  ['M12 arrow keys ignored', 'js/ui_collection.js', "turnPage(e.key === 'ArrowRight' ? 1 : -1);", ""],
  ['M13 hybrid cell draws base art', 'js/ui_collection.js', "cls: sp.cls, dexPair: sp.pair }", "cls: sp.cls }"],
  ['M16 drag neither captured nor its click swallowed', 'js/ui_collection.js', "viewport.setPointerCapture?.(e.pointerId);", "justDragged = NaN;", "if (justDragged) { e.stopPropagation(); e.preventDefault(); }", ""],
  ['M17 Enter does not open a focused creature', 'js/ui_collection.js', "if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); }", ""],
  ['M18 pages off screen can be tabbed into', 'js/ui_collection.js', "pages.forEach((p, n) => { p.inert = n !== bookPage; });", ""],
  ['B23 the Dex counts out of 125', 'js/ui_collection.js', "<span class=\"dim\">/ ${DEX_TOTAL} species</span>", "<span class=\"dim\">/ 125 species</span>"],
  ['B24 arrow keys need the dev kit', 'js/ui_collection.js', "if (currentTab() !== 'collection' || !document.getElementById('dex-strip')) return;", "if (!document.getElementById('devkit-btn') || currentTab() !== 'collection' || !document.getElementById('dex-strip')) return;"],
  // --- brief 048
  ['N1 a base creature in the save is not proof', 'js/dex.js', "if (count - h <= 0 && !proof) { moved.push(key); continue; }", "if (count - h <= 0) { moved.push(key); continue; }"],
  ['N2 a proved slot can keep 0 sightings', 'js/dex.js', "count: Math.max(count - h, 1) };", "count: count - h };"],
  ['N3 replay budget back to 2,000,000', 'js/config.js', "dexReplayBudget: 50000,", "dexReplayBudget: 2000000,"],
  ['N4 disagreeing replays ignored', 'js/dex.js', "      else if (dexKey(c) !== dexKey(answer) || c.rarity !== answer.rarity) same = false;", ""],
  ['N5 reached, unclaimed steps not owed', 'js/save.js', "        else if (oldFound >= old && !claimed[`discovery_${now}`]) owed[`discovery_${now}`] = true;", ""],
  ['N6 every unclaimed step owed', 'js/save.js', "else if (oldFound >= old && !claimed", "else if (!claimed"],
  ['N7 owed steps not claimable', 'js/objectives.js', "done: def.value >= step || carried,", "done: def.value >= step,"],
  ['N8 the old count measured on the rebuilt Dex', 'js/save.js', "const oldFound = Object.keys(save.dexV9).length;", "const oldFound = Object.keys(save.discovered).length;"],
  ['N9 milestone steps changed without a schema bump', 'js/config.js', "discoveryMilestones: [9, 24, 60, 150, 360],", "discoveryMilestones: [9, 24, 60, 150, 300],"],
];
let caught = 0, ran = 0;
for (const [name, f, a, b, a2, b2] of muts) {
  if (only.length && !only.includes(name.split(' ')[0])) continue;
  const path = join(root, f), src = readFileSync(join(repo, f), 'utf8');
  if (!src.includes(a) || (a2 && !src.includes(a2))) { console.log(name, '-> NOT APPLIED (text not found)'); continue; }
  writeFileSync(path, a2 ? src.replace(a, b).replace(a2, b2) : src.replace(a, b));
  let out = '';
  try {
    const r = spawnSync(process.execPath, ['tests/run.mjs'], { cwd: root, env: { ...process.env, TEST_GREP: GREP }, encoding: 'utf8', timeout: 900000 });
    out = (r.stdout || '') + (r.status && !(r.stdout || '').includes('✗') ? '\nERROR ' + String(r.stderr || r.error).slice(-300) : '');
  } finally { writeFileSync(path, src); }
  ran++;
  const ok = out.includes('✗');
  if (ok) caught++;
  console.log(name, '->', ok ? 'CAUGHT' : out.includes('All green') ? 'SURVIVED' : out.slice(-300));
  for (const l of out.split('\n').filter(l => l.startsWith('✗')).slice(0, 2)) console.log('     ', l.trim().slice(0, 150));
}
console.log(`${caught} of ${ran} caught`);
