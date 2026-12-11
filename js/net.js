// ============================================================================
// net.js — the one network module (brief 094, ADR 0017).
//
// Every call to anything outside the page goes through this file, and only to the Supabase project named in
// CONFIG.accounts (auth: email magic link; REST: the keeper's own cloud save row). Nothing here runs while
// CONFIG.accounts.enabled is false. Game logic never imports this module: fusion, the economy and saving stay
// synchronous and offline (hard rule 1); accounts.js calls it on its own timer, never from the tick.
//
// Only the public anon key is used (it is safe in a page: row-level security decides what each signed-in keeper may
// read and write, supabase/migrations/). No server secret is ever in the client (hard rule 6).
//
// Every function resolves (never throws) with { ok, status, data } (status 0 = no answer: offline, timed out or off).
// ============================================================================

import { CONFIG } from './config.js';

/** True when accounts are switched on and a project is named. */
export function netConfigured() {
  const a = CONFIG.accounts;
  return !!(a && a.enabled && typeof a.supabaseUrl === 'string' && a.supabaseUrl && typeof a.anonKey === 'string' && a.anonKey);
}

const base = () => CONFIG.accounts.supabaseUrl.replace(/\/+$/, '');
// A keepalive request (sent as the page hides) may carry at most 64 KB; a bigger body goes as a normal request.
const KEEPALIVE_MAX_BYTES = 60000;

async function call(path, { method = 'GET', token = null, body, prefer = null, keepalive = false } = {}) {
  if (!netConfigured()) return { ok: false, status: 0, data: null };
  // Supabase's header for the PUBLIC anon key (from CONFIG; never a server secret).
  const headers = new Headers();
  headers.set('apikey', CONFIG.accounts.anonKey);
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (prefer) headers.set('Prefer', prefer);
  const text = body === undefined ? undefined : JSON.stringify(body);
  if (text !== undefined) headers.set('Content-Type', 'application/json');
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), CONFIG.accounts.requestTimeoutMs) : null;
  try {
    const res = await fetch(base() + path, {
      method, headers, body: text, signal: ctl ? ctl.signal : undefined, credentials: 'omit', cache: 'no-store',
      keepalive: keepalive && (text === undefined || text.length < KEEPALIVE_MAX_BYTES),
    });
    const raw = await res.text();
    let data = null;
    if (raw) { try { data = JSON.parse(raw); } catch { data = null; } }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// --- Auth (Supabase GoTrue) ----------------------------------------------------------------------------------------

/** Ask Supabase to email a sign-in link. The link brings the keeper back to `redirectTo` with the session in the
 *  address fragment (never sent to a server). */
export function sendMagicLink(email, redirectTo) {
  return call('/auth/v1/otp?redirect_to=' + encodeURIComponent(redirectTo), { method: 'POST', body: { email, create_user: true } });
}

/** The signed-in user ({ id, email }) for an access token. */
export function fetchUser(accessToken) {
  return call('/auth/v1/user', { token: accessToken });
}

/** A fresh session from a refresh token: data { access_token, refresh_token, expires_in, user }. */
export function refreshSession(refreshToken) {
  return call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: refreshToken } });
}

/** End the session on the server too (best effort; the page forgets it either way). */
export function signOutRemote(accessToken) {
  return call('/auth/v1/logout', { method: 'POST', token: accessToken });
}

/**
 * What a magic link's return address carries in its fragment, read without any network:
 * { session: { accessToken, refreshToken, expiresIn } } | { error: <description> } | null (not a sign-in return).
 */
export function readAuthRedirect(hash) {
  if (typeof hash !== 'string' || hash.length < 2) return null;
  let p;
  try { p = new URLSearchParams(hash.slice(1)); } catch { return null; }
  if (p.get('access_token') && p.get('refresh_token')) {
    const expiresIn = Number(p.get('expires_in'));
    return { session: { accessToken: p.get('access_token'), refreshToken: p.get('refresh_token'), expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600 } };
  }
  if (p.get('error') || p.get('error_description')) return { error: p.get('error_description') || p.get('error') };
  return null;
}

// --- The cloud save row (PostgREST, table CONFIG.accounts.table) --------------------------------------------------
// One row per keeper: { user_id, save, version, rev, creatures, coins, last_played, device_id, stamp, updated_at }.
// `stamp` changes on every write; a write names the stamp it last saw, so a device never writes over a save another
// device wrote since (it gets [] back and asks the keeper instead).

const table = () => '/rest/v1/' + encodeURIComponent(CONFIG.accounts.table);
const COLUMNS = 'save,version,rev,creatures,coins,last_played,device_id,stamp,updated_at';

/** The keeper's cloud save row: data is [] (none yet) or [row]. */
export function readCloudSave(accessToken, userId) {
  return call(`${table()}?select=${COLUMNS}&user_id=eq.${encodeURIComponent(userId)}`, { token: accessToken });
}

/** The first upload: inserts the row only if there is none. data [row] when written, [] when a row already exists. */
export function insertCloudSave(accessToken, row, { keepalive = false } = {}) {
  return call(`${table()}?on_conflict=user_id&select=stamp`, {
    method: 'POST', token: accessToken, body: row, prefer: 'resolution=ignore-duplicates,return=representation', keepalive,
  });
}

/** Write over the row only while it still carries `expectStamp` and isn't from a newer version than `row.version`.
 *  data [row] when written, [] when another device wrote since (or the cloud save is newer). */
export function updateCloudSave(accessToken, userId, expectStamp, row, { keepalive = false } = {}) {
  return call(`${table()}?user_id=eq.${encodeURIComponent(userId)}&stamp=eq.${encodeURIComponent(expectStamp)}` +
    `&version=lte.${encodeURIComponent(row.version)}&select=stamp`, {
    method: 'PATCH', token: accessToken, body: row, prefer: 'return=representation', keepalive,
  });
}
