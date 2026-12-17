# Stripe webhook fixtures (brief 096)

Test-mode event bodies in the shape Stripe documents for `checkout.session.completed` and `charge.refunded`
(API version 2024-06-20; https://docs.stripe.com/api/events/object, /api/checkout/sessions/object, /api/charges/object),
trimmed to the fields the webhook reads. Written by hand: this run had no Stripe account or network access to Stripe.
`tests/fake_payments.mjs` fills in the session, payment intent and amounts, and signs each body the way Stripe does
(`Stripe-Signature: t=…,v1=HMAC-SHA256(secret, "t.body")`). The switch-on brief replays real ones with
`stripe trigger checkout.session.completed` against Eugene's test-mode account.
