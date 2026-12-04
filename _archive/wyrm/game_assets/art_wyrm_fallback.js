// ARCHIVED (brief 025, 2026-12-04): the procedural Wyrm (snake) body from js/art.js, word for word.
// It was BODIES.wyrm in the game's procedural fallback art. Pouncer (cats) replaced Wyrm
// (brief 023, ADR 0010); in the game, a `wyrm` creature with no art now draws a neutral placeholder.
// Kept for reference only: nothing imports this file.
// It used the helper `st(p)` from js/art.js:
//   const st = p => `stroke="${p.line}" stroke-width="${OUTLINE}" stroke-linejoin="round" stroke-linecap="round"`;  (OUTLINE = 3.2)

export const WYRM_BODY = {
  wyrm: p => ({
    svg: `
      <path d="M18 84 Q50 98 80 82 Q90 72 76 66 Q50 76 30 66 Q16 70 18 84 Z" fill="${p.shade}" ${st(p)}/>
      <path d="M28 66 Q50 76 74 64 Q80 52 68 48 Q50 56 36 48 Q24 52 28 66 Z" fill="${p.base}" ${st(p)}/>
      <path d="M38 50 Q50 54 64 46 Q66 38 58 34 L44 36 Q36 40 38 50 Z" fill="${p.base}" ${st(p)}/>
      <path d="M40 22 L36 8 L46 18 Z M60 22 L64 8 L54 18 Z" fill="${p.accent}" ${st(p)}/>
      <ellipse cx="50" cy="28" rx="15" ry="12" fill="${p.base}" ${st(p)}/>
      <path d="M40 60 Q50 64 62 58" fill="none" stroke="${p.hi}" stroke-width="2.5" stroke-linecap="round"/>`,
    head: { x: 50, y: 27, r: 13 }, hand: { x: 80, y: 62 }, top: { x: 50, y: 15 },
    belly: { cx: 50, cy: 64, rx: 22, ry: 10 },
  }),
};
