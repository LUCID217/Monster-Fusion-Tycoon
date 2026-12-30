// ============================================================================
// transfer.js — save transfer between browsers and addresses (brief 082, ADR 0014).
//
// Two forms carry the same thing: the whole save, its schema version and the export date.
//   - A file (.json): { "mftSaveTransfer": 1, "exportedAt": <ms>, "version": <n>, "checksum": <base36>, "save": {…} }
//     `checksum` is FNV-1a (rng.js hashStr) of JSON.stringify(save).
//   - A copy-paste code: `MFTS1.<payload>.<checksum>`, where <payload> is base64url of the gzip of
//     JSON.stringify({ exportedAt, save }) and <checksum> is FNV-1a (base36) of <payload>, so a typo is caught.
// A plain save file (the brief 036 download made before deleting a save) imports too; it has no export date.
//
// This module only encodes, decodes and checks. Replacing the save (back up first, then reload) is save.js
// replaceSave(); asking first is ui_transfer.js. Unlike a share string (ADR 0007), an import replaces the save.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { hashStr } from './rng.js';
import { checkSaveObject, storedSaveText } from './save.js';

const CODE_TAG = 'MFTS1';       // format tag + version of the copy-paste code (not tuning)
const FILE_MARK = 'mftSaveTransfer'; // the file's format field; its value is the file format version
const FILE_FORMAT = 1;

const checksum = text => hashStr(text).toString(36);

function b64urlFromBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function bytesFromB64url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, ch => ch.charCodeAt(0));
}
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
const gzip = text => pipe(new TextEncoder().encode(text), new CompressionStream('gzip'));
const gunzip = async bytes => new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')));

/** The game in memory as a plain save object (what saveGame() writes), copied. */
function currentSave() {
  return JSON.parse(JSON.stringify(S));
}

/** The export file's text: the whole save, its version and the export date. `save` defaults to the game in memory;
 *  the hand-over page (brief 085) passes the stored save instead. */
export function exportFileText(now = Date.now(), save = currentSave()) {
  return JSON.stringify({ [FILE_MARK]: FILE_FORMAT, exportedAt: now, version: save.version, checksum: checksum(JSON.stringify(save)), save });
}

/** A name for the export file (letters, digits and dashes only). */
export function exportFileName(now = Date.now()) {
  return `monster-fusion-save-${new Date(now).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
}

/** The copy-paste code: compressed, with a checksum. Resolves with the code string. `save` as for exportFileText. */
export async function exportCode(now = Date.now(), save = currentSave()) {
  const payload = b64urlFromBytes(await gzip(JSON.stringify({ exportedAt: now, save })));
  return `${CODE_TAG}.${payload}.${checksum(payload)}`;
}

/**
 * Read a file's text or a pasted code and check what it holds, changing nothing. Resolves with
 *   { ok: true, save, exportedAt (ms or null), summary: { creatures, coins, essence, relics, version, exportedAt } }
 * or { ok: false, why, message } with why 'empty' | 'checksum' | 'corrupt' | 'not-save' | 'newer'.
 */
export async function readTransfer(input) {
  const text = String(input ?? '').trim();
  if (!text) return refuse('empty');
  let save, exportedAt = null;
  if (text.startsWith(CODE_TAG + '.') || /^MFTS\d+\./.test(text)) {
    const compact = text.replace(/\s+/g, '');
    const parts = compact.split('.');
    if (parts[0] !== CODE_TAG) return refuse('newer');
    if (parts.length !== 3 || !parts[1] || !parts[2]) return refuse('corrupt');
    if (checksum(parts[1]) !== parts[2]) return refuse('checksum');
    let body;
    try { body = JSON.parse(await gunzip(bytesFromB64url(parts[1]))); } catch { return refuse('corrupt'); }
    if (!body || typeof body !== 'object') return refuse('corrupt');
    save = body.save; exportedAt = Number.isFinite(body.exportedAt) ? body.exportedAt : null;
  } else {
    let obj;
    try { obj = JSON.parse(text); } catch { return refuse(text.startsWith('{') ? 'corrupt' : 'not-save'); }
    if (obj && typeof obj === 'object' && FILE_MARK in obj) {
      if (!Number.isInteger(obj[FILE_MARK]) || obj[FILE_MARK] > FILE_FORMAT) return refuse('newer');
      if (!obj.save || typeof obj.save !== 'object') return refuse('corrupt');
      if (checksum(JSON.stringify(obj.save)) !== obj.checksum) return refuse('checksum');
      save = obj.save; exportedAt = Number.isFinite(obj.exportedAt) ? obj.exportedAt : null;
    } else {
      save = obj; // a plain save file (brief 036's download)
    }
  }
  const check = checkSaveObject(save);
  if (!check.ok) return refuse(check.why, check.version);
  const st = check.state;
  const summary = {
    creatures: Object.keys(st.creatures).length,
    coins: st.resources.coins, essence: st.resources.essence, relics: st.resources.relics,
    version: check.version, exportedAt,
  };
  return { ok: true, save, exportedAt, summary };
}

/** What a kept backup holds, for the restore list: { ok, summary } or { ok: false, why, message }. */
export function readBackupText(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return refuse('corrupt'); }
  const check = checkSaveObject(obj);
  if (!check.ok) return refuse(check.why, check.version);
  return { ok: true, summary: { creatures: Object.keys(check.state.creatures).length, version: check.version } };
}

/** The save text to write under the live key for an import: the save exactly as exported, with a new deviceId
 *  (the importing browser is a different device; a save older than v12 gets its id from the v11 -> v12 step). */
export function importSaveText(save, newId) {
  const copy = JSON.parse(JSON.stringify(save));
  copy.deviceId = newId;
  return JSON.stringify(copy);
}

const MESSAGES = {
  empty: () => 'Paste a save code or choose a save file first.',
  checksum: () => 'That code or file has been changed or cut short (its checksum doesn\'t match). Copy it again in full.',
  corrupt: () => 'That save can\'t be read: it is damaged or cut short. Nothing was changed.',
  'not-save': () => 'That isn\'t a Monster Fusion save. Nothing was changed.',
  newer: v => `That save is from a newer version of the game${Number.isInteger(v) ? ` (save v${v}, this game reads up to v${CONFIG.save.schemaVersion})` : ''}. ` +
    'Update the game (reload it) and try again. Nothing was changed.',
};
function refuse(why, version) {
  return { ok: false, why, message: MESSAGES[why](version) };
}

// --- The address move (brief 085) ------------------------------------------------------------------------------
// The old address's hand-over page sends the stored save to the new address in the URL fragment (`#import=<code>`),
// which browsers never send to a server. The new address opens its import screen with it.
const IMPORT_HASH = '#import=';

/**
 * The save stored in this browser, read as the boot loader reads it (the stored text, never the game in memory), and
 * checked with the import's dry run. { ok: true, save, raw, summary } | { ok: false, why: 'none' } (no save here) |
 * { ok: false, why, raw, message } (a save that can't be carried as it is; `raw` is the stored text).
 */
export function readStoredSave() {
  const raw = storedSaveText();
  if (raw === null) return { ok: false, why: 'none' };
  let obj;
  try { obj = JSON.parse(raw); } catch { return { ...refuse('corrupt'), raw }; }
  const check = checkSaveObject(obj);
  if (!check.ok) return { ...refuse(check.why, check.version), raw };
  const st = check.state;
  return { ok: true, save: obj, raw,
    summary: { creatures: Object.keys(st.creatures).length, coins: st.resources.coins, version: check.version } };
}

/** The new address with a save code in its fragment. */
export function handOverUrl(address, code) {
  return address.split('#')[0] + IMPORT_HASH + code;
}

/** A save's fingerprint (ADR 0027): the old address keeps offering the same frozen save, and this recognises it. */
export function saveSum(save) { return checksum(JSON.stringify(save)); }

/** The save code carried by a `#import=` fragment, or null when the fragment is something else. */
export function importCodeFromHash(hash) {
  if (typeof hash !== 'string' || !hash.startsWith(IMPORT_HASH)) return null;
  const code = hash.slice(IMPORT_HASH.length);
  try { return decodeURIComponent(code); } catch { return code; }
}
