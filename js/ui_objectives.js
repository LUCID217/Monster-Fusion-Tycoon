// ============================================================================
// ui_objectives.js — the Objectives tab: today's dailies + lifetime milestones.
// Claimable count also feeds a badge on the tab button (see updateBadge).
// ============================================================================

import { CONFIG } from './config.js';
import {
  ensureDailies, dailyProgress, claimDaily, milestoneList, claimMilestone, claimableCount,
} from './objectives.js';
import { S } from './state.js';
import { registerTab, tabHTML, fmt, toast, renderResources, renderActiveTab, COIN, ESS, REL, esc } from './ui.js';
import { saveGame } from './save.js';
import { presentTrainers, lessonReady } from './trainers.js';

registerTab('objectives', render);

/** Trainers brief: what to do next for the first (free) lesson, in plain words. */
function firstLessonTip() {
  const lv = CONFIG.trainers.lessons[0].level;
  if (lessonReady()) return 'A lesson is ready! Tap a trainer on your island: the first one is free.';
  if (presentTrainers().length) return `Raise a monster of a trainer's element to level ${lv}, then tap the trainer: your first lesson is free.`;
  return `Hire a Keeper on an element island (Ember, Stone, Frost, Tide or Grove) and its trainer arrives. First lesson free at level ${lv}.`;
}

function render(panel) {
  ensureDailies();
  const O = CONFIG.objectives;

  const dailies = S.objectives.daily.map((d, i) => {
    const prog = dailyProgress(d);
    const done = prog >= d.target;
    return `
      <div class="objective ${done ? 'done' : ''}">
        <span>${esc(d.label)}</span>
        <div class="obar"><div style="width:${(100 * prog / d.target).toFixed(0)}%"></div></div>
        <span class="num dim">${fmt(prog)}/${fmt(d.target)}</span>
        ${d.claimed
          ? '<span class="good">✅</span>'
          : done ? `<button class="primary" data-daily="${i}">Claim</button>` : ''}
      </div>`;
  }).join('');

  // Milestones: per track, show anything ready to claim plus the next one to
  // chase. The full ladder is one tap away instead of a 25-row wall.
  const all = milestoneList();
  const track = m => m.id.split('_')[0];
  const shown = [];
  for (const t of [...new Set(all.map(track))]) {
    const steps = all.filter(m => track(m) === t);
    shown.push(...steps.filter(m => m.done && !m.claimed));
    const next = steps.find(m => !m.done);
    if (next) shown.push(next);
  }
  const msRow = m => `
    <div class="objective ${m.done ? 'done' : ''}">
      <span>${m.label}${m.id === 'lessons_1' && !m.done ? `<br><span class="dim ms-tip" style="font-size:.74rem">${firstLessonTip()}</span>` : ''}</span>
      <div class="obar"><div style="width:${(100 * m.value / m.target).toFixed(0)}%"></div></div>
      <span class="num dim">${fmt(m.value)}/${fmt(m.target)}</span>
      ${m.claimed
        ? '<span class="good">✅</span>'
        : m.done ? `<button class="primary" data-milestone="${m.id}">${REL} Claim</button>` : ''}
    </div>`;
  const ms = shown.map(msRow).join('');
  const claimedCount = all.filter(m => m.claimed).length;
  const allMs = `<details style="margin-top:6px"><summary class="dim" style="cursor:pointer">
    All milestones (${claimedCount}/${all.length} claimed)</summary>${all.map(msRow).join('')}</details>`;

  if (tabHTML(panel, `
    <div class="section">
      <h2 style="margin-bottom:2px"><i class="tw-icon" data-tab="objectives"></i> Today</h2>
      <div class="dim" style="font-size:.8rem;margin-bottom:8px">Each pays ${O.dailyRewardCoins} ${COIN} + ${O.dailyRewardEssence} ${ESS}. New ones every day.</div>
      ${dailies}
    </div>
    <div class="section">
      <h2 style="margin-bottom:2px">🏆 Milestones</h2>
      <div class="dim" style="font-size:.8rem;margin-bottom:8px">Each pays ${O.milestoneRelics} ${REL} relic. Spend relics on staff in the Shop.</div>
      ${ms}
      ${allMs}
    </div>
    <div class="section">
      <h2>📜 Keeper's ledger <span class="dim">(lifetime)</span></h2>
      <div class="row" style="gap:22px">
        ${[
          ['🧬 Fusions', S.counters.fusions],
          ['✦ Species', S.counters.discoveries],
          ['🥚 Eggs', S.counters.eggsBought],
          [`${COIN} Earned`, fmt(S.counters.coinsEarned)],
          ['🫳 Collects', S.counters.collects],
          ['🏞️ Habitats', S.counters.habitatsBuilt],
          ['⬆️ Upgrades', S.counters.habitatUpgrades],
        ].map(([k, v]) => `<span class="dim">${k}: <b class="num" style="color:var(--ink)">${v}</b></span>`).join('')}
      </div>
    </div>`)) return; // launch fixes M3: a tick keeps unchanged markup

  panel.querySelectorAll('button[data-daily]').forEach(b =>
    b.addEventListener('click', () => {
      const res = claimDaily(S.objectives.daily[+b.dataset.daily]);
      if (!res.ok) return toast(res.why, 'bad');
      toast(`Objective complete! +${res.coins} ${COIN} +${res.essence} ${ESS}`, 'gold');
      saveGame(); renderResources(); renderActiveTab(); updateBadge();
    }));

  panel.querySelectorAll('button[data-milestone]').forEach(b =>
    b.addEventListener('click', () => {
      const res = claimMilestone(b.dataset.milestone);
      if (!res.ok) return toast(res.why, 'bad');
      toast(`Milestone reached! +${res.relics} ${REL} relic`, 'gold');
      saveGame(); renderResources(); renderActiveTab(); updateBadge();
    }));
}

/** Show/refresh the claimable-count badge on the Objectives tab button. */
export function updateBadge() {
  const btn = document.querySelector('#tabs [data-tab="objectives"]');
  if (!btn) return;
  let badge = btn.querySelector('.badge');
  const n = claimableCount();
  if (n > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'badge';
      btn.appendChild(badge);
    }
    badge.textContent = n;
  } else if (badge) {
    badge.remove();
  }
}
