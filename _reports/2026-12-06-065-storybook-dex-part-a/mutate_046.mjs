// Report 065: break the brief 046 Part A code in a scratch COPY of the game and check the two new tests fail.
// Usage: NODE_PATH=$(npm root -g) node mutate_046.mjs <copy-of-repo> [M1 M2 ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
const root = process.argv[2], only = process.argv.slice(3);
const muts = [
  ['M1 every drag turns the page', 'js/ui_collection.js', "const far = Math.abs(dx) > viewport.clientWidth * CONFIG.ui.dexSwipeFraction;", "const far = true;"],
  ['M2 drag click not swallowed', 'js/ui_collection.js', "if (justDragged) { e.stopPropagation(); e.preventDefault(); }", "if (false) { e.stopPropagation(); e.preventDefault(); }"],
  ['M3 sold hybrids never replayed', 'js/dex.js', "if (same) { fusions[i].child", "if (false) { fusions[i].child"],
  ['M4 hybrid-only base slots kept', 'js/dex.js', "if (count - h <= 0) { moved.push(key); continue; }", ""],
  ['M5 no touch-action', 'css/style.css', "overflow: hidden; touch-action: pan-y;", "overflow: hidden;"],
  ['M6 keys work under a window', 'js/ui_collection.js', "if (!document.getElementById('modal-backdrop')?.classList.contains('hidden')) return;", ""],
  ['M7 prototype on without the dev kit', 'js/ui_collection.js', "if (devKitOn()) return renderBook(panel);", "if (true) return renderBook(panel);"],
  ['M8 trust check off', 'js/dex.js', "|| again.cls !== f.child.cls || again.rarity !== f.child.rarity) return false;", "|| again.cls !== f.child.cls || again.rarity !== f.child.rarity) { /* off */ }"],
  ['M9 dexPair honoured on real creatures', 'js/art.js', "if (c.id == null && c.dexPair) {", "if (c.dexPair) {"],
  ['M10 rebuild runs twice on its own answer', 'js/dex.js', "if (Object.keys(old).some(isHybridKey)) {", "if (false) {"],
  ['M11 shared slot keeps the hybrid as best', 'js/dex.js', "if (hybridSeeds[key].has(e.seed)) {", "if (false) {"],
  ['M12 arrow keys ignored', 'js/ui_collection.js', "turnPage(e.key === 'ArrowRight' ? 1 : -1);", ""],
  ['M13 hybrid cell draws base art', 'js/ui_collection.js', "cls: sp.cls, dexPair: sp.pair }", "cls: sp.cls }"],
  ['M14 hybrids not taken off shared slots', 'js/dex.js', "count: count - h };", "count };"],
  ['M16 drag neither captured nor its click swallowed', 'js/ui_collection.js', "viewport.setPointerCapture?.(e.pointerId);", "justDragged = NaN;", "if (justDragged) { e.stopPropagation(); e.preventDefault(); }", ""],
  ['M17 Enter does not open a focused creature', 'js/ui_collection.js', "if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); }", ""],
  ['M18 pages off screen can be tabbed into', 'js/ui_collection.js', "pages.forEach((p, n) => { p.inert = n !== bookPage; });", ""],
  ['M15 prototype writes hybrid keys to the save', 'js/ui_collection.js', "discovered: rebuildDex(S).discovered };", "discovered: (S.discovered = rebuildDex(S).discovered) };"],
];
for (const [name, f, a, b, a2, b2] of muts) {
  if (only.length && !only.includes(name.split(' ')[0])) continue;
  const path = join(root, f), src = readFileSync(path, 'utf8');
  if (!src.includes(a)) { console.log(name, '-> NOT APPLIED (text not found)'); continue; }
  writeFileSync(path, a2 ? src.replace(a, b).replace(a2, b2) : src.replace(a, b));
  let out = '';
  try {
    const r = spawnSync(process.execPath, ['tests/run.mjs'], { cwd: root, env: { ...process.env, TEST_GREP: 'brief 046' }, encoding: 'utf8' });
    out = r.stdout + (r.status && !r.stdout.includes('✗') ? '\nERROR ' + r.stderr.slice(-300) : '');
  } finally { writeFileSync(path, src); }
  const lines = out.split('\n');
  console.log(name, '->', out.includes('✗') ? 'CAUGHT' : out.includes('All green') ? 'SURVIVED' : out.slice(-300));
  for (const l of lines.filter(l => l.startsWith('    ')).slice(0, 2)) console.log('     ', l.trim().slice(0, 190));
}
