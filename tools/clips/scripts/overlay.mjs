// Render the hook line (transparent PNG) and the 1.2 s end card (72 frames at 60 fps) from overlay/overlay.html.
// usage: node overlay.mjs
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(join(HERE, 'overlay', 'overlay.html')).href;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
await page.goto(url + '?m=hook'); await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
await page.screenshot({ path: join(HERE, 'overlay', 'hook.png'), omitBackground: true });
await page.goto(url + '?m=plus'); await page.screenshot({ path: join(HERE, 'overlay', 'plus.png'), omitBackground: true });
await page.goto(url + '?m=cta'); await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
await mkdir(join(HERE, 'overlay', 'cta'), { recursive: true });
for (let i = 0; i < 78; i++) {
  await page.evaluate(t => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = t; } }, i * 1000 / 60);
  await page.screenshot({ path: join(HERE, 'overlay', 'cta', `${String(i).padStart(4, '0')}.png`) });
}
await browser.close();
console.log('overlay done');
