// ============================================================================
// main.js — bootstrap + game loop.
// Order matters: load save → ensure starter content → wire UI shell →
// import tab modules (they self-register) → start the tick.
// ============================================================================

import { CONFIG, ART_ALLOW_PROVISIONAL } from './config.js';
import { S, FIRST_RUN_BASE, firstRunWaiting } from './state.js';
import {
  loadGame, saveGame, wipeSave, storageOk, savingOffReason, savedBackupKey, lockedSaveText, discardLockedSave,
  onSavingSwitchedOff, watchOtherTabs, otherTabSaved, markReloadForOtherTab, takeReloadedForOtherTab, takeTransferDone, storedSaveText,
} from './save.js';
import { showExportModal, showImportModal, showRestoreModal, sayTransferDone, handleImportHash, askOldHome } from './ui_transfer.js';
import { makeBaseCreature, speciesSignature } from './creature.js';
import { ensureStarterHabitat, applyOfflineProgress, placeCreature, holdChestsForTap } from './economy.js';
import { setAwayReport } from './ui_menagerie.js';
import { noteClock, awaySecondsSince } from './limits.js';
import { tryResolveFusion, registerDiscovery } from './fusion.js';
import {
  applyLook, wireTabs, wireModal, switchTab, renderActiveTab, renderResources, toast, fmt, confirmModal, mountCurrencyIcons, downloadText, copyText, warmSoon, warmedPictures,
  setBusyScreen, showHeldToast,
} from './ui.js';

// Tab modules self-register with the ui.js registry on import.
import './ui_menagerie.js';
import { onFusionResolved } from './ui_den.js';
import './ui_shop.js';
import './ui_collection.js';
import { updateBadge } from './ui_objectives.js';
import { handleShareHash } from './ui_share.js';
import { wireHelpButton } from './ui_help.js';
import { checkMoneyHints, resetMoneyHints } from './ui_money.js';
import { checkTrainerHint } from './ui_trainers.js'; // trainers brief: Cinder's one-time trainer hint
import { startTutorial, replayTutorial, tutorialRunning, startRingTour } from './ui_tutorial.js';
import './ui_lineage.js'; // registers the 🌳 lineage opener into ui.js
import './ui_card.js';    // registers the showcase card into ui.js (briefs 047, 090)
import './ui_battle.js';  // the Sparring Ring tab (brief 006)
import { activeSpar, abandonSpar } from './sparring.js';
import { initDevKit, tickEconomy } from './devkit.js';
import { wireMode } from './mode.js'; // Golden Dusk and Night mode
import { wireMusic, readyMusic, setMusicScene } from './music.js';   // the soundtrack and the menu sounds
import { warmScreens } from './warm.js';
import { openStart, startShown } from './ui_start.js'; // the title screen
import { wireMute } from './sound.js';      // ship item 8: the mute switch on every screen
import { startBackdrop } from './live_scene.js';
import { startEtsao } from './etsao.js';  // ETSAO core: frame-time tiers, idle capping
import { initPortal, enterPlay, portalName } from './portal.js'; // portal adapter: does nothing without a portal SDK // brief 027: only shows with ?dev=1 in a DEV_KIT_BUILD
import { startAdsSoon } from './ui_ads.js'; // ADR 0020: ads load after first paint; js/ads.js is the only provider code
import { isHatchOpen } from './ui_hatch.js';
import { revealPhase } from './ui_fusion_reveal.js';
import { celebrateGoal } from './ui_goal.js';
import { startIcons } from './ui_icons.js'; // UI finishing pass: every emoji drawn as a journal icon

startIcons();

// Brief 035: what the keeper is told when saving is switched off for this session.
const SAVING_OFF_TEXT = {
  newer: '⚠️ Your save belongs to a newer version of the game. It is safe and untouched, ' +
    'but this page can\'t use it, so nothing you do here will be saved. Reload or update the game to get it back.',
  // Brief 036: this one comes back on every reload, so it says how out: Start over downloads the save first.
  'backup-failed': '⚠️ Your save couldn\'t be read and there was no room to back it up. It is kept untouched, ' +
    'and nothing you do here will be saved. To play with saving on, use ⚙️ → 🗑️ Start over: ' +
    'it downloads your old save as a file first, then asks before deleting it.',
};

// --- New-game setup ----------------------------------------------------------

function setupFreshGame() {
  ensureStarterHabitat();
  // Three starters: two sharing a habitat, one in reserve — teaches placement.
  const starters = [
    // Starters are always common: commons bill no upkeep anywhere, so the
    // one left in reserve can't start a slow coin bleed (with Brutes at
    // ×1.6 upkeep, an uncommon reserve starter would).
    makeBaseCreature({ element: 'ember', rarity: 'common' }),
    makeBaseCreature({ element: 'grove', rarity: 'common' }),
    makeBaseCreature({ element: 'tide', rarity: 'common' }),
  ];
  const homeId = S.habitatOrder[0];
  for (const c of starters) {
    S.creatures[c.id] = c;
    registerDiscovery(c);
  }
  placeCreature(starters[0], homeId);
  placeCreature(starters[1], homeId);
  // starters[2] stays in reserve on purpose.
  // ADR 0028: a new game opens on a fusion. Only a game made here is marked, so every save from before keeps its own tour.
  if (!S.tutorial.done) S.tutorial.step = FIRST_RUN_BASE;
}

/**
 * Brief 036 E2: Start over while saving is off because the save couldn't be read or backed up
 * (never for a newer-version save, which stays put until the keeper reloads or updates). The protected save is downloaded first, exactly
 * as stored; only a confirm deletes it (the only copy in this browser) and turns saving back on.
 * Cancel changes nothing.
 */
function wipeWhileSavingOff(startOver) {
  const raw = lockedSaveText();
  if (raw === null) { toast('⚠️ The save couldn\'t be read from this browser, so nothing was deleted.', 'bad'); return; }
  downloadText(`mft-save-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, raw);
  // Report 051 E1: the page can't see whether the download was saved, so it never says it was; a copy is the second way out.
  const m = confirmModal('A download of your save was started. <b>Check you have the file before confirming</b>, ' +
    'or copy the save text and keep it somewhere safe. Deleting it removes the <b>only copy in this browser</b>. ' +
    'Delete it and start a fresh game with saving on?' +
    '<div style="margin-top:10px"><button id="cfm-copy">📋 Copy save text</button></div><div id="cfm-copy-out"></div>', () => {
    // Report 051 E2: only the text that was offered may be deleted; another tab may have written since.
    if (lockedSaveText() !== raw) {
      toast('⚠️ Your save changed since it was downloaded (another tab?), so nothing was deleted and saving is still off. ' +
        'Reload, then try again.', 'bad');
      return;
    }
    if (!discardLockedSave(raw)) { toast('⚠️ The save couldn\'t be deleted. Nothing changed and saving is still off.', 'bad'); return; }
    const btn = document.getElementById('btn-save');
    btn.textContent = '💾 Save now';
    btn.title = '';
    startOver();
  }, '🗑️ Delete and start fresh');
  m.querySelector('#cfm-copy').addEventListener('click', async () => {
    const out = m.querySelector('#cfm-copy-out');
    if (await copyText(raw)) { out.textContent = '📋 Save text copied. Paste it somewhere safe before confirming.'; return; }
    // The clipboard refused: show the text to copy by hand, never claim it was copied.
    out.innerHTML = '<div class="dim" style="margin:8px 0 4px">Copying isn\'t allowed here. Select all the text below and copy it yourself:</div>' +
      '<textarea id="cfm-text" readonly rows="4" style="width:100%;box-sizing:border-box;font-size:.7rem"></textarea>';
    const t = out.querySelector('#cfm-text');
    t.value = raw;
    t.focus();
    t.select();
  });
}

/** Brief 035: tell the keeper saving is off (button label and a message). Also called when a newer version stores
 *  a save while this page is open (report 067 F6). */
function showSavingOff() {
  const btn = document.getElementById('btn-save');
  btn.textContent = '⚠️ Saving off';
  btn.title = 'Saving is off to keep your save safe';
  toast(SAVING_OFF_TEXT[savingOffReason()], 'bad');
}
onSavingSwitchedOff(showSavingOff);

// --- Boot --------------------------------------------------------------------

function boot() {
  applyLook(); // brief 091: faux 3D menus on or off (CONFIG.ui.faux3d)
  const newHere = storedSaveText() === null;
  const offlineSec = loadGame(); // 0 when the clock was moved back past the save's maxSeen (brief 076)
  const transferDone = takeTransferDone(); // brief 082: this load follows an import or a restore
  noteClock();
  // A fight can't survive a reload: walk away from it (no reward, no penalty)
  // so the fighter earns again, offline time included.
  abandonSpar();
  const isFresh = Object.keys(S.creatures).length === 0 && S.counters.fusions === 0;

  ensureStarterHabitat();
  if (isFresh) setupFreshGame();

  // Brief 025: a test build that may draw unreviewed (provisional) art says so on screen.
  if (ART_ALLOW_PROVISIONAL && !document.getElementById('test-art-badge')) {
    const badge = document.createElement('div');
    badge.id = 'test-art-badge';
    badge.textContent = 'TEST ART';
    badge.title = 'Test build: some creature art is provisional (not reviewed yet)';
    document.body.appendChild(badge);
  }

  wireMode();
  wireTabs();
  wireModal();

  // Settings menu (⚙️): How to play, Save, Start over.
  const menu = document.getElementById('menu');
  const menuBtn = document.getElementById('btn-menu');
  const setMenu = open => { menu.classList.toggle('hidden', !open); menuBtn.setAttribute('aria-expanded', String(open)); };
  menuBtn.addEventListener('click', e => { e.stopPropagation(); setMenu(menu.classList.contains('hidden')); });
  menu.addEventListener('click', () => setMenu(false));
  document.addEventListener('click', e => { if (!menu.contains(e.target) && e.target !== menuBtn) setMenu(false); });

  // Menu actions.
  document.getElementById('btn-save').addEventListener('click', () => {
    const wasOff = savingOffReason();
    const ok = saveGame(); // once: calling it twice wrote the save twice per click
    const off = savingOffReason();
    if (!wasOff && off) return; // report 067 F6: saving just switched off, and showSavingOff() has said so
    toast(ok ? '💾 Saved.' : off ? SAVING_OFF_TEXT[off] : '⚠️ Save unavailable in this browser.', ok ? '' : 'bad');
  });
  const startOver = () => {
    resetMoneyHints(); // the new game's purse is not a gain
    setupFreshGame();
    saveGame();
    renderResources();
    switchTab('menagerie');
    toast('Fresh start. Welcome back, keeper. 🌱');
    if (!tutorialRunning()) startTutorial(); // a fresh save meets Cinder again
  };
  document.getElementById('btn-wipe').addEventListener('click', () => {
    // A save from a newer version is never deleted here: the newer game can still use it (Eugene, after brief 036).
    if (savingOffReason() === 'newer') { toast(SAVING_OFF_TEXT.newer, 'bad'); return; }
    if (savingOffReason()) { wipeWhileSavingOff(startOver); return; }
    confirmModal('Wipe your save and start over? This cannot be undone.', () => {
      if (!wipeSave()) return; // report 067 F6: a newer save was stored meanwhile; showSavingOff() has said so
      startOver();
    }, '🗑️ Wipe save');
  });
  // Brief 082: save transfer (export, import, restore from backup; ADR 0014).
  document.getElementById('btn-export').addEventListener('click', () => { showExportModal(); });
  document.getElementById('btn-import').addEventListener('click', () => { showImportModal(); });
  document.getElementById('btn-restore').addEventListener('click', showRestoreModal);
  document.getElementById('btn-ring-tour').addEventListener('click', () => {
    if (!tutorialRunning()) startRingTour(); // also walks the keeper to the Ring tab
  });
  document.getElementById('btn-tutorial').addEventListener('click', () => {
    if (!tutorialRunning()) { switchTab('menagerie'); replayTutorial(); }
  });

  // Offline progress (economy v14): away time fills each island's chest, up to one chest each; the Menagerie shows
  // a "While you were away" panel with the cap stated until the keeper closes it.
  if (offlineSec > CONFIG.economy.offlineMinSeconds) {
    const rep = applyOfflineProgress(offlineSec);
    if (rep && rep.earned >= 1) setAwayReport(rep);
  }
  holdChestsForTap(); // report 126 E2: what the chests hold now (away time included) waits for the keeper's tap

  wireHelpButton();

  // Sandboxed viewers / private mode can't persist — play works, saving won't.
  // Say so loudly instead of losing progress silently.
  // The words wait for the title screen to go: a toast under it was over before anyone could read it (review 23 Dec M1).
  if (!storageOk()) {
    document.getElementById('btn-save').textContent = '⚠️ Saving unavailable';
    document.getElementById('btn-save').title = 'Saving unavailable here';
  }
  const saySaveNews = () => {
    if (!storageOk()) {
      toast('⚠️ This viewer can\'t save progress. The game is fully playable, ' +
        'but download the file and open it in a browser to keep your menagerie.', 'bad');
    } else if (savingOffReason()) {
      // Brief 035: the save here can't be used by this page, so it is kept untouched and nothing saves.
      showSavingOff();
    } else if (transferDone) {
      sayTransferDone(transferDone);
    } else if (savedBackupKey()) {
      toast('⚠️ Your old save couldn\'t be read, so a fresh game has started. ' +
        'A copy of the old save is kept safely in this browser.', 'bad');
    }
  };

  mountCurrencyIcons();
  wireMute();
  wireMusic();
  initDevKit();
  registerOfflineCache();
  renderResources();
  switchTab(firstRunWaiting() ? 'den' : 'menagerie'); // ADR 0028: a new game's first screen, ready under the title
  if (firstRunWaiting()) setMusicScene('theme'); // the title's tap starts the theme, and it carries through the first fusion
  startLoop();
  warmSoon(); // brief 041: decode the keeper's pictures at idle, so a first visit to a screen shows no loading shape
  if (!takeReloadedForOtherTab()) saveGame();
  else saveOnceInUse(); // brief 072, review 096 F2: a reload for another tab's save writes back only once in use
  handleShareHash(); // a #c=… share URL opens the import viewer
  // ADR 0027: a save from the old address is loaded without asking while nobody has played here.
  const untouched = () => S.counters.fusions === 0 && (newHere || !S.tutorial?.done);
  const importing = handleImportHash(untouched); // brief 085: a #import=… save code from the old address
  // First visit (or a tour left half-way): Cinder walks the keeper through every core action (not over an import or a sign-in).
  // The tour waits for the title screen: it filters taps, so it must not run underneath (23 Dec 2026).
  let enter; const entered = new Promise(r => { enter = r; });
  const tour = async signIn => { await entered; if (!location.hash && !(await importing) && !signIn && !S.tutorial.done) startTutorial(); };
  // A portal copy never shows the Store or sign-in (portal rules: no outside payments; portal packages 20 Dec 2026).
  if (CONFIG.accounts.enabled && !portalName()) import('./ui_store.js').then(m => tour(m.startOnline()), () => tour(false));
  else tour(false);
  startEtsao();
  startBackdrop();
  initPortal();
  readyMusic();
  warmScreens(); // every screen's painting, eggs and sprites, from the title screen on
  openStart(() => { enter(); saySaveNews(); enterPlay(); }); // the game is in the player's hands
  askOldHome({ untouched, whenFree: () => new Promise(r => { const t = setInterval(() => { if (!keeperBusy()) { clearInterval(t); r(); } }, 1000); }) });
  startAdsSoon({ busy: keeperBusy, pause: pauseForAd, resume: resumeAfterAd });
}

/** No interstitial (ADR 0020), hint or low-priority toast now: the tutorial (or a keeper who hasn't finished it), a
 *  fight, a hatch, a fusion's helix or reveal, or any window open (a fight's result is one). */
function keeperBusy() {
  const modalOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
  return startShown() || tutorialRunning() || !(S.tutorial && S.tutorial.done) || !!activeSpar() || isHatchOpen() || revealPhase() !== null || modalOpen;
}
/** While an ad is up the game is paused: the tick stops and the time isn't counted (no away report for an ad). */
setBusyScreen(keeperBusy);
let adPaused = false, adUp = false;
function pauseForAd() {
  adUp = true;
  if (loopId === null) return;
  clearInterval(loopId); loopId = null; adPaused = true;
}
function resumeAfterAd() {
  adUp = false;
  if (!adPaused) return;
  adPaused = false;
  if (hiddenAt && document.visibilityState !== 'hidden') { resumeFromHidden(); return; } // the tab was hidden under the ad
  if (loopId === null && !hiddenAt && document.visibilityState !== 'hidden') { startLoop(); renderResources(); renderActiveTab(); }
}

// --- The loop ----------------------------------------------------------------

let lastTick = Date.now();
let autosaveAcc = 0;

let loopId = null;
function startLoop() {
  lastTick = Date.now();
  loopId = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(CONFIG.economy.maxTickGapSeconds, Math.max(0, (now - lastTick) / 1000)); // clamp huge gaps (tab slept); a clock moved back runs no time
    lastTick = now;
    noteClock(now); // brief 076: the latest time seen, for the moved-clock guard

    tickEconomy(dt); // economyTick, plus the dev kit's "pause upkeep" when that is on

    // Resolve a finished fusion (deterministic + local; art loads after).
    // (held while a fight is on, so the reveal never pops over the ring)
    const child = activeSpar() ? null : tryResolveFusion();
    if (child) {
      const isNew = S.discovered?.[speciesSignature(child)]?.count === 1;
      onFusionResolved(child, isNew);
      saveGame();
    }

    autosaveAcc += dt;
    if (autosaveAcc >= CONFIG.save.autosaveSeconds) {
      autosaveAcc = 0;
      saveGame();
    }

    renderResources();
    renderActiveTab({ tick: true }); // launch fixes M3: unchanged markup is kept, numbers are patched in place
    updateBadge();
    showHeldToast();
    celebrateGoal(); // a reached Bestiary goal, once its reveal is closed
    checkMoneyHints(); // brief 053: Cinder explains a currency the first time the keeper gains it
    checkTrainerHint(); // trainers brief: the first trainer on the island
  }, CONFIG.economy.tickSeconds * 1000);
}

// Save when the tab is hidden/closed — cheap insurance. Ship item 8: a hidden tab also pauses (the tick stops; sound
// is suspended in ui_fusion_reveal.js) and coming back counts the hidden time exactly as the away logic does at boot.
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saveGame();
    if (loopId !== null || adPaused) { clearInterval(loopId); loopId = null; hiddenAt = Date.now(); adPaused = false; }
  } else if (otherTabSaved() && document.hasFocus()) reloadForOtherTab(); // brief 072: a stale tab reloads when shown
  else if (adUp) adPaused = true; // shown again with the ad still up: the game waits for resumeAfterAd()
  else if (loopId === null && hiddenAt) resumeFromHidden();
});

function resumeFromHidden() {
  const now = Date.now(), awaySec = awaySecondsSince(hiddenAt, S.clock?.maxSeen, now); // read before noteClock: the moved-clock guard, as at boot
  hiddenAt = 0;
  noteClock(now);
  if (awaySec > CONFIG.economy.offlineMinSeconds) {
    const rep = applyOfflineProgress(awaySec);
    if (rep && rep.earned >= 1) setAwayReport(rep);
    holdChestsForTap();
  }
  startLoop();
  renderResources();
  renderActiveTab();
}

// Brief 072 (report 093 F4): another tab saved, so this tab's game is older than the stored save. It stops saving
// (save.js) and reloads from the stored save: now if the keeper is using it, else when it is shown or focused again.
// A tab reloaded this way skips its boot save (see boot()), so two open tabs can never reload each other in a loop.
function reloadForOtherTab() {
  markReloadForOtherTab();
  location.reload();
}
// Review 096 F2 (brief 075): a tab reloaded for another tab's save writes its save once, when the keeper is using it
// (visible and focused): at boot if it already is, else on its first focus or show. That save tells the other tab,
// which then stops saving and reloads only when it gets focus, so a background tab can't keep reloading this one.
// While this tab is hidden or unfocused it writes nothing back, so two tabs never reload each other in a loop.
function saveOnceInUse() {
  const inUse = () => document.visibilityState === 'visible' && document.hasFocus();
  if (inUse()) { saveGame(); return; }
  const onUse = () => {
    if (!inUse()) return;
    window.removeEventListener('focus', onUse);
    document.removeEventListener('visibilitychange', onUse);
    saveGame(); // refused if another tab saved meanwhile (this tab then reloads instead)
  };
  window.addEventListener('focus', onUse);
  document.addEventListener('visibilitychange', onUse);
}
watchOtherTabs(() => { if (document.visibilityState === 'visible' && document.hasFocus()) reloadForOtherTab(); });
window.addEventListener('focus', () => { if (otherTabSaved()) reloadForOtherTab(); });

boot();

/** Brief 028: the built game (dist/) caches itself for offline play. Only the built page has a build id, and a
 *  service worker needs http(s), so the dev server, the tests and a file:// copy never register one. */
function registerOfflineCache() {
  const meta = document.querySelector('meta[name="mft-build"]');
  // data-no-sw: a kill-switch build (brief 038, ADR 0012) never registers; its sw.js removes the old worker.
  if (!meta || meta.dataset.offlineFile || meta.dataset.noSw || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  // A first-ever visit: the worker takes over partway, with none of the pictures warmed before it. Hand them over (they are in the
  // browser's own cache), or each would be asked for again when its screen first opens (23 Dec 2026).
  if (!navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', async () => {
    await warmSoon();
    const art = await caches.open('mft-art'); // tools/sw.template.js ART
    for (const url of warmedPictures()) await art.add(url).catch(() => {});
  }, { once: true });
  navigator.serviceWorker.register(new URL('sw.js', location.href).href).catch(() => { /* offline cache is optional */ });
}
