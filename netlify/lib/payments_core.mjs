// ============================================================================
// netlify/lib/payments_core.mjs — the cash store's server logic (brief 096, design sections 3, 6 and 7).
//
// Three Netlify Functions call into this file (netlify/functions/): `create-checkout`, `stripe-webhook` and `store`.
// Everything outside (Stripe, Supabase, who the keeper is) comes in as `deps`, so the tests run the same code against
// a local fake (tests/fake_payments.mjs) and Stripe-shaped webhook fixtures (tests/fixtures/stripe/).
//
// Rules this file keeps:
//   - Off unless PAYMENTS_ENABLED is "true", and only ever with a Stripe TEST key (sk_test_…): a live key, or a
//     live-mode event, is refused. Live mode is a later brief.
//   - The client sends an item id; the price, the currency and the contents come from catalogue.mjs only.
//   - A purchase is written by this server only: "open" when its Checkout Session is made, "paid" only from a
//     checkout.session.completed event carrying a valid Stripe signature, the amount and currency the catalogue says,
//     and a session this server made. One grant per paid session (a replay or a second event grants nothing).
//   - The monthly cap (design 7) counts paid purchases and still-open checkouts in Australia's month.
//   - A refund marks the purchase refunded: an unclaimed grant is cancelled, a one-off entitlement goes; essence and
//     relics already in the save are not clawed back (design 6d). A dispute stops new purchases on the account.
// ============================================================================

import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { ITEMS, CURRENCY, LIMITS, itemById } from './catalogue.mjs';

const json = (status, data) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

/** Settings read from the environment (Netlify environment variables; never in the repo or the page). */
export function settingsFrom(env) {
  const e = env || {};
  const key = String(e.STRIPE_SECRET_KEY || '');
  return {
    enabled: e.PAYMENTS_ENABLED === 'true',
    testKey: /^sk_test_/.test(key) || /^rk_test_/.test(key),
    stripeKey: key,
    webhookSecret: String(e.STRIPE_WEBHOOK_SECRET || ''),
    // Review 097 F2: only an explicit return address (set per deploy context); Netlify's runtime URL is production's.
    returnUrl: String(e.STORE_RETURN_URL || ''),
    context: String(e.CONTEXT || ''), // Netlify's deploy context (production, deploy-preview, branch-deploy, dev)
  };
}

/** Purchases review 2 H1: hosts a test-mode store may run on: a Netlify deploy preview, localhost, or a .test name. */
export function testHost(host) {
  const h = String(host || '').toLowerCase();
  return /^deploy-preview-\d+--[a-z0-9-]+\.netlify\.app$/.test(h) || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(h) || /\.(localhost|test)$/.test(h);
}
const hostOf = url => { try { return new URL(url).hostname; } catch { return ''; } };

/** Why the store can't take a purchase right now, or null. */
function closedReason(s, req) {
  if (!s.enabled) return 'off';
  if (!s.testKey) return 'not-test-mode'; // brief 096: test mode only; a live (or missing) key never runs
  if (!s.returnUrl) return 'no-return-url';
  // Purchases review 2 H1: a test-mode store never runs on the live site: not in Netlify's production context, and
  // only when both the request and the return address are on a deploy preview (or localhost / a .test name).
  if (s.context === 'production') return 'test-on-production';
  if (!testHost(hostOf(s.returnUrl)) || (req && !testHost(hostOf(req.url)))) return 'test-off-preview';
  return null;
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
  return sigs.some(s => {
    if (!/^[0-9a-f]{64}$/i.test(s)) return false;
    const got = Buffer.from(s, 'hex');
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
  const parts = tz => {
    const f = new Intl.DateTimeFormat('en-AU', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    return d => Object.fromEntries(f.formatToParts(d).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
  };
  const local = parts(timeZone);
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

/** Cents counted toward the cap: paid (or disputed) this month, plus checkouts still open. */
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

async function keeper(req, deps) {
  const h = req.headers.get('authorization') || '';
  const m = /^Bearer\s+(\S+)$/.exec(h);
  if (!m) return null;
  const u = await deps.auth.userFor(m[1]);
  return u && typeof u.id === 'string' && u.id ? u : null;
}

/** The keeper's lasting items: from paid purchases only (never from the save). */
function entitlementsOf(purchases) {
  const out = {};
  for (const p of purchases) {
    if (p.status !== 'paid') continue;
    const it = itemById(p.item);
    if (it && it.entitlement) out[it.entitlement] = true;
  }
  return out;
}

/** What the store screen shows, built only from the catalogue (prices go to the page; nothing comes back). */
function itemsFor(purchases, now, all = false) {
  return ITEMS.filter(i => all || i.onSale !== false).map(i => {
    const owned = i.once && purchases.some(p => p.item === i.id && (p.status === 'paid' || p.status === 'disputed'
      || (p.status === 'open' && Date.parse(p.expires_at) > now.getTime())));
    return { id: i.id, name: i.name, cents: i.cents, currency: CURRENCY, contents: { ...i.contents }, once: !!i.once, owned: !!owned };
  });
}

// --- create-checkout -------------------------------------------------------------------------------------------------

/** POST { item } with the keeper's Supabase token → { url } (Stripe's hosted page). Any price in the body is ignored. */
export async function handleCreateCheckout(req, env, deps) {
  const s = settingsFrom(env);
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const closed = closedReason(s, req);
  if (closed) return json(503, { error: closed });
  const who = await keeper(req, deps);
  if (!who) return json(401, { error: 'sign-in' });
  let body;
  try { body = JSON.parse(await req.text()); } catch { return json(400, { error: 'body' }); }
  const item = itemById(body && body.item);
  // H3: an item held off sale is refused (deps.sellHeld is a test seam for the once/refund rules; live deps never set it).
  if (!item || (item.onSale === false && deps.sellHeld !== true)) return json(400, { error: 'item' });
  const now = deps.now ? deps.now() : new Date();
  const purchases = await deps.store.purchasesFor(who.id);
  if (purchases.some(p => p.status === 'disputed')) return json(403, { error: 'disputed' });
  if (item.once && itemsFor(purchases, now, true).find(i => i.id === item.id).owned) return json(409, { error: 'once' });
  const spent = spentCents(purchases, now);
  if (spent + item.cents > LIMITS.monthlyCapCents) return json(403, { error: 'cap', spentCents: spent, capCents: LIMITS.monthlyCapCents });
  const expiresAt = new Date(now.getTime() + LIMITS.checkoutExpiresMinutes * 60000 + 60000); // Stripe's floor + a minute
  const back = new URL(s.returnUrl);
  const ok = new URL(back); ok.searchParams.set('checkout', 'done');
  const cancel = new URL(back); cancel.searchParams.set('checkout', 'cancelled');
  const session = await deps.stripe.createSession({
    item, userId: who.id, email: who.email || null, successUrl: ok.href, cancelUrl: cancel.href,
    expiresAtSec: Math.floor(expiresAt.getTime() / 1000),
  });
  if (!session || typeof session.id !== 'string' || typeof session.url !== 'string') return json(502, { error: 'stripe' });
  await deps.store.insertPurchase({
    session_id: session.id, user_id: who.id, item: item.id, cents: item.cents, currency: CURRENCY, status: 'open',
    created_at: now.toISOString(), expires_at: expiresAt.toISOString(),
  });
  return json(200, { url: session.url });
}

// --- stripe-webhook --------------------------------------------------------------------------------------------------

/** Stripe's events, signed with the webhook secret. Always 200 once the signature is good (so Stripe stops retrying a
 *  handled or ignored event); 400 for a bad signature; 500 only when the database couldn't be written (Stripe retries). */
export async function handleWebhook(req, env, deps) {
  const s = settingsFrom(env);
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (!s.enabled || !s.webhookSecret) return json(503, { error: 'off' }); // review 097 F4: the switch gates events too
  const wclosed = closedReason(s, req); // purchases review 2 H1: no test-mode events on the live site either
  if (wclosed) return json(503, { error: wclosed });
  const raw = await req.text();
  const nowSec = Math.floor((deps.now ? deps.now() : new Date()).getTime() / 1000);
  if (!verifyStripeSignature(raw, req.headers.get('stripe-signature') || '', s.webhookSecret, nowSec)) return json(400, { error: 'signature' });
  let ev;
  try { ev = JSON.parse(raw); } catch { return json(400, { error: 'body' }); }
  if (!ev || typeof ev.id !== 'string' || typeof ev.type !== 'string' || !ev.data || !ev.data.object) return json(400, { error: 'event' });
  if (ev.livemode !== false) return json(200, { ignored: 'livemode' }); // test mode only (brief 096)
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
  const item = itemById(p.item);
  const userOk = o.client_reference_id === p.user_id && o.metadata && o.metadata.item === p.item;
  if (!item || !userOk || o.amount_total !== item.cents || String(o.currency).toLowerCase() !== CURRENCY || o.mode !== 'payment') {
    await deps.store.updatePurchase(p.session_id, ['open', 'expired'], { status: 'mismatch', event_id: ev.id });
    return json(200, { done: 'mismatch' });
  }
  if (p.status === 'open' || p.status === 'expired') {
    // A one-off item already paid on another session (two tabs): kept as paid-duplicate for a manual refund, no grant.
    if (item.once) {
      const all = await deps.store.purchasesFor(p.user_id);
      if (all.some(q => q.item === item.id && q.session_id !== p.session_id && (q.status === 'paid' || q.status === 'disputed'))) {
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
    id: randomUUID(), session_id: p.session_id, user_id: p.user_id, item: p.item, contents: { ...item.contents },
    status: 'granted', claim_id: null,
  });
  return json(200, { done: made ? 'granted' : 'already' });
}

async function cancelGrant(p, deps) {
  // Only a grant the game hasn't claimed yet; essence and relics already in a save are not clawed back (design 6d).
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

// --- store (the game's one window on its purchases) ------------------------------------------------------------------

/** GET → { items, spentCents, capCents, entitlements, grants (paid, not yet claimed), claimed (claimed in the last
 *  LIMITS.claimedWindowDays, purchase still paid: the game applies any its save's grantsApplied lacks) }.
 *  POST { claim, grants: [ids] } → { grants } claimed under that claim id. The same claim id again returns the same
 *  grants (a lost answer is retried with the same id, so nothing is lost and nothing is applied twice). */
export async function handleStore(req, env, deps) {
  const s = settingsFrom(env);
  const closed = closedReason(s, req);
  if (closed) return json(503, { error: closed });
  const who = await keeper(req, deps);
  if (!who) return json(401, { error: 'sign-in' });
  const now = deps.now ? deps.now() : new Date();
  if (req.method === 'GET') {
    const purchases = await deps.store.purchasesFor(who.id);
    const grants = await deps.store.unclaimedGrants(who.id);
    // Review 097 F1: grants already claimed (in the window) and still paid for, so the game re-applies any its
    // current save lacks. The save's grantsApplied is the source of truth for "applied once".
    const since = new Date(now.getTime() - LIMITS.claimedWindowDays * 86400000).toISOString();
    const paidSessions = new Set(purchases.filter(p => p.status === 'paid').map(p => p.session_id));
    const claimed = (await deps.store.claimedGrants(who.id, since))
      .filter(g => g.status === 'granted' && paidSessions.has(g.session_id));
    return json(200, {
      items: itemsFor(purchases, now, deps.sellHeld === true), spentCents: spentCents(purchases, now), capCents: LIMITS.monthlyCapCents,
      entitlements: entitlementsOf(purchases), blocked: purchases.some(p => p.status === 'disputed'),
      grants: grants.map(g => ({ id: g.id, item: g.item, contents: g.contents })),
      claimed: claimed.map(g => ({ id: g.id, item: g.item, contents: g.contents })),
    });
  }
  if (req.method === 'POST') {
    let body;
    try { body = JSON.parse(await req.text()); } catch { return json(400, { error: 'body' }); }
    const claim = body && body.claim;
    const ids = body && Array.isArray(body.grants) ? body.grants.filter(x => typeof x === 'string').slice(0, 50) : [];
    if (typeof claim !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(claim)) return json(400, { error: 'claim' });
    const got = await deps.store.claimGrants(who.id, claim, ids);
    return json(200, { grants: got.map(g => ({ id: g.id, item: g.item, contents: g.contents })) });
  }
  return json(405, { error: 'method' });
}
