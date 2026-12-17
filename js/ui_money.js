// ============================================================================
// ui_money.js — Cinder's one-time currency hints (brief 053).
// The first time a keeper gains a currency nobody has explained to them yet,
// Cinder pops up a small hint saying what it's for, with "More" opening the
// Help guide at that currency's card. Each hint shows once per save
// (S.moneyHints), never while a Cinder tour is on screen or an egg is
// hatching, and is marked seen the moment it shows, so a reload never repeats it.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { saveGame } from './save.js';
import { currencyIcon, COIN, ESS, REL } from './ui.js';
import { MONEY, showHelp } from './ui_help.js';
import { tutorialRunning } from './ui_tutorial.js';
import { isHatchOpen } from './ui_hatch.js';

/** Cinder's line per currency. Numbers come from CONFIG. */
const LINES = {
  coins: () => `Those are <b>coins</b>! They buy eggs, fusions and habitats. Your monsters earn them in their
    habitats: tap <b>Collect</b> to bank them.`,
  essence: () => `You got <b>essence</b>! Every fusion costs a little (${CONFIG.fusion.baseCostEssence} ${ESS} for two freshly hatched monsters,
    less with 🌱 Fertile parents).
    Collecting, new species, dailies and Ring wins all pay more.`,
  relics: () => `Your first <b>relic</b>! Milestones pay them. Spend them on staff who work for you forever.
    They're precious, so don't break them for essence!`,
};

let last = null;           // resources as last seen this session
const waiting = new Set(); // currencies gained but not explained yet (shown in MONEY order)
let shown = null;          // the hint element on screen, if any

/** Call once a tick. Notes any currency that went up, and shows one waiting hint when nothing is in the way. */
export function checkMoneyHints() {
  const hints = S.moneyHints;
  if (!hints) return;
  const now = { ...S.resources };
  if (last) for (const { key } of MONEY) if (now[key] > last[key] && !hints[key]) waiting.add(key);
  last = now;
  for (const k of [...waiting]) if (hints[k]) waiting.delete(k);
  if (shown?.isConnected || !waiting.size) return;
  if (tutorialRunning() || !S.tutorial?.done || isHatchOpen()) return; // never during Cinder's tours or a hatch
  const next = MONEY.find(m => waiting.has(m.key)); // one at a time; the rest wait until this one is gone
  waiting.delete(next.key);
  hints[next.key] = true; // seen the moment it shows, so a reload never repeats it
  saveGame();
  show(next);
}

/** Forget the session's snapshot (a wipe or Start over replaces S). */
export function resetMoneyHints() { last = null; waiting.clear(); shown?.remove(); shown = null; }

function show(m) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast money-hint';
  el.dataset.money = m.key;
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="money-hint-head">🔥 <b>Cinder</b> <span class="dim">· ${currencyIcon(m.icon)} ${m.name}</span></div>
    <div class="money-hint-text">${LINES[m.key]()}</div>
    <div class="money-hint-actions"><button class="ghost money-ok">Got it</button><button class="primary money-more">More</button></div>`;
  el.querySelector('.money-ok').addEventListener('click', () => el.remove());
  el.querySelector('.money-more').addEventListener('click', () => { el.remove(); showHelp({ money: m.key }); });
  box.appendChild(el);
  shown = el;
  setTimeout(() => el.remove(), CONFIG.ui.moneyHintMs);
}
