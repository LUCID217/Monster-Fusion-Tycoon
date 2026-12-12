// ============================================================================
// payments.js — the cash store's game side (brief 096, ADR 0018). Logic only: ui_store.js shows and asks.
//
// The game learns about a purchase ONLY from the server's record (the `store` function), on load, after a sign-in
// and after Stripe sends the keeper back. The return address (`?checkout=done`) is only a cue to ask the server; it
// grants nothing. Paid essence and relics arrive as grants: the game claims them under a claim id kept here before
// asking (a lost answer is retried with the same id), adds each grant once through wallet.js, saves, and remembers
// the grant ids it applied. Lasting items (the founder banner, the Lantern Night theme) are read from the server's
// purchase record every time, never from the save; Lantern Night is also earned at 60 species in the Dex.
//
// Kept under its own key `mft_store`, outside the save: { applied: [grant ids], pending: { claim, grants } | null }.
// No save format change. With CONFIG.payments.enabled false (or accounts off) nothing here runs.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { storeGet, storeSet, saveGame } from './save.js';
import { grant, CURRENCIES } from './wallet.js';
import { accountsOn, accessTokenForServer, onSignIn } from './accounts.js';
import { paymentsConfigured, fetchStore, claimGrants, createCheckout } from './net.js';

const STORE_KEY = 'mft_store';
const APPLIED_MAX = 500;

/** True when the store is switched on (accounts on too). */
export function paymentsOn() { return accountsOn() && paymentsConfigured(); }

let last = null;      // the server's last answer (items, spentCents, capCents, entitlements, blocked)
let status = 'idle';  // 'idle' | 'busy' | 'ok' | 'offline' | 'signed-out' | 'closed'
let listener = null;
const tell = (e, d) => { if (listener) listener(e, d); };

function readLocal() {
  try {
    const r = JSON.parse(storeGet(STORE_KEY));
    if (r && typeof r === 'object' && Array.isArray(r.applied)) return { applied: r.applied.filter(x => typeof x === 'string'), pending: r.pending || null };
  } catch { /* fresh */ }
  return { applied: [], pending: null };
}
function writeLocal(l) { storeSet(STORE_KEY, JSON.stringify({ applied: l.applied.slice(-APPLIED_MAX), pending: l.pending })); }

function newClaimId() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
}

/** Lantern Night earned in play: this many species in the Dex. */
export function themeEarned() { return Object.keys(S.discovered || {}).length >= CONFIG.payments.themeEarnedAtSpecies; }

/** What the store screen shows. */
export function storeState() {
  const ent = last && last.entitlements ? last.entitlements : {};
  return {
    on: paymentsOn(), status, items: last ? last.items : [], spentCents: last ? last.spentCents : 0,
    capCents: last ? last.capCents : 0, blocked: !!(last && last.blocked),
    entitlements: { founderBanner: !!ent.founderBanner, lanternNight: !!ent.lanternNight || themeEarned(), lanternNightEarned: themeEarned() },
  };
}

/** About how many days of free play an item's contents are worth (design 3), to the nearest half day. */
export function daysOfPlay(contents) {
  const d = (contents.essence || 0) / CONFIG.payments.essencePerFreeDay + (contents.relics || 0) / CONFIG.payments.relicsPerFreeDay;
  return Math.round(d * 2) / 2;
}

/** Add one claimed grant to the game through the wallet, once. */
function applyGrant(g, l) {
  if (!g || typeof g.id !== 'string' || l.applied.includes(g.id)) return 0;
  const c = g.contents && typeof g.contents === 'object' ? g.contents : {};
  for (const k of CURRENCIES) if (Number.isInteger(c[k]) && c[k] > 0) grant(k, c[k], `purchase:${g.item}`);
  l.applied.push(g.id);
  return 1;
}

/** Claim and apply what the server says is ours. The claim id is written before asking, and reused on a retry. */
async function claim(tok, ids) {
  const l = readLocal();
  if (!l.pending && ids.length) { l.pending = { claim: newClaimId(), grants: ids.slice(0, 50) }; writeLocal(l); }
  if (!l.pending) return 0;
  const r = await claimGrants(tok, l.pending.claim, l.pending.grants);
  if (!r.ok || !r.data || !Array.isArray(r.data.grants)) return 0; // kept pending: the next refresh retries it
  // Read again after the wait (another call may have applied some meanwhile); from here to the write is synchronous.
  const now = readLocal();
  let n = 0;
  for (const g of r.data.grants) n += applyGrant(g, now);
  if (n) saveGame(); // the game save first, then the ids it now holds
  if (now.pending && now.pending.claim === l.pending.claim) now.pending = null;
  writeLocal(now);
  return n;
}

/** Ask the server for the store and any new grants. Resolves with what happened. One at a time. */
let queue = Promise.resolve();
export function refreshStore() {
  const run = queue.then(refreshOnce, refreshOnce);
  queue = run.catch(() => {});
  return run;
}
async function refreshOnce() {
  if (!paymentsOn()) return { done: 'off' };
  status = 'busy'; tell('status', status);
  const tok = await accessTokenForServer();
  if (!tok) { status = 'signed-out'; tell('status', status); return { done: 'signed-out' }; }
  // A claim whose answer was lost goes again first, with the same id.
  let added = await claim(tok, []);
  const r = await fetchStore(tok);
  if (!r.ok || !r.data) {
    status = r.status === 0 ? 'offline' : r.status === 503 ? 'closed' : 'offline';
    tell('status', status);
    if (added) tell('granted', added);
    return { done: status };
  }
  last = r.data;
  const ids = Array.isArray(r.data.grants) ? r.data.grants.map(g => g && g.id).filter(x => typeof x === 'string') : [];
  const fresh = ids.filter(id => !readLocal().applied.includes(id));
  if (fresh.length) added += await claim(tok, fresh);
  status = 'ok'; tell('status', status);
  if (added) tell('granted', added);
  return { done: 'ok', added };
}

/** Send the keeper to Stripe's hosted checkout for one item. Only the item id goes to the server. */
export async function buy(itemId) {
  if (!paymentsOn()) return { ok: false, why: 'off' };
  const tok = await accessTokenForServer();
  if (!tok) return { ok: false, why: 'signed-out' };
  const r = await createCheckout(tok, String(itemId));
  if (r.ok && r.data && typeof r.data.url === 'string' && /^https:\/\//.test(r.data.url)) return { ok: true, url: r.data.url };
  return { ok: false, why: r.status === 0 ? 'offline' : (r.data && r.data.error) || 'error' };
}

/**
 * Boot: read (and clear) a checkout return from the address, then ask the server, now and after each sign-in. After
 * a return from Stripe, ask again a few times (the webhook may land a moment after the keeper is back). Returns
 * 'done' | 'cancelled' | null for this load's checkout return.
 */
export function startPayments(onEvent) {
  if (!paymentsOn()) return null;
  listener = onEvent;
  const q = new URLSearchParams(location.search);
  const back = q.get('checkout');
  const ret = back === 'done' || back === 'cancelled' ? back : null;
  if (back !== null) {
    q.delete('checkout');
    const qs = q.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  }
  onSignIn(() => { refreshStore(); });
  if (ret === 'done') for (const ms of CONFIG.payments.refreshAfterCheckoutMs) setTimeout(() => { refreshStore(); }, ms);
  else refreshStore();
  return ret;
}
