// Review 063 mutation runner (report 059's runner, patterns brought up to date for briefs 043 to 045, plus new ones).
//   NODE_PATH=<global node_modules> node mutate_063.cjs <scratch-copy-root> <out-file> [only-id,...]
// Each mutation is one string replacement in a scratch copy made with `git archive` (never the repo), then a
// rebuild and a TEST_GREP run, then the file is put back. One browser job at a time.
const { readFileSync, writeFileSync, appendFileSync } = require('node:fs');
const { execFileSync, spawnSync } = require('node:child_process');
const { join } = require('node:path');
const root = process.argv[2], out = process.argv[3], only = process.argv[4] ? process.argv[4].split(',') : null;
const HTTP = 'shipped build over http';
const SW = 'tools/sw.template.js', UI = 'js/ui.js';
const M = [
  // --- report 059's 24, same breakages; W3, P1 and P2 re-worded for today's code; greps widened to the new tests ---
  { id: 'W0', file: null, grep: HTTP + ' \\((1|2|3|4|F3|F4|F5|039)\\)', note: 'baseline, no change' },
  { id: 'W1', file: SW, grep: HTTP + ' \\((2|F3|F4)\\)', note: 'page branch never uses the cached copy',
    from: "const cached = (await caches.match(PAGE)) || (await caches.match('./'));", to: 'const cached = null;' },
  { id: 'W2', file: SW, grep: HTTP + ' \\(F3\\)', note: 'no page timeout',
    from: "timer = setTimeout(resolve, NAV_TIMEOUT_MS, 'late');", to: "timer = setTimeout(resolve, 600000, 'late');" },
  { id: 'W3', file: SW, grep: HTTP + ' \\(F3\\)', note: 'an error status is returned as it is',
    from: "if (first instanceof Response && (first.ok || first.type === 'opaqueredirect')) return first;", to: 'if (first instanceof Response) return first;' },
  { id: 'W4a', file: SW, grep: HTTP + ' \\(F4\\)', note: 'F4: content-type check removed (path check kept)',
    from: "if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/html')) return;", to: 'if (!res.ok) return;' },
  { id: 'W4b', file: SW, grep: HTTP + ' \\(F4\\)', note: 'F4: path check removed (content-type check kept)',
    from: "if (url.pathname !== scopePath && !url.pathname.endsWith('/' + PAGE)) return;", to: '' },
  { id: 'W4c', file: SW, grep: HTTP + ' \\(F4\\)', note: 'F4: both checks removed',
    multi: [["if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/html')) return;", 'if (!res.ok) return;'],
      ["if (url.pathname !== scopePath && !url.pathname.endsWith('/' + PAGE)) return;", '']] },
  { id: 'W5', file: SW, grep: HTTP + ' \\(4\\)', note: 'install swallows a failed precache',
    from: 'c.addAll(PRECACHE)).then(', to: 'c.addAll(PRECACHE).catch(() => {})).then(' },
  { id: 'W6', file: SW, grep: HTTP + ' \\((2|3|4|039)\\)', note: 'activate deletes every cached picture',
    from: "if (ART_VERSIONS[key] !== u.searchParams.get('v')) await art.delete(req);", to: 'await art.delete(req);' },
  { id: 'W7', file: SW, grep: HTTP + ' \\(3\\)', note: 'activate keeps old shell caches',
    from: "if (name.startsWith('mft-shell-') && name !== SHELL) await caches.delete(name);", to: '' },
  { id: 'W8', file: SW, grep: HTTP + ' \\(3\\)', note: 'activate never drops a changed picture',
    from: "if (ART_VERSIONS[key] !== u.searchParams.get('v')) await art.delete(req);", to: '' },
  { id: 'W9', file: SW, grep: HTTP + ' \\(F3\\)', note: 'an error page is stored as the page',
    from: "if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/html')) return;", to: "if (!(res.headers.get('content-type') || '').startsWith('text/html')) return;" },
  { id: 'W10', file: SW, grep: HTTP + ' \\((2|3|039)\\)', note: 'picture cache write not awaited (F9 undone)',
    from: 'if (res.ok) event.waitUntil(art.put(req, res.clone()).catch(() => {}));', to: 'if (res.ok) art.put(req, res.clone());' },
  { id: 'W11', file: SW, grep: HTTP + ' \\(F3\\)', note: 'late page never stored (waitUntil write removed)',
    from: 'return caches.open(SHELL).then(c => c.put(PAGE, copy));', to: 'return;' },
  { id: 'P1', file: UI, grep: 'brief 039|\\(039\\)|report 059 P1', note: 'no retry on the online event',
    from: "window.addEventListener('online', retryAllNow); // back online", to: '' },
  { id: 'P2', file: UI, grep: 'brief 039|\\(039\\)', note: 'no timed retries at all',
    from: 'setTimeout(retryFailed, wait + 20);', to: '' },
  { id: 'P3', file: UI, grep: 'brief 041', note: 'warming skips the Dex page',
    from: 'if (dexWarmList) await warmArt(dexWarmList(), { thumb: true, max: CONFIG.artDelivery.decodedCache - own });', to: '' },
  { id: 'P4', file: UI, grep: 'brief 041', note: 'Dex warm not limited to what is left of the decode cache',
    from: '{ thumb: true, max: CONFIG.artDelivery.decodedCache - own }', to: '{ thumb: true, max: 999 }' },
  { id: 'P5', file: 'js/ui_den.js', grep: 'brief 041', note: 'no warm after a fusion',
    from: "warmSoon(); // brief 041: the newborn's card on every screen is ready at the next idle moment", to: '' },
  { id: 'K1', file: 'tools/sw.kill.js', grep: HTTP + ' \\(kill', note: 'kill switch leaves the caches',
    from: "if (name.startsWith('mft-')) await caches.delete(name);", to: '' },
  { id: 'K2', file: 'tools/sw.kill.js', grep: HTTP + ' \\(kill', note: 'kill switch does not reload open tabs',
    from: 'try { await client.navigate(client.url); } catch {', to: 'try { } catch {' },
  { id: 'V1', file: 'js/art.js', grep: HTTP + ' \\(9\\)', note: 'creature picture URLs lose ?v=',
    from: '/${key}.webp?v=${e[1]}`', to: '/${key}.webp`' },
  { id: 'P6', file: UI, grep: 'brief 041', note: 'baseline for the brief 041 tests (comment only)',
    from: '// The Dex registers the creatures of the element tab it last opened', to: '// The Dex registers the creatures of the element tab it last opened ' },
  // --- new: the fixes of briefs 043, 044, 045 undone or bent one at a time ---
  { id: 'N0', file: null, grep: 'brief 034 fix 4|043 F|brief 039|\\(039\\)|brief 040/044|brief 044', note: 'baseline for the N runs, no change' },
  { id: 'N1', file: UI, grep: 'brief 034 fix 4|043 F1', note: '043 F1 undone: a download past the decode timeout is drawn and pooled',
    from: 'const images = await Promise.all(decoded.map(d => (d && d.stillComing) || d));', to: 'const images = decoded;' },
  { id: 'N2', file: UI, grep: 'brief 039 F2|043 F1a|\\(039\\)', note: 'a failed download stays in the decoded cache (never asked for again)',
    from: '() => { if (decodedImages.get(url) === p) decodedImages.delete(url); return null; });', to: '() => null);' },
  { id: 'N3', file: UI, grep: '043 F3', note: '043 F3 undone: no timed ask once the listed retries are used up',
    from: 'setTimeout(retryFailed, wait + 20);', to: 'if (f.tries <= waits.length) setTimeout(retryFailed, wait + 20);' },
  { id: 'N3b', file: UI, grep: '043 F3', note: '043 F3 undone in full: once the listed retries are used up the next ask is never (as before brief 043)',
    from: 'f.next = Date.now() + wait;', to: 'f.next = f.tries > waits.length ? Infinity : Date.now() + wait;' },
  { id: 'N4', file: UI, grep: '043 F3', note: 'the tab shown again gives no fresh retries',
    from: "document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retryAllNow(); });", to: '' },
  { id: 'N5', file: UI, grep: '043 F3, F4', note: '043 F4 undone: the waiting list is not swept when a card is added',
    from: 'for (const old of retryBoxes.keys()) if (!old.isConnected) retryBoxes.delete(old);', to: '' },
  { id: 'N6', file: UI, grep: '043 F3, F4', note: 'timed retries paint directly, on screen or not (not through the observer)',
    from: 'artObserver.unobserve(el); artObserver.observe(el); // the observer reports it again at once',
    to: "if (mayPaint(job.creature, job.thumb)) { retryBoxes.delete(el); el.dataset.artState = 'shown'; paintArt(el, job.creature, job.thumb); }" },
  { id: 'N7', file: SW, grep: HTTP + ' \\((F3|F5)\\)', note: '045 F5 undone: a redirect is not followed when a cached copy exists',
    from: "(first.ok || first.type === 'opaqueredirect')", to: 'first.ok' },
  { id: 'N8', file: 'tools/build-single.mjs', grep: 'brief 040/044|brief 044', note: '044 undone: /assets/* a year and immutable again',
    from: '/assets/*\n  Cache-Control: no-cache', to: '/assets/*\n  Cache-Control: public, max-age=31536000, immutable' },
  { id: 'N9', file: 'tools/check_deploy.sh', grep: 'brief 044', note: 'check_deploy.sh: a missing file kept by max-age alone is let through',
    from: " || printf '%s' \",$lc,\" | grep -Eq ',(s-)?max-age=0*[1-9]'", to: '' },
  { id: 'N10', file: 'tools/check_deploy.sh', grep: 'brief 044', note: 'check_deploy.sh: no warning when the deployed build differs',
    from: '[ "$build" != "$local_build" ]', to: 'false' },
  { id: 'N11', file: 'tools/check_deploy.sh', grep: 'brief 044', note: 'check_deploy.sh: the missing-file probes are not run',
    multi: [['missing missing   /assets/creatures/256/zz_nope.webp?v=00000000\n', ''], ['missing missing   /assets/game/zz-nope.webp\n', '']] },
  { id: 'N12', file: UI, grep: 'brief 034 fix 4|043 F1b', note: 'a stalled download is dropped from the cache at the timeout (a re-mount starts a second download)',
    from: 'p = Promise.race([arrival, stalled]).then(how => how === STILL_COMING ? { stillComing: arrival } : how);',
    to: 'p = Promise.race([arrival, stalled]).then(how => { if (how !== STILL_COMING) return how; decodedImages.delete(url); return { stillComing: arrival }; });' },
  { id: 'N13', file: UI, grep: '043 F3|brief 039|\\(039\\)', note: 'the no-signal shape is never shown for used-up retries',
    from: 'f.tries > CONFIG.artDelivery.retryMs.length ||', to: 'false ||' },
  { id: 'N14', file: UI, grep: '043 F3|brief 039|\\(039\\)', note: 'every retry, and the repeat, uses the first wait (2 s) for ever',
    from: 'wait = waits[Math.min(f.tries++, waits.length - 1)];', to: 'wait = waits[0]; f.tries++;' },
  { id: 'N15', file: UI, grep: 'brief 041|brief 034', note: 'warming counts a download stalled past the decode timeout as ready',
    from: "if (!urls.every(u => decodedImages.get(u)?.ready)) return false; // failed, or stalled past the decode timeout", to: '' },
];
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
  const t0 = Date.now();
  try {
    execFileSync(process.execPath, [join(root, 'tools', 'build-single.mjs')], { cwd: root, stdio: 'pipe' });
    const r = spawnSync(process.execPath, [join(root, 'tests', 'run.mjs')], { cwd: root, env: { ...env, TEST_GREP: m.grep }, encoding: 'utf8', timeout: 1200000 });
    const lines = (r.stdout || '').split('\n');
    const pass = lines.filter(l => l.startsWith('✓')).length;
    const fails = [];
    lines.forEach((l, i) => { if (l.startsWith('✗')) fails.push(l.slice(0, 90) + ' :: ' + (lines[i + 1] || '').trim().slice(0, 260)); });
    res = `${m.id} [${m.note}] grep=/${m.grep}/ -> ${fails.length ? 'KILLED' : 'SURVIVED'} (${pass} passed, ${fails.length} failed, exit ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s)\n` + fails.map(f => '    ' + f + '\n').join('') + (r.status !== 0 && !fails.length ? '    stderr: ' + (r.stderr || '').slice(0, 400) + '\n' : '');
  } catch (e) { res = `${m.id}: ERROR ${String(e.message).slice(0, 300)}\n`; }
  finally { if (path) { writeFileSync(path, orig); } }
  appendFileSync(out, res);
}
execFileSync(process.execPath, [join(root, 'tools', 'build-single.mjs')], { cwd: root, stdio: 'pipe' });
appendFileSync(out, 'DONE (scratch copy restored and rebuilt)\n');
