#!/usr/bin/env node
// 시안 스크린샷과 기본 점검 (Phase 7-2·7-3). 에이전트끼리 브라우저를 나눠 쓰지 않도록 실행마다 headless Chrome을 따로 띄운다.
//
//   node docs/web/mockups/tools/shot.mjs <url> --out <dir> --name <prefix>
//        [--widths 1440,375] [--themes light,dark] [--full] [--wait 600] [--quality 80]
//        [--theme-attr data-theme]   # 페이지가 <html data-theme>로 테마를 바꾸면 그 값도 함께 넣는다
//
// 출력: <dir>/<prefix>-<width>-<theme>.webp (cwebp가 있으면 webp, 없으면 png)
// 점검(표준 출력): 가로 스크롤 여부(scrollWidth > innerWidth), 콘솔 오류·페이지 오류, 실패한 요청 수.
// 320 폭 가로 스크롤만 보려면: --widths 320 --check-only
import { chromium } from 'playwright-core';
import { mkdirSync, existsSync, unlinkSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const has = (k) => argv.includes(`--${k}`);
const url = argv.find((a) => /^https?:\/\//.test(a));
if (!url) { console.error('usage: node shot.mjs <http-url> --out <dir> --name <prefix> [--widths 1440,375] [--themes light,dark] [--full] [--check-only]'); process.exit(2); }
const out = flag('out', 'shots');
const name = flag('name', 'page');
const widths = flag('widths', '1440,375').split(',').map(Number);
const themes = flag('themes', 'light,dark').split(',');
const wait = Number(flag('wait', '600'));
const quality = flag('quality', '80');
const attr = flag('theme-attr', 'data-theme');
const checkOnly = has('check-only');

const CHROMES = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const executablePath = CHROMES.find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true });
let cwebp = true; try { execFileSync('cwebp', ['-version'], { stdio: 'ignore' }); } catch { cwebp = false; }
mkdirSync(out, { recursive: true });
let problems = 0;
try {
  for (const theme of themes) {
    for (const w of widths) {
      const h = w <= 480 ? 844 : 900;
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: 1, isMobile: w <= 480, hasTouch: w <= 480 });
      await ctx.addInitScript(([a, t]) => { try { document.documentElement.setAttribute(a, t); } catch {} }, [attr, theme]);
      const page = await ctx.newPage();
      const errors = []; let failed = 0;
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('requestfailed', () => { failed += 1; });
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.evaluate(([a, t]) => document.documentElement.setAttribute(a, t), [attr, theme]);
      await page.evaluate(() => document.fonts && document.fonts.ready);
      await page.waitForTimeout(wait);
      const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: innerWidth }));
      const hscroll = sw.s > sw.i;
      if (hscroll || errors.length || failed) problems += 1;
      const tag = `${name}-${w}-${theme}`;
      console.log(`${tag}: 가로스크롤 ${hscroll ? `있음(${sw.s}>${sw.i})` : '없음'}, 콘솔오류 ${errors.length}, 실패요청 ${failed}`);
      for (const e of errors.slice(0, 5)) console.log(`  오류: ${e.slice(0, 200)}`);
      if (!checkOnly) {
        const png = join(out, `${tag}.png`);
        await page.screenshot({ path: png, fullPage: has('full') });
        if (cwebp) {
          const webp = join(out, `${tag}.webp`);
          execFileSync('cwebp', ['-quiet', '-q', quality, png, '-o', webp]);
          unlinkSync(png);
          console.log(`  ${webp} ${(statSync(webp).size / 1024).toFixed(0)}KB`);
        } else console.log(`  ${png}`);
      }
      await ctx.close();
    }
  }
} finally { await browser.close(); }
process.exit(problems ? 1 : 0);
