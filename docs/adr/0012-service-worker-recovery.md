# 0012: Service worker recovery (the kill switch)

**Date:** 2026-12-06 · **Status:** Accepted (Eugene, brief 038 from report 053 F5) · **Builds on:** ADR 0011

**Decision:** a service worker on phones can always be removed with one deploy.
- **The `sw.js` URL never changes and is never cached.** It is `/sw.js`, registered by `registerOfflineCache()` in `js/main.js`, served with `Cache-Control: no-cache` (`dist/_headers`, written by the build; brief 040). The browser checks that URL on every visit without asking the installed worker, so whatever is deployed there reaches every phone that has the worker. Never rename it, version it in the path, move it, or let a worker (or anything else) cache it.
- **The kill build is the recovery path.** `node tools/build-single.mjs --kill-sw` builds `dist/` with `tools/sw.kill.js` as `dist/sw.js` and the page stamped `data-no-sw` (so `registerOfflineCache()` never registers). The kill worker takes over at once, deletes every cache whose name starts with `mft-`, unregisters itself and reloads every open game tab, which then loads from the network. Saves are untouched: they live in `localStorage`, not in the worker's caches.
- **It costs one production deploy, and Eugene approves it** (CLAUDE.md, Needs Eugene). Use it when a shipped worker answers requests wrongly and a fixed normal build can't wait or can't be trusted to install. A later normal build registers the worker again, so the switch is two-way.
- **How to run it:** on a branch, `node tools/build-single.mjs --kill-sw`, commit `dist/`, and after Eugene's approval merge it as the release. Then rebuild normally (`bash tools/check.sh` does this, and fails while a kill build is committed with unchanged sources) and ship the fix as the next release. Players with the game open get one automatic reload; everyone else is cleaned up on their next visit.
- **Moving the game's address:** by redirect only after a worker that follows redirects has shipped (report 059 F5, brief 045: `tools/sw.template.js` returns a redirect answer instead of the cached page). A phone still on an older worker would keep serving its cached copy at the old address.

**Why:** report 053 F5. Before this nothing in the repo could remove the worker, and no procedure was written down. A broken worker that serves the page wrongly would otherwise stay on phones.

**Tested:** `tests/run.mjs`, "shipped build over http (kill 1/2)": the real `--kill-sw` build is laid over a normal install; after two reloads there is no registration, no control and no `mft-` cache, the page comes from the network, sw.js is never asked for again, there are 0 console errors, and switching back to the normal build registers the worker again.

**Don't:** change the `sw.js` URL or its no-cache header, give the kill worker a fetch handler, commit a kill build except as an approved release, or deploy one without Eugene's approval.
