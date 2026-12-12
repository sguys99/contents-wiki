// 8-5 접근성 점검(헤드리스 Chrome, 로그인 뒤 복호화된 실제 화면). 암호화된 빌드를 astro preview로 띄운 뒤:
//   node a11y.mjs http://localhost:4329/contents-wiki/ [--part axe,struct] [--themes light,dark] [--only p/abc/,posts/] [--out x.json]
// 비밀번호는 --pw 또는 VP_SITE_PASSWORD(없으면 site/.env). 출력·파일에 쓰지 않는다.
// axe-core는 이 폴더 package.json에 정확한 버전으로 고정(4.14.1). 규칙 묶음 wcag2a·wcag2aa·wcag21a·wcag21aa·wcag22aa.
// 부분(--part, 쉼표, 기본 전부):
//   axe     전 쪽(고정 11 + 콘텐츠 101) × 테마 + 상태 화면(로그인·오류·잠금, 404, 그래프 세 보기·목록 판·주제, 게시물 표, 대화상자 열림) axe 위반
//   struct  쪽마다 main 1, h1 1, 제목 단계 건너뜀 0, nav 이름, lang, img alt 속성, video 이름, 이름 없는 단추·링크, 메뉴 aria-current,
//           인용 안 "새 창" 낭독 섞임, 아이콘 단추 이름
// 나머지 시나리오(키보드·움직임·리플로·접근성 트리)는 같은 폴더 a11y-scenarios.mjs.
import { chromium } from 'playwright-core';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://localhost:4329/contents-wiki/';
const ROOT = path.resolve(import.meta.dirname, '../../../..');
const dist = path.join(ROOT, 'site', 'dist');
const PARTS = flag('part', 'axe,struct,contrast').split(',');
const THEMES = flag('themes', 'light,dark').split(',');
const OUT = flag('out', null);
const PW = flag('pw', process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(ROOT, 'site', '.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})());
if (!PW) { console.error('비밀번호가 없습니다(--pw, VP_SITE_PASSWORD, site/.env)'); process.exit(2); }
const AXE = readFileSync(path.join(import.meta.dirname, 'node_modules/axe-core/axe.min.js'), 'utf8');
const AXE_VER = JSON.parse(readFileSync(path.join(import.meta.dirname, 'node_modules/axe-core/package.json'), 'utf8')).version;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// ---------- 쪽 목록 ----------
const pages = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory() && !['m', '_astro', '_data'].includes(e.name)) walk(f); else if (e.name === 'index.html') pages.push(path.relative(dist, path.dirname(f)).split(path.sep).join('/')); } })(dist);
let routes = pages.map((p) => (p ? `${p}/` : '')).filter((r) => r !== 'login/').sort();
if (flag('only')) routes = flag('only').split(',').map((r) => (r === '/' ? '' : r));
// 상태 화면: [이름, 주소, 동작(선택)]
const STATES = [
  ['404', 'zz-8-5-missing/'],
  ['graph-map', 'graph/#view=map'],
  ['graph-tool', 'graph/#view=tool'],
  ['graph-sky-list', 'graph/#list=1'],
  ['graph-map-topic', 'graph/#view=map&mode=topic'],
  ['graph-tool-list-topic', 'graph/#view=tool&mode=topic&list=1'],
  ['graph-node-panel', 'graph/', async (p) => { await p.locator('#gview [tabindex="0"]').first().press('Enter'); await p.waitForTimeout(800); }],
  ['posts-table', 'posts/?view=table'],
  ['posts-empty', 'posts/?q=zzzzzz'],
  ['search-open', '', async (p) => { await p.keyboard.press('/'); await p.waitForTimeout(300); await p.keyboard.type('트로피코'); await p.waitForTimeout(900); }],
  ['theme-pop', '', async (p) => { await p.click('[data-theme-btn]'); await p.waitForTimeout(250); }],
  ['board-picked', 'board/', async (p) => { const b = p.locator('#tiles .pick'); for (const i of [0, 2]) await b.nth(i).click(); await p.waitForTimeout(300); }],
  ['viewer-open', 'board/', async (p) => { await p.locator('#tiles .open').first().click(); await p.waitForTimeout(500); }],
  ['viewer-gif', 'p/0aa5c05545d3/', async (p) => { await p.locator('button[data-gal]:has(video[data-gif])').first().click(); await p.waitForTimeout(800); }],
  ['mobile-menu', '', async (p) => { await p.setViewportSize({ width: 375, height: 800 }); await p.click('[data-menu]'); await p.waitForTimeout(400); }],
  ['posts-filter-sheet', 'posts/', async (p) => { await p.setViewportSize({ width: 375, height: 800 }); await p.click('[data-filters-toggle]'); await p.waitForTimeout(400); }],
  // 복호화 실패(봉투 한 글자 바꿈)·데이터 실패(목록 데이터 끊음) 상태 화면(01 6.3)
  ['decrypt-fail', 'p/0aa5c05545d3/', null, async (p) => { await p.route('**/p/0aa5c05545d3/', async (r) => { const res = await r.fetch(); let body = await res.text(); body = body.replace(/(id="vp-payload">.{80})(.)/, (m, a, c) => a + (c === 'A' ? 'B' : 'A')); await r.fulfill({ response: res, body }); }); }],
  ['data-fail', 'posts/', null, async (p) => { await p.route('**/_data/posts.vpe*', (r) => r.abort()); }],
];

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const findings = [];
const add = (part, where, theme, rule, msg, n = 1) => findings.push({ part, where, theme, rule, msg, n });
const stats = { axeVersion: AXE_VER, tags: TAGS, pages: routes.length, states: STATES.length, runs: 0 };

async function loginCtx(theme, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme, bypassCSP: true, ...extra });
  await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); } catch {} }, theme);
  const p = await ctx.newPage();
  await p.goto(new URL('login/', BASE).href);
  await p.fill('#login-id', 'admin');
  await p.fill('#login-pw', PW);
  await p.click('#login-form button[type="submit"]');
  await p.waitForURL((u) => !u.pathname.endsWith('/login/'), { timeout: 20000 });
  return { ctx, p };
}
const ready = (p) => p.waitForFunction(() => { const m = document.getElementById('main'); return !location.pathname.endsWith('/login/') && m && !m.hasAttribute('aria-busy') && !document.getElementById('vp-payload') && !document.querySelector('[aria-busy="true"]'); }, null, { timeout: 20000 }).catch(() => {});

async function runAxe(p) {
  await p.evaluate(AXE);
  return p.evaluate(async (tags) => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] });
    const pick = (list) => list.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ t: n.target.join(' '), s: n.failureSummary?.split('\n').slice(1, 3).join(' / ').slice(0, 240), html: n.html.slice(0, 160) })) }));
    return { violations: pick(r.violations), incomplete: pick(r.incomplete) };
  }, TAGS);
}

const struct = (p) => p.evaluate(() => {
  const out = [];
  const vis = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const hiddenFromAT = (e) => !!e.closest('[hidden],[aria-hidden="true"],[inert]') || (e.closest('dialog') && !e.closest('dialog').open);
  if (document.documentElement.lang !== 'ko') out.push(['lang', `html lang="${document.documentElement.lang}"`]);
  const mains = [...document.querySelectorAll('main,[role="main"]')];
  if (mains.length !== 1) out.push(['main', `main ${mains.length}개`]);
  const modal = !!document.querySelector('main[inert], dialog[open], [aria-modal="true"]');
  const h1 = [...document.querySelectorAll('h1')].filter((h) => !hiddenFromAT(h));
  if (h1.length !== 1 && !modal) out.push(['h1', `h1 ${h1.length}개: ${h1.map((h) => h.textContent.trim().slice(0, 20)).join(' | ')}`]);
  let prev = 0;
  for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')) {
    if (hiddenFromAT(h)) continue;
    const lv = h.getAttribute('aria-level') ? Number(h.getAttribute('aria-level')) : Number(h.tagName[1]);
    if (prev && lv > prev + 1) out.push(['heading-skip', `h${prev} → h${lv} "${h.textContent.trim().slice(0, 30)}"`]);
    prev = lv;
  }
  for (const n of document.querySelectorAll('nav,[role="navigation"]')) if (!hiddenFromAT(n) && !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')) out.push(['nav-name', n.className || 'nav']);
  // 같은 이름의 같은 종류 랜드마크(보이는 것만)
  const lm = {};
  for (const n of document.querySelectorAll('nav,aside,section[aria-label],section[aria-labelledby],[role="region"],[role="search"],form[aria-label]')) {
    if (hiddenFromAT(n) || !vis(n)) continue;
    const name = n.getAttribute('aria-label') ?? document.getElementById(n.getAttribute('aria-labelledby') ?? '')?.textContent?.trim() ?? '';
    const k = `${n.tagName}:${name}`; lm[k] = (lm[k] ?? 0) + 1;
  }
  for (const [k, c] of Object.entries(lm)) if (c > 1) out.push(['landmark-dup', `${k} ${c}개`]);
  for (const i of document.querySelectorAll('img')) if (!i.hasAttribute('alt') && !hiddenFromAT(i)) out.push(['img-alt', i.getAttribute('src')?.slice(-40) ?? '']);
  for (const v of document.querySelectorAll('video')) {
    if (hiddenFromAT(v)) continue;
    const name = v.getAttribute('aria-label') || v.getAttribute('aria-labelledby') || v.getAttribute('title');
    if (!name) out.push(['video-name', `${v.getAttribute('src')?.slice(-30) ?? ''} ${v.loop ? 'loop' : ''}`]);
  }
  for (const b of document.querySelectorAll('button,a[href],[role="button"],[role="tab"],[role="link"]')) {
    if (hiddenFromAT(b)) continue;
    const name = (b.getAttribute('aria-label') || (b.getAttribute('aria-labelledby') && document.getElementById(b.getAttribute('aria-labelledby'))?.textContent) || b.textContent || b.getAttribute('title') || b.querySelector('img[alt]')?.getAttribute('alt') || '').trim();
    if (!name) out.push(['no-name', b.outerHTML.slice(0, 100)]);
  }
  // 인용 안 화면 읽기 전용 글자
  for (const q of document.querySelectorAll('blockquote .sr')) out.push(['quote-sr', `"${q.textContent.trim()}" in blockquote`]);
  // 메뉴 aria-current
  const cur = [...document.querySelectorAll('.nav a[aria-current]')].map((a) => `${a.textContent}:${a.getAttribute('aria-current')}`);
  return { out, cur, path: location.pathname };
});

// 대비: 보이는 글자(HTML·SVG text) 글자색 × 조상 불투명도 대 배경(조상 배경색을 겹쳐 계산). 사진·영상·캔버스 위 글자는 따로 센다.
// 비활성(:disabled, aria-disabled) 글자는 1.4.3 예외라 뺀다. 입력 칸·선택 상자 테두리는 3:1(1.4.11).
const contrast = (p) => p.evaluate(() => {
  const parse = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
  const ratio = (x, y) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const rootBg = parse(getComputedStyle(document.body).backgroundColor)?.a ? parse(getComputedStyle(document.body).backgroundColor) : parse(getComputedStyle(document.documentElement).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 };
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; }
    }
    let acc = { ...rootBg, a: 1 };
    for (const c of stack.reverse()) acc = blend(c, acc);
    return acc;
  };
  const opac = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const media = [...document.querySelectorAll('img,video,canvas,svg image')].filter((m) => m.getClientRects().length).map((m) => [m, m.getBoundingClientRect()]);
  const overMedia = (el, r) => { const cx = r.left + r.width / 2, cy = r.top + r.height / 2; return media.some(([m, mr]) => !m.contains(el) && !el.contains(m) && cx >= mr.left && cx <= mr.right && cy >= mr.top && cy <= mr.bottom && !hasOwnBg(el, m)); };
  const hasOwnBg = (el, m) => { for (let e = el; e && !e.contains(m); e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a >= 0.9) return true; } return false; };
  const out = { fails: [], overMedia: 0, checked: 0, min: 99, borders: [], dimmed: 0 };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (!el || seen.has(el)) continue; seen.add(el);
    if (el.closest('[hidden],.sr,[aria-hidden="true"] .sr,noscript,template,script,style,title,desc') || el.closest('dialog:not([open])')) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none') continue;
    const o = opac(el);
    if (o < 0.05) continue; // 들어오기 전·숨김 상태
    const svg = el instanceof SVGElement;
    let fg = parse(svg ? cs.fill : cs.color);
    if (!fg) continue;
    if (svg) fg.a *= Number(cs.fillOpacity || 1);
    fg = { ...fg, a: fg.a * o };
    if (overMedia(el, r)) { out.overMedia++; continue; }
    // 그래프에서 노드를 고르면 이웃이 아닌 노드를 흐리게 한다(04 17절 가리킴 13~20%). 선택 밖 표시라 비활성으로 보고 따로 센다
    if (o < 0.6 && el.closest('#gview') && /node=/.test(location.hash)) { out.dimmed = (out.dimmed ?? 0) + 1; continue; }
    let bg = bgOf(el);
    // SVG 글자는 아래 도형(배지 사각형 등)의 채움이 배경이다
    if (svg) {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      for (const u of document.elementsFromPoint(cx, cy)) {
        if (u === el || el.contains(u) || u.tagName === 'text' || u.tagName === 'tspan') continue;
        if (!(u instanceof SVGGeometryElement)) break;
        if (u.tagName === 'line' || u.tagName === 'polyline') continue; // 선은 채움 면이 없다
        const us = getComputedStyle(u); const f = parse(us.fill);
        if (f && f.a * Number(us.fillOpacity || 1) * opac(u) >= 0.9) { bg = { ...f, a: 1 }; break; }
      }
    }
    const k = ratio(blend(fg, bg), bg);
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;
    out.checked++;
    if (el.closest(':disabled,[aria-disabled="true"]')) continue;
    out.min = Math.min(out.min, k);
    if (k < need - 0.005) out.fails.push(`${k.toFixed(2)}<${need} "${n.textContent.trim().slice(0, 24)}" ${el.tagName.toLowerCase()}.${(el.className?.baseVal ?? el.className ?? '').toString().split(' ')[0]}${o < 1 ? ` op${o.toFixed(2)}` : ''}`);
  }
  // 입력 칸 테두리 3:1
  for (const i of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')) {
    if (!i.getClientRects().length || i.closest('[hidden]')) continue;
    // 검색 대화상자 입력 칸은 테두리 대신 돋보기·안내 글자·아래 2px 초점 줄로 보인다(열면 늘 초점, 8-5 받아들임)
    if (i.id === 'q-global') continue;
    // 테두리를 감싼 틀이 그리면(그래프 찾기 칸) 두 단계 위까지 본다
    let box = i; let cs = getComputedStyle(i);
    for (let k = 0; k < 2 && !(parseFloat(cs.borderBottomWidth) > 0) && box.parentElement; k++) { box = box.parentElement; cs = getComputedStyle(box); }
    const bw = parseFloat(cs.borderBottomWidth);
    const bc = parse(cs.borderBottomColor);
    const bg = bgOf(box.parentElement);
    const k = bw > 0 && bc ? ratio(blend(bc, bg), bg) : 0;
    if (k < 3) out.borders.push(`${k.toFixed(2)} ${i.tagName.toLowerCase()}#${i.id}.${i.className}`);
  }
  return out;
});

async function checkContrast(p, where, theme) {
  const c = await contrast(p);
  stats.contrast ??= { checked: 0, overMedia: 0, dimmed: 0, min: {} };
  stats.contrast.checked += c.checked; stats.contrast.overMedia += c.overMedia; stats.contrast.dimmed = (stats.contrast.dimmed ?? 0) + c.dimmed;
  stats.contrast.min[theme] = Math.min(stats.contrast.min[theme] ?? 99, c.min);
  for (const f of c.fails) add('contrast', where, theme, 'text', f);
  for (const f of c.borders) add('contrast', where, theme, 'border', f);
}

for (const theme of THEMES) {
  const { ctx, p } = await loginCtx(theme);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  for (const r of routes) {
    await p.goto(new URL(r, BASE).href, { waitUntil: 'load' });
    await ready(p); await p.waitForTimeout(r.startsWith('graph') ? 3500 : 250);
    const where = `/${r}`;
    if (PARTS.includes('axe')) {
      const a = await runAxe(p); stats.runs++;
      for (const v of a.violations) add('axe', where, theme, v.id, `${v.impact} ${v.help}: ${v.nodes.slice(0, 3).map((n) => `${n.t} (${n.s})`).join(' ; ')}`, v.nodes.length);
      for (const v of a.incomplete) if (!['color-contrast'].includes(v.id) || theme === 'light') add('axe-incomplete', where, theme, v.id, `${v.help}: ${v.nodes.slice(0, 2).map((n) => n.t).join(' ; ')}`, v.nodes.length);
    }
    if (PARTS.includes('contrast')) await checkContrast(p, where, theme);
    if (PARTS.includes('struct') && theme === THEMES[0]) {
      const s = await struct(p);
      for (const [rule, msg] of s.out) add('struct', where, theme, rule, msg);
      (stats.current ??= {})[where] = s.cur.join(',');
    }
    process.stdout.write('.');
  }
  // 상태 화면
  if (!flag('only')) for (const [name, url, act, pre] of STATES) {
    const pg = await ctx.newPage();
    if (pre) await pre(pg);
    await pg.goto(new URL(url, BASE).href, { waitUntil: 'load' });
    await ready(pg); await pg.waitForTimeout(url.startsWith('graph') ? 3500 : 400);
    try { if (act) await act(pg); } catch (e) { add('state', name, theme, 'action', e.message.split('\n')[0]); }
    if (PARTS.includes('axe')) {
      const a = await runAxe(pg); stats.runs++;
      for (const v of a.violations) add('axe', `state:${name}`, theme, v.id, `${v.impact} ${v.help}: ${v.nodes.slice(0, 3).map((n) => `${n.t} (${n.s})`).join(' ; ')}`, v.nodes.length);
    }
    if (PARTS.includes('contrast')) await checkContrast(pg, `state:${name}`, theme);
    if (PARTS.includes('struct') && theme === THEMES[0]) for (const [rule, msg] of (await struct(pg)).out) add('struct', `state:${name}`, theme, rule, msg);
    await pg.close();
    process.stdout.write('s');
  }
  for (const e of errs) add('pageerror', '-', theme, 'pageerror', e);
  await ctx.close();
}
// 로그인 화면(로그인 전): 기본·틀린 비밀번호·잠금
{
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme, bypassCSP: true });
    await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); } catch {} }, theme);
    const p = await ctx.newPage();
    for (const [name, act] of [
      ['login', null],
      ['login-error', async () => { await p.fill('#login-id', 'admin'); await p.fill('#login-pw', 'x'); await p.click('#login-form button[type="submit"]'); await p.waitForTimeout(2500); }],
      ['login-locked', async () => { await p.evaluate(() => localStorage.setItem('vp-login-fails', JSON.stringify({ n: 5, until: Date.now() + 30000 }))); await p.reload(); await p.waitForTimeout(600); }],
      ['login-reason', async () => { await p.goto(new URL('login/?reason=expired', BASE).href); await p.waitForTimeout(400); }],
    ]) {
      if (!act) { await p.goto(new URL('login/', BASE).href); await p.waitForTimeout(400); } else await act();
      if (PARTS.includes('axe')) { const a = await runAxe(p); stats.runs++; for (const v of a.violations) add('axe', `state:${name}`, theme, v.id, `${v.impact} ${v.help}: ${v.nodes.slice(0, 3).map((n) => `${n.t} (${n.s})`).join(' ; ')}`, v.nodes.length); }
      if (PARTS.includes('contrast')) await checkContrast(p, `state:${name}`, theme);
      if (PARTS.includes('struct') && theme === THEMES[0]) for (const [rule, msg] of (await struct(p)).out) add('struct', `state:${name}`, theme, rule, msg);
    }
    await ctx.close();
  }
}
await browser.close();
console.log('');
// 요약: 규칙별 쪽 수
const byRule = {};
for (const f of findings) { const k = `${f.part} ${f.rule}`; (byRule[k] ??= { pages: new Set(), nodes: 0, ex: f }).pages.add(`${f.where}@${f.theme}`); byRule[k].nodes += f.n; }
if (stats.contrast) console.log(`대비: 글자 ${stats.contrast.checked}곳, 사진·캔버스 위 ${stats.contrast.overMedia}곳·그래프 선택 밖 흐림 ${stats.contrast.dimmed}곳 제외, 최소 ${JSON.stringify(stats.contrast.min)}`);
console.log(`axe-core ${AXE_VER} (${TAGS.join(',')}), 쪽 ${routes.length} + 상태 ${STATES.length + 4}, 실행 ${stats.runs}`);
for (const [k, v] of Object.entries(byRule).sort()) console.log(`${k}: ${v.pages.size}곳, 노드 ${v.nodes} — 예 ${v.ex.where}@${v.ex.theme} ${v.ex.msg.slice(0, 300)}`);
const fails = findings.filter((f) => f.part !== 'axe-incomplete').length;
console.log(fails ? `결과: 문제 ${fails}건` : '결과: 통과(axe 위반 0, 구조 문제 0)');
if (OUT) writeFileSync(OUT, JSON.stringify({ stats, findings }, null, 1));
process.exit(fails ? 1 : 0);
