// 8-2 보안 점검(공격자 관점, 로그인 없이 주소로 직접 받기 + 브라우저). auth-check.mjs(로그인 흐름 40항목)와 audit-dist.mjs(dist 파일 검사)가
// 보지 않는 것을 본다. 배포본과 로컬 미리보기 모두에 쓸 수 있다.
//   node sec-probe.mjs https://sguys99.github.io/contents-wiki/ --dist <배포본과 같은 dist> [--browser chromium|firefox|webkit] [--pw 값]
// 비밀번호는 --pw 또는 환경 변수 VP_SITE_PASSWORD(없으면 site/.env). 출력에 비밀번호를 쓰지 않는다.
// H  로그인 없이 HTTP: 고정 11쪽(200, noindex·CSP·referrer 메타, 일반 제목, 보호 쪽은 봉투 하나), dist의 /p/ 표본은 봉투, 무작위 /p/{h}/는 404,
//    /_data/*.vpe는 VPE1 봉투(gzip 평문 아님), versions.json은 16진만, robots.txt Disallow, sitemap 404, 금지 경로(.env·.git·raw·references·
//    crypto·CLAUDE.md 등)와 디렉터리 열람 404, 소스맵(.js.map) 404, 미디어 표본 형식, 응답 헤더 기록(X-Robots-Tag·Cache-Control·ACAO·X-Frame-Options)
// B  브라우저(--browser, 기본 chromium = 설치된 Chrome): next 열린 리디렉트 변형 12종이 모두 사이트 안에 머묾(로그인 제출 뒤, 이미 로그인 상태 둘 다),
//    reason 값으로 글자 주입 안 됨, 로그인 뒤 전 쪽을 돌며 다른 출처 요청 0, iframe 0, 키 유도(PBKDF2 600,000 + HKDF) 5회 시간과 로그인 → 본문 시간
//    firefox·webkit은 이 폴더에서 npx playwright@1.66.0 install firefox webkit 로 받은 빌드를 쓴다(8-2: firefox-1586, webkit-2405)
import { chromium, firefox, webkit } from 'playwright-core';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://127.0.0.1:4329/contents-wiki/';
const basePath = new URL(BASE).pathname;
const origin = new URL(BASE).origin;
const dist = path.resolve(flag('dist', path.join(import.meta.dirname, '../../../../site/dist')));
const engine = flag('browser', 'chromium');
const PW = flag('pw', process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(import.meta.dirname, '../../../../site/.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})());

const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, ok: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const info = (s) => console.log(`  ${s}`);
const get = async (p, method = 'GET') => {
  const r = await fetch(new URL(p, BASE).href, { method, redirect: 'manual' });
  return { status: r.status, headers: r.headers, body: method === 'GET' ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0) };
};

// dist에서 주소 목록
const pages = [];
const media = [];
const js = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    const r = path.relative(dist, f).split(path.sep).join('/');
    if (e.isDirectory()) walk(f);
    else if (e.name === 'index.html') pages.push(r.replace(/index\.html$/, ''));
    else if (r.startsWith('m/')) media.push(r);
    else if (r.startsWith('_astro/') && r.endsWith('.js')) js.push(r);
  }
})(dist);
const FIXED = ['', 'login/', 'posts/', 'influencers/', 'products/', 'overviews/', 'drafts/', 'board/', 'graph/', 'guide/', '404.html'];
const pick = (arr, n) => arr.filter((_, i) => i % Math.max(1, Math.floor(arr.length / n)) === 0).slice(0, n);

// ---------- H ----------
const fixedBad = [];
let firstHeaders = null;
for (const p of FIXED) {
  const r = await get(p);
  const s = r.body.toString('utf8');
  firstHeaders ??= r.headers;
  const prot = p !== 'login/' && p !== '404.html';
  const bad = [];
  if (r.status !== 200) bad.push(`상태 ${r.status}`);
  if (!s.includes('<meta name="robots" content="noindex, nofollow, noarchive">')) bad.push('noindex');
  if (!/<meta http-equiv="Content-Security-Policy" content="default-src 'self';/.test(s)) bad.push('CSP');
  if (!s.includes('<meta name="referrer" content="no-referrer">')) bad.push('referrer');
  if (!s.includes(p === 'login/' ? '<title>로그인, VANAPLACE 위키</title>' : '<title>VANAPLACE 위키</title>')) bad.push('제목');
  if (prot && (s.match(/id="vp-payload"/g) ?? []).length !== 1) bad.push('봉투 수');
  if (bad.length) fixedBad.push(`${p || '/'}: ${bad.join(',')}`);
}
ok('H1 고정 11쪽: 200, noindex·CSP·referrer 메타, 일반 제목, 보호 쪽 봉투 1개', fixedBad.length === 0, fixedBad.join(' / '));

const ps = pick(pages.filter((p) => p.startsWith('p/')), 10);
const pBad = [];
for (const p of ps) {
  const s = (await get(p)).body.toString('utf8');
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(s)?.[1] ?? '';
  if (!/^\s*<script type="application\/vnd\.vp-envelope" id="vp-payload">[A-Za-z0-9+/=]+<\/script>\s*$/.test(main)) pBad.push(p);
}
const rnd = Array.from({ length: 5 }, () => `p/${[...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')}/`);
const rndStatus = await Promise.all(rnd.map(async (p) => (await get(p)).status));
ok(`H2 /p/ 표본 ${ps.length}쪽은 <main>에 봉투만, 무작위 /p/{h}/ 5개는 404`, pBad.length === 0 && rndStatus.every((x) => x === 404), `${pBad.join(' ')} 무작위 ${rndStatus.join(',')}`);

const dBad = [];
for (const n of ['posts', 'board', 'graph', 'search']) {
  const r = await get(`_data/${n}.vpe`);
  if (r.status !== 200 || r.body.subarray(0, 4).toString('latin1') !== 'VPE1') dBad.push(`${n} ${r.status} ${r.body.subarray(0, 4).toString('hex')}`);
}
const ver = (await get('_data/versions.json')).body.toString('utf8');
const verOk = (() => { try { return Object.values(JSON.parse(ver)).every((v) => /^[0-9a-f]{6,16}$/.test(v)); } catch { return false; } })();
ok('H3 /_data/*.vpe 4개는 VPE1 봉투, versions.json은 16진 해시만', dBad.length === 0 && verOk, dBad.join(' / '));

const robots = await get('robots.txt');
const sm = await Promise.all(['sitemap.xml', 'sitemap-index.xml', 'sitemap-0.xml'].map(async (p) => (await get(p)).status));
ok('H4 robots.txt Disallow: /, sitemap*.xml 404', robots.status === 200 && /User-agent: \*\s+Disallow: \//.test(robots.body.toString()) && sm.every((x) => x === 404), `sitemap ${sm.join(',')}`);
const hostRobots = await fetch(`${origin}/robots.txt`);
info(`호스트 루트 ${origin}/robots.txt: ${hostRobots.status}(크롤러가 읽는 것은 이쪽, 05 8절)`);

const FORBID = ['.env', 'site/.env', '.git/config', '.git/HEAD', '.gitignore', '.nojekyll', 'CLAUDE.md', 'README.md', 'index.md', 'package.json', 'astro.config.mjs',
  'raw/', 'references/', 'wiki/', 'docs/', 'scripts/', 'site/', 'outputs/', '.claude/', '.queue/', 'crypto/kdf.json', 'crypto/paths.json', 'site/crypto/paths.json',
  'm/', '_astro/', '_data/', 'p/', 'login/index.html.map', '_data/posts.json', '_data/search.json', '_data/board.json', '_data/graph.json', '_data/posts.vpe.gz', '.DS_Store'];
const fBad = [];
for (const p of FORBID) { const st = (await get(p)).status; if (st !== 404) fBad.push(`${p} ${st}`); }
ok(`H5 금지 경로·디렉터리 열람 ${FORBID.length}개 모두 404`, fBad.length === 0, fBad.join(' / '));

const mapBad = [];
for (const f of js) {
  if (readFileSync(path.join(dist, f), 'utf8').includes('sourceMappingURL')) mapBad.push(`${f} 주석`);
  const st = (await get(`${f}.map`)).status;
  if (st !== 404) mapBad.push(`${f}.map ${st}`);
}
ok(`H6 소스맵 없음(JS ${js.length}개의 .map 404, sourceMappingURL 0)`, mapBad.length === 0, mapBad.join(' / '));

const mBad = [];
for (const m of pick(media, 12)) {
  const r = await get(m, 'HEAD');
  const ct = r.headers.get('content-type') ?? '';
  if (r.status !== 200 || !/^(image|video|font)\//.test(ct) || r.headers.get('content-disposition')) mBad.push(`${m} ${r.status} ${ct}`);
}
const mNames = media.filter((m) => !/^m\/[0-9a-f]{20}(-[\w.]+)?\.(avif|webp|mp4|png)$/.test(m));
ok(`H7 미디어 ${media.length}개 이름이 m/{20자 16진}[-변형], 표본 12개 형식 맞음`, mBad.length === 0 && mNames.length === 0, [...mBad, ...mNames.slice(0, 3)].join(' / '));

const h = (k) => firstHeaders.get(k) ?? '없음';
info(`응답 헤더(홈): Cache-Control ${h('cache-control')}, X-Robots-Tag ${h('x-robots-tag')}, Access-Control-Allow-Origin ${h('access-control-allow-origin')}, X-Frame-Options ${h('x-frame-options')}, CSP 헤더 ${firstHeaders.has('content-security-policy') ? '있음' : '없음'}, Server ${h('server')}`);

// ---------- B ----------
if (!PW) {
  console.log('비밀번호가 없어 브라우저 점검(B)을 건너뜀');
} else {
  const launcher = { chromium, firefox, webkit }[engine];
  const browser = await launcher.launch(engine === 'chromium' ? { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true } : { headless: true });
  info(`브라우저 ${engine} ${browser.version()}`);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const foreign = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== origin) foreign.push(r.url()); });
  const ready = () => page.waitForFunction(() => { const m = document.getElementById('main'); return !location.pathname.endsWith('/login/') && m && !m.hasAttribute('aria-busy') && !document.getElementById('vp-payload'); }, null, { timeout: 20000 });

  // 키 유도 시간(페이지 안 WebCrypto, 로그인 화면 출처)
  await page.goto(new URL('login/', BASE).href);
  const times = await page.evaluate(async (pw) => {
    const kdf = JSON.parse(document.getElementById('vp-kdf').textContent);
    const salt = Uint8Array.from(atob(kdf.salt), (c) => c.charCodeAt(0));
    const out = [];
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      // 입력을 매번 바꾼다: Firefox(NSS)는 같은 입력의 PBKDF2 결과를 캐시해 두 번째부터 0ms가 나온다
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(`admin\n${pw}${i ? `#${i}` : ''}`), 'PBKDF2', false, ['deriveBits']);
      const k = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: kdf.iter }, base, 256);
      const hk = await crypto.subtle.importKey('raw', k, 'HKDF', false, ['deriveBits']);
      await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode('vp-wiki/enc/v1') }, hk, 256);
      out.push(Math.round(performance.now() - t));
    }
    return { out, iter: kdf.iter };
  }, PW);
  info(`키 유도 ${times.iter}회 + HKDF 5회: ${times.out.join(', ')}ms`);
  ok(`B1 ${engine} 키 유도 1초 이하`, Math.max(...times.out) <= 1000, `최대 ${Math.max(...times.out)}ms`);

  // 로그인 → 본문
  const target = `${basePath}guide/`;
  await page.goto(new URL(`login/?next=${encodeURIComponent(target)}`, BASE).href);
  await page.fill('#login-id', 'admin');
  await page.fill('#login-pw', PW);
  const t0 = Date.now();
  await page.click('#login-form button[type="submit"]');
  await ready();
  ok(`B2 ${engine} 로그인 → next 본문`, new URL(page.url()).pathname === target, `${Date.now() - t0}ms`);

  // next 열린 리디렉트: 이미 로그인 상태(부트 스크립트)와 로그인 제출(login-ui) 둘 다
  const NEXT = ['https://evil.example/', '//evil.example/', '/\\evil.example/', '\\\\evil.example', 'javascript:alert(1)', 'JavaScript:alert(1)', ' /contents-wiki/', `${basePath}/evil.example/`,
    `${basePath}..//evil.example`, `${basePath}%2F%2Fevil.example`, 'data:text/html,x', `${basePath}login/?next=//evil.example`];
  const stray = [];
  const dialogs = [];
  page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
  for (const n of NEXT) {
    await page.goto(new URL(`login/?next=${encodeURIComponent(n)}`, BASE).href);
    await page.waitForLoadState('load');
    await page.waitForTimeout(150);
    const u = new URL(page.url());
    if (u.origin !== origin || !u.pathname.startsWith(basePath)) stray.push(`이미 로그인 ${n} → ${page.url()}`);
  }
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  p2.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
  for (const n of NEXT) {
    await p2.goto(new URL(`login/?next=${encodeURIComponent(n)}`, BASE).href);
    await p2.fill('#login-id', 'admin');
    await p2.fill('#login-pw', PW);
    await p2.click('#login-form button[type="submit"]');
    await p2.waitForURL((u) => !u.pathname.endsWith('/login/'), { timeout: 15000 }).catch(() => {});
    await p2.waitForTimeout(150);
    const u = new URL(p2.url());
    if (u.origin !== origin || !u.pathname.startsWith(basePath)) stray.push(`제출 ${n} → ${p2.url()}`);
    await p2.evaluate(() => { localStorage.removeItem('vp-key'); sessionStorage.removeItem('vp-key'); });
  }
  ok(`B3 next 변형 ${NEXT.length}종 × 2경로 모두 사이트 안, 대화상자 0`, stray.length === 0 && dialogs.length === 0, [...stray, ...dialogs].slice(0, 4).join(' / '));
  await ctx2.close();

  // reason 주입
  await page.evaluate(() => { localStorage.removeItem('vp-key'); });
  await page.goto(new URL(`login/?reason=${encodeURIComponent('<img src=x onerror=alert(1)>')}`, BASE).href);
  const inj = await page.evaluate(() => ({ img: document.querySelectorAll('img[src="x"]').length, reason: document.getElementById('login-reason')?.textContent ?? '' }));
  ok('B4 reason 값은 정해진 문구만(주입 0)', inj.img === 0 && !inj.reason.includes('<'), JSON.stringify(inj));

  // 전 쪽 순회: 다른 출처 요청·iframe
  await page.fill('#login-id', 'admin');
  await page.fill('#login-pw', PW);
  await page.click('#login-form button[type="submit"]');
  await ready();
  let frames = 0;
  for (const p of pages.filter((x) => x !== 'login/')) {
    await page.goto(new URL(p, BASE).href);
    await ready().catch(() => {});
    frames += await page.evaluate(() => document.querySelectorAll('iframe, embed, object').length);
  }
  ok(`B5 로그인 뒤 ${pages.length - 1}쪽 순회: 다른 출처 요청 0, iframe·embed·object 0`, foreign.length === 0 && frames === 0, `${foreign.slice(0, 3).join(' ')} iframe ${frames}`);
  await browser.close();
}

const fail = results.filter((r) => !r.ok).length;
console.log(`\n${results.length}개 중 통과 ${results.length - fail}, 실패 ${fail}`);
process.exit(fail ? 1 : 0);
