// ============================================================================
// ui_help.js — the "how to play" modal. Shown on first boot and from the ❓
// topbar button. Pure UI, no state.
// ============================================================================

import {
  CONFIG, ELEMENTS, ELEMENT_CYCLE, CLASSES, CLASS_KEYS, CLASS_RECIPES, TYPES,
  overcomesTarget,
} from './config.js';
import { openModal, closeModal } from './ui.js';
import { TRAITS } from './traits.js';

/** The element cycle as a compact two-line reference. */
export function elementCycleHtml() {
  const ic = k => `${ELEMENTS[k].icon}${ELEMENTS[k].label}`;
  return `<div class="rules-block">
    <div>🌱 <b>Feeds</b> (safe): the child takes the fed element and gets a stat bonus.<br>
      ${ELEMENT_CYCLE.map(k => ic(k)).join(' → ')} → ${ic(ELEMENT_CYCLE[0])}</div>
    <div style="margin-top:4px">⚡ <b>Overcomes</b> (volatile): a dice roll that may mutate.<br>
      ${ELEMENT_CYCLE.map(k => `${ELEMENTS[k].icon} beats ${ELEMENTS[overcomesTarget(k)].icon}`).join(' · ')}</div>
    <div class="dim" style="margin-top:4px">Same element is kept. Same body is kept; otherwise the rarer
      parent's body wins ${Math.round(CONFIG.fusion.typeRarerParentWeight * 100)}% of the time.</div>
  </div>`;
}

/** The learnable 5×5 class recipe table. */
export function classRecipeTableHtml() {
  const ic = k => `<span title="${CLASSES[k].label}: ${CLASSES[k].role}">${CLASSES[k].icon}</span>`;
  return `<table class="recipe-table" aria-label="Class recipes">
    <tr><th></th>${CLASS_KEYS.map(k => `<th>${ic(k)}</th>`).join('')}</tr>
    ${CLASS_KEYS.map(r => `<tr><th>${ic(r)}</th>${CLASS_KEYS.map(c => `<td>${ic(CLASS_RECIPES[r][c])}</td>`).join('')}</tr>`).join('')}
  </table>
  <div class="dim" style="font-size:.75rem">${CLASS_KEYS.map(k => `${CLASSES[k].icon} ${CLASSES[k].label} — ${CLASSES[k].role}`).join(' · ')}</div>`;
}

/**
 * First-visit welcome: three steps, not a rulebook. Everything else is
 * taught in context (the Menagerie's "next step" strip) or in the guide.
 * Keeps the #help-close id so tests and first-run tooling can dismiss it.
 */
export function showWelcome() {
  const species = Object.keys(ELEMENTS).length * Object.keys(TYPES).length * CLASS_KEYS.length;
  const m = openModal(`
    <div style="text-align:center">
      <div style="font-size:2.6rem">🧬</div>
      <h2 style="margin:4px 0">Welcome, keeper!</h2>
      <div class="dim">Run a menagerie of monsters. Fuse them into new ones.</div>
    </div>
    <div class="welcome-steps">
      <div class="wstep"><span class="wn">1</span><div><b>🏞️ Collect coins</b>
        <span class="dim">Creatures in your menagerie earn coins. Tap Collect.</span></div></div>
      <div class="wstep"><span class="wn">2</span><div><b>🥚 Hatch eggs</b>
        <span class="dim">Buy eggs in the Shop for more creatures.</span></div></div>
      <div class="wstep"><span class="wn">3</span><div><b>🧬 Fuse two into one</b>
        <span class="dim">Fusing makes new species. There are ${species} to find.</span></div></div>
    </div>
    <div class="row" style="justify-content:center">
      <button id="help-close" class="primary" style="padding:10px 34px">Let's go</button>
    </div>
    <div class="dim" style="text-align:center;margin-top:8px;font-size:.78rem">The full guide is under ⚙️ → How to play.</div>`);
  m.querySelector('#help-close').addEventListener('click', closeModal);
}

/** The full guide: short, plain sections, each collapsible. */
export function showHelp() {
  const pct = v => Math.round(v * 100) + '%';
  const sec = (title, body, open = false) =>
    `<details class="guide-sec" ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  const m = openModal(`
    <h2 style="margin-top:0">❓ How to play</h2>
    ${sec('🏞️ Earning coins', `
      <p>Creatures living in a habitat earn coins every second. Coins pile up until you tap <b>Collect</b>,
      which also gives you a little 💠 essence.</p>
      <p>Creatures in the <b>Reserve pen</b> earn nothing. Move them into a habitat.</p>`, true)}
    ${sec('🏡 Habitats &amp; upkeep', `
      <p><b>Meadows are free.</b> Nothing living in a meadow costs upkeep, so it can never bankrupt you.
      Rare and better creatures only earn ${pct(CONFIG.habitats.sanctuaryExoticRevenueMult)} there.</p>
      <p><b>Element habitats</b> (🔥⛰️❄️🌊🌿) pay much more, but uncommon and better creatures there charge upkeep
      whether they earn or not.</p>
      <p>If you start losing coins, the Keeper's Advisor in the Menagerie tells you which creature is costing you and why.</p>`)}
    ${sec('😊 Happiness', `
      <p>Happy creatures earn more. Put a creature in a habitat that matches its element, add decorations,
      don't overcrowd, and add a 🛡️ Guardian. Below ${CONFIG.economy.unhappyThreshold} happiness a creature
      <i>sulks</i>: it earns nothing but still costs upkeep.</p>
      <p>Tap any creature to see exactly what it earns and costs.</p>`)}
    ${sec('🧬 Fusing', `
      <p>Pick two creatures in the <b>Den</b>. They are used up, and one new creature is born.
      Every creature is an <b>element</b> × a <b>body</b> × a <b>class</b>.</p>
      ${elementCycleHtml()}
      <p class="dim">The odds are shown before you fuse, and the result is locked in the moment you press Fuse.</p>`)}
    ${sec('🎭 Classes', `
      <p>🪓 Brutes earn more but cost more · 🛡️ Guardians keep habitats happy · 🧺 Tenders cut upkeep ·
      🔮 Seers improve egg luck · 🎭 Tricksters make mutations more likely.</p>
      <p>Two classes always fuse into the same class. Here is the recipe table:</p>
      ${classRecipeTableHtml()}`)}
    ${sec('💎 Rarity &amp; traits', `
      <p>Eggs only hatch common or uncommon. Fusing is how you climb to rare, epic, legendary and beyond.</p>
      <p>Rarer creatures have <b>traits</b>. Legendary and better always come with a <i>burden</i> as well as a boon,
      so a badly placed mythic can drain your coins.</p>
      <div style="font-size:.82rem">
        ${Object.values(TRAITS).map(t =>
          `<div class="row spread" style="margin:2px 0;gap:6px">
            <span>${t.icon} ${t.name}${t.boon ? '' : ' <span class="bad">(burden)</span>'}</span>
            <span class="dim">${t.desc}</span></div>`).join('')}
      </div>`)}
    ${sec('🏺 Relics &amp; sharing', `
      <p>Relics come from milestones in the Objectives tab. Spend them on staff, who work for you permanently.</p>
      <p>Tap a creature, then 📤 Share, to send it to a friend. Import a friend's creature at the bottom of the Dex.</p>`)}
    <div class="row" style="justify-content:flex-end;margin-top:10px">
      <button id="help-close" class="primary">Got it</button>
    </div>`);
  m.querySelector('#help-close').addEventListener('click', closeModal);
}
export function wireHelpButton() {
  document.getElementById('btn-help')?.addEventListener('click', showHelp);
}
