// ============================================================================
// warm.js — every screen ready before it is opened (Eugene, 23 Dec 2026: "when I change between screens there's always a brief
// little loading thing"). The paintings behind the Fusion Chamber, the Ring and the islands, the eggs and the shared sprites used
// to be asked for only when their screen opened. They are fetched and decoded here one at a time, in the order a player meets them,
// from the title screen on. Creature pictures are warmed by ui.js (warmSoon), music by music.js.
// ============================================================================
import { ART } from './art_assets.js';
import { CONFIG } from './config.js';
import { onModeChange } from './mode.js';

// CSS variables, so a phone and a computer each get the copy their own stylesheet uses.
const FIRST = ['--tw-zone-fusion', '--tw-meadow', '--zone-tide'], LATER = ['--zone-ember', '--zone-stone', '--zone-frost', '--zone-grove'];
const kept = []; // held, so the browser keeps them ready

function urlOf(name) {
  const d = document.createElement('div');
  d.style.cssText = `position:absolute;width:0;height:0;visibility:hidden;background-image:var(${name})`;
  document.body.append(d);
  const m = /url\("?([^")]+)"?\)/.exec(getComputedStyle(d).backgroundImage);
  d.remove();
  return m?.[1];
}
async function get(url) {
  if (!url || navigator.onLine === false) return;
  const img = new Image();
  img.decoding = 'async'; img.src = url;
  try { await img.decode(); kept.push(img); } catch { /* asked for again when its screen opens */ }
}
/** Little memory: the phone says so, or it is a touch device whose browser doesn't tell (Safari). */
export function lowMemory() {
  const gb = navigator.deviceMemory ?? (matchMedia('(pointer: coarse)').matches ? CONFIG.artDelivery.lowMemoryGb : Infinity);
  return gb <= CONFIG.artDelivery.lowMemoryGb;
}
/** An artDelivery limit for this device: decodedCache, decodedThumbs or warmMax. */
export function artLimit(key) { return lowMemory() ? CONFIG.artDelivery.low[key] : CONFIG.artDelivery[key]; }
let started = null;
export function warmScreens() {
  if (!started) started = (async () => {
    for (const v of FIRST) await get(urlOf(v));
    await Promise.all(Object.values(ART.egg || {}).map(get));
    if (navigator.connection?.saveData || lowMemory()) return; // the player asked their phone to save data, or it can't hold them all
    for (const v of LATER) await get(urlOf(v));
  })();
  return started;
}
onModeChange(() => { if (started) { kept.length = 0; started = null; warmScreens(); } }); // the other set of paintings
/** For tests: how many pictures are held ready. */
export function warmCount() { return kept.length; }
