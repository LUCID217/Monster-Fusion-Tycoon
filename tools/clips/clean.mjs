// ============================================================================
// tools/clips/clean.mjs: free a finished week's raw frames (brief 098 step 8).
//
//   node tools/clips/clean.mjs --week 2026-W51
//
// Runs the self-check first and deletes nothing unless it passes. Then deletes only
// <id>/raw/frames and <id>/raw/out (the captured and the drawn pictures) for the clips in the
// week's manifest. capture.json, cut.json, the masters and every finished file stay, so the
// self-check still runs; cutting the week again then needs a new capture.
// ============================================================================

import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, args } from './lib.mjs';
import { verifyWeek } from './verify.mjs';

const { week } = args();
if (!/^\d{4}-W\d{2}$/.test(week || '')) { console.log('usage: node tools/clips/clean.mjs --week 2026-W51'); process.exit(1); }
const dir = join(ROOT, 'output', 'clips', week);
const v = verifyWeek(dir);
if (!v.ok) { v.lines.filter(l => !l.startsWith('ok')).forEach(l => console.log(l)); console.log('SELF-CHECK: FAIL, nothing deleted'); process.exit(1); }
let bytes = 0, files = 0;
for (const { id } of JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).clips) {
  for (const sub of ['frames', 'out']) {
    const d = join(dir, id, 'raw', sub);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) { bytes += statSync(join(d, f)).size; files++; }
    rmSync(d, { recursive: true });
  }
}
console.log(`SELF-CHECK: OK. Deleted ${files} raw frame files, ${(bytes / 1e9).toFixed(2)} GB freed (masters, language files and capture.json kept)`);
