// ============================================================================
// tests/fake_payments.mjs — a local fake of what the payment functions talk to (brief 096): Supabase's purchases,
// grants and stripe_events tables (with the unique keys and conditional updates of
// supabase/migrations/20261213000000_payments.sql), who a token belongs to, and Stripe's Checkout Session API.
// Plus Stripe-shaped events built from tests/fixtures/stripe/*.json and signed the way Stripe signs them.
// Never the network.
// ============================================================================

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { signStripePayload } from '../netlify/lib/payments_core.mjs';

export const TEST_ENV = Object.freeze({
  PAYMENTS_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_fake_never_real',
  STRIPE_WEBHOOK_SECRET: 'whsec_fake_test_secret',
  URL: 'https://game.example.test/',
  STORE_RETURN_URL: 'https://game.example.test/', // review 097 F2: required; URL alone no longer opens the store
});

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'stripe');
export const fixture = name => JSON.parse(readFileSync(join(FIX, name + '.json'), 'utf8'));

export function createFakePayments() {
  const purchases = new Map(); // session_id -> row
  const grants = new Map();    // session_id -> grant
  const events = new Map();    // event_id -> row
  const users = new Map();     // token -> { id, email }
  const sessions = [];         // what create-checkout asked Stripe for
  let n = 0;
  const copy = o => JSON.parse(JSON.stringify(o));
  const fake = {
    purchases, grants, events, sessions, stripeDown: false,
    clock: null, // a Date to pretend "now" is (null = the real clock)
    now() { return fake.clock ? new Date(fake.clock.getTime()) : new Date(); },
    token(id, email = `${id}@example.com`) { const t = `tok-${++n}`; users.set(t, { id, email }); return t; },
    deps() {
      return {
        sellHeld: fake.sellHeld === true, // H3: the once/refund tests sell the held starter pack through this seam
        now: () => fake.now(),
        auth: { async userFor(t) { return users.get(t) || null; } },
        stripe: {
          async createSession(p) {
            if (fake.stripeDown) return null;
            const id = `cs_test_fake${String(++n).padStart(6, '0')}`;
            sessions.push({ id, ...p, item: p.item.id, cents: p.item.cents });
            return { id, url: `https://checkout.stripe.test/c/pay/${id}` };
          },
        },
        store: {
          async purchasesFor(u) { return [...purchases.values()].filter(p => p.user_id === u).map(copy); },
          async purchase(s) { return purchases.has(s) ? copy(purchases.get(s)) : null; },
          async purchaseByPaymentIntent(pi) { const p = [...purchases.values()].find(x => x.payment_intent === pi); return p ? copy(p) : null; },
          async insertPurchase(row) {
            if (purchases.has(row.session_id)) throw new Error('fake: duplicate session');
            purchases.set(row.session_id, { payment_intent: null, event_id: null, paid_at: null, ...copy(row) });
          },
          async updatePurchase(s, from, patch) {
            const p = purchases.get(s);
            if (!p || !from.includes(p.status)) return null;
            if (patch.payment_intent && [...purchases.values()].some(x => x !== p && x.payment_intent === patch.payment_intent)) throw new Error('fake: payment_intent unique');
            Object.assign(p, copy(patch));
            return copy(p);
          },
          async insertGrant(g) {
            if (grants.has(g.session_id)) return false; // unique session_id
            grants.set(g.session_id, { claimed_at: null, ...copy(g) });
            return true;
          },
          async updateGrant(s, { status, claimed }, patch) {
            const g = grants.get(s);
            if (g && g.status === status && !(claimed === false && g.claim_id)) Object.assign(g, copy(patch));
          },
          async unclaimedGrants(u) { return [...grants.values()].filter(g => g.user_id === u && g.status === 'granted' && !g.claim_id).map(copy); },
          async claimedGrants(u, since) { return [...grants.values()].filter(g => g.user_id === u && g.claim_id && g.claimed_at >= since).map(copy); },
          async claimGrants(u, claim, ids) {
            for (const g of grants.values()) {
              if (g.user_id === u && g.status === 'granted' && !g.claim_id && ids.includes(g.id)) { g.claim_id = claim; g.claimed_at = fake.now().toISOString(); }
            }
            return [...grants.values()].filter(g => g.user_id === u && g.claim_id === claim).map(copy);
          },
          async recordEvent(row) { if (!events.has(row.event_id)) events.set(row.event_id, copy(row)); },
        },
      };
    },
    /** The checkout.session.completed fixture filled in for a session create-checkout made (Stripe would send this). */
    completedEvent(sessionId, over = {}) {
      const ev = fixture('checkout.session.completed');
      const p = purchases.get(sessionId);
      const o = ev.data.object;
      ev.id = `evt_test_fake${String(++n).padStart(6, '0')}`;
      o.id = sessionId;
      o.client_reference_id = p.user_id;
      o.metadata = { item: p.item, user_id: p.user_id };
      o.amount_total = o.amount_subtotal = p.cents;
      o.payment_intent = `pi_test_fake${String(++n).padStart(6, '0')}`;
      Object.assign(o, over);
      return ev;
    },
    /** The charge.refunded fixture for a paid purchase. */
    refundEvent(sessionId) {
      const ev = fixture('charge.refunded');
      const p = purchases.get(sessionId);
      ev.id = `evt_test_fake${String(++n).padStart(6, '0')}`;
      Object.assign(ev.data.object, { payment_intent: p.payment_intent, amount: p.cents, amount_captured: p.cents, amount_refunded: p.cents, refunded: true });
      return ev;
    },
  };
  return fake;
}

/** A webhook Request as Stripe sends it: the raw body, signed with `secret` at `tSec`. */
export function webhookRequest(event, { secret = TEST_ENV.STRIPE_WEBHOOK_SECRET, tSec, raw } = {}) {
  const body = raw !== undefined ? raw : JSON.stringify(event, null, 2);
  return new Request('https://game.example.test/.netlify/functions/stripe-webhook', {
    method: 'POST', body, headers: { 'content-type': 'application/json', 'stripe-signature': signStripePayload(body, secret, tSec) },
  });
}
