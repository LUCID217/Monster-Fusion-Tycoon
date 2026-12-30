#!/usr/bin/env node
// ADR 0027, without a browser: the old address packs its stored save (tools/moved-forward.js, tools/moved-save.html) and
// the game's own reader (js/transfer.js) opens it. The screens are in tests/run.mjs. Run by tools/check.sh.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), key: i => [...store.keys()][i] ?? null, get length() { return store.size; } };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window ??= { addEventListener() {} };
const T = await import('../js/transfer.js'), V = await import('../js/save.js'), { S } = await import('../js/state.js');
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'ok:   ' : 'FAIL: ') + m); };
const HOME = 'https://ebontidestudios.com/play/monster-fusion-tycoon/';
ok(read('moved.html').includes(`content="${HOME}"`) && read('dist-moved/index.html').includes(`content="${HOME}"`), 'the hand-over page points at the studio site');

async function forward(raw, address) {
  const u = new URL(address); let went = null;
  vm.runInNewContext(read('tools/moved-forward.js'), { document: { querySelector: () => ({ content: HOME }) }, URLSearchParams, JSON, Date, TextEncoder, Response, Blob, CompressionStream, Uint8Array, String, Math, btoa,
    localStorage: { getItem: () => raw }, location: { search: u.search, hash: u.hash, hostname: u.hostname, replace: x => { went = x; } } });
  for (let i = 0; i < 100 && went === null; i++) await new Promise(r => setTimeout(r, 10));
  return went;
}
S.resources.coins = 4321; S.counters.fusions = 12; S.counters.eggsBought = 7;
ok(V.saveGame(), 'the game wrote a save'); const raw = store.get('mft_save');
const OLD = 'https://monsterfusion.ebontidestudios.com/';
const to = new URL(await forward(raw, OLD + '?ref=ig'));
ok(to.href.startsWith(HOME + '?ref=ig#import=MFTS1.'), 'it opens the new address with the save, and keeps the source');
const got = await T.readTransfer(T.importCodeFromHash(to.hash));
ok(got.ok && JSON.stringify(got.save) === JSON.stringify(JSON.parse(raw)) && got.summary.coins === 4321, 'the save arrives exactly as it was stored');
const framed = await T.readTransfer(raw);
ok(framed.ok && T.saveSum(framed.save) === T.saveSum(got.save), 'the hidden frame and the forward give the same save the same fingerprint');
ok(await forward(null, OLD) === HOME, 'with no save it just opens the game');
ok(await forward(raw, OLD + '#c=abc') === HOME + '#c=abc', 'a shared creature link still opens its creature');
ok(await forward('{broken', OLD) === null, 'a damaged save stays put and the page below shows what to do');
const prev = 'https://deploy-preview-44--ets-games.netlify.app/play/monster-fusion-tycoon/';
ok((await forward(null, 'https://deploy-preview-44--monsterfusion-ets.netlify.app/?to=' + encodeURIComponent(prev))).startsWith(prev)
  && (await forward(null, OLD + '?to=' + encodeURIComponent(prev))).startsWith(HOME)
  && (await forward(null, 'https://deploy-preview-44--monsterfusion-ets.netlify.app/?to=https://evil.example/')).startsWith(HOME), 'only a preview can hand over to a preview, and nothing else');

// The hidden frame's page.
const inFrame = (host, referrer) => { const sent = []; const parent = { postMessage: (m, t) => sent.push([m, t]) }; const w = { parent };
  vm.runInNewContext(read('tools/moved-save.html').match(/<script>([\s\S]*?)<\/script>/)[1], { window: w, URL, localStorage: { getItem: k => (k === 'mft_save' ? raw : k === 'mft_mode' ? 'night' : null) }, document: { referrer }, location: { hostname: host } }); return sent; };
const [[msg, target]] = inFrame('monsterfusion.ebontidestudios.com', 'https://evil.example/');
ok(msg.save === raw && msg.settings.mft_mode === 'night' && target === 'https://ebontidestudios.com', 'the frame gives the save to the studio site only, whoever framed it');
V.adoptSettings({ mft_mode: 'night' }); ok(store.get('mft_mode') === 'night', 'Night mode comes along');
V.noteCarried('abc', true); ok(V.carriedSave().sum === 'abc' && V.carriedSave().taken, 'the save brought is remembered');
console.log(bad ? `MOVED: ${bad} FAILED` : 'MOVED: OK'); process.exit(bad ? 1 : 0);
