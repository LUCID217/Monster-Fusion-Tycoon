// TEST COPY. The studio store's real config is ets-site netlify/store/config.mjs. This stand-in points the copied
// core.mjs at the tests' fake Supabase (tests/fake_supabase.mjs) and allows only local test origins.
export const STORE_CONFIG = Object.freeze({
  test: {
    supabaseUrl: 'https://fake-supabase.test',
    anonKey: 'fake-anon-public-key',
    games: { mft: { origins: [], originPatterns: ['^http://(localhost|127\\.0\\.0\\.1)(:\\d{2,5})?$'] } },
  },
  live: { supabaseUrl: '', anonKey: '', games: {} },
});
