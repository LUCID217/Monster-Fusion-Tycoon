// ============================================================================
// tools/clips/preflight.mjs: are ffmpeg and ffprobe on PATH? (brief 060 step 2)
//   node tools/clips/preflight.mjs
// Prints their versions, or says plainly what's missing and exits 2.
// Installs nothing.
// ============================================================================

import { run, isMain } from './lib.mjs';

/** { ok, lines[] }: one line per tool, the version or "missing". */
export function preflight() {
  const lines = [];
  let ok = true;
  for (const tool of ['ffmpeg', 'ffprobe']) {
    const r = run(tool, ['-version']);
    if (r.ok) lines.push(`${tool}: ${r.stdout.split('\n')[0].trim()}`);
    else { ok = false; lines.push(`${tool}: MISSING (not on PATH)`); }
  }
  return { ok, lines };
}

if (isMain(import.meta.url)) {
  const { ok, lines } = preflight();
  lines.forEach(l => console.log(l));
  if (!ok) {
    console.log('\nPREFLIGHT: FAIL. ffmpeg and ffprobe must be on PATH to cut, burn and check clips.'
      + '\nThis tool installs nothing; that is a decision for Eugene (see tools/clips/README.md).');
    process.exit(2);
  }
  console.log('PREFLIGHT: OK');
}
