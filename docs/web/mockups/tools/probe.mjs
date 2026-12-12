// 시안 점검 보조: 페이지를 열고 실패 요청·콘솔 오류를 자세히 찍고, 선택한 동작 뒤 스크린샷을 남긴다.
//   node probe.mjs <url> [--w 1440] [--theme light] [--shot out.png] [--full] [--js "code"] [--wait 800] [--hover x,y]
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const url = argv.find((a) => /^https?:/.test(a));
const w = Number(flag('w', '1440'));
const theme = flag('theme', 'light');
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: w, height: w <= 480 ? 844 : 900 }, colorScheme: theme, isMobile: w <= 480, hasTouch: w <= 480 });
const page = await ctx.newPage();
page.on('requestfailed', (r) => console.log('FAILED', r.url().slice(-120), r.failure()?.errorText));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.type(), m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate((t) => { if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t); }, theme);
await page.waitForTimeout(Number(flag('wait', '800')));
const js = flag('js');
if (js) { const r = await page.evaluate(`(async()=>{${js}})()`); if (r !== undefined) console.log('JS', typeof r === 'string' ? r : JSON.stringify(r, null, 1)); await page.waitForTimeout(Number(flag('wait2', '700'))); }
const hov = flag('hover'); // "x,y": 그 자리에 포인터를 올린다
if (hov) { const [hx, hy] = hov.split(',').map(Number); await page.mouse.move(hx, hy); await page.waitForTimeout(400); }
const shot = flag('shot');
if (shot) await page.screenshot({ path: shot, fullPage: argv.includes('--full') });
await browser.close();
