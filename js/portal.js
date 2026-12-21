// ============================================================================
// portal.js — the portal adapter (ship item 8: CrazyGames + itch.io). Tells a games portal when play starts and
// stops. Does nothing at all when no portal SDK is on the page, which is always the case on our own site: the
// CrazyGames SDK script is added only to the portal copy (`node tools/build-single.mjs --portal crazygames`).
// itch.io needs no SDK. Sends no money, ads or IDs; never touches the save. Every SDK call is guarded: a portal
// SDK that throws or is missing a method can never break the game.
// ============================================================================

import { muted, setMuted } from './sound.js';

let ready = null;
let playing = false;

function sdk() {
  try { return window.CrazyGames?.SDK || null; } catch { return null; }
}

function call(name) {
  const s = sdk();
  if (!s) return;
  (ready || Promise.resolve()).then(() => { try { s.game?.[name]?.(); } catch { /* a portal never breaks the game */ } });
}

/** The portal SDK and the promise of its init (ads.js waits on it), or null when there is no SDK. */
export function portalSdk() { return sdk() && ready ? { sdk: sdk(), ready } : null; }

/** The portal this copy was built for ('' on our own site). */
export function portalName() { return document.querySelector('meta[name="mft-portal"]')?.content || ''; }

/** Boot: start the SDK if there is one, and follow the tab's visibility (stop while hidden, start when shown). */
export function initPortal() {
  const s = sdk();
  if (!s) return;
  try { ready = Promise.resolve(s.init?.()).catch(() => {}); } catch { ready = Promise.resolve(); }
  // CrazyGames' own mute (SDK settings.muteAudio) wins over the game's switch while it is on (portal packages,
  // 20 Dec 2026, CrazyGames docs: sdk/game "settings"). When it turns off, the keeper's own choice comes back.
  ready.then(() => {
    let own = null;
    const follow = settings => {
      if (!settings || typeof settings.muteAudio !== 'boolean') return;
      if (settings.muteAudio) { if (own === null) own = muted(); setMuted(true, { device: false }); }
      else if (own !== null) { setMuted(own, { device: false }); own = null; }
    };
    try { follow(s.game?.settings); s.game?.addSettingsChangeListener?.(follow); } catch { /* a portal never breaks the game */ }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') gameplayStop();
    else gameplayStart();
  });
}

/** The keeper is on a playable screen. */
export function gameplayStart() {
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
