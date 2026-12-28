// ============================================================================
// ui_money.js — Cinder's one-time currency hints (brief 053).
// The first time a keeper gains a currency nobody has explained to them yet,
// Cinder pops up a small hint saying what it's for, with "More" opening the
// Help guide at that currency's card. Each hint shows once per save
// (S.moneyHints), never over a Cinder tour, a hatch, a fusion, a fight or any window
// (ui.js screenBusy), and is marked seen the moment it shows, so a reload never repeats
// it. A hint taken off the screen before it was read comes back once, this session.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { saveGame } from './save.js';
import { currencyIcon, COIN, ESS, REL, screenBusy } from './ui.js';
import { MONEY, showHelp } from './ui_help.js';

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

let quietUntil = 0;        // a tour just ended: the keeper looks at their island first
let last = null;           // resources as last seen this session
const waiting = new Set(); // currencies gained but not explained yet (shown in MONEY order)
let shown = null;          // the hint on screen, if any: { el, key, read }
const repeated = new Set(); // hints that came back already

/** Call once a tick. Notes any currency that went up, and shows one waiting hint when nothing is in the way. */
export function checkMoneyHints() {
  const hints = S.moneyHints;
  if (!hints) return;
  const now = { ...S.resources };
  if (last) for (const { key } of MONEY) if (now[key] > last[key] && !hints[key]) waiting.add(key);
  last = now;
  for (const k of [...waiting]) if (hints[k] && !repeated.has(k)) waiting.delete(k);
  if (shown && !shown.el.isConnected) {
    if (!shown.read && !repeated.has(shown.key)) { repeated.add(shown.key); waiting.add(shown.key); }
    shown = null;
  }
  if (document.getElementById('tut')) quietUntil = Date.now() + CONFIG.ui.moneyHintAfterTourMs;
  if (Date.now() < quietUntil) return;
  if (shown || !waiting.size || screenBusy() || document.querySelector('#toasts .money-hint')) return;
  const next = MONEY.find(m => waiting.has(m.key)); // one at a time; the rest wait until this one is gone
  waiting.delete(next.key);
  hints[next.key] = true; // seen the moment it shows, so a reload never repeats it
  saveGame();
  show(next);
}

/** Forget the session's snapshot (a wipe or Start over replaces S). */
export function resetMoneyHints() { last = null; waiting.clear(); repeated.clear(); quietUntil = 0; shown?.el.remove(); shown = null; }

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
  const hint = { el, key: m.key, read: false };
  const done = () => { hint.read = true; el.remove(); };
  el.querySelector('.money-ok').addEventListener('click', done);
  el.querySelector('.money-more').addEventListener('click', () => { done(); showHelp({ money: m.key }); });
  box.appendChild(el);
  shown = hint;
  setTimeout(() => { if (el.isConnected) done(); }, CONFIG.ui.moneyHintMs);
}
