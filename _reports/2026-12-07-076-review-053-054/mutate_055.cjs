// Brief 054 mutation runner (report 063's runner, cut down to this brief's fixes and tests).
//   NODE_PATH=<global node_modules> node mutate_075.cjs <scratch-copy-root> <out-file> [only-id,...]
// Each mutation is one or more string replacements in a scratch copy (never the repo), then a rebuild and a
// TEST_GREP run, then the file is put back. One browser job at a time.
const { readFileSync, writeFileSync, appendFileSync } = require('node:fs');
const { execFileSync, spawnSync } = require('node:child_process');
const { join } = require('node:path');
const root = process.argv[2], out = process.argv[3], only = process.argv[4] ? process.argv[4].split(',') : null;
const UI = 'js/ui.js', SW = 'tools/sw.template.js', TESTS = 'tests/run.mjs';
const SLOW_OWN = "  const out = await page.evaluate(async () => {\n    const { CONFIG, TYPE_KEYS, CLASS_KEYS }";
const M = [
  { id: 'B0', file: null, grep: '054|043 F|brief 034 fix 4|brief 039|report 059 P4', note: 'baseline, no change' },
  { id: 'F1p', file: UI, grep: '054 F1|043 F1', note: 'F1 undone in the page: a download with no end is never given up',
    from: "const hung = new Promise(ok => { giveUp = setTimeout(() => { coming.givenUp = true; img.removeAttribute('src'); ok(null); }, CONFIG.artDelivery.retryMs.at(-1)); });",
    to: 'const hung = new Promise(() => {});' },
  { id: 'F1w', file: SW, grep: '043 F1', note: 'F1 undone in the worker: its own picture request is never given up',
    from: 'giveUp = setTimeout(() => stop.abort(), PICTURE_GIVE_UP_MS);', to: 'giveUp = 0;' },
  { id: 'F1c', file: UI, grep: '054 F1|043 F1', note: 'the page gives up but does not cancel (src kept)',
    from: "img.removeAttribute('src'); ok(null);", to: 'ok(null);' },
  { id: 'F1t', file: UI, grep: '054 F1|043 F1', note: 'a given-up download waits the full retry wait again (its hang not counted)',
    from: 'const left = Math.max(0, wait - waited);', to: 'const left = wait;' },
  { id: 'F2', file: UI, grep: '054 F2|043 F1', note: 'F2 undone: every card waits on the download in a task of its own',
    from: 'if (coming) return waitForArrival(coming, el, { creature, thumb });',
    to: "if (coming) { const img = await coming.stillComing; if (!el.isConnected || el.dataset.artState !== 'shown') return; return img ? paintArt(el, creature, thumb) : artFailed(el, creature, thumb, Date.now() - coming.since); }" },
  { id: 'F2s', file: UI, grep: '054 F2|043 F1', note: 'the per-download waiting list is never swept',
    from: 'for (const old of boxes.keys()) if (!old.isConnected) boxes.delete(old);', to: '' },
  { id: 'N3', file: UI, grep: '054 N3|043 F3', note: 'no timed ask once the listed retries are used up (report 063 N3)',
    from: 'setTimeout(retryFailed, left + 20);', to: 'if (f.tries <= waits.length) setTimeout(retryFailed, left + 20);' },
  { id: 'N5', file: UI, grep: '054 N5|043 F3, F4', note: 'brief 043 F4 sweep removed (report 063 N5)',
    from: 'for (const old of retryBoxes.keys()) if (!old.isConnected) retryBoxes.delete(old);', to: '' },
  { id: 'N14', file: UI, grep: '054 N14|043 F3|brief 039|\\(039\\)', note: 'every retry and the repeat at the first wait (2 s) for ever (report 063 N14)',
    from: 'wait = waits[Math.min(f.tries++, waits.length - 1)];', to: 'wait = waits[0]; f.tries++;' },
  { id: 'P4', file: UI, grep: 'report 059 P4', note: 'Dex warm not limited to what is left of the decode cache (report 059 P4)',
    from: '{ thumb: true, max: CONFIG.artDelivery.decodedCache - own }', to: '{ thumb: true, max: 999 }' },
  { id: 'T4', file: TESTS, grep: 'report 059 P4', note: 'busy PC (report 063 F4): the first own picture of the warm is held 4.5 s, past the decode timeout; no product change',
    from: SLOW_OWN,
    to: "  let slowOne = false;\n  await ctx.route(/\\/assets\\/creatures\\/256\\//, async r => { if (!slowOne) { slowOne = true; await new Promise(x => setTimeout(x, 4500)); } return r.continue().catch(() => {}); });\n" + SLOW_OWN },
  { id: 'R1', file: 'js/ui_money.js', grep: 'brief 053', note: '053: hint allowed during Cinder tours (tour guards removed)',
    from: 'if (tutorialRunning() || !S.tutorial?.done || isHatchOpen()) return;', to: 'if (isHatchOpen()) return;' },
  { id: 'R2', file: 'js/ui_money.js', grep: 'brief 053', note: '053: hint not marked seen when shown (reload repeats it)',
    from: 'hints[next.key] = true; // seen', to: '// seen' },
  { id: 'R3', file: 'js/save.js', grep: 'brief 053', note: '053: old save without moneyHints not given coins = tour done',
    from: 'if (!isPlainObject(save.moneyHints)) merged.moneyHints.coins = merged.tutorial?.done === true;', to: '' },
  { id: 'R4', file: 'js/ui_tutorial.js', grep: 'brief 053', note: '053: finishing the tour does not mark coins explained',
    from: 'if (!skipped && tour === MAIN_TOUR && S.moneyHints) S.moneyHints.coins = true;', to: '' },
  { id: 'R5', file: UI, grep: '054|043 F', note: '054: waiting list paints boxes no longer on the page',
    from: "if (!box.isConnected || box.dataset.artState !== 'shown') continue; // re-rendered", to: '// re-rendered' },
];for (const m of M) {
  if (only && !only.includes(m.id)) continue;
  let orig = null; const path = m.file && join(root, m.file);
  if (path) {
    orig = readFileSync(path, 'utf8');
    let next = orig;
    for (const [from, to] of m.multi || [[m.from, m.to]]) {
      if (next.split(from).length !== 2) { appendFileSync(out, `${m.id}: PATTERN NOT FOUND ONCE (${from.slice(0, 60)})\n`); next = null; break; }
      next = next.replace(from, to);
    }
    if (next === null) continue;
    writeFileSync(path, next);
  }
  let res = '';
  const t0 = Date.now();
  try {
    execFileSync(process.execPath, [join(root, 'tools', 'build-single.mjs')], { cwd: root, stdio: 'pipe' });
    const r = spawnSync(process.execPath, [join(root, 'tests', 'run.mjs')], { cwd: root, env: { ...process.env, TEST_GREP: m.grep }, encoding: 'utf8', timeout: 1800000 });
    const lines = (r.stdout || '').split('\n');
    const pass = lines.filter(l => l.startsWith('✓')).length;
    const fails = [];
    lines.forEach((l, i) => { if (l.startsWith('✗')) fails.push(l.slice(0, 90) + ' :: ' + (lines[i + 1] || '').trim().slice(0, 300)); });
    res = `${m.id} [${m.note}] grep=/${m.grep}/ -> ${fails.length ? 'KILLED' : 'SURVIVED'} (${pass} passed, ${fails.length} failed, exit ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s)\n` + fails.map(f => '    ' + f + '\n').join('') + (r.status !== 0 && !fails.length ? '    stderr: ' + (r.stderr || '').slice(0, 400) + '\n' : '');
  } catch (e) { res = `${m.id}: ERROR ${String(e.message).slice(0, 300)}\n`; }
  finally { if (path) writeFileSync(path, orig); }
  appendFileSync(out, res);
}
execFileSync(process.execPath, [join(root, 'tools', 'build-single.mjs')], { cwd: root, stdio: 'pipe' });
appendFileSync(out, 'DONE (scratch copy restored and rebuilt)\n');
