// ============================================================================
// ui_ads.js: the page side of ads (ADR 0020). Loads js/ads.js lazily after first paint (never on itch.io or with
// CONFIG.ads.enabled off), and gives the tabs the reward buttons and the natural-break call. Talks to no provider
// itself: until ads.js is in, every reward button is hidden and every break shows nothing.
// ============================================================================

import { CONFIG } from './config.js';
import { portalName } from './portal.js';
import { renderActiveTab, renderResources, toast, ESS, fmt } from './ui.js';

let api = null;

/** Start ads once the first screen is painted. hooks: busy(), pause(), resume() (main.js). */
export function startAdsSoon(hooks) {
  if (!CONFIG.ads.enabled || portalName() === 'itch') return; // the itch.io copy has no ad code path at all
  if (!/^https?:$/.test(location.protocol)) return;            // a file:// copy (the offline file) can't load modules or ads
  const go = () => import('./ads.js').then(m => {
    api = m;
    m.startAds({ ...hooks, changed: () => { renderResources(); renderActiveTab(); } });
    renderActiveTab();
  }, () => { /* the module didn't load: the game plays on without ads */ });
  // Offline there is no ad to show and the module file may not be there: wait until the phone is back online.
  const soon = () => requestAnimationFrame(() => setTimeout(go, 0));
  if (navigator.onLine === false) window.addEventListener('online', soon, { once: true });
  else soon();
}

export function rewardedReady(placement) { return !!api && api.rewardedReady(placement); }
export function adFree() { return !!api && api.adFree(); }
/** A natural break (a closed Ring result or fusion reveal). Resolves when the game is back. */
export function breakPoint(name) { return api ? api.breakPoint(name) : Promise.resolve(false); }

/** The reward first, then the ad, then how many are left today. */
function rewardText(placement) {
  if (placement === 'rivals') return `${CONFIG.limits.allowances.newRivals.refill} new rivals`;
  return `+${fmt(CONFIG.ads.rewarded[placement].amount)} ${ESS}`;
}

/** A reward button, or '' when no ad can be delivered right now (never a button that does nothing). */
export function adButtonHtml(placement, extraClass = '') {
  if (!rewardedReady(placement)) return '';
  const left = api.rewardLeft(placement);
  const how = adFree() ? 'free with your pass' : 'watch an ad';
  return `<button class="ad-reward ${extraClass}" data-ad="${placement}">${rewardText(placement)} · ${how} <span class="dim">(${left} left${CONFIG.ads.rewarded[placement].allowance ? '' : ' today'})</span></button>`;
}

/** The keeper tapped a reward button (data-ad). */
export function onAdButton(placement) {
  if (!api) return;
  api.showRewarded(placement).then(res => {
    if (res.ok) toast(`${rewardText(placement)}: thanks for watching!`, 'gold');
    else toast(res.why, 'bad');
    renderResources();
    renderActiveTab();
  });
}
