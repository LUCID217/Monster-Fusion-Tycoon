// ============================================================================
// ui_transfer.js — the Settings screens for save transfer (brief 082, ADR 0014): Export save, Import save and
// Restore from backup. Logic lives in transfer.js (codec, checks) and save.js (backup first, then replace); this
// module only shows, asks and reloads. An import or restore always asks first and always backs up the save it replaces.
// ============================================================================

import { newDeviceId } from './state.js';
import { replaceSave, transferBlocked, saveBackups, noteTransferDone, exportBlocked, lockedSaveText, transferWouldRemove } from './save.js';
import { exportFileText, exportFileName, exportCode, readTransfer, readBackupText, importSaveText, importCodeFromHash } from './transfer.js';
import { openModal, closeModal, esc, fmt, toast, downloadText, copyText, COIN, ESS, REL } from './ui.js';

const BLOCKED_TEXT = {
  'no-storage': 'This browser can\'t store a save here, so nothing can be imported or restored.',
  'saving-off': 'Saving is off on this page to keep a save safe, so nothing can be imported or restored. Reload the game first.',
  'other-tab': 'The game was saved in another tab. Reload this tab first.',
  'handed-over': 'A save is already being loaded. Wait for the game to reload.',
  'backup-failed': 'Your current save couldn\'t be backed up (the browser\'s storage may be full), so nothing was changed.',
  'write-failed': 'The save couldn\'t be written in this browser. Nothing was changed.',
};
const when = ms => (Number.isFinite(ms) ? new Date(ms).toLocaleString() : 'not recorded');

// Brief 085 (report 105 E2): Export never hands out the game in memory while it isn't the keeper's save.
const EXPORT_OFF_TEXT = {
  newer: 'Saving is off on this page: your save belongs to a newer version of the game, and this page is playing a fresh game in memory. ' +
    'Reload or update the game, then export.',
  'other-tab': 'The game was saved in another tab, so this tab\'s game is out of date. Reload this tab first, then export.',
};

/** Report 105 E1: the line a confirm adds when the backup pool is full, naming the backup that will be removed.
 *  `restoring`: the text of the backup being restored. */
function poolLine(restoring = null) {
  const gone = transferWouldRemove(restoring);
  if (!gone) return '';
  const what = Number.isInteger(gone.creatures) ? `${fmt(gone.creatures)} creatures` : 'its creatures not counted';
  return `<div id="pool-full" class="dim" style="margin:8px 0">This browser keeps a few backups, so the oldest one, from <b>${esc(when(gone.t))}</b> (${what}), will be removed to make room.</div>`;
}

/** Saving is off because the stored save couldn't be read or backed up: offer it exactly as stored, never the game in memory. */
function showLockedSaveExport() {
  const raw = lockedSaveText();
  const m = openModal(`
    <h2 style="margin-top:0">📤 Export save</h2>
    <div id="xfer-off" style="margin-bottom:8px">⚠️ Saving is off on this page, because your save couldn't be read and there was no room to back it up.
      The game on screen is a fresh one, not your save, so it can't be exported. ${raw === null ? 'Your save couldn\'t be read from this browser either.' : 'You can download your save exactly as it is stored instead.'}</div>
    <div class="row spread" style="margin-top:6px">
      ${raw === null ? '<span></span>' : '<button id="xfer-locked" class="primary">⬇️ Download stored save</button>'}
      <button id="xfer-close">Close</button>
    </div>
    <div id="xfer-out" class="dim" style="margin-top:6px;font-size:.8rem"></div>`);
  m.querySelector('#xfer-close').addEventListener('click', closeModal);
  const btn = m.querySelector('#xfer-locked');
  if (btn) btn.addEventListener('click', () => {
    downloadText(`mft-save-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, raw);
    m.querySelector('#xfer-out').textContent = 'A download of your stored save was started.';
  });
}

/** Settings → Export save: a file download and a copy-paste code. */
export async function showExportModal() {
  const off = exportBlocked();
  if (off === 'backup-failed') { showLockedSaveExport(); return; }
  if (off) { toast('⚠️ ' + EXPORT_OFF_TEXT[off], 'bad'); return; }
  const m = openModal(`
    <h2 style="margin-top:0">📤 Export save</h2>
    <div class="dim" style="margin-bottom:8px">Your whole save, to move it to another browser or address. Keep it private: anyone with it gets a copy of your menagerie.</div>
    <div class="row" style="margin-bottom:12px"><button id="xfer-download" class="primary">⬇️ Download save file</button></div>
    <label class="dim" for="xfer-code">Or copy this save code</label>
    <textarea id="xfer-code" readonly rows="4" style="width:100%;box-sizing:border-box;font-size:.7rem;word-break:break-all">Making the code…</textarea>
    <div class="row spread" style="margin-top:6px">
      <button id="xfer-copy" disabled>📋 Copy code</button>
      <button id="xfer-close">Close</button>
    </div>
    <div id="xfer-out" class="dim" style="margin-top:6px;font-size:.8rem"></div>`);
  const out = m.querySelector('#xfer-out');
  m.querySelector('#xfer-close').addEventListener('click', closeModal);
  m.querySelector('#xfer-download').addEventListener('click', () => {
    const now = Date.now();
    downloadText(exportFileName(now), exportFileText(now));
    out.textContent = 'A download of your save file was started.'; // the page can't see whether it was kept (report 051)
  });
  const area = m.querySelector('#xfer-code');
  try {
    area.value = await exportCode();
    m.querySelector('#xfer-copy').disabled = false;
  } catch {
    area.value = '';
    out.textContent = 'This browser can\'t make a save code. Use the save file instead.';
  }
  m.querySelector('#xfer-copy').addEventListener('click', async () => {
    out.textContent = await copyText(area.value, area) ? '📋 Save code copied.' : 'Copying isn\'t allowed here. Select the code and copy it yourself.';
  });
}

/** Settings → Import save: a file or a pasted code. Shows what it holds and asks before anything changes.
 *  `code` (brief 085): a save code that arrived in the address, filled in and checked at once. */
export function showImportModal(code = '') {
  const blocked = transferBlocked();
  if (blocked) { toast('⚠️ ' + BLOCKED_TEXT[blocked], 'bad'); return; }
  const m = openModal(`
    <h2 style="margin-top:0">📥 Import save</h2>
    <div class="dim" style="margin-bottom:8px">Choose a save file or paste a save code. You'll see what it holds before anything changes.</div>
    <label class="dim" for="imp-file">Save file</label>
    <input id="imp-file" type="file" accept=".json,application/json,text/plain" style="width:100%;margin-bottom:10px">
    <label class="dim" for="imp-code">Save code</label>
    <textarea id="imp-code" rows="4" style="width:100%;box-sizing:border-box;font-size:.7rem;word-break:break-all" placeholder="MFTS1.…"></textarea>
    <div id="imp-out" style="margin-top:8px"></div>
    <div class="row spread" style="margin-top:8px">
      <button id="imp-cancel">Cancel</button>
      <button id="imp-check" class="primary">Check save</button>
    </div>`);
  const out = m.querySelector('#imp-out');
  m.querySelector('#imp-cancel').addEventListener('click', closeModal);
  const check = async text => {
    const r = await readTransfer(text);
    if (!r.ok) { out.innerHTML = `<div class="bad" id="imp-refused">⚠️ ${esc(r.message)}</div>`; return; }
    askReplace(r);
  };
  m.querySelector('#imp-check').addEventListener('click', () => check(m.querySelector('#imp-code').value));
  m.querySelector('#imp-file').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    let text;
    try { text = await file.text(); } catch { out.innerHTML = '<div class="bad" id="imp-refused">⚠️ That file couldn\'t be read.</div>'; return; }
    check(text);
  });
  if (typeof code === 'string' && code) {
    m.querySelector('#imp-code').value = code;
    check(code);
  }
}

/**
 * Brief 085: a `#import=<code>` address (from the old address's hand-over page) opens the import screen with that code:
 * the same check, summary and "Replace your current save?" as a pasted code. The fragment is cleared from the address
 * bar first, whatever happens next, so a reload or a shared link never carries the save again. True when it handled one.
 */
export function handleImportHash() {
  const code = importCodeFromHash(location.hash);
  if (code === null) return false;
  history.replaceState(null, '', location.pathname + location.search);
  const blocked = transferBlocked();
  if (blocked) { toast('⚠️ ' + BLOCKED_TEXT[blocked], 'bad'); return true; }
  showImportModal(code);
  return true;
}

/** The import's summary and "Replace your current save?". */
function askReplace(r) {
  const s = r.summary;
  const m = openModal(`
    <h2 style="margin-top:0">📥 This save holds</h2>
    <div id="imp-summary" style="margin:10px 0;line-height:1.6">
      🐾 <b>${fmt(s.creatures)}</b> creatures<br>
      ${COIN} <b>${fmt(s.coins)}</b> coins · ${ESS} <b>${fmt(s.essence)}</b> essence · ${REL} <b>${fmt(s.relics)}</b> relics<br>
      <span class="dim">Save version ${s.version} · exported ${esc(when(s.exportedAt))}</span>
    </div>
    <div style="margin:10px 0"><b>Replace your current save?</b> Your current save is kept as a backup first, so you can restore it from ⚙️ → Restore backup.</div>
    ${poolLine()}
    <div class="row" style="justify-content:flex-end;gap:10px">
      <button id="cfm-no">Cancel</button>
      <button id="cfm-yes" class="primary">Replace my save</button>
    </div>`);
  m.querySelector('#cfm-no').addEventListener('click', closeModal);
  m.querySelector('#cfm-yes').addEventListener('click', () => {
    closeModal();
    finish(replaceSave(importSaveText(r.save, newDeviceId())), 'import');
  });
}

/** Settings → Restore backup: the kept backups (date, creature count), each with Restore. */
export function showRestoreModal() {
  const blocked = transferBlocked();
  if (blocked) { toast('⚠️ ' + BLOCKED_TEXT[blocked], 'bad'); return; }
  const list = saveBackups().map(b => ({ ...b, read: readBackupText(b.text) }));
  const rows = list.map((b, i) => `
    <div class="row spread backup-row" style="margin:6px 0;gap:8px">
      <span>${esc(when(b.t))}<br><span class="dim" style="font-size:.8rem">${b.read.ok ? `🐾 ${fmt(b.read.summary.creatures)} creatures · v${b.read.summary.version}` : 'can\'t be read'}</span></span>
      <button class="restore-btn" data-i="${i}" ${b.read.ok ? '' : 'disabled'}>Restore</button>
    </div>`).join('');
  const m = openModal(`
    <h2 style="margin-top:0">🗂️ Restore backup</h2>
    <div class="dim" style="margin-bottom:8px">Backups this browser kept of your save (before an import, a restore, an update, or a save that couldn't be read).</div>
    ${rows || '<div class="dim" id="no-backups">No backups are kept in this browser yet.</div>'}
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button id="rst-close">Close</button></div>`);
  m.querySelector('#rst-close').addEventListener('click', closeModal);
  m.querySelectorAll('.restore-btn').forEach(btn => btn.addEventListener('click', () => {
    const b = list[Number(btn.dataset.i)];
    const c = openModal(`
      <h3 style="margin-top:0">Are you sure?</h3>
      <div style="margin:10px 0">Restore the backup from <b>${esc(when(b.t))}</b> (${fmt(b.read.summary.creatures)} creatures)?
        Your current save is kept as a backup first.</div>
      ${poolLine(b.text)}
      <div class="row" style="justify-content:flex-end;gap:10px">
        <button id="cfm-no">Cancel</button>
        <button id="cfm-yes" class="primary">Restore it</button>
      </div>`);
    c.querySelector('#cfm-no').addEventListener('click', closeModal);
    c.querySelector('#cfm-yes').addEventListener('click', () => { closeModal(); finish(replaceSave(b.text), 'restore'); });
  }));
}

/** After replaceSave(): on success reload, so the boot loader adopts the new save (migrations included). */
function finish(result, kind) {
  if (!result.ok) { toast('⚠️ ' + BLOCKED_TEXT[result.why], 'bad'); return; }
  noteTransferDone(kind);
  location.reload();
}

/** Called at boot after a reload for an import or restore. */
export function sayTransferDone(kind) {
  toast(kind === 'import' ? '📥 Save imported. Your previous save is kept as a backup.'
    : kind === 'cloud' ? '☁️ Cloud save loaded. Your previous save is kept as a backup.'
      : '🗂️ Backup restored. The save it replaced is kept as a backup.', 'gold');
}
