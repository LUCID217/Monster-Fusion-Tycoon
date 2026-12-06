# 058: Brief 040, cache headers proven on the live preview
Branch: `perf/art-delivery` (PR #20), on top of `1a35102`   Check: `bash tools/check.sh` CHECK: OK (90 tests, all green) on `7181cc1`; this commit is the report and docs only   Pushed: yes, `perf/art-delivery` only (Eugene approved "Push" in the thread, 2026-12-05); preview redeployed   Production deploys this run: 0
Approved by Eugene (CONFIRMED in the chain prompt, 2026-12-05): brief 040 only.

## For Eugene (plain English)
**The preview now sends the cache headers we asked for, and a script proves it.** Before, Netlify ignored the header rules in `netlify.toml` and sent its default ("check every time") for everything. Now the build writes the rules into a `_headers` file next to the game, which Netlify picks up on every deploy. On the PR #20 preview, pictures now keep for a year and the page and the offline worker are checked on every visit.

**`tools/check_deploy.sh` is the proof.** It failed on the preview before the push (pictures `max-age=0`) and passed 30 s after it. Run it against the preview before every release; it is now in CLAUDE.md's command table.

**What it means for players:** after this ships, a returning player's phone stops asking the server about every picture on each visit. Updates still reach phones at once, because the page and `sw.js` are never cached. A changed picture gets a new `?v=` hash, so it is a new address and is fetched fresh.

## Done
| Commit | What |
|---|---|
| `af30c50` | `tools/build-single.mjs` writes `dist/_headers` (Netlify format) for every served build, the `--kill-sw` build too: `/assets/*` → `public, max-age=31536000, immutable`; `/sw.js`, `/` and `/monster-fusion-tycoon.html` → `no-cache`. The `[[headers]]` blocks leave `netlify.toml` (the `/` redirect stays, with a comment pointing at `_headers`). The shipped-build http tests now serve `dist/` with exactly the rules read from `dist/_headers` (matched on the requested path, before the `/` rewrite, as Netlify does), instead of a hard-coded copy, so the tests run the header file that ships. New test **brief 040** (the file exists, names `/assets/*` immutable a year and `/sw.js`, `/` and the page no-cache; `netlify.toml` has no `[[headers]]` and keeps the redirect). The **kill 1** test also checks the kill build ships the same `_headers`. On `1a35102` the new test fails (`dist/_headers missing`). |
| `7181cc1` | `tools/check_deploy.sh <base-url>`: fetches the deployed `sw.js`, takes one vinyl file from its `PRECACHE` list and one creature picture from its `ART_VERSIONS` manifest (`assets/creatures/256/<key>.webp?v=<hash>`), then GETs `/`, `/monster-fusion-tycoon.html`, `/sw.js` and both pictures. Fails (exit 1, one line per URL with the header it got and what it wanted) unless the page and `sw.js` are `no-cache` or `max-age=0` and both pictures are `max-age=31536000` and `immutable`; a non-200 also fails. Read-only, needs only curl. CLAUDE.md command table: "Deploy header check (release pre-flight)". CODING_STANDARDS "Test the build you ship": "and the host's headers, with a script run against the preview". README (deploy line) and ADR 0012 (the `sw.js` no-cache line now names `dist/_headers`). |
| (this commit) | This report, brief 040 marked done (the brief file was untracked; it is committed now), NOTES, milestone line. |

## Header check result
Before the push (preview serving `1a35102`, build `09f55f530b`):
```
ok    page  /  Cache-Control: public,max-age=0,must-revalidate
ok    page  /monster-fusion-tycoon.html  Cache-Control: public,max-age=0,must-revalidate
ok    worker  /sw.js  Cache-Control: public,max-age=0,must-revalidate
FAIL  creature  /assets/creatures/256/avian_brute_baby_ember.webp?v=0325f3be  Cache-Control: public,max-age=0,must-revalidate  (wanted max-age=31536000 and immutable)
FAIL  vinyl  /assets/game/body-beast.webp?v=bfa597f9  Cache-Control: public,max-age=0,must-revalidate  (wanted max-age=31536000 and immutable)
DEPLOY HEADERS: FAIL
```
After the push of `7181cc1` (headers live about 30 s later; same build id, since the page did not change):
```
ok    page  /  Cache-Control: no-cache
ok    page  /monster-fusion-tycoon.html  Cache-Control: no-cache
ok    worker  /sw.js  Cache-Control: no-cache
ok    creature  /assets/creatures/256/avian_brute_baby_ember.webp?v=0325f3be  Cache-Control: public,max-age=31536000,immutable
ok    vinyl  /assets/game/body-beast.webp?v=bfa597f9  Cache-Control: public,max-age=31536000,immutable
DEPLOY HEADERS: OK
```
`/_headers` itself answers 404 on the preview (Netlify does not serve it). Step 4 (drop `immutable`) was not needed.

## Blocked
Nothing.

## Needs Eugene
- **Release pre-flight:** before merging PR #20, run `bash tools/check_deploy.sh https://deploy-preview-20--monster-fusion-0125bf.netlify.app` once more on the final preview. It passed today on `7181cc1`.
- **Know what ships:** the first production deploy after this merge turns on a one-year `immutable` cache for `/assets/*` on players' phones. That is safe while every picture URL carries its content hash (`?v=`), which test "shipped build over http (9)" checks. Brief 042 (hash in the file name) is the next step; until then never serve a changed picture under an old `?v=`.
- Nothing else; production deploys this run: 0.

## Notes for the next briefs
- The http tests' server reads `dist/_headers` at module load, so `tests/run.mjs` needs a built `dist/` (check.sh always builds first).
- Brief 042 changes picture URLs: `check_deploy.sh` reads the creature URL pattern `assets/creatures/256/<key>.webp?v=<hash>` and the `ART_VERSIONS` line from `sw.js`; update the `creature=` line there if that format changes.

## Playbook
- **Ship host headers from the build, not the host config, and prove them on the preview.** A `_headers` file in the publish folder is applied by Netlify whatever the build settings; `netlify.toml` `[[headers]]` were silently ignored here. A small curl script that reads real URLs from the deployed build and checks `Cache-Control` belongs in every game's release pre-flight, and the local test server should read the same header file rather than a copy.

## How it was tested
- `bash tools/check.sh` (`NODE_PATH=$(npm root -g)`): 90 tests, `All green.`, `CHECK: OK`, exit 0.
- `check_deploy.sh` against the preview before and after the push (above), and against a local Node server that applies `dist/_headers` (passes), and against a server that sends no `Cache-Control` (every line fails with `<none>`).
