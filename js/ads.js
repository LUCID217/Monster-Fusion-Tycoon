// ============================================================================
// ads.js: the only code that talks to an ad provider (ADR 0020; design store-and-ads section 5; Eugene 21 Dec 2026).
// Loaded after first paint by ui_ads.js, never by game logic (fusion.js never sees an ad). Three providers behind one
// small interface (rewardedReady, showRewarded, breakPoint):
//   web         our own site: Google H5 Games Ads (Ad Placement API, adBreak/adConfig). Needs CONFIG.ads.web.client.
//   crazygames  the `--portal crazygames` build: the CrazyGames SDK only (its script is in that page's head).
//   none        itch.io, unknown hosts, switches off, a blocked or failing script: no buttons, no breaks, no errors.
// Plus `fake`, preview only: ?ads=fake on localhost or a deploy preview (the dev kit's host fence) shows a plain
// "Test ad" overlay, so every placement can be tried on a phone. It can never run on the live host or a portal.
// Studio policy: a rewarded ad starts only from the keeper's tap and always pays its fixed reward (never eggs, fusion
// rolls, radiant eggs or relics); interstitials only at natural breaks, paced and capped, none in the first sessions,
// never during the tutorial, a hatch, a fight or a tap. Counters live under CONFIG.ads.storageKey, not in the save.
// ============================================================================

import { CONFIG } from './config.js';
import { storeGet, storeSet, saveGame } from './save.js';
import { muted, holdMute, onMuteChange } from './sound.js';
import { grant } from './wallet.js';
import { todayStr } from './objectives.js';
import { dayMayTurn, allowanceLeft, useAllowance, refillAllowance } from './limits.js';
import { devHost } from './devflags.js';
import { portalName, portalSdk, whenPortalSdk, gameplayStart, gameplayStop } from './portal.js';

const WEB_SCRIPT = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'; // ADR 0020: the one allowed script
export const PLACEMENTS = ['essence'];

let provider = 'none';
let fakeMode = '';         // 'fake', 'fake-quick' (every break shows), 'fake-nofill', 'fake-error'
let hooks = { busy: () => true, pause() {}, resume() {}, changed() {} };
let adOpen = false;        // a full-screen ad is up right now
let rewardSeq = 0;         // which reward request is the newest
let rewardBusy = false;    // a rewarded ad was asked for and hasn't settled (release review M2: one tap, one ad)
let breaks = 0;            // natural breaks since the last interstitial shown (this page load)
let shownThisSession = 0;
let started = false;

// --- Counters (beside the save, never in it) ------------------------------------------------------------------

function readRec() {
  let r = null;
  try { r = JSON.parse(storeGet(CONFIG.ads.storageKey) || 'null'); } catch { r = null; }
  if (!r || typeof r !== 'object' || Array.isArray(r)) r = {};
  const used = r.used && typeof r.used === 'object' ? r.used : {};
  const n = v => (Number.isInteger(v) && v > 0 ? v : 0);
  return { day: typeof r.day === 'string' ? r.day : '', used: { essence: n(used.essence) },
    sessions: n(r.sessions), lastAt: Number.isFinite(r.lastAt) ? r.lastAt : 0 };
}
function writeRec(r) { storeSet(CONFIG.ads.storageKey, JSON.stringify(r)); }
/** Today's record: a new day (the same rule as the dailies: only forward, held while the clock is behind) clears it. */
function todayRec() {
  const r = readRec(), today = todayStr();
  if (r.day !== today && dayMayTurn(r.day, today)) { r.day = today; r.used = { essence: 0 }; writeRec(r); }
  return r;
}

/** Rewarded ads of `placement` the keeper may still watch today (or, for one tied to an allowance, in this window: ADR 0023). */
export function rewardLeft(placement) {
  const spec = CONFIG.ads.rewarded[placement];
  if (!spec) return 0;
  if (spec.allowance) return allowanceLeft(spec.allowance);
  return Math.max(0, spec.perDay - todayRec().used[placement]);
}

/** The ad-free pass hook: true once a keeper has paid to remove ads (no pass exists yet). */
export function adFree() { return false; }

/** True while a full-screen ad is up (main.js keeps the tick stopped). */
export function adShowing() { return adOpen; }

/** Which provider this page uses ('web', 'crazygames', 'fake' or 'none'). */
export function adProvider() { return provider; }

/** For tests and the report: what the module holds right now (read-only copy). */
export function adsState() { return { provider, fakeMode, adOpen, breaks, shownThisSession, rec: readRec(), web: { ...web, showAdFn: !!web.showAdFn }, cg: { ...cg } }; }

// --- Provider choice -----------------------------------------------------------------------------------------

function pickProvider() {
  if (!CONFIG.ads.enabled) return 'none';
  const portal = portalName();
  if (portal === 'itch') return 'none';
  let host = '', q = '';
  try { const u = new URL(location.href); host = u.hostname; q = u.searchParams.get('ads') || ''; } catch { /* no URL */ }
  if (/^fake(-quick|-nofill|-error)?$/.test(q) && devHost(host) && !portal) { fakeMode = q; return 'fake'; }
  if (portal === 'crazygames') return 'crazygames'; // its script may still be on the way: no buttons until cgInit() has it
  if (portal) return 'none';
  const W = CONFIG.ads.web;
  if (W.enabled && /^ca-pub-\d{10,20}$/.test(W.client) && /^https?:$/.test(location.protocol)) return 'web';
  return 'none';
}

/** Boot (once): choose the provider and start it. hooks: busy() (no interstitial now), pause(), resume(), changed(). */
export function startAds(h) {
  if (started) return provider;
  started = true;
  hooks = { ...hooks, ...h };
  provider = pickProvider();
  if (provider === 'none') return provider;
  const r = todayRec(); r.sessions += 1; writeRec(r);
  if (provider === 'web') webInit();
  if (provider === 'crazygames') cgInit();
  return provider;
}

// --- Pause and mute while an ad is up --------------------------------------------------------------------------

// `kind` ('reward' or 'break') says whose ad is up, so a break that reports back late never ends a rewarded ad.
let adKind = null, stopEscape = null;
function beforeAd(kind) {
  if (adOpen) return;
  adOpen = true;
  adKind = kind;
  stopEscape = escapeStuckAd(kind);
  holdMute('ad', true); // the keeper's stored choice is untouched
  try { hooks.pause(); } catch { /* the game never breaks on an ad */ }
  gameplayStop();
}
/**
 * A provider that opens an ad and never says it ended would leave the game paused and muted for good. Once the ad has
 * been up for breakTimeoutSec, a real tap or key that reaches the game's own page means the ad is gone (an ad covers the
 * page or sits in its own frame), so the game comes back. Returns the function that calls this off.
 */
function escapeStuckAd(kind) {
  const back = e => { if (e.isTrusted) { afterAd(kind); letGo(); changed(); } };
  const kinds = ['pointerdown', 'keydown'];
  const timer = setTimeout(() => kinds.forEach(k => document.addEventListener(k, back, true)), CONFIG.ads.breakTimeoutSec * 1000);
  return () => { clearTimeout(timer); kinds.forEach(k => document.removeEventListener(k, back, true)); };
}
function afterAd(kind) {
  if (!adOpen || adKind !== kind) return;
  adOpen = false;
  adKind = null;
  stopEscape();
  holdMute('ad', false); // the keeper's own setting comes back (a portal's mute, if still on, keeps holding)
  try { hooks.resume(); } catch { /* the game never breaks on an ad */ }
  if (document.visibilityState !== 'hidden') gameplayStart();
}
const changed = () => { try { hooks.changed(); } catch { /* the game never breaks on an ad */ } };

// --- Rewarded ads -------------------------------------------------------------------------------------------------

/** True when a tap on `placement`'s button can deliver an ad (and its reward) right now. */
export function rewardedReady(placement) {
  if (rewardBusy || rewardLeft(placement) <= 0 || adOpen) return false;
  if (adFree()) return true;
  if (provider === 'fake') return fakeMode !== 'fake-nofill';
  if (provider === 'web') return !!web.showAdFn && !web.blocked;
  if (provider === 'crazygames') return cg.ok && !cg.off && !cg.adblock && Date.now() >= cg.waitUntil;
  return false;
}

function payReward(placement) {
  const spec = CONFIG.ads.rewarded[placement];
  if (spec.allowance) {
    if (!useAllowance(spec.allowance)) return false;
    refillAllowance(spec.refills);
    saveGame();
    return true;
  }
  const r = todayRec();
  if (r.used[placement] >= CONFIG.ads.rewarded[placement].perDay) return false;
  if (!grant(placement, CONFIG.ads.rewarded[placement].amount, 'rewarded ad')) return false; // a placement is the currency it pays
  r.used[placement] += 1;
  writeRec(r);
  saveGame();
  return true;
}

const NO_AD = 'No ad right now. Nothing was spent.';
/**
 * The keeper tapped `placement`'s button. Resolves { ok: true } once the ad was watched to the end and the reward
 * paid (exactly once), or { ok: false, why } when it was closed early, failed or wasn't there (nothing paid or spent).
 */
export function showRewarded(placement) {
  if (!CONFIG.ads.rewarded[placement] || !rewardedReady(placement)) return Promise.resolve({ ok: false, why: NO_AD });
  if (adFree()) return Promise.resolve(payReward(placement) ? { ok: true } : { ok: false, why: NO_AD });
  let run;
  if (provider === 'fake') run = fakeRun(true);
  else if (provider === 'web') run = webReward(placement);
  else if (provider === 'crazygames') run = cgRun('rewarded');
  else return Promise.resolve({ ok: false, why: NO_AD });
  rewardBusy = true;
  const mine = ++rewardSeq;
  changed();
  // Exactly like a break: one that never opens lets go after breakTimeoutSec; one on screen is waited for. However late
  // the provider reports back, its ad ends here and a watched ad still pays (once, within the daily limit).
  let timer;
  const ended = run.then(status => {
    clearTimeout(timer);
    // Timed out long ago and a newer reward ad is up: this one still pays if it was watched, and touches nothing else.
    if (mine !== rewardSeq) { const paid = status === 'viewed' && payReward(placement); changed(); return paid ? { ok: true } : { ok: false, why: NO_AD }; }
    rewardBusy = false;
    afterAd('reward'); // whatever the provider said, the game is back
    let res;
    if (status === 'viewed') res = payReward(placement) ? { ok: true } : { ok: false, why: NO_AD };
    else if (status === 'dismissed') res = { ok: false, why: 'The ad was closed early, so no reward this time. Nothing was spent.' };
    else {
      if (provider === 'crazygames') cg.waitUntil = Date.now() + CONFIG.ads.crazygames.noFillWaitSec * 1000;
      res = { ok: false, why: NO_AD };
    }
    changed();
    return res;
  });
  const neverOpened = new Promise(res => { timer = setTimeout(() => {
    if (adOpen && adKind === 'reward') return;
    letGo(); changed();
    res({ ok: false, why: NO_AD });
  }, CONFIG.ads.breakTimeoutSec * 1000); });
  return Promise.race([ended, neverOpened]);
}

// --- Interstitials at natural breaks ------------------------------------------------------------------------------

/**
 * A natural break happened (`name`: 'ring' after a Ring result is closed, 'fusion' after a fusion reveal is closed).
 * Shows an interstitial only if every rule allows it; resolves when the game is back (true if an ad showed).
 */
export function breakPoint(name) {
  if (provider === 'none' || adFree() || adOpen || rewardBusy) return Promise.resolve(false);
  let busy = true;
  try { busy = hooks.busy(); } catch { busy = true; }
  if (busy || document.visibilityState === 'hidden') return Promise.resolve(false);
  const I = CONFIG.ads.interstitial, quick = fakeMode === 'fake-quick';
  const r = todayRec();
  if (!quick && r.sessions <= I.graceSessions) return Promise.resolve(false);
  let run;
  if (provider === 'crazygames') run = cgRun('midgame'); // CrazyGames paces midgame ads itself: ask at every break
  else {
    breaks += 1;
    const now = Date.now();
    if (!quick && (breaks < I.everyNthBreak || now - r.lastAt < I.minGapSec * 1000 || shownThisSession >= I.maxPerSession)) return Promise.resolve(false);
    run = provider === 'fake' ? fakeRun(false) : webNext(name);
  }
  let timeout;
  const breakAdUp = () => adOpen && adKind === 'break';
  // However late the provider reports back, its ad ends here: one that only opens after the wait below still pauses the
  // game and gives it back.
  const ended = run.then(status => {
    clearTimeout(timeout);
    const shown = breakAdUp() || status === 'viewed';
    afterAd('break');
    changed();
    return shown;
  });
  // A provider that never opens an ad lets go after breakTimeoutSec. An ad on screen is waited for, however long it is:
  // the game never comes back underneath it.
  const neverOpened = new Promise(res => { timeout = setTimeout(() => { if (!breakAdUp()) { if (rewardBusy) web.nextOpen = false; else letGo(); res(false); } }, CONFIG.ads.breakTimeoutSec * 1000); });
  return Promise.race([ended, neverOpened]);
}

/** A request nobody answered is let go (release review L1, L3): the reward buttons and breaks work again, and the web
 *  provider forgets the stuck request and asks for a new offer. */
function letGo() {
  rewardBusy = false;
  if (provider !== 'web') return;
  web.nextOpen = false;
  web.offerOpen = false;
  web.showAdFn = null;
  const p = web.pending; web.pending = null;
  web.lateId = p ? web.offerId : 0; // the reward somebody asked for: if its ad opens after all and is watched, it still pays
  web.latePlacement = p ? p.placement : null;
  web.offerId += 1; // otherwise a late answer to the stuck request is ignored
  if (p) p.resolve('timeout');
  clearTimeout(web.retryTimer);
  web.retryTimer = setTimeout(webOffer, 1000);
}

/** An interstitial actually started: it counts toward the pacing (across reloads for the gap). */
function countShown() {
  breaks = 0;
  shownThisSession += 1;
  const r = todayRec(); r.lastAt = Date.now(); writeRec(r);
}

// --- web: Google H5 Games Ads ------------------------------------------------------------------------------------
// Consent (as Orbit Rush, brief 021/023): Google's own consent message (AdSense > Privacy & messaging) loads with the
// script and asks where the law needs it; nothing is configured or requested until it reports CONSENT_DATA_READY.
// With no consent message after consentWaitSec, test mode goes on (Google's test ads) and live mode requests nothing.

const web = { loading: false, canRequest: false, ready: false, blocked: false, consent: false, showAdFn: null,
  offerId: 0, offerOpen: false, retry: 0, retryTimer: 0, nextOpen: false, pending: null, lateId: 0, latePlacement: null };

function webInit() {
  if (web.loading) return;
  web.loading = true;
  try {
    window.adsbygoogle = window.adsbygoogle || [];
    window.adBreak = window.adConfig = function (o) { window.adsbygoogle.push(o); };
    const fc = window.googlefc = window.googlefc || {};
    fc.callbackQueue = fc.callbackQueue || [];
    fc.callbackQueue.push({ CONSENT_DATA_READY: () => { web.consent = true; webAllow(); } });
    const s = document.createElement('script');
    s.async = true;
    s.src = `${WEB_SCRIPT}?client=${encodeURIComponent(CONFIG.ads.web.client)}`;
    s.crossOrigin = 'anonymous';
    s.setAttribute('data-ad-client', CONFIG.ads.web.client);
    s.setAttribute('data-ad-frequency-hint', `${CONFIG.ads.interstitial.minGapSec}s`);
    if (CONFIG.ads.web.test) s.setAttribute('data-adbreak-test', 'on');
    s.onerror = () => { web.blocked = true; web.showAdFn = null; changed(); }; // blocked or offline: play on, no ads
    document.head.appendChild(s);
  } catch { web.blocked = true; return; }
  setTimeout(() => { if (!web.consent && CONFIG.ads.web.test) webAllow(); }, CONFIG.ads.web.consentWaitSec * 1000);
  onMuteChange(() => { if (web.canRequest && !adOpen) try { window.adConfig({ sound: muted() ? 'off' : 'on' }); } catch { /* ignore */ } });
}

function webAllow() {
  if (web.canRequest || web.blocked) return;
  web.canRequest = true;
  try {
    window.adConfig({ preloadAdBreaks: 'on', sound: muted() ? 'off' : 'on', onReady: () => { web.ready = true; webOffer(); } });
  } catch { web.blocked = true; }
}

/** Ask Google for a reward offer; the buttons show only once beforeReward says one is there. */
function webOffer() {
  clearTimeout(web.retryTimer);
  if (!web.ready || web.blocked || web.offerOpen || web.nextOpen || adOpen) return;
  const id = ++web.offerId;
  let watched = false; // this offer's own ad, whenever it answers
  web.offerOpen = true;
  try {
    window.adBreak({
      type: 'reward', name: 'reward',
      beforeAd: () => beforeAd('reward'),
      afterAd: () => {},  // the game comes back once the outcome is settled (showRewarded)
      beforeReward: showAdFn => { if (id !== web.offerId) return; web.showAdFn = showAdFn; changed(); },
      adDismissed: () => { if (web.pending && id === web.offerId) web.pending.status = 'dismissed'; },
      adViewed: () => { watched = true; if (web.pending && id === web.offerId) web.pending.status = 'viewed'; }, // the only "watched it" a web reward trusts
      adBreakDone: info => {
        if (id !== web.offerId) { // let go long ago: its ad ends here, and pays once if it was watched
          afterAd('reward');
          if (watched && id === web.lateId) { web.lateId = 0; payReward(web.latePlacement); changed(); }
          return;
        }
        web.offerOpen = false;
        web.showAdFn = null;
        const p = web.pending; web.pending = null;
        if (p) p.resolve(p.status || 'error');
        const st = info && info.breakStatus;
        if (st === 'viewed' || st === 'dismissed' || st === 'ignored') web.retry = 0;
        const waits = CONFIG.ads.web.retrySec;
        const wait = st === 'viewed' || st === 'dismissed' || st === 'ignored' ? 1 : waits[Math.min(web.retry++, waits.length - 1)];
        web.retryTimer = setTimeout(webOffer, wait * 1000);
        changed();
      },
    });
  } catch { web.offerOpen = false; web.blocked = true; }
}

function webReward(placement) {
  const show = web.showAdFn;
  web.showAdFn = null;
  return new Promise(resolve => {
    web.pending = { resolve, placement, status: null };
    try { show(); } catch { web.pending = null; resolve('error'); }
  });
}

function webNext(name) {
  if (!web.ready || web.blocked) return Promise.resolve('none');
  web.nextOpen = true;
  return new Promise(resolve => {
    try {
      window.adBreak({
        type: 'next', name: `${name}-break`,
        beforeAd: () => { beforeAd('break'); countShown(); },
        afterAd: () => {},
        adBreakDone: info => {
          web.nextOpen = false;
          resolve(info && info.breakStatus === 'viewed' ? 'viewed' : 'none');
          setTimeout(webOffer, 1000); // the reward offer this break replaced ('ignored') is asked for again
        },
      });
    } catch { web.nextOpen = false; resolve('none'); }
  });
}

// --- crazygames: the CrazyGames SDK v3 ------------------------------------------------------------------------------

// off: the SDK said ads are disabled for this session (Basic Launch, Kids mode): no more requests, no reward buttons.
// The SDK has no way to ask beforehand (docs checked 22 Dec 2026): the first refused request, midgame or rewarded, tells us.
const cg = { ok: false, off: false, adblock: false, waitUntil: 0 };
const CG_OFF = ['adsDisabled', 'adsDisabledBasicLaunch']; // the second is the code's former name

function cgInit() {
  whenPortalSdk().then(async p => {
    if (!p) return; // no SDK: the game plays on without ads
    await p.ready;
    try {
      if (p.sdk.environment === 'disabled' || !p.sdk.ad || typeof p.sdk.ad.requestAd !== 'function') return;
      try { cg.adblock = !!(await p.sdk.ad.hasAdblock()); } catch { cg.adblock = false; }
      cg.ok = true;
      changed();
    } catch { /* a portal never breaks the game */ }
  });
}

function cgRun(type) {
  const p = portalSdk();
  if (!p || !cg.ok || cg.off) return Promise.resolve('error');
  return new Promise(resolve => {
    try {
      p.sdk.ad.requestAd(type, {
        adStarted: () => { beforeAd(type === 'midgame' ? 'break' : 'reward'); if (type === 'midgame') countShown(); },
        adFinished: () => resolve('viewed'),
        adError: e => { if (CG_OFF.includes(e?.code)) cg.off = true; resolve('error'); }, // also no fill: nothing paid, nothing spent
      });
    } catch { resolve('error'); }
  });
}

// --- fake: the preview-only test ad -------------------------------------------------------------------------------

function fakeRun(rewarded) {
  if (fakeMode === 'fake-error' || (rewarded && fakeMode === 'fake-nofill')) return Promise.resolve('error');
  return new Promise(resolve => {
    beforeAd(rewarded ? 'reward' : 'break');
    if (!rewarded) countShown();
    const secs = CONFIG.ads.fakeSeconds;
    const ov = document.createElement('div');
    ov.id = 'ad-fake';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Test ad');
    ov.innerHTML = `<div class="adf-box"><div class="adf-title">Test ad</div>
      <div class="adf-sub">${rewarded ? 'Rewarded' : 'Break'}: not a real ad. Ends in <b id="ad-fake-left">${secs}</b> s.</div>
      <button id="ad-fake-close" class="primary">Close ✕</button></div>`;
    document.body.appendChild(ov);
    let left = secs, done = false;
    const tick = setInterval(() => { left -= 1; const n = ov.querySelector('#ad-fake-left'); if (n) n.textContent = String(Math.max(0, left)); }, 1000);
    const end = status => {
      if (done) return;
      done = true;
      clearInterval(tick); clearTimeout(timer);
      ov.remove();
      resolve(status);
    };
    const timer = setTimeout(() => end('viewed'), secs * 1000);
    ov.querySelector('#ad-fake-close').addEventListener('click', e => { e.stopPropagation(); end('dismissed'); });
  });
}
