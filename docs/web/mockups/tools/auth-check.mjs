// 7-12 로그인·암호화 점검(헤드리스 Chrome). 암호화된 빌드(npm run build)를 astro preview로 띄운 뒤:
//   node auth-check.mjs http://127.0.0.1:4329/contents-wiki-site/ --dist ../../../../site/dist [--shots out] [--crawl] [--pw 값]
// 비밀번호는 --pw 또는 환경 변수 VP_SITE_PASSWORD(없으면 site/.env). 출력에 비밀번호를 쓰지 않는다.
// 점검: 로그인 전 직접 주소 → 로그인(next·reason), 틀린 id·pw 문구와 키 미저장, 5번 실패 잠금·다시 열기·풀림, 맞는 로그인 → next(해시 포함),
//       7일 기억(exp-iat), 기억하지 않기(sessionStorage, 새 탭 로그인), 이미 로그인, next 검사, 로그아웃(두 저장소·담기 목록, 다른 탭 잠김),
//       세션 만료(시계 8일 뒤), 비밀번호 변경(kid 다름), 복호화 실패(봉투 1바이트 변조, 키 유지), 데이터 복호화 실패(목록·검색 영역만),
//       WebCrypto 없음, 전 페이지 순회(콘솔 오류 0, 제목 복원, 복호화 시간·첫 그리기)
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const has = (k) => argv.includes(`--${k}`);
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://127.0.0.1:4329/contents-wiki-site/';
const basePath = new URL(BASE).pathname;
const dist = path.resolve(flag('dist', path.join(import.meta.dirname, '../../../../site/dist')));
const shots = flag('shots', null);
const PW = flag('pw', process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(dist, '..', '.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})());
if (!PW) { console.error('비밀번호가 없습니다(--pw, VP_SITE_PASSWORD, site/.env)'); process.exit(2); }

const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const newCtx = (o = {}) => browser.newContext({ viewport: { width: 1440, height: 900 }, ...o });
const watch = (page, bag) => {
  page.on('console', (m) => { if (m.type() === 'error') bag.push(`console: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => bag.push(`pageerror: ${e.message}`));
};
const storage = (page) => page.evaluate(() => ({ local: localStorage.getItem('vp-key'), session: sessionStorage.getItem('vp-key'), fails: localStorage.getItem('vp-login-fails'), picks: localStorage.getItem('vp-board-picks') }));
const ready = (page) => page.waitForFunction(() => { const m = document.getElementById('main'); return !location.pathname.endsWith('/login/') && m && !m.hasAttribute('aria-busy') && !document.getElementById('vp-payload'); }, null, { timeout: 15000 });
async function login(page, { id = 'admin', pw = PW, remember = true } = {}) {
  await page.fill('#login-id', id);
  await page.fill('#login-pw', pw);
  if (!remember) await page.uncheck('#login-remember');
  await page.click('#login-form button[type="submit"]');
}

// 페이지 목록(dist에서)
const pages = [];
(function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory() && e.name !== 'm' && e.name !== '_astro' && e.name !== '_data') walk(f); else if (e.name === 'index.html') pages.push(path.relative(dist, path.dirname(f)).split(path.sep).join('/')); } })(dist);
const routes = pages.map((p) => (p ? `${p}/` : '')).sort();
const postPage = routes.find((r) => r.startsWith('p/') && readFileSync(path.join(dist, r, 'index.html'), 'utf8').includes('PostPage'));

// ---------- 1. 로그인 전 직접 주소 ----------
let ctx = await newCtx();
let page = await ctx.newPage();
const errs = [];
watch(page, errs);
const target = `${basePath}${postPage}#img-001`;
const resp = await page.goto(new URL(target, BASE).href);
await page.waitForURL(/\/login\//);
const u = new URL(page.url());
ok('로그인 전 직접 주소 → 로그인', u.pathname === `${basePath}login/` && u.searchParams.get('next') === target && u.searchParams.get('reason') === 'none', `${u.pathname}?next=…&reason=${u.searchParams.get('reason')}`);
const raw = await (await fetch(new URL(target, BASE).href)).text();
ok('로그인 전 응답 본문은 봉투(제목 일반 문구)', raw.includes('id="vp-payload"') && raw.includes('<title>VANAPLACE 위키</title>'));
ok('reason=none 안내 줄 없음', await page.locator('#login-reason').isHidden());
if (shots) await shoot(page, 'login', 'normal');

// ---------- 2. 틀린 id·pw ----------
await login(page, { pw: `${PW}!` });
await page.waitForFunction(() => /남은 시도 4번/.test(document.getElementById('login-alert').textContent));
const msg1 = await page.textContent('#login-alert');
let st = await storage(page);
ok('틀린 비밀번호 문구·키 미저장', msg1 === '아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 4번.' && !st.local && !st.session, msg1);
ok('틀린 뒤 비밀번호 칸 aria-invalid·초점', await page.evaluate(() => document.activeElement?.id === 'login-pw' && document.getElementById('login-pw').getAttribute('aria-invalid') === 'true'));
if (shots) await shoot(page, 'login', 'wrong');
await login(page, { id: 'Admin' });
await page.waitForFunction(() => /남은 시도 3번/.test(document.getElementById('login-alert').textContent));
ok('틀린 아이디도 같은 문구', (await page.textContent('#login-alert')) === '아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 3번.');

// ---------- 3. 잠금 ----------
for (const n of [2, 1]) { await login(page, { pw: 'x' }); await page.waitForFunction((n) => document.getElementById('login-alert').textContent.includes(`남은 시도 ${n}번`), n); }
await login(page, { pw: 'x' });
await page.waitForFunction(() => /잠시 잠갔습니다/.test(document.getElementById('login-alert').textContent));
ok('5번째 실패 → 30초 잠금, 입력 비활성', await page.evaluate(() => ['login-id', 'login-pw', 'login-remember'].every((i) => document.getElementById(i).disabled)), await page.textContent('#login-alert'));
await page.reload();
await page.waitForTimeout(300);
ok('다시 열어도 잠금 유지', /초 뒤에 다시 시도할 수 있습니다/.test(await page.textContent('#login-alert')) && await page.isDisabled('#login-pw'));
// 잠금 끝을 2초 뒤로 당겨 풀림 확인
await page.evaluate(() => localStorage.setItem('vp-login-fails', JSON.stringify({ n: 5, until: Date.now() + 1500 })));
await page.reload();
await page.waitForFunction(() => document.getElementById('login-alert').textContent === '다시 시도할 수 있습니다.', null, { timeout: 5000 });
ok('잠금 풀림 → 입력 가능, 아이디 칸 초점', !(await page.isDisabled('#login-pw')) && await page.evaluate(() => document.activeElement?.id === 'login-id'));

// ---------- 4. 맞는 로그인 → next ----------
const t0 = Date.now();
await login(page);
await page.waitForURL((x) => x.pathname === `${basePath}${postPage}`, { timeout: 10000 });
await ready(page);
const kdfMs = Date.now() - t0;
st = await storage(page);
const rec = JSON.parse(st.local ?? '{}');
ok('맞는 로그인 → next로(해시 포함)', page.url().endsWith(target.slice(basePath.length)), page.url().slice(-30));
ok('7일 기억: localStorage, exp-iat = 604800000', rec.exp - rec.iat === 604800000 && !st.session && rec.k?.length === 43, `kid ${rec.kid}`);
ok('실패 기록 지움', !st.fails);
ok('제목 복원', (await page.title()) !== 'VANAPLACE 위키', await page.title());
ok('저장된 값에 비밀번호 없음', !JSON.stringify(st).includes(PW));
console.log(`  로그인 제출 → next 페이지 본문까지 ${kdfMs}ms(키 유도 600,000회 포함)`);

// ---------- 5. 이미 로그인 ----------
await page.goto(new URL(`login/?next=${encodeURIComponent(`${basePath}posts/`)}`, BASE).href);
await page.waitForURL((x) => x.pathname === `${basePath}posts/`);
ok('이미 로그인 → 폼 없이 next', true);
for (const [bad, label] of [['https://example.com/x', '바깥 주소'], ['//example.com/', '//'], [`${basePath}login/`, '로그인 자신']]) {
  await page.goto(new URL(`login/?next=${encodeURIComponent(bad)}`, BASE).href);
  await page.waitForURL((x) => !x.pathname.endsWith('/login/'));
  ok(`next 검사: ${label} → 홈`, new URL(page.url()).pathname === basePath && new URL(page.url()).host === new URL(BASE).host);
}

// ---------- 6. 전 페이지 순회 ----------
const perf = [];
const crawlErr = [];
if (has('crawl')) {
  const p2 = await ctx.newPage();
  const bag = [];
  watch(p2, bag);
  for (const r of routes) {
    if (r === 'login/') continue;
    bag.length = 0;
    await p2.goto(new URL(r, BASE).href, { waitUntil: 'load' });
    if (r === '') { /* 홈 */ }
    try { await ready(p2); } catch { crawlErr.push(`${r}: 복호화 안 됨`); continue; }
    await p2.waitForTimeout(r.startsWith('p/') ? 150 : 600);
    const m = await p2.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
      const u = window.__vpUnlock;
      return { title: document.title, decrypt: u?.decryptMs ?? null, ready: u?.readyAt ?? null, fcp, dcl: nav?.domContentLoadedEventEnd ?? null, bytes: u?.bytes ?? 0, fail: !!document.querySelector('#main .state'), mainLen: document.getElementById('main').innerHTML.length };
    });
    if (bag.length) crawlErr.push(`${r}: ${bag.join(' | ')}`);
    if (m.fail || m.mainLen < 50) crawlErr.push(`${r}: 본문 없음`);
    if (r !== '' && m.title === 'VANAPLACE 위키') crawlErr.push(`${r}: 제목이 일반 문구 그대로`);
    perf.push({ r, ...m });
  }
  ok(`전 페이지 순회 ${perf.length}쪽 콘솔 오류·실패 0`, crawlErr.length === 0, crawlErr.slice(0, 5).join(' / '));
  const q = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const dec = perf.map((x) => x.decrypt).filter((x) => x != null), rd = perf.map((x) => x.ready).filter((x) => x != null), fcp = perf.map((x) => x.fcp).filter((x) => x != null);
  const gap = perf.filter((x) => x.fcp != null && x.ready != null).map((x) => x.ready - x.fcp);
  console.log(`성능(1440, 로컬 미리보기): 복호화+압축 해제 중앙 ${q(dec, 0.5).toFixed(1)}ms p95 ${q(dec, 0.95).toFixed(1)}ms 최대 ${Math.max(...dec).toFixed(1)}ms | 탐색 시작→본문 넣음 중앙 ${q(rd, 0.5).toFixed(0)}ms p95 ${q(rd, 0.95).toFixed(0)}ms | 첫 그리기(FCP) 중앙 ${q(fcp, 0.5).toFixed(0)}ms | 본문 넣음 - FCP 중앙 ${q(gap, 0.5).toFixed(0)}ms p95 ${q(gap, 0.95).toFixed(0)}ms | 봉투 최대 ${(Math.max(...perf.map((x) => x.bytes)) / 1024).toFixed(1)}KB`);
  const heavy = [...perf].sort((a, b) => b.decrypt - a.decrypt).slice(0, 3).map((x) => `${x.bytes / 1024 | 0}KB ${x.decrypt.toFixed(1)}ms`);
  console.log(`  가장 오래 걸린 3쪽: ${heavy.join(', ')}`);
  // 데이터 영역 동작
  await p2.goto(new URL('posts/', BASE).href); await ready(p2);
  await p2.waitForFunction(() => document.querySelectorAll('#posts-app a[href*="/p/"]').length > 10, null, { timeout: 10000 }).catch(() => {});
  ok('게시물 목록이 posts.vpe를 풀어 그림', (await p2.locator('#posts-app a[href*="/p/"]').count()) > 10);
  await p2.goto(new URL('board/', BASE).href); await ready(p2);
  await p2.waitForFunction(() => document.querySelectorAll('#board-app img').length > 10, null, { timeout: 10000 }).catch(() => {});
  ok('보드가 board.vpe를 풀어 그림', (await p2.locator('#board-app img').count()) > 10);
  await p2.goto(new URL('graph/', BASE).href); await ready(p2);
  await p2.waitForFunction(() => document.querySelectorAll('#gview *').length > 50, null, { timeout: 10000 }).catch(() => {});
  ok('그래프가 graph.vpe를 풀어 그림', (await p2.locator('#gview *').count()) > 50);
  // 그래프 페이지의 / 는 찾기 칸이라(02 3.1) 검색은 안내 페이지에서 연다
  await p2.goto(new URL('guide/', BASE).href); await ready(p2);
  await p2.keyboard.press('/');
  await p2.keyboard.type('EG200');
  await p2.waitForTimeout(600);
  ok('검색이 search.vpe를 풀어 결과를 보임', /건/.test(await p2.locator('dialog[open]').innerText().catch(() => '')));
  ok('데이터 영역 콘솔 오류 0', bag.length === 0, bag.join(' | '));
  await p2.close();
}

// ---------- 7. 복호화 실패(봉투 변조) ----------
const p3 = await ctx.newPage();
const e3 = [];
watch(p3, e3);
await p3.route(new URL(postPage, BASE).href, async (route) => {
  const r = await route.fetch();
  let body = await r.text();
  body = body.replace(/(id="vp-payload">)(.{60})(.)/, (m, a, b, c) => a + b + (c === 'A' ? 'B' : 'A'));
  await route.fulfill({ response: r, body });
});
await p3.goto(new URL(postPage, BASE).href);
await p3.waitForSelector('#main .state');
st = await storage(p3);
ok('복호화 실패 화면, 키 유지', (await p3.textContent('#main h1')) === '이 페이지를 열 수 없습니다.' && !!st.local);
ok('복호화 실패: "다시 로그인"에 next', (await p3.getAttribute('[data-state-login]', 'href')).includes(`next=${encodeURIComponent(`${basePath}${postPage}`)}`));
ok('복호화 실패에서도 머리글 동작(테마 단추)', await p3.evaluate(async () => { document.querySelector('[data-theme-btn]').click(); await new Promise((r) => setTimeout(r, 50)); return !document.getElementById('theme-pop').hidden; }));
if (shots) for (const w of [1440, 375]) for (const th of ['light', 'dark']) {
  await p3.setViewportSize({ width: w, height: w <= 480 ? 844 : 900 });
  await p3.evaluate((t) => document.documentElement.setAttribute('data-theme', t), th);
  await p3.keyboard.press('Escape');
  await p3.mouse.move(1, 1);
  await p3.evaluate(() => document.activeElement?.blur());
  await p3.waitForTimeout(200);
  await saveShot(p3, `decrypt-fail-${w}-${th}`);
}
await p3.keyboard.press('Escape');
await p3.setViewportSize({ width: 1440, height: 900 });
await p3.click('[data-state-login]');
await p3.waitForURL(/\/login\//);
await p3.waitForTimeout(300);
ok('복호화 실패에서 "다시 로그인" → 키를 지우고 로그인 폼(되돌려 보내지 않음)', new URL(p3.url()).pathname.endsWith('/login/') && await p3.isVisible('#login-form') && !(await storage(p3)).local);
await login(p3);
await p3.waitForURL((x) => !x.pathname.endsWith('/login/'));
await p3.close();

// 데이터 복호화 실패: posts.vpe 한 바이트 변조 → 목록 영역만 실패, 검색은 "열 수 없습니다"
const p4 = await ctx.newPage();
await p4.route(/_data\/(posts|search)\.vpe/, async (route) => {
  const r = await route.fetch();
  const b = Buffer.from(await r.body());
  b[b.length - 3] ^= 1;
  await route.fulfill({ response: r, body: b });
});
await p4.goto(new URL('posts/', BASE).href);
await ready(p4);
await p4.waitForSelector('#posts-app [role="alert"], #posts-app .empty', { timeout: 10000 }).catch(() => {});
ok('데이터 복호화 실패 → 목록 영역만 실패 상자', /불러오지 못했습니다/.test(await p4.locator('#main').innerText()) && !!(await storage(p4)).local);
await p4.keyboard.press('/');
await p4.keyboard.type('올리브');
await p4.waitForTimeout(800);
ok('검색 색인 복호화 실패 문구', /검색 색인을 열 수 없습니다/.test(await p4.locator('dialog[open]').innerText().catch(() => '')));
await p4.close();

// 다른 kid로 바뀐 페이지(비밀번호 변경 뒤 새 배포를 옛 키로 연 경우)
const p5 = await ctx.newPage();
await p5.route(new URL('guide/', BASE).href, async (route) => {
  const r = await route.fetch();
  const body = (await r.text()).replace(/(id="vp-payload">)([^<]*)/, (m, a, b64) => { const b = Buffer.from(b64, 'base64'); b[6] ^= 0xff; return a + b.toString('base64'); });
  await route.fulfill({ response: r, body });
});
await p5.goto(new URL('guide/', BASE).href);
await p5.waitForURL(/reason=rotated/);
ok('kid 다른 봉투 → reason=rotated, 키 삭제', !(await storage(p5)).local && (await p5.textContent('#login-reason')) === '비밀번호가 바뀌었습니다. 새 비밀번호로 로그인해 주세요.');
await p5.unroute(new URL('guide/', BASE).href);
await login(p5);
await p5.waitForURL((x) => x.pathname === `${basePath}guide/`);
await ready(p5);
await p5.close();

// ---------- 8. 로그아웃(다른 탭 잠김) ----------
const a = await ctx.newPage(), b = await ctx.newPage();
await a.goto(new URL('products/', BASE).href); await ready(a);
await b.goto(new URL(`${postPage}`, BASE).href); await ready(b);
await a.evaluate(() => localStorage.setItem('vp-board-picks', JSON.stringify({ v: 1, paths: ['x'], at: Date.now() })));
await a.locator('[data-logout]:visible').first().click();
await a.waitForURL(/reason=logout/);
st = await storage(a);
ok('로그아웃: 두 저장소·담기 목록 비움, 안내 줄', !st.local && !st.session && !st.picks && (await a.textContent('#login-reason')) === '로그아웃했습니다.');
await b.waitForURL(/reason=logout/, { timeout: 5000 }).catch(() => {});
const bu = new URL(b.url());
ok('다른 탭도 잠김 → 로그인(next = 그 탭 주소)', bu.searchParams.get('reason') === 'logout' && bu.searchParams.get('next') === `${basePath}${postPage}`);
await a.goBack().catch(() => {});
await a.waitForTimeout(500);
ok('로그아웃 뒤 "뒤로"에도 본문이 보이지 않음', new URL(a.url()).pathname.endsWith('/login/') || !(await a.evaluate(() => document.getElementById('main')?.innerText.trim())));
await ctx.close();

// ---------- 9. 기억하지 않기 ----------
ctx = await newCtx();
page = await ctx.newPage();
await page.goto(new URL('login/', BASE).href);
await login(page, { remember: false });
await page.waitForURL((x) => x.pathname === basePath);
await ready(page);
st = await storage(page);
ok('기억하지 않기: sessionStorage에만 키', !!st.session && !st.local);
const fresh = await ctx.newPage();
await fresh.goto(new URL('posts/', BASE).href);
await fresh.waitForURL(/\/login\//);
ok('새 탭에서는 다시 로그인', new URL(fresh.url()).searchParams.get('reason') === 'none');
await ctx.close();

// ---------- 10. 세션 만료(시계 8일 뒤) ----------
ctx = await newCtx();
page = await ctx.newPage();
await page.goto(new URL('login/', BASE).href);
await login(page);
await page.waitForURL((x) => x.pathname === basePath);
await ready(page);
await page.clock.install({ time: Date.now() + 8 * 864e5 });
const exp = `${basePath}graph/#node=x`;
await page.goto(new URL(exp, BASE).href);
await page.waitForURL(/reason=expired/);
const eu = new URL(page.url());
ok('세션 만료(8일 뒤) → reason=expired, next 유지, 키 삭제', eu.searchParams.get('next') === exp && !(await storage(page)).local && (await page.textContent('#login-reason')) === '로그인 기간 7일이 지났습니다. 다시 로그인하면 보던 페이지로 돌아갑니다.');
if (shots) await shoot(page, 'login', 'expired');
await login(page);
await page.waitForURL((x) => x.pathname === `${basePath}graph/`);
ok('만료 뒤 다시 로그인 → 보던 페이지(해시 포함)로', page.url().includes('/graph/#node'));
await ctx.close();

// ---------- 11. WebCrypto 없음 ----------
ctx = await newCtx();
await ctx.addInitScript(() => { try { Object.defineProperty(window.crypto, 'subtle', { value: undefined }); } catch {} });
page = await ctx.newPage();
await page.goto(new URL('posts/', BASE).href);
await page.waitForURL(/\/login\//);
ok('WebCrypto 없음 → 로그인 화면 안내', /이 브라우저에서는 열 수 없습니다/.test(await page.locator('.login-main').innerText()) && !(await page.locator('#login-form').count()));
await ctx.close();

ok('점검 중 콘솔 오류 0(1단계 탭)', errs.length === 0, errs.slice(0, 3).join(' | '));
await browser.close();
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length}개 중 통과 ${results.length - bad.length}, 실패 ${bad.length}`);
process.exit(bad.length ? 1 : 0);

// ---------- 스크린샷 ----------
async function saveShot(p, name) {
  mkdirSync(shots, { recursive: true });
  const png = path.join(shots, `${name}.png`);
  await p.screenshot({ path: png });
  execFileSync('cwebp', ['-quiet', '-q', '78', png, '-o', path.join(shots, `${name}.webp`)]);
  unlinkSync(png);
}
async function shoot(p, prefix, state) {
  const vp = p.viewportSize();
  for (const w of [1440, 375]) for (const th of ['light', 'dark']) {
    await p.setViewportSize({ width: w, height: w <= 480 ? 844 : 900 });
    await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), th);
    await p.mouse.move(1, 1);
    await p.waitForTimeout(250);
    await saveShot(p, `${prefix}-${state}-${w}-${th}`);
  }
  await p.setViewportSize(vp);
  await p.evaluate(() => { const t = localStorage.getItem('vp-theme'); if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); });
}
