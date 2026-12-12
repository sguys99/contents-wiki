// V1 시안 스크린샷·점검. 레포 루트를 serve.mjs로 띄운 뒤:
//   node docs/web/mockups/graph-v2/v1/shoot.mjs [base-url] [only-name]
// 상태마다 headless Chrome으로 열어 webp로 저장하고, 콘솔 오류·가로 스크롤을 표준 출력에 적는다.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '../../tools/package.json'));
const { chromium } = require('playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:8781/docs/web/mockups/graph-v2/v1/index.html';
const only = process.argv[3];
const out = join(here, '../../shots/graph-v2/v1');
mkdirSync(out, { recursive: true });
const shots = [
  // name, width, theme, hash, action, wait
  ['map-1440-light', 1440, 'light', '', null, 3400],
  ['map-1440-dark', 1440, 'dark', '', null, 3400],
  ['map-375-light', 375, 'light', '', null, 1500],
  ['map-375-dark', 375, 'dark', '', null, 1500],
  ['map-1024-light', 1024, 'light', '', null, 3400],
  ['focus-v-1440-light', 1440, 'light', '#view=focus&p=V', null, 1500],
  ['focus-t-1440-dark', 1440, 'dark', '#view=focus&p=T', null, 1500],
  ['focus-v-375-light', 375, 'light', '#p=V', null, 1500],
  ['hover-1440-light', 1440, 'light', '', 'hover', 3800],
  ['selected-1440-light', 1440, 'light', '#node=post:20260306-blog-jh99716-224206775746', null, 1500],
  ['topic-1440-light', 1440, 'light', '#view=topic', null, 1500],
  ['topic-salad-1440-light', 1440, 'light', '#view=topic&tag=샐러드', null, 1500],
  ['topic-avoid-1440-dark', 1440, 'dark', '#view=topic&tag=천연위고비', null, 1500],
  ['topic-375-light', 375, 'light', '#view=topic&tag=샐러드', null, 1500],
  ['list-1440-light', 1440, 'light', '#list=1', null, 1200],
  ['list-375-light', 375, 'light', '#list=1', null, 1200],
  ['enter-1-1440-light', 1440, 'light', '', null, 520],
  ['enter-2-1440-light', 1440, 'light', '', null, 1250],
  ['enter-3-1440-light', 1440, 'light', '', null, 2000],
  ['keyboard-1440-light', 1440, 'light', '', 'keys', 3400],
];
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
for (const [name, w, theme, hash, action, wait] of shots) {
  if (only && !name.includes(only)) continue;
  const h = w <= 480 ? 812 : 900;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: w <= 480 ? 2 : 1, isMobile: w <= 480, hasTouch: w <= 480 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); } catch {} }, theme);
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(base + hash, { waitUntil: 'load' });
  await page.waitForTimeout(wait);
  if (action === 'hover') {
    const g = page.locator('[data-id="joint:V:jh99716"] .t-inf');
    await g.hover(); await page.waitForTimeout(700);
  }
  if (action === 'keys') {
    await page.locator('[data-id="product:trofico-4drops"]').focus();
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(500);
  }
  const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: innerWidth }));
  const png = join(out, name + '.png');
  await page.screenshot({ path: png, fullPage: w <= 480 && !name.startsWith('enter') ? false : false });
  execFileSync('cwebp', ['-quiet', '-q', '82', png, '-o', png.replace(/\.png$/, '.webp')]);
  unlinkSync(png);
  console.log(`${name}: 가로스크롤 ${sw.s > sw.i ? '있음 ' + sw.s : '없음'}, 콘솔오류 ${errs.length}`);
  errs.slice(0, 4).forEach((e) => console.log('  ' + e.slice(0, 240)));
  await ctx.close();
}
await browser.close();
