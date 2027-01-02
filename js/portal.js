// ============================================================================
// portal.js — the portal adapter (ship item 8: CrazyGames + itch.io). Tells a games portal when play starts and
// stops. Does nothing at all when no portal SDK is on the page, which is always the case on our own site: the
// CrazyGames SDK script is added only to the portal copy (`node tools/build-single.mjs --portal crazygames`).
// itch.io needs no SDK. Sends no money, ads or IDs; never touches the save. Every SDK call is guarded: a portal
// SDK that throws or is missing a method can never break the game.
// ============================================================================

import { holdMute } from './sound.js';

let ready = null;
let attached = false;
let arrive;
const arrived = new Promise(res => { arrive = res; });
const SDK_WAIT_MS = 60000; // an SDK script that hasn't answered by then is ignored for this page load
let playing = false;
let inHand = false; // the title screen has gone: only then may showing the tab report play (ASTRA-011)

function sdk() {
  try { return window.CrazyGames?.SDK || null; } catch { return null; }
}

function call(name) {
  const s = sdk();
  if (!s || !attached) return; // not attached yet: attachSdk() sends the state
  (ready || Promise.resolve()).then(() => { try { s.game?.[name]?.(); } catch { /* a portal never breaks the game */ } });
}

/** The portal SDK and the promise of its init (ads.js waits on it), or null when there is no SDK. */
export function portalSdk() { return sdk() && ready ? { sdk: sdk(), ready } : null; }

/** Resolves with portalSdk() once the SDK script is in (it loads beside the game, so it can be late); null if it never comes. */
export function whenPortalSdk() { return arrived; }

/** The portal this copy was built for ('' on our own site). */
export function portalName() { return document.querySelector('meta[name="mft-portal"]')?.content || ''; }

/** Boot: start the SDK if there is one, and follow the tab's visibility (stop while hidden, start when shown). */
export function initPortal() {
  // The SDK tag is async (22 Dec 2026): a slow or hanging portal script never holds up the first screen. If it isn't
  // in yet, wait for it beside the game; attachSdk() then reports the state the game is in by that time.
  const tag = document.querySelector('script[data-portal-sdk]');
  if (sdk()) attachSdk();
  else if (tag) {
    const onLoad = () => { clearTimeout(timer); attachSdk(); };
    const giveUp = () => { clearTimeout(timer); tag.removeEventListener('load', onLoad); arrive(null); };
    const timer = setTimeout(giveUp, SDK_WAIT_MS);
    tag.addEventListener('load', onLoad, { once: true });
    tag.addEventListener('error', giveUp, { once: true });
  } else { arrive(null); return; }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') gameplayStop();
    else if (inHand) gameplayStart();
  });
}

/** The SDK is on the page: start it, follow its mute, and tell it if play has already begun. */
function attachSdk() {
  const s = sdk();
  if (!s) { arrive(null); return; }
  if (attached) return;
  attached = true;
  try { ready = Promise.resolve(s.init?.()).catch(() => {}); } catch { ready = Promise.resolve(); }
  // CrazyGames' own mute (SDK settings.muteAudio) wins over the game's switch while it is on (portal packages,
  // 20 Dec 2026, CrazyGames docs: sdk/game "settings"). When it turns off, the keeper's own choice comes back.
  ready.then(() => {
    const follow = settings => {
      if (!settings || typeof settings.muteAudio !== 'boolean') return;
      holdMute('portal', settings.muteAudio); // the keeper's own choice comes back by itself when it turns off
    };
    try { follow(s.game?.settings); s.game?.addSettingsChangeListener?.(follow); } catch { /* a portal never breaks the game */ }
  });
  if (playing) call('gameplayStart'); // it came late: play started before it was here
  arrive(portalSdk());
}

/** The game is in the keeper's hands (the title screen has gone). In a hidden tab, play starts when the tab is shown. */
export function enterPlay() {
  inHand = true; // even in a hidden tab
  if (document.visibilityState !== 'hidden') gameplayStart();
}

/** The keeper is on a playable screen. */
export function gameplayStart() {
  inHand = true;
  if (playing) return;
  playing = true;
  call('gameplayStart');
}

/** Play paused (tab hidden). */
export function gameplayStop() {
  if (!playing) return;
  playing = false;
  call('gameplayStop');
}
