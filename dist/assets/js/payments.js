// ============================================================================
// payments.js — the cash store's game side (brief 096, ADR 0018). Logic only: ui_store.js shows and asks.
//
// The game learns about a purchase ONLY from the server's record (the `store` function), on load, after a sign-in
// and after Stripe sends the keeper back. The return address (`?checkout=done`) is only a cue to ask the server; it
// grants nothing. Paid essence and relics arrive as grants: the game claims them under a claim id kept here before
// asking (a lost answer is retried with the same id), adds each grant once through wallet.js and records its id in
// the save's `grantsApplied` (there since schema 12, brief 076, for exactly this), in the same save. Lasting items (the founder banner, the Lantern Night theme) are read from the server's
// purchase record every time, never from the save; Lantern Night is also earned at 60 species in the Dex.
//
// The claim in flight is kept under its own key `mft_store`, outside the save: { pending: { claim, grants } | null }.
// Review 097 F1: the store also lists grants already claimed (90 days, still paid); any not in this save's
// grantsApplied are applied once, so a save replaced at sign-in, restored or imported never loses a purchase. Nothing
// is claimed or applied while the account holds the save (the "which save?" choice open, or the cloud's newer).
// No save format change (`grantsApplied` exists since schema 12; the launch save is v14). With CONFIG.payments.enabled false (or accounts off) nothing here runs.
// ============================================================================

import { CONFIG } from 'config';
import { S } from 'state';
import { storeGet, storeSet, saveGame } from 'save';
import { grant, CURRENCIES } from 'wallet';
import { accountsOn, accessTokenForServer, onSignIn, cloudCheckDone, saveOnHold } from './accounts.js?v=5ea7ed7a';
import { paymentsConfigured, fetchStore, claimGrants, createCheckout } from './net.js?v=496a8308';

const STORE_KEY = 'mft_store';

/** True when the store is switched on (accounts on too). */
export function paymentsOn() { return accountsOn() && paymentsConfigured(); }

let last = null;      // the server's last answer (items, spentCents, capCents, entitlements, blocked)
let status = 'idle';  // 'idle' | 'busy' | 'ok' | 'offline' | 'signed-out' | 'closed'
let listener = null;
const tell = (e, d) => { if (listener) listener(e, d); };

function readLocal() {
  try {
    const r = JSON.parse(storeGet(STORE_KEY));
    const p = r && typeof r === 'object' ? r.pending : null;
    if (p && typeof p.claim === 'string' && Array.isArray(p.grants)) return { pending: { claim: p.claim, grants: p.grants.filter(x => typeof x === 'string') } };
  } catch { /* fresh */ }
  return { pending: null };
}
function writeLocal(l) { storeSet(STORE_KEY, JSON.stringify({ pending: l.pending })); }
const applied = () => (Array.isArray(S.grantsApplied) ? S.grantsApplied : []);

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

/** Add one claimed grant to the game through the wallet, once (its id goes into the save with it). */
function applyGrant(g) {
  if (!g || typeof g.id !== 'string' || applied().includes(g.id)) return 0;
  const c = g.contents && typeof g.contents === 'object' ? g.contents : {};
  for (const k of CURRENCIES) if (Number.isInteger(c[k]) && c[k] > 0) grant(k, c[k], `purchase:${g.item}`);
  if (!Array.isArray(S.grantsApplied)) S.grantsApplied = [];
  S.grantsApplied.push(g.id);
  return 1;
}

/** Apply claimed grants this save lacks (review 097 F1). Saved at once; if the save can't be written here (another tab
 *  wrote, saving off) nothing is lost: the server keeps listing them and the next load applies them to the stored save. */
function reapplyClaimed(list) {
  if (!Array.isArray(list)) return 0;
  let n = 0;
  for (const g of list) n += applyGrant(g);
  if (n) saveGame();
  return n;
}

/** Claim and apply what the server says is ours. The claim id is written before asking, and reused on a retry. */
async function claim(tok, ids) {
  const l = readLocal();
  if (!l.pending && ids.length) { l.pending = { claim: newClaimId(), grants: ids.slice(0, 50) }; writeLocal(l); }
  if (!l.pending) return 0;
  const r = await claimGrants(tok, l.pending.claim, l.pending.grants);
  if (!r.ok || !r.data || !Array.isArray(r.data.grants)) return 0; // kept pending: the next refresh retries it
  // From here to the writes is synchronous: the grants and their ids land in one save, then the claim is done.
  let n = 0;
  for (const g of r.data.grants) n += applyGrant(g);
  // Not saved (saving is off in this tab, or another tab wrote): keep the claim, so the next load (with the stored
  // save, which doesn't hold these ids) claims the same grants again and applies them there.
  if (n && !saveGame()) return n;
  const now = readLocal();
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
  // Review 097 F1: never claim or apply into a save that may be about to be replaced. Wait for the sign-in comparison;
  // while the keeper chooses a save (or the cloud's is newer than this build) grants stay on the server.
  await cloudCheckDone();
  if (saveOnHold()) { status = 'held'; tell('status', status); return { done: 'held' }; }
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
  // Review 097 F1: grants already claimed (by this browser or another, before a save was replaced) that this save
  // hasn't applied: apply each once now. grantsApplied in the save is the source of truth.
  if (saveOnHold()) { status = 'held'; tell('status', status); return { done: 'held' }; }
  added += reapplyClaimed(r.data.claimed);
  const ids = Array.isArray(r.data.grants) ? r.data.grants.map(g => g && g.id).filter(x => typeof x === 'string') : [];
  const fresh = ids.filter(id => !applied().includes(id));
  if (fresh.length) added += await claim(tok, fresh);
  status = 'ok'; tell('status', status);
  if (added) tell('granted', added);
  return { done: 'ok', added };
}

/** Send the keeper to Stripe's hosted checkout for one item. Only the item id (and the attempt id) go to the studio store. */
export async function buy(itemId) {
  if (!paymentsOn()) return { ok: false, why: 'off' };
  const tok = await accessTokenForServer();
  if (!tok) return { ok: false, why: 'signed-out' };
  // One attempt id per purchase attempt; a request that got no answer goes once more with the same id, so the studio
  // store hands back the same Checkout Session rather than opening a second one.
  const attempt = newClaimId();
  let r = await createCheckout(tok, String(itemId), attempt);
  if (r.status === 0) r = await createCheckout(tok, String(itemId), attempt);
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
