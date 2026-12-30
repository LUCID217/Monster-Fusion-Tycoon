import { CONFIG } from 'config';
import { storeGet, storeSet, saveGame } from 'save';
import { muted, holdMute, onMuteChange } from 'sound';
import { grant } from 'wallet';
import { todayStr } from 'objectives';
import { dayMayTurn, allowanceLeft, useAllowance, refillAllowance } from 'limits';
import { devHost } from 'devflags';
import { portalName, portalSdk, whenPortalSdk, gameplayStart, gameplayStop } from 'portal';
const WEB_SCRIPT = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
export const PLACEMENTS = ['essence'];
let provider = 'none';
let fakeMode = '';
let hooks = { busy: () => true, pause() {}, resume() {}, changed() {} };
let adOpen = false;
let rewardSeq = 0;
let rewardBusy = false;
let breaks = 0;
let shownThisSession = 0;
let started = false;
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
function todayRec() {
  const r = readRec(), today = todayStr();
  if (r.day !== today && dayMayTurn(r.day, today)) { r.day = today; r.used = { essence: 0 }; writeRec(r); }
  return r;
}
export function rewardLeft(placement) {
  const spec = CONFIG.ads.rewarded[placement];
  if (!spec) return 0;
  if (spec.allowance) return allowanceLeft(spec.allowance);
  return Math.max(0, spec.perDay - todayRec().used[placement]);
}
export function adFree() { return false; }
export function adShowing() { return adOpen; }
export function adProvider() { return provider; }
export function adsState() { return { provider, fakeMode, adOpen, breaks, shownThisSession, rec: readRec(), web: { ...web, showAdFn: !!web.showAdFn }, cg: { ...cg } }; }
function pickProvider() {
  if (!CONFIG.ads.enabled) return 'none';
  const portal = portalName();
  if (portal === 'itch') return 'none';
  let host = '', q = '';
  try { const u = new URL(location.href); host = u.hostname; q = u.searchParams.get('ads') || ''; } catch {   }
  if (/^fake(-quick|-nofill|-error)?$/.test(q) && devHost(host) && !portal) { fakeMode = q; return 'fake'; }
  if (portal === 'crazygames') return 'crazygames';
  if (portal) return 'none';
  const W = CONFIG.ads.web;
  if (W.enabled && /^ca-pub-\d{10,20}$/.test(W.client) && /^https?:$/.test(location.protocol)) return 'web';
  return 'none';
}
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
let adKind = null, stopEscape = null;
function beforeAd(kind) {
  if (adOpen) return;
  adOpen = true;
  adKind = kind;
  stopEscape = escapeStuckAd(kind);
  holdMute('ad', true);
  try { hooks.pause(); } catch {   }
  gameplayStop();
}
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
  holdMute('ad', false);
  try { hooks.resume(); } catch {   }
  if (document.visibilityState !== 'hidden') gameplayStart();
}
const changed = () => { try { hooks.changed(); } catch {   } };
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
  if (!grant(placement, CONFIG.ads.rewarded[placement].amount, 'rewarded ad')) return false;
  r.used[placement] += 1;
  writeRec(r);
  saveGame();
  return true;
}
const NO_AD = 'No ad right now. Nothing was spent.';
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
  let timer;
  const ended = run.then(status => {
    clearTimeout(timer);
    if (mine !== rewardSeq) { const paid = status === 'viewed' && payReward(placement); changed(); return paid ? { ok: true } : { ok: false, why: NO_AD }; }
    rewardBusy = false;
    afterAd('reward');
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
export function breakPoint(name) {
  if (provider === 'none' || adFree() || adOpen || rewardBusy) return Promise.resolve(false);
  let busy = true;
  try { busy = hooks.busy(); } catch { busy = true; }
  if (busy || document.visibilityState === 'hidden') return Promise.resolve(false);
  const I = CONFIG.ads.interstitial, quick = fakeMode === 'fake-quick';
  const r = todayRec();
  if (!quick && r.sessions <= I.graceSessions) return Promise.resolve(false);
  let run;
  if (provider === 'crazygames') run = cgRun('midgame');
  else {
    breaks += 1;
    const now = Date.now();
    if (!quick && (breaks < I.everyNthBreak || now - r.lastAt < I.minGapSec * 1000 || shownThisSession >= I.maxPerSession)) return Promise.resolve(false);
    run = provider === 'fake' ? fakeRun(false) : webNext(name);
  }
  let timeout;
  const breakAdUp = () => adOpen && adKind === 'break';
  const ended = run.then(status => {
    clearTimeout(timeout);
    const shown = breakAdUp() || status === 'viewed';
    afterAd('break');
    changed();
    return shown;
  });
  const neverOpened = new Promise(res => { timeout = setTimeout(() => { if (!breakAdUp()) { if (rewardBusy) web.nextOpen = false; else letGo(); res(false); } }, CONFIG.ads.breakTimeoutSec * 1000); });
  return Promise.race([ended, neverOpened]);
}
function letGo() {
  rewardBusy = false;
  if (provider !== 'web') return;
  web.nextOpen = false;
  web.offerOpen = false;
  web.showAdFn = null;
  const p = web.pending; web.pending = null;
  web.lateId = p ? web.offerId : 0;
  web.latePlacement = p ? p.placement : null;
  web.offerId += 1;
  if (p) p.resolve('timeout');
  clearTimeout(web.retryTimer);
  web.retryTimer = setTimeout(webOffer, 1000);
}
function countShown() {
  breaks = 0;
  shownThisSession += 1;
  const r = todayRec(); r.lastAt = Date.now(); writeRec(r);
}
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
    s.onerror = () => { web.blocked = true; web.showAdFn = null; changed(); };
    document.head.appendChild(s);
  } catch { web.blocked = true; return; }
  setTimeout(() => { if (!web.consent && CONFIG.ads.web.test) webAllow(); }, CONFIG.ads.web.consentWaitSec * 1000);
  onMuteChange(() => { if (web.canRequest && !adOpen) try { window.adConfig({ sound: muted() ? 'off' : 'on' }); } catch {   } });
}
function webAllow() {
  if (web.canRequest || web.blocked) return;
  web.canRequest = true;
  try {
    window.adConfig({ preloadAdBreaks: 'on', sound: muted() ? 'off' : 'on', onReady: () => { web.ready = true; webOffer(); } });
  } catch { web.blocked = true; }
}
function webOffer() {
  clearTimeout(web.retryTimer);
  if (!web.ready || web.blocked || web.offerOpen || web.nextOpen || adOpen) return;
  const id = ++web.offerId;
  let watched = false;
  web.offerOpen = true;
  try {
    window.adBreak({
      type: 'reward', name: 'reward',
      beforeAd: () => beforeAd('reward'),
      afterAd: () => {},
      beforeReward: showAdFn => { if (id !== web.offerId) return; web.showAdFn = showAdFn; changed(); },
      adDismissed: () => { if (web.pending && id === web.offerId) web.pending.status = 'dismissed'; },
      adViewed: () => { watched = true; if (web.pending && id === web.offerId) web.pending.status = 'viewed'; },
      adBreakDone: info => {
        if (id !== web.offerId) {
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
          setTimeout(webOffer, 1000);
        },
      });
    } catch { web.nextOpen = false; resolve('none'); }
  });
}
const cg = { ok: false, off: false, adblock: false, waitUntil: 0 };
const CG_OFF = ['adsDisabled', 'adsDisabledBasicLaunch'];
function cgInit() {
  whenPortalSdk().then(async p => {
    if (!p) return;
    await p.ready;
    try {
      if (p.sdk.environment === 'disabled' || !p.sdk.ad || typeof p.sdk.ad.requestAd !== 'function') return;
      try { cg.adblock = !!(await p.sdk.ad.hasAdblock()); } catch { cg.adblock = false; }
      cg.ok = true;
      changed();
    } catch {   }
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
        adError: e => { if (CG_OFF.includes(e?.code)) cg.off = true; resolve('error'); },
      });
    } catch { resolve('error'); }
  });
}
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
