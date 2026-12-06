// Review 053: mutation check of the report 051 fixes, in a scratch copy (git archive HEAD), never the repo.
// Run: NODE_PATH=$(npm root -g) node mutate.cjs <scratch copy>
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const dir = process.argv[2];
const GREP = 'report 051|brief 036: Wipe';
const M = [
  ['E1 wording: claim the download happened', 'js/main.js', "'A download of your save was started. <b>Check you have the file before confirming</b>, '", "'Your save has been downloaded as a file. '"],
  ['E1 copy: say copied without copying', 'js/ui.js', "    await navigator.clipboard.writeText(text);\n    return true;", "    return true;"],
  ['E1 fallback: claim copied when the clipboard refused', 'js/main.js', "if (await copyText(raw)) {", "if (await copyText(raw) || true) {"],
  ['E2 guard in main.js removed', 'js/main.js', "if (lockedSaveText() !== raw) {", "if (false) {"],
  ['E2 guard in save.js removed', 'js/save.js', "  if (typeof expected !== 'string' || lockedSaveText() !== expected) return false;\n", ""],
  ['E3/M8: discard keeps the in-memory game', 'js/save.js', "  saveLock = null;\n  setState(freshState());\n  return true;", "  saveLock = null;\n  return true;"],
  ['E3/M13: Save label not restored', 'js/main.js', "    btn.textContent = '💾 Save now';\n", ""],
  ['E3/M4: any backup suffix counts', 'js/save.js', "/^\\d{1,15}$/.test(k.slice(prefix.length))", "true"],
  ['E3/M11: no read-back of the backup', 'js/save.js', "    if (localStorage.getItem(bk) !== raw) return null;\n", ""],
  ['E3/M9: discard without checking the key is gone', 'js/save.js', "  if (localStorage.getItem(saveLock.key) !== null) return false;\n", ""],
];
const run = () => { const r = spawnSync('node', ['tests/run.mjs'], { cwd: dir, env: { ...process.env, TEST_GREP: GREP }, encoding: 'utf8', timeout: 240000 }); return (r.stdout || '') + (r.stderr || ''); };
const base = run();
console.log('BASELINE:', /All green/.test(base) ? 'green' : 'NOT GREEN', (base.match(/^✓/gm) || []).length, 'tests');
if (!/All green/.test(base)) { console.log(base.slice(-1500)); process.exit(1); }
for (const [name, file, a, b] of M) {
  const p = path.join(dir, file), src = fs.readFileSync(p, 'utf8');
  if (!src.includes(a)) { console.log(`${name}: TARGET NOT FOUND`); continue; }
  fs.writeFileSync(p, src.replace(a, b));
  const out = run();
  fs.writeFileSync(p, src);
  const failed = (out.match(/^✗ .*/gm) || []).map(l => l.slice(2, 70));
  console.log(`${name}: ${failed.length ? 'killed by ' + failed.join(' ; ') : 'SURVIVED'}`);
}
