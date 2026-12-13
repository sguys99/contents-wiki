// 8-7 그래프 성능(04 13절 표를 다시 잰다). 암호화된 빌드를 astro preview로 띄운 뒤:
//   node graph-perf.mjs http://localhost:4329/contents-wiki/ [--x 1,5] [--views sky,map,tool] [--reps 3] [--out file.json]
// 방법: 헤드리스 Chrome 1440×900 DPR 2, 로그인 뒤 /graph/#view={보기}. --x 5는 site/scripts/graph-fixture.mjs가 만든 5배 가짜 그래프
//   (site/.cache/graph-fixture-x5.vpe, gzip JSON)를 사이트 키로 봉투에 넣어(vpe-build.ts sealData) /_data/graph.vpe 응답을 바꿔 끼운다.
//   비밀번호는 VP_SITE_PASSWORD 또는 site/.env(출력하지 않음). 가짜 그래프는 측정에만 쓰고 dist에 쓰지 않는다.
// 잰 값(보기마다 reps회, 중앙값):
//   firstDraw  graph.vpe 응답 끝(PerformanceResourceTiming.responseEnd) → __vpGraph.ready() 뒤 첫 rAF(데이터 뒤 첫 그림, 복호화 포함)
//   hover      판 위를 격자(24×10)로 마우스를 옮기는 2.4초 동안 rAF 간격: 평균 fps, p95 ms, 최대 ms
//   expand     제품 갈래 펼침(focus=V) 1.2초 + 복귀(focus=null) 1.2초 동안 rAF 간격
//   topic      주제 모드 켬·끔 각 1.2초(지도·도구)
// 측정 중에는 다른 무거운 작업을 돌리지 않는다(rAF 간격이 흔들린다).
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://localhost:4329/contents-wiki/';
const ROOT = path.resolve(import.meta.dirname, '../../../..');
const SITE = path.join(ROOT, 'site');
const XS = flag('x', '1,5').split(',').map(Number);
const VIEWS = flag('views', 'sky,map,tool').split(',');
const REPS = Number(flag('reps', '3'));
const OUT = flag('out', null);
const PW = process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(SITE, '.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})();
if (!PW) { console.error('비밀번호가 없습니다(VP_SITE_PASSWORD, site/.env)'); process.exit(2); }

const sealed = {};
for (const x of XS.filter((v) => v !== 1)) {
  const fx = path.join(SITE, `.cache/graph-fixture-x${x}.vpe`);
  execFileSync(process.execPath, [path.join(SITE, 'scripts/graph-fixture.mjs'), '--x', String(x), '--out', fx], { cwd: SITE, stdio: ['ignore', 'pipe', 'inherit'] });
  const { buildKeys, readKdf, sealData } = await import(path.join(SITE, 'src/lib/vpe-build.ts'));
  const keys = await buildKeys(PW, readKdf(SITE));
  sealed[x] = Buffer.from(await sealData(keys, new Uint8Array(readFileSync(fx)), '/_data/graph.vpe'));
  console.log(`가짜 그래프 x${x}: gzip ${(readFileSync(fx).length / 1024).toFixed(1)}KB → 봉투 ${(sealed[x].length / 1024).toFixed(1)}KB`);
}

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
{
  const p = await ctx.newPage();
  await p.goto(new URL('login/', BASE).href);
  await p.fill('#login-id', 'admin');
  await p.fill('#login-pw', PW);
  await p.click('#login-form button[type="submit"]');
  await p.waitForURL((u) => !u.pathname.endsWith('/login/'), { timeout: 30000 });
  await p.close();
}

// rAF 간격 기록기(페이지 안)
const startRec = (p) => p.evaluate(() => { const w = window; w.__fr = []; let last = performance.now(); w.__frOn = true; const tick = (t) => { w.__fr.push(t - last); last = t; if (w.__frOn) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
const stopRec = async (p) => {
  const fr = await p.evaluate(() => { window.__frOn = false; return window.__fr.slice(1); });
  const s = [...fr].sort((a, b) => a - b);
  const sum = fr.reduce((a, b) => a + b, 0);
  return { fps: +(fr.length / (sum / 1000)).toFixed(1), p95: +s[Math.floor(s.length * 0.95)]?.toFixed(1), max: +s[s.length - 1]?.toFixed(1), n: fr.length };
};
const med = (xs) => { const s = xs.filter((v) => v != null).sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

const rows = [];
for (const x of XS) {
  for (const view of VIEWS) {
    const reps = [];
    for (let r = 0; r < REPS; r++) {
      const p = await ctx.newPage();
      if (sealed[x]) await p.route('**/_data/graph.vpe*', (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: sealed[x] }));
      await p.goto(new URL(`graph/#view=${view}`, BASE).href);
      await p.waitForFunction(() => window.__vpGraph?.ready?.(), null, { timeout: 30000 });
      const firstDraw = await p.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
        const e = performance.getEntriesByType('resource').find((x) => x.name.includes('/_data/graph.vpe'));
        res(e ? performance.now() - e.responseEnd : null);
      })));
      // 첫 진입 움직임이 끝나게 기다린다
      await p.evaluate(() => window.__vpGraph.settle?.());
      await p.waitForTimeout(1500);
      const box = await p.evaluate(() => { const s = document.querySelector('.gstage, .gwell, [data-graph-stage]') ?? document.querySelector('canvas, svg.gmap, svg'); const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
      // 가리킴: 격자 훑기
      await startRec(p);
      for (let j = 0; j < 10; j++) for (let i = 0; i < 24; i++) {
        const xx = box.x + box.w * (0.08 + 0.84 * ((j % 2 ? 23 - i : i) / 23));
        const yy = box.y + box.h * (0.1 + 0.8 * (j / 9));
        await p.mouse.move(xx, yy);
        await p.waitForTimeout(10);
      }
      const hover = await stopRec(p);
      await p.mouse.move(2, 2);
      await p.waitForTimeout(400);
      // 펼침·복귀
      await startRec(p);
      await p.evaluate(() => window.__vpGraph.set({ focus: 'V', node: null }));
      await p.waitForTimeout(1200);
      await p.evaluate(() => window.__vpGraph.set({ focus: null }));
      await p.waitForTimeout(1200);
      const expand = await stopRec(p);
      let topic = null;
      if (view !== 'sky') {
        await startRec(p);
        await p.evaluate(() => window.__vpGraph.set({ topic: true }));
        await p.waitForTimeout(1200);
        await p.evaluate(() => window.__vpGraph.set({ topic: false }));
        await p.waitForTimeout(1200);
        topic = await stopRec(p);
      }
      const dom = await p.evaluate(() => ({ svg: document.querySelectorAll('svg *').length, btn: document.querySelectorAll('.gnodes button, .gnodes a').length }));
      reps.push({ firstDraw, hover, expand, topic, dom });
      await p.close();
    }
    const pick = (k, f) => med(reps.map((r) => r[k]?.[f]));
    const row = {
      x, view,
      firstDraw: +med(reps.map((r) => r.firstDraw)).toFixed(0),
      hover: { fps: pick('hover', 'fps'), p95: pick('hover', 'p95'), max: pick('hover', 'max') },
      expand: { fps: pick('expand', 'fps'), p95: pick('expand', 'p95'), max: pick('expand', 'max') },
      topic: view === 'sky' ? null : { fps: pick('topic', 'fps'), p95: pick('topic', 'p95'), max: pick('topic', 'max') },
      dom: reps[0].dom,
      all: reps.map((r) => ({ fd: Math.round(r.firstDraw), h: r.hover.fps, e: r.expand.fps, t: r.topic?.fps ?? null })),
    };
    rows.push(row);
    console.log(`x${x} ${view.padEnd(4)} 첫 그림 ${row.firstDraw}ms · 가리킴 ${row.hover.fps}fps p95 ${row.hover.p95}ms · 펼침·복귀 ${row.expand.fps}fps p95 ${row.expand.p95}ms max ${row.expand.max}ms${row.topic ? ` · 주제 ${row.topic.fps}fps p95 ${row.topic.p95}ms` : ''} · SVG 요소 ${row.dom.svg} · 노드 단추 ${row.dom.btn}`);
  }
}
await browser.close();
if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1));
