# 096: Payments in Stripe test mode, built behind a switch (batch 6)

**Status:** done 2026-12-13 (report 121). Run with Eugene's replacement gate: brief 101 done and clean (report 120), instead of 095.
**Written:** 2026-12-11 by Claude (chat). Scheduled cloud run.
**Eugene's answers:** sheet Q6, Q10, Q11 yes (11 Dec): Stripe hosted checkout, test mode first; keep the starter pack (A$4.99, once per account) and the Lantern Night theme (A$3.99, also earned at 60 species). E6 yes: real prices wait for the price re-model, so prices here are the design doc's proposals and stay editable in one place. **11 Dec:** "I need a way to test the transactions work and are secure without spending my money." Eugene hasn't created the Stripe account yet: this ships **off** and is proved against Stripe's test fixtures and a local fake.

## Before you start
- Fetch `origin/feat/accounts`. Start only if `_briefs/095-review-accounts.md` produced a report on it with nothing Critical or High open; otherwise stop, push nothing, end with "095 not clean; 096 not started".
- `git switch -c feat/payments origin/feat/accounts`. Read `docs/design/store-and-ads.md` sections 3, 6 and 7.

## Do
1. `CONFIG.payments.enabled = false`; `CONFIG.payments.mode = 'test'`. The catalogue (design section 3, seven items) lives in one server-side file; **the client never sends a price**, only an item id.
2. **Netlify Functions:** `create-checkout` (needs a logged-in user from 094; builds a Stripe Checkout Session from the server catalogue) and `stripe-webhook` (verifies Stripe's signature with the webhook secret; on `checkout.session.completed` records the purchase in Supabase keyed by the event id so a retry grants once; on refund, takes the item back). Secrets only in Netlify environment variables.
3. **Granting:** the game learns about a purchase only from the server record (on load and after returning from checkout), never from the redirect URL. Starter pack once per account; the theme's earned route at 60 species ships with it.
4. **Spending cap** (design section 7) enforced on the server.
5. **Store screen:** the seven items with what's in them and what they're worth in days of play; no countdowns, no "best value" badges (design section 3). Use the item icons that exist; mark art as placeholder until the store art (brief 089's follow-up) lands.
6. **Tests** with a local fake and Stripe's test webhook fixtures: a forged webhook (bad signature) grants nothing; a replayed event grants once; a client-sent price is ignored; refund takes the item back; the cap holds; the starter pack can't be bought twice; switch off = no store entry.
7. **Eugene's test-mode run-through** in the report: create the Stripe account under Salt and Wool Pty Ltd, stay in test mode, the environment variables to set, and the test card numbers to use on his phone. Nothing goes live in this brief.

## Done when
`MFT_RELEASE=1 bash tools/check.sh` gives `CHECK: OK`; `dist/` rebuilt; report says first whether the save format changed.

## Out of scope
Live keys, real prices, ads, creating any real account.

## Rules and housekeeping
About 90 minutes; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; don't answer Needs Eugene questions; push `feat/payments` only; report (Production deploys: 0); mark done; NOTES and milestone line.
