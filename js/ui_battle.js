// ============================================================================
// ui_battle.js — the Sparring Ring tab and the fight screen (brief 006).
// The tab picks a fighter; the fight plays in the modal (the 1s tab re-render
// never touches it). Builder moves fire on their own every CONFIG.battle.stepMs;
// the keeper taps a special to fire it on the fighter's next action.
// Closing the modal mid-fight walks away: no reward, no penalty.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S } from './state.js';
import { registerTab, creatureCard, mountArt, openModal, closeModal, esc, fmt, toast, renderResources, renderActiveTab, elementIcons, movesHtml } from './ui.js';
import { startBattle, stepBattle, cantUse, moveInfo, moveDesc, moveCostOf, matchupMult } from './battle.js';
import { beginSpar, finishSpar, abandonSpar, activeSpar, winReward, paidWinsLeft } from './sparring.js';
import { saveGame } from './save.js';

registerTab('ring', render);

const B = CONFIG.battle;
let pickedId = null;

function render(panel) {
  const rec = S.battle;
  const creatures = Object.values(S.creatures);
  if (pickedId && !S.creatures[pickedId]) pickedId = null;
  const picked = pickedId ? S.creatures[pickedId] : null;
  const left = paidWinsLeft();
  panel.innerHTML = `
    <div class="section">
      <h2 style="margin-bottom:2px">🥊 Sparring Ring</h2>
      <div class="dim" style="font-size:.8rem">Pick a creature and fight a wild rival. Basic moves fire on their own:
        <b>tap a special</b> when its energy is ready. Losing costs nothing.</div>
      <div class="ring-stats">
        <span>🏆 <b class="num">${rec.wins}</b> won</span>
        <span>💤 <b class="num">${rec.losses}</b> lost</span>
        <span>🔥 streak <b class="num">${rec.streak}</b> (best ${rec.bestStreak})</span>
      </div>
      <div class="dim" style="font-size:.8rem" id="ring-paid">${left > 0
        ? `Paid wins left today: <b>${left}/${B.rewards.dailyRewardedWins}</b>`
        : `All ${B.rewards.dailyRewardedWins} paid wins used today. Spar for fun, rewards return tomorrow.`}</div>
    </div>
    ${picked ? `<div class="section" id="ring-pick">
      <div class="row spread"><b>${esc(picked.name)}</b><span class="dim">${elementIcons(picked)} T${picked.tier}</span></div>
      ${movesHtml(picked)}
      <div class="dim" style="font-size:.78rem;margin:6px 0">⏸️ While it spars, ${esc(picked.name)} earns nothing in its habitat.
        ${left > 0 ? `A win pays <b>${fmt(winReward(picked).coins)} 🪙 + ${winReward(picked).essence} 💠</b>.` : ''}</div>
      <button id="btn-spar" class="primary" style="width:100%;padding:12px;font-size:1rem">🥊 Spar!</button>
    </div>` : ''}
    <div class="section">
      <h3 style="margin:0 0 6px">Choose your fighter</h3>
      ${creatures.length ? '<div class="card-grid" id="ring-roster"></div>' : '<div class="dim">No creatures yet. Hatch an egg in the Shop.</div>'}
    </div>`;
  const grid = panel.querySelector('#ring-roster');
  if (grid) for (const c of creatures) {
    grid.appendChild(creatureCard(c, { selected: c.id === pickedId, onClick: () => { pickedId = c.id; render(panel); } }));
  }
  panel.querySelector('#btn-spar')?.addEventListener('click', () => startFight(picked));
}


// --- The fight ---------------------------------------------------------------

let timer = null;

function startFight(fighter) {
  if (!fighter) return;
  const r = beginSpar(fighter.id);
  if (!r.ok) { toast(r.why, 'bad'); return; }
  saveGame();
  const b = startBattle(r.fighter, r.rival, r.spar.seed);
  const sparId = r.spar.id;
  let queued = null;
  const m = openModal(`
    <div class="fight" id="fight" data-spar="${sparId}">
      <div class="fighter foe">${sideHtml(b.foe, 'Rival')}</div>
      <div class="fight-log" id="fight-log"><div class="dim">${matchupLine(b)}</div></div>
      <div class="fighter you">${sideHtml(b.you, 'You')}</div>
      <div class="specials" id="specials">
        ${b.you.moves.slice(1).map(id => { const mv = moveInfo(id); return `<button data-move="${id}" title="${esc(moveDesc(id))}">
          <span class="mi">${mv.icon}</span><span>${mv.name}</span><span class="dim">${moveCostOf(b.you.c, id)}⚡</span></button>`; }).join('')}
      </div>
      <div class="row spread" style="margin-top:8px">
        <span class="dim" style="font-size:.74rem" id="fight-hint">Tap a special: it fires on your next move.</span>
        <button id="fight-leave" class="ghost">🏳️ Leave</button>
      </div>
    </div>`);
  mountArt(m.querySelector('.fighter.foe .fart'), b.foe.c);
  mountArt(m.querySelector('.fighter.you .fart'), b.you.c);
  const root = m.querySelector('#fight');

  const refresh = () => {
    for (const f of [b.you, b.foe]) {
      const el = root.querySelector(`.fighter.${f.side}`);
      el.querySelector('.hp > div').style.width = `${100 * f.hp / f.maxHp}%`;
      el.querySelector('.hp-num').textContent = `${f.hp}/${f.maxHp}${f.shield ? ` +${f.shield}🛡️` : ''}`;
      el.querySelector('.en > div').style.width = `${100 * f.energy / B.maxEnergy}%`;
      el.querySelector('.en-num').textContent = `${f.energy}⚡`;
      el.querySelector('.fx').textContent = statusIcons(f);
    }
    for (const btn of root.querySelectorAll('#specials button')) {
      const why = cantUse(b, 'you', btn.dataset.move);
      btn.disabled = b.over || !!why;
      btn.classList.toggle('queued', queued === btn.dataset.move);
    }
  };

  const stop = () => { clearInterval(timer); timer = null; };
  const done = () => {
    stop();
    const res = finishSpar(sparId, b.taps);
    saveGame();
    renderResources();
    const won = res.ok && res.winner === 'you';
    const log = root.querySelector('#fight-log');
    root.querySelector('#specials').remove();
    root.querySelector('#fight-leave').textContent = 'Back to the ring';
    root.querySelector('#fight-hint').textContent = '';
    log.insertAdjacentHTML('afterbegin', `<div class="fight-result ${won ? 'good' : 'dim'}" id="fight-result">
      ${won ? `🏆 ${esc(b.you.c.name)} wins!` : `💤 ${esc(b.foe.c.name)} wins this one.`}
      ${res.reward ? `<div class="gold">+${fmt(res.reward.coins)} 🪙 · +${res.reward.essence} 💠</div>` : ''}
      ${won && res.capped ? '<div class="dim" style="font-size:.8rem">No reward: today\'s paid wins are used up.</div>' : ''}
      ${!won ? '<div class="dim" style="font-size:.8rem">No penalty. Try leading with a special.</div>' : ''}</div>`);
  };

  root.querySelector('#specials').addEventListener('click', e => {
    const btn = e.target.closest('button[data-move]');
    if (!btn || btn.disabled) return;
    queued = queued === btn.dataset.move ? null : btn.dataset.move;
    refresh();
  });
  root.querySelector('#fight-leave').addEventListener('click', () => { closeModal(); });

  refresh();
  stop();
  timer = setInterval(() => {
    // The modal was closed (Leave, backdrop, Escape) or replaced: walk away.
    if (!root.isConnected || document.getElementById('modal-backdrop').classList.contains('hidden')) {
      stop();
      if (!b.over && activeSpar()?.id === sparId) { abandonSpar(); saveGame(); toast('🏳️ You left the ring. No reward, no penalty.'); }
      renderActiveTab();
      return;
    }
    const tap = b.next === 'you' ? queued : null;
    if (b.next === 'you') queued = null;
    const events = stepBattle(b, tap);
    const log = root.querySelector('#fight-log');
    // Newest action on top, its lines in order.
    for (const ev of [...events].reverse()) {
      log.insertAdjacentHTML('afterbegin', `<div class="ev ev-${ev.kind} ${ev.side ? 'ev-' + ev.side : ''}">${esc(ev.text)}</div>`);
    }
    while (log.children.length > 7) log.lastElementChild.remove();
    refresh();
    if (b.over) done();
  }, B.stepMs);
}

function sideHtml(f, label) {
  const el = ELEMENTS[f.c.element];
  return `<div class="fart"></div>
    <div class="finfo">
      <div class="fname"><span class="dim">${label}</span> <b>${esc(f.c.name)}</b> ${el ? el.icon : ''} <span class="fx"></span></div>
      <div class="bar hp"><div></div></div><div class="num tiny hp-num"></div>
      <div class="bar en"><div></div></div><div class="num tiny en-num"></div>
    </div>`;
}

function statusIcons(f) {
  const icons = { burn: '🔥', chill: '🥶', thorns: '🌵', vulnerable: '💔', taunted: '📣', weakened: '🌀', foresight: '👁️' };
  return Object.keys(f.status).map(k => icons[k] || '').join('');
}

function matchupLine(b) {
  const m = matchupMult(b.you.c.element, b.foe.c.element);
  const r = matchupMult(b.foe.c.element, b.you.c.element);
  const yE = ELEMENTS[b.you.c.element], fE = ELEMENTS[b.foe.c.element];
  if (m > 1) return `${yE.icon} ${yE.label} overcomes ${fE.icon} ${fE.label}: your hits land ×${m}.`;
  if (r > 1) return `${fE.icon} ${fE.label} overcomes ${yE.icon} ${yE.label}: careful, its hits land ×${r}.`;
  return 'An even matchup. Fight!';
}
