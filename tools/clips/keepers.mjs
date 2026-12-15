// ============================================================================
// tools/clips/keepers.mjs: the keeper saves a planned week is filmed from (calm week, 15 Dec).
//
//   node tools/clips/keepers.mjs --out <dir> --only main,page --seed 1
//
// Each is a new game on the live site played forward in a throwaway browser context (capture.mjs
// prepareSave), then kept as a file so several clips can start from the same keeper:
//   main: a wide roster from mystery and element eggs (the fusion clips pick their parents here);
//   page: many eggs of two elements, so those two Dex pages are nearly full (the Dex pan).
//   --train <name>=<creature id>: the main keeper's creature raised from baby to kid to teen by winning
//     real fights in the Sparring Ring (15 a day give XP, so the page's clock is moved on a day at a time);
//     writes <name>-baby.json, <name>-kid.json, <name>-teen.json and how many days the clock moved.
// Never a player's save: nothing here reads a browser profile.
// ============================================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { args, rngFrom, isMain } from './lib.mjs';
import { CAPTURE, launchCaptureBrowser, newContext, openGame, prepareSave } from './capture.mjs';

const fill = (el, n) => Array(n).fill(el);
export const KEEPERS = {
  main: () => ['ember', 'frost', 'grove', 'stone', 'tide'].flatMap(el => fill(el, 11)),
  page: () => [...fill('tide', 80), ...fill('ember', 45)],
};

/** One look at a fight, playing it as a keeper would: fill the bar on basic turns, answer a wind-up, else fire the big move. */
export const fightTurn = () => {
  const f = document.querySelector('#fight');
  if (!f) return 'none';
  const end = f.querySelector('#fight-result');
  if (end) return end.classList.contains('win') ? 'won' : 'lost';
  const btns = [...f.querySelectorAll('#specials button')];
  if (btns.some(b => !b.dataset.basic && b.classList.contains('queued'))) return 'on';
  const answer = btns.find(b => b.classList.contains('answer') && !b.disabled), big = btns[3];
  if (answer) answer.click(); else if (big && !big.disabled) big.click(); else f.querySelector('#tap-energy')?.click();
  return 'on';
};

/** Raise one creature by sparring; returns { saves: { baby, kid, teen }, fights, wins, days }. */
export async function trainCreature(browser, save, id) {
  const ctx = await newContext(browser, save);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.install({ time: Date.now() });
  await page.goto(CAPTURE.url, { waitUntil: 'load' });
  await page.clock.runFor(2000);
  const read = () => page.evaluate(k => localStorage.getItem(k), CAPTURE.saveKey);
  const level = async () => JSON.parse(await read()).creatures[id].level;
  const saves = { baby: save };
  let fights = 0, wins = 0, days = 0;
  await page.evaluate(() => { document.querySelector('#help-close')?.click(); document.querySelector('#tabs .tab[data-tab="ring"]').click(); });
  await page.clock.runFor(1200);
  const at = Object.keys(JSON.parse(save).creatures).indexOf(id);
  while (!saves.teen) {
    if (fights >= 150) throw new Error(`no teen after ${fights} fights`);
    if (await page.evaluate(() => /XP fights used today/.test(document.querySelector('#ring-xp')?.textContent ?? ''))) { await page.clock.fastForward(24 * 3600e3); await page.clock.runFor(2000); days++; continue; }
    await page.evaluate(i => { if (!document.querySelector('#btn-spar')) document.querySelectorAll('#ring-roster .creature-card')[i].click(); }, at);
    await page.clock.runFor(50);
    await page.evaluate(() => document.querySelector('#btn-spar').click());
    let r = 'on';
    for (let k = 0; k < 1200 && r === 'on'; k++) { r = await page.evaluate(fightTurn); if (r === 'on') await page.clock.runFor(180); }
    if (r !== 'won' && r !== 'lost') throw new Error(`a fight never ended (${r})`);
    fights++; if (r === 'won') wins++;
    const lv = await level(), keep = lv >= 11 ? 'teen' : lv >= 6 && !saves.kid ? 'kid' : null;
    if (keep) saves[keep] = await read();
    await page.evaluate(() => document.querySelector('#fight-leave')?.click());
    await page.clock.runFor(1200);
  }
  if (errors.length) throw new Error(`the live game logged errors while training: ${errors.join(' | ')}`);
  await ctx.close();
  return { saves, fights, wins, days };
}

if (isMain(import.meta.url)) {
  const a = args(), out = a.out || join('output', 'clips', '_keepers');
  mkdirSync(out, { recursive: true });
  const shown = CAPTURE.purse.coins;       // what the counter reads in a clip
  CAPTURE.purse.coins = 1e12;              // the egg price climbs with every egg: enough for a long row of them
  const browser = await launchCaptureBrowser();
  try {
    const train = a.train ? String(a.train).split(',').map(x => x.split('=')) : [];
    const raised = await Promise.allSettled(train.map(async ([name, id]) => {
      const t = await trainCreature(browser, readFileSync(join(out, 'main.json'), 'utf8'), id);
      for (const [stage, text] of Object.entries(t.saves)) writeFileSync(join(out, `${name}-${stage}.json`), text);
      writeFileSync(join(out, `${name}.txt`), `${id}: ${t.fights} fights, ${t.wins} won, over ${t.days + 1} days of the page's clock\n`);
      console.log(`${name}: ${t.fights} fights, ${t.wins} won, ${t.days} day(s) forward`);
    }));
    const done = await Promise.allSettled((train.length ? [] : String(a.only || 'main,page').split(',')).map(async name => {
      const file = join(out, `${name}.json`);
      if (existsSync(file)) { console.log(`${name}: kept ${file}`); return; }
      const p = await prepareSave(browser, rngFrom(`${a.seed ?? 1}:${name}`), name, { eggs: KEEPERS[name]() });
      const s = JSON.parse(p.save);
      s.resources.coins = shown;
      writeFileSync(file, JSON.stringify(s));
      console.log(`${name}: schema ${p.liveVersion}, ${p.creatures} creatures, ${p.discovered} species → ${file}`);
    }));
    for (const d of [...raised, ...done]) if (d.status === 'rejected') { console.log(`FAILED: ${String(d.reason?.message).split('\n').slice(0, 3).join(' ')}`); process.exitCode = 1; }
  } finally { await browser.close(); }
}
