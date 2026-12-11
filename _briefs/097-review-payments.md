# 097: Security and release review of 096 (payments, test mode)

**Status:** open. Scheduled cloud run on Eugene's standing yes (10 Dec, playbook 3a). The focused security pass for money: one-way risk.

## Before you start
Fetch `origin/feat/accounts` and `origin/feat/payments`. If `_briefs/096-payments-test-mode.md` on `feat/payments` isn't marked done, stop: "096 not ready; nothing reviewed".

## Do
`ets-code-review` on `origin/feat/accounts..origin/feat/payments`, report only; `MFT_RELEASE=1 bash tools/check.sh` at the start and end. Work through playbook section 12's billing list, and prove each of these with a test or by reading: the price comes only from the server; the webhook signature is checked before anything else; one event grants once; the game grants only from the server record, never from a URL; refunds take items back; the cap holds on the server; no secret in the client or repo; nothing can switch live mode on without a config change and live keys; switch off = no store. Commit the report on `feat/payments`, push it only.

## Rules
About 60 minutes; report only; two strikes and stop; no other sessions, agents, scheduled tasks or briefs; no merge, PR, deploy, Netlify, Stripe or Supabase action.
