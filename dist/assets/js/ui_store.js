// ============================================================================
// ui_store.js — ⚙️ → Store (brief 096, design sections 3 and 7): the cash items the server lists (five on sale; H3 holds two) with what's in them, the price
// and what they're worth in days of play; the month's spending against the cap; one confirm dialog per purchase with
// the item, the price and the month's total after it. No countdowns, no "best value" badges, no scarcity.
// Logic lives in payments.js; this module only shows and asks. Hidden entirely while payments are off.
// Item art is a PLACEHOLDER (the currency icons) until the store art lands (brief 089's follow-up).
// ============================================================================

import { CONFIG } from 'config';
import { paymentsOn, storeState, refreshStore, buy, daysOfPlay, startPayments } from './payments.js?v=ebe30975';
import { openModal, closeModal, confirmModal, esc, fmt, toast, currencyIcon, renderResources } from 'ui';
import { showAccountModal, menuButton, startAccountsUi } from './ui_account.js?v=0958517f';

const aud = cents => 'A$' + (cents / 100).toFixed(2);

function contentsHtml(c) {
  const parts = [];
  if (c.essence) parts.push(`${currencyIcon('essence', '💠')} ${fmt(c.essence)} essence`);
  if (c.relics) parts.push(`${currencyIcon('relic', '🏺')} ${fmt(c.relics)} relics`);
  return parts.join(' + ');
}
const EXTRA = {
  starter: ' + the "Founder" habitat banner. Once per account, no time limit.',
  'lantern-night': 'Cosmetic only: re-skins one habitat\'s decorations. Also earned free at 60 species in the Dex.',
};

function itemRow(it, st) {
  const days = daysOfPlay(it.contents);
  const owned = it.owned || (it.id === 'lantern-night' && st.entitlements.lanternNight);
  const over = st.spentCents + it.cents > st.capCents;
  const why = owned ? 'Owned' : st.blocked ? 'Paused' : over ? 'Over this month\'s limit' : '';
  return `
    <div class="store-item" data-item="${esc(it.id)}" style="padding:8px;border:1px solid rgba(0,0,0,.15);border-radius:10px;margin:6px 0">
      <div class="row spread" style="gap:8px;align-items:center">
        <b>${esc(it.name)}</b><span>${esc(aud(it.cents))}</span>
      </div>
      <div class="dim" style="font-size:.9rem;margin:4px 0">${contentsHtml(it.contents)}${esc(EXTRA[it.id] || '')}
        ${days ? `<br>Worth about ${esc(String(days))} day${days === 1 ? '' : 's'} of free play.` : ''}</div>
      <div class="row" style="justify-content:flex-end">
        <button class="store-buy primary" data-item="${esc(it.id)}" ${why ? 'disabled' : ''}>${why ? esc(why) : 'Buy ' + esc(aud(it.cents))}</button>
      </div>
    </div>`;
}

/** ⚙️ → Store. */
export async function showStoreModal() {
  const m = openModal(`
    <h2 style="margin-top:0">💎 Store</h2>
    ${CONFIG.payments.mode === 'test' ? '<div id="store-test" class="bad" style="margin-bottom:6px">Test mode: no real money is taken. Use Stripe\'s test cards.</div>' : ''}
    <div id="store-body" class="dim">Checking your purchases…</div>
    <div class="dim" style="font-size:.8rem;margin-top:6px">Item pictures are placeholders.</div>
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button id="store-close">Close</button></div>`);
  m.querySelector('#store-close').addEventListener('click', closeModal);
  const r = await refreshStore();
  const body = m.querySelector('#store-body');
  if (!body.isConnected) return;
  const st = storeState();
  if (r.done === 'signed-out') {
    body.innerHTML = 'Purchases belong to your account, so they are never lost with this browser. Sign in first.<div class="row" style="justify-content:flex-end;margin-top:8px"><button id="store-signin" class="primary">👤 Sign in</button></div>';
    body.querySelector('#store-signin').addEventListener('click', () => { closeModal(); showAccountModal(); });
    return;
  }
  if (r.done === 'held') { body.textContent = 'Choose which save to keep first (👤 Account). Your purchases wait safely on your account until then.'; return; }
  if (r.done !== 'ok') { body.textContent = r.done === 'closed' ? 'The store is closed right now.' : 'You\'re offline. The store opens when you\'re back online.'; return; }
  body.classList.remove('dim');
  body.innerHTML = `
    <div id="store-spent" class="dim" style="margin-bottom:6px">Spent this month: ${esc(aud(st.spentCents))} of your ${esc(aud(st.capCents))} limit.</div>
    ${st.blocked ? '<div class="bad">Purchases are paused on this account while a payment dispute is open.</div>' : ''}
    ${st.items.map(it => itemRow(it, st)).join('')}`;
  body.querySelectorAll('.store-buy').forEach(b => b.addEventListener('click', () => {
    const it = st.items.find(i => i.id === b.dataset.item);
    if (!it) return;
    confirmModal(`Buy <b>${esc(it.name)}</b> for <b>${esc(aud(it.cents))}</b> (GST included)?<br>
      <span class="dim">This month's total after it: ${esc(aud(st.spentCents + it.cents))} of ${esc(aud(st.capCents))}.
      You pay on Stripe's secure page.</span>`, async () => {
      const res = await buy(it.id);
      if (res.ok) { location.href = res.url; return; }
      toast(res.why === 'offline' ? '⚠️ You\'re offline. Try again when you\'re back online.'
        : res.why === 'cap' ? '⚠️ That would go over this month\'s spending limit.'
          : res.why === 'once' ? 'You already have that one.' : '⚠️ The purchase couldn\'t start. Nothing was charged.', 'bad');
    }, 'Go to payment');
  }));
}

/** Boot: show the Store button and start payments (only when switched on). */
export function startStoreUi() {
  if (!paymentsOn()) return;
  menuButton('btn-store', '💎 Store').addEventListener('click', showStoreModal);
  const ret = startPayments((event, detail) => {
    if (event === 'granted') { renderResources(); toast(`💎 Your purchase is in your purse (${fmt(detail)} item${detail === 1 ? '' : 's'}). Thank you!`, 'gold'); }
  });
  if (ret === 'cancelled') toast('Payment cancelled. Nothing was charged.');
  else if (ret === 'done') toast('Thanks! Your purchase arrives as soon as Stripe confirms it.');
}

/** main.js's one entry (accounts on): start accounts, then the store. True when this load is a sign-in return. */
export function startOnline() {
  const signingIn = startAccountsUi();
  startStoreUi();
  return signingIn;
}
