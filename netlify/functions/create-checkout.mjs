// Netlify Function `create-checkout` (brief 096). The logic is in ../lib/payments_core.mjs (handleCreateCheckout); secrets come from
// Netlify environment variables only. Off unless PAYMENTS_ENABLED is "true", and test-mode Stripe keys only.
import { handleCreateCheckout } from '../lib/payments_core.mjs';
import { liveDeps } from '../lib/live_deps.mjs';

export default async (req) => handleCreateCheckout(req, process.env, liveDeps(process.env));
