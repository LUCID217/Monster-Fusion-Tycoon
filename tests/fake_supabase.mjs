// ============================================================================
// tests/fake_supabase.mjs — a local fake of the parts of the Supabase API the game uses (brief 094): the email
// magic link (GoTrue /auth/v1/otp, /user, /token, /logout) and the cloud_saves table through PostgREST, with the
// row-level security (a token reads and writes only its own row) and the no-downgrade trigger of
// supabase/migrations/20261211000000_cloud_saves.sql. Served to a page through Playwright routing, never the network.
// ============================================================================

export const FAKE_URL = 'https://fake-supabase.test';
export const FAKE_ANON = 'fake-anon-public-key';

export function createFakeSupabase() {
  const users = new Map();   // email -> id
  const tokens = new Map();  // access token -> user id
  const refresh = new Map(); // refresh token -> user id
  const rows = new Map();    // user id -> row
  const log = [];            // every request: { method, path, auth, body }
  const otps = [];           // { email, redirectTo }
  let n = 0;
  const fake = {
    rows, log, otps, offline: false,
    userId(email) {
      if (!users.has(email)) users.set(email, `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`);
      return users.get(email);
    },
    /** The address a magic link brings the keeper back to (tokens in the fragment), as Supabase builds it. */
    linkFor(email, redirectTo) {
      const id = fake.userId(email);
      const at = `at-${++n}`, rt = `rt-${++n}`;
      tokens.set(at, id); refresh.set(rt, id);
      return `${redirectTo}#access_token=${at}&expires_in=3600&refresh_token=${rt}&token_type=bearer&type=magiclink`;
    },
    /** Put a row straight into the table (another device's save). */
    seed(email, row) { rows.set(fake.userId(email), { ...row, user_id: fake.userId(email), updated_at: new Date().toISOString() }); },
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
      otps.push({ email: body && body.email, redirectTo: q.get('redirect_to') });
      fake.userId(body.email);
      return json(route, 200, {});
    }
    if (p === '/auth/v1/user') {
      if (!who) return json(route, 401, { message: 'invalid token' });
      const email = [...users].find(([, id]) => id === who)[0];
      return json(route, 200, { id: who, email });
    }
    if (p === '/auth/v1/token' && q.get('grant_type') === 'refresh_token') {
      const id = refresh.get(body && body.refresh_token);
      if (!id) return json(route, 400, { error: 'invalid_grant' });
      const at = `at-${++n}`, rt = `rt-${++n}`;
      tokens.set(at, id); refresh.set(rt, id);
      return json(route, 200, { access_token: at, refresh_token: rt, expires_in: 3600 });
    }
    if (p === '/auth/v1/logout') { tokens.delete(auth); return json(route, 204); }

    if (p === '/rest/v1/cloud_saves') {
      const eq = k => { const v = q.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
      const pick = row => ({ stamp: row.stamp, ...(q.get('select') && q.get('select') !== 'stamp' ? row : {}) });
      if (!who) return json(route, 401, { message: 'JWT required' });
      if (req.method() === 'GET') {
        const row = rows.get(eq('user_id'));
        return json(route, 200, row && row.user_id === who ? [pick(row)] : []); // RLS: only your own row
      }
      if (req.method() === 'POST') {
        if (!body || body.user_id !== who) return json(route, 403, { code: '42501', message: 'row-level security' });
        if (rows.has(who)) return json(route, 201, []); // resolution=ignore-duplicates
        const row = { ...body, updated_at: new Date().toISOString() };
        rows.set(who, row);
        return json(route, 201, [pick(row)]);
      }
      if (req.method() === 'PATCH') {
        const id = eq('user_id'), row = rows.get(id);
        const vmax = q.get('version') && q.get('version').startsWith('lte.') ? Number(q.get('version').slice(4)) : Infinity;
        if (!row || row.user_id !== who || (eq('stamp') !== null && row.stamp !== eq('stamp')) || row.version > vmax) return json(route, 200, []);
        if (body.version < row.version) return json(route, 400, { code: 'P0001', message: 'cloud save is from a newer version' }); // the trigger
        if (body.user_id && body.user_id !== row.user_id) return json(route, 400, { code: 'P0001', message: 'can\'t move' });
        const next = { ...row, ...body, user_id: row.user_id, updated_at: new Date().toISOString() };
        rows.set(id, next);
        return json(route, 200, [pick(next)]);
      }
    }
    return json(route, 404, { message: 'not in the fake' });
  }
  return fake;
}
