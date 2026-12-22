// ============================================================================
// ui_shop.js — the Shop tab, in this order (ship item 16d): eggs, the rotating monster shop (brief 087), staff, exchange.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S } from './state.js';
import { eggPrice, eggWeights, buyEgg, buyRadiantEgg, radiantEggUnlocked, sellEssence, buyEssence, breakRelic, forgeRelic, buyRelic, STAFF, hireStaff, staffUnlocked } from './shop.js';
import { allowanceLeft, allowanceText, spanText, CLOCK_MOVED_BACK } from './limits.js';
import { BASE_SPECIES, shopRotation, slotOffer, cantBuy, buyShopCopy, copyPrice, msUntilRotation, shopSchedule, whenNext } from './rotating_shop.js';
import { speciesName } from './creature.js';
import { radiantOddsText } from './ui_help.js';
import { registerTab, tabHTML, fmt, toast, renderResources, renderActiveTab, mountArt, mountShowcase, esc, elementIcons, openModal, closeModal, COIN, ESS, REL } from './ui.js';
import { saveGame } from './save.js';
import { artImage } from './art.js';
import { showHatch } from './ui_hatch.js';
import { adButtonHtml, onAdButton } from './ui_ads.js'; // ADR 0020: hidden whenever no ad can be delivered

registerTab('shop', render);

const SH = CONFIG.shop;

// The species the "when is my species next?" picker shows (view state only; the 1 s re-render keeps it).
let askedSpecies = BASE_SPECIES[0].key;

function render(panel) {
  if (tabHTML(panel, `
    <div class="section">
      <h2 style="margin-bottom:2px"><i class="tw-egg"></i> Eggs</h2>
      <div class="dim" style="font-size:.8rem;margin-bottom:10px">Mystery picks a random element. Hatchlings join your reserve.</div>
      <button id="buy-egg" class="primary" style="width:100%;padding:12px;font-size:1rem;border-radius:12px">
        ${eggIcon('mystery', 62)} Mystery egg · ${eggPrice() === 0 ? 'FREE' : fmt(eggPrice()) + ` ${COIN}`}</button>
      <div class="dim" style="font-size:.78rem;margin:8px 0 4px">Or pick its element: ${eggPrice('ember') === 0 ? 'FREE' : fmt(eggPrice('ember')) + ` ${COIN}` + ` (+${Math.round(SH.elementEggSurcharge * 100)}%)`}</div>
      <div class="biome-pick" style="grid-template-columns:repeat(5,1fr);margin-top:0" id="element-eggs">
        ${Object.entries(ELEMENTS).map(([k, e]) =>
          `<button data-el="${k}" title="Guaranteed ${e.label} egg: ${fmt(eggPrice(k))} coins">${eggIcon(k, 56) || e.icon}<span>${e.label}</span></button>`).join('')}
      </div>
      <div class="dim" style="font-size:.78rem;margin-top:8px">${(() => {
        const { weights, seers } = eggWeights();
        const tot = weights.common + weights.uncommon;
        return `Odds: ${Math.round(100 * weights.common / tot)}% common, ${Math.round(100 * weights.uncommon / tot)}% uncommon.`
          + (seers ? ` Your ${seers} Seer${seers > 1 ? 's' : ''} on exhibit are improving this.` : ' 🔮 Seers on exhibit improve it.')
          + ' The price goes up a little with each egg. To get rarer creatures, fuse.';
      })()}</div>
      <div class="tw-radiant" style="margin-top:10px">
        ${radiantEggUnlocked()
          ? `<button id="buy-radiant" style="width:100%" title="Guaranteed rare or better. Rare+ creatures cost real upkeep!">${eggIcon('radiant', 50) || '✨'} Radiant egg (rare or better) · ${CONFIG.shop.radiantEggRelics} ${REL}</button>`
          : `<button disabled style="width:100%">🔒 ${eggIcon('radiant', 50)} Radiant egg unlocks after ${CONFIG.shop.radiantEggUnlockFusions} fusions (${S.counters.fusions}/${CONFIG.shop.radiantEggUnlockFusions})</button>`}
        <div class="dim" style="font-size:.78rem;margin-top:6px" id="radiant-odds">Radiant odds: ${radiantOddsText()}. Rare and better creatures cost real upkeep.</div>
      </div>
    </div>
    ${adEssenceHtml()}
    ${rotatingShopHtml()}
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
        ${xchg('sell-essence', `${ESS} → ${COIN}`, `Sell 1 essence for ${fmt(SH.coinsPerEssence)} coins`, S.resources.essence >= 1)}
        ${xchg('buy-essence', `${COIN} → ${ESS}`, `Buy 1 essence for ${fmt(SH.essenceCostCoins)} coins`,
          S.resources.coins >= SH.essenceCostCoins && allowanceLeft('buyEssence') >= 1, 'buyEssence')}
        ${xchg('break-relic', `${REL} → ${ESS}`, `Break 1 relic into ${fmt(SH.essencePerRelic)} essence`, S.resources.relics >= 1)}
        ${xchg('forge-relic', `${ESS} → ${REL}`, `Forge 1 relic from ${fmt(SH.relicCostEssence)} essence`, S.resources.essence >= SH.relicCostEssence)}
        ${xchg('buy-relic', `${COIN} → ${REL}`, `Buy 1 relic for ${SH.relicCostCoins.toLocaleString('en-US')} coins`,
          S.resources.coins >= SH.relicCostCoins && allowanceLeft('buyRelic') >= 1, 'buyRelic')}
      </div>
    </details>`, true, JSON.stringify(S.shop))) return; // launch fixes M3: a tick keeps unchanged markup

  wireRotatingShop(panel);
  panel.querySelector('#ad-essence button[data-ad]')?.addEventListener('click', () => onAdButton('essence'));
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

/** Free essence for a rewarded ad (ADR 0020): the whole block is gone when no ad can be delivered. */
function adEssenceHtml() {
  const btn = adButtonHtml('essence');
  return btn ? `<div class="section" id="ad-essence">${btn}</div>` : '';
}

// --- The rotating monster shop (brief 087) ---------------------------------------------------------------------

/** "Sat 14:00" for a time in ms, in the keeper's own time zone. */
function whenText(ms) {
  const d = new Date(ms);
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function rotatingShopHtml() {
  const { r, behind } = shopRotation();
  const offers = Array.from({ length: CONFIG.shop.rotating.slots }, (_, slot) => slotOffer(slot));
  const until = msUntilRotation(r + 1);
  const next = whenNext(askedSpecies);
  return `
    <div class="section" id="rot-shop">
      <h2 style="margin-bottom:2px">🛒 Monster shop</h2>
      <div class="dim" style="font-size:.8rem;margin-bottom:10px">Copies of a ${CONFIG.shop.rotating.rarity} base species to feed up that species.
        ${CONFIG.shop.rotating.copiesPerRotation} of each a rotation. New stock every ${CONFIG.limits.windowSeconds / 3600} hours:
        <b class="rot-next">${behind ? CLOCK_MOVED_BACK : `in ${spanText(Math.max(0, until))}`}</b>.</div>
      <div class="shop-grid rot-slots">
        ${offers.map((o, slot) => `
        <div class="shop-item rot-slot" data-slot="${slot}" style="--rarity:${CONFIG.rarity.colors[CONFIG.shop.rotating.rarity]}">
          <div class="art rot-art" style="width:72px;height:72px;margin:0 auto"></div>
          <h3 style="text-align:center">${esc(o.name)}</h3>
          ${CONFIG.cards.enabled && o.copy ? `<button class="ghost rot-look" data-look="${slot}">🔍 See its card</button>` : ''}
          <div class="dim" style="font-size:.75rem;text-align:center">${elementIcons(o.species)} Lv 1 · ${CONFIG.shop.rotating.rarity}</div>
          <div class="desc rot-stats" style="text-align:center">${o.copy
            ? `Power ${o.copy.stats.power} · Charm ${o.copy.stats.charm} · Vitality ${o.copy.stats.vitality}`
            : 'Sold out this rotation.'}</div>
          <div class="dim rot-left" style="font-size:.75rem;text-align:center">${o.left} of ${CONFIG.shop.rotating.copiesPerRotation} left</div>
          <button data-buy="${slot}" data-cur="coins" ${cantBuy(slot, 'coins') ? 'disabled' : ''}>${copyPrice('coins').toLocaleString('en-US')} ${COIN}</button>
          <button data-buy="${slot}" data-cur="essence" ${cantBuy(slot, 'essence') ? 'disabled' : ''}>${copyPrice('essence').toLocaleString('en-US')} ${ESS}</button>
        </div>`).join('')}
      </div>
      ${behind ? `<div class="dim" style="font-size:.78rem;margin-top:8px">Your clock moved back: the shop shows the last stock it saw and sells again when the clock catches up.</div>` : ''}
      <details style="margin-top:10px" id="rot-schedule">
        <summary style="cursor:pointer;font-weight:600">📅 Coming up</summary>
        <div style="font-size:.8rem;margin-top:6px">
          ${shopSchedule().map(x => `<div class="rot-row" style="padding:3px 0;border-bottom:1px solid var(--rule)">
            <b>${whenText(x.startsAt)}</b> · ${x.stock.map(sp => `${elementIcons(sp)} ${esc(speciesName(sp))}`).join(' · ')}</div>`).join('')}
        </div>
        <label style="display:block;font-size:.8rem;margin-top:10px">When is my species next?
          <select id="rot-ask" style="display:block;width:100%;max-width:100%;margin-top:4px">
            ${elementGroups().map(([el, list]) => `<optgroup label="${esc(ELEMENTS[el].label)}">${list.map(sp =>
              `<option value="${sp.key}" ${sp.key === askedSpecies ? 'selected' : ''}>${esc(speciesName(sp))}</option>`).join('')}</optgroup>`).join('')}
          </select>
        </label>
        <div class="rot-answer" style="font-size:.85rem;margin-top:6px">${next
          ? next.now ? `<b>In the shop now.</b>` : `Next in the shop <b>${whenText(next.startsAt)}</b> (in ${spanText(next.startsAt - Date.now())}).`
          : ''}</div>
      </details>
    </div>`;
}

/** The base species grouped by element, in BASE_SPECIES order: [[element, [species…]]…]. */
function elementGroups() {
  const groups = new Map();
  for (const sp of BASE_SPECIES) { if (!groups.has(sp.element)) groups.set(sp.element, []); groups.get(sp.element).push(sp); }
  return [...groups];
}

function wireRotatingShop(panel) {
  for (const el of panel.querySelectorAll('.rot-slot')) {
    const o = slotOffer(Number(el.dataset.slot));
    if (o.copy) mountArt(el.querySelector('.rot-art'), o.copy);
  }
  panel.querySelectorAll('button[data-buy]').forEach(b => b.addEventListener('click', () => {
    const res = buyShopCopy(Number(b.dataset.buy), b.dataset.cur);
    if (!res.ok) return toast(res.why, 'bad');
    saveGame(); renderResources(); renderActiveTab();
    toast(`${res.creature.name} joins your reserve pen${res.isNew ? ' (new in the Bestiary)' : ''}.`, 'gold');
  }));
  panel.querySelectorAll('button[data-look]').forEach(b => b.addEventListener('click', () => showCopyCard(Number(b.dataset.look))));
  panel.querySelector('#rot-ask')?.addEventListener('change', e => {
    askedSpecies = e.target.value;
    e.target.blur();
    renderActiveTab();
  });
}

/** Brief 090: the copy for sale in a slot, shown as its showcase card (the same copy the slot shows and sells). */
function showCopyCard(slot) {
  const o = slotOffer(slot);
  if (!o.copy) return;
  const m = openModal(`
    <div style="text-align:center">
      <div class="showcase-host" id="shop-showcase"></div>
      <div class="dim" style="font-size:.8rem;margin-top:6px">${esc(o.name)} · ${o.left} of ${CONFIG.shop.rotating.copiesPerRotation} left this rotation</div>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:10px"><button id="shop-card-close">Close</button></div>`);
  mountShowcase(m.querySelector('#shop-showcase'), o.copy);
  m.querySelector('#shop-card-close').addEventListener('click', closeModal);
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
  if (cost.coins) parts.push(`${fmt(cost.coins)} ${COIN}`);
  if (cost.essence) parts.push(`${fmt(cost.essence)} ${ESS}`);
  if (cost.relics) parts.push(`${fmt(cost.relics)} ${REL}`);
  return parts.join(' + ');
}

/** Egg art as an inline image, or '' if art is unavailable (emoji/text stays). */
function eggIcon(key, px) {
  const src = artImage('egg', key);
  return src ? `<img src="${src}" alt="" style="width:${px}px;height:${px}px;vertical-align:middle;object-fit:contain">` : '';
}
