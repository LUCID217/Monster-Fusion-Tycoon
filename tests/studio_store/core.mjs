// ============================================================================
// netlify/store/core.mjs — the studio store's server logic (moved from MFT's netlify/lib/payments_core.mjs, brief 096,
// purchases reviews 097 and 2; made multi-game 21 Dec 2026, docs/store.md).
//
// Three Netlify Functions call into this file (netlify/functions/): `create-checkout`, `stripe-webhook` and `store`.
// Everything outside (Stripe, Supabase, who the player is) comes in as `deps`, so the tests run the same code against
// a local fake (tests/store/fake_payments.mjs) and Stripe-shaped webhook fixtures (tests/store/fixtures/).
//
// Rules this file keeps:
//   - Every request names a game (`?game=<id>`), checked against catalogues.mjs. Price, currency and contents come
//     from that game's catalogue only; the client sends an item id.
//   - Games call from their own sites: CORS only for the origins config.mjs lists for that game (no wildcard), and
//     the return address after Checkout is the caller's (allow-listed) origin, never an address the client sends.
//   - Three secrets (env): STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY. The key's prefix is
//     the mode: test runs only outside Netlify's production context, live only inside it. Anything missing or
//     mismatched: 503 "off".
//   - A purchase is written by this server only: "open" when its Checkout Session is made, "paid" only from a signed
//     event whose amount, currency, item, game and player match what this server made. One grant per paid session.
//   - The monthly cap counts paid purchases and still-open checkouts across ALL games of the account. "Once only"
//     items are once per account per game. A dispute pauses purchases on the account (all games).
//   - A refund marks the purchase refunded: an unclaimed grant is cancelled, a one-off entitlement goes; currency
//     already in a save is not clawed back (design 6d).
// ============================================================================

import { createHmac, createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { CURRENCY, LIMITS, gameById, itemById } from './catalogues.mjs';
import { STORE_CONFIG } from './config.mjs';

const json = (status, data, extra = null) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(extra || {}) },
});

// --- Settings, mode and the switch ---------------------------------------------------------------------------------

/** The mode a Stripe key selects: 'test' | 'live' | null. */
export function modeOfKey(key) {
  const k = String(key || '');
  if (/^(sk|rk)_test_/.test(k)) return 'test';
  if (/^(sk|rk)_live_/.test(k)) return 'live';
  return null;
}

/** Settings from the environment (secrets), Netlify's deploy context and the committed config. */
export function settingsFrom(env, nfContext, config = STORE_CONFIG) {
  const e = env || {};
  const stripeKey = String(e.STRIPE_SECRET_KEY || '');
  const mode = modeOfKey(stripeKey);
  const deployContext = String((nfContext && nfContext.deploy && nfContext.deploy.context) || e.CONTEXT || '');
  return {
    mode, stripeKey, deployContext, config,
    block: mode && config[mode] ? config[mode] : null,
    webhookSecret: String(e.STRIPE_WEBHOOK_SECRET || ''),
    serviceKey: String(e.SUPABASE_SERVICE_ROLE_KEY || ''),
  };
}

/** Why the store is off, or null. Every reason answers 503 {"error":"off"} (the reason is for tests and logs). */
export function closedReason(s) {
  if (!s.stripeKey) return 'no-stripe-key';
  if (!s.mode) return 'unknown-key';
  if (!s.webhookSecret) return 'no-webhook-secret';
  if (!s.serviceKey) return 'no-service-key';
  // Purchases review 2 H1, kept server-side: Stripe's public test card must never work on the live site, and live
  // money never runs on a preview.
  if (s.mode === 'test' && (!s.deployContext || s.deployContext === 'production')) return 'test-on-production';
  if (s.mode === 'live' && s.deployContext !== 'production') return 'live-off-production';
  if (!s.block || !s.block.supabaseUrl || !s.block.anonKey) return 'no-supabase-project';
  return null;
}

// --- Origins (CORS) and the return address ---------------------------------------------------------------------------

function listAllows(gameCfg, origin) {
  if (!gameCfg || typeof origin !== 'string' || !origin) return false;
  if ((gameCfg.origins || []).includes(origin)) return true;
  return (gameCfg.originPatterns || []).some(p => new RegExp(p).test(origin));
}

/** True when `origin` may call the store for `game`: the mode's list when `s.block` is set, else either list. */
export function originAllowed(s, game, origin) {
  if (s.block) return listAllows(s.block.games && s.block.games[game], origin);
  return ['test', 'live'].some(m => s.config[m] && listAllows(s.config[m].games && s.config[m].games[game], origin));
}

const corsHeaders = origin => ({
  'access-control-allow-origin': origin,
  'access-control-allow-credentials': 'false',
  vary: 'Origin',
});
const PREFLIGHT = {
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-max-age': '600',
};

/** The return address after Checkout: the caller's own origin (already on the game's allow-list) + the game's path. */
export function returnUrlFor(s, game, origin) {
  if (!originAllowed(s, game, origin) || !s.block) return null;
  const g = s.block.games[game];
  return new URL(g.returnPath || '/', origin).href;
}

/** Shared front door for `store` and `create-checkout`: game, origin, preflight, switch. Returns { res } to answer
 *  now, or { s, game, origin, cors } to go on. */
function frontDoor(req, env, deps, nfContext) {
  let game = null;
  try { game = new URL(req.url).searchParams.get('game'); } catch { game = null; }
  if (!gameById(game)) return { res: json(400, { error: 'game' }) };
  const s = settingsFrom(env, nfContext, (deps && deps.config) || STORE_CONFIG);
  const origin = req.headers.get('origin') || '';
  const closed = closedReason(s);
  // Open: only the mode's list. Off: either list, so a game can read "off" (closed) rather than a CORS failure.
  const allowed = closed ? originAllowed({ ...s, block: null }, game, origin) : originAllowed(s, game, origin);
  if (!allowed) return { res: json(403, { error: 'origin' }) }; // no CORS headers at all
  const cors = corsHeaders(origin);
  if (req.method === 'OPTIONS') return { res: new Response(null, { status: 204, headers: { ...cors, ...PREFLIGHT } }) };
  if (closed) return { res: json(503, { error: 'off' }, cors) };
  return { s, game, origin, cors };
}

// --- Stripe's webhook signature (https://docs.stripe.com/webhooks#verify-manually) ---------------------------------

/** True when `header` (Stripe-Signature: t=…,v1=…[,v1=…]) signs `rawBody` with `secret`, within `toleranceSec`. */
export function verifyStripeSignature(rawBody, header, secret, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  if (typeof rawBody !== 'string' || typeof header !== 'string' || !secret) return false;
  let t = null;
  const sigs = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1') sigs.push(v);
  }
  if (!t || !/^\d+$/.test(t) || !sigs.length) return false;
  if (Math.abs(nowSec - Number(t)) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`, 'utf8').digest();
  return sigs.some(sg => {
    if (!/^[0-9a-f]{64}$/i.test(sg)) return false;
    const got = Buffer.from(sg, 'hex');
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

/** A Stripe-Signature header for `rawBody` (what Stripe sends; the tests sign fixtures with it). */
export function signStripePayload(rawBody, secret, tSec = Math.floor(Date.now() / 1000)) {
  return `t=${tSec},v1=${createHmac('sha256', secret).update(`${tSec}.${rawBody}`, 'utf8').digest('hex')}`;
}

// --- The cap's month -----------------------------------------------------------------------------------------------

/** The first instant of `now`'s calendar month in `timeZone`, as an ISO string (UTC). */
export function monthStartIso(now, timeZone = LIMITS.capTimeZone) {
  const f = new Intl.DateTimeFormat('en-AU', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const local = d => Object.fromEntries(f.formatToParts(d).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
  const p = local(now);
  // Guess the start as if the zone were UTC, then correct by the zone's offset at that instant (twice, for DST).
  let guess = Date.UTC(p.year, p.month - 1, 1, 0, 0, 0);
  for (let i = 0; i < 2; i++) {
    const q = local(new Date(guess));
    const asUtc = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute, q.second);
    guess += Date.UTC(p.year, p.month - 1, 1, 0, 0, 0) - asUtc;
  }
  return new Date(guess).toISOString();
}

/** Cents counted toward the cap: paid (or disputed) this month, plus checkouts still open. Every game's rows. */
export function spentCents(rows, now) {
  const since = Date.parse(monthStartIso(now));
  const nowMs = now.getTime();
  let n = 0;
  for (const r of rows) {
    const at = Date.parse(r.created_at);
    if (!(at >= since)) continue;
    if (r.status === 'paid' || r.status === 'disputed') n += r.cents;
    else if (r.status === 'open' && Date.parse(r.expires_at) > nowMs) n += r.cents;
  }
  return n;
}

// --- Who is asking -------------------------------------------------------------------------------------------------

async function player(req, deps) {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.get('authorization') || '');
  if (!m) return null;
  const u = await deps.auth.userFor(m[1]);
  return u && typeof u.id === 'string' && u.id ? u : null;
}

/** The player's lasting items in `game`: from paid purchases only (never from a save). */
function entitlementsOf(game, purchases) {
  const out = {};
  for (const p of purchases) {
    if (p.status !== 'paid' || p.game !== game) continue;
    const it = itemById(game, p.item);
    if (it && it.entitlement) out[it.entitlement] = true;
  }
  return out;
}

/** What the store screen shows for `game`, built only from its catalogue. `mine`: this game's purchases. */
function itemsFor(game, mine, now, all = false) {
  return gameById(game).items.filter(i => all || i.onSale !== false).map(i => {
    const owned = i.once && mine.some(p => p.item === i.id && (p.status === 'paid' || p.status === 'disputed'
      || (p.status === 'open' && Date.parse(p.expires_at) > now.getTime())));
    return { id: i.id, name: i.name, cents: i.cents, currency: CURRENCY, contents: { ...i.contents }, once: !!i.once, owned: !!owned };
  });
}

// --- create-checkout -------------------------------------------------------------------------------------------------

/** The Idempotency-Key for one purchase attempt: the same player, game, item and attempt id always give the same key,
 *  so a retried request gets Stripe's first session back (or an error), never a second session. */
export function idempotencyKey(userId, game, itemId, attempt) {
  return 'ets-co-' + createHash('sha256').update(`${userId}|${game}|${itemId}|${attempt}`).digest('hex').slice(0, 48);
}

/** POST ?game=<id> { item, attempt } with the player's Supabase token → { url } (Stripe's hosted page). Any price in
 *  the body is ignored. `attempt`: the client's id for this purchase attempt (a retry sends the same one). */
export async function handleCreateCheckout(req, env, deps, nfContext) {
  const d = frontDoor(req, env, deps, nfContext);
  if (d.res) return d.res;
  const { s, game, origin, cors } = d;
  if (req.method !== 'POST') return json(405, { error: 'method' }, cors);
  const who = await player(req, deps);
  if (!who) return json(401, { error: 'sign-in' }, cors);
  let body;
  try { body = JSON.parse(await req.text()); } catch { return json(400, { error: 'body' }, cors); }
  const item = itemById(game, body && body.item);
  // H3: an item held off sale is refused (deps.sellHeld is a test seam for the once/refund rules; live deps never set it).
  if (!item || (item.onSale === false && deps.sellHeld !== true)) return json(400, { error: 'item' }, cors);
  const attempt = body && body.attempt;
  if (typeof attempt !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(attempt)) return json(400, { error: 'attempt' }, cors);
  const now = deps.now ? deps.now() : new Date();
  const purchases = await deps.store.purchasesFor(who.id); // every game: the cap and a dispute are per account
  const mine = purchases.filter(p => p.game === game);
  if (purchases.some(p => p.status === 'disputed')) return json(403, { error: 'disputed' }, cors);
  if (item.once && itemsFor(game, mine, now, true).find(i => i.id === item.id).owned) return json(409, { error: 'once' }, cors);
  const spent = spentCents(purchases, now);
  if (spent + item.cents > LIMITS.monthlyCapCents) return json(403, { error: 'cap', spentCents: spent, capCents: LIMITS.monthlyCapCents }, cors);
  // Stripe's 30-minute floor + a minute, rounded up to the whole minute (a retry within that minute sends the very same
  // parameters, which Stripe requires for a repeated Idempotency-Key; a later retry gets Stripe's error, not a session).
  const expiresMs = Math.ceil((now.getTime() + (LIMITS.checkoutExpiresMinutes + 1) * 60000) / 60000) * 60000;
  const back = returnUrlFor(s, game, origin);
  if (!back) return json(403, { error: 'origin' });
  const ok = new URL(back); ok.searchParams.set('checkout', 'done');
  const cancel = new URL(back); cancel.searchParams.set('checkout', 'cancelled');
  const session = await deps.stripe.createSession({
    item, game, userId: who.id, email: who.email || null, successUrl: ok.href, cancelUrl: cancel.href,
    expiresAtSec: Math.floor(expiresMs / 1000), idempotencyKey: idempotencyKey(who.id, game, item.id, attempt),
  });
  if (!session || typeof session.id !== 'string' || typeof session.url !== 'string') return json(502, { error: 'stripe' }, cors);
  // A retried attempt gets the same session back from Stripe: its purchase row is already written.
  if (!(await deps.store.purchase(session.id))) {
    await deps.store.insertPurchase({
      session_id: session.id, user_id: who.id, game, item: item.id, cents: item.cents, currency: CURRENCY, status: 'open',
      created_at: now.toISOString(), expires_at: new Date(expiresMs).toISOString(),
    });
  }
  return json(200, { url: session.url }, cors);
}

// --- stripe-webhook --------------------------------------------------------------------------------------------------

/** Stripe's events, signed with the webhook secret. No CORS (Stripe is not a browser). Always 200 once the signature is
 *  good (so Stripe stops retrying); 400 for a bad signature; 500 only when the database couldn't be written. */
export async function handleWebhook(req, env, deps, nfContext) {
  const s = settingsFrom(env, nfContext, (deps && deps.config) || STORE_CONFIG);
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (closedReason(s)) return json(503, { error: 'off' }); // review 097 F4: the switch gates events too
  const raw = await req.text();
  const nowSec = Math.floor((deps.now ? deps.now() : new Date()).getTime() / 1000);
  if (!verifyStripeSignature(raw, req.headers.get('stripe-signature') || '', s.webhookSecret, nowSec)) return json(400, { error: 'signature' });
  let ev;
  try { ev = JSON.parse(raw); } catch { return json(400, { error: 'body' }); }
  if (!ev || typeof ev.id !== 'string' || typeof ev.type !== 'string' || !ev.data || !ev.data.object) return json(400, { error: 'event' });
  if (ev.livemode !== (s.mode === 'live')) return json(200, { ignored: 'livemode' }); // an event from the other mode
  await deps.store.recordEvent({ event_id: ev.id, type: ev.type, at: new Date(nowSec * 1000).toISOString() });
  const o = ev.data.object;
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') return paid(o, ev, deps);
  if (ev.type === 'checkout.session.expired') {
    if (typeof o.id === 'string') await deps.store.updatePurchase(o.id, ['open'], { status: 'expired' });
    return json(200, { done: 'expired' });
  }
  if (ev.type === 'charge.refunded') return refunded(o, deps);
  if (ev.type === 'charge.dispute.created') {
    const p = typeof o.payment_intent === 'string' ? await deps.store.purchaseByPaymentIntent(o.payment_intent) : null;
    if (p) { await deps.store.updatePurchase(p.session_id, ['paid'], { status: 'disputed' }); await cancelGrant(p, deps); }
    return json(200, { done: p ? 'disputed' : 'unknown' });
  }
  return json(200, { ignored: ev.type });
}

async function paid(o, ev, deps) {
  if (o.payment_status !== 'paid') return json(200, { ignored: 'unpaid' }); // an async method: its own event follows
  const p = typeof o.id === 'string' ? await deps.store.purchase(o.id) : null;
  if (!p) return json(200, { ignored: 'unknown-session' }); // not a session this server made
  const item = itemById(p.game, p.item);
  const md = o.metadata || {};
  const userOk = o.client_reference_id === p.user_id && md.item === p.item && md.game === p.game;
  if (!item || !userOk || o.amount_total !== item.cents || String(o.currency).toLowerCase() !== CURRENCY || o.mode !== 'payment') {
    await deps.store.updatePurchase(p.session_id, ['open', 'expired'], { status: 'mismatch', event_id: ev.id });
    return json(200, { done: 'mismatch' });
  }
  if (p.status === 'open' || p.status === 'expired') {
    // A one-off item already paid on another session of this game (two tabs): kept as duplicate for a manual refund.
    if (item.once) {
      const all = await deps.store.purchasesFor(p.user_id);
      if (all.some(q => q.game === p.game && q.item === item.id && q.session_id !== p.session_id && (q.status === 'paid' || q.status === 'disputed'))) {
        await deps.store.updatePurchase(p.session_id, ['open', 'expired'], { status: 'duplicate', event_id: ev.id, payment_intent: o.payment_intent || null });
        return json(200, { done: 'duplicate' });
      }
    }
    await deps.store.updatePurchase(p.session_id, ['open', 'expired'], { status: 'paid', event_id: ev.id, payment_intent: o.payment_intent || null, paid_at: new Date().toISOString() });
  }
  const now = await deps.store.purchase(p.session_id);
  if (!now || now.status !== 'paid') return json(200, { done: 'not-paid' });
  // One grant per session: the store refuses a second (a replayed or repeated event grants nothing).
  const made = await deps.store.insertGrant({
    id: randomUUID(), session_id: p.session_id, user_id: p.user_id, game: p.game, item: p.item, contents: { ...item.contents },
    status: 'granted', claim_id: null,
  });
  return json(200, { done: made ? 'granted' : 'already' });
}

async function cancelGrant(p, deps) {
  // Only a grant the game hasn't claimed yet; currency already in a save is not clawed back (design 6d).
  await deps.store.updateGrant(p.session_id, { status: 'granted', claimed: false }, { status: 'cancelled' });
}

async function refunded(o, deps) {
  const p = typeof o.payment_intent === 'string' ? await deps.store.purchaseByPaymentIntent(o.payment_intent) : null;
  if (!p) return json(200, { done: 'unknown' });
  // A partial refund is left for a person to decide; a full one takes the item back.
  if (o.refunded !== true && !(o.amount_refunded >= o.amount)) return json(200, { done: 'partial' });
  await deps.store.updatePurchase(p.session_id, ['paid', 'disputed', 'duplicate'], { status: 'refunded' });
  await cancelGrant(p, deps);
  return json(200, { done: 'refunded' });
}

// --- store (a game's one window on its purchases) --------------------------------------------------------------------

/** GET ?game=<id> → { items, spentCents, capCents, entitlements, blocked, grants (paid, not yet claimed), claimed
 *  (claimed in the last LIMITS.claimedWindowDays, purchase still paid: the game applies any its save lacks) }.
 *  POST ?game=<id> { claim, grants: [ids] } → { grants } claimed under that claim id. The same claim id again returns
 *  the same grants (a lost answer is retried with the same id). Only this game's grants, ever. */
export async function handleStore(req, env, deps, nfContext) {
  const d = frontDoor(req, env, deps, nfContext);
  if (d.res) return d.res;
  const { game, cors } = d;
  const who = await player(req, deps);
  if (!who) return json(401, { error: 'sign-in' }, cors);
  const now = deps.now ? deps.now() : new Date();
  if (req.method === 'GET') {
    const purchases = await deps.store.purchasesFor(who.id);
    const mine = purchases.filter(p => p.game === game);
    const grants = await deps.store.unclaimedGrants(who.id, game);
    const since = new Date(now.getTime() - LIMITS.claimedWindowDays * 86400000).toISOString();
    const paidSessions = new Set(mine.filter(p => p.status === 'paid').map(p => p.session_id));
    const claimed = (await deps.store.claimedGrants(who.id, game, since))
      .filter(g => g.status === 'granted' && paidSessions.has(g.session_id));
    return json(200, {
      items: itemsFor(game, mine, now, deps.sellHeld === true), spentCents: spentCents(purchases, now), capCents: LIMITS.monthlyCapCents,
      entitlements: entitlementsOf(game, purchases), blocked: purchases.some(p => p.status === 'disputed'),
      grants: grants.map(g => ({ id: g.id, item: g.item, contents: g.contents })),
      claimed: claimed.map(g => ({ id: g.id, item: g.item, contents: g.contents })),
    }, cors);
  }
  if (req.method === 'POST') {
    let body;
    try { body = JSON.parse(await req.text()); } catch { return json(400, { error: 'body' }, cors); }
    const claim = body && body.claim;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    // Review 2 L7: a grant id that isn't a UUID is dropped here (PostgREST would answer 400, which became a 500).
    const ids = body && Array.isArray(body.grants) ? body.grants.filter(x => typeof x === 'string' && uuid.test(x)).slice(0, 50) : [];
    if (typeof claim !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(claim)) return json(400, { error: 'claim' }, cors);
    const got = await deps.store.claimGrants(who.id, game, claim, ids);
    return json(200, { grants: got.map(g => ({ id: g.id, item: g.item, contents: g.contents })) }, cors);
  }
  return json(405, { error: 'method' }, cors);
}
