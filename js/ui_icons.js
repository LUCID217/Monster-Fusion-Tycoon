// ============================================================================
// ui_icons.js: the journal's icon set (UI finishing pass, 18 Dec 2026). Every emoji the game writes into the page is
// swapped for a hand-made inline-SVG icon in one engraved style (brass fill, dark ink outline), or removed where it
// added nothing. One funnel, like a translation layer: game text keeps its emoji as a key, and this module draws the
// icon when the text reaches the page (a MutationObserver, run before paint, so an emoji is never shown).
//   - Text nodes: each emoji becomes <svg class="ico"><use href="#ico-NAME"></svg> (or nothing, see EMOJI).
//   - Places that can't hold a picture (title, aria-label, placeholder, <option>, <title>): the emoji is dropped.
//   - The painted currency icons (.cic: coin, essence, relic) are left alone; 🪙 💠 🏺 in free text become them.
// Icons are not text: they are aria-hidden, and the words beside them carry the meaning.
// ============================================================================

const INK = '#3a2615';
const PAPER = '#f6e7c3';
// Twilight (20 Dec 2026): the dark ink outline vanished on the dusk glass at small sizes. Every symbol now sits on a
// light warm rim, its own silhouette drawn a little wider in RIM underneath, so the icon reads dark-to-light on the
// dark glass and still holds its ink line on the gold buttons. Baked into the sprite once (no CSS filter per icon).
const RIM = '#ffe9bd';
const RIM_GROW = 2.6;   // extra stroke width of the rim, in the symbol's 24-unit box (about 1 px each side at 20 px)
const RIM_ALPHA = 0.85;
const F = (d, fill = 'url(#icb)') => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`;
const L = d => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="none" stroke="url(#icb)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
const D = (d, w = 1.4) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const K = d => `<path d="${d}" fill="${INK}"/>`;
const C = (cx, cy, r, fill) => F(`M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`, fill);
const face = mouth => C(12, 12, 8.5) + K('M8.6 9.4h1.8v2H8.6zM13.6 9.4h1.8v2h-1.8z') + D(mouth, 1.6);
const HEART = 'M12 20.5S3.5 15 3.5 9.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8.5 2.2C20.5 15 12 20.5 12 20.5z';
const STAR4 = 'M12 2.5c.8 4.8 2.7 6.7 7.5 7.5-4.8.8-6.7 2.7-7.5 7.5-.8-4.8-2.7-6.7-7.5-7.5 4.8-.8 6.7-2.7 7.5-7.5z';

/** The icon set: name -> the inside of a 24 x 24 symbol. */
export const ICONS = {
  fire: F('M12 2.5c1 3.6 5.8 5.6 5.8 11a5.8 5.8 0 0 1-11.6 0c0-3 1.6-4.7 2.7-6.2.4 2 1.2 3.1 2.3 3.5C11.3 8 11 5.2 12 2.5z') +
    F('M12 20.6a2.6 2.6 0 0 1-2.6-2.6c0-1.8 1.4-2.8 2.6-4.5 1.2 1.7 2.6 2.7 2.6 4.5a2.6 2.6 0 0 1-2.6 2.6z', PAPER),
  mountain: F('M1.8 20.5 8.8 7.5l3.6 5.6L15 9.2l7.2 11.3z') + D('M6.8 11.2 8.8 7.5l2 3.1M13.6 11.4 15 9.2l1.6 2.5'),
  frost: L('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9') + D('M9.6 4.6 12 7l2.4-2.4M9.6 19.4 12 17l2.4 2.4', 1.2),
  wave: F('M2 19.5c3.2 0 4.3-2.2 5.2-5.2C8.4 10.4 10.8 6.5 15 6.5c3 0 5 2 5 4.5 0 2-1.5 3.1-3 3.1-1.3 0-2.1-.9-2.1-2 0-.8.5-1.4 1.1-1.6-2.6-.6-4.9 1.5-5.6 4.6-.6 2.7.8 4.4 11.6 4.4v1.8H2z'),
  leaf: F('M4.5 19.5C4.5 10.5 10 4.5 20 4c0 10-5.5 15.5-15.5 15.5z') + D('M4.5 19.5 15 9M9 15h3.8M11.6 12.4V9'),
  drop: F('M12 2.8c3 4.6 6.2 8 6.2 11.6a6.2 6.2 0 0 1-12.4 0C5.8 10.8 9 7.4 12 2.8z') + D('M9 14.6a3 3 0 0 0 2.4 3', 1.2),
  sprout: L('M12 21v-8.5') + F('M12 13C12 8 9 5.8 4.3 5.8c0 4.6 3 7.2 7.7 7.2zM12 11c0-4.2 2.6-6.6 7.7-6.6 0 4.1-3 6.6-7.7 6.6z') + D('M7 21h10'),
  axe: L('M5 20.5 14.5 11') + F('M12.6 4.4c3.6-1.6 6.8.4 7.6 7.1-2.6.3-4.6-.5-6.2-2l-2.4 2.4-2.1-2.1 2.4-2.4c-1-1.1-1.3-2.2.7-3z'),
  hammer: L('M4.8 20.2 13.5 11.5') + F('M10.8 5.6 14.9 3l6.1 6.1-2.6 4.1-2-2-1.5 1.5-3.6-3.6 1.5-1.5z'),
  shield: F('M12 2.8 19.6 5.6v6c0 5-3.4 8.4-7.6 10-4.2-1.6-7.6-5-7.6-10v-6z') + F('M12 5.6v13.6c-2.8-1.4-4.8-3.9-4.8-7.6V7.4z', PAPER),
  basket: L('M7 10.5a5 5 0 0 1 10 0') + F('M3.2 10.5h17.6l-2 9.5H5.2z') + D('M8 11l1 8.5M12 11v8.5M16 11l-1 8.5M4 14.5h16'),
  orb: F('M6.8 17.6h10.4l1.6 3.4H5.2z') + C(12, 10, 7) + D('M8.6 8.4a4 4 0 0 1 3.2-2', 1.4),
  mask: F('M3 6c3 1.3 6 1.3 9 0 3 1.3 6 1.3 9 0 0 7.6-3 13.2-9 13.2S3 13.6 3 6z') +
    K('M6.8 11.2c1.1-1.1 2.7-1.1 3.6 0-1.1 1-2.5 1-3.6 0zM13.6 11.2c1.1-1.1 2.7-1.1 3.6 0-1.1 1-2.5 1-3.6 0z') + D('M9.4 15.4c1.6 1.1 3.6 1.1 5.2 0'),
  paw: F('M12 12c3 0 5.6 2.8 5.6 5.2 0 1.9-1.6 2.7-3.1 2.4-1-.2-1.6-.8-2.5-.8s-1.5.6-2.5.8c-1.5.3-3.1-.5-3.1-2.4C6.4 14.8 9 12 12 12z') +
    C(5.4, 10.6, 2) + C(9.3, 6.6, 2) + C(14.7, 6.6, 2) + C(18.6, 10.6, 2),
  claw: L('M6 4c3 4 4 9 2 16M11.5 3c3 5 3.5 11 1 17.5M17 4c3 4 3.5 9 1.5 15'),
  feather: F('M19.8 3.4C12 4 6.4 9.6 6 17.2l1.4 1.4c7.6-.4 13.2-6 12.4-15.2z') + D('M3.8 20.6 15.6 8.6M9.6 14.4h4.2M12.4 11.4h3.6'),
  beetle: D('M6.8 10 3.6 8M6.4 14H3M6.8 18l-3 2M17.2 10l3.2-2M17.6 14H21M17.2 18l3 2') + C(12, 5.6, 2.4) +
    F('M12 7.2c3 0 5.4 2.9 5.4 6.6S15 20.8 12 20.8s-5.4-3.3-5.4-7S9 7.2 12 7.2z') + D('M12 8v12.6'),
  hoof: F('M5.6 3.6h3.8v8.6a2.6 2.6 0 0 0 5.2 0V3.6h3.8v8.6a6.4 6.4 0 0 1-12.8 0z') + K('M6.8 6h1.4v1.4H6.8zM6.8 9.4h1.4v1.4H6.8zM15.8 6h1.4v1.4h-1.4zM15.8 9.4h1.4v1.4h-1.4z'),
  idol: F('M7 3.4h10l1.6 17.2H5.4z') + K('M8.8 9h2.4v1.8H8.8zM12.8 9h2.4v1.8h-2.4z') + D('M9.6 15h4.8M12 11.6v2'),
  burst: F('M12 1.8l2.1 6 5.6-3-2.7 5.7 6.2 1.5-6.2 1.6 2.7 5.6-5.6-3L12 22.2l-2.1-6-5.6 3 2.7-5.6L.8 12l6.2-1.5-2.7-5.7 5.6 3z'),
  sun: D('M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1', 2) + C(12, 12, 5),
  spark: F(STAR4) + F('M19 15.4c.3 1.8 1 2.5 2.8 2.8-1.8.3-2.5 1-2.8 2.8-.3-1.8-1-2.5-2.8-2.8 1.8-.3 2.5-1 2.8-2.8z'),
  star: F('M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.2l-5.8 3.2 1.2-6.5-4.8-4.5 6.5-.8z'),
  heart: F(HEART),
  heartbreak: F(HEART) + D('M12 7.2l-1.6 4 2.6 2-1.6 4.2', 1.5),
  bolt: F('M13.6 1.8 4.8 13.6h6.2l-1.6 8.6 9.8-12.8h-6.4z'),
  eye: F('M1.8 12s3.7-6.6 10.2-6.6S22.2 12 22.2 12s-3.7 6.6-10.2 6.6S1.8 12 1.8 12z') + C(12, 12, 3.4, INK) + C(13, 11, 1, PAPER),
  horn: F('M3.4 9.6h3.2l9.2-5v14.8l-9.2-5H3.4z') + D('M7.4 14.4 9 19.6h2.4l-1.1-4.6M18.4 9.2a4 4 0 0 1 0 5.6', 1.6),
  bubbles: C(9.6, 13.8, 5.6) + C(17.4, 6.6, 3.2) + C(18.2, 16, 2) + D('M6.8 12.2a3 3 0 0 1 2.4-2.2', 1.2),
  swirl: L('M12.6 12.4a1.6 1.6 0 1 1-1.4-2.2 3.8 3.8 0 0 1 4.6 3.6 5.6 5.6 0 0 1-6 5.2 7 7 0 0 1-6.2-7.6A8 8 0 0 1 12 4'),
  battery: F('M2.8 7.6h15.4v8.8H2.8z') + F('M18.2 10.2h2.6v3.6h-2.6z') + K('M5.4 10.2h5v3.6h-5z'),
  swap: L('M3.5 7.5h12.5M13 4.5l3 3-3 3M20.5 16.5H8M11 13.5l-3 3 3 3'),
  glove: F('M7 4.4h7.6c3 0 4.6 2.4 4.6 5.2v4.4c0 2-1.2 3.4-3 3.7v2.9H8.4v-2.9C6.2 17 5 15 5 12.4V6.4c0-1.2.9-2 2-2z') +
    F('M8.4 17.6h7.8v2.8H8.4z', PAPER) + D('M9.8 9.4c1.6-1 3.4-1 5 0M5 9.4c1.2-.6 2.4-.6 3.4.2'),
  trophy: L('M7 5.6H4.4c0 3 1.1 4.6 3.2 4.9M17 5.6h2.6c0 3-1.1 4.6-3.2 4.9') + F('M7 3.4h10v5.2a5 5 0 0 1-10 0z') +
    F('M10.6 13.4h2.8v3.4h-2.8zM7.8 16.8h8.4v3.8H7.8z'),
  cart: L('M2.4 4h2.8l3 13.2h10.6') + F('M5.6 7h15.2l-2.1 7.6H7.4z') + C(9.2, 20.2, 1.6) + C(17, 20.2, 1.6),
  satchel: L('M9 6.2V4.4h6v1.8') + F('M4.4 9.6c0-2 1.6-3.4 3.6-3.4h8c2 0 3.6 1.4 3.6 3.4V20.4H4.4z') + F('M4.4 9.6h15.2v4.2H4.4z') + F('M10.8 12.2h2.4v3h-2.4z', PAPER),
  staff: F('M8.6 3.8a3.1 3.1 0 1 1 0 6.2 3.1 3.1 0 0 1 0-6.2zM2.4 19.6c0-3.6 2.8-6.8 6.2-6.8s6.2 3.2 6.2 6.8z') +
    F('M16.2 5.6a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2zM16 19.6c0-2.6-.7-4.4-1.9-5.8 3.6-1.4 7.5 1.4 7.5 5.8z'),
  fork: L('M12 21.4V10M7 3v4.2a5 5 0 0 0 10 0V3M12 3v7'),
  wand: L('M3.8 20.4 14.2 10') + F('M17.6 2.4l1.1 2.6 2.6 1.1-2.6 1.1-1.1 2.6-1.1-2.6-2.6-1.1 2.6-1.1z') + F('M8 3.4l.6 1.4 1.4.6-1.4.6L8 7.4 7.4 6 6 5.4l1.4-.6z'),
  lens: L('M15 15l5.6 5.6') + C(10, 10, 6.6) + C(10, 10, 4.2, PAPER) + D('M7.6 8.6a2.8 2.8 0 0 1 2-1.6', 1.2),
  exchange: L('M4.6 10A8 8 0 0 1 18.4 7M19.4 14A8 8 0 0 1 5.6 17') + F('M19.2 3.2v4.6h-4.6zM4.8 20.8v-4.6h4.6z'),
  calendar: F('M3.4 5.4h17.2V20.6H3.4z', PAPER) + F('M3.4 5.4h17.2V9.4H3.4z') + D('M8 3.2v4M16 3.2v4', 2) + K('M6.6 12h2.4v2.2H6.6zM10.8 12h2.4v2.2h-2.4zM15 12h2.4v2.2H15zM6.6 16h2.4v2.2H6.6zM10.8 16h2.4v2.2h-2.4z'),
  hand: F('M8.2 21.2C6.2 19.2 4 16.6 4 13.6v-2.4c0-.9.7-1.6 1.6-1.6s1.6.7 1.6 1.6v1.4V5.6c0-.9.7-1.6 1.6-1.6s1.6.7 1.6 1.6V11V4c0-.9.7-1.6 1.6-1.6s1.6.7 1.6 1.6v7V5.2c0-.9.7-1.6 1.6-1.6s1.6.7 1.6 1.6v7.4V8.2c0-.9.7-1.6 1.6-1.6s1.6.7 1.6 1.6v6c0 4-2.6 7-6.2 7z'),
  chest: F('M3 10.2c0-3.1 2-5.2 5-5.2h8c3 0 5 2.1 5 5.2z') + F('M3 10.2h18v10H3z') + D('M3 13.4h18M8 5v15.2M16 5v15.2') + F('M10.8 12h2.4v3.4h-2.4z', PAPER),
  island: F('M2.4 17.2c2.6-2.6 6-3.6 9.6-3.6s7 1 9.6 3.6c-3 2-6 3-9.6 3s-6.6-1-9.6-3z') + L('M12 14.2c0-3 .6-6 2.1-8.6') +
    F('M14.1 5.6c-2-1.6-5-1.6-6.6.5 2.6-.5 4.6 0 6.6-.5zM14.1 5.6c1.8-1.8 4.9-2 6.6-.2-2.6 0-4.6-.2-6.6.2zM14.1 5.6c2.6 0 4.6 2 4.6 4.6-1.6-2-3.1-3.6-4.6-4.6z'),
  flower: C(12, 5.6, 3) + C(18.1, 10, 3) + C(15.8, 17.2, 3) + C(8.2, 17.2, 3) + C(5.9, 10, 3) + C(12, 12, 2.6, PAPER),
  wheat: L('M12 21.4V5') + F('M12 6c-2-.4-3.2-2-3.2-3.6C10.8 2.8 12 4.2 12 6zM12 6c2-.4 3.2-2 3.2-3.6C13.2 2.8 12 4.2 12 6zM12 10.4c-2.2-.3-3.6-1.9-3.6-3.8 2.2.3 3.6 1.8 3.6 3.8zM12 10.4c2.2-.3 3.6-1.9 3.6-3.8-2.2.3-3.6 1.8-3.6 3.8zM12 14.8c-2.2-.3-3.6-1.9-3.6-3.8 2.2.3 3.6 1.8 3.6 3.8zM12 14.8c2.2-.3 3.6-1.9 3.6-3.8-2.2.3-3.6 1.8-3.6 3.8z'),
  house: F('M3.4 11 12 3.4l8.6 7.6V20.6H3.4z') + F('M10 20.6v-5.4h4v5.4z', PAPER) + D('M1.8 12.4 12 3.4l10.2 9'),
  tree: L('M12 21.4v-8M12 15.4l-3-2.4M12 14l3-2.6') + F('M12 2.6c3.4 0 6 2.4 6 5.4 1.6.8 2.4 2.2 2.4 3.6 0 2.4-2 4-4.6 4H8.2c-2.6 0-4.6-1.6-4.6-4 0-1.4.8-2.8 2.4-3.6 0-3 2.6-5.4 6-5.4z'),
  lock: L('M8.4 10.6V8a3.6 3.6 0 0 1 7.2 0v2.6') + F('M5.4 10.6h13.2V20.8H5.4z') + K('M11 13.6a1 1 0 1 1 2 0l-.4 1v2.4h-1.2v-2.4z'),
  check: L('M4.4 12.6l5 5L20 7'),
  warn: F('M12 2.8 22.2 20.6H1.8z') + D('M12 9.2v5.6', 2.2) + K('M10.8 17h2.4v2.2h-2.4z'),
  gear: `<circle cx="12" cy="12" r="8" fill="none" stroke="${INK}" stroke-width="4.6" stroke-dasharray="3.1 3.2"/>` + C(12, 12, 7) + C(12, 12, 2.8, PAPER),
  trash: F('M6 7.6h12l-1.1 13H7.1z') + F('M4.4 5h15.2v2.6H4.4z') + D('M10 3.4h4M10 10.6v7M14 10.6v7'),
  egg: F('M12 2.8c3.6 0 6.6 5.6 6.6 10.6a6.6 6.6 0 0 1-13.2 0C5.4 8.4 8.4 2.8 12 2.8z') + D('M8.8 10.6a4 4 0 0 1 1.8-3.4', 1.2),
  helix: L('M7 3c0 6 10 6 10 9s-10 3-10 9M17 3c0 6-10 6-10 9s10 3 10 9') + D('M9 6.4h6M9 17.6h6'),
  scroll: F('M6 4h11.4c1.4 0 2.4 1.1 2.4 2.4V8h-2.4v10.6a2.4 2.4 0 0 1-2.4 2.4H5c1.4 0 2.4-1.1 2.4-2.4V5.6C7.4 4.8 6.8 4 6 4z') +
    D('M10.2 9h4.6M10.2 12h4.6M10.2 15h3.2'),
  up: L('M12 20.4V5M6 10.6 12 4.6l6 6'),
  down: L('M12 3.6V19M6 13.4l6 6 6-6'),
  cloud: F('M7 19.4a4.6 4.6 0 0 1-.5-9.2 6.2 6.2 0 0 1 11.8 1.6 3.8 3.8 0 0 1-.7 7.6z'),
  letter: F('M2.8 5.8h18.4v12.8H2.8z') + D('M3.2 6.4l8.8 7 8.8-7'),
  phone: F('M6.8 2.4h10.4v19.2H6.8z') + F('M8.8 4.8h6.4v12.4H8.8z', PAPER) + K('M11 18.6h2v1.4h-2z'),
  person: F('M12 3.6a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4zM3.8 21.2c0-4.6 3.6-7.6 8.2-7.6s8.2 3 8.2 7.6z'),
  save: F('M3.8 3.8h13.4l3 3v13.4H3.8z') + F('M7.4 3.8h8.4v5.2H7.4zM7 13.4h10v6.8H7z', PAPER),
  hourglass: F('M6 2.8h12v2.2c0 3.6-3.6 5.1-4.2 7 .6 1.9 4.2 3.4 4.2 7v2.2H6V19c0-3.6 3.6-5.1 4.2-7C9.6 10.1 6 8.6 6 5z') +
    K('M9 19.6c.6-1.8 2-2.6 3-3.4 1 .8 2.4 1.6 3 3.4z') + D('M4.6 2.8h14.8M4.6 21.2h14.8', 1.8),
  flag: L('M5 21.4V3.4') + F('M5 4.4c4-2 7 2 13.4 0v8.2c-6.4 2-9.4-2-13.4 0z'),
  speaker: F('M3.4 9h4.2l5.2-4.6v15.2L7.6 15H3.4z') + D('M15.6 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8', 1.8),
  muted: F('M3.4 9h4.2l5.2-4.6v15.2L7.6 15H3.4z') + D('M15.6 9.4l5.2 5.2M20.8 9.4l-5.2 5.2', 1.8),
  bulb: F('M12 2.6a6.2 6.2 0 0 1 3.6 11.2v2.8H8.4v-2.8A6.2 6.2 0 0 1 12 2.6z') + F('M9 17.6h6v3.4H9z') + D('M9 19.2h6', 1),
  joy: face('M7.6 14c1.2 2.8 7.6 2.8 8.8 0'),
  calm: face('M8.6 15.2c1.8 1.2 5 1.2 6.8 0'),
  grumpy: face('M8.6 16.6c1.8-1.6 5-1.6 6.8 0') + D('M8 7.8l2.6 1M16 7.8l-2.6 1', 1.2),
  meat: F('M15.2 2.8a6.2 6.2 0 0 1 3 11.6c-2.4 1.4-4.8 1-6.4-.6L9.4 16.2l.6 1.4a1.9 1.9 0 1 1-2.4 2.4 1.9 1.9 0 1 1-2.4-2.4l1.4.6 2.4-2.4c-1.6-1.6-2-4-.6-6.4A6.2 6.2 0 0 1 15.2 2.8z'),
  crown: F('M2.8 7.8l4.6 4.2L12 4.8l4.6 7.2 4.6-4.2-2 11.6H4.8z') + D('M5.2 16.4h13.6', 1.2),
  gem: F('M6 4h12l4 5-10 12L2 9z') + D('M2.4 9h19.2M9 4.2 12 20.4 15 4.2', 1),
  notes: L('M9 17.4V5.4l11-2.2v12') + C(6.6, 17.6, 2.6) + C(17.6, 15.4, 2.6),
  prev: F('M16.4 4 6.4 12l10 8z'),
  next: F('M7.6 4l10 8-10 8z'),
};

/** Each emoji the game writes, without its variation selector -> an icon name, or '' to drop it (it added nothing). */
const EMOJI = {
  // elements, body types, classes
  '🔥': 'fire', '⛰': 'mountain', '🪨': 'mountain', '❄': 'frost', '🌨': 'frost', '🥶': 'frost', '🌊': 'wave', '💧': 'drop',
  '🌿': 'leaf', '🍃': 'leaf', '🌱': 'sprout', '🌵': 'sprout',
  '🐾': 'paw', '🐈': 'claw', '🪶': 'feather', '🕊': 'feather', '🦂': 'beetle', '🐎': 'hoof', '🐞': 'beetle', '🗿': 'idol',
  '🪓': 'axe', '⚒': 'hammer', '🔨': 'hammer', '🛠': 'hammer', '🏗': 'hammer', '🛡': 'shield', '🧺': 'basket', '🔮': 'orb', '🎭': 'mask',
  // the Ring
  '💥': 'burst', '🌞': 'sun', '❤': 'heart', '💚': 'heart', '💖': 'heart', '😊': 'heart', '💔': 'heartbreak', '🥀': 'heartbreak',
  '⚡': 'bolt', '👁': 'eye', '📣': 'horn', '🫧': 'bubbles', '🌀': 'swirl', '🔋': 'battery', '🔀': 'swap', '🥊': 'glove',
  '⚔': 'axe', '🏆': 'trophy', '💪': 'shield', '🏳': 'flag', '🏁': 'flag', '⏸': 'hourglass', '⏳': 'hourglass', '⏱': 'hourglass',
  '✨': 'spark', '✦': 'spark', '🎉': 'spark', '🎊': 'spark', '🌟': 'star', '⭐': 'star',
  // the zoo, the shop, menus
  '🛒': 'cart', '🎒': 'satchel', '🧳': 'satchel', '👫': 'staff', '🧑‍🤝‍🧑': 'staff', '🧑‍🌾': 'fork', '🧙': 'wand', '🪄': 'wand',
  '🔍': 'lens', '♻': 'exchange', '🔁': 'exchange', '📅': 'calendar', '🙌': 'hand', '🤲': 'hand', '👆': 'hand', '🫳': 'hand',
  '🧰': 'chest', '🎁': '', '🏝': 'island', '🏞': 'island', '🌼': 'flower', '🌸': 'flower', '🌺': 'flower', '🌾': 'wheat',
  '🏠': 'house', '🏡': 'house', '🌳': 'tree', '🔒': 'lock', '✅': 'check', '✔': 'check', '⚠': 'warn', '🩺': 'warn', '🚧': 'warn',
  '⚙': 'gear', '🗑': 'trash', '🥚': 'egg', '🧬': 'helix', '📜': 'scroll', '📋': 'scroll', '📖': 'scroll', '🗂': 'scroll',
  '⬆': 'up', '📤': 'up', '⬇': 'down', '📥': 'down', '☁': 'cloud', '✉': 'letter', '📱': 'phone', '👤': 'person', '💾': 'save',
  '🔊': 'speaker', '🔇': 'muted', '💡': 'bulb', '😄': 'joy', '🙂': 'calm', '😠': 'grumpy', '🍖': 'meat', '👑': 'crown',
  '💎': 'gem', '🎶': 'notes', '◀': 'prev', '▶': 'next', '💰': 'chest',
  // dev kit only, nothing to say
  '🧪': '', '🖼': '', '🎚': '', '🎯': '', '⏩': '', '❓': '',
};
const CURRENCY = { '🪙': 'coin', '💠': 'essence', '🏺': 'relic' }; // the painted currency icons (ui.js currencyIcon)

/** One emoji (with any skin, variation and joiner parts). Extended_Pictographic is the emoji set; the joiner keeps a
 *  family or "farmer" sequence whole. */
export const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*/gu;
const HAS = /\p{Extended_Pictographic}/u;
const keyOf = e => e.replace(/\uFE0F/g, '');

/** The icon's markup, for code that wants one directly. */
export const icon = name => (ICONS[name] ? `<svg class="ico ico-${name}" aria-hidden="true" focusable="false"><use href="#ico-${name}"/></svg>` : '');

const SVGNS = 'http://www.w3.org/2000/svg';
function iconNode(name) {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', `ico ico-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS(SVGNS, 'use');
  use.setAttribute('href', `#ico-${name}`);
  svg.appendChild(use);
  return svg;
}
function currencyNode(key, e) {
  const i = document.createElement('i');
  i.className = `cic cic-${key}`;
  i.setAttribute('aria-hidden', 'true');
  i.textContent = e;
  return i;
}

/** Text with the emoji dropped (places that can't hold a picture). */
export const stripEmoji = s => s.replace(EMOJI_RE, '').replace(/ {2,}/g, ' ').replace(/^ | $/g, m => (s.startsWith(m) || s.endsWith(m) ? '' : m));

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT']);
const NO_PICTURE = new Set(['OPTION', 'TITLE']);
const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];

function fixText(node) {
  const p = node.parentNode;
  if (!p || SKIP.has(p.nodeName) || p.closest?.('.cic') || p.namespaceURI === SVGNS) return;
  const s = node.data;
  if (NO_PICTURE.has(p.nodeName)) { node.data = stripEmoji(s); return; }
  const frag = document.createDocumentFragment();
  let at = 0;
  for (const m of s.matchAll(EMOJI_RE)) {
    let before = s.slice(at, m.index);
    at = m.index + m[0].length;
    const k = keyOf(m[0]);
    const name = EMOJI[k] ?? (CURRENCY[k] ? null : '');
    if (name === '') { // dropped: take one space with it, so no double gap is left behind
      if (s[at] === ' ') at++; else if (before.endsWith(' ')) before = before.slice(0, -1);
    }
    if (before) frag.appendChild(document.createTextNode(before));
    if (name) frag.appendChild(iconNode(name));
    else if (name === null) frag.appendChild(currencyNode(CURRENCY[k], k));
  }
  if (at < s.length) frag.appendChild(document.createTextNode(s.slice(at)));
  p.replaceChild(frag, node);
}

function fixAttrs(el) {
  for (const a of ATTRS) { const v = el.getAttribute(a); if (v && HAS.test(v)) el.setAttribute(a, stripEmoji(v)); }
}

/** Swap every emoji under `root` (an element or a text node). */
export function iconize(root) {
  if (!root) return;
  if (root.nodeType === 3) { if (HAS.test(root.data)) fixText(root); return; }
  if (root.nodeType !== 1) return;
  if (SKIP.has(root.nodeName)) return;
  fixAttrs(root);
  const els = root.querySelectorAll('[title],[aria-label],[placeholder],[alt]');
  for (const el of els) fixAttrs(el);
  if (!HAS.test(root.textContent)) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => (HAS.test(n.data) ? 1 : 3) });
  const found = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) found.push(n);
  for (const n of found) fixText(n);
}

/** The light rim under a symbol: each shape again in RIM, filled shapes filled, every stroke RIM_GROW wider. */
export function rim(v) {
  const shapes = v.match(/<(path|circle)\b[^>]*\/>/g) || [];
  return `<g opacity="${RIM_ALPHA}">${shapes.map(el => {
    const sw = el.match(/stroke-width="([\d.]+)"/);
    const width = (sw ? parseFloat(sw[1]) : 0) + RIM_GROW;
    const body = el.replace(/\s(stroke|stroke-width|stroke-linejoin|stroke-linecap)="[^"]*"/g, '')
      .replace(/fill="(?!none)[^"]*"/, `fill="${RIM}"`);
    return body.replace(/\/>$/, ` stroke="${RIM}" stroke-width="${+width.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"/>`);
  }).join('')}</g>`;
}

function sprite() {
  if (document.getElementById('ico-sprite')) return;
  const box = document.createElement('div');
  box.innerHTML = `<svg id="ico-sprite" xmlns="${SVGNS}" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden">
    <defs><linearGradient id="icb" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="22">
      <stop offset="0" stop-color="#fbe7a6"/><stop offset=".45" stop-color="#e0b25a"/><stop offset="1" stop-color="#9a6618"/></linearGradient></defs>
    ${Object.entries(ICONS).map(([k, v]) => `<symbol id="ico-${k}" viewBox="0 0 24 24">${rim(v)}${v}</symbol>`).join('')}</svg>`;
  document.body.prepend(box.firstElementChild);
}

let observer = null;
/** Start the funnel: the sprite once, the page as it stands, then every change before it paints. */
export function startIcons() {
  if (observer || typeof MutationObserver !== 'function') return;
  sprite();
  iconize(document.body);
  if (HAS.test(document.title)) document.title = stripEmoji(document.title);
  observer = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'childList') { for (const n of r.addedNodes) iconize(n); }
      else if (r.type === 'characterData') { if (r.target.isConnected && HAS.test(r.target.data)) fixText(r.target); }
      else if (r.type === 'attributes') { const v = r.target.getAttribute(r.attributeName); if (v && HAS.test(v)) r.target.setAttribute(r.attributeName, stripEmoji(v)); }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
