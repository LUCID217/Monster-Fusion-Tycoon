// ============================================================================
// moved.js — the old address's hand-over page (brief 085, ADR 0015). After the address move the old site
// (monster-fusion-0125bf.netlify.app) serves only this page, built by `node tools/build-single.mjs --moved` into dist-moved/.
// No game code runs here: the game never boots, nothing is saved, and the stored save is left exactly as it is.
//
// On load it reads the stored save the way the boot loader does (the stored text, never a game in memory) and shows
// one screen: "Monster Fusion Tycoon has moved", a Take my save button and a plain link to the new address.
// Take my save opens the new address with the save code (brief 082's MFTS1 format) in the URL fragment
// (`#import=<code>`), which browsers never send to a server; the new address asks before it replaces anything.
// Export (a file and the code) is offered too, as the way out if the hand-over link doesn't work.
// ============================================================================

import { storageOk } from './save.js';
import { readStoredSave, exportCode, exportFileText, exportFileName, handOverUrl } from './transfer.js';

const DOWNLOAD_URL_LIFETIME_MS = 10000; // how long a download's blob URL stays valid (not tuning; as ui.js)

const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** The new address: moved.html's mft-moved-to meta (the build's --moved-to replaces it for the tests' second port). */
function newAddress() {
  const meta = document.querySelector('meta[name="mft-moved-to"]');
  return meta ? meta.content : '';
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
}

async function show() {
  const body = document.getElementById('moved-body');
  const to = newAddress();
  const link = `<p style="margin:16px 0"><a id="moved-link" href="${esc(to)}">Go to ${esc(to.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></p>`;
  const stored = storageOk() ? readStoredSave() : { ok: false, why: 'none' };
  body.classList.remove('dim');

  if (!stored.ok && stored.why === 'none') {
    body.innerHTML = `<p>The game has a new home. Nothing is saved in this browser at this address, so there is nothing to bring.</p>${link}`;
    return;
  }

  if (!stored.ok) {
    // A save this page can't carry as it is (damaged, or from a version it doesn't know): it stays untouched here, and
    // the keeper can download it exactly as stored.
    body.innerHTML = `<p>The game has a new home. Your save here can't be read, so it can't be sent across automatically. It is kept untouched in this browser.</p>
      <p class="dim" id="moved-why">${esc(stored.message)}</p>
      <div class="row" style="margin:12px 0"><button id="moved-raw">⬇️ Download your save as stored</button></div>
      ${link}<div id="moved-out" class="dim" style="font-size:.8rem"></div>`;
    document.getElementById('moved-raw').addEventListener('click', () => {
      download(`mft-save-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, stored.raw);
      document.getElementById('moved-out').textContent = 'A download of your save was started.';
    });
    return;
  }

  const s = stored.summary;
  body.innerHTML = `<p>The game has a new home. Bring your save with you: <b>${s.creatures}</b> creatures and <b>${Math.floor(s.coins)}</b> coins.</p>
    <div class="row" style="margin:12px 0"><button id="moved-take" class="primary" disabled>🧳 Take my save</button></div>
    <p class="dim" style="font-size:.85rem">This opens the new address with your save. It shows what the save holds and asks before anything changes there. Your save here stays as it is.</p>
    ${link}
    <details id="moved-export" style="margin-top:16px">
      <summary>Export instead (a file or a code)</summary>
      <div class="row" style="margin:10px 0"><button id="moved-download">⬇️ Download save file</button></div>
      <label class="dim" for="moved-code">Or copy this save code, then use ⚙️ → Import save at the new address</label>
      <textarea id="moved-code" readonly rows="4" style="width:100%;box-sizing:border-box;font-size:.7rem;word-break:break-all">Making the code…</textarea>
      <div id="moved-out" class="dim" style="font-size:.8rem"></div>
    </details>`;
  document.getElementById('moved-download').addEventListener('click', () => {
    const now = Date.now();
    download(exportFileName(now), exportFileText(now, stored.save));
    document.getElementById('moved-out').textContent = 'A download of your save file was started.';
  });
  const take = document.getElementById('moved-take');
  const area = document.getElementById('moved-code');
  let code;
  try { code = await exportCode(Date.now(), stored.save); } catch { code = null; }
  if (!code) {
    take.textContent = 'This browser can\'t make a save code';
    area.value = '';
    document.getElementById('moved-out').textContent = 'Use the save file instead: download it, then use ⚙️ → Import save at the new address.';
    document.getElementById('moved-export').open = true;
    return;
  }
  area.value = code;
  area.addEventListener('focus', () => area.select());
  take.disabled = false;
  take.addEventListener('click', () => { location.href = handOverUrl(to, code); });
}

show();
