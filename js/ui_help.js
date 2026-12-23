// ============================================================================
// ui_help.js — the "how to play" guide, opened from ⚙️ (and from Cinder's
// currency hints, brief 053). First-run teaching is Cinder's tour in
// ui_tutorial.js. Pure UI, no state.
// ============================================================================

import {
  CONFIG, ELEMENTS, ELEMENT_CYCLE, CLASSES, CLASS_KEYS, CLASS_RECIPES,
  overcomesTarget,
} from './config.js';
import { openModal, closeModal, fmt, currencyIcon, toast, COIN, ESS, REL } from './ui.js';
import { TRAITS } from './traits.js';
import { allowanceRefillText } from './limits.js';
import { radiantEggOdds } from './shop.js';

/**
 * Brief 053: what each currency is for, one card each. Every number is read from CONFIG here, so the text can
 * never drift from the balance. `key` is the resource name in S.resources and the hint's name in S.moneyHints.
 * Brief 076: each currency has one job (coins run the menagerie, essence is time and fusions, relics are rare),
 * and the exchanges and their 4-hour limits are one table below the cards (exchangeTableHtml).
 */
export const MONEY = [
  {
    key: 'coins', icon: 'coin', emoji: '🪙', name: 'Coins',
    line: () => 'Coins run your islands: monsters fill each island\'s chest; tap Collect or hire a Keeper.',
    get: () => `Monsters living on an island fill its chest; tap <b>Collect</b> (or hire the island's Keeper) to bank them.
      A daily objective pays ${fmt(CONFIG.objectives.dailyRewardCoins)}, a paid Ring win from ${fmt(CONFIG.battle.rewards.coinsBase)},
      and selling a monster pays coins too.`,
    use: () => `Running your menagerie: eggs (from ${fmt(CONFIG.shop.eggCostCoins)}, free while you own fewer than
      ${CONFIG.shop.mercyMinCreatures} monsters), fusions (${fmt(CONFIG.fusion.baseCostCoins)} for two freshly hatched monsters,
      less with 🌱 Fertile parents), new habitats (from ${fmt(CONFIG.habitats.newHabitatBaseCost)}), upgrades and decorations
      (${fmt(CONFIG.habitats.decorationCost)} each), and each island's Keeper. Upkeep comes out of each island's chest, never your purse.`,
    tip: () => 'Meadows charge no upkeep, and upkeep never touches the coins you have banked.',
  },
  {
    key: 'essence', icon: 'essence', emoji: '💠', name: 'Essence',
    line: () => 'Essence fuels fusing: Collect, new species, dailies and Ring wins pay it.',
    get: () => `+${CONFIG.economy.essenceTricklePerCollect} each time you tap Collect
      (${allowanceRefillText('collectEssence')}), +${CONFIG.economy.discoveryEssenceBonus} for each new species,
      +${CONFIG.objectives.dailyRewardEssence} per daily objective and +${CONFIG.battle.rewards.essence} per paid Ring win.`,
    use: () => `Fusions cost essence as well as coins: ${CONFIG.fusion.baseCostEssence} ${ESS} for two freshly hatched monsters,
      less with 🌱 Fertile parents, more for deeper fusions. Trainer lessons
      cost some too.`,
    tip: () => 'New species pay essence back, so keep fusing new mixes. The Shop trades it for coins (table below).',
  },
  {
    key: 'relics', icon: 'relic', emoji: '🏺', name: 'Relics',
    line: () => 'Relics buy permanent unlocks (staff, top Keeper levels): milestones pay them.',
    get: () => `Each milestone in the <b>Objectives</b> tab pays ${CONFIG.objectives.milestoneRelics} ${REL}. The Shop forges one
      from ${fmt(CONFIG.shop.relicCostEssence)} ${ESS}, or sells one for ${whole(CONFIG.shop.relicCostCoins)} ${COIN}
      (${allowanceRefillText('buyRelic')}).`,
    use: () => `Keeper levels 4 and 5 (${CONFIG.economy.keeperCost[4].relics} and ${CONFIG.economy.keeperCost[5].relics} ${REL}), and staff who work for you forever: 🧑‍🌾 Groundskeeper (${CONFIG.shop.groundskeeperCost} ${REL}) and
      🧙 Fusion Ritualist (${CONFIG.shop.fusionRitualistCost} ${REL}). After ${CONFIG.shop.radiantEggUnlockFusions} fusions,
      a ✨ Radiant egg (${CONFIG.shop.radiantEggRelics} ${REL}) hatches ${radiantOddsText()}.`,
    tip: () => `Relics are rare: breaking one only gives ${fmt(CONFIG.shop.essencePerRelic)} ${ESS}. Save them for staff.`,
  },
];

/** A price written out in full ("12,000", never "12.0k"): the exchange prices are read, not glanced at. */
const whole = n => n.toLocaleString('en-US');

/** The radiant egg's odds in words, from radiantEggOdds() (the function that rolls it): "rare 70%, epic 25% or legendary 5%". */
export function radiantOddsText() {
  const parts = radiantEggOdds().odds.map(o => `${o.rarity} ${o.pct}%`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}` : parts.join('');
}

/** Brief 076: every exchange in one table a keeper can read, from CONFIG: what it costs, what you get, its limit. */
export function exchangeTableHtml() {
  const SH = CONFIG.shop;
  const row = (what, give, get, limit) => `<tr><td>${what}</td><td>${give}</td><td>${get}</td><td>${limit}</td></tr>`;
  return `<table class="exchange-table" aria-label="Currency exchange">
    <tr><th>Exchange</th><th>Pay</th><th>Get</th><th>Limit</th></tr>
    ${row(`${COIN} → ${ESS}`, `${whole(SH.essenceCostCoins)} ${COIN}`, `1 ${ESS}`, allowanceRefillText('buyEssence'))}
    ${row(`${ESS} → ${COIN}`, `1 ${ESS}`, `${whole(SH.coinsPerEssence)} ${COIN}`, 'none')}
    ${row(`${ESS} → ${REL}`, `${whole(SH.relicCostEssence)} ${ESS}`, `1 ${REL}`, 'none')}
    ${row(`${REL} → ${ESS}`, `1 ${REL}`, `${whole(SH.essencePerRelic)} ${ESS}`, 'none')}
    ${row(`${COIN} → ${REL}`, `${whole(SH.relicCostCoins)} ${COIN}`, `1 ${REL}`, allowanceRefillText('buyRelic'))}
  </table>
  <div class="dim" style="font-size:.74rem">Every trade back loses value, so trade only what you need.</div>`;
}

/** The "How money works" cards (brief 053), then the exchange table (brief 076). */
export function moneyCardsHtml() {
  return MONEY.map(m => `<div class="money-card" data-money="${m.key}">
      <div class="money-head">${currencyIcon(m.icon)} <b>${m.name}</b></div>
      <p><b>Get it:</b> ${m.get()}</p>
      <p><b>Spend it on:</b> ${m.use()}</p>
      <p class="money-tip">💡 ${m.tip()}</p>
    </div>`).join('') + exchangeTableHtml();
}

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

/** The full guide: short, plain sections, each collapsible. `money` (a currency key) opens it at that
 *  currency's card in "How money works" (brief 053: Cinder's hint links here). */
export function showHelp({ money = null } = {}) {
  const pct = v => Math.round(v * 100) + '%';
  const sec = (title, body, open = false, id = '') =>
    `<details class="guide-sec" ${id ? `id="${id}"` : ''} ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  const m = openModal(`
    <h2 style="margin-top:0">❓ How to play</h2>
    ${sec('🏞️ Earning coins', `
      <p>Creatures living in a habitat earn coins every second. Coins pile up until you tap <b>Collect</b>,
      which also gives you a little ${ESS} essence.</p>
      <p>Creatures in the <b>Reserve pen</b> earn nothing. Move them into a habitat.</p>`, !money)}
    ${sec('💰 How money works', `
      <p>There are three currencies: ${COIN} coins, ${ESS} essence and ${REL} relics. Here is where each comes from and what it's for.</p>
      ${moneyCardsHtml()}`, !!money, 'help-money')}
    ${sec('🏡 Habitats &amp; upkeep', `
      <p><b>Meadows are free.</b> Nothing living in a meadow costs upkeep, so it can never bankrupt you.
      Rare and better creatures only earn ${pct(CONFIG.habitats.sanctuaryExoticRevenueMult)} there.</p>
      <p><b>Element habitats</b> (🔥⛰️❄️🌊🌿) pay much more, but uncommon and better creatures there eat upkeep.
      Upkeep comes out of that island's chest, never your purse: each island shows "earns, eats, nets".</p>
      <p><b>Chests and Keepers.</b> Each island fills a chest at its net rate until it is full. Tap Collect any time, or hire the
      island's Keeper, who banks every coin while the game is open. Away time fills chests only, and a better Keeper brings a bigger chest.</p>
      <p>If you start losing coins, the Keeper's Advisor in the Menagerie tells you which creature is costing you and why.</p>`)}
    ${sec('😊 Happiness', `
      <p>Happy creatures earn more. Put a creature in a habitat that matches its element, add decorations,
      don't overcrowd, add a 🛡️ Guardian, and <b>Tend</b> each island once every 4 hours (+${CONFIG.economy.tend.happiness}).
      Three bands: 😠 Grumpy (under ${CONFIG.economy.bands.grumpyBelow}) earns ×${CONFIG.economy.bands.grumpyMult}, 🙂 Content ×${CONFIG.economy.bands.contentMult},
      😄 Joyful (${CONFIG.economy.bands.joyfulAt}+) ×${CONFIG.economy.bands.joyfulMult}, and a Joyful island's chest holds ${Math.round(CONFIG.economy.bands.joyfulChestBonus * 100)}% more.</p>
      <p>Tap any creature to see exactly what it earns and costs.</p>`)}
    ${sec('🧬 Fusing', `
      <p>Pick two creatures in the <b>Fusion Chamber</b>. They are used up, and one new creature is born.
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
    ${sec('🥊 Sparring Ring', `
      <p>The <b>Ring</b> tab shows a wild rival and its big move first, then you choose who fights. Basic moves fire on
      their own and charge your energy. Tap an action to use it on your next turn; tap it again to cancel.</p>
      <p>Watch for the <b>warning</b>. Your class's <b>counter</b> lights up: tap it in time and it stops the big move and
      leaves the rival exposed for extra damage. Spend spare energy on your other two actions, but keep enough for
      the counter. An element that overcomes the other hits ×${CONFIG.battle.overcomeMult}.</p>
      <p>Want another go at it? After a close call tap <b>Practise the counter</b>: the first warning waits for you.</p>
      <p>Wins pay ${COIN} and ${ESS} while you have a paid win: ${allowanceRefillText('paidWins')}. Losing costs nothing.
      Each rival teaches a fighter one win's XP, so keep meeting new ones: beat a rival and the next is free, or skip one
      (${allowanceRefillText('newRivals')}).
      A creature earns nothing in its habitat while it fights.</p>`)}
    ${CONFIG.ui.sharing ? sec('📤 Sharing', `
      <p>Tap a creature, then 📤 Share, to send it to a friend. Import a friend's creature at the bottom of the Bestiary.</p>`) : ''}
    <div class="row" style="justify-content:flex-end;margin-top:10px">
      <button id="help-close" class="primary">Got it</button>
    </div>`);
  m.querySelector('#help-close').addEventListener('click', closeModal);
  const card = money && m.querySelector(`.money-card[data-money="${money}"]`);
  if (card) {
    card.classList.add('focus');
    card.scrollIntoView({ block: 'center' });
  }
}
export function wireHelpButton() {
  document.getElementById('btn-help')?.addEventListener('click', () => showHelp());
  // Economy v14 (checklist 9): tapping a currency in the top bar says in one line what it's for and how to get it.
  for (const m of MONEY) {
    document.getElementById(`res-${m.key}`)?.addEventListener('click', () => toast(`${currencyIcon(m.icon)} ${m.line()}`, '', { low: true }));
  }
}
