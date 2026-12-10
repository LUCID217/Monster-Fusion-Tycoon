// ============================================================================
// ui_shop.js — the Shop tab: eggs, resource exchange, staff.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S } from './state.js';
import { eggPrice, eggWeights, buyEgg, buyRadiantEgg, radiantEggUnlocked, sellEssence, buyEssence, breakRelic, forgeRelic, buyRelic, STAFF, hireStaff, staffUnlocked } from './shop.js';
import { allowanceLeft, allowanceText } from './limits.js';
import { radiantOddsText } from './ui_help.js';
import { registerTab, fmt, toast, renderResources, renderActiveTab } from './ui.js';
import { saveGame } from './save.js';
import { artImage } from './art.js';
import { showHatch } from './ui_hatch.js';

registerTab('shop', render);

const SH = CONFIG.shop;

function render(panel) {
  panel.innerHTML = `
    <div class="section">
      <h2 style="margin-bottom:2px">🥚 Eggs</h2>
      <div class="dim" style="font-size:.8rem;margin-bottom:10px">Hatch instantly into a new creature in your reserve pen.</div>
      <button id="buy-egg" class="primary" style="width:100%;padding:12px;font-size:1rem;border-radius:12px">
        ${eggIcon('mystery', 34)} Mystery egg · ${eggPrice() === 0 ? 'FREE' : fmt(eggPrice()) + ' 🪙'}</button>
      <div class="dim" style="font-size:.78rem;margin:8px 0 4px">Or pick its element: ${eggPrice('ember') === 0 ? 'FREE' : fmt(eggPrice('ember')) + ' 🪙'} (+${Math.round(SH.elementEggSurcharge * 100)}%)</div>
      <div class="biome-pick" style="grid-template-columns:repeat(5,1fr);margin-top:0" id="element-eggs">
        ${Object.entries(ELEMENTS).map(([k, e]) =>
          `<button data-el="${k}" title="Guaranteed ${e.label} egg: ${fmt(eggPrice(k))} coins">${eggIcon(k, 30) || e.icon}</button>`).join('')}
      </div>
      <div class="dim" style="font-size:.78rem;margin-top:8px">${(() => {
        const { weights, seers } = eggWeights();
        const tot = weights.common + weights.uncommon;
        return `Odds: ${Math.round(100 * weights.common / tot)}% common, ${Math.round(100 * weights.uncommon / tot)}% uncommon.`
          + (seers ? ` Your ${seers} Seer${seers > 1 ? 's' : ''} on exhibit are improving this.` : ' 🔮 Seers on exhibit improve it.')
          + ' The price goes up a little with each egg. To get rarer creatures, fuse.';
      })()}</div>
      <div style="margin-top:10px">
        ${radiantEggUnlocked()
          ? `<button id="buy-radiant" style="width:100%" title="Guaranteed rare or better. Rare+ creatures cost real upkeep!">${eggIcon('radiant', 26) || '✨'} Radiant egg (rare or better) · ${CONFIG.shop.radiantEggRelics} 🏺</button>`
          : `<button disabled style="width:100%">🔒 ${eggIcon('radiant', 22)} Radiant egg unlocks after ${CONFIG.shop.radiantEggUnlockFusions} fusions (${S.counters.fusions}/${CONFIG.shop.radiantEggUnlockFusions})</button>`}
        <div class="dim" style="font-size:.78rem;margin-top:6px" id="radiant-odds">Radiant odds: ${radiantOddsText()}. Rare and better creatures cost real upkeep.</div>
      </div>
    </div>

    <div class="section">
      <h2 style="margin-bottom:2px">🧑‍🤝‍🧑 Staff</h2>
      <div class="dim" style="font-size:.8rem;margin-bottom:10px">Hire once and they work for you forever.</div>
      <div class="shop-grid">
        ${STAFF.map(s => {
          const locked = !staffUnlocked(s);
          return `
          <div class="shop-item" ${locked ? 'style="opacity:.65"' : ''}>
            <h3>${locked ? '🔒' : ''} ${s.name}</h3>
            <div class="desc">${locked ? `Unlocks when you: <b>${s.unlock.label}</b> (${S.counters[s.unlock.counter] || 0}/${s.unlock.at})` : s.desc}</div>
            ${S.upgrades[s.key]
              ? '<button disabled>✅ Hired</button>'
              : locked
                ? '<button disabled>🔒 Locked</button>'
                : `<button data-staff="${s.key}">Hire — ${costLabel(s.cost)}</button>`}
          </div>`;
        }).join('')}
      </div>
    </div>
    <details class="section">
      <summary style="cursor:pointer;font-weight:600">♻️ Exchange currencies <span class="dim">(you lose some value)</span></summary>
      <div class="shop-grid" style="margin-top:10px">
        ${xchg('sell-essence', '💠 → 🪙', `Sell 1 essence for ${fmt(SH.coinsPerEssence)} coins`, S.resources.essence >= 1)}
        ${xchg('buy-essence', '🪙 → 💠', `Buy 1 essence for ${fmt(SH.essenceCostCoins)} coins`,
          S.resources.coins >= SH.essenceCostCoins && allowanceLeft('buyEssence') >= 1, 'buyEssence')}
        ${xchg('break-relic', '🏺 → 💠', `Break 1 relic into ${fmt(SH.essencePerRelic)} essence`, S.resources.relics >= 1)}
        ${xchg('forge-relic', '💠 → 🏺', `Forge 1 relic from ${fmt(SH.relicCostEssence)} essence`, S.resources.essence >= SH.relicCostEssence)}
        ${xchg('buy-relic', '🪙 → 🏺', `Buy 1 relic for ${SH.relicCostCoins.toLocaleString('en-US')} coins`,
          S.resources.coins >= SH.relicCostCoins && allowanceLeft('buyRelic') >= 1, 'buyRelic')}
      </div>
    </details>`;

  panel.querySelector('#buy-egg').addEventListener('click', () => doEgg(null));
  panel.querySelector('#buy-radiant')?.addEventListener('click', () => {
    const res = buyRadiantEgg();
    if (!res.ok) return toast(res.why, 'bad');
    saveGame(); renderResources(); renderActiveTab();
    showHatch(res.creature, { eggKey: 'radiant', isNew: res.isNew });
  });
  panel.querySelector('#element-eggs').querySelectorAll('button[data-el]').forEach(b =>
    b.addEventListener('click', () => doEgg(b.dataset.el)));

  const wire = (id, fn) => panel.querySelector('#' + id)?.addEventListener('click', () => {
    const res = fn();
    if (!res.ok) return toast(res.why, 'bad');
    saveGame(); renderResources(); renderActiveTab();
  });
  wire('sell-essence', sellEssence);
  wire('buy-essence', buyEssence);
  wire('break-relic', breakRelic);
  wire('forge-relic', forgeRelic);
  wire('buy-relic', buyRelic);

  panel.querySelectorAll('button[data-staff]').forEach(b =>
    b.addEventListener('click', () => {
      const res = hireStaff(b.dataset.staff);
      if (!res.ok) return toast(res.why, 'bad');
      toast(`${res.item.name} joins the menagerie!`, 'gold');
      saveGame(); renderResources(); renderActiveTab();
    }));
}

function doEgg(element) {
  const res = buyEgg(element);
  if (!res.ok) return toast(res.why, 'bad');
  saveGame(); renderResources(); renderActiveTab();
  showHatch(res.creature, { eggKey: element || 'mystery', isNew: res.isNew });
}

/** One exchange card. `limit` (an allowance key, brief 076) adds its "7 of 20 left · refills in 2h 14m" line. */
function xchg(id, arrow, desc, enabled, limit = null) {
  return `<div class="shop-item">
    <h3>${arrow}</h3><div class="desc">${desc}</div>
    ${limit ? `<div class="dim limit-line" data-limit="${limit}">${allowanceText(limit)}</div>` : ''}
    <button id="${id}" ${enabled ? '' : 'disabled'}>Exchange</button>
  </div>`;
}

function costLabel(cost) {
  const parts = [];
  if (cost.coins) parts.push(`${fmt(cost.coins)} 🪙`);
  if (cost.essence) parts.push(`${fmt(cost.essence)} 💠`);
  if (cost.relics) parts.push(`${fmt(cost.relics)} 🏺`);
  return parts.join(' + ');
}

/** Egg art as an inline image, or '' if art is unavailable (emoji/text stays). */
function eggIcon(key, px) {
  const src = artImage('egg', key);
  return src ? `<img src="${src}" alt="" style="width:${px}px;height:${px}px;vertical-align:middle;object-fit:contain">` : '';
}
