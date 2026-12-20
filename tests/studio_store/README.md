# Test copy of the studio store (ets-site)

The cash store's server is in the ets-site repo (`netlify/store/`, `docs/store.md`, ADR 0019). The page tests in
`tests/run.mjs` need a server to buy from, so they route the studio address to this copy: `core.mjs`,
`catalogues.mjs` and `games/mft.mjs` are copied unchanged from ets-site `store/studio-store` at a6f2b9a (ets-site commit; recopied after review fixes 21 Dec);
`config.mjs` is a stand-in (the fake Supabase, local origins); `fake_payments.mjs` and `fixtures/` are ets-site's
`tests/store/`. Nothing here ships (dist/ is built from js/ only). When ets-site's store changes, copy these again.
