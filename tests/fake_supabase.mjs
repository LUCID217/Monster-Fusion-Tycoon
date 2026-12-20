// ============================================================================
// tests/fake_supabase.mjs — a local fake of the parts of the Supabase API the game uses (brief 094): the email
// magic link (GoTrue /auth/v1/otp, /user, /token, /logout) and the cloud_saves table through PostgREST, with the
// row-level security (a token reads and writes only its own row) and the no-downgrade trigger of
// the studio's migrations (ets-site supabase/migrations/: cloud saves keyed (user_id, game)). Served to a page through Playwright routing, never the network.
// ============================================================================

import { createHash } from 'node:crypto';

export const FAKE_URL = 'https://fake-supabase.test';
export const FAKE_ANON = 'fake-anon-public-key';

export function createFakeSupabase() {
  const users = new Map();   // email -> id
  const tokens = new Map();  // access token -> user id
  const refresh = new Map(); // refresh token -> user id
  const rows = new Map();    // user id -> row
  const log = [];            // every request: { method, path, auth, body }
  const otps = [];           // { email, redirectTo, challenge, method }
  const codes = new Map();   // PKCE auth code -> { id, challenge } (brief 101; one use)
  let n = 0;
  const fake = {
    rows, log, otps, offline: false,
    // Brief 101 (report 115 F2): commit a cloud write, then lose its answer (the tab closed, or a mobile answer dropped).
    dropAnswers: false,
    refreshServed: [], // the statuses refreshAnswer was served with (tests wait on these, not on a clock)
    refreshAnswer: null, // brief 101 (F5): { status, body } answers every token refresh (a rate limit, a dead token)
    userId(email) {
      if (!users.has(email)) users.set(email, `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`);
      return users.get(email);
    },
    /** The address a PKCE magic link brings the keeper back to (`?code=`), as Supabase builds it: the code is bound to
     *  the challenge of that email's latest link request (or `challenge`). */
    linkFor(email, redirectTo, challenge = null) {
      const id = fake.userId(email);
      const otp = [...otps].reverse().find(o => o.email === email);
      const ch = challenge || (otp && otp.challenge);
      if (!ch) throw new Error('fake: no code challenge for ' + email);
      const code = `code-${++n}`;
      codes.set(code, { id, challenge: ch });
      const u = new URL(redirectTo);
      u.searchParams.set('code', code);
      return u.href;
    },
    /** The old implicit-flow return (session tokens in the fragment): what an attacker copies from their own sign-in
     *  and sends to someone else (report 115 F1). The game must refuse it. */
    implicitLinkFor(email, redirectTo) {
      const id = fake.userId(email);
      const at = `at-${++n}`, rt = `rt-${++n}`;
      tokens.set(at, id); refresh.set(rt, id);
      return `${redirectTo}#access_token=${at}&expires_in=3600&refresh_token=${rt}&token_type=bearer&type=magiclink`;
    },
    /** A code issued to `email` for a challenge made outside any page (an attacker's own link). */
    challengeFor(verifier) { return createHash('sha256').update(verifier).digest('base64url'); },
    /** Put a row straight into the table (another device's save). */
    seed(email, row) { rows.set(fake.userId(email), { ...row, user_id: fake.userId(email), game: 'mft', updated_at: new Date().toISOString() }); },
    /** Brief 096: who an access token belongs to ({ id, email } or null), as GoTrue's /auth/v1/user answers. */
    userForToken(t) {
      const id = tokens.get(t);
      if (!id) return null;
      const email = [...users.entries()].find(([, v]) => v === id);
      return { id, email: email ? email[0] : null };
    },
    async attach(ctx) { await ctx.route(FAKE_URL + '/**', route => handle(route)); },
  };

  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS', 'access-control-expose-headers': '*' };
  const json = (route, status, data) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: data === undefined ? '' : JSON.stringify(data) });

  async function handle(route) {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (fake.offline) return route.abort('internetdisconnected');
    const url = new URL(req.url());
    const h = req.headers();
    const auth = (h.authorization || '').replace(/^Bearer /, '');
    let body = null;
    try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
    log.push({ method: req.method(), path: url.pathname, search: url.search, auth, body });
    if (h.apikey !== FAKE_ANON) return json(route, 401, { message: 'no apikey' });
    const who = tokens.get(auth) || null;
    const p = url.pathname, q = url.searchParams;

    if (p === '/auth/v1/otp' && req.method() === 'POST') {
      otps.push({ email: body && body.email, redirectTo: q.get('redirect_to'), challenge: body && body.code_challenge, method: body && body.code_challenge_method });
      fake.userId(body.email);
      return json(route, 200, {});
    }
    if (p === '/auth/v1/user') {
      if (!who) return json(route, 401, { message: 'invalid token' });
      const email = [...users].find(([, id]) => id === who)[0];
      return json(route, 200, { id: who, email });
    }
    if (p === '/auth/v1/token' && q.get('grant_type') === 'refresh_token' && fake.refreshAnswer) { fake.refreshServed.push(fake.refreshAnswer.status); return json(route, fake.refreshAnswer.status, fake.refreshAnswer.body); }
    if (p === '/auth/v1/token' && q.get('grant_type') === 'refresh_token') {
      const id = refresh.get(body && body.refresh_token);
      if (!id) return json(route, 400, { error: 'invalid_grant' });
      const at = `at-${++n}`, rt = `rt-${++n}`;
      tokens.set(at, id); refresh.set(rt, id);
      return json(route, 200, { access_token: at, refresh_token: rt, expires_in: 3600 });
    }
    if (p === '/auth/v1/token' && q.get('grant_type') === 'pkce') {
      const c = codes.get(body && body.auth_code);
      if (c) codes.delete(body.auth_code); // a code works once
      const ok = c && typeof body.code_verifier === 'string' && createHash('sha256').update(body.code_verifier).digest('base64url') === c.challenge;
      if (!ok) return json(route, 400, { error: 'invalid_grant', error_code: 'bad_code_verifier' });
      const at = `at-${++n}`, rt = `rt-${++n}`;
      tokens.set(at, c.id); refresh.set(rt, c.id);
      const email = [...users].find(([, id]) => id === c.id)[0];
      return json(route, 200, { access_token: at, refresh_token: rt, expires_in: 3600, token_type: 'bearer', user: { id: c.id, email } });
    }
    if (p === '/auth/v1/logout') { tokens.delete(auth); return json(route, 204); }

    if (p === '/rest/v1/cloud_saves') {
      const eq = k => { const v = q.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
      const pick = row => ({ stamp: row.stamp, ...(q.get('select') && q.get('select') !== 'stamp' ? row : {}) });
      if (!who) return json(route, 401, { message: 'JWT required' });
      // The studio project (ets-site migration 20261221000000): one row per keeper per game, key (user_id, game). The
      // game must name itself on every call; this fake holds MFT's rows only.
      if (req.method() !== 'POST' && eq('game') !== 'mft') return json(route, 400, { message: 'fake: no game=eq.mft filter' });
      if (req.method() === 'POST' && (q.get('on_conflict') !== 'user_id,game' || !body || body.game !== 'mft')) return json(route, 400, { message: 'fake: insert without game' });
      if (req.method() === 'GET') {
        const row = rows.get(eq('user_id'));
        return json(route, 200, row && row.user_id === who ? [pick(row)] : []); // RLS: only your own row
      }
      if (req.method() === 'POST') {
        if (!body || body.user_id !== who) return json(route, 403, { code: '42501', message: 'row-level security' });
        if (rows.has(who)) return json(route, 201, []); // resolution=ignore-duplicates
        const row = { ...body, updated_at: new Date().toISOString() };
        rows.set(who, row);
        if (fake.dropAnswers) return route.abort('connectionreset');
        return json(route, 201, [pick(row)]);
      }
      if (req.method() === 'PATCH') {
        const id = eq('user_id'), row = rows.get(id);
        const vmax = q.get('version') && q.get('version').startsWith('lte.') ? Number(q.get('version').slice(4)) : Infinity;
        if (!row || row.user_id !== who || (eq('stamp') !== null && row.stamp !== eq('stamp')) || row.version > vmax) return json(route, 200, []);
        if (body.version < row.version) return json(route, 400, { code: 'P0001', message: 'cloud save is from a newer version' }); // the trigger
        if (body.user_id && body.user_id !== row.user_id) return json(route, 400, { code: 'P0001', message: 'can\'t move' });
        if (body.game && body.game !== row.game) return json(route, 400, { code: 'P0001', message: 'can\'t move to another game' });
        const next = { ...row, ...body, user_id: row.user_id, updated_at: new Date().toISOString() };
        rows.set(id, next);
        if (fake.dropAnswers) return route.abort('connectionreset');
        return json(route, 200, [pick(next)]);
      }
    }
    return json(route, 404, { message: 'not in the fake' });
  }
  return fake;
}
