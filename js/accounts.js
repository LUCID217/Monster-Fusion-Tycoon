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
  storeGet, storeSet, storedSaveText, checkSaveObject, exportBlocked, transferBlocked,
  writeBackup, replaceSave, saveGame, storageOk,
} from './save.js';
import { saveKey } from './devflags.js';
import { importSaveText } from './transfer.js';
import {
  netConfigured, sendMagicLink, exchangeCode, fetchUser, refreshSession, signOutRemote, readAuthRedirect,
  addressWithoutAuth, readCloudSave, insertCloudSave, updateCloudSave,
} from './net.js';

/**
 * Brief 094: keep a save that came from the cloud as a backup of this game's save (the brief 082 path: a new
 * timestamped backup, read back, never pruning an unreadable one), before the keeper's choice writes over it.
 * Returns the backup key, or null when it couldn't be kept (the caller then changes nothing). Lives here, not in
 * save.js, so it stays out of the first download (ship item 12).
 */
function backupSaveText(text) {
  if (!storageOk() || typeof text !== 'string' || transferBlocked()) return null;
  return writeBackup(saveKey(), text, { keepUnreadable: true });
}

/** The current save's `rev` (one more each save, v12) as stored, or null: what a cloud upload last carried. */
function storedSaveRev() {
  try { const r = JSON.parse(storedSaveText())?.rev; return Number.isInteger(r) ? r : null; } catch { return null; }
}

const ACCOUNT_KEY = 'mft_account'; // the sign-in, outside the save (never exported, never in a backup)

/** True when accounts are switched on (and a project is named). */
export function accountsOn() { return netConfigured(); }

// --- The sign-in record --------------------------------------------------------------------------------------------
// { accessToken, refreshToken, expiresAt (ms), user: { id, email } | null, stamp (the cloud row's stamp this browser
//   last saw or wrote, or null), pendingStamp (the stamp of a write sent whose answer hasn't come back, or null),
//   lastUploadAt (ms), lastUploadRev, hold: null | 'conflict' | 'cloud-newer' }
// Signed out, the record may still hold (brief 101):
//   verifier: the PKCE secret of the sign-in link this browser asked for (used once, then dropped);
//   last: { userId, stamp, pendingStamp } from the last sign-out, so the same account on this browser isn't asked
//         "which save?" about its own save.
function readRecord() {
  try {
    const r = JSON.parse(storeGet(ACCOUNT_KEY));
    return r && typeof r === 'object' && !Array.isArray(r) ? r : null;
  } catch { return null; }
}
const hasSession = () => !!(rec && typeof rec.accessToken === 'string' && rec.accessToken);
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
    on: accountsOn(), signedIn: !!(hasSession() && rec.user), email: rec && rec.user ? rec.user.email : null,
    lastUploadAt: rec ? rec.lastUploadAt || null : null, hold: rec ? rec.hold || null : null, status,
  };
}

// Brief 096: payments.js hears a fresh sign-in (to ask the server for purchases), and borrows the token for the
// site's own payment functions. It never sees the refresh token or the cloud save.
const signInHooks = [];
/** Call `fn` after each sign-in this page completes (brief 096). */
export function onSignIn(fn) { if (typeof fn === 'function') signInHooks.push(fn); }
/** The keeper's access token for the site's payment functions (renewed if needed), or null when signed out/offline. */
export async function accessTokenForServer() {
  reread();
  return hasSession() && rec.user ? token() : null;
}

/** A token good for the next minute, renewing it if needed; null when signed out or offline. */
async function token() {
  if (!hasSession()) return null;
  if (Date.now() < rec.expiresAt - CONFIG.accounts.refreshEarlySeconds * 1000) return rec.accessToken;
  const r = await refreshSession(rec.refreshToken);
  if (r.ok && r.data && r.data.access_token) {
    rec.accessToken = r.data.access_token;
    rec.refreshToken = r.data.refresh_token || rec.refreshToken;
    rec.expiresAt = Date.now() + (Number(r.data.expires_in) || 3600) * 1000;
    write();
    return rec.accessToken;
  }
  if (sessionEnded(r)) { forget(); setStatus('signed-out'); tell('signed-out'); } // the sign-in ended
  else setStatus('offline'); // brief 101 (F5): a rate limit, a timeout or a server error is offline, not a sign-out
  return null;
}

/** Brief 101 (F5): only Supabase saying the refresh token is no good ends the sign-in. */
function sessionEnded(r) {
  if (r.status !== 400 && r.status !== 401) return false;
  const d = r.data && typeof r.data === 'object' ? r.data : {};
  return [d.error, d.error_code, d.code].some(v => v === 'invalid_grant' || v === 'refresh_token_not_found');
}

/** Forget the sign-in. The account's last stamp is kept (brief 101, F2), so signing back in to the same account here
 *  carries on without asking which save to keep. */
function forget() {
  const last = rec && rec.user && (rec.stamp || rec.pendingStamp)
    ? { userId: rec.user.id, stamp: rec.stamp || null, pendingStamp: rec.pendingStamp || null } : null;
  rec = last ? { last } : null;
  write();
}

// --- PKCE (brief 101, report 115 F1) -------------------------------------------------------------------------------
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function newVerifier() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}
async function challengeOf(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(digest));
}

// --- Sign in and out -----------------------------------------------------------------------------------------------

/** Email a sign-in link that brings the keeper back to this address. { ok, offline } */
export async function requestSignIn(email) {
  const e = String(email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, why: 'email' };
  // PKCE: the link only works with a secret this browser keeps (report 115 F1), so a link can't sign anyone else in.
  let verifier, challenge;
  try { verifier = newVerifier(); challenge = await challengeOf(verifier); } catch { return { ok: false, why: 'refused' }; }
  reread();
  rec = { ...(rec || {}), verifier };
  write();
  const r = await sendMagicLink(e, location.href.split('#')[0], challenge);
  return r.ok ? { ok: true } : { ok: false, why: r.status === 0 ? 'offline' : 'refused' };
}

/** Sign out: forget the sign-in here (the save in this browser stays exactly as it is). */
export async function signOut() {
  const t = hasSession() ? rec.accessToken : null;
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
  if (!hasSession() || !rec.user) return { done: 'skipped' };
  if (rec.hold || exportBlocked()) return { done: 'skipped' };
  const rev = storedSaveRev();
  if (!force && rec.stamp && rev !== null && rev === rec.lastUploadRev) return { done: 'unchanged' };
  busy = true;
  try {
    const t = await token();
    if (!t) return { done: 'offline' };
    const row = rowFromStored(!rec.stamp);
    if (!row) return { done: 'skipped' };
    // Brief 101 (F2): remember the stamp before sending, so a write whose answer is lost is known as ours later. A
    // retry after a lost answer sends the same stamp: whichever of the two reached the cloud, it carries that stamp.
    if (rec.pendingStamp) row.stamp = rec.pendingStamp;
    rec.pendingStamp = row.stamp; write();
    const r = rec.stamp ? await updateCloudSave(t, rec.user.id, rec.stamp, row, { keepalive })
      : await insertCloudSave(t, row, { keepalive });
    if (r.status === 0 || !r.ok) { setStatus('offline'); return { done: 'offline' }; }
    if (!Array.isArray(r.data) || r.data.length === 0) {
      // Another device wrote since (or a newer version did): stop and ask, writing nothing.
      busy = false;
      const k = await signedIn();
      // Brief 101 (F2): the row was our own write whose answer was lost; it is adopted, so upload this save over it.
      if (k.kind === 'same') return uploadNow({ force, keepalive });
      return { done: 'conflict' };
    }
    rec.stamp = row.stamp; rec.pendingStamp = null; rec.lastUploadAt = Date.now(); rec.lastUploadRev = row.rev;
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
// Review 097 F1: the cloud check in flight (or the last one), so the store waits for it before it claims or applies.
let checking = Promise.resolve();
/** Resolves once the current sign-in comparison with the cloud has finished (at once when none is running). */
export function cloudCheckDone() { return checking.then(() => {}, () => {}); }
/** True while this browser's save is held: the keeper hasn't chosen a save yet, or the cloud's is newer than this build. */
export function saveOnHold() { return !!(rec && rec.hold); }

export function signedIn() {
  const run = compareWithCloud();
  checking = run.catch(() => {});
  return run;
}
async function compareWithCloud() {
  if (!accountsOn() || !hasSession() || !rec.user) return { kind: 'signed-out' };
  if (transferBlocked()) { setStatus('idle'); return { kind: 'blocked' }; } // saving is off here: touch nothing
  setStatus('busy');
  const t = await token();
  if (!t) return { kind: hasSession() ? 'offline' : 'signed-out' };
  const r = await readCloudSave(t, rec.user.id);
  if (!r.ok || !Array.isArray(r.data)) { setStatus('offline'); return { kind: 'offline' }; }
  const row = r.data[0];
  if (!row) {
    rec.stamp = null; rec.pendingStamp = null; rec.hold = null; write();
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
  if (rec.pendingStamp && row.stamp === rec.pendingStamp) {
    // Brief 101 (F2): our own write reached the cloud but its answer didn't reach us: it is the save we sent.
    rec.stamp = row.stamp; rec.pendingStamp = null;
    rec.lastUploadRev = Number.isInteger(row.rev) ? row.rev : null;
    const at = Date.parse(row.updated_at);
    if (Number.isFinite(at)) rec.lastUploadAt = at;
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
  if (!hasSession() || !rec.user) return { ok: false, why: 'signed-out' };
  const backupKey = backupSaveText(JSON.stringify(row.save));
  if (!backupKey) return { ok: false, why: 'backup-failed' };
  saveGame();
  const t = await token();
  if (!t) return { ok: false, why: 'offline' };
  const up = rowFromStored(false);
  if (!up) return { ok: false, why: 'blocked' };
  rec.pendingStamp = up.stamp; write(); // brief 101 (F2)
  const r = await updateCloudSave(t, rec.user.id, row.stamp, up);
  if (!r.ok) { setStatus('offline'); return { ok: false, why: 'offline' }; }
  if (!Array.isArray(r.data) || r.data.length === 0) { await signedIn(); return { ok: false, why: 'changed' }; }
  rec.stamp = up.stamp; rec.pendingStamp = null; rec.hold = null; rec.lastUploadAt = Date.now(); rec.lastUploadRev = up.rev;
  write();
  setStatus('ok');
  for (const fn of signInHooks) fn(); // review 097 F1: the save is settled, so the store may claim now
  return { ok: true, backupKey };
}

/**
 * The keeper keeps the cloud save: this browser's save is backed up first and the cloud save written in its place
 * (save.js replaceSave, the import path), with a new device id. The caller reloads on { ok: true }.
 */
export function keepCloud(row) {
  if (!hasSession() || !rec.user) return { ok: false, why: 'signed-out' };
  const check = checkSaveObject(row.save);
  if (!check.ok) return { ok: false, why: check.why };
  const result = replaceSave(importSaveText(row.save, newDeviceId()));
  if (!result.ok) return result;
  rec.stamp = row.stamp; rec.pendingStamp = null; rec.hold = null; rec.lastUploadRev = null; // the next upload writes the adopted save back
  write();
  return result;
}

// --- Boot ------------------------------------------------------------------------------------------------------------

/** A session from Supabase's token answer, keeping the last stamp when it is the same account (brief 101, F2). */
function adoptSession(d, user) {
  const last = rec && rec.last && rec.last.userId === user.id ? rec.last : null;
  rec = { accessToken: d.access_token, refreshToken: d.refresh_token,
    expiresAt: Date.now() + (Number(d.expires_in) > 0 ? Number(d.expires_in) : 3600) * 1000,
    user, stamp: last ? last.stamp : null, pendingStamp: last ? last.pendingStamp : null,
    lastUploadAt: null, lastUploadRev: null, hold: null };
  write();
}

/** After a sign-in return that signed nothing in, a keeper who was already signed in carries on as before. */
function carryOn() { if (hasSession() && rec.user) signedIn(); }

/**
 * Called once at boot (only when accounts are on). Reads a sign-in return from the address (the sign-in parameters
 * are cleared at once, so a reload or a shared link never carries them), then starts the upload timer and the upload
 * on hide. `onEvent(event, detail)` hears 'status', 'choose', 'cloud-newer', 'uploaded', 'signed-in', 'signed-out',
 * 'sign-in-failed'. Returns true when this load is a sign-in return.
 *
 * Brief 101 (report 115 F1): only a `?code=` from a link this browser asked for is taken, swapped once with the secret
 * kept here. Session tokens in the fragment (a session this browser never started) are refused: nothing is signed in
 * and nothing is sent.
 */
export function startAccounts(onEvent) {
  if (!accountsOn()) return false;
  listener = onEvent;
  rec = readRecord();
  const back = readAuthRedirect(location.search, location.hash);
  if (back) history.replaceState(null, '', addressWithoutAuth(location));
  if (back && back.code) {
    const verifier = rec && typeof rec.verifier === 'string' && rec.verifier ? rec.verifier : null;
    if (rec && 'verifier' in rec) { delete rec.verifier; write(); } // used once, whatever the answer
    if (!verifier) { tell('sign-in-failed', { foreign: true }); carryOn(); }
    else {
      (async () => {
        const r = await exchangeCode(back.code, verifier);
        const d = r.data;
        if (!r.ok || !d || !d.access_token || !d.refresh_token) { tell('sign-in-failed', { offline: r.status === 0 }); carryOn(); return; }
        let u = d.user && d.user.id ? d.user : null;
        if (!u) { const f = await fetchUser(d.access_token); u = f.ok && f.data && f.data.id ? f.data : null; }
        if (!u) { tell('sign-in-failed', { offline: true }); carryOn(); return; }
        adoptSession(d, { id: String(u.id), email: String(u.email || '') });
        tell('signed-in', rec.user);
        // Review 097 F1: compare with the cloud first; the store claims only once the save is settled.
        await signedIn();
        for (const fn of signInHooks) fn();
      })();
    }
  } else if (back && back.refused) {
    tell('sign-in-failed', { foreign: true });
    carryOn();
  } else if (back && back.error) {
    tell('sign-in-failed', { message: back.error });
  } else {
    carryOn();
  }
  setInterval(() => { uploadNow(); }, CONFIG.accounts.uploadEverySeconds * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') uploadNow({ keepalive: true }); // main.js saved first (it listens first)
  });
  return !!back;
}
