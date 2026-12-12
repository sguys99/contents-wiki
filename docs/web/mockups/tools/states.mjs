// 통합 시안(7-4) 상호작용 상태 스크린샷. node states.mjs <base-url> <out-dir>
// 각 상태마다 새 컨텍스트를 띄워 동작을 재현하고 webp로 저장한다. 콘솔 오류·실패 요청도 센다.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdirSync, unlinkSync } from 'node:fs';
const [base, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const S = [
  ['login-error', 'login.html?demo=error', 1440, 'light', null],
  ['login-locked', 'login.html?demo=locked', 1440, 'dark', null],
  ['posts-table', 'posts.html?view=table&product=trofico-4drops', 1440, 'light', null],
  ['posts-filtered', 'posts.html?type=recipe&fmt=blog-post', 1440, 'dark', null],
  ['posts-mobile-filter', 'posts.html?product=vassilakis-eg200&type=review', 375, 'light', async (p) => { await p.click('[data-filters-toggle]'); }],
  ['reel-scene-ref', 'post-reel.html', 1440, 'light', async (p) => { const b = p.locator('.prose .seek').nth(2); await b.scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -200)); await b.click(); await p.waitForTimeout(400); }],
  ['reel-scene-mobile', 'post-reel.html', 375, 'dark', async (p) => { const b = p.locator('.prose .seek').nth(2); await b.scrollIntoViewIfNeeded(); await b.click(); }],
  ['blog-image-ref', 'post-blog.html', 1440, 'light', async (p) => { const b = p.locator('.prose .imgref').nth(6); await b.scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 200)); await b.click(); }],
  ['blog-image-ref', 'post-blog.html', 1440, 'dark', async (p) => { const b = p.locator('.prose .imgref').nth(6); await b.scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 200)); await b.click(); }],
  ['blog-image-mobile', 'post-blog.html', 375, 'light', async (p) => { const b = p.locator('.prose .imgref').nth(6); await b.scrollIntoViewIfNeeded(); await b.click(); }],
  ['blog-quote-copied', 'post-blog.html', 1440, 'light', async (p) => { const b = p.locator('[data-quote]').nth(1); await b.scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 150)); await b.click(); }],
  ['board-picked', 'board.html?product=vassilakis-eg200&notext=1', 1440, 'light', async (p) => { for (const i of [0, 3, 5]) await p.locator('#tiles .pick').nth(i).click(); await p.click('[data-t-list]'); }],
  ['board-picked', 'board.html?product=vassilakis-eg200&notext=1', 1440, 'dark', async (p) => { for (const i of [0, 3, 5]) await p.locator('#tiles .pick').nth(i).click(); }],
  ['board-mobile-picked', 'board.html?rep=1', 375, 'light', async (p) => { for (const i of [1, 2]) await p.locator('#tiles .pick').nth(i).click(); await p.locator('#tiles .tile').nth(2).scrollIntoViewIfNeeded(); }],
  ['board-viewer', 'board.html?rep=1', 1440, 'dark', async (p) => { await p.locator('#tiles .open').nth(4).click(); }],
  ['graph-g2-focus', 'graph.html#node=product%3Atrofico-4drops', 1440, 'light', null],
  ['graph-g2-focus', 'graph.html#node=product%3Atrofico-4drops', 1440, 'dark', null],
  ['graph-post-selected', 'graph.html#node=post%3A20260306-blog-jh99716-224206775746', 1440, 'light', null],
  ['graph-tags-avoid', 'graph.html?map=tags#node=tag%3A%EC%B2%9C%EC%97%B0%EC%9C%84%EA%B3%A0%EB%B9%84', 1440, 'light', null],
  ['graph-list', 'graph.html#view=list', 1440, 'light', null],
  ['graph-mobile-sheet', 'graph.html#node=product%3Avassilakis-mg200', 375, 'light', null],
  ['search-dialog', 'home.html', 1440, 'light', async (p) => { await p.keyboard.press('/'); await p.keyboard.type('샐러드'); }],
  ['menu-mobile', 'home.html', 375, 'dark', async (p) => { await p.click('[data-menu]'); }],
  ['theme-menu', 'posts.html', 1440, 'dark', async (p) => { await p.click('[data-theme-btn]'); }],
];
let bad = 0;
for (const [name, path, w, theme, act] of S) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w <= 480 ? 844 : 900 }, colorScheme: theme, isMobile: w <= 480, hasTouch: w <= 480, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); localStorage.removeItem('vp-final-board-picks'); } catch {} }, theme);
  const p = await ctx.newPage();
  const errs = []; let failed = 0;
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('requestfailed', (r) => { if (!/\.mp4/.test(r.url())) failed++; });
  await p.goto(base + path, { waitUntil: 'networkidle' });
  await p.waitForTimeout(900);
  if (act) { await act(p); await p.waitForTimeout(800); }
  const hs = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const png = `${out}/${name}-${w}-${theme}.png`;
  await p.screenshot({ path: png });
  execFileSync('cwebp', ['-quiet', '-q', '80', png, '-o', png.replace(/\.png$/, '.webp')]);
  unlinkSync(png);
  if (errs.length || failed || hs) bad++;
  console.log(`${name}-${w}-${theme}: 가로스크롤 ${hs ? '있음' : '없음'}, 콘솔오류 ${errs.length}${errs.length ? ' ' + errs[0].slice(0, 120) : ''}, 실패요청 ${failed}`);
  await ctx.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
