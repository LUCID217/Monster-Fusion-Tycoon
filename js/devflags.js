// ============================================================================
// devflags.js — is the dev kit on, and which save slot is live (brief 027).
// The kit is on only in a DEV_KIT_BUILD, and only after ?dev=1 was opened on this
// address (remembered in localStorage; ?dev=0 forgets it). While it is on, the
// game saves to the dev slot (CONFIG.devkit.saveKey) unless the keeper switched
// to the real save, so dev tools never touch a real save by accident.
// Nothing here is saved in the game state; no game rule reads it.
// ============================================================================

import { CONFIG, DEV_KIT_BUILD } from './config.js';
import { storeGet as readStore, storeSet as writeStore } from './save.js';

const D = CONFIG.devkit;
let cached = null;
let slot = null; // decided once per page load: a switch takes effect after the reload, so the save
                 // written while the page unloads still goes to the slot this page was using

/** True when the dev kit is available on this page (decided once per page load). */
export function devKitOn() {
  if (cached !== null) return cached;
  if (!DEV_KIT_BUILD) return (cached = false);
  let param = null;
  try { param = new URL(location.href).searchParams.get('dev'); } catch { /* no URL: off */ }
  if (param === '1') writeStore(D.flagKey, '1');
  if (param === '0') { writeStore(D.flagKey, null); writeStore(D.slotKey, null); }
  cached = param === '1' || (param !== '0' && readStore(D.flagKey) === '1');
  return cached;
}

/** 'dev' or 'real': which save slot the game is using. Always 'real' without the kit. */
export function devSlot() {
  if (!devKitOn()) return 'real';
  if (slot === null) slot = readStore(D.slotKey) === 'real' ? 'real' : 'dev';
  return slot;
}

/** Choose the slot for the NEXT page load (the caller reloads; this page keeps its slot). */
export function setDevSlot(slot) { writeStore(D.slotKey, slot === 'real' ? 'real' : 'dev'); }

/** The localStorage key the save lives under right now. */
export function saveKey() { return devSlot() === 'dev' ? D.saveKey : CONFIG.save.key; }

/** Runtime-only dev switches (never saved). */
export const devRuntime = { upkeepPaused: false };
