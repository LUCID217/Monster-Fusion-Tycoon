// ============================================================================
// accounts.js — sign-in and cloud saves (brief 094, ADR 0017). Logic only: ui_account.js shows and asks.
//
// The save in this browser stays the source of truth while playing. Signed in, a copy goes to the keeper's one cloud
// row on a timer (CONFIG.accounts.uploadEverySeconds, only when the save changed) and as the page hides: never in
// the game tick, and never from game logic. At sign-in:
//   - no cloud save: this browser's save is uploaded;
//   - the cloud row is the one this browser last wrote: nothing to ask, uploads carry on;
//   - another save is there: the keeper sees both (creatures, coins, last played) and picks one. The one not kept
//     is backed up in this browser first (save.js backups, brief 082's path), so either can be restored;
//   - the cloud save is from a newer version of the game: it is never overwritten (ADR 0004) nor loaded here.
// Each upload names the stamp it last saw, so a device never writes over a save another device wrote meanwhile: it
// stops uploading and the keeper is asked again.
//
// The sign-in (tokens and who) is kept under its own key, outside the save: no save format change.
// With CONFIG.accounts.enabled false nothing here runs.
// ============================================================================

import { CONFIG } from './config.js';
import { S, newDeviceId } from './state.js';
import {
  storeGet, storeSet, storedSaveText, storedSaveRev, checkSaveObject, exportBlocked, transferBlocked,
  backupSaveText, replaceSave, saveGame, storageOk,
} from './save.js';
import { importSaveText } from './transfer.js';
import {
  netConfigured, sendMagicLink, fetchUser, refreshSession, signOutRemote, readAuthRedirect,
  readCloudSave, insertCloudSave, updateCloudSave,
} from './net.js';

const ACCOUNT_KEY = 'mft_account'; // the sign-in, outside the save (never exported, never in a backup)

/** True when accounts are switched on (and a project is named). */
export function accountsOn() { return netConfigured(); }

// --- The sign-in record --------------------------------------------------------------------------------------------
// { accessToken, refreshToken, expiresAt (ms), user: { id, email } | null, stamp (the cloud row's stamp this browser
//   last saw or wrote, or null), lastUploadAt (ms), lastUploadRev, hold: null | 'conflict' | 'cloud-newer' }
function readRecord() {
  try {
    const r = JSON.parse(storeGet(ACCOUNT_KEY));
    return r && typeof r === 'object' && typeof r.accessToken === 'string' ? r : null;
  } catch { return null; }
}
let rec = null;
function write() { storeSet(ACCOUNT_KEY, rec ? JSON.stringify(rec) : null); }
/** Another tab may have uploaded (a new stamp) or signed out since: read the stored record before acting on it.
 *  Without storage the record lives only in memory, so it is kept as it is. */
function reread() { if (storageOk()) rec = readRecord(); }

let listener = null;
let status = 'idle'; // 'idle' | 'busy' | 'offline' | 'ok' | 'conflict' | 'cloud-newer' | 'signed-out'
function tell(event, detail) { if (listener) listener(event, detail); }
function setStatus(s) { status = s; tell('status', s); }

/** What Settings shows. */
export function accountState() {
  return {
    on: accountsOn(), signedIn: !!(rec && rec.user), email: rec && rec.user ? rec.user.email : null,
    lastUploadAt: rec ? rec.lastUploadAt || null : null, hold: rec ? rec.hold || null : null, status,
  };
}

/** A token good for the next minute, renewing it if needed; null when signed out or offline. */
async function token() {
  if (!rec) return null;
  if (Date.now() < rec.expiresAt - CONFIG.accounts.refreshEarlySeconds * 1000) return rec.accessToken;
  const r = await refreshSession(rec.refreshToken);
  if (r.ok && r.data && r.data.access_token) {
    rec.accessToken = r.data.access_token;
    rec.refreshToken = r.data.refresh_token || rec.refreshToken;
    rec.expiresAt = Date.now() + (Number(r.data.expires_in) || 3600) * 1000;
    write();
    return rec.accessToken;
  }
  if (r.status >= 400 && r.status < 500) { forget(); setStatus('signed-out'); tell('signed-out'); } // the sign-in ended
  else setStatus('offline');
  return null;
}

function forget() { rec = null; write(); }

// --- Sign in and out -----------------------------------------------------------------------------------------------

/** Email a sign-in link that brings the keeper back to this address. { ok, offline } */
export async function requestSignIn(email) {
  const e = String(email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, why: 'email' };
  const r = await sendMagicLink(e, location.href.split('#')[0]);
  return r.ok ? { ok: true } : { ok: false, why: r.status === 0 ? 'offline' : 'refused' };
}

/** Sign out: forget the sign-in here (the save in this browser stays exactly as it is). */
export async function signOut() {
  const t = rec && rec.accessToken;
  forget();
  setStatus('idle');
  if (t) await signOutRemote(t);
}

// --- The cloud save ------------------------------------------------------------------------------------------------

/** A cloud row's summary, as the import check reads it: { ok, version, creatures, coins, lastPlayed } or { ok: false, why }. */
export function cloudSummary(row) {
  if (!row || typeof row !== 'object') return { ok: false, why: 'corrupt' };
  const check = checkSaveObject(row.save);
  if (!check.ok) return { ok: false, why: check.why, version: check.version ?? row.version };
  const lastSeen = Number.isFinite(row.save.lastSeen) ? row.save.lastSeen : Date.parse(row.updated_at);
  return { ok: true, version: check.version, creatures: Object.keys(check.state.creatures).length,
    coins: check.state.resources.coins, lastPlayed: Number.isFinite(lastSeen) ? lastSeen : null };
}

/** This browser's save, for the choice. */
export function localSummary() {
  return { creatures: Object.keys(S.creatures).length, coins: S.resources.coins, lastPlayed: S.lastSeen, version: S.version };
}

/** The row an upload writes, from the save as stored in this browser (the source of truth). */
function rowFromStored(withUser) {
  const text = storedSaveText();
  if (text === null) return null;
  let save;
  try { save = JSON.parse(text); } catch { return null; }
  const check = checkSaveObject(save);
  if (!check.ok) return null;
  const row = {
    save, version: check.version, rev: Number.isInteger(save.rev) ? save.rev : 0,
    creatures: Object.keys(check.state.creatures).length, coins: Math.floor(check.state.resources.coins) || 0,
    last_played: new Date(Number.isFinite(save.lastSeen) ? save.lastSeen : Date.now()).toISOString(),
    device_id: typeof save.deviceId === 'string' ? save.deviceId : '', stamp: newDeviceId(),
  };
  if (withUser) row.user_id = rec.user.id;
  return row;
}

let busy = false;

/**
 * Upload this browser's save if it changed since the last upload (or `force`). Never while saving is off, another
 * tab saved, or the keeper still has to choose. { done: 'uploaded' | 'unchanged' | 'skipped' | 'offline' | 'conflict' }.
 * On 'conflict' the keeper is asked (the 'choose' event) before anything else is written.
 */
export async function uploadNow({ force = false, keepalive = false } = {}) {
  if (!accountsOn() || busy) return { done: 'skipped' };
  reread();
  if (!rec || !rec.user) return { done: 'skipped' };
  if (rec.hold || exportBlocked()) return { done: 'skipped' };
  const rev = storedSaveRev();
  if (!force && rec.stamp && rev !== null && rev === rec.lastUploadRev) return { done: 'unchanged' };
  busy = true;
  try {
    const t = await token();
    if (!t) return { done: 'offline' };
    const row = rowFromStored(!rec.stamp);
    if (!row) return { done: 'skipped' };
    const r = rec.stamp ? await updateCloudSave(t, rec.user.id, rec.stamp, row, { keepalive })
      : await insertCloudSave(t, row, { keepalive });
    if (r.status === 0 || !r.ok) { setStatus('offline'); return { done: 'offline' }; }
    if (!Array.isArray(r.data) || r.data.length === 0) {
      // Another device wrote since (or a newer version did): stop and ask, writing nothing.
      busy = false;
      await signedIn();
      return { done: 'conflict' };
    }
    rec.stamp = row.stamp; rec.lastUploadAt = Date.now(); rec.lastUploadRev = row.rev;
    write();
    setStatus('ok');
    tell('uploaded');
    return { done: 'uploaded' };
  } finally { busy = false; }
}

/**
 * Compare this browser's save with the cloud's and act (see the top of this file). Resolves with
 * { kind: 'uploaded' | 'same' | 'choose' | 'cloud-newer' | 'offline' | 'blocked' | 'signed-out', cloud?, local? }.
 * 'choose' is also told to the listener, which shows both saves.
 */
export async function signedIn() {
  if (!accountsOn() || !rec || !rec.user) return { kind: 'signed-out' };
  if (transferBlocked()) { setStatus('idle'); return { kind: 'blocked' }; } // saving is off here: touch nothing
  setStatus('busy');
  const t = await token();
  if (!t) return { kind: rec ? 'offline' : 'signed-out' };
  const r = await readCloudSave(t, rec.user.id);
  if (!r.ok || !Array.isArray(r.data)) { setStatus('offline'); return { kind: 'offline' }; }
  const row = r.data[0];
  if (!row) {
    rec.stamp = null; rec.hold = null; write();
    saveGame();
    const up = await uploadNow({ force: true });
    return { kind: up.done === 'uploaded' ? 'uploaded' : up.done };
  }
  const cloud = cloudSummary(row);
  const cloudVersion = Number.isInteger(row.version) ? row.version : cloud.version;
  if ((Number.isInteger(cloudVersion) && cloudVersion > CONFIG.save.schemaVersion) || (!cloud.ok && cloud.why === 'newer')) {
    rec.hold = 'cloud-newer'; write();
    setStatus('cloud-newer');
    tell('cloud-newer', { version: cloudVersion });
    return { kind: 'cloud-newer' };
  }
  if (rec.stamp && row.stamp === rec.stamp) {
    rec.hold = null; write();
    setStatus('ok');
    return { kind: 'same' };
  }
  rec.hold = 'conflict'; write();
  setStatus('conflict');
  saveGame();
  const choice = { row, cloud, local: localSummary() };
  tell('choose', choice);
  return { kind: 'choose', ...choice };
}

/**
 * The keeper keeps this browser's save: the cloud save is backed up here first, then the cloud row is written over
 * (only while it still holds the save they were shown). { ok, why?, backupKey? }
 */
export async function keepThisDevice(row) {
  if (!rec || !rec.user) return { ok: false, why: 'signed-out' };
  const backupKey = backupSaveText(JSON.stringify(row.save));
  if (!backupKey) return { ok: false, why: 'backup-failed' };
  saveGame();
  const t = await token();
  if (!t) return { ok: false, why: 'offline' };
  const up = rowFromStored(false);
  if (!up) return { ok: false, why: 'blocked' };
  const r = await updateCloudSave(t, rec.user.id, row.stamp, up);
  if (!r.ok) { setStatus('offline'); return { ok: false, why: 'offline' }; }
  if (!Array.isArray(r.data) || r.data.length === 0) { await signedIn(); return { ok: false, why: 'changed' }; }
  rec.stamp = up.stamp; rec.hold = null; rec.lastUploadAt = Date.now(); rec.lastUploadRev = up.rev;
  write();
  setStatus('ok');
  return { ok: true, backupKey };
}

/**
 * The keeper keeps the cloud save: this browser's save is backed up first and the cloud save written in its place
 * (save.js replaceSave, the import path), with a new device id. The caller reloads on { ok: true }.
 */
export function keepCloud(row) {
  if (!rec || !rec.user) return { ok: false, why: 'signed-out' };
  const check = checkSaveObject(row.save);
  if (!check.ok) return { ok: false, why: check.why };
  const result = replaceSave(importSaveText(row.save, newDeviceId()));
  if (!result.ok) return result;
  rec.stamp = row.stamp; rec.hold = null; rec.lastUploadRev = null; // the next upload writes the adopted save back
  write();
  return result;
}

// --- Boot ------------------------------------------------------------------------------------------------------------

/**
 * Called once at boot (only when accounts are on). Reads a sign-in return from the address (the fragment is cleared
 * at once, so a reload or a shared link never carries the tokens), then starts the upload timer and the upload on
 * hide. `onEvent(event, detail)` hears 'status', 'choose', 'cloud-newer', 'uploaded', 'signed-in', 'signed-out',
 * 'sign-in-failed'. Returns true when this load is a sign-in return.
 */
export function startAccounts(onEvent) {
  if (!accountsOn()) return false;
  listener = onEvent;
  rec = readRecord();
  const back = readAuthRedirect(location.hash);
  if (back) history.replaceState(null, '', location.pathname + location.search);
  if (back && back.session) {
    const s = back.session;
    rec = { accessToken: s.accessToken, refreshToken: s.refreshToken, expiresAt: Date.now() + s.expiresIn * 1000,
      user: null, stamp: null, lastUploadAt: null, lastUploadRev: null, hold: null };
    write();
    (async () => {
      const u = await fetchUser(s.accessToken);
      if (!u.ok || !u.data || !u.data.id) { forget(); tell('sign-in-failed', { offline: u.status === 0 }); return; }
      rec.user = { id: String(u.data.id), email: String(u.data.email || '') };
      write();
      tell('signed-in', rec.user);
      await signedIn();
    })();
  } else if (back && back.error) {
    tell('sign-in-failed', { message: back.error });
  } else if (rec && rec.user) {
    signedIn();
  }
  setInterval(() => { uploadNow(); }, CONFIG.accounts.uploadEverySeconds * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') uploadNow({ keepalive: true }); // main.js saved first (it listens first)
  });
  return !!back;
}
