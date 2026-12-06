# 038: Service worker kill switch

**Status:** done (2026-12-06, report 055; commits 7f80994, 6753812, 902df7f, not pushed)
**Written:** 2026-12-05 by Claude (chat), from report 053 (fresh review of PR #20). Approval comes from Eugene: run this only from a prompt he pastes that says CONFIRMED.

## Goal
Nothing can remove the service worker from phones, and there's no written recovery procedure (report 053 F5). Build and test a kill switch before the worker ships, so a future broken worker can be undone with one deploy.

## Do
1. Add `tools/sw.kill.js`: `install` → `skipWaiting()`; `activate` → delete every cache whose name starts with `mft-`, `self.registration.unregister()`, then `clients.matchAll({ type: 'window' })` and `client.navigate(client.url)` for each.
2. Add `node tools/build-single.mjs --kill-sw`: writes the kill file as `dist/sw.js` and stamps the page so `registerOfflineCache()` doesn't register. The normal build is unchanged.
3. Write ADR 0012, "Service worker recovery": the `sw.js` URL never changes and is never cached; the kill build is the recovery path; it costs one production deploy and Eugene approves it. Add a line to `CLAUDE.md`'s Needs Eugene list: any kill-switch deploy.
4. Test in brief 037's http block: install the normal build, switch the server to a `--kill-sw` build, reload twice → no registration, no `mft-` caches, the game loads from the network with 0 console errors.

## Done when
The kill test passes and `bash tools/check.sh` passes. A normal build still registers the worker (037's tests stay green).

## Out of scope
Deploying a kill build. Anything in `ui.js`. Any push or deploy.

## Read first
Report 053 F5, brief 037's report and tests, `tools/sw.template.js`, `js/main.js` (`registerOfflineCache`), `tools/build-single.mjs`, `docs/adr/`.

## Housekeeping
Branch `perf/art-delivery` (pre-release: ships in the same single deploy as PR #20). One commit per finding. Commit only; don't push, merge or deploy. Report in `_reports/` (Done with commit hashes, Blocked, Needs Eugene, Playbook, production deploys: 0). Mark this brief done; update `NOTES.md` and the `CLAUDE.md` milestone line.
