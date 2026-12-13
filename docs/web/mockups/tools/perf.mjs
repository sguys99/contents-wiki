// 8-7 성능 점검. 로그인 뒤 쪽을 Lighthouse로 재고(--part lh), 쪽마다 전송 바이트를 첫 방문·재방문으로 나눠 잰다(--part weight).
//   node perf.mjs <BASE> --part lh|weight [--runs 3] [--presets desktop,mobile] [--only home,graph] [--out dir]
//   예: node perf.mjs http://localhost:4329/contents-wiki/ --part lh --out /tmp/x/local
//       node perf.mjs https://sguys99.github.io/contents-wiki/ --part weight --out /tmp/x/pages
// 방법(lh): 설치된 Chrome을 --headless=new --remote-debugging-port로 띄우고 Playwright(connectOverCDP)로 한 번 로그인해
//   localStorage에 키를 남긴다. 실행마다 CDP Network.clearBrowserCache로 HTTP 캐시만 비우고(첫 방문),
//   `npx lighthouse@13.8.0 --port --disable-storage-reset`로 잰다(Lighthouse 기본 저장소 초기화는 로그인 키까지 지우므로 끈다).
//   로그인 쪽은 키가 없는 별도 Chrome에서 잰다. 쪽별 runs회, 중앙값(LCP 기준으로 고른 실행의 값)을 summary.json에.
// 방법(weight): 같은 방식으로 로그인한 Playwright 창(1440×900)에서 캐시를 비우고 쪽을 연 뒤(복호화·그리기 끝 + 2초),
//   CDP Network.loadingFinished의 encodedDataLength(압축 후 전송 바이트)를 종류별로 더한다. 이어서 about:blank를 거쳐
//   같은 주소를 다시 열어 재방문 전송량을 잰다(Pages는 max-age=600, 로컬 astro preview는 no-cache라 304).
// 비밀번호는 --pw 또는 VP_SITE_PASSWORD(없으면 site/.env). 출력·파일에 쓰지 않는다.
// 대상 주소(--only 이름): login, home, posts, post-reel, post-blog, post-gif, board, graph, product. 게시물·제품 주소는 pathSalt로 계산.
import { chromium } from 'playwright-core';
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://localhost:4329/contents-wiki/';
const ROOT = path.resolve(import.meta.dirname, '../../../..');
const PART = flag('part', 'lh');
const RUNS = Number(flag('runs', '3'));
const PRESETS = flag('presets', 'desktop,mobile').split(',');
const OUT = path.resolve(flag('out', path.join(tmpdir(), 'vp-perf')));
const LH = 'lighthouse@13.8.0';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(OUT, { recursive: true });
const PW = flag('pw', process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(ROOT, 'site', '.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})());
if (!PW) { console.error('비밀번호가 없습니다(--pw, VP_SITE_PASSWORD, site/.env)'); process.exit(2); }

const salt = JSON.parse(readFileSync(path.join(ROOT, 'site/crypto/paths.json'), 'utf8')).pathSalt;
const ph = (c, id) => `p/${createHash('sha256').update(`vp-path-v1\0${salt}\0${c}/${id}`).digest('hex').slice(0, 12)}/`;
const ALL = {
  login: 'login/',
  home: '',
  posts: 'posts/',
  'post-reel': ph('posts', '20260306-insta-seryun4fun-DVjAB4bkXI8'), // 릴스 + 장면 칸
  'post-blog': ph('posts', '20251226-blog-byobyoblog-224122689518'), // 블로그 사진 49장(가장 많음)
  'post-gif': ph('posts', '20260628-blog-wlsdud5744-224329931521'), // 움직이는 GIF(MP4 루프) 2개
  board: 'board/',
  graph: 'graph/',
  product: ph('products', 'trofico-4drops'),
};
const only = flag('only', null)?.split(',');
const targets = Object.entries(ALL).filter(([k]) => !only || only.includes(k));

async function startChrome(port, dir) {
  const p = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/version`); if (r.ok) return p; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Chrome이 뜨지 않음');
}
async function login(page) {
  await page.goto(new URL('login/', BASE).href);
  await page.fill('#login-id', 'admin');
  await page.fill('#login-pw', PW);
  await page.click('#login-form button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.endsWith('/login/'), { timeout: 30000 });
}
const ready = (p) => p.waitForFunction(() => { const m = document.getElementById('main'); return m && !m.hasAttribute('aria-busy') && !document.getElementById('vp-payload') && !document.querySelector('#main [aria-busy="true"]'); }, null, { timeout: 30000 }).catch(() => {});
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

if (PART === 'lh') {
  const rows = [];
  for (const needLogin of [false, true]) {
    const group = targets.filter(([k]) => (k === 'login') !== needLogin);
    if (!group.length) continue;
    const port = needLogin ? 9341 : 9342;
    const dir = mkdtempSync(path.join(tmpdir(), 'vp-lh-'));
    const chrome = await startChrome(port, dir);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const ctx = browser.contexts()[0];
    const page = ctx.pages()[0] ?? await ctx.newPage();
    if (needLogin) { await login(page); await page.goto('about:blank'); }
    const cdp = await ctx.newCDPSession(page);
    for (const [name, rel] of group) {
      for (const preset of PRESETS) {
        const runs = [];
        for (let i = 1; i <= RUNS; i++) {
          await cdp.send('Network.clearBrowserCache');
          const file = path.join(OUT, `${name}-${preset}-${i}.json`);
          const args = ['-y', LH, new URL(rel, BASE).href, `--port=${port}`, '--disable-storage-reset', '--only-categories=performance', '--output=json', `--output-path=${file}`, '--quiet', '--max-wait-for-load=45000'];
          if (preset === 'desktop') args.push('--preset=desktop');
          try { await run('npx', args, { maxBuffer: 1 << 26, timeout: 180000 }); } catch (e) { console.log(`FAIL lh ${name} ${preset} ${i}: ${e.message.slice(0, 200)}`); continue; }
          const j = JSON.parse(readFileSync(file, 'utf8'));
          const a = j.audits;
          const res = Object.fromEntries((a['resource-summary']?.details?.items ?? []).map((it) => [it.resourceType, { n: it.requestCount, kb: +(it.transferSize / 1024).toFixed(1) }]));
          const lcpEl = a['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node;
          const r = {
            name, preset, i, finalUrl: j.finalDisplayedUrl?.replace(BASE, '/'),
            score: Math.round((j.categories.performance.score ?? 0) * 100),
            fcp: a['first-contentful-paint'].numericValue, lcp: a['largest-contentful-paint'].numericValue,
            cls: a['cumulative-layout-shift'].numericValue, tbt: a['total-blocking-time'].numericValue, si: a['speed-index'].numericValue,
            bytes: +(a['total-byte-weight'].numericValue / 1024).toFixed(1), res,
            lcpEl: lcpEl ? `${lcpEl.selector ?? ''} | ${(lcpEl.snippet ?? '').slice(0, 120)}` : null,
            fails: Object.entries(a).filter(([, v]) => v.score !== null && v.score < 0.9 && v.scoreDisplayMode !== 'informative' && v.scoreDisplayMode !== 'notApplicable' && v.scoreDisplayMode !== 'manual').map(([k, v]) => `${k}:${v.displayValue ?? v.score}`),
          };
          runs.push(r);
          console.log(`${name.padEnd(9)} ${preset.padEnd(7)} #${i} score ${r.score} FCP ${(r.fcp / 1000).toFixed(2)}s LCP ${(r.lcp / 1000).toFixed(2)}s CLS ${r.cls.toFixed(3)} TBT ${Math.round(r.tbt)}ms ${r.bytes}KB ${r.finalUrl}`);
        }
        if (!runs.length) continue;
        const pick = runs.find((r) => r.lcp === median(runs.map((x) => x.lcp)));
        rows.push({ ...pick, i: undefined, med: { lcp: median(runs.map((r) => r.lcp)), cls: median(runs.map((r) => r.cls)), fcp: median(runs.map((r) => r.fcp)), tbt: median(runs.map((r) => r.tbt)), score: median(runs.map((r) => r.score)), bytes: median(runs.map((r) => r.bytes)) }, all: runs.map((r) => ({ score: r.score, lcp: Math.round(r.lcp), cls: +r.cls.toFixed(4) })) });
      }
    }
    await browser.close().catch(() => {});
    chrome.kill();
    await new Promise((r) => setTimeout(r, 500));
    rmSync(dir, { recursive: true, force: true });
  }
  writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(rows, null, 1));
  console.log(`summary → ${path.join(OUT, 'summary.json')}`);
}

if (PART === 'weight') {
  const kind = (u, mime) => {
    const p = new URL(u).pathname;
    if (/\.woff2$/.test(p)) return 'font';
    if (/\.css$/.test(p)) return 'css';
    if (/\.m?js$/.test(p)) return 'js';
    if (/\.vpe$|versions\.json$/.test(p)) return 'data';
    if (/\.(mp4|webm)$/.test(p)) return 'video';
    if (/\.(avif|webp|jpe?g|png|gif|svg|ico)$/.test(p)) return 'img';
    if (/html/.test(mime ?? '') || p.endsWith('/')) return 'html';
    return 'other';
  };
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const lp = await ctx.newPage();
  await login(lp); await lp.close();
  const rows = [];
  for (const [name, rel] of targets.filter(([k]) => k !== 'login')) {
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    const reqs = new Map();
    let bag = null;
    cdp.on('Network.responseReceived', (e) => { reqs.set(e.requestId, { url: e.response.url, mime: e.response.mimeType, status: e.response.status, cached: e.response.fromDiskCache || e.response.fromMemoryCache }); });
    cdp.on('Network.requestServedFromCache', (e) => { const r = reqs.get(e.requestId); if (r) r.cached = true; });
    cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r && bag) bag.push({ ...r, bytes: e.encodedDataLength }); });
    const row = { name };
    for (const visit of ['first', 'repeat']) {
      if (visit === 'first') await cdp.send('Network.clearBrowserCache');
      else await page.goto('about:blank');
      reqs.clear(); bag = [];
      const t0 = Date.now();
      await page.goto(new URL(rel, BASE).href, { waitUntil: 'load' });
      await ready(page);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(2000);
      const sum = {};
      for (const r of bag) { const k = kind(r.url, r.mime); sum[k] ??= { n: 0, kb: 0 }; sum[k].n++; sum[k].kb += r.bytes / 1024; }
      for (const v of Object.values(sum)) v.kb = +v.kb.toFixed(1);
      const total = +bag.reduce((s, r) => s + r.bytes, 0) / 1024;
      row[visit] = { total: +total.toFixed(1), n: bag.length, ms: Date.now() - t0, ...sum };
      if (visit === 'repeat') row.repeatFiles = bag.filter((r) => r.bytes > 512).map((r) => ({ k: kind(r.url, r.mime), u: new URL(r.url).pathname.replace(/^.*\/contents-wiki\//, '/'), kb: +(r.bytes / 1024).toFixed(1), status: r.status, cached: !!r.cached }));
      if (visit === 'first') row.files = bag.map((r) => ({ k: kind(r.url, r.mime), u: new URL(r.url).pathname.replace(/^.*\/contents-wiki\//, '/'), kb: +(r.bytes / 1024).toFixed(1) })).sort((a, b) => b.kb - a.kb);
    }
    rows.push(row);
    const f = row.first, rp = row.repeat;
    const fmt = (o) => ['html', 'css', 'js', 'data', 'font', 'img', 'video'].map((k) => `${k} ${o[k]?.kb ?? 0}`).join(' · ');
    console.log(`${name.padEnd(9)} first ${f.total}KB/${f.n}req (${fmt(f)})\n          repeat ${rp.total}KB/${rp.n}req`);
    await page.close();
  }
  await browser.close();
  writeFileSync(path.join(OUT, 'weight.json'), JSON.stringify(rows, null, 1));
  console.log(`weight → ${path.join(OUT, 'weight.json')}`);
}
