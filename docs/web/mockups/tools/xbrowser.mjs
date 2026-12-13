// 8-6 반응형·브라우저 점검(Chrome·Firefox·WebKit, 로그인 뒤 복호화된 실제 화면). 암호화된 빌드를 astro preview로 띄운 뒤:
//   node xbrowser.mjs http://127.0.0.1:4329/contents-wiki/ --engine chromium|firefox|webkit --part layout|shots|func|device|css
//        [--widths 1440,1024,768,375,320] [--themes light,dark] [--only p/abc/,posts/] [--out x.json] [--shots dir]
//   엔진 비교: node xbrowser.mjs --part diff --shots dir   (세 엔진 shots 뒤, 같은 화면의 엔진 사이 픽셀 차이를 칸 단위로)
// 비밀번호는 --pw 또는 VP_SITE_PASSWORD(없으면 site/.env). 출력·파일에 쓰지 않는다.
// 엔진: chromium = 설치된 Chrome, firefox·webkit = 이 폴더에서 npx playwright@1.66.0 install firefox webkit 로 받은 빌드(firefox-1586, webkit-2405).
// 부분(--part, 쉼표):
//   layout  전 쪽(로그인 + 404 + 110쪽 + 그래프 상태 8) × 폭 × 테마를 폭마다 새로 열어: 가로 스크롤(scrollWidth > innerWidth), 화면 밖으로 나간 요소,
//           겹친 글자 상자(서로 다른 요소의 글자 줄 상자가 높이 40% 이상 겹침), 부모 밖으로 나간 요소(넘침 보이는 부모), 잘린 글자
//           (overflow 숨김에서 scrollWidth/Height 초과, 말줄임·줄 제한 제외), 0 크기 사진·영상, 깨진 사진, 콘솔 오류·페이지 오류
//   shots   주요 화면 스크린샷(1440·375, 라이트·다크 일부)을 --shots 폴더에 {화면}-{폭}-{테마}-{엔진}.png로
//   diff    shots 결과를 엔진끼리(chromium 기준) 32px 칸 단위로 비교해 칸 차이 비율과 큰 칸 수를 낸다(브라우저 캔버스로 계산)
//   func    기능 시나리오: 로그인·7일 기억, 검색, 사진 보기·장면 대화상자(<dialog>, Tab 가둠), 필터 시트, 보드 담기·복사, 표 정렬,
//           그래프 세 보기(그림 있음, 확대·끌기, 포인터 핀치), 영상 재생(mp4·포스터), GIF 루프, details, 테마 메뉴
//   device  기기 흉내: --engine webkit은 iPhone 15(393×852 DPR3, 도구 막대 접힌 높이)·iPad(820×1180), chromium은 Pixel 7(412×915 DPR 2.625) — 터치 탭·밀기로
//           메뉴·필터 시트·보드·그래프 바닥 시트(높이 40%), 8px 끌기, 두 손가락 핀치, 가로 회전, 가로 스크롤
//   selftest 일부러 만든 결함(겹침·화면 밖·부모 밖·잘림·0 크기)을 잡는지 검사기 자체 시험
//   css     CSS.supports·API 지원 표(:has, dvh, content-visibility, <dialog>, inert, DecompressionStream 등)
// 결과는 PASS/FAIL 줄과 --out JSON. 실패가 있으면 종료 코드 1.
import { chromium, firefox, webkit, devices } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://127.0.0.1:4329/contents-wiki/';
const ROOT = path.resolve(import.meta.dirname, '../../../..');
const dist = path.join(ROOT, 'site', 'dist');
const ENGINE = flag('engine', 'chromium');
const PARTS = flag('part', 'layout').split(',');
const WIDTHS = flag('widths', '1440,1024,768,375,320').split(',').map(Number);
const THEMES = flag('themes', 'light,dark').split(',');
const OUT = flag('out', null);
const SHOTS = flag('shots', null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PW = flag('pw', process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(ROOT, 'site', '.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})());
if (!PW && !PARTS.every((p) => p === 'diff')) { console.error('비밀번호가 없습니다(--pw, VP_SITE_PASSWORD, site/.env)'); process.exit(2); }

// 시나리오 주소(고정 salt로 정해진 h, a11y-scenarios.mjs와 같음)
const R = {
  blog: 'p/0aa5c05545d3/', // 블로그 글(사진·영상 탭, GIF, 이미지 참조)
  reel: 'p/a2fcef20212c/', // 릴스(장면 띠, 본문 장면 참조)
  carousel: 'p/2421d337737c/',
  influencer: 'p/1074690aef40/',
  product: 'p/0b6a000fca7a/', // 4DROPS
  overview: 'p/0354682a87cf/', // 레시피 종합(표 도구)
  company: 'p/d86795a4a298/',
  draft: 'p/208e2bd94d38/',
};

const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} [${ENGINE}] ${name}${detail ? ` — ${detail}` : ''}`); };
const info = (s) => console.log(`  ${s}`);
const report = { engine: ENGINE, base: BASE, parts: PARTS, results };

// ---------- 쪽 목록 ----------
const pages = [];
if (existsSync(dist)) (function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory() && !['m', '_astro', '_data'].includes(e.name)) walk(f); else if (e.name === 'index.html') pages.push(path.relative(dist, path.dirname(f)).split(path.sep).join('/')); } })(dist);
let routes = pages.map((p) => (p ? `${p}/` : '')).filter((r) => r !== 'login/').sort();
routes.push('zz-8-6-missing/'); // 404
// 그래프 상태 화면(보기·고른 제품의 펼친 나무): 쪽 목록에는 /graph/ 하나뿐이라 따로 더한다
const GRAPH_STATES = ['graph/#view=map', 'graph/#view=tool', 'graph/#view=tool&node=0b6a000fca7a', 'graph/#view=tool&node=22bf9b5d44ce', 'graph/#view=map&node=0b6a000fca7a', 'graph/#view=sky&node=0b6a000fca7a', 'graph/#view=map&mode=topic', 'graph/#view=tool&mode=topic'];
routes.push(...GRAPH_STATES);
if (flag('only')) routes = flag('only').split(',').map((r) => (r === '/' ? '' : r));

// ---------- 브라우저 ----------
const launcher = { chromium, firefox, webkit }[ENGINE];
let browser = null;
if (!PARTS.every((p) => p === 'diff')) {
  browser = await launcher.launch(ENGINE === 'chromium' ? { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true } : { headless: true });
  report.version = browser.version();
  info(`브라우저 ${ENGINE} ${browser.version()}`);
}
const heightFor = (w) => ({ 1440: 900, 1024: 768, 768: 1024, 375: 812, 320: 640 })[w] ?? 900;

async function login(ctx, { remember = true } = {}) {
  const p = await ctx.newPage();
  await p.goto(new URL('login/', BASE).href);
  await p.fill('#login-id', 'admin');
  await p.fill('#login-pw', PW);
  if (!remember) { const c = p.locator('#login-remember'); if (await c.count() && await c.isChecked()) await c.uncheck(); }
  await p.click('#login-form button[type="submit"]');
  await p.waitForURL((u) => !u.pathname.endsWith('/login/'), { timeout: 30000 });
  return p;
}
async function newCtx({ w = 1440, h, theme = 'light', extra = {}, doLogin = true, themeInit = true } = {}) {
  const opts = { viewport: { width: w, height: h ?? heightFor(w) }, colorScheme: theme, ...extra };
  if (ENGINE === 'firefox') delete opts.isMobile; // Firefox는 isMobile을 지원하지 않는다
  const ctx = await browser.newContext(opts);
  if (themeInit) await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); } catch {} }, theme);
  if (doLogin) { const p = await login(ctx); await p.close(); }
  return ctx;
}
const ready = (p) => p.waitForFunction(() => { const m = document.getElementById('main'); return m && !m.hasAttribute('aria-busy') && !document.getElementById('vp-payload') && !document.querySelector('#main [aria-busy="true"]'); }, null, { timeout: 20000 }).catch(() => {});
function watch(p, sink, where) {
  p.on('pageerror', (e) => sink.push({ where, kind: 'pageerror', msg: e.message.slice(0, 200) }));
  p.on('console', (m) => { if (m.type() === 'error') sink.push({ where, kind: 'console', msg: m.text().slice(0, 200) }); });
}
async function open(ctx, route, { wait, sink = [] } = {}) {
  const p = await ctx.newPage();
  watch(p, sink, route);
  await p.goto(new URL(route, BASE).href, { waitUntil: 'load' });
  await ready(p);
  await p.waitForTimeout(wait ?? (route.startsWith('graph') ? 1200 : 250));
  return p;
}
const toWebp = (png) => { try { execFileSync('cwebp', ['-quiet', '-q', '72', png, '-o', png.replace(/\.png$/, '.webp')]); unlinkSync(png); } catch {} };

// ---------- 배치 검사(브라우저 안) ----------
// 반환: 가로 스크롤 폭, 화면 밖 요소, 겹친 글자, 부모 밖 요소, 잘린 글자, 0 크기 미디어, 깨진 사진
const layoutProbe = () => {
  const W = document.documentElement.clientWidth;
  const out = { W, sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth, wide: [], overlap: [], spill: [], clip: [], zero: [], broken: [] };
  const sel = (e) => { if (!e || e.nodeType !== 1) return ''; let s = e.tagName.toLowerCase(); if (e.id) s += `#${e.id}`; const c = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : (e.getAttribute('class') ?? '').split(/\s+/).slice(0, 2).join('.'); if (c) s += `.${c}`; return s; };
  const path2 = (e) => `${sel(e.parentElement)} > ${sel(e)}`;
  const shown = (e) => {
    if (e.closest('[hidden],dialog:not([open]),[inert]')) return false;
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false;
    return e.getClientRects().length > 0;
  };
  const cssOf = new Map(); const cs = (e) => { let v = cssOf.get(e); if (!v) { v = getComputedStyle(e); cssOf.set(e, v); } return v; };
  const srOnly = (e) => { for (let a = e; a && a !== document.body; a = a.parentElement) { const s = cs(a); if (s.clip && s.clip !== 'auto') return true; if (s.clipPath && /inset\(50%/.test(s.clipPath)) return true; const r = a.getBoundingClientRect(); if (r.width <= 1 && r.height <= 1 && s.overflow === 'hidden') return true; } return false; };
  // 가로로 잘라 내는 조상(스크롤 판·overflow hidden/clip): 그 안에서 화면 밖은 의도된 것
  // html·body는 overflow-x: clip이라 쪽 가로 스크롤은 생기지 않는다. 그래서 '화면 밖' 요소가 곧 잘려 안 보이는 내용이다.
  const clipped = (e) => { for (let a = e.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) { const s = cs(a); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) || s.position === 'fixed') { const cr = a.getBoundingClientRect(); if (cr.right <= W + 1 && cr.left >= -1) return true; } } return false; };
  const all = [...document.body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'BR', 'WBR', 'TITLE'].includes(e.tagName));
  const vis = all.filter(shown);
  // 1) 화면 밖(가로)
  const wideSet = new Set();
  for (const e of vis) {
    const r = e.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    if (r.right <= W + 1 && r.left >= -1) continue;
    if (srOnly(e)) continue;
    if (clipped(e)) continue;
    if (e.parentElement && wideSet.has(e.parentElement)) { wideSet.add(e); continue; }
    wideSet.add(e);
    out.wide.push({ s: path2(e), l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) });
  }
  // 2) 겹친 글자 줄 상자
  const boxes = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const rg = document.createRange();
  // 글자 줄 상자는 넘침을 숨긴 조상(말줄임 등)의 상자로 잘라서 본다: 숨겨진 넘침 글자는 겹침이 아니다
  const clipBox = new Map();
  const clipOf = (el) => {
    if (clipBox.has(el)) return clipBox.get(el);
    let c = { l: -Infinity, r: Infinity, t: -Infinity, b: Infinity };
    if (el.parentElement && el !== document.body) { const pc = clipOf(el.parentElement); c = { ...pc }; }
    const s = cs(el);
    if (el !== document.body && el !== document.documentElement) {
      const r = el.getBoundingClientRect();
      if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) { c.l = Math.max(c.l, r.left); c.r = Math.min(c.r, r.right); }
      if (/(hidden|clip|auto|scroll)/.test(s.overflowY)) { c.t = Math.max(c.t, r.top + scrollY); c.b = Math.min(c.b, r.bottom + scrollY); }
    }
    clipBox.set(el, c);
    return c;
  };
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const el = n.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'TEXTAREA', 'OPTION', 'TITLE'].includes(el.tagName) || !shown(el) || srOnly(el)) continue;
    if (el.closest('svg') && !el.closest('text')) continue;
    rg.selectNodeContents(n);
    const c = clipOf(el);
    for (const r of rg.getClientRects()) {
      const bx = { el, l: Math.max(r.left, c.l), r: Math.min(r.right, c.r), t: Math.max(r.top + scrollY, c.t), b: Math.min(r.bottom + scrollY, c.b), txt: n.nodeValue.trim().slice(0, 24) };
      if (bx.r - bx.l > 2 && bx.b - bx.t > 4) boxes.push(bx);
    }
  }
  // 칸(64px 높이) 단위로 묶어 비교
  const grid = new Map();
  boxes.forEach((b, i) => { for (let y = Math.floor(b.t / 64); y <= Math.floor(b.b / 64); y++) { if (!grid.has(y)) grid.set(y, []); grid.get(y).push(i); } });
  const seen = new Set();
  const stacked = (el) => { for (let a = el; a && a !== document.body; a = a.parentElement) { const s = cs(a); if (s.position === 'absolute' || s.position === 'fixed' || s.position === 'sticky') return a; } return null; };
  for (const ids of grid.values()) for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
    const a = boxes[ids[x]], b = boxes[ids[y]];
    if (a.el === b.el) continue;
    const iw = Math.min(a.r, b.r) - Math.max(a.l, b.l), ih = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (iw <= 4 || ih <= 0.4 * Math.min(a.b - a.t, b.b - b.t)) continue;
    const k = ids[x] < ids[y] ? `${ids[x]}-${ids[y]}` : `${ids[y]}-${ids[x]}`; if (seen.has(k)) continue; seen.add(k);
    // 위에 덮인 판(고정·sticky 머리, 열린 시트)이 아래 글자를 가리는 것은 겹침이 아니라 덮개다: 둘 중 하나가 고정·sticky면 따로 센다
    const sa = stacked(a.el), sb = stacked(b.el);
    out.overlap.push({ a: `${path2(a.el)} "${a.txt}"`, b: `${path2(b.el)} "${b.txt}"`, iw: Math.round(iw), ih: Math.round(ih), y: Math.round(Math.max(a.t, b.t)), layer: !!(sa || sb) && sa !== sb });
    if (out.overlap.length > 60) break;
  }
  // 3) 부모 밖(넘침이 보이는 부모를 가로로 2px 넘음, 글자나 미디어를 가진 요소만, 절대·고정 위치 제외)
  for (const e of vis) {
    const p = e.parentElement; if (!p || p === document.body) continue;
    const s = cs(e); if (s.position === 'absolute' || s.position === 'fixed') continue;
    const ps = cs(p); if (ps.display === 'contents' || ps.display === 'inline' || /(auto|scroll|hidden|clip)/.test(ps.overflowX)) continue;
    if (!(e.matches('img,video,svg,canvas,table,pre,input,button,select') || [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()))) continue;
    if (srOnly(e)) continue;
    const r = e.getBoundingClientRect(), pr = p.getBoundingClientRect();
    if (r.width <= 1 || pr.width <= 1) continue;
    // 음수 여백으로 일부러 내민 만큼(누름 배경을 글자 밖으로 넓히는 관례)은 넘침으로 치지 않는다
    const bleed = Math.max(0, -parseFloat(s.marginLeft) || 0, -parseFloat(s.marginRight) || 0);
    const over = Math.max(r.right - pr.right, pr.left - r.left) - bleed;
    if (over > (s.display === 'inline' ? 4 : 2)) out.spill.push({ s: path2(e), over: Math.round(over), w: Math.round(r.width), pw: Math.round(pr.width) });
    if (out.spill.length > 40) break;
  }
  // 4) 잘린 글자(overflow 숨김 + 넘침, 말줄임·줄 제한·스크롤 판 제외)
  for (const e of vis) {
    if (e.matches('input,textarea,select,video,img,svg,canvas,iframe') || e.closest('svg')) continue;
    const s = cs(e);
    const hx = /(hidden|clip)/.test(s.overflowX), hy = /(hidden|clip)/.test(s.overflowY);
    if (!hx && !hy) continue;
    if (srOnly(e)) continue;
    if (!e.textContent.trim()) continue;
    const clampY = s.webkitLineClamp && s.webkitLineClamp !== 'none';
    const cx = hx && e.scrollWidth > e.clientWidth + 1 && s.textOverflow !== 'ellipsis';
    const cy = hy && !clampY && e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 0;
    if (cx || cy) out.clip.push({ s: path2(e), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight, x: cx, y: cy, txt: e.textContent.trim().slice(0, 30) });
    if (out.clip.length > 40) break;
  }
  // 5) 사진·영상 크기 0, 깨진 사진
  for (const m of document.querySelectorAll('img,video,canvas')) {
    if (m.closest('[hidden],dialog:not([open])')) continue;
    const s = cs(m); if (s.display === 'none') continue;
    let hid = false; for (let a = m.parentElement; a; a = a.parentElement) { if (cs(a).display === 'none') { hid = true; break; } } if (hid) continue;
    const r = m.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) out.zero.push({ s: path2(m), src: (m.currentSrc || m.getAttribute('src') || '').slice(-40), w: r.width, h: r.height });
    if (m.tagName === 'IMG' && m.complete && m.naturalWidth === 0 && (m.currentSrc || m.getAttribute('src'))) out.broken.push({ s: path2(m), src: (m.currentSrc || m.getAttribute('src')).slice(-50) });
  }
  return out;
};

// ======================= layout =======================
if (PARTS.includes('layout')) {
  console.log(`\n# 배치 ${ENGINE}: ${routes.length + 1}쪽 × 폭 ${WIDTHS.join('·')} × ${THEMES.join('·')}`);
  const rows = [];
  const errs = [];
  for (const theme of THEMES) {
    // 로그인 화면(로그인 전)
    for (const w of WIDTHS) {
      const ctx = await newCtx({ w, theme, doLogin: false });
      const p = await ctx.newPage(); watch(p, errs, `login ${w} ${theme}`);
      await p.goto(new URL('login/', BASE).href); await p.waitForTimeout(250);
      rows.push({ route: 'login/', w, theme, ...(await p.evaluate(layoutProbe)) });
      await ctx.close();
    }
    for (const w of WIDTHS) {
      const ctx = await newCtx({ w, theme });
      for (const r of routes) {
        const sink = [];
        let p;
        try { p = await open(ctx, r, { sink }); } catch (e) { errs.push({ where: `${r} ${w} ${theme}`, kind: 'nav', msg: e.message.slice(0, 160) }); continue; }
        // lazy 사진을 불러오도록 끝까지 한 번 내렸다가 올린다
        await p.evaluate(async () => { const h = document.documentElement.scrollHeight; for (let y = 0; y < h; y += innerHeight) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } scrollTo(0, 0); });
        await p.waitForTimeout(150);
        const m = await p.evaluate(layoutProbe);
        rows.push({ route: r, w, theme, ...m });
        // 404 쪽 자신의 404 응답 줄은 오류가 아니다
        for (const s of sink) if (!(r.startsWith('zz-') && /404/.test(s.msg)) && !/Button failed to load, iconName/.test(s.msg)) errs.push({ ...s, where: `${r} ${w} ${theme}` });
        await p.close();
      }
      await ctx.close();
      info(`${theme} ${w} 끝 (${rows.length}행)`);
    }
  }
  const sum = (k) => rows.filter((x) => x[k].length).length;
  // html·body가 overflow-x: clip이라 쪽 스크롤은 html scrollWidth로 보고, 넘쳐서 잘린 내용은 '화면 밖 요소'가 잡는다
  const hs = rows.filter((x) => x.sw > x.W);
  ok(`가로 스크롤 0 (${rows.length}화면)`, hs.length === 0, hs.slice(0, 6).map((x) => `${x.route || '/'} ${x.w} ${x.theme} ${x.sw}/${x.W}`).join(', '));
  ok('화면 밖 요소 0', sum('wide') === 0, `${sum('wide')}화면`);
  const ov = rows.filter((x) => x.overlap.some((o) => !o.layer));
  ok('겹친 글자 0(같은 층)', ov.length === 0, `${ov.length}화면`);
  ok('부모 밖 요소 0', sum('spill') === 0, `${sum('spill')}화면`);
  ok('잘린 글자 0', sum('clip') === 0, `${sum('clip')}화면`);
  ok('0 크기 사진·영상 0', sum('zero') === 0, `${sum('zero')}화면`);
  ok('깨진 사진 0', sum('broken') === 0, `${sum('broken')}화면`);
  ok('콘솔·페이지 오류 0', errs.length === 0, errs.slice(0, 5).map((e) => `${e.where}: ${e.msg}`).join(' | '));
  report.layout = { screens: rows.length, rows: rows.filter((x) => x.wide.length || x.overlap.length || x.spill.length || x.clip.length || x.zero.length || x.broken.length || x.sw > x.W).map(({ route, w, theme, W, sw, wide, overlap, spill, clip, zero, broken }) => ({ route, w, theme, W, sw, wide, overlap, spill, clip, zero, broken })), errs };
}

// ======================= selftest: 검사기가 일부러 만든 결함을 잡는지 =======================
if (PARTS.includes('selftest')) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 700 } });
  const p = await ctx.newPage();
  await p.setContent(`<!doctype html><html style="overflow-x:clip"><body style="overflow-x:clip;margin:0;font:16px sans-serif">
    <p style="width:300px">겹침 위</p><p style="margin-top:-30px;width:300px">겹침 아래</p>
    <div style="width:420px">화면 밖으로 나가는 긴 줄</div>
    <div style="width:100px"><span style="display:inline-block;width:160px">부모 밖</span></div>
    <div style="width:80px;height:20px;overflow:hidden">잘린 글자 잘린 글자 잘린 글자 잘린 글자</div>
    <div style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">말줄임은 결함 아님 말줄임은 결함 아님</div>
    <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" style="width:0;height:10px" alt="">
    <span style="position:absolute;clip:rect(0 0 0 0);width:1px;height:1px;overflow:hidden">숨은 글자는 결함 아님</span>
  </body></html>`);
  const m = await p.evaluate(layoutProbe);
  ok('검사기 자체 시험: 겹침·화면 밖·부모 밖·잘림·0 크기를 잡고 말줄임·숨은 글자는 넘김', m.overlap.length === 1 && m.wide.length >= 1 && m.spill.length >= 1 && m.clip.length === 1 && m.zero.length === 1, JSON.stringify({ o: m.overlap.length, w: m.wide.length, s: m.spill.length, c: m.clip.length, z: m.zero.length }));
  await ctx.close();
}

// ======================= shots =======================
const SCREENS = [
  ['home', '', [1440, 375], ['light', 'dark']],
  ['posts', 'posts/', [1440, 375], ['light']],
  ['posts-sheet', 'posts/', [375], ['light'], async (p) => { await p.click('[data-filters-toggle]'); await p.waitForTimeout(450); }],
  ['reel', R.reel, [1440, 375], ['light', 'dark']],
  ['blog', R.blog, [1440, 768], ['light']],
  ['carousel', R.carousel, [1024], ['light']],
  ['product', R.product, [1440, 375], ['light']],
  ['influencer', R.influencer, [768], ['dark']],
  ['overview', R.overview, [1024, 375], ['light']],
  ['board', 'board/', [1440, 375], ['light']],
  ['graph-sky', 'graph/#view=sky', [1440, 375], ['dark']],
  ['graph-map', 'graph/#view=map', [1440, 375], ['light']],
  ['graph-tool', 'graph/#view=tool', [1440, 375], ['light']],
  ['search', '', [1440, 375], ['light'], async (p) => { await p.click('[data-open-search]'); await p.waitForTimeout(200); await p.keyboard.type('트로피코'); await p.waitForTimeout(900); }],
  ['menu', '', [375], ['dark'], async (p) => { await p.click('[data-menu]'); await p.waitForTimeout(400); }],
  ['guide', 'guide/', [768], ['light']],
];
if (PARTS.includes('shots')) {
  if (!SHOTS) { console.error('--shots 폴더가 필요합니다'); process.exit(2); }
  console.log(`\n# 스크린샷 ${ENGINE}`);
  const ctxs = new Map();
  let n = 0;
  for (const [name, route, widths, themes, act] of SCREENS) for (const w of widths) for (const theme of themes) {
    const key = `${w}-${theme}`;
    if (!ctxs.has(key)) ctxs.set(key, await newCtx({ w, theme, extra: { reducedMotion: 'reduce' } }));
    const p = await open(ctxs.get(key), route, { wait: route.startsWith('graph') ? 1800 : 700 });
    if (act) await act(p);
    // 영상 첫 프레임·포스터가 그려질 시간
    await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(SHOTS, `${name}-${w}-${theme}-${ENGINE}.png`) });
    n++;
    await p.close();
  }
  for (const c of ctxs.values()) await c.close();
  ok(`스크린샷 ${n}장`, n > 0);
}

// ======================= diff =======================
if (PARTS.includes('diff')) {
  if (!SHOTS) { console.error('--shots 폴더가 필요합니다'); process.exit(2); }
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const p = await b.newPage();
  const files = readdirSync(SHOTS).filter((f) => f.endsWith('-chromium.png'));
  const table = [];
  for (const f of files) {
    const base = f.replace(/-chromium\.png$/, '');
    for (const other of ['firefox', 'webkit']) {
      const g = path.join(SHOTS, `${base}-${other}.png`);
      if (!existsSync(g)) continue;
      const a = `data:image/png;base64,${readFileSync(path.join(SHOTS, f)).toString('base64')}`;
      const c = `data:image/png;base64,${readFileSync(g).toString('base64')}`;
      const r = await p.evaluate(async ([a, c]) => {
        const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
        const [ia, ic] = await Promise.all([load(a), load(c)]);
        const w = Math.min(ia.width, ic.width), h = Math.min(ia.height, ic.height);
        const px = (img) => { const cv = new OffscreenCanvas(w, h); const x = cv.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
        const da = px(ia), dc = px(ic);
        const C = 32, cols = Math.ceil(w / C), rows = Math.ceil(h / C);
        let diffPx = 0; const cells = new Array(cols * rows).fill(0);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const d = Math.abs(da[i] - dc[i]) + Math.abs(da[i + 1] - dc[i + 1]) + Math.abs(da[i + 2] - dc[i + 2]);
          if (d > 96) { diffPx++; cells[Math.floor(y / C) * cols + Math.floor(x / C)]++; }
        }
        const big = cells.map((v, i) => [v / (C * C), i]).filter(([v]) => v > 0.5);
        // 큰 칸이 모인 행 구간(사람 눈으로 볼 곳)
        const rowsHit = [...new Set(big.map(([, i]) => Math.floor(i / cols)))].sort((x, y) => x - y);
        return { w, h, sizeA: [ia.width, ia.height], sizeC: [ic.width, ic.height], ratio: diffPx / (w * h), bigCells: big.length, cells: cols * rows, bands: rowsHit.length ? `${rowsHit[0] * C}~${(rowsHit.at(-1) + 1) * C}px` : '' };
      }, [a, c]);
      table.push({ screen: base, vs: other, ...r });
    }
  }
  await b.close();
  table.sort((x, y) => y.ratio - x.ratio);
  for (const t of table) console.log(`  ${t.screen.padEnd(28)} chromium↔${t.vs.padEnd(7)} 차이 ${(t.ratio * 100).toFixed(1).padStart(5)}%  큰 칸 ${String(t.bigCells).padStart(4)}/${t.cells} ${t.bands}`);
  report.diff = table;
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
  process.exit(0);
}

// ======================= css =======================
if (PARTS.includes('css')) {
  const ctx = await newCtx({ doLogin: false });
  const p = await ctx.newPage();
  await p.goto(new URL('login/', BASE).href);
  const sup = await p.evaluate(() => ({
    ':has()': CSS.supports('selector(:has(a))'),
    ':focus-visible': CSS.supports('selector(:focus-visible)'),
    'dvh': CSS.supports('height: 100dvh'),
    'content-visibility': CSS.supports('content-visibility: auto'),
    'overscroll-behavior': CSS.supports('overscroll-behavior: contain'),
    'scrollbar-width': CSS.supports('scrollbar-width: thin'),
    'text-wrap: balance': CSS.supports('text-wrap: balance'),
    'line-clamp(-webkit)': CSS.supports('-webkit-line-clamp: 2'),
    'word-break: keep-all': CSS.supports('word-break: keep-all'),
    'aspect-ratio': CSS.supports('aspect-ratio: 1'),
    'touch-action': CSS.supports('touch-action: none'),
    'inset': CSS.supports('inset: 0'),
    'gap(flex)': CSS.supports('gap: 1px'),
    'env(safe-area-inset-bottom)': CSS.supports('padding-bottom: env(safe-area-inset-bottom)'),
    'HTMLDialogElement.showModal': typeof HTMLDialogElement !== 'undefined' && 'showModal' in HTMLDialogElement.prototype,
    'inert': 'inert' in HTMLElement.prototype,
    'DecompressionStream': typeof DecompressionStream !== 'undefined',
    'crypto.subtle': !!(window.crypto && crypto.subtle),
    'PointerEvent': typeof PointerEvent !== 'undefined',
    'ResizeObserver': typeof ResizeObserver !== 'undefined',
    'IntersectionObserver': typeof IntersectionObserver !== 'undefined',
    'navigator.clipboard.writeText': !!(navigator.clipboard && navigator.clipboard.writeText),
    'checkVisibility': 'checkVisibility' in Element.prototype,
    'structuredClone': typeof structuredClone !== 'undefined',
    'video/mp4 h264': document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"'),
    'image/webp': document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp') ? 'yes(encode)' : 'decode only?',
  }));
  report.css = sup;
  for (const [k, v] of Object.entries(sup)) console.log(`  ${k.padEnd(32)} ${v}`);
  ok('필수 기능(:has, dvh, dialog, inert, DecompressionStream, crypto.subtle, PointerEvent) 지원', sup[':has()'] && sup.dvh && sup['HTMLDialogElement.showModal'] && sup.inert && sup.DecompressionStream && sup['crypto.subtle'] && sup.PointerEvent);
  await ctx.close();
}

// ======================= func =======================
/** rgb() 글자가 어두운 색인지(평균 밝기 < 80) */
const darkHex = (h) => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(h ?? ''); return m ? (parseInt(m[1], 16) + parseInt(m[2], 16) + parseInt(m[3], 16)) / 3 < 80 : dark(h); };
const dark = (c) => { const v = (c ?? '').match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) ?? [255, 255, 255]; return (v[0] + v[1] + v[2]) / 3 < 80; };
const act = (p) => p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return 'body'; return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24)}"`; });
/** Safari(WebKit)는 기본 설정에서 Tab이 입력 칸만 돈다. 모든 항목은 Option+Tab(설정 '각 항목 강조'와 같음) */
const TAB = (shift) => `${shift ? 'Shift+' : ''}${ENGINE === 'webkit' ? 'Alt+' : ''}Tab`;
async function tabRing(p, n, inside, shift = false) {
  let out = 0, lost = 0; const outs = new Set();
  for (let i = 0; i < n; i++) {
    await p.keyboard.press(TAB(shift));
    const r = await p.evaluate((sel) => { const e = document.activeElement; if (!e || e === document.body || e === document.documentElement) return 'body'; return [...document.querySelectorAll(sel)].some((c) => c.contains(e)) ? 'in' : `out:${e.tagName}.${e.className}`; }, inside);
    if (r === 'body') lost++; else if (r !== 'in') { out++; outs.add(r); }
  }
  return { out, lost, outs: [...outs].slice(0, 2) };
}
/** 캔버스·SVG에 그림이 있는지: 캔버스는 바탕과 다른 화소 비율, SVG는 그린 요소 수 */
const paintStat = (p) => p.evaluate(() => {
  const v = document.getElementById('gview') ?? document.querySelector('.graph');
  const cv = document.querySelector('#gview canvas, .graph canvas');
  let canvasInk = null;
  if (cv && cv.width) { try { const x = cv.getContext('2d'); const d = x.getImageData(0, 0, cv.width, cv.height).data; const b = [d[0], d[1], d[2]]; let n = 0; for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - b[0]) + Math.abs(d[i + 1] - b[1]) + Math.abs(d[i + 2] - b[2]) > 30) n++; canvasInk = n / (d.length / 16); } catch (e) { canvasInk = `err ${e.message}`; } }
  const svg = document.querySelector('#gview svg, .graph svg');
  return { canvasInk, svgShapes: svg ? svg.querySelectorAll('circle,path,line,text,rect,image').length : 0, nodes: document.querySelectorAll('.gnodes [tabindex], .gnodes button').length, w: v?.getBoundingClientRect().width ?? 0 };
});
/** 판의 변환 상태(확대 배율·이동). 별자리는 캔버스라 그린 결과로, 지도·도구는 svg 그룹 transform으로 본다 */
const viewState = (p) => p.evaluate(() => {
  const g = document.querySelector('#gview svg g[transform]');
  return { t: g?.getAttribute('transform')?.slice(0, 40) ?? null, hash: location.hash };
});

if (PARTS.includes('func')) {
  console.log(`\n# 기능 ${ENGINE}`);
  const perm = ENGINE === 'chromium' ? ['clipboard-read', 'clipboard-write'] : [];
  // --- 로그인·7일 기억·기억 안 함 ---
  {
    const ctx = await newCtx({ doLogin: false });
    const t0 = Date.now();
    const p = await login(ctx);
    const ms = Date.now() - t0;
    await ready(p);
    const st = await p.evaluate(() => {
      const keys = (s) => Object.keys(s).filter((k) => k.startsWith('vp'));
      const find = (s) => { for (const k of Object.keys(s)) { try { const v = JSON.parse(s.getItem(k)); if (v && v.exp && v.iat) return v; } catch {} } return null; };
      const v = find(localStorage) ?? find(sessionStorage);
      return { local: keys(localStorage), session: keys(sessionStorage), days: v ? (v.exp - v.iat) / 86400000 : null, h1: document.querySelector('h1')?.textContent.trim().slice(0, 20) };
    });
    ok('로그인 → 홈 본문(키 유도·복호화)', !!st.h1, `${ms}ms, h1 "${st.h1}"`);
    ok('7일 기억(localStorage exp-iat)', st.days && Math.abs(st.days - 7) < 0.01, `${st.days}일, local ${st.local.join(',')}`);
    // 새 탭에서도 로그인 유지
    const p2 = await open(ctx, 'posts/');
    ok('새 탭 로그인 유지', !new URL(p2.url()).pathname.endsWith('/login/'), p2.url().replace(BASE, '/'));
    // 로그아웃
    const lo = p2.locator('[data-logout], button:has-text("로그아웃")').first();
    if (await lo.count()) { await lo.click({ force: true }).catch(() => {}); await p2.waitForTimeout(600); }
    ok('로그아웃 → 로그인 화면', new URL(p2.url()).pathname.endsWith('/login/'), p2.url().replace(BASE, '/'));
    await ctx.close();
    const ctx2 = await newCtx({ doLogin: false });
    const p3 = await login(ctx2, { remember: false });
    const st2 = await p3.evaluate(() => ({ local: Object.keys(localStorage).filter((k) => !k.startsWith('vp-theme') && k.startsWith('vp')), session: Object.keys(sessionStorage).filter((k) => k.startsWith('vp')) }));
    ok('기억하지 않기 → sessionStorage만', st2.session.length > 0, `local ${st2.local.join(',') || '-'}, session ${st2.session.join(',')}`);
    await ctx2.close();
  }
  const ctx = await newCtx({ extra: {} });
  if (perm.length) await ctx.grantPermissions(perm, { origin: new URL(BASE).origin });
  // 클립보드는 엔진마다 권한 모델이 달라, 쓰기 호출을 가로채 값도 본다(실제 쓰기도 그대로 부름)
  await ctx.addInitScript(() => {
    window.__clip = [];
    try { const c = navigator.clipboard; if (c && c.writeText) { const orig = c.writeText.bind(c); c.writeText = (t) => { window.__clip.push(t); return orig(t).then((v) => { window.__clipOk = true; return v; }, (e) => { window.__clipErr = String(e); throw e; }); }; } } catch {}
  });
  const errs = [];
  // --- 검색 대화상자 ---
  {
    const p = await open(ctx, 'posts/', { sink: errs });
    await p.click('[data-open-search]');
    await p.waitForTimeout(250);
    await p.keyboard.type('트로피코');
    await p.waitForTimeout(900);
    const s = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return { open: !!d, modal: d ? d.matches(':modal') : false, hits: d ? d.querySelectorAll('a[href]').length : 0, focus: document.activeElement?.tagName }; });
    const ring = await tabRing(p, 24, 'dialog[open]');
    const ringB = await tabRing(p, 10, 'dialog[open]', true);
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    const closed = await p.evaluate(() => !document.querySelector('dialog[open]'));
    ok('검색: 원생 dialog 모달·결과', s.open && s.modal && s.hits > 0, `결과 링크 ${s.hits}, 초점 ${s.focus}`);
    ok('검색: Tab·Shift+Tab 가둠', ring.out + ringB.out === 0, `밖 ${ring.out + ringB.out}(${[...ring.outs, ...ringB.outs].join(',')}), 잃음 ${ring.lost + ringB.lost}`);
    ok('검색: Esc 닫힘', closed);
    await p.close();
  }
  // --- 사진 보기·장면 대화상자 ---
  const ctx375 = await newCtx({ w: 375 });
  for (const [name, route, opener, c] of [['사진 보기(블로그)', R.blog, 'button[data-gal]', ctx], ['사진 보기(보드)', 'board/', '#tiles .open', ctx], ['원문 전체 캡처(블로그)', R.blog, '[data-page-full], button:has-text("원문 전체")', ctx], ['장면 대화상자(릴스 375)', R.reel, '.prose button.seek', ctx375]]) {
    const p = await open(c, route, { sink: errs });
    const o = p.locator(opener).first();
    if (!(await o.count())) { ok(`${name}: 여는 단추`, false, `${opener} 없음`); await p.close(); continue; }
    await o.scrollIntoViewIfNeeded();
    // 키보드로 연다: Safari는 누른 단추에 초점을 주지 않아(플랫폼 관례) 닫은 뒤 돌아갈 자리가 없다. 탭으로 연 경우는 device에서 본다
    await o.focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(600);
    const s = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); const r = d?.getBoundingClientRect(); return { open: !!d, modal: d ? d.matches(':modal') : false, r: r ? [Math.round(r.width), Math.round(r.height)] : null, img: d ? [...d.querySelectorAll('img,video')].filter((m) => m.getBoundingClientRect().width > 10).length : 0 }; });
    const ring = await tabRing(p, 16, 'dialog[open]');
    const ringB = await tabRing(p, 8, 'dialog[open]', true);
    // 다음 장(→)
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    const after = await p.evaluate(() => ({ open: !!document.querySelector('dialog[open]'), a: document.activeElement?.tagName, scrollLock: getComputedStyle(document.documentElement).overflow + '/' + getComputedStyle(document.body).overflow }));
    ok(`${name}: 모달 열림·사진 보임`, s.open && s.modal && s.img > 0, `상자 ${s.r}, 보이는 사진 ${s.img}`);
    ok(`${name}: Tab 가둠(밖·잃음 0)`, ring.out + ringB.out === 0 && ring.lost + ringB.lost === 0, `밖 ${ring.out + ringB.out}(${[...ring.outs, ...ringB.outs].join(',')}), 잃음 ${ring.lost + ringB.lost}`);
    ok(`${name}: Esc 닫고 여는 단추로 초점`, !after.open && after.a === 'BUTTON', `${after.a}, overflow ${after.scrollLock}`);
    await p.close();
  }
  await ctx375.close();
  // --- 표 정렬 ---
  {
    const p = await open(ctx, 'posts/?view=table', { sink: errs });
    const th = p.locator('th[aria-sort] button, th button').first();
    const before = await p.evaluate(() => [...document.querySelectorAll('tbody tr')].slice(0, 3).map((r) => r.textContent.trim().slice(0, 20)).join('|'));
    let sorted = 'n/a', after = '';
    if (await th.count()) { await th.click(); await p.waitForTimeout(300); after = await p.evaluate(() => [...document.querySelectorAll('tbody tr')].slice(0, 3).map((r) => r.textContent.trim().slice(0, 20)).join('|')); sorted = await p.evaluate(() => [...document.querySelectorAll('th[aria-sort]')].map((t) => t.getAttribute('aria-sort')).filter((v) => v !== 'none').join(',')); }
    ok('표 정렬: 머리 단추 → 순서 바뀜·aria-sort', before !== after && sorted && sorted !== 'n/a', `aria-sort ${sorted}`);
    await p.close();
    // 종합 표 도구
    const q = await open(ctx, R.overview, { sink: errs });
    const tb = q.locator('.prose table th button, .table-tools button').first();
    if (await tb.count()) { const b0 = await q.evaluate(() => document.querySelector('.prose table tbody')?.textContent.slice(0, 80)); await tb.click(); await q.waitForTimeout(250); const b1 = await q.evaluate(() => document.querySelector('.prose table tbody')?.textContent.slice(0, 80)); ok('종합 표 정렬', b0 !== b1); }
    await q.close();
  }
  // --- 보드 담기·복사 ---
  {
    const p = await open(ctx, 'board/', { sink: errs });
    const picks = p.locator('#tiles .pick');
    for (const i of [0, 1, 2]) await picks.nth(i).click();
    await p.waitForTimeout(300);
    const n = await p.evaluate(() => document.querySelectorAll('#tiles .pick[aria-pressed="true"]').length);
    const copy = p.locator('[data-t-copy]').first();
    let clip = [], clipOk = null, clipErr = null, msg = '';
    if (await copy.count()) {
      await copy.click({ force: true }); await p.waitForTimeout(500);
      ({ clip, clipOk, clipErr, msg } = await p.evaluate(() => ({ clip: window.__clip, clipOk: window.__clipOk ?? null, clipErr: window.__clipErr ?? null, msg: document.getElementById('vp-live')?.textContent ?? '' })));
    }
    let read = null;
    if (ENGINE === 'chromium') read = await p.evaluate(() => navigator.clipboard.readText().catch((e) => `err ${e}`));
    ok('보드: 담기 3장', n === 3, `${n}장`);
    ok('보드: 복사 글(형식)', clip.length > 0 && /\n/.test(clip.at(-1) ?? ''), `${clip.length}회, ${(clip.at(-1) ?? '').length}자`);
    ok('보드: 클립보드 쓰기 성공 또는 실패 안내', clipOk === true || /복사/.test(msg), `ok ${clipOk}, err ${clipErr ?? '-'}, 알림 "${msg.slice(0, 30)}"${read !== null ? `, 읽기 ${String(read).length}자` : ''}`);
    await p.close();
    // 게시물 인용 복사
    const q = await open(ctx, R.blog, { sink: errs });
    const qb = q.locator('[data-copy]').first();
    if (await qb.count()) { await qb.scrollIntoViewIfNeeded(); await qb.click({ force: true }); await q.waitForTimeout(400); const c = await q.evaluate(() => ({ n: window.__clip.length, ok: window.__clipOk ?? null, err: window.__clipErr ?? null })); ok('게시물 복사 단추', c.n > 0 && (c.ok || c.err === null), JSON.stringify(c)); }
    await q.close();
  }
  // --- 영상(mp4 h264)·포스터·GIF 루프 ---
  {
    const p = await open(ctx, R.reel, { sink: errs });
    const v = await p.evaluate(async () => {
      const vid = [...document.querySelectorAll('video')].find((x) => !x.loop && x.getBoundingClientRect().width > 50) ?? document.querySelector('video');
      if (!vid) return { none: true };
      const poster = vid.getAttribute('poster');
      let posterOk = null;
      if (poster) posterOk = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth > 0); i.onerror = () => ok(false); i.src = poster; });
      vid.muted = true;
      let err = null;
      try { await vid.play(); } catch (e) { err = String(e); }
      await new Promise((r) => setTimeout(r, 1500));
      const r = { posterOk, err, t: vid.currentTime, ready: vid.readyState, vw: vid.videoWidth, vh: vid.videoHeight, src: (vid.currentSrc || '').slice(-30), mediaErr: vid.error?.code ?? null };
      vid.pause();
      return r;
    });
    ok('릴스 mp4 재생(h264)', !v.none && v.t > 0.3 && v.vw > 0 && !v.mediaErr, JSON.stringify(v));
    ok('릴스 포스터 사진', v.posterOk !== false, `poster ${v.posterOk}`);
    // 장면 띠: 장면 단추 → 영상 시각 이동
    const sc = p.locator('.strip button, [data-t], [data-seek]').first();
    if (await sc.count()) { await sc.scrollIntoViewIfNeeded(); await sc.click(); await p.waitForTimeout(500); }
    await p.close();
    const q = await open(ctx, R.blog, { sink: errs });
    const g = await q.evaluate(async () => {
      const vids = [...document.querySelectorAll('video[data-gif], video[loop]')];
      if (!vids.length) return { none: true };
      const x = vids[0]; x.scrollIntoView(); x.muted = true;
      try { await x.play(); } catch {}
      await new Promise((r) => setTimeout(r, 1200));
      return { n: vids.length, loop: x.loop, t: x.currentTime, paused: x.paused, vw: x.videoWidth, err: x.error?.code ?? null };
    });
    ok('GIF 루프 video 재생', !g.none && g.loop && g.vw > 0 && !g.err, JSON.stringify(g));
    await q.close();
  }
  // --- details 접힘 ---
  {
    const p = await open(ctx, R.product, { sink: errs });
    const d = await p.evaluate(async () => {
      const det = [...document.querySelectorAll('#main details')].find((x) => x.getBoundingClientRect().height > 0 && !x.open);
      if (!det) return { none: true };
      const h0 = det.getBoundingClientRect().height;
      det.querySelector('summary').click();
      await new Promise((r) => setTimeout(r, 200));
      const h1 = det.getBoundingClientRect().height;
      const open1 = det.open;
      det.querySelector('summary').click();
      await new Promise((r) => setTimeout(r, 200));
      // 펼침 표시 기호(::marker 또는 직접 그린 표시)가 엔진마다 두 번 나오지 않는지
      const s = getComputedStyle(det.querySelector('summary'));
      const mk = getComputedStyle(det.querySelector('summary'), '::marker').content;
      return { h0, h1, open1, closed: !det.open, display: s.display, listStyle: s.listStyleType, marker: mk };
    });
    ok('details 펼침·접힘', !d.none && d.open1 && d.h1 > d.h0 && d.closed, JSON.stringify(d));
    await p.close();
  }
  // --- 테마 메뉴 ---
  {
    const p = await open(ctx, '', { sink: errs });
    await p.click('[data-theme-btn]'); await p.waitForTimeout(300);
    const opt = p.locator('#theme-pop [data-set-theme="dark"]').first();
    const vis = await opt.isVisible();
    if (vis) await opt.click(); else info(`테마 팝오버 안 열림: ${await p.evaluate(() => document.getElementById('theme-pop').hidden)}`);
    await p.waitForTimeout(200);
    const t = await p.evaluate(() => ({ attr: document.documentElement.dataset.theme, bg: getComputedStyle(document.body).backgroundColor }));
    ok('테마 메뉴 → 다크', /dark/.test(t.attr ?? '') || /rgb\((1|2|3)\d,/.test(t.bg), JSON.stringify(t));
    await p.evaluate(() => localStorage.setItem('vp-theme', 'light'));
    await p.close();
  }
  // --- 테마: 첫 그리기 전 적용, 다른 탭 반영, 시스템 설정 추종(02 9절) ---
  {
    const c = await newCtx({ theme: 'light', themeInit: false });
    await c.addInitScript(() => {
      // body가 처음 생길 때(첫 그리기 전) html의 data-theme과 배경색을 적어 둔다
      new MutationObserver((ms, o) => { if (document.body) { window.__atBody = { theme: document.documentElement.getAttribute('data-theme'), surface: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() }; o.disconnect(); } }).observe(document, { childList: true, subtree: true });
    });
    const a = await open(c, 'posts/', { sink: errs });
    await a.evaluate(() => localStorage.setItem('vp-theme', 'dark'));
    await a.reload(); await ready(a);
    const first = await a.evaluate(() => window.__atBody);
    ok('테마: 저장한 다크가 body 전에 적용(깜박임 없음)', first?.theme === 'dark', JSON.stringify(first));
    const b2 = await open(c, '', { sink: errs });
    await a.evaluate(() => document.querySelector('[data-set-theme="light"]').click());
    await b2.waitForTimeout(400);
    const other = await b2.evaluate(() => document.documentElement.getAttribute('data-theme'));
    ok('테마: 다른 탭 반영(storage 이벤트)', other === 'light', `다른 탭 ${other}`);
    await a.evaluate(() => document.querySelector('[data-set-theme="system"]').click());
    await a.emulateMedia({ colorScheme: 'dark' });
    await a.waitForTimeout(300);
    const sys = await a.evaluate(() => ({ attr: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor }));
    ok('테마: 시스템 설정이면 OS 다크를 따라감', sys.attr === null && dark(sys.bg), JSON.stringify(sys));
    await c.close();
  }
  // --- 그래프 세 보기 ---
  for (const view of ['sky', 'map', 'tool']) {
    const p = await open(ctx, `graph/#view=${view}`, { sink: errs, wait: 2000 });
    const s = await paintStat(p);
    const drawn = view === 'sky' ? typeof s.canvasInk === 'number' && s.canvasInk > 0.01 : s.svgShapes > 20;
    ok(`그래프 ${view}: 그림`, drawn, JSON.stringify(s));
    // 확대(ctrl+휠)·끌기: 판 가운데에서
    const box = await p.locator('#gview').boundingBox();
    if (box && view !== 'map') {
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      const v0 = await viewState(p);
      const img0 = await p.locator('#gview').screenshot();
      await p.mouse.move(cx, cy);
      await p.keyboard.down('Control'); await p.mouse.wheel(0, -300); await p.keyboard.up('Control');
      await p.waitForTimeout(500);
      const img1 = await p.locator('#gview').screenshot();
      await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 60, cy + 30, { steps: 6 }); await p.mouse.up();
      await p.waitForTimeout(400);
      const img2 = await p.locator('#gview').screenshot();
      const v2 = await viewState(p);
      ok(`그래프 ${view}: ctrl+휠 확대·끌기로 판이 바뀜`, !img0.equals(img1) && !img1.equals(img2), `transform ${v0.t ?? '-'} → ${v2.t ?? '-'}`);
    }
    // 노드 선택 → 패널
    const node = p.locator('#gview [tabindex="0"]').first();
    if (await node.count()) {
      await node.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
      const panel = await p.evaluate(() => { const x = document.querySelector('.gpanel:not([hidden]), [data-panel]:not([hidden]), aside.panel'); const r = x?.getBoundingClientRect(); return r ? [Math.round(r.width), Math.round(r.height)] : null; });
      ok(`그래프 ${view}: 노드 선택 → 패널`, !!panel && panel[0] > 100, `${panel}`);
    }
    await p.close();
  }
  // 지도 1440: 패널을 열어도 고른 사람의 게시물 이름표가 패널 밑으로 들어가지 않음(8-5 넘김), 움직임 줄이기에서 확대·맞춤 단추가 들음
  for (const reduce of [true, false]) {
    const c = await newCtx({ extra: { reducedMotion: reduce ? 'reduce' : 'no-preference' } });
    const p = await open(c, 'graph/#view=map', { sink: errs, wait: 2000 });
    const tr = () => p.evaluate(() => document.querySelector('#gview svg > g')?.getAttribute('transform'));
    const t0 = await tr();
    await p.click('.gctl [data-zoom="in"]'); await p.waitForTimeout(700);
    const t1 = await tr();
    await p.click('.gctl [data-zoom="fit"]'); await p.waitForTimeout(700);
    const t2 = await tr();
    ok(`지도 확대·맞춤 단추가 판을 바꿈(움직임 줄이기 ${reduce ? '켬' : '끔'})`, t0 !== t1 && t1 !== t2, `${t0} → ${t1} → ${t2}`);
    const bad = [];
    for (const name of ['낚핑tv (부부낚시)', 'dalcom_cat', '라라의 맛있는 집밥']) {
      const t = p.locator('#gview svg text', { hasText: name }).first();
      const bb = await t.boundingBox();
      if (!bb) { bad.push(`${name}: 이름표 없음`); continue; }
      await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
      await p.mouse.move(1300, 880);
      await p.waitForTimeout(reduce ? 500 : 1200);
      const r = await p.evaluate(() => { const pl = document.getElementById('gpanel'); if (pl.hidden) return null; const left = pl.getBoundingClientRect().left; let right = 0; for (const t of document.querySelectorAll('#gview svg .node.hot text, #gview svg .node.is-sel text')) { const b = t.getBoundingClientRect(); if (b.width > 0 && getComputedStyle(t).opacity !== '0') right = Math.max(right, b.right); } return { left: Math.round(left), right: Math.round(right) }; });
      if (!r || r.right > r.left) bad.push(`${name}: ${JSON.stringify(r)}`);
      await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      await p.click('.gctl [data-zoom="fit"]'); await p.waitForTimeout(700);
    }
    ok(`지도 1440 패널: 고른 사람 이웃 이름표가 패널 왼쪽 안(움직임 줄이기 ${reduce ? '켬' : '끔'})`, bad.length === 0, bad.join(' | '));
    await c.close();
  }
  // 포인터 핀치(두 손가락 touch pointer, 엔진 공통 합성 이벤트)·8px 끌기 문턱: 375에서
  {
    const c2 = await newCtx({ w: 375, extra: { hasTouch: true, reducedMotion: 'reduce' } });
    {
      // 덩굴(375 지도): 확대·축소·맞춤 단추 없음, 끝까지 내리면 마지막 줄이 움직임 단추 위에 보임(04 11절)
      const p = await open(c2, 'graph/#view=map', { sink: errs, wait: 2000 });
      const v = await p.evaluate(async () => {
        const st = document.getElementById('gview'); st.scrollTop = st.scrollHeight; await new Promise((r) => setTimeout(r, 300));
        const zoomShown = [...document.querySelectorAll('.gctl [data-zoom]')].filter((b) => b.getClientRects().length).length;
        const nodes = [...st.querySelectorAll('svg .node:not(.off)')].map((n) => n.getBoundingClientRect()).filter((r) => r.height > 0);
        const last = Math.max(...nodes.map((r) => r.bottom));
        const ctl = document.querySelector('.gctl').getBoundingClientRect();
        return { vine: st.classList.contains('is-vine'), zoomShown, lastBottom: Math.round(last), ctlTop: Math.round(ctl.top) };
      });
      ok('그래프 지도 375(덩굴): 확대 단추 숨김, 마지막 줄이 조작 단추 위', v.vine && v.zoomShown === 0 && v.lastBottom <= v.ctlTop, JSON.stringify(v));
      await p.close();
    }
    for (const view of ['sky', 'tool']) {
      const p = await open(c2, `graph/#view=${view}`, { sink: errs, wait: 2000 });
      const r = await pinchAndDrag(p);
      ok(`그래프 ${view} 375: 두 손가락 핀치로 확대`, r.still && r.pinchChanged, JSON.stringify(r));
      ok(`그래프 ${view} 375: 6px 끌기는 누름(이동 없음), 20px 끌기는 이동`, !r.smallMoved && r.bigMoved, JSON.stringify(r));
      await p.close();
    }
    await c2.close();
  }
  // --- 필터 시트(375) ---
  {
    const c3 = await newCtx({ w: 375 });
    for (const [r, tog] of [['posts/', '[data-filters-toggle]'], ['board/', '[data-b-toggle]']]) {
      const p = await open(c3, r, { sink: errs });
      await p.click(tog); await p.waitForTimeout(450);
      const s = await p.evaluate(() => { const x = document.querySelector('[data-open="true"]'); const rr = x?.getBoundingClientRect(); return { open: !!x, r: rr ? [Math.round(rr.top), Math.round(rr.height), innerHeight] : null, inert: document.querySelectorAll('[inert]').length }; });
      const ring = await tabRing(p, 20, '[data-open="true"]');
      await p.keyboard.press('Escape'); await p.waitForTimeout(250);
      const closed = await p.evaluate(() => !document.querySelector('[data-open="true"]') && document.querySelectorAll('[inert]').length === 0);
      ok(`필터 시트 /${r}: 열림·가둠·Esc`, s.open && ring.out === 0 && closed, `${JSON.stringify(s)}, 밖 ${ring.out}`);
      await p.close();
    }
    await c3.close();
  }
  ok('기능 시나리오 콘솔·페이지 오류 0', errs.length === 0, errs.slice(0, 4).map((e) => `${e.where}: ${e.msg}`).join(' | '));
  report.funcErrs = errs;
  await ctx.close();
}

/** 판 위에서 두 손가락 핀치와 6px·20px 한 손가락 끌기. 판 그림이 바뀌었는지로 본다(움직임 줄이기 상태에서).
 *  Chromium은 CDP Input.dispatchTouchEvent(실제 다중 터치 → 브라우저가 포인터 이벤트를 만든다), Firefox·WebKit은 합성 PointerEvent(pointerType touch) */
async function pinchAndDrag(p) {
  const box = await p.locator('#gview').boundingBox();
  const shot = () => p.locator('#gview').screenshot();
  const cx = Math.round(box.x + box.width / 2), cy = Math.round(box.y + Math.min(box.height / 2, 250));
  let cdp = null;
  if (ENGINE === 'chromium') { try { cdp = await p.context().newCDPSession(p); } catch {} }
  const touch = async (frames) => {
    // frames: [[type, [[id,x,y],...]], ...]
    if (cdp) {
      for (const [type, pts] of frames) await cdp.send('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[type], touchPoints: type === 'up' ? [] : pts.map(([id, x, y]) => ({ id, x, y, radiusX: 8, radiusY: 8, force: 1 })) });
      return;
    }
    const evs = [];
    let prev = new Map();
    for (const [type, pts] of frames) {
      if (type === 'up') { for (const [id, [x, y]] of prev) evs.push(['pointerup', id, x, y]); prev = new Map(); continue; }
      for (const [id, x, y] of pts) { evs.push([prev.has(id) ? 'pointermove' : 'pointerdown', id, x, y]); prev.set(id, [x, y]); }
    }
    await p.evaluate((evs) => {
      for (const [type, id, x, y] of evs) {
        const t = document.elementFromPoint(x, y) ?? document.getElementById('gview');
        t.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true, buttons: type === 'pointerup' ? 0 : 1, button: type === 'pointermove' ? -1 : 0, width: 20, height: 20, pressure: type === 'pointerup' ? 0 : 0.5 }));
      }
    }, evs);
  };
  // 먼저 맞춤 배율에서 빈 곳(판 왼쪽 가장자리, 세로 가운데)에 6px 끌기(문턱 8px 아래: 누름으로 처리, 빈 곳이라 변화 없음)와 20px 끌기(이동)
  const bx = Math.round(box.x + 8), by = Math.round(box.y + box.height * 0.5);
  const s0 = await shot();
  await p.waitForTimeout(300);
  const s0b = await shot(); // 가만히 둔 판이 같은지(움직임이 남아 있으면 비교가 무의미)
  await touch([['down', [[1, bx, by]]], ['move', [[1, bx + 3, by]]], ['move', [[1, bx + 6, by]]], ['up', []]]);
  await p.waitForTimeout(400);
  const s1 = await shot();
  const f2 = [['down', [[1, bx, by]]]];
  for (let k = 1; k <= 5; k++) f2.push(['move', [[1, bx + 4 * k, by + 2 * k]]]);
  f2.push(['up', []]);
  await touch(f2);
  await p.waitForTimeout(400);
  const s2 = await shot();
  // 핀치: 두 점이 30px → 130px로 벌어짐
  const fr = [['down', [[1, cx - 15, cy], [2, cx + 15, cy]]]];
  for (let k = 1; k <= 10; k++) fr.push(['move', [[1, cx - 15 - 5 * k, cy], [2, cx + 15 + 5 * k, cy]]]);
  fr.push(['up', []]);
  await touch(fr);
  await p.waitForTimeout(500);
  const s3 = await shot();
  const hash = await p.evaluate(() => location.hash);
  if (process.env.XB_DEBUG) for (const [k, b] of Object.entries({ s0, s0b, s1, s2, s3 })) writeFileSync(`${process.env.XB_DEBUG}/${ENGINE}-${(await p.evaluate(() => /view=(\w+)/.exec(location.hash)?.[1] ?? 'sky'))}-${k}.png`, b);
  // 바뀐 화소 수(채널 합 차이 > 60). 글자 가장자리 1~2화소 흔들림은 변화로 보지 않는다(50화소 이하)
  const nd = async (a, b) => p.evaluate(async ([a, b]) => {
    const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
    const [x, y] = await Promise.all([load(a), load(b)]);
    const px = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const da = px(x), db = px(y); let n = 0;
    for (let i = 0; i < Math.min(da.length, db.length); i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 60) n++;
    return n;
  }, [`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`]);
  const n = { still: await nd(s0, s0b), small: await nd(s0b, s1), big: await nd(s1, s2), pinch: await nd(s2, s3) };
  return { still: n.still <= 50, smallMoved: n.small > 50, bigMoved: n.big > 50, pinchChanged: n.pinch > 50, px: n, via: cdp ? 'cdp-touch' : 'pointer', hash };
}

// ======================= device =======================
if (PARTS.includes('device')) {
  const profiles = ENGINE === 'webkit' ? [['iPhone 15', { ...devices['iPhone 15'], viewport: { width: 393, height: 852 } }], ['iPad (gen 7)', { ...devices['iPad (gen 7)'], viewport: { width: 820, height: 1180 } }]]
    : ENGINE === 'chromium' ? [['Pixel 7', devices['Pixel 7']]] : [];
  for (const [name, dev] of profiles) {
    console.log(`\n# 기기 ${name} (${ENGINE})`);
    const { defaultBrowserType, ...d } = dev;
    for (const theme of THEMES) {
      const ctx = await browser.newContext({ ...d, colorScheme: theme, reducedMotion: 'reduce' }); // 그림 비교가 움직임에 흔들리지 않게
      await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); } catch {} }, theme);
      await (await login(ctx)).close();
      const errs = [];
      // 전 쪽 가로 스크롤·배치
      const bad = [];
      const smallInputs = new Set();
      for (const r of routes) {
        const p = await open(ctx, r, { sink: errs });
        const m = await p.evaluate(layoutProbe);
        // iOS Safari는 글자 16px 미만 입력 칸에 초점이 가면 쪽을 확대한다
        for (const x of await p.evaluate(() => [...document.querySelectorAll('input,select,textarea')].filter((e) => !['checkbox', 'radio', 'hidden', 'range'].includes(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.id || e.name || e.className}:${getComputedStyle(e).fontSize}`))) smallInputs.add(x);
        if (m.sw > m.W || m.wide.length || m.overlap.some((o) => !o.layer) || m.clip.length || m.zero.length) bad.push({ r, sw: m.sw, W: m.W, wide: m.wide.slice(0, 2), overlap: m.overlap.filter((o) => !o.layer).slice(0, 2), clip: m.clip.slice(0, 2), zero: m.zero.slice(0, 2) });
        await p.close();
      }
      ok(`${name} ${theme}: ${routes.length}쪽 가로 스크롤·화면 밖·겹침·잘림·0 크기 0`, bad.length === 0, bad.slice(0, 4).map((b) => `${b.r || '/'} ${b.sw}/${b.W} wide${b.wide.length} ov${b.overlap.length} clip${b.clip.length} zero${b.zero.length}`).join(', '));
      report[`device-${name}-${theme}`] = bad;
      if (d.isMobile !== false && d.hasTouch) ok(`${name} ${theme}: 입력 칸 글자 16px 이상(iOS 초점 확대 없음)`, smallInputs.size === 0, [...smallInputs].join(', '));
      if (theme !== THEMES[0]) { await ctx.close(); continue; }
      const touchy = d.viewport.width < 600;
      // 메뉴(탭)
      if (touchy) {
        const p = await open(ctx, 'posts/', { sink: errs });
        await p.tap('[data-menu]'); await p.waitForTimeout(400);
        const m = await p.evaluate(() => { const x = document.getElementById('mobile-menu'); const r = x?.getBoundingClientRect(); return { open: x && !x.hidden, h: r ? Math.round(r.height) : 0, ih: innerHeight, links: x ? x.querySelectorAll('a').length : 0 }; });
        ok(`${name}: 메뉴 탭 → 전체 화면 메뉴`, m.open && m.links >= 7 && m.h >= m.ih - 80, JSON.stringify(m));
        if (SHOTS) { await p.screenshot({ path: path.join(SHOTS, `device-${name.replace(/\W+/g, '')}-menu.png`) }); }
        await p.tap('[data-menu]').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(300);
        // 필터 시트(탭) + 손잡이·바깥 닫기
        await p.tap('[data-filters-toggle]'); await p.waitForTimeout(450);
        const s = await p.evaluate(() => { const x = document.querySelector('[data-open="true"]'); const r = x?.getBoundingClientRect(); return { open: !!x, top: r ? Math.round(r.top) : null, h: r ? Math.round(r.height) : 0, ih: innerHeight, boxes: x ? x.querySelectorAll('input[type="checkbox"], button[aria-pressed]').length : 0 }; });
        ok(`${name}: 필터 시트 탭 열림`, s.open && s.boxes > 0, JSON.stringify(s));
        const cb = p.locator('[data-open="true"] input[type="checkbox"], [data-open="true"] button[aria-pressed]').first();
        if (await cb.count()) { await cb.tap({ force: true }); await p.waitForTimeout(300); }
        const closeBtn = p.locator('[data-open="true"] button:has-text("닫기"), [data-open="true"] [data-close], [data-open="true"] button[aria-label*="닫기"]').first();
        if (await closeBtn.count()) await closeBtn.tap(); else await p.keyboard.press('Escape');
        await p.waitForTimeout(400);
        const n = await p.evaluate(() => ({ closed: !document.querySelector('[data-open="true"]'), cards: document.querySelectorAll('#main .card, #main article, #main li a[href*="/p/"]').length }));
        ok(`${name}: 필터 적용 후 닫힘`, n.closed, JSON.stringify(n));
        await p.close();
        // 사진 밀기(사진 보기에서 왼쪽으로 밀기 → 다음 장)
        const q = await open(ctx, R.carousel, { sink: errs });
        const g = q.locator('button[data-gal]').first();
        if (await g.count()) {
          await g.scrollIntoViewIfNeeded(); await g.tap(); await q.waitForTimeout(500);
          const before = await q.evaluate(() => document.querySelector('dialog[open]')?.textContent.match(/\d+\s*\/\s*\d+/)?.[0] ?? document.querySelector('dialog[open] img')?.currentSrc?.slice(-20));
          const touched = await swipe(q, 'left');
          await q.waitForTimeout(500);
          const after = await q.evaluate(() => document.querySelector('dialog[open]')?.textContent.match(/\d+\s*\/\s*\d+/)?.[0] ?? document.querySelector('dialog[open] img')?.currentSrc?.slice(-20));
          if (touched) ok(`${name}: 사진 보기 밀어서 다음 장`, before && after && before !== after, `${before} → ${after}`);
          else { info(`${name}: 사진 밀기는 이 엔진에서 터치 이벤트를 만들 수 없어 확인 불가(실기기 목록 6번)`); report.untested = [...(report.untested ?? []), `${name} 사진 밀기`]; }
          if (SHOTS) await q.screenshot({ path: path.join(SHOTS, `device-${name.replace(/\W+/g, '')}-viewer.png`) });
        }
        await q.close();
        // 보드 담기(탭)
        const b = await open(ctx, 'board/', { sink: errs });
        const picks = b.locator('#tiles .pick');
        for (const i of [0, 1]) await picks.nth(i).tap();
        await b.waitForTimeout(300);
        const nb = await b.evaluate(() => ({ n: document.querySelectorAll('#tiles .pick[aria-pressed="true"]').length, bar: (() => { const x = document.querySelector('.b-bar, [data-b-bar], .tray'); const r = x?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom), innerHeight] : null; })() }));
        ok(`${name}: 보드 탭으로 담기`, nb.n === 2, JSON.stringify(nb));
        if (SHOTS) await b.screenshot({ path: path.join(SHOTS, `device-${name.replace(/\W+/g, '')}-board.png`) });
        await b.close();
      }
      // 그래프: 별자리 노드 탭 → 바닥 시트 높이, 핀치, 끌기
      for (const view of ['sky', 'map', 'tool']) {
        const p = await open(ctx, `graph/#view=${view}`, { sink: errs, wait: 2000 });
        const hs = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
        ok(`${name}: 그래프 ${view} 가로 스크롤 0`, hs[0] <= hs[1], hs.join('/'));
        // 노드 탭: 숨은 노드 단추(.gnodes)는 판 위 자리가 없어서, 별자리는 장부 줄(HTML), 지도·도구는 SVG 노드 상자 가운데를 누른다
        const nb = await p.evaluate((view) => {
          const cands = view === 'sky' ? [...document.querySelectorAll('.gsky__row:not(.is-none)')] : view === 'map' ? [...document.querySelectorAll('#gview svg .node:not(.off)')] : [...document.querySelectorAll('#gview svg .n.badge:not(.badge--empty), #gview svg .n.hub')];
          for (const e of cands) { const r = e.getBoundingClientRect(); if (r.width > 4 && r.top > 150 && r.bottom < innerHeight * 0.55 && r.left >= 0 && r.right <= innerWidth) return { x: r.left + r.width / 2, y: r.top + r.height / 2, c: e.getAttribute('class') }; }
          return null;
        }, view);
        if (nb) {
          await p.touchscreen.tap(nb.x, nb.y); await p.waitForTimeout(900);
          const sheet = await p.evaluate(() => { const x = document.getElementById('gpanel'); if (!x || x.hidden) return null; const r = x.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), ih: innerHeight, frac: +(r.height / innerHeight).toFixed(2), ctlHidden: [...document.querySelectorAll('.gctl [data-zoom]')].every((b) => !b.getClientRects().length || getComputedStyle(b).visibility === 'hidden' || getComputedStyle(b.parentElement).visibility === 'hidden') }; });
          if (touchy) ok(`${name}: 그래프 ${view} 노드 탭(${nb.c}) → 바닥 시트(약 40%), 판 단추 숨김`, sheet && sheet.frac > 0.3 && sheet.frac < 0.55 && sheet.top + sheet.h >= sheet.ih - 2 && sheet.ctlHidden, JSON.stringify(sheet));
          else ok(`${name}: 그래프 ${view} 노드 탭(${nb.c}) → 패널`, !!sheet, JSON.stringify(sheet));
          if (sheet && touchy) {
            // 손잡이 → 90%
            const hd = p.locator('#gpanel [aria-expanded]').first();
            if (await hd.count()) { await hd.tap(); await p.waitForTimeout(500); const h2 = await p.evaluate(() => +(document.getElementById('gpanel').getBoundingClientRect().height / innerHeight).toFixed(2)); ok(`${name}: 그래프 ${view} 시트 손잡이 → 90%`, h2 > 0.8, `${h2}`); await hd.tap(); await p.waitForTimeout(300); }
          }
          if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `device-${name.replace(/\W+/g, '')}-graph-${view}-sheet.png`) });
          await p.keyboard.press('Escape'); await p.waitForTimeout(400);
        } else ok(`${name}: 그래프 ${view} 누를 노드`, false, '판 위 노드 상자 없음');
        if (view !== 'map') {
          // 앞의 선택·Esc가 남긴 상태(선택 유지)를 지우고 처음 화면에서
          await p.goto(new URL(`graph/#view=${view}`, BASE).href); await p.reload(); await ready(p); await p.waitForTimeout(2000);
          const r = await pinchAndDrag(p);
          ok(`${name}: 그래프 ${view} 핀치 확대·8px 문턱 끌기`, r.still && r.pinchChanged && !r.smallMoved && r.bigMoved, JSON.stringify(r));
        }
        await p.close();
      }
      // 가로 회전: 세로로 열고 가로로 돌림
      if (touchy) {
        for (const r of ['', 'posts/', R.reel, 'graph/#view=sky']) {
          const p = await open(ctx, r, { sink: errs, wait: 800 });
          const { width, height } = d.viewport;
          await p.setViewportSize({ width: height, height: width });
          await p.waitForTimeout(700);
          const m = await p.evaluate(layoutProbe);
          ok(`${name}: 가로 회전 /${r} 가로 스크롤·화면 밖 0`, m.sw <= m.W && m.wide.length === 0, `${m.sw}/${m.W} ${m.wide.slice(0, 2).map((x) => x.s).join(',')}`);
          if (SHOTS && r === R.reel) await p.screenshot({ path: path.join(SHOTS, `device-${name.replace(/\W+/g, '')}-landscape-reel.png`) });
          await p.close();
        }
      }
      // WebKit 빌드 자체의 영상 조작 단추 그림 로드 실패("Button failed to load, iconName = pip-placard")는 사이트 오류가 아니다
      const real = errs.filter((e) => !(e.where.startsWith('zz-') && /404/.test(e.msg)) && !/Button failed to load, iconName/.test(e.msg));
      ok(`${name}: 콘솔·페이지 오류 0(404 쪽 자신의 404 제외)`, real.length === 0, real.slice(0, 4).map((e) => `${e.where}: ${e.msg}`).join(' | '));
      await ctx.close();
    }
  }
}

/** 한 손가락 밀기(터치 포인터 + touch 이벤트 둘 다: 사이트가 어느 쪽을 듣든) */
async function swipe(p, dir) {
  const d = await p.evaluate(() => { const x = document.querySelector('dialog[open]'); const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const dx = dir === 'left' ? -160 : 160;
  return p.evaluate(({ x, y, dx }) => {
    const t = document.elementFromPoint(x, y) ?? document.querySelector('dialog[open]');
    const pe = (type, cx) => t.dispatchEvent(new PointerEvent(type, { pointerId: 21, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: y, bubbles: true, cancelable: true, buttons: type === 'pointerup' ? 0 : 1 }));
    // 터치 이벤트: Chromium은 new Touch·new TouchEvent로 만든다. Playwright WebKit은 Touch 생성자가 막혀 있고(Illegal constructor)
    // TouchEvent 초기값도 받지 않아 만들 수 없다 → 포인터 이벤트만 보내고 결과를 '확인 불가'로 돌린다
    let canTouch = true;
    const T = (type, cx) => {
      if (!canTouch) return;
      try { const tt = new Touch({ identifier: 21, target: t, clientX: cx, clientY: y }); t.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : [tt], changedTouches: [tt], bubbles: true, cancelable: true })); } catch { canTouch = false; }
    };
    pe('pointerdown', x); T('touchstart', x);
    for (let k = 1; k <= 8; k++) { pe('pointermove', x + (dx * k) / 8); T('touchmove', x + (dx * k) / 8); }
    pe('pointerup', x + dx); T('touchend', x + dx);
    return canTouch;
  }, { ...d, dx });
}

if (browser) await browser.close();
if (SHOTS) for (const f of readdirSync(SHOTS)) if (f.startsWith('device-') && f.endsWith('.png')) toWebp(path.join(SHOTS, f));
if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
const fails = results.filter((r) => !r.ok).length;
console.log(`\n[${ENGINE}] ${results.length - fails}/${results.length} 통과`);
process.exit(fails ? 1 : 0);
