// ============================================================================
// ui_account.js — Settings → Account (brief 094, ADR 0017): sign in with an emailed link or carry on without an
// account, the account state, and "which save do you want to keep?". Logic lives in accounts.js; this module only
// shows and asks. Hidden entirely while CONFIG.accounts.enabled is false.
// ============================================================================

import { accountsOn, accountState, startAccounts, requestSignIn, signOut, uploadNow, keepThisDevice, keepCloud } from './accounts.js?v=0b3986e9';
import { noteTransferDone } from 'save';
import { openModal, closeModal, esc, fmt, toast } from 'ui';

const when = ms => (Number.isFinite(ms) ? new Date(ms).toLocaleString() : 'never');

const STATUS_TEXT = {
  idle: '', busy: 'Checking your cloud save…', ok: '', offline: 'Offline: your save is kept here and goes up when you\'re back online.',
  conflict: 'Waiting for you to choose which save to keep. Nothing is uploaded until you do.',
  'cloud-newer': 'Your cloud save is from a newer version of the game, so it is left untouched and nothing is uploaded. Update the game (reload it).',
  'signed-out': 'Your sign-in ended. Sign in again to keep saving to the cloud.',
};

function label() {
  const btn = document.getElementById('btn-account');
  if (!btn) return;
  const a = accountState();
  btn.textContent = a.signedIn ? '👤 Account: signed in' : '👤 Account: sign in';
}

/** Settings → Account. */
export function showAccountModal() {
  const a = accountState();
  const note = STATUS_TEXT[a.status] || '';
  if (!a.signedIn) {
    const m = openModal(`
      <h2 style="margin-top:0">👤 Account</h2>
      <div class="dim" style="margin-bottom:8px">Sign in to keep your save in the cloud and play it on other devices. No password: we email you a sign-in link.</div>
      <label class="dim" for="acct-email">Email</label>
      <input id="acct-email" type="email" autocomplete="email" style="width:100%;box-sizing:border-box;margin-bottom:8px">
      <div id="acct-out" class="dim" style="margin:6px 0">${esc(note)}</div>
      <div class="row spread" style="margin-top:8px;gap:8px;flex-wrap:wrap">
        <button id="acct-skip">Continue without an account</button>
        <button id="acct-send" class="primary">✉️ Email me a link</button>
      </div>`);
    const out = m.querySelector('#acct-out');
    m.querySelector('#acct-skip').addEventListener('click', closeModal);
    m.querySelector('#acct-send').addEventListener('click', async () => {
      out.textContent = 'Sending…';
      const r = await requestSignIn(m.querySelector('#acct-email').value);
      out.textContent = r.ok ? '✉️ Check your email and open the link on this device. Your game carries on meanwhile.'
        : r.why === 'email' ? 'That doesn\'t look like an email address.'
          : r.why === 'offline' ? 'You\'re offline. Try again when you\'re back online.' : 'The link couldn\'t be sent. Try again later.';
    });
    return;
  }
  const m = openModal(`
    <h2 style="margin-top:0">👤 Account</h2>
    <div id="acct-state" style="margin:8px 0;line-height:1.6">Signed in as <b>${esc(a.email)}</b><br>
      <span class="dim">Last upload: ${esc(when(a.lastUploadAt))}</span></div>
    <div id="acct-out" class="dim" style="margin:6px 0">${esc(note)}</div>
    <div class="row spread" style="margin-top:8px;gap:8px;flex-wrap:wrap">
      <button id="acct-out-btn">Sign out</button>
      <button id="acct-up" class="primary" ${a.hold ? 'disabled' : ''}>☁️ Upload now</button>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button id="acct-close">Close</button></div>`);
  const out = m.querySelector('#acct-out');
  m.querySelector('#acct-close').addEventListener('click', closeModal);
  m.querySelector('#acct-out-btn').addEventListener('click', async () => {
    await signOut();
    closeModal();
    label();
    toast('Signed out. Your save stays in this browser.');
  });
  m.querySelector('#acct-up').addEventListener('click', async () => {
    out.textContent = 'Uploading…';
    const r = await uploadNow({ force: true });
    out.textContent = r.done === 'uploaded' ? '☁️ Uploaded.' : r.done === 'offline' ? STATUS_TEXT.offline
      : r.done === 'conflict' ? STATUS_TEXT.conflict : 'Nothing to upload right now.';
  });
}

/** Both saves side by side; the keeper keeps one, and the other is backed up in this browser first. */
function showChoice({ row, cloud, local }) {
  const side = (title, s, id) => `
    <div id="${id}" class="acct-side" style="flex:1;min-width:130px;padding:8px;border:1px solid rgba(0,0,0,.15);border-radius:10px">
      <b>${title}</b><br>
      ${s.ok === false ? '<span class="bad">This save can\'t be read.</span>' : `🐾 ${fmt(s.creatures)} creatures<br>🪙 ${fmt(s.coins)} coins<br>
      <span class="dim" style="font-size:.8rem">Last played ${esc(when(s.lastPlayed))}</span>`}
    </div>`;
  const m = openModal(`
    <h2 style="margin-top:0">☁️ Which save do you want to keep?</h2>
    <div class="dim" style="margin-bottom:8px">This browser and your account each have a save. The one you don't keep is backed up in this browser first (⚙️ → Restore backup).</div>
    <div class="row" id="acct-conflict" style="gap:8px;flex-wrap:wrap;align-items:stretch">
      ${side('📱 This device', local, 'acct-local')}
      ${side('☁️ Cloud', cloud, 'acct-cloud')}
    </div>
    <div id="acct-out" class="dim" style="margin:6px 0"></div>
    <div class="row spread" style="margin-top:8px;gap:8px;flex-wrap:wrap">
      <button id="acct-keep-local">Keep this device's</button>
      <button id="acct-keep-cloud" class="primary" ${cloud.ok === false ? 'disabled' : ''}>Keep the cloud save</button>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:8px"><button id="acct-later">Decide later</button></div>`);
  const out = m.querySelector('#acct-out');
  m.querySelector('#acct-later').addEventListener('click', () => { closeModal(); label(); });
  m.querySelector('#acct-keep-local').addEventListener('click', async () => {
    out.textContent = 'Saving…';
    const r = await keepThisDevice(row);
    if (r.ok) { closeModal(); label(); toast('☁️ Kept this device\'s save. The cloud save is backed up in this browser.', 'gold'); return; }
    if (r.why !== 'changed') out.textContent = r.why === 'offline' ? STATUS_TEXT.offline : 'Nothing was changed: the cloud save couldn\'t be backed up here.';
  });
  m.querySelector('#acct-keep-cloud').addEventListener('click', () => {
    const r = keepCloud(row);
    if (!r.ok) { out.textContent = 'Nothing was changed: this browser\'s save couldn\'t be backed up first.'; return; }
    noteTransferDone('cloud');
    location.reload();
  });
}

/** Boot: show the Account button and start accounts (only when they are switched on). True on a sign-in return. */
/** The ⚙️ menu button `id`, made here (before Start over) so the page carries no account or store markup while off. */
export function menuButton(id, text) {
  let b = document.getElementById(id);
  if (!b) {
    b = document.createElement('button');
    b.id = id; b.setAttribute('role', 'menuitem'); b.textContent = text;
    const wipe = document.getElementById('btn-wipe');
    if (wipe) wipe.parentNode.insertBefore(b, wipe);
  }
  return b;
}

export function startAccountsUi() {
  if (!accountsOn()) return false;
  menuButton('btn-account', '👤 Account').addEventListener('click', showAccountModal);
  const back = startAccounts((event, detail) => {
    if (event === 'choose') showChoice(detail);
    else if (event === 'signed-in') toast(`👤 Signed in as ${esc(detail.email)}.`, 'gold');
    else if (event === 'sign-in-failed' && detail.foreign) toast('⚠️ That sign-in link wasn\'t asked for on this browser, so it was ignored and nothing changed. To sign in, ask for a link in ⚙️ → Account and open it here.', 'bad');
    else if (event === 'sign-in-failed') toast(detail.offline ? '⚠️ You\'re offline, so the sign-in couldn\'t finish. Try the link again when you\'re back online.'
      : '⚠️ That sign-in link didn\'t work (it may have expired). Ask for a new one in ⚙️ → Account.', 'bad');
    else if (event === 'cloud-newer') toast('⚠️ ' + STATUS_TEXT['cloud-newer'], 'bad');
    else if (event === 'signed-out') toast('⚠️ ' + STATUS_TEXT['signed-out'], 'bad');
    label();
  });
  label();
  return back;
}
