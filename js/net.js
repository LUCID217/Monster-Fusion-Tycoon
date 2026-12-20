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

// Technical knobs for accounts and the store, defaulted here (this file loads only when accounts are on) so the first
// download stays in budget (ship item 12). Any of them set in config.js wins.
const DEFAULTS = {
  accounts: { table: 'cloud_saves', requestTimeoutMs: 10000, refreshEarlySeconds: 60 }, // 094 table; offline after 10 s; renew 60 s early
  payments: { functionsPath: '/.netlify/functions/', refreshAfterCheckoutMs: [0, 3000, 8000, 20000] }, // after Stripe sends the keeper back
};
for (const [g, d] of Object.entries(DEFAULTS)) {
  if (!CONFIG[g]) continue;
  for (const [k, v] of Object.entries(d)) if (CONFIG[g][k] === undefined) CONFIG[g][k] = v;
}

/** True when accounts are switched on and a project is named. */
export function netConfigured() {
  const a = CONFIG.accounts;
  if (!(a && a.enabled && typeof a.supabaseUrl === 'string' && a.supabaseUrl && typeof a.anonKey === 'string' && a.anonKey)) return false;
  // Purchases review 2 H1: a build with the store in test mode (its Supabase project is a throwaway) runs accounts and
  // the store only on a deploy preview or localhost, so a stray merge can't put a test store on the live site.
  if (CONFIG.payments && CONFIG.payments.enabled && CONFIG.payments.mode !== 'live' && !testHostHere()) return false;
  return true;
}

/** True on a Netlify deploy preview, localhost or a .test name (where a test-mode store may run). */
export function testHost(host) {
  const h = String(host || '').toLowerCase();
  return /^deploy-preview-\d+--[a-z0-9-]+\.netlify\.app$/.test(h) || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(h) || /\.(localhost|test)$/.test(h);
}
function testHostHere() { try { return testHost(new URL(location.href).hostname); } catch { return false; } }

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

/** Ask Supabase to email a sign-in link (brief 101, PKCE). The link is bound to `codeChallenge`, the hash of a secret
 *  only this browser keeps, so it brings back `?code=…` that is useless without that secret. */
export function sendMagicLink(email, redirectTo, codeChallenge) {
  return call('/auth/v1/otp?redirect_to=' + encodeURIComponent(redirectTo), {
    method: 'POST', body: { email, create_user: true, code_challenge: codeChallenge, code_challenge_method: 's256' },
  });
}

/** Swap a sign-in link's code, with this browser's secret, for a session:
 *  data { access_token, refresh_token, expires_in, user }. */
export function exchangeCode(authCode, codeVerifier) {
  return call('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: authCode, code_verifier: codeVerifier } });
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
 * What a sign-in link's return address carries, read without any network (brief 101, PKCE):
 * { code } (swap it with this browser's secret) | { error: <description> } | { refused: true } (session tokens in the
 * fragment: a session this browser never started, so it is never taken, ADR 0017) | null (not a sign-in return).
 */
export function readAuthRedirect(search, hash) {
  let q, f;
  try { q = new URLSearchParams(typeof search === 'string' ? search : ''); } catch { q = new URLSearchParams(); }
  try { f = new URLSearchParams(typeof hash === 'string' && hash.length > 1 ? hash.slice(1) : ''); } catch { f = new URLSearchParams(); }
  if (f.get('access_token') || f.get('refresh_token')) return { refused: true };
  const err = q.get('error_description') || q.get('error') || f.get('error_description') || f.get('error');
  if (err) return { error: err };
  const code = q.get('code');
  if (code) return { code };
  return null;
}

/** The address with every sign-in parameter taken out of the query and the fragment (other parameters stay). */
export function addressWithoutAuth(loc) {
  const QUERY = ['code', 'error', 'error_code', 'error_description'];
  const AUTH = [...QUERY, 'access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'type',
    'provider_token', 'provider_refresh_token'];
  const q = new URLSearchParams(loc.search);
  for (const k of QUERY) q.delete(k);
  const qs = q.toString();
  let h = loc.hash && loc.hash.length > 1 ? new URLSearchParams(loc.hash.slice(1)) : null;
  const authHash = h && AUTH.some(k => h.has(k));
  if (authHash) { for (const k of AUTH) h.delete(k); }
  const hs = h ? (authHash ? h.toString() : loc.hash.slice(1)) : '';
  return loc.pathname + (qs ? '?' + qs : '') + (hs ? '#' + hs : '');
}

// --- The studio store (brief 096, ADR 0018; moved to the studio site 21 Dec 2026, ets-site docs/store.md) -----------
// Netlify Functions on the studio site, called cross-origin with ?game=<CONFIG.store.game>: never Stripe or Supabase
// directly from the page. Only the keeper's Supabase access token and an item id or grant ids are sent: never a price.
// Off unless payments are on and this host has a store address.

/** The studio store's address for this host: testBase on a deploy preview or localhost, liveBase on the live host,
 *  '' anywhere else (a portal, an unknown host). */
export function storeBase() {
  const st = CONFIG.store;
  if (!st) return '';
  let host = '';
  try { host = new URL(location.href).hostname; } catch { return ''; }
  const b = testHost(host) ? st.testBase : host === st.liveHost ? st.liveBase : '';
  return typeof b === 'string' && /^https?:\/\/[^/?#]+\/?$/.test(b) ? b.replace(/\/+$/, '') : '';
}

/** True when payments are switched on (they need accounts too) and this host has a store address. */
export function paymentsConfigured() {
  return netConfigured() && !!(CONFIG.payments && CONFIG.payments.enabled) && !!storeBase();
}

async function fnCall(name, { method = 'GET', token, body } = {}) {
  if (!paymentsConfigured()) return { ok: false, status: 0, data: null };
  const headers = new Headers();
  headers.set('Authorization', 'Bearer ' + token);
  const text = body === undefined ? undefined : JSON.stringify(body);
  if (text !== undefined) headers.set('Content-Type', 'application/json');
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), CONFIG.accounts.requestTimeoutMs) : null;
  try {
    const url = storeBase() + CONFIG.payments.functionsPath + name + '?game=' + encodeURIComponent(CONFIG.store.game);
    const res = await fetch(url, {
      method, headers, body: text, signal: ctl ? ctl.signal : undefined, credentials: 'omit', cache: 'no-store',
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

/** The store as the server sees it: { items, spentCents, capCents, entitlements, blocked, grants }. */
export function fetchStore(token) { return fnCall('store', { token }); }
/** Claim paid grants under `claim` (a retry sends the same claim id): data { grants }. */
export function claimGrants(token, claim, grantIds) { return fnCall('store', { method: 'POST', token, body: { claim, grants: grantIds } }); }
/** A Stripe Checkout page for one item: data { url }. Only the item id and this attempt's id are sent (a retry sends
 *  the same attempt, so the store never opens a second Checkout Session for it). */
export function createCheckout(token, itemId, attempt) { return fnCall('create-checkout', { method: 'POST', token, body: { item: itemId, attempt } }); }

// --- The cloud save row (PostgREST, table CONFIG.accounts.table) --------------------------------------------------
// One row per keeper per game (the studio project, key (user_id, game); game = CONFIG.store.game):
// { user_id, game, save, version, rev, creatures, coins, last_played, device_id, stamp, updated_at }.
// `stamp` changes on every write; a write names the stamp it last saw, so a device never writes over a save another
// device wrote since (it gets [] back and asks the keeper instead).

const table = () => '/rest/v1/' + encodeURIComponent(CONFIG.accounts.table);
const gameEq = () => '&game=eq.' + encodeURIComponent(CONFIG.store.game);
const COLUMNS = 'save,version,rev,creatures,coins,last_played,device_id,stamp,updated_at';

/** The keeper's cloud save row: data is [] (none yet) or [row]. */
export function readCloudSave(accessToken, userId) {
  return call(`${table()}?select=${COLUMNS}&user_id=eq.${encodeURIComponent(userId)}${gameEq()}`, { token: accessToken });
}

/** The first upload: inserts the row only if there is none. data [row] when written, [] when a row already exists. */
export function insertCloudSave(accessToken, row, { keepalive = false } = {}) {
  return call(`${table()}?on_conflict=user_id,game&select=stamp`, {
    method: 'POST', token: accessToken, body: { ...row, game: CONFIG.store.game }, prefer: 'resolution=ignore-duplicates,return=representation', keepalive,
  });
}

/** Write over the row only while it still carries `expectStamp` and isn't from a newer version than `row.version`.
 *  data [row] when written, [] when another device wrote since (or the cloud save is newer). */
export function updateCloudSave(accessToken, userId, expectStamp, row, { keepalive = false } = {}) {
  return call(`${table()}?user_id=eq.${encodeURIComponent(userId)}${gameEq()}&stamp=eq.${encodeURIComponent(expectStamp)}` +
    `&version=lte.${encodeURIComponent(row.version)}&select=stamp`, {
    method: 'PATCH', token: accessToken, body: row, prefer: 'return=representation', keepalive,
  });
}
