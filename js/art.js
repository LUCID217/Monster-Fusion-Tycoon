// ============================================================================
// art.js — THE ART ASYNC BOUNDARY.
//
// All creature visuals come from generateCreatureArt(creature), which returns
// a Promise. Today it resolves to procedurally-drawn SVG markup derived
// deterministically from the creature's own data (element, type, class,
// rarity, seed), composed in layers: body → element palette → class gear.
// Per-creature pictures are same-origin files loaded on demand (brief 028, ADR 0011); no API, no CDN.
//
// SWAPPING IN A REAL IMAGE API LATER (e.g. xAI Grok Imagine):
//   - Keep the signature: generateCreatureArt(creature) -> Promise<ArtResult>
//     where ArtResult = { kind: 'svg'|'url', svg?: string, url?: string }.
//   - Replace the body with a fetch to YOUR OWN server proxy which holds the
//     key and calls the image API. Return { kind:'url', url } instead.
//   - Callers already render both kinds and show the loading shape until the
//     promise resolves, so no caller changes are needed.
//   // TODO: route through server proxy before wiring a real key.
//   //       NEVER put an API key in this file or anywhere client-side.
// ============================================================================

import { CONFIG, STAGE_TIERS, ELEMENTS, TYPES, ART_ALLOW_PROVISIONAL } from './config.js';
import { mulberry32 } from './rng.js';
import { ART } from './art_assets.js';
import { CREATURE_ART, CREATURE_ART_DIR, CREATURE_ART_INLINE } from './art_creatures.js';
import { lineageRecord } from './lineage.js';

const artCache = new Map(); // identity key -> resolved ArtResult (art is deterministic, cache freely)

/** Cache key = everything the art depends on (incl. which per-creature image it resolves to, and the size).
 *  ui.js keys its reusable art nodes by creature id + this, so a re-render reuses a picture that has not changed. */
export function artKey(c, size = 512) {
  return `${size}|${c.seed}|${c.rarity}|${c.element}|${c.type}|${c.cls}|${c.tier}|${c.accentElement || ""}|${resolveCreatureArt(c)?.key || ""}`;
}

// ---------------------------------------------------------------------------
// PER-CREATURE ART (brief 025): one full-colour image per body x class x stage x element, plus the
// cross-body hybrids, from js/art_creatures.js (generated from _final_art/). Approved art first;
// provisional art only while ART_ALLOW_PROVISIONAL is on; otherwise the older layered design below.
// ---------------------------------------------------------------------------

/** Growth stage from a level (brief 058): baby, kid from CONFIG.growth.stageMinLevel.kid, teen from .teen. */
export function stageForLevel(level) {
  return level >= CONFIG.growth.stageMinLevel.teen ? 'teen' : level >= CONFIG.growth.stageMinLevel.kid ? 'kid' : 'baby';
}

/** Growth stage: from the level (brief 058). Something with no level (a lineage snapshot or pending-fusion parent
 *  from before save v11, an imported creature) is drawn at the stage its fusion tier gives (STAGE_TIERS). */
export function stageOf(c) {
  if (Number.isInteger(c.level)) return stageForLevel(c.level);
  const t = c.tier || 1;
  return t <= STAGE_TIERS.babyMaxTier ? 'baby' : t <= STAGE_TIERS.kidMaxTier ? 'kid' : 'teen';
}

/** 'avian_wyrm'-style pair (sorted game keys) when this creature was fused from two different bodies,
 *  read from the append-only lineage ledger; null for eggs, imports, same-body fusions. */
export function hybridPairOf(c) {
  // Brief 046: a Dex cell for a hybrid species is no creature (no id, no ledger record), so it names its pair itself.
  // Anything with an id is a real creature and reads the ledger only.
  if (c.id == null && c.dexPair) {
    const [x, y] = String(c.dexPair).split('_');
    return TYPES[x] && TYPES[y] && x < y && `${x}_${y}` === c.dexPair ? c.dexPair : null;
  }
  const rec = c.id != null ? lineageRecord(c.id) : null;
  const a = rec?.a?.type, b = rec?.b?.type;
  if (!a || !b || a === b || !TYPES[a] || !TYPES[b]) return null;
  return [a, b].sort().join('_');
}

/** Starts from the config flag; tests flip it to check the approved-only path. Not saved. */
export const artOptions = { allowProvisional: ART_ALLOW_PROVISIONAL, creatureImages: true };

/** Where an image key's picture lives: a file loaded on demand (brief 028), sized 512 (game) or 128
 *  (thumbnails); the content hash busts caches. The full offline build inlines data URIs instead. */
export function creatureArtUrl(key, size = 512) {
  const e = CREATURE_ART[key];
  if (!e) return null;
  if (size === 1024) return CREATURE_ART_INLINE ? null : `${CREATURE_ART_DIR}/1024/${key}.webp?v=${e[1]}`;
  if (size === 128 && PORTAL_ART) return thumbUrls.get(key) || creatureArtUrl(key); // out of its pack (thumbReady), else the 512 px file
  return CREATURE_ART_INLINE?.[key] || `${CREATURE_ART_DIR}/${size === 128 ? 128 : 512}/${key}.webp?v=${e[1]}`;
}

/** Ship item 5: the full card's 1024 px picture (build_creature_art_hi.py), or null. */
export function creatureHiUrl(c) {
  const r = resolveCreatureArt(c);
  return r ? creatureArtUrl(r.key, 1024) : null;
}

// Portal packages (20 Dec 2026, tools/build-portals.sh): the portals cap the file count (itch.io 1,000, CrazyGames
// 1,500), so a portal copy (`build-single.mjs --portal`) ships the 1024 px tier as a few pack files (pictures end to
// end, with this index). CrazyGames' 128 px thumbnails are packed the same way (27 Dec 2026: 625 files became 75), and
// itch.io's copy draws them from the 512 px tier (thumbs: null). The build fills this in for a
// portal copy only; on our own site it stays null and nothing below runs.
export const PORTAL_ART = null;
const hiPacks = new Map(); // pack index -> Promise<ArrayBuffer>, newest last (a few kept, oldest let go)
const HI_PACKS_KEPT = 4;   // not tuning: memory guard for the packs a keeper is browsing (each about 0.5 MB)

/** The full card's 1024 px picture as an address to show, or null. A portal copy reads it out of its pack (the
 *  address is a blob: URL the caller lets go with URL.revokeObjectURL once the picture is decoded or dropped). */
export async function creatureHiSrc(c) {
  if (!PORTAL_ART?.hi) return creatureHiUrl(c);
  const r = resolveCreatureArt(c);
  const at = r && PORTAL_ART.hi.at[r.key];
  if (!at) return null;
  const [p, off, len] = at;
  let buf = hiPacks.get(p);
  if (buf) hiPacks.delete(p);
  else buf = fetch(`${CREATURE_ART_DIR}/${PORTAL_ART.hi.packs[p]}`).then(res => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('pack ' + res.status))));
  hiPacks.set(p, buf);
  while (hiPacks.size > HI_PACKS_KEPT) hiPacks.delete(hiPacks.keys().next().value);
  try {
    return URL.createObjectURL(new Blob([(await buf).slice(off, off + len)], { type: 'image/webp' }));
  } catch {
    hiPacks.delete(p); // a failed pack is asked for again next time
    return null;
  }
}

const thumbUrls = new Map();  // image key -> blob: address of its 128 px picture (about 7 KB each, kept for the visit)
const thumbAddresses = new Set();
const thumbPacks = new Map(); // pack index -> Promise, done once its pictures are in thumbUrls or it was given up

/** Resolves once `key`'s thumbnail can be drawn. Never rejects: a pack that fails or stalls leaves the 512 px file to
 *  stand in, and is asked for again next time. */
function thumbReady(key) {
  const T = PORTAL_ART?.thumbs, at = T?.at[key];
  if (!at || thumbUrls.has(key)) return Promise.resolve();
  const p = at[0];
  if (!thumbPacks.has(p)) {
    const arrived = fetch(`${CREATURE_ART_DIR}/${T.packs[p]}`)
      .then(res => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('pack ' + res.status))))
      .then(buf => {
        for (const [k, [q, off, len]] of Object.entries(T.at)) {
          if (q !== p || thumbUrls.has(k)) continue;
          const url = URL.createObjectURL(new Blob([buf.slice(off, off + len)], { type: 'image/webp' }));
          thumbUrls.set(k, url); thumbAddresses.add(url);
        }
      });
    let timer;
    const stalled = new Promise((_, no) => { timer = setTimeout(() => no(new Error('pack stalled')), CONFIG.artDelivery.decodeTimeoutMs); });
    thumbPacks.set(p, Promise.race([arrived, stalled]).catch(() => { thumbPacks.delete(p); }).finally(() => clearTimeout(timer))); // one that comes late is still kept
  }
  return thumbPacks.get(p);
}
/** Whether an address is a 128 px picture (ui.js keeps those in a memory limit of their own). */
export function isThumbUrl(url) { return url.includes('/128/') || thumbAddresses.has(url); }

function artEntry(key) {
  const e = CREATURE_ART[key];
  if (!e || (e[0] !== 'a' && !artOptions.allowProvisional)) return null;
  return { key, uri: creatureArtUrl(key, 512), thumb: creatureArtUrl(key, 128), approved: e[0] === 'a' };
}

/** The per-creature image for this creature, or null (then the older art is drawn).
 *  Fused cross-body hybrids use their hybrid image; if that is missing, the body's stage image. */
export function resolveCreatureArt(c, pair = hybridPairOf(c)) {
  if (!artOptions.creatureImages || !TYPES[c.type] || !ELEMENTS[c.element] || !c.cls || c.cls === 'none') return null;
  return (pair && artEntry(`hybrid_${pair}_${c.cls}_${c.element}`))
    || artEntry(`${c.type}_${c.cls}_${stageOf(c)}_${c.element}`);
}

/** The image key this creature is meant to draw (its hybrid key when fused from two bodies), whether
 *  or not the image exists. Pass `pair` to ask about a creature that has no lineage record yet. */
export function intendedArtKey(c, pair = hybridPairOf(c)) {
  return pair ? `hybrid_${pair}_${c.cls}_${c.element}` : `${c.type}_${c.cls}_${stageOf(c)}_${c.element}`;
}

/** An image key as people see it (dev kit, creature codes, bug notes): the Pouncer's internal `wyrm`
 *  key reads `pouncer`, as in the art pipeline's file names (brief 029). Lookups keep the real key. */
export function shownCode(key) {
  return String(key ?? '').replace(/wyrm/g, 'pouncer');
}

/** 'approved' | 'provisional' | 'missing' for an image key (ignores the provisional switch). */
export function artStatus(key) {
  const e = CREATURE_ART[key];
  return !e ? 'missing' : e[0] === 'a' ? 'approved' : 'provisional';
}

/**
 * Async art boundary. Resolves with { kind:'svg', svg } for the stub.
 * Always async, so callers are forced to handle the pending state — exactly what a real image API will need.
 * Brief 041 (5a): a creature with its own picture (a file whose loading the caller already waits on) resolves on
 * the next microtask. Only the drawn fallback keeps the small artificial delay from the first art stub
 * (stage 2, 529cf10), which guarded nothing but that pending state.
 */
export function generateCreatureArt(creature, { size = 512 } = {}) {
  const key = artKey(creature, size);
  if (artCache.has(key)) return Promise.resolve(artCache.get(key));
  const work = () => {
    // Real vinyl-toy art when every layer is available; the procedural
    // stub stays as the fallback so a missing part never breaks play.
    let svg;
    try { svg = drawCreatureImageSVG(creature, size) || drawVinylSVG(creature); } catch { svg = null; }
    const result = { kind: 'svg', svg: svg || drawCreatureSVG(creature) };
    artCache.set(key, result);
    return result;
  };
  const own = resolveCreatureArt(creature);
  if (own) return (size === 128 ? thumbReady(own.key) : Promise.resolve()).then(work);
  // Small artificial latency keeps the async path honest in the UI.
  return new Promise(resolve => setTimeout(() => resolve(work()), 60));
}

/** Brief 034 fix 3: the art result already worked out for this creature and size, or null. A read of the
 *  cache only: it never draws anything, so generateCreatureArt() stays the single async art boundary. */
export function peekCreatureArt(creature, { size = 512 } = {}) {
  return artCache.get(artKey(creature, size)) || null;
}

/** Brief 025: a neutral stand-in for a body that has no art yet (Pouncer before its art is wired):
 *  a grey silhouette with a "?". Never another body's art. */
export function placeholderSVG() {
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" data-placeholder="no-art">
    <ellipse cx="50" cy="64" rx="28" ry="22" fill="#8a8f99" stroke="#2A2238" stroke-width="3"/>
    <circle cx="50" cy="34" r="17" fill="#8a8f99" stroke="#2A2238" stroke-width="3"/>
    <text x="50" y="72" text-anchor="middle" font-size="26" font-weight="bold" fill="#2A2238">?</text>
  </svg>`;
}

// ---------------------------------------------------------------------------
// LAYERED PROCEDURAL ART (stub). 15 parts → 125 base species:
//
//   1. BODY    (5, by type)    — silhouette + anchor points, drawn in palette slots
//   2. PALETTE (5, by element) — fills those slots: base / shade / accent / highlight
//   3. GEAR    (5, by class)   — props hung on the body's anchors
//
// Bodies never name a colour; they paint with `p.base`, `p.shade`, `p.accent`,
// `p.hi` and outline with `p.line`. That keeps the three axes independent so a
// final style (vinyl toy OR papercut/sticker) can drop in by replacing BODIES,
// GEAR and paletteFor() — each part is one function, nothing else changes.
//
// Style rules baked in for 64–96px readability: thick outlines (OUTLINE),
// flat fills plus one shade tone, no gradients, max 4 colours per element.
//
// The variation layer stays cheap: colour variant (palette shift), pattern
// (none / spots / stripes), eye count, rarity aura, tier notches — all from
// the seed, never changing the silhouette, so a species always reads as itself.
// ---------------------------------------------------------------------------

const OUTLINE = 3.2;

/** Element palette, shifted by colour variant (0 std, 1 dusk, 2 bright). */
export function paletteFor(element, variant = 0) {
  const e = ELEMENTS[element] || { palette: ['#999', '#666', '#ccc', '#eee'], dark: '#333' };
  const [base, shade, accent, hi] = e.palette;
  if (variant === 1) return { base: shade, shade: e.dark, accent, hi: base, line: '#14161c' };
  if (variant === 2) return { base: accent, shade: base, accent: hi, hi: '#ffffff', line: e.dark };
  return { base, shade, accent, hi, line: e.dark };
}

const st = p => `stroke="${p.line}" stroke-width="${OUTLINE}" stroke-linejoin="round" stroke-linecap="round"`;

// --- 1. BODIES -------------------------------------------------------------
// Each returns { svg, head:{x,y,r}, hand:{x,y}, top:{x,y}, belly:{cx,cy,rx,ry} }.
// Anchors let gear and faces sit correctly on every body.
export const BODIES = {
  beast: p => ({
    svg: `
      <path d="M74 60 Q90 52 86 36" fill="none" ${st(p)} stroke-width="6"/>
      <path d="M74 60 Q90 52 86 36" fill="none" stroke="${p.shade}" stroke-width="3" stroke-linecap="round"/>
      <rect x="30" y="66" width="9" height="20" rx="3" fill="${p.shade}" ${st(p)}/>
      <rect x="61" y="66" width="9" height="20" rx="3" fill="${p.shade}" ${st(p)}/>
      <ellipse cx="52" cy="60" rx="26" ry="17" fill="${p.base}" ${st(p)}/>
      <rect x="40" y="68" width="9" height="19" rx="3" fill="${p.base}" ${st(p)}/>
      <rect x="54" y="68" width="9" height="19" rx="3" fill="${p.base}" ${st(p)}/>
      <path d="M22 30 L26 14 L34 26 Z M42 26 L48 13 L50 28 Z" fill="${p.shade}" ${st(p)}/>
      <circle cx="35" cy="38" r="15" fill="${p.base}" ${st(p)}/>
      <ellipse cx="29" cy="45" rx="7" ry="5" fill="${p.hi}" ${st(p)} stroke-width="2"/>`,
    head: { x: 35, y: 36, r: 15 }, hand: { x: 74, y: 70 }, top: { x: 36, y: 22 },
    belly: { cx: 54, cy: 60, rx: 22, ry: 14 },
  }),
  // wyrm (Pouncer): no procedural body. The old snake is in _archive/wyrm/game_assets/ (brief 025);
  // a wyrm creature without art draws placeholderSVG().
  avian: p => ({
    svg: `
      <path d="M40 82 L34 92 M58 82 L64 92" ${st(p)} stroke="${p.accent}" stroke-width="4"/>
      <path d="M50 78 L40 94 L50 88 L60 94 Z" fill="${p.shade}" ${st(p)}/>
      <path d="M26 54 Q8 44 10 26 Q24 36 34 46 Z" fill="${p.shade}" ${st(p)}/>
      <path d="M74 54 Q92 44 90 26 Q76 36 66 46 Z" fill="${p.shade}" ${st(p)}/>
      <ellipse cx="50" cy="60" rx="22" ry="22" fill="${p.base}" ${st(p)}/>
      <ellipse cx="50" cy="66" rx="12" ry="13" fill="${p.hi}"/>
      <circle cx="50" cy="34" r="14" fill="${p.base}" ${st(p)}/>
      <path d="M46 40 L50 50 L54 40 Z" fill="${p.accent}" ${st(p)} stroke-width="2"/>`,
    head: { x: 50, y: 31, r: 14 }, hand: { x: 78, y: 60 }, top: { x: 50, y: 20 },
    belly: { cx: 50, cy: 62, rx: 18, ry: 18 },
  }),
  crawler: p => ({
    svg: `
      ${[24, 36, 64, 76].map((x, i) => `<path d="M${x} 66 L${x + (i < 2 ? -10 : 10)} 84" ${st(p)} stroke-width="5"/>
      <path d="M${x} 66 L${x + (i < 2 ? -10 : 10)} 84" stroke="${p.shade}" stroke-width="2.5" stroke-linecap="round"/>`).join('')}
      <path d="M32 40 L22 28 L30 36 M68 40 L78 28 L70 36" fill="none" ${st(p)} stroke-width="4"/>
      <ellipse cx="50" cy="62" rx="34" ry="17" fill="${p.base}" ${st(p)}/>
      <path d="M22 60 Q50 44 78 60" fill="none" stroke="${p.shade}" stroke-width="3"/>
      <path d="M28 68 Q50 56 72 68" fill="none" stroke="${p.shade}" stroke-width="3"/>
      <ellipse cx="50" cy="44" rx="16" ry="11" fill="${p.base}" ${st(p)}/>
      <path d="M42 52 L38 58 M58 52 L62 58" ${st(p)} stroke="${p.accent}" stroke-width="3"/>`,
    head: { x: 50, y: 43, r: 11 }, hand: { x: 84, y: 56 }, top: { x: 50, y: 33 },
    belly: { cx: 50, cy: 62, rx: 30, ry: 14 },
  }),
  construct: p => ({
    svg: `
      <rect x="34" y="76" width="12" height="16" rx="2" fill="${p.shade}" ${st(p)}/>
      <rect x="54" y="76" width="12" height="16" rx="2" fill="${p.shade}" ${st(p)}/>
      <rect x="14" y="46" width="13" height="30" rx="4" fill="${p.shade}" ${st(p)}/>
      <rect x="73" y="46" width="13" height="30" rx="4" fill="${p.shade}" ${st(p)}/>
      <rect x="26" y="42" width="48" height="38" rx="6" fill="${p.base}" ${st(p)}/>
      <rect x="35" y="16" width="30" height="26" rx="4" fill="${p.base}" ${st(p)}/>
      <circle cx="32" cy="48" r="2" fill="${p.line}"/><circle cx="68" cy="48" r="2" fill="${p.line}"/>
      <circle cx="32" cy="74" r="2" fill="${p.line}"/><circle cx="68" cy="74" r="2" fill="${p.line}"/>
      <rect x="42" y="54" width="16" height="14" rx="3" fill="${p.accent}" ${st(p)} stroke-width="2"/>`,
    head: { x: 50, y: 28, r: 12 }, hand: { x: 80, y: 76 }, top: { x: 50, y: 16 },
    belly: { cx: 50, cy: 61, rx: 22, ry: 17 },
  }),
};

// --- 3. GEAR ----------------------------------------------------------------
// Class props, positioned only via body anchors. Gear uses the element palette
// for trims so it always harmonises with the body underneath.
export const GEAR = {
  brute: (p, a) => `
    <g transform="translate(${a.hand.x} ${a.hand.y})">
      <rect x="-2.5" y="-26" width="5" height="30" rx="2" fill="#8a6a44" ${st(p)} stroke-width="2.4"/>
      <path d="M2 -26 Q16 -22 14 -10 Q8 -14 2 -12 Z" fill="#cfd5de" ${st(p)} stroke-width="2.4"/>
    </g>
    <path d="M${a.head.x - a.head.r} ${a.head.y - a.head.r * 0.35} L${a.head.x + a.head.r} ${a.head.y - a.head.r * 0.35}" stroke="${p.accent}" stroke-width="4.5" stroke-linecap="round"/>`,
  guardian: (p, a) => `
    <g transform="translate(${a.hand.x - 4} ${a.hand.y - 8})">
      <path d="M-10 -12 L10 -12 L10 2 Q10 12 0 16 Q-10 12 -10 2 Z" fill="${p.accent}" ${st(p)} stroke-width="2.6"/>
      <path d="M0 -8 L0 12 M-7 0 L7 0" stroke="${p.shade}" stroke-width="2.4" stroke-linecap="round"/>
    </g>
    <path d="M${a.top.x - 10} ${a.top.y + 6} Q${a.top.x} ${a.top.y - 8} ${a.top.x + 10} ${a.top.y + 6} Z" fill="#cfd5de" ${st(p)} stroke-width="2.4"/>`,
  tender: (p, a) => `
    <g transform="translate(${a.hand.x - 2} ${a.hand.y - 4})">
      <path d="M-9 -2 L9 -2 L7 10 L-7 10 Z" fill="#c8964f" ${st(p)} stroke-width="2.4"/>
      <path d="M-7 -2 Q0 -14 7 -2" fill="none" stroke="${p.line}" stroke-width="2.4"/>
      <circle cx="-3" cy="-4" r="3" fill="${p.accent}"/><circle cx="3" cy="-5" r="3" fill="${p.hi}"/>
    </g>
    <path d="M${a.top.x} ${a.top.y + 2} Q${a.top.x - 2} ${a.top.y - 8} ${a.top.x - 8} ${a.top.y - 9} Q${a.top.x - 2} ${a.top.y - 3} ${a.top.x} ${a.top.y + 2} Z M${a.top.x} ${a.top.y + 2} Q${a.top.x + 3} ${a.top.y - 7} ${a.top.x + 9} ${a.top.y - 7} Q${a.top.x + 3} ${a.top.y - 1} ${a.top.x} ${a.top.y + 2} Z" fill="#7ccf6a" ${st(p)} stroke-width="2"/>`,
  seer: (p, a) => `
    <circle cx="${a.hand.x}" cy="${a.hand.y - 22}" r="7" fill="${p.hi}" ${st(p)} stroke-width="2.4"/>
    <circle cx="${a.hand.x - 2}" cy="${a.hand.y - 24}" r="2.2" fill="#ffffff"/>
    <path d="M${a.top.x - 5} ${a.top.y + 5} L${a.top.x} ${a.top.y - 2} L${a.top.x + 5} ${a.top.y + 5} L${a.top.x} ${a.top.y + 11} Z" fill="#b48cff" ${st(p)} stroke-width="2"/>`,
  trickster: (p, a) => `
    <path d="M${a.head.x - a.head.r - 1} ${a.head.y - 1} Q${a.head.x} ${a.head.y - 9} ${a.head.x + a.head.r + 1} ${a.head.y - 1} L${a.head.x + a.head.r - 1} ${a.head.y + 6} Q${a.head.x} ${a.head.y + 1} ${a.head.x - a.head.r + 1} ${a.head.y + 6} Z" fill="#3b2f5c" ${st(p)} stroke-width="2"/>
    <path d="M${a.top.x - 12} ${a.top.y + 6} L${a.top.x - 16} ${a.top.y - 10} L${a.top.x} ${a.top.y + 2} L${a.top.x + 16} ${a.top.y - 10} L${a.top.x + 12} ${a.top.y + 6} Z" fill="${p.accent}" ${st(p)} stroke-width="2.4"/>
    <circle cx="${a.top.x - 16}" cy="${a.top.y - 11}" r="3" fill="#ffd34d" ${st(p)} stroke-width="1.6"/>
    <circle cx="${a.top.x + 16}" cy="${a.top.y - 11}" r="3" fill="#ffd34d" ${st(p)} stroke-width="1.6"/>`,
};

// --- Compositor ---------------------------------------------------------------

function drawCreatureSVG(c) {
  const rng = mulberry32((c.seed >>> 0) ^ 0xa47);
  const variant = variantRoll(c.seed);
  const p = paletteFor(c.element, variant);
  // A known body with no procedural drawing (Pouncer) gets the placeholder, never a beast.
  if (TYPES[c.type] && !BODIES[c.type]) return placeholderSVG();
  const body = (BODIES[c.type] || BODIES.beast)(p);
  const parts = [];

  // Rarity aura ring behind everything.
  const auraOpacity = { common: 0, uncommon: 0.12, rare: 0.2, epic: 0.3, legendary: 0.42, mythic: 0.55 }[c.rarity] ?? 0;
  if (auraOpacity > 0) parts.push(`<circle cx="50" cy="54" r="44" fill="${p.accent}" opacity="${auraOpacity}"/>`);

  // 1+2: body in element palette.
  parts.push(body.svg);

  // Variation: pattern on the belly region (none / spots / stripes).
  const patternRoll = rng();
  const clipId = `cl${(c.seed >>> 0).toString(36)}${c.type[0]}`;
  const b = body.belly;
  if (patternRoll < 0.6) {
    let marks = '';
    if (patternRoll < 0.3) {
      const n = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        marks += `<circle cx="${(b.cx - b.rx * 0.7 + rng() * b.rx * 1.4).toFixed(1)}" cy="${(b.cy - b.ry * 0.6 + rng() * b.ry * 1.2).toFixed(1)}" r="${(2.2 + rng() * 2).toFixed(1)}" fill="${p.shade}"/>`;
      }
    } else {
      const n = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const x = b.cx - b.rx * 0.5 + i * (b.rx / n);
        marks += `<rect x="${x.toFixed(1)}" y="${b.cy - b.ry}" width="4" height="${b.ry * 2}" fill="${p.shade}" transform="rotate(14 ${x.toFixed(1)} ${b.cy})"/>`;
      }
    }
    parts.push(`<clipPath id="${clipId}"><ellipse cx="${b.cx}" cy="${b.cy}" rx="${b.rx}" ry="${b.ry}"/></clipPath><g clip-path="url(#${clipId})" opacity="0.75">${marks}</g>`);
  }

  // Face: eyes on the head anchor (1–3, seeded).
  const h = body.head;
  const eyes = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < eyes; i++) {
    const ex = h.x + (i - (eyes - 1) / 2) * h.r * 0.55;
    const ey = h.y - h.r * 0.05;
    parts.push(`<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="3.4" fill="#fff" stroke="${p.line}" stroke-width="1.6"/>
      <circle cx="${(ex + 0.6).toFixed(1)}" cy="${(ey + 0.4).toFixed(1)}" r="1.7" fill="#14161c"/>`);
  }

  // 3: class gear on top.
  parts.push((GEAR[c.cls] || (() => ''))(p, body));

  // Legendary+ sparkles.
  if (c.rarity === 'legendary' || c.rarity === 'mythic') {
    const n = c.rarity === 'mythic' ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rng();
      const sx = 50 + Math.cos(ang) * 44, sy = 52 + Math.sin(ang) * 42;
      parts.push(`<path d="M${sx.toFixed(1)} ${(sy - 3).toFixed(1)} l1.8 3 -1.8 3 -1.8 -3 Z" fill="${p.hi}" stroke="${p.line}" stroke-width="0.8"/>`);
    }
  }

  // Tier notches along the bottom — quick visual read of fusion depth.
  for (let i = 0; i < Math.min(c.tier || 1, 12); i++) {
    parts.push(`<rect x="${(20 + i * 5.2).toFixed(1)}" y="96" width="3.4" height="3.4" rx="1" fill="${p.base}" stroke="${p.line}" stroke-width="0.6"/>`);
  }

  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

/** Colour variant from seed, for the procedural fallback drawing only (no other module reads variants since brief 072). */
function variantRoll(seed) {
  const r = mulberry32((seed >>> 0) ^ 0x7a71)();
  return r < 0.70 ? 0 : r < 0.92 ? 1 : 2;
}

// ---------------------------------------------------------------------------
// VINYL-TOY ART (real assets from assets/, packed into art_assets.js).
// Same 15 parts → 125 base species, now as images:
//   body (greyscale, gradient-mapped to the element palette)
//   + element FX behind it + class gear on the body's anchors.
// Anchors are in the 0-100 space of the square body canvas (measured once
// from the art; re-measure if a body image changes).
// ---------------------------------------------------------------------------

// Brief 005: every body x class is its own hand-designed creature (ART.design), so worn gear,
// grown-trait overlays and body anchors are gone. The plain body (ART.body) stays for creatures
// with no class design (Cinder, cls 'none'); the procedural SVG above stays as the last fallback.

const PLUM = '#2A2238';
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/** SVG gradient-map filter: greyscale body → plum outline, element dark/mid/light, white gloss. */
function elementFilter(id, el) {
  const pal = ELEMENT_PALETTES[el];
  if (!pal) return null;
  // Luminance positions of each colour: outline → plum, shadow → dark,
  // body grey → mid, light grey → light, gloss → white.
  const stops = [[0, PLUM], [0.35, pal[2]], [0.62, pal[1]], [0.86, pal[0]], [1, '#FFFFFF']].map(([t, c]) => [t, hex(c)]);
  const N = 17, table = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    let j = 0; while (j < stops.length - 2 && t > stops[j + 1][0]) j++;
    const [t0, c0] = stops[j], [t1, c1] = stops[j + 1], f = (t - t0) / (t1 - t0);
    table.push(c0.map((v, k) => v + (c1[k] - v) * f));
  }
  const ch = i => table.map(c => c[i].toFixed(3)).join(' ');
  return `<filter id="${id}" color-interpolation-filters="sRGB">
    <feColorMatrix type="matrix" values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0"/>
    <feComponentTransfer><feFuncR type="table" tableValues="${ch(0)}"/><feFuncG type="table" tableValues="${ch(1)}"/><feFuncB type="table" tableValues="${ch(2)}"/></feComponentTransfer>
  </filter>`;
}

// Light / mid / dark per element (the locked FX palette, also in assets/README.md).
export const ELEMENT_PALETTES = {
  ember: ['#FFB36B', '#F2673A', '#A8322A'],
  stone: ['#D9C7A7', '#A88B62', '#6B5640'],
  frost: ['#E6F6FF', '#9FD4F2', '#4E8FC7'],
  tide:  ['#7FE0D8', '#2BA6B5', '#19607A'],
  grove: ['#B8E07A', '#6BB34A', '#2F6E3A'],
};

/** Accent element for two-tone legendaries/mythics (brief 005), or null.
 *  Only drawn when it differs from the main element. */
function accentOf(c) {
  const a = c.accentElement;
  return a && a !== c.element && ELEMENT_PALETTES[a] ? a : null;
}

/** The element effect behind a creature (Eugene's Grok effects, 22 Dec 2026): one of three arrangements, always the same
 *  one for a species. */
function fxOf(c) {
  const n = String(c.type || '').length + ['brute', 'guardian', 'tender', 'seer', 'trickster'].indexOf(c.cls) + 1;
  return ART.fx?.[`${c.element}_${n % 3 + 1}`] || null;
}

/** Brief 025: the creature's own full-colour image with the element FX behind it, the
 *  sparkles (rarity shows in the card's rim) and tier notches. No element filter or accent markings: the image is already coloured. */
function drawCreatureImageSVG(c, size = 512) {
  const art = resolveCreatureArt(c);
  const pal = ELEMENT_PALETTES[c.element];
  if (!art || !pal) return null;
  const rng = mulberry32((c.seed >>> 0) ^ 0xa47);
  const parts = [];
  if (fxOf(c)) parts.push(`<image href="${fxOf(c)}" data-fx x="-2" y="-2" width="104" height="104"/>`);
  parts.push(`<image href="${size === 128 ? art.thumb : art.uri}" data-art="${art.approved ? 'approved' : 'provisional'}" data-key="${art.key}" x="7" y="11" width="86" height="86"/>`); // the effect frames it (22 Dec 2026); .sc-hi in style.css sits on the same spot
  if (c.rarity === 'legendary' || c.rarity === 'mythic') {
    const n = c.rarity === 'mythic' ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rng();
      const sx = 50 + Math.cos(ang) * 46, sy = 50 + Math.sin(ang) * 44;
      parts.push(`<path d="M${sx.toFixed(1)} ${(sy - 3).toFixed(1)} l1.8 3 -1.8 3 -1.8 -3 Z" fill="#FFF6C8" stroke="${PLUM}" stroke-width="0.8"/>`);
    }
  }
  for (let i = 0; i < Math.min(c.tier || 1, 12); i++) {
    parts.push(`<rect data-tier x="${(20 + i * 5.2).toFixed(1)}" y="96" width="3.4" height="3.4" rx="1" fill="${pal[1]}" stroke="${PLUM}" stroke-width="0.6"/>`);
  }
  return `<svg viewBox="-2 -2 104 104" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

/** Compose the vinyl creature, or return null if a required layer is missing. */
function drawVinylSVG(c) {
  // Brief 005: the hand-designed body x class creature; the plain body only for class-less Cinder.
  const design = ART.design?.[`${c.type}_${c.cls}`];
  const body = design || ART.body?.[c.type];
  const filter = elementFilter(`mf-${c.element}`, c.element);
  if (!body || !filter) return null;
  const pal = ELEMENT_PALETTES[c.element];
  const rng = mulberry32((c.seed >>> 0) ^ 0xa47);
  const accent = design ? accentOf(c) : null;
  const marks = accent ? ART.marks?.[`${c.type}_${c.cls}`] : null;
  const defs = [filter];
  if (marks) defs.push(elementFilter(`mf-acc-${accent}`, accent));
  const parts = [`<defs>${defs.join('')}</defs>`];

  const aura = { common: 0, uncommon: 0.14, rare: 0.22, epic: 0.32, legendary: 0.44, mythic: 0.56 }[c.rarity] ?? 0;
  if (aura > 0) parts.push(`<circle cx="50" cy="55" r="46" fill="${pal[0]}" opacity="${aura}"/>`);
  if (fxOf(c)) parts.push(`<image href="${fxOf(c)}" data-fx x="-2" y="-2" width="104" height="104"/>`);

  parts.push(`<image href="${body}"${design ? ' data-design' : ''} x="0" y="0" width="100" height="100" filter="url(#mf-${c.element})"/>`);
  if (marks) parts.push(`<image href="${marks}" data-accent="${accent}" x="0" y="0" width="100" height="100" filter="url(#mf-acc-${accent})"/>`);

  if (c.rarity === 'legendary' || c.rarity === 'mythic') {
    const n = c.rarity === 'mythic' ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + rng();
      const sx = 50 + Math.cos(ang) * 44, sy = 52 + Math.sin(ang) * 42;
      parts.push(`<path d="M${sx.toFixed(1)} ${(sy - 3).toFixed(1)} l1.8 3 -1.8 3 -1.8 -3 Z" fill="#FFF6C8" stroke="${PLUM}" stroke-width="0.8"/>`);
    }
  }
  for (let i = 0; i < Math.min(c.tier || 1, 12); i++) {
    parts.push(`<rect x="${(20 + i * 5.2).toFixed(1)}" y="96" width="3.4" height="3.4" rx="1" fill="${pal[1]}" stroke="${PLUM}" stroke-width="0.6"/>`);
  }
  return `<svg viewBox="-7 -14 114 114" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`; // headroom for horns/antennae
}

/** Image data URI for non-creature art (eggs, icons, habitats); null if absent. */
export function artImage(group, key) { return ART[group]?.[key] || null; }
