// Review 059 mutation runner. Usage: node mutate_sw.cjs <scratch-copy-root> <out-file> [only-id,...]
// Each mutation is one string replacement in a scratch copy (never the repo), then a rebuild and a TEST_GREP run.
const { readFileSync, writeFileSync, appendFileSync } = require('node:fs');
const { execFileSync, spawnSync } = require('node:child_process');
const { join } = require('node:path');
const root = process.argv[2], out = process.argv[3], only = process.argv[4] ? process.argv[4].split(',') : null;
const HTTP = 'shipped build over http';
const M0 = [
  { id: 'W0', file: null, grep: HTTP + ' \\((1|2|3|4|F3|F4|039)\\)', note: 'baseline, no change' },
  { id: 'W1', file: 'tools/sw.template.js', grep: HTTP + ' \\((2|F3|F4)\\)', note: 'page branch never uses the cached copy',
    from: "const cached = (await caches.match(PAGE)) || (await caches.match('./'));", to: 'const cached = null;' },
  { id: 'W2', file: 'tools/sw.template.js', grep: HTTP + ' \\(F3\\)', note: 'no page timeout',
    from: "timer = setTimeout(resolve, NAV_TIMEOUT_MS, 'late');", to: "timer = setTimeout(resolve, 600000, 'late');" },
  { id: 'W3', file: 'tools/sw.template.js', grep: HTTP + ' \\(F3\\)', note: 'an error status is returned as it is',
    from: 'if (first instanceof Response && first.ok) return first;', to: 'if (first instanceof Response) return first;' },
  { id: 'W4a', file: 'tools/sw.template.js', grep: HTTP + ' \\(F4\\)', note: 'F4: content-type check removed (path check kept)',
    from: "if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/html')) return;", to: 'if (!res.ok) return;' },
  { id: 'W4b', file: 'tools/sw.template.js', grep: HTTP + ' \\(F4\\)', note: 'F4: path check removed (content-type check kept)',
    from: "if (url.pathname !== scopePath && !url.pathname.endsWith('/' + PAGE)) return;", to: '' },
  { id: 'W4c', file: 'tools/sw.template.js', grep: HTTP + ' \\(F4\\)', note: 'F4: both checks removed',
    multi: [["if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/html')) return;", 'if (!res.ok) return;'],
      ["if (url.pathname !== scopePath && !url.pathname.endsWith('/' + PAGE)) return;", '']] },
  { id: 'W5', file: 'tools/sw.template.js', grep: HTTP + ' \\(4\\)', note: 'install swallows a failed precache',
    from: 'c.addAll(PRECACHE)).then(', to: 'c.addAll(PRECACHE).catch(() => {})).then(' },
  { id: 'W6', file: 'tools/sw.template.js', grep: HTTP + ' \\((2|3|4|039)\\)', note: 'activate deletes every cached picture',
    from: "if (ART_VERSIONS[key] !== u.searchParams.get('v')) await art.delete(req);", to: 'await art.delete(req);' },
  { id: 'W7', file: 'tools/sw.template.js', grep: HTTP + ' \\(3\\)', note: 'activate keeps old shell caches',
    from: "if (name.startsWith('mft-shell-') && name !== SHELL) await caches.delete(name);", to: '' },
  { id: 'W8', file: 'tools/sw.template.js', grep: HTTP + ' \\(3\\)', note: 'activate never drops a changed picture',
    from: "if (ART_VERSIONS[key] !== u.searchParams.get('v')) await art.delete(req);", to: '' },
  { id: 'W9', file: 'tools/sw.template.js', grep: HTTP + ' \\(F3\\)', note: 'an error page is stored as the page',
    from: "if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/html')) return;", to: "if (!(res.headers.get('content-type') || '').startsWith('text/html')) return;" },
  { id: 'W10', file: 'tools/sw.template.js', grep: HTTP + ' \\((2|3|039)\\)', note: 'picture cache write not awaited (F9 undone)',
    from: 'if (res.ok) event.waitUntil(art.put(req, res.clone()).catch(() => {}));', to: 'if (res.ok) art.put(req, res.clone());' },
  { id: 'W11', file: 'tools/sw.template.js', grep: HTTP + ' \\(F3\\)', note: 'late page never stored (waitUntil write removed)',
    from: 'return caches.open(SHELL).then(c => c.put(PAGE, copy));', to: 'return;' },
  { id: 'P1', file: 'js/ui.js', grep: 'brief 039|\\(039\\)', note: 'no retry on the online event',
    from: "window.addEventListener('online', () => { for (const f of failedArt.values()) { f.tries = 0; f.next = 0; } retryFailed(); });", to: '' },
  { id: 'P2', file: 'js/ui.js', grep: 'brief 039|\\(039\\)', note: 'no timed retries (online event only)',
    from: 'if (wait !== undefined) setTimeout(retryFailed, wait + 20);', to: '' },
  { id: 'P3', file: 'js/ui.js', grep: 'brief 041|brief 034|art delivery', note: 'warming skips the Dex page',
    from: 'if (dexWarmList) await warmArt(dexWarmList(), { thumb: true, max: CONFIG.artDelivery.decodedCache - own });', to: '' },
  { id: 'P4', file: 'js/ui.js', grep: 'brief 041', note: 'Dex warm not limited to what is left of the decode cache',
    from: '{ thumb: true, max: CONFIG.artDelivery.decodedCache - own }', to: '{ thumb: true, max: 999 }' },
  { id: 'P5', file: 'js/ui_den.js', grep: 'brief 041|sealed|reveal|playtest', note: 'no warm after a fusion',
    from: "warmSoon(); // brief 041: the newborn's card on every screen is ready at the next idle moment", to: '' },
  { id: 'K1', file: 'tools/sw.kill.js', grep: HTTP + ' \\(kill', note: 'kill switch leaves the caches',
    from: "if (name.startsWith('mft-')) await caches.delete(name);", to: '' },
  { id: 'K2', file: 'tools/sw.kill.js', grep: HTTP + ' \\(kill', note: 'kill switch does not reload open tabs',
    from: 'try { await client.navigate(client.url); } catch {', to: 'try { } catch {' },
  { id: 'V1', file: 'js/art.js', grep: HTTP + ' \\(9\\)', note: 'creature picture URLs lose ?v=',
    from: '/${key}.webp?v=${e[1]}`', to: '/${key}.webp`' },
  { id: 'P6', file: 'js/ui.js', grep: 'brief 041', note: 'baseline for P4 (no change to behaviour: comment only)',
    from: '// The Dex registers the creatures of the element tab it last opened', to: '// The Dex registers the creatures of the element tab it last opened ' },
];
const G = { P3: 'brief 041', P4: 'brief 041', P5: 'brief 041', W6: HTTP + ' \\(3\\)', W9: HTTP + ' \\(F3\\)', K2: HTTP + ' \\(kill 2\\)', W5: HTTP + ' \\(4\\)', W0: HTTP + ' \\((3|4|F3|F5|kill 2)\\)|brief 041' };
const M = M0.filter(m => G[m.id]).map(m => ({ ...m, grep: G[m.id] }));
const env = { ...process.env };
for (const m of M) {
  if (only && !only.includes(m.id)) continue;
  let orig = null, path = m.file && join(root, m.file);
  if (path) {
    orig = readFileSync(path, 'utf8');
    let next = orig;
    for (const [from, to] of m.multi || [[m.from, m.to]]) {
      if (!next.includes(from)) { appendFileSync(out, `${m.id}: PATTERN NOT FOUND (${from.slice(0, 50)})\n`); next = null; break; }
      next = next.replace(from, to);
    }
    if (next === null) continue;
    writeFileSync(path, next);
  }
  let res = '';
  try {
    execFileSync(process.execPath, [join(root, 'tools', 'build-single.mjs')], { cwd: root, stdio: 'pipe' });
    const r = spawnSync(process.execPath, [join(root, 'tests', 'run.mjs')], { cwd: root, env: { ...env, TEST_GREP: m.grep }, encoding: 'utf8', timeout: 900000 });
    const lines = (r.stdout || '').split('\n');
    const pass = lines.filter(l => l.startsWith('✓')).length;
    const fails = [];
    lines.forEach((l, i) => { if (l.startsWith('✗')) fails.push(l.slice(0, 90) + ' :: ' + (lines[i + 1] || '').trim().slice(0, 220)); });
    res = `${m.id} [${m.note}] grep=/${m.grep}/ -> ${fails.length ? 'KILLED' : 'SURVIVED'} (${pass} passed, ${fails.length} failed, exit ${r.status})\n` + fails.map(f => '    ' + f + '\n').join('') + (r.status !== 0 && !fails.length ? '    stderr: ' + (r.stderr || '').slice(0, 400) + '\n' : '');
  } catch (e) { res = `${m.id}: ERROR ${String(e.message).slice(0, 300)}\n`; }
  finally { if (path) { writeFileSync(path, orig); } }
  appendFileSync(out, res);
}
execFileSync(process.execPath, [join(root, 'tools', 'build-single.mjs')], { cwd: root, stdio: 'pipe' });
appendFileSync(out, 'DONE (scratch copy restored and rebuilt)\n');
