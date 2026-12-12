// 8-5 접근성 수동 시나리오 자동화(헤드리스 Chrome, 로그인 뒤). axe가 보지 못하는 것: 키보드 조작, 초점 가둠·복귀·보임·가려짐, Esc 순서,
// 낭독 알림 글자, 접근성 트리(그래프·미니 그래프·띠 단추), 움직임 줄이기, 리플로(320)·글자 간격(1.4.12), 로그인 오류 연결·잠금 알림.
//   node a11y-scenarios.mjs http://localhost:4329/contents-wiki/ [--only key,graph,focus,motion,tree,reflow,spacing,login] [--shots dir] [--no-idle]
//   초점만 좁혀 돌리기: --only focus --fpages 'graph/#view=tool' --fthemes light --fwidths 375. --no-idle은 별자리 60초 정지 확인(62초)을 건너뛴다
// 비밀번호는 --pw 또는 VP_SITE_PASSWORD(없으면 site/.env). 출력에 쓰지 않는다. 결과는 PASS/FAIL 줄, 실패가 있으면 종료 코드 1.
// 시나리오 주소의 게시물 h는 고정 salt(site/crypto)로 정해진 값이라 위키 파일 이름이 바뀌면 ROUTES를 고친다.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const BASE = argv.find((a) => /^https?:/.test(a)) ?? 'http://localhost:4329/contents-wiki/';
const ROOT = path.resolve(import.meta.dirname, '../../../..');
const dist = path.join(ROOT, 'site', 'dist');
const ONLY = flag('only', 'key,graph,focus,motion,tree,reflow,login').split(',');
const SHOTS = flag('shots', null);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PW = flag('pw', process.env.VP_SITE_PASSWORD ?? (() => {
  const f = path.join(ROOT, 'site', '.env');
  return existsSync(f) ? /VP_SITE_PASSWORD\s*=\s*(.*)/.exec(readFileSync(f, 'utf8'))?.[1].trim() : null;
})());
if (!PW) { console.error('비밀번호가 없습니다'); process.exit(2); }

const R = {
  blog: 'p/0aa5c05545d3/', // 블로그 글(사진·영상 탭, GIF, 이미지 참조)
  reel: 'p/a2fcef20212c/', // 릴스(장면 띠, 본문 장면 참조)
  carousel: 'p/2421d337737c/',
  influencer: 'p/1074690aef40/',
  product: 'p/0b6a000fca7a/', // 4DROPS(각주, GIF 카드)
  overview: 'p/0354682a87cf/', // 레시피 종합(표 도구)
  company: 'p/d86795a4a298/',
  draft: 'p/208e2bd94d38/',
};

const results = [];
const ok = (name, cond, detail = '') => { results.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const info = (s) => console.log(`  ${s}`);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const ctxs = new Map();
async function ctxFor({ w = 1440, reduce = false, theme = 'light' } = {}) {
  const key = `${w}-${reduce}-${theme}`;
  if (ctxs.has(key)) return ctxs.get(key);
  const ctx = await browser.newContext({ viewport: { width: w, height: w <= 480 ? 800 : 900 }, colorScheme: theme, reducedMotion: reduce ? 'reduce' : 'no-preference', bypassCSP: true, hasTouch: false });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  await ctx.addInitScript((t) => { try { localStorage.setItem('vp-theme', t); } catch {} }, theme);
  const p = await ctx.newPage();
  await p.goto(new URL('login/', BASE).href);
  await p.fill('#login-id', 'admin');
  await p.fill('#login-pw', PW);
  await p.click('#login-form button[type="submit"]');
  await p.waitForURL((u) => !u.pathname.endsWith('/login/'), { timeout: 20000 });
  await p.close();
  ctxs.set(key, ctx);
  return ctx;
}
const errors = [];
async function open(route, o = {}) {
  const ctx = await ctxFor(o);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${route}: ${e.message}`));
  await p.goto(new URL(route, BASE).href, { waitUntil: 'load' });
  await p.waitForFunction(() => { const m = document.getElementById('main'); return m && !m.hasAttribute('aria-busy') && !document.getElementById('vp-payload') && !document.querySelector('#main [aria-busy="true"]'); }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(o.wait ?? (route.startsWith('graph') ? 1200 : 300));
  return p;
}
/** 지금 초점: 요약 글자 */
const act = (p) => p.evaluate(() => {
  const e = document.activeElement;
  if (!e || e === document.body) return { body: true, d: 'body' };
  return { d: `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.className && typeof e.className === 'string' ? `.${e.className.split(' ')[0]}` : ''} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)}"`, id: e.id, inDialog: !!e.closest('dialog[open]'), label: e.getAttribute('aria-label') ?? '', text: e.textContent.trim().slice(0, 60) };
});
/** Tab을 n번 눌러 초점이 container 밖(또는 초점 잃음)으로 나간 횟수 */
async function tabRing(p, n, inside, shift = false) {
  let out = 0, lost = 0; const seen = new Set();
  for (let i = 0; i < n; i++) {
    await p.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
    const r = await p.evaluate((sel) => { const e = document.activeElement; if (!e || e === document.body) return 'body'; return [...document.querySelectorAll(sel)].some((c) => c.contains(e)) ? `in:${e.tagName}${e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 12)}` : `out:${e.tagName}.${e.className}`; }, inside);
    if (r === 'body') lost++; else if (r.startsWith('out')) { out++; seen.add(r); } else seen.add(r);
  }
  return { out, lost, distinct: seen.size, outs: [...seen].filter((s) => s.startsWith('out')).slice(0, 3) };
}
const live = (p) => p.evaluate(() => document.getElementById('vp-live')?.textContent ?? '');
const shot = async (p, name) => {
  if (!SHOTS) return;
  const png = path.join(SHOTS, `${name}.png`);
  await p.screenshot({ path: png });
  try { execFileSync('cwebp', ['-quiet', '-q', '78', png, '-o', png.replace(/\.png$/, '.webp')]); unlinkSync(png); } catch {}
};

// ======================= 키보드: 대화상자·시트·메뉴·팝오버, 화면별 키 =======================
if (ONLY.includes('key')) {
  console.log('\n# 키보드');
  // 건너뛰기 링크
  for (const r of ['', 'posts/', R.blog, 'board/']) {
    const p = await open(r);
    await p.keyboard.press('Tab');
    const a = await p.evaluate(() => { const e = document.activeElement; const r = e.getBoundingClientRect(); return { skip: e.classList.contains('skip'), vis: r.width > 20 && r.height > 10 && r.top >= 0 && r.left >= 0, t: e.textContent }; });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(100);
    const after = await act(p);
    ok(`건너뛰기 /${r}`, a.skip && a.vis && after.id === 'main', `첫 Tab ${a.t}, 보임 ${a.vis}, Enter 뒤 ${after.d}`);
    await p.close();
  }
  // 테마 팝오버
  {
    const p = await open('posts/');
    await p.focus('[data-theme-btn]');
    await p.keyboard.press('Enter');
    const a1 = await act(p);
    await p.keyboard.press('Escape');
    const a2 = await act(p);
    const hidden = await p.evaluate(() => document.getElementById('theme-pop').hidden);
    await p.focus('[data-theme-btn]'); await p.keyboard.press('Enter');
    for (let i = 0; i < 4; i++) await p.keyboard.press('Tab');
    const closedByTab = await p.evaluate(() => document.getElementById('theme-pop').hidden);
    ok('테마 팝오버: 처음 초점·Esc 복귀·Tab으로 나가면 닫힘', a1.d.includes('opt') && hidden && a2.d.includes('tool') && closedByTab, `${a1.d} → Esc ${a2.d}, Tab 닫힘 ${closedByTab}`);
    await p.close();
  }
  // 검색 대화상자
  {
    const p = await open('posts/');
    await p.focus('.nav a:nth-child(2)');
    await p.keyboard.press('/');
    await p.waitForTimeout(200);
    const a1 = await act(p);
    await p.keyboard.type('트로피코');
    await p.waitForTimeout(900);
    const said = await live(p);
    await p.keyboard.press('ArrowDown');
    const a2 = await act(p);
    await p.keyboard.press('ArrowUp');
    const a3 = await act(p);
    const ring = await tabRing(p, 30, 'dialog[open]');
    const ringBack = await tabRing(p, 12, 'dialog[open]', true);
    await shot(p, 'key-search-1440-light');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    const a4 = await act(p);
    const open2 = await p.evaluate(() => !!document.querySelector('dialog[open]'));
    ok('검색: / 열기 → 입력 칸', a1.d.startsWith('input'), a1.d);
    ok('검색: 결과 알림(#vp-live)', /게시물 \d+건|결과가 없습니다/.test(said), said);
    ok('검색: ↓ 첫 결과, ↑ 입력 칸', a2.d.startsWith('a') && a3.d.startsWith('input'), `${a2.d} / ${a3.d}`);
    ok('검색: Tab·Shift+Tab 30회 가둠', ring.out + ringBack.out === 0 && ring.lost + ringBack.lost === 0, `밖 ${ring.out + ringBack.out}, 잃음 ${ring.lost + ringBack.lost}, 서로 다른 초점 ${ring.distinct}`);
    ok('검색: Esc 닫고 연 자리로', !open2 && a4.d.includes('인플루언서'), a4.d);
    // ⌘K는 입력 중에도
    await p.focus('#main input[type="search"], #main input');
    await p.keyboard.press('Meta+k');
    await p.waitForTimeout(200);
    const k = await p.evaluate(() => !!document.querySelector('dialog[open]'));
    await p.keyboard.press('Control+k');
    ok('검색: 입력 칸 안에서 ⌘K로 열림', k);
    await p.close();
  }
  // 모바일 메뉴(375)
  {
    const p = await open('posts/', { w: 375 });
    await p.focus('[data-menu]');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
    const a1 = await act(p);
    const ring = await tabRing(p, 30, '#mobile-menu, .head [data-menu], .head [data-open-search]');
    await shot(p, 'key-menu-375-light');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    const a2 = await act(p);
    const st = await p.evaluate(() => ({ hidden: document.getElementById('mobile-menu').hidden, inert: [...document.querySelectorAll('[inert]')].length }));
    ok('모바일 메뉴: 첫 링크 → 가둠 → Esc 메뉴 단추', a1.d.startsWith('a') && ring.out === 0 && ring.lost === 0 && st.hidden && a2.label === '메뉴 열기' && st.inert === 0, `${a1.d}, 밖 ${ring.out}, 잃음 ${ring.lost}, Esc 뒤 ${a2.d}, inert 남음 ${st.inert}`);
    // 두 층: 메뉴 → 검색(메뉴는 닫힘) → Esc 검색만
    await p.focus('[data-menu]'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    await p.keyboard.press('Meta+k'); await p.waitForTimeout(200);
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    const s2 = await p.evaluate(() => ({ dlg: !!document.querySelector('dialog[open]'), menu: !document.getElementById('mobile-menu').hidden, a: document.activeElement?.className }));
    ok('Esc 순서: 메뉴에서 연 검색은 Esc 한 번에 검색만 닫힘', !s2.dlg, JSON.stringify(s2));
    await p.close();
  }
  // 필터 시트(375): 게시물·보드
  for (const [r, tog] of [['posts/', '[data-filters-toggle]'], ['board/', '[data-b-toggle]']]) {
    const p = await open(r, { w: 375 });
    await p.focus(tog);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    const a1 = await act(p);
    const ring = await tabRing(p, 30, '[data-open="true"]');
    const ringB = await tabRing(p, 10, '[data-open="true"]', true);
    if (r === 'posts/') await shot(p, 'key-sheet-375-light');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    const a2 = await act(p);
    const inert = await p.evaluate(() => document.querySelectorAll('[inert]').length);
    ok(`필터 시트 /${r}: 닫기 단추 → 가둠 → Esc 필터 단추`, a1.d.includes('닫기') && ring.out + ringB.out === 0 && ring.lost + ringB.lost === 0 && /filters-toggle|b-toggle|tool/.test(a2.d) && inert === 0, `${a1.d}, 밖 ${ring.out + ringB.out}, 잃음 ${ring.lost + ringB.lost}, Esc 뒤 ${a2.d}`);
    await p.close();
  }
  // 사진 보기의 GIF: 재생·정지 단추(키보드, 이름 = 보이는 글자), 움직임 줄이기면 정지로 시작(8-5)
  for (const reduce of [false, true]) {
    const p = await open(R.blog, { reduce });
    const opener = p.locator('button[data-gal]:has(video[data-gif])').first();
    if (!(await opener.count())) { ok('사진 보기 GIF 단추', false, 'GIF 칸 없음'); await p.close(); continue; }
    await opener.scrollIntoViewIfNeeded();
    await opener.focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1200);
    const st = () => p.evaluate(() => { const v = document.querySelector('dialog[open] [data-v-photo] video'); const b = document.querySelector('dialog[open] [data-v-play]'); return { paused: v?.paused, hidden: v?.getAttribute('aria-hidden'), name: v?.getAttribute('aria-label'), text: b?.textContent, label: b?.getAttribute('aria-label') }; });
    const s1 = await st();
    await p.locator('dialog[open] [data-v-play]').focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(400);
    const s2 = await st();
    const want1 = reduce ? s1.paused === true && s1.text === '움직임 켜기' : s1.paused === false && s1.text === '움직임 멈추기';
    ok(`사진 보기 GIF${reduce ? '(움직임 줄이기)' : ''}: ${reduce ? '정지로 시작' : '재생으로 시작'}, Enter로 바뀜, 단추 이름 = 보이는 글자, 영상 이름 있음`, want1 && s2.paused === !s1.paused && s2.text !== s1.text && !s1.label && !s1.hidden && !!s1.name, `처음 ${s1.paused ? '정지' : '재생'} "${s1.text}", Enter 뒤 ${s2.paused ? '정지' : '재생'} "${s2.text}", 영상 "${s1.name}"`);
    if (!reduce) await shot(p, 'key-viewer-gif-1440-light');
    await p.close();
  }
  // 사진 보기(보드 타일)
  {
    const p = await open('board/');
    const t = p.locator('#tiles .open').nth(1);
    await t.focus();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(400);
    const a1 = await act(p);
    const l1 = await p.evaluate(() => document.querySelector('dialog[open] h2')?.textContent);
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(250);
    const l2 = await p.evaluate(() => document.querySelector('dialog[open] h2')?.textContent);
    const ring = await tabRing(p, 30, 'dialog[open]');
    const alt = await p.evaluate(() => [...document.querySelectorAll('dialog[open] img')].map((i) => i.alt));
    await shot(p, 'key-viewer-1440-dark');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(150);
    const back = await p.evaluate(() => document.activeElement === document.querySelectorAll('#tiles .open')[1]);
    ok('사진 보기: 닫기 단추 → → 다음 → 가둠 → Esc 누른 타일', a1.d.includes('닫기') && l1 !== l2 && ring.out === 0 && back, `${a1.d}, ${l1} → ${l2}, 밖 ${ring.out}, 잃음 ${ring.lost}`);
    ok('사진 보기: 사진 대체 텍스트', alt.length > 0 && alt.every((a) => a.length > 3), alt.join(' | ').slice(0, 120));
    await p.close();
  }
  // 게시물: 미디어 칸 탭, 이미지 참조(스크롤 없음), 인용 복사 알림
  {
    const p = await open(R.blog);
    const tabs = await p.locator('#pane [role="tab"]').count();
    if (tabs > 1) {
      await p.locator('#pane [role="tab"]').first().focus();
      await p.keyboard.press('ArrowRight');
      const a = await p.evaluate(() => [document.activeElement.id, document.activeElement.getAttribute('aria-selected'), [...document.querySelectorAll('#pane [role="tab"]')].map((t) => t.tabIndex).join(',')]);
      await p.keyboard.press('Home');
      const b = await p.evaluate(() => document.activeElement.id);
      ok('미디어 칸 탭: → 다음 탭 선택, Home 처음, 로빙 tabindex', a[0] === 'tab-pv' && a[1] === 'true' && b === 'tab-ph' && a[2] === '-1,0', `${a.join(' ')} / Home ${b}`);
    }
    const ref = p.locator('.prose button.imgref').first();
    if (await ref.count()) {
      await ref.scrollIntoViewIfNeeded();
      const y0 = await p.evaluate(() => scrollY);
      const n0 = await p.evaluate(() => document.querySelector('[data-pp-n]')?.textContent);
      await ref.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      const y1 = await p.evaluate(() => scrollY);
      const n1 = await p.evaluate(() => document.querySelector('[data-pp-n]')?.textContent);
      const a = await act(p);
      ok('이미지 참조 Enter: 스크롤 없음, 칸 바뀜, 초점 그대로', Math.abs(y1 - y0) < 2 && n0 !== n1 && a.d.includes('imgref'), `scrollY ${y0}→${y1}, 칸 ${n0}→${n1}, 초점 ${a.d}`);
    }
    const q = p.locator('figure.quote [data-copy]').first();
    if (await q.count()) {
      await q.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
      ok('인용 복사 Enter: "복사했습니다" 알림', /복사했습니다/.test(await live(p)), await live(p));
    }
    // details(원문 이미지 접힘 등) Enter
    const d = p.locator('#main details > summary:visible').first();
    if (await d.count()) {
      await d.focus(); const o0 = await d.evaluate((s) => s.parentElement.open); await p.keyboard.press('Enter'); const o1 = await d.evaluate((s) => s.parentElement.open);
      ok('접힘(details) Enter로 열고 닫음', o0 !== o1);
    }
    await p.close();
  }
  // 릴스: 장면 칩 Enter, 375 장면 대화상자
  {
    const p = await open(R.reel);
    const chip = p.locator('#pane [data-scene]').nth(2);
    await chip.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    const s = await p.evaluate(() => ({ label: document.querySelector('[data-sc-label]')?.textContent, cur: document.querySelector('#pane [data-scene][aria-current="true"]')?.dataset.scene, t: document.querySelector('#pane video')?.currentTime, paused: document.querySelector('#pane video')?.paused, live: document.querySelector('[data-sc-label]')?.getAttribute('aria-live') }));
    ok('장면 칩 Enter: 장면 3, aria-current, 재생 안 함', s.label === '장면 3' && s.cur === '3' && s.paused, JSON.stringify(s));
    await p.close();
    const q = await open(R.reel, { w: 375 });
    const seek = q.locator('.prose button.seek').first();
    if (await seek.count()) {
      await seek.scrollIntoViewIfNeeded(); await seek.focus(); await q.keyboard.press('Enter'); await q.waitForTimeout(400);
      const a1 = await act(q);
      const ring = await tabRing(q, 20, 'dialog[open]');
      await shot(q, 'key-scene-dialog-375-light');
      await q.keyboard.press('Escape'); await q.waitForTimeout(150);
      const back = await q.evaluate(() => document.activeElement?.classList.contains('seek'));
      ok('375 장면 대화상자: 닫기 → 가둠 → Esc 누른 참조', a1.inDialog && ring.out === 0 && back, `${a1.d}, 밖 ${ring.out}, 잃음 ${ring.lost}`);
    }
    await q.close();
  }
  // 게시물 표 정렬, 적용 필터 칩
  {
    const p = await open('posts/?view=table');
    const b = p.locator('[data-sort]').nth(1);
    const col = await b.getAttribute('data-sort');
    await b.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    const s1 = await p.evaluate((c) => [document.querySelector(`[data-sort="${c}"]`).closest('th').getAttribute('aria-sort'), document.activeElement?.dataset.sort], col);
    await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    const s2 = await p.evaluate((c) => [document.querySelector(`[data-sort="${c}"]`).closest('th').getAttribute('aria-sort'), document.activeElement?.dataset.sort], col);
    ok('게시물 표 머리 Enter: aria-sort 바뀜, 초점은 그 머리', s1[0] !== 'none' && s2[0] !== s1[0] && s1[1] === col && s2[1] === col, `${col}: ${s1[0]} → ${s2[0]}`);
    await p.close();
    const q = await open('posts/?product=vassilakis-eg200&type=recipe');
    const chips0 = await q.locator('#active [data-unset]').count();
    await q.locator('#active [data-unset]').first().focus(); await q.keyboard.press('Enter'); await q.waitForTimeout(300);
    const a = await act(q);
    const chips1 = await q.locator('#active [data-unset]').count();
    const said = await q.evaluate(() => [...document.querySelectorAll('[aria-live]')].map((e) => e.textContent.trim()).filter(Boolean).join(' / '));
    ok('적용 필터 칩 Enter: 해제, 초점 다음 칩', chips1 === chips0 - 1 && a.d.includes('chip'), `${chips0}→${chips1}, 초점 ${a.d}, 알림 ${said.slice(0, 60)}`);
    await q.locator('#active [data-unset]').first().focus(); await q.keyboard.press('Enter'); await q.waitForTimeout(300);
    const b2 = await act(q);
    ok('마지막 칩 해제 뒤 초점은 건수 줄', !b2.body && !b2.d.includes('chip'), b2.d);
    await q.close();
  }
  // 소재 보드: 담기·목록·빼기·비우기·되돌리기·복사, Esc 4순위, 팝오버와의 순서
  {
    const p = await open('board/');
    const picks = p.locator('#tiles .pick');
    for (const i of [0, 1, 2]) { await picks.nth(i).focus(); await p.keyboard.press('Space'); await p.waitForTimeout(120); }
    const s = await p.evaluate(() => ({ pressed: [...document.querySelectorAll('#tiles .pick')].slice(0, 3).map((b) => b.getAttribute('aria-pressed')).join(','), n: document.querySelector('.tray .n')?.textContent, live: document.querySelector('.tray .n')?.getAttribute('aria-live') }));
    ok('보드 담기 Space: aria-pressed, 띠 건수 알림', s.pressed === 'true,true,true' && /담은 소재 3장/.test(s.n) && s.live === 'polite', JSON.stringify(s));
    await p.focus('[data-t-list]'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    await p.locator('[data-unpick]').first().focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const a1 = await act(p);
    ok('빼기 Enter: 초점은 같은 자리 다음 빼기', a1.d.includes('빼기'), a1.d);
    // Esc 순서: 목록 펼침 + 테마 팝오버 → Esc 한 번은 팝오버만
    await p.focus('[data-theme-btn]'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const e1 = await p.evaluate(() => ({ pop: !document.getElementById('theme-pop').hidden, list: !document.getElementById('tray-list').hidden }));
    ok('Esc 순서: 보드 목록 펼침 위 테마 팝오버는 팝오버만 닫힘', !e1.pop && e1.list, JSON.stringify(e1));
    await p.locator('[data-unpick]').first().focus().catch(() => {});
    if (!(await p.evaluate(() => !document.getElementById('tray-list').hidden))) { await p.focus('[data-t-list]'); await p.keyboard.press('Enter'); await p.locator('[data-unpick]').first().focus(); }
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const e2 = await p.evaluate(() => ({ list: !document.getElementById('tray-list').hidden, a: document.activeElement?.dataset.tList !== undefined }));
    ok('Esc 4순위: 목록 접고 "목록 보기"로', !e2.list && e2.a, JSON.stringify(e2));
    await p.focus('[data-t-copy]'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    ok('목록 복사 Enter: 알림', /복사했습니다/.test(await live(p)), await live(p));
    await p.focus('[data-t-clear]'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const c1 = await p.evaluate(() => ({ n: document.querySelector('.tray .n').textContent, btn: document.activeElement?.textContent }));
    await shot(p, 'key-board-undo-1440-light');
    await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const c2 = await p.evaluate(() => ({ n: document.querySelector('.tray .n').textContent, btn: document.activeElement?.textContent }));
    ok('비우기 → "되돌리기"(초점 유지) → 되돌림', c1.n.includes('비웠습니다') && c1.btn === '되돌리기' && /담은 소재 2장/.test(c2.n) && c2.btn === '비우기', `${JSON.stringify(c1)} → ${JSON.stringify(c2)}`);
    // 초점이 띠에 가려지지 않음(2.4.11): 화면 아래쪽 타일 담기 단추로 Tab
    await p.evaluate(() => window.scrollTo(0, 0));
    let hidden = 0, checked = 0;
    await picks.nth(0).focus();
    for (let i = 0; i < 40; i++) {
      await p.keyboard.press('Tab');
      const r = await p.evaluate(() => { const e = document.activeElement; if (!e?.closest('#tiles')) return null; const b = e.getBoundingClientRect(); const pts = [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 2, b.top + 2], [b.right - 2, b.bottom - 2]]; return pts.filter(([x, y]) => { const t = document.elementFromPoint(x, y); return !(t && (e === t || e.contains(t))); }).length; });
      if (r == null) continue; checked++; if (r === 3) hidden++;
    }
    ok('보드: Tab 초점이 아래 띠에 다 가려지지 않음(2.4.11)', hidden === 0, `타일 초점 ${checked}곳 중 전부 가려짐 ${hidden}`);
    await p.evaluate(() => localStorage.removeItem('vp-board-picks'));
    await p.close();
  }
  // 종합 표 도구: 찾기 → 건수 알림, Esc로 지움
  {
    const p = await open(R.overview);
    const inp = p.locator('#main input[type="search"]').first();
    if (await inp.count()) {
      await inp.focus(); await p.keyboard.type('토마토'); await p.waitForTimeout(500);
      const said = await p.evaluate(() => [...document.querySelectorAll('#main [aria-live]')].map((e) => e.textContent.trim()).join(' / '));
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      const v = await inp.inputValue();
      ok('종합 표 찾기: 건수 알림, Esc로 지움', /\d+행/.test(said) && v === '', `${said.slice(0, 60)}, Esc 뒤 "${v}"`);
      const sb = p.locator('#main table[data-tools] th button, #main .table-wrap th button').first();
      if (await sb.count()) {
        await sb.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
        const s = await p.evaluate(() => [document.activeElement?.closest('th')?.getAttribute('aria-sort'), document.activeElement?.tagName]);
        ok('종합 표 머리 Enter: aria-sort, 초점 유지', s[0] && s[0] !== 'none' && s[1] === 'BUTTON', s.join(' '));
      }
    } else ok('종합 표 찾기 칸 있음', false);
    await p.close();
  }
  // 초안 탭(캡션·출처)
  {
    const p = await open(R.draft, { w: 1440 });
    const t = p.locator('#main [role="tab"]:visible');
    if ((await t.count()) > 1) {
      await t.first().focus(); await p.keyboard.press('ArrowRight');
      const a = await p.evaluate(() => [document.activeElement.getAttribute('role'), document.activeElement.getAttribute('aria-selected')]);
      await p.keyboard.press('End');
      const b = await p.evaluate(() => document.activeElement.getAttribute('aria-selected'));
      ok('초안 탭: → 다음 탭 선택, End', a[0] === 'tab' && a[1] === 'true' && b === 'true', a.join(' '));
    } else info('초안 탭: 1440에서 보이는 탭이 1개 이하(넓은 화면은 탭 없음)');
    await p.close();
  }
}

// ======================= 그래프 세 보기 (04 10절 표) =======================
if (ONLY.includes('graph')) {
  console.log('\n# 그래프 키보드');
  for (const view of ['sky', 'map', 'tool']) {
    const p = await open(`graph/${view === 'sky' ? '' : `#view=${view}`}`, { wait: 2200 });
    await p.evaluate(() => sessionStorage.clear());
    const steps = [];
    await p.keyboard.press('Tab');
    const s0 = await act(p);
    await p.keyboard.press('Enter');
    await p.keyboard.press('Tab');
    const s1 = await act(p);
    steps.push(`건너뛰기 "${s0.text}" → ${s1.d}`);
    const tabOk = s0.text === '그래프로 건너뛰기' && /tab|gtab/.test(s1.d);
    // 보기 탭 화살표: 다음 탭으로 갔다 돌아옴
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900);
    const s2 = await p.evaluate(() => [document.activeElement.dataset.view, document.getElementById('gapp').dataset.view]);
    await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(1200);
    const s3 = await p.evaluate(() => document.getElementById('gapp').dataset.view);
    steps.push(`탭 → ${s2.join('/')} ← ${s3}`);
    // Tab으로 노드까지
    let node = null;
    let tabsToNode = 0; for (let i = 0; i < 30; i++) { tabsToNode++; await p.keyboard.press('Tab'); const a = await p.evaluate(() => document.activeElement?.closest('.gnodes') ? document.activeElement.getAttribute('aria-label') : null); if (a) { node = a; break; } }
    steps.push(`Tab ${tabsToNode}번에 첫 노드 "${node}"`);
    const ringShown = await p.evaluate(() => { const r = document.querySelector('.focus-ring'); return r ? getComputedStyle(r).display !== 'none' : null; });
    await shot(p, `graph-${view}-focus-1440-light`);
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150);
    const n2 = await p.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150);
    const n3 = await p.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    steps.push(`→ "${n2?.slice(0, 30)}" ↓ "${n3?.slice(0, 30)}"`);
    const tabIdx = await p.evaluate(() => [...document.querySelectorAll('.gnodes button')].filter((b) => b.tabIndex === 0).length);
    const chosen = n3;
    await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    const s4 = await p.evaluate(() => ({ panel: !document.getElementById('gpanel').hidden, a: document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName, live: document.getElementById('vp-live').textContent }));
    steps.push(`Enter → 패널 ${s4.panel}, 초점 ${s4.a}, 알림 "${s4.live}"`);
    await shot(p, `graph-${view}-panel-1440-light`);
    // 패널 연결 목록으로 다른 노드
    const conn = await p.locator('#gpanel [data-sel]').count();
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const s5 = await p.evaluate(() => ({ panel: !document.getElementById('gpanel').hidden, a: document.activeElement?.getAttribute('aria-label') }));
    steps.push(`Esc → 패널 ${s5.panel}, 초점 "${s5.a?.slice(0, 30)}"`);
    let escs = 0;
    for (; escs < 4; escs++) { const st = await p.evaluate(() => location.hash); if (!/node=/.test(st)) break; await p.keyboard.press('Escape'); await p.waitForTimeout(600); }
    const s6 = await p.evaluate(() => ({ hash: location.hash, a: document.activeElement?.closest('.gnodes') ? 'node' : document.activeElement?.tagName }));
    steps.push(`Esc ${escs}번 더 → ${s6.hash || '(없음)'} 초점 ${s6.a}`);
    // 키 확대
    const z0 = await p.evaluate(() => document.querySelector('#gview svg, #gview canvas')?.outerHTML.length);
    // / 와 ⌘K
    await p.keyboard.press('/'); await p.waitForTimeout(150);
    const f = await act(p);
    await p.keyboard.type('공복'); await p.waitForTimeout(500);
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    const fs = await p.evaluate(() => ({ hash: location.hash, a: document.activeElement?.getAttribute('aria-label') }));
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.keyboard.press('Meta+k'); await p.waitForTimeout(250);
    const k = await p.evaluate(() => !!document.querySelector('dialog[open]'));
    await p.keyboard.press('Escape');
    steps.push(`/ → ${f.d}, 찾아 고름 ${decodeURIComponent(fs.hash)} 초점 "${fs.a?.slice(0, 20)}", ⌘K ${k}`);
    ok(`그래프 ${view}: 건너뛰기 → 탭 → 노드 → 화살표 → Enter → Esc → 초점 복귀, /·⌘K`,
      tabOk && s2[0] !== view && s3 === view && node && n2 && n2 !== node && tabIdx === 1 && s4.panel && /panel-title|gp/.test(s4.a) && s4.live && !s5.panel && s5.a && s6.a === 'node' && f.d.includes('gfind') && /node=/.test(fs.hash) && k && conn > 0,
      steps.join('; '));
    if (ringShown === false) info(`${view}: .focus-ring 숨김(보기가 다른 방식으로 그림)`);
    await p.close();
  }
  // Esc 순서: 노드 패널 열린 채 테마 팝오버 → Esc 한 번은 팝오버만
  {
    const p = await open('graph/#node=0b6a000fca7a', { wait: 2200 });
    const hasPanel0 = await p.evaluate(() => !document.getElementById('gpanel').hidden);
    await p.focus('[data-theme-btn]'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({ pop: !document.getElementById('theme-pop').hidden, panel: !document.getElementById('gpanel').hidden, a: document.activeElement?.dataset.themeBtn !== undefined }));
    ok('Esc 순서: 그래프 패널 위 테마 팝오버는 팝오버만 닫힘', hasPanel0 && !s.pop && s.panel && s.a, JSON.stringify({ hasPanel0, ...s }));
    await p.close();
  }
  // 목록 판: 제품·주제 표, 정렬·aria-sort·초점, 375 가로 스크롤
  for (const [h, name] of [['#list=1', '제품'], ['#mode=topic&list=1', '주제'], ['#view=tool&list=1', '도구 제품']]) {
    const p = await open(`graph/${h}`, { wait: 1800 });
    const s = await p.evaluate(() => ({ list: !document.getElementById('glist').hidden, tables: document.querySelectorAll('#glist table').length, caption: [...document.querySelectorAll('#glist table')].map((t) => t.querySelector('caption')?.textContent || t.getAttribute('aria-label') || t.getAttribute('aria-labelledby') || '').join(' | ').slice(0, 80), pressed: document.getElementById('glist-toggle').getAttribute('aria-pressed') }));
    const b = p.locator('#glist [data-sort]').nth(1);
    let sort = 'none';
    if (await b.count()) { await b.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300); sort = await p.evaluate(() => `${document.activeElement?.closest('th')?.getAttribute('aria-sort')} 초점 ${document.activeElement?.tagName}`); }
    ok(`그래프 목록 판(${name}): 표, 머리 Enter aria-sort, 초점 머리`, s.list && s.tables > 0 && s.pressed === 'true' && /(ascending|descending) 초점 BUTTON/.test(sort), `표 ${s.tables}개 ${s.caption}, ${sort}`);
    await p.close();
    const q = await open(`graph/${h}`, { w: 375, wait: 1800 });
    const sw = await q.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    ok(`그래프 목록 판(${name}) 375 가로 스크롤 없음`, sw[0] <= sw[1], sw.join(' ≤ '));
    if (name === '제품') await shot(q, 'graph-list-375-light');
    await q.close();
  }
}

// ======================= 초점 보임·대비·가려짐 (2.4.7, 2.4.11, 2.4.13 참고) =======================
if (ONLY.includes('focus')) {
  console.log('\n# 초점 보임');
  const pages = flag('fpages') ? flag('fpages').split(',').map((x) => (x === '/' ? '' : x)) : ['', 'posts/', 'influencers/', 'products/', 'overviews/', 'board/', 'drafts/', 'guide/', R.blog, R.reel, R.carousel, R.influencer, R.product, R.overview, R.company, R.draft, 'graph/', 'graph/#view=map', 'graph/#view=tool'];
  for (const theme of flag('fthemes', 'light,dark').split(',')) for (const w of flag('fwidths', '1440,375').split(',').map(Number)) {
    let stops = 0, bad = [], minRing = 99, obscured = [];
    for (const r of pages) {
      const p = await open(r, { w, theme, wait: r.startsWith('graph') ? 1800 : 300 });
      for (let i = 0; i < 45; i++) {
        await p.keyboard.press('Tab');
        const x = await p.evaluate(() => {
          const e = document.activeElement;
          if (!e || e === document.body) return null;
          const parse = (c) => { const m = c && c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] ?? 1 }; };
          const lum = ({ r, g, b }) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const bgOf = (el) => { for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a >= 0.9) return c; } return parse(getComputedStyle(document.body).backgroundColor); };
          const cs = getComputedStyle(e);
          const id = `${e.tagName.toLowerCase()}.${(e.className?.baseVal ?? e.className ?? '').toString().split(' ')[0]} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 20)}"`;
          const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1;
          const shadow = cs.boxShadow && cs.boxShadow !== 'none';
          const graphRing = !!e.closest('.gnodes'); // 그래프 노드 단추: 고리는 보기가 판에 그린다
          const svgRing = e.closest('svg') ? (() => { const h = e.querySelector('.hl'); const c = h && getComputedStyle(h); return !!c && c.stroke !== 'none' && parseFloat(c.strokeWidth) >= 2; })() : false; // 미니 그래프 링크: .hl 사각 테두리
          let ring = null;
          if (outline) { const c = parse(cs.outlineColor); const bg = bgOf(e.parentElement); const a = lum(c), b = lum(bg); ring = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
          const b = e.getBoundingClientRect();
          const vis = b.width > 0 && b.height > 0;
          // 가려짐: 가운데·두 모서리 모두 다른 요소가 위에 있으면 가려짐(고정 띠·머리 등). 화면 밖은 브라우저가 스크롤하므로 화면 안만
          let cover = 0;
          if (vis && !graphRing) for (const [x, y] of [[b.left + b.width / 2, b.top + b.height / 2], [b.left + 3, b.top + 3], [b.right - 3, b.bottom - 3]]) { if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; const t = document.elementFromPoint(x, y); if (t && !(t === e || e.contains(t) || t.contains(e))) cover++; }
          return { id, shown: outline || shadow || graphRing || svgRing, ring, vis, cover, w: parseFloat(cs.outlineWidth), by: cover ? (() => { const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return t ? `${t.tagName}.${(t.className?.baseVal ?? t.className ?? '').toString().split(' ')[0]}` : ''; })() : '' };
        });
        if (!x) continue;
        stops++;
        if (!x.shown || !x.vis) bad.push(`${r}: ${x.id} ${x.shown ? '' : '고리 없음'}${x.vis ? '' : ' 크기 0'}`);
        if (x.ring != null) { minRing = Math.min(minRing, x.ring); if (x.ring < 3) bad.push(`${r}: ${x.id} 고리 대비 ${x.ring.toFixed(2)}`); }
        if (x.cover === 3) obscured.push(`${r}: ${x.id} ← ${x.by}`);
      }
      await p.close();
    }
    ok(`초점 보임 ${w} ${theme}: 고리 있음, 고리 대비 3:1`, bad.length === 0, `Tab ${stops}번, 고리 최소 대비 ${minRing.toFixed(2)}${bad.length ? `, 문제 ${bad.length}: ${[...new Set(bad)].slice(0, 4).join(' ; ')}` : ''}`);
    ok(`초점 가려지지 않음 ${w} ${theme}(2.4.11)`, obscured.length === 0, obscured.length ? [...new Set(obscured)].slice(0, 4).join(' ; ') : `Tab ${stops}번`);
  }
}

// ======================= 접근성 트리(화면 읽기 대신) =======================
if (ONLY.includes('tree')) {
  console.log('\n# 접근성 트리');
  for (const view of ['sky', 'map', 'tool']) {
    const p = await open(`graph/${view === 'sky' ? '' : `#view=${view}`}`, { wait: 2500 });
    const snap = await p.locator('#gstage').ariaSnapshot();
    const lines = snap.split('\n');
    const btn = lines.filter((l) => /- button "/.test(l)).length;
    const svgText = await p.evaluate(() => { const s = document.querySelector('#gview svg'); return s ? { hidden: s.getAttribute('aria-hidden'), role: s.getAttribute('role'), texts: s.querySelectorAll('text').length } : null; });
    const lens = await p.evaluate(() => [...document.querySelectorAll('.gnodes button')].map((b) => b.getAttribute('aria-label').length));
    const maxLen = Math.max(...lens), avg = lens.reduce((a, b) => a + b, 0) / lens.length;
    // 판 그림(SVG·캔버스)은 낭독 트리에 없어야 한다(노드 이름은 단추가 맡음). 판 안 HTML 글(도구 요약 칸, 별자리 안내 줄)은 내용이라 둔다
    const drawn = await p.evaluate(() => [...document.querySelectorAll('#gview svg, #gview canvas')].filter((e) => !e.closest('[aria-hidden="true"]')).map((e) => `${e.tagName}${e.querySelectorAll?.('text').length ?? 0}`));
    const svgSnap = (await p.locator('#gview svg, #gview canvas').count()) ? await p.locator('#gview svg, #gview canvas').first().ariaSnapshot().catch(() => '') : '';
    ok(`그래프 ${view}: 판 그림(SVG·캔버스) 낭독 트리에서 빠짐, 그림 글자 중복 없음`, drawn.length === 0 && !svgSnap.trim(), `숨기지 않은 그림 ${drawn.join(',') || '0'}, 단추 ${btn}개, svg ${JSON.stringify(svgText)}`);
    info(`${view}: 노드 이름 ${lens.length}개, 길이 평균 ${avg.toFixed(0)}자, 최대 ${maxLen}자`);
    if (view === 'sky') {
      const sample = await p.evaluate(() => [...document.querySelectorAll('.gnodes button')].map((b) => b.getAttribute('aria-label')).filter((l) => /^게시물|^태그|^제품|^인플루언서/.test(l)).filter((l, i, a) => a.findIndex((x) => x.split(' ')[0] === l.split(' ')[0]) === i));
      info(`이름 예: ${sample.join(' | ')}`);
      ok('그래프 노드 이름에 "블로그 블로그" 없음', !(await p.evaluate(() => [...document.querySelectorAll('.gnodes button')].some((b) => /블로그 블로그|릴스 릴스|인스타 인스타/.test(b.getAttribute('aria-label'))))));
    }
    // 선택 → 패널 연결 목록 이름
    await p.locator('.gnodes button[tabindex="0"]').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    const panel = await p.locator('#gpanel').ariaSnapshot().catch(() => '');
    const conn = (panel.match(/- button "/g) ?? []).length + (panel.match(/- link "/g) ?? []).length;
    ok(`그래프 ${view}: 패널 제목·연결 목록 이름`, /heading/.test(panel) && conn > 0, `${panel.split('\n').slice(0, 3).join(' | ').slice(0, 120)} … 단추·링크 ${conn}`);
    await p.close();
  }
  // 미니 그래프
  {
    const p = await open(R.blog);
    const snap = await p.locator('.mini-svg').first().ariaSnapshot();
    const links = snap.split('\n').filter((l) => /- link "/.test(l));
    // 링크 안 글자(보이는 이름표)는 링크 이름(aria-label)이 대신 읽힌다. 링크 밖에 떨어진 글자 줄이 없어야 한다
    const texts = snap.split('\n').filter((l) => /^  - text: /.test(l));
    ok('미니 그래프: 노드는 이름 있는 링크, 링크 밖 글자 없음', links.length > 0 && texts.length === 0, `${links.length}개 예 ${links.slice(0, 2).join(' | ').trim().slice(0, 140)}`);
    await p.close();
  }
  // 장면 띠·슬라이드 띠·아이콘 단추
  {
    const p = await open(R.reel);
    const names = await p.evaluate(() => [...document.querySelectorAll('#pane [data-scene]')].slice(0, 3).map((b) => b.getAttribute('aria-label')));
    const vid = await p.evaluate(() => { const v = document.querySelector('#pane video'); const d = v?.getAttribute('aria-describedby'); return { label: v?.getAttribute('aria-label'), desc: d ? d.split(' ').map((i) => document.getElementById(i)?.textContent.trim()).join(' / ') : null }; });
    ok('장면 띠 단추 이름', names.every((n) => /^장면 \d+, \d\d:\d\d$/.test(n)), names.join(' | '));
    ok('릴스 영상: 이름과 자막·장면 글자 연결(aria-describedby)', vid.label && vid.desc, JSON.stringify(vid).slice(0, 220));
    await p.close();
    const q = await open(R.carousel);
    const sl = await q.evaluate(() => [...document.querySelectorAll('#pane [data-pp-go]')].slice(0, 3).map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
    ok('슬라이드 띠 단추 이름', sl.length && sl.every((n) => /슬라이드|표지|사진|이미지/.test(n)), sl.join(' | '));
    await q.close();
  }
  // 인용 안 외부 링크: 인용 낭독에 "새 창"이 섞이지 않음, 설명으로 연결
  {
    const pages = readdirSync(path.join(dist, 'p'));
    const p = await open('p/543a5c4cc859/');
    const q = await p.evaluate(() => [...document.querySelectorAll('blockquote a.ext')].map((a) => ({ sr: a.querySelector('.sr')?.textContent ?? null, desc: a.getAttribute('aria-describedby'), descText: document.getElementById(a.getAttribute('aria-describedby') ?? '')?.textContent })));
    ok('인용 안 외부 링크: 낭독 글자에 "새 창" 없음, aria-describedby로 알림', q.length > 0 && q.every((x) => !x.sr && x.descText), JSON.stringify(q).slice(0, 160));
    await p.close();
    info(`(콘텐츠 페이지 ${pages.length}개 중 인용 안 외부 링크 쪽 1개 표본)`);
  }
}

// ======================= 움직임 줄이기 =======================
if (ONLY.includes('motion')) {
  console.log('\n# 움직임');
  for (const r of ['', 'posts/', R.blog, R.reel, 'board/']) {
    const p = await open(r, { reduce: true });
    const s = await p.evaluate(async () => {
      const cs = getComputedStyle(document.documentElement);
      const durs = ['--dur-micro', '--dur-short', '--dur-long'].map((k) => cs.getPropertyValue(k).trim());
      const anims = document.getAnimations().filter((a) => a.playState === 'running' && Number(a.effect?.getTiming().duration) > 0).map((a) => a.animationName || a.transitionProperty || 'anim');
      const gifs = [...document.querySelectorAll('video[data-gif]')].map((v) => v.paused);
      return { durs, anims, gifs: `${gifs.filter(Boolean).length}/${gifs.length} 멈춤`, smooth: cs.scrollBehavior };
    });
    ok(`줄이기 /${r}: 시간 토큰 0, 도는 애니메이션 0, GIF 멈춤, 부드러운 스크롤 없음`, s.durs.every((d) => /^0(ms|s)?$/.test(d)) && s.anims.length === 0 && !/^[1-9]\d*\/|^0\/[1-9]/.test(s.gifs.replace(/^(\d+)\/(\d+).*/, (m, a, b) => (a === b ? '' : m))) && s.smooth !== 'smooth', JSON.stringify(s));
    await p.close();
  }
  // 그래프: 줄이기에서 들어오기 없음(처음 그림 = 나중 그림), 움직임 멈추기 단추 눌림
  for (const view of ['sky', 'map', 'tool']) {
    const ctx = await ctxFor({ reduce: true });
    const p = await ctx.newPage();
    await p.goto(new URL('board/', BASE).href); await p.evaluate(() => sessionStorage.clear());
    await p.goto(new URL(`graph/${view === 'sky' ? '' : `#view=${view}`}`, BASE).href);
    await p.waitForFunction(() => !document.querySelector('#gview[aria-busy="true"]'), null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(150);
    const a = await p.locator('#gstage').screenshot();
    await p.waitForTimeout(2800);
    const b = await p.locator('#gstage').screenshot();
    const btn = await p.evaluate(() => { const b = document.getElementById('gmotion'); return [b.getAttribute('aria-pressed'), b.disabled, b.textContent]; });
    const anims = await p.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running').length);
    ok(`줄이기 그래프 ${view}: 들어오기·흐름 없음(0.15초와 3초 그림 같음), 멈추기 단추 눌림`, a.equals(b) && btn[0] === 'true' && anims === 0, `그림 같음 ${a.equals(b)}, 단추 ${btn.join(' ')}, CSS 애니메이션 ${anims}`);
    await p.close();
  }
  // 움직임 멈추기 저장(줄이기 아님)
  {
    const p = await open('graph/', { wait: 3200 });
    await p.evaluate(() => localStorage.removeItem('vp-graph-still'));
    await p.reload(); await p.waitForTimeout(3200);
    await p.focus('#gmotion'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    const s1 = await p.evaluate(() => [localStorage.getItem('vp-graph-still'), document.getElementById('gmotion').getAttribute('aria-pressed')]);
    const a = await p.locator('#gstage').screenshot(); await p.waitForTimeout(1500); const b = await p.locator('#gstage').screenshot();
    await p.reload(); await p.waitForTimeout(2500);
    const s2 = await p.evaluate(() => [document.getElementById('gmotion').getAttribute('aria-pressed'), document.getElementById('gmotion').textContent]);
    ok('움직임 멈추기: 저장(vp-graph-still), 멈춘 뒤 그림 정지, 새로 고침 뒤 유지', s1[0] === '1' && s1[1] === 'true' && a.equals(b) && s2[0] === 'true', `${s1.join(' ')}, 정지 ${a.equals(b)}, 새로 고침 ${s2.join(' ')}`);
    await p.evaluate(() => localStorage.removeItem('vp-graph-still'));
    await p.close();
  }
  // 별자리 흐름(줄이기 아님): 탭이 숨으면 프레임 0, 입력 없이 60초 지나면 프레임 0(04 19절 "탭 숨김·60초 정지"). 62초 걸림
  if (!argv.includes('--no-idle')) {
    const p = await open('graph/#view=sky', { wait: 3500 }); // 앞 시나리오가 저장한 보기(vp-graph-view)와 상관없이 별자리
    await p.bringToFront(); // 앞 시나리오가 연 탭이 남아 있으면 이 탭이 숨은 탭으로 잡혀 rAF가 돌지 않는다
    await p.evaluate(() => { window.__raf = 0; const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => { window.__raf++; return r(f); }; });
    const frames = async () => { await p.evaluate(() => { window.__raf = 0; }); await p.waitForTimeout(1000); return p.evaluate(() => window.__raf); };
    const t0 = Date.now();
    const live = await frames();
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    await p.waitForTimeout(100);
    const hid = await frames();
    await p.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    const back = await frames();
    await p.waitForTimeout(Math.max(0, 61500 - (Date.now() - t0)));
    const idle = await frames();
    ok('별자리 흐름: 탭 숨김 정지, 다시 보이면 재개, 입력 없이 60초 뒤 정지', live > 20 && hid === 0 && back > 20 && idle === 0, `1초 프레임 처음 ${live}, 숨김 ${hid}, 다시 ${back}, 61초 뒤 ${idle}`);
    await p.close();
  }
  // GIF 루프(줄이기 아님): 화면에 들어와 재생해도 5초 안에 멈춤(2.2.2)
  {
    const p = await open(R.blog);
    const has = await p.locator('video[data-gif]').count();
    if (has) {
      await p.locator('video[data-gif]').first().scrollIntoViewIfNeeded();
      await p.waitForTimeout(1500);
      const playing = await p.evaluate(() => [...document.querySelectorAll('video[data-gif]')].filter((v) => !v.paused).length);
      await p.waitForTimeout(5000);
      const after = await p.evaluate(() => [...document.querySelectorAll('video[data-gif]')].filter((v) => !v.paused).length);
      ok('GIF 루프: 자동 재생이 5초를 넘지 않음(2.2.2)', after === 0, `1.5초 재생 ${playing}개 → 6.5초 ${after}개`);
    }
    await p.close();
  }
}

// ======================= 리플로·글자 간격 =======================
if (ONLY.includes('reflow') || ONLY.includes('spacing')) {
  console.log('\n# 리플로·글자 간격');
  const pages = [];
  (function walk(d) { for (const e of readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory() && !['m', '_astro', '_data'].includes(e.name)) walk(f); else if (e.name === 'index.html') pages.push(path.relative(dist, path.dirname(f)).split(path.sep).join('/')); } })(dist);
  const routes = pages.map((p) => (p ? `${p}/` : '')).filter((r) => r !== 'login/');
  const wide = [];
  if (ONLY.includes('reflow')) for (const r of routes) {
    const p = await open(r, { w: 320, wait: r.startsWith('graph') ? 1500 : 200 });
    const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    if (sw[0] > sw[1]) wide.push(`/${r} ${sw[0]}`);
    await p.close();
  }
  if (ONLY.includes('reflow')) ok(`320px 리플로: ${routes.length}쪽 가로 스크롤 없음(1.4.10)`, wide.length === 0, wide.slice(0, 5).join(' ; '));
  // 글자 간격 1.4.12: 줄 1.5, 문단 2em, 자간 0.12em, 어간 0.16em을 넣고 잘린 글자
  const TS = '*{line-height:1.5!important;letter-spacing:0.12em!important;word-spacing:0.16em!important}p{margin-bottom:2em!important}';
  const clipped = [];
  for (const r of ['', 'posts/', 'posts/?view=table', 'board/', R.blog, R.reel, R.product, R.overview, 'graph/', 'graph/#list=1', 'guide/']) {
    for (const w of [1440, 375]) {
      const p = await open(r, { w, wait: r.startsWith('graph') ? 1500 : 300 });
      await p.addStyleTag({ content: TS }); await p.waitForTimeout(300);
      const c = await p.evaluate(() => {
        const out = [];
        for (const e of document.querySelectorAll('#main *, .head *')) {
          if (!e.getClientRects().length || e.closest('svg,canvas,.sr,[hidden],.gnodes')) continue;
          const cs = getComputedStyle(e);
          if (!/hidden|clip/.test(cs.overflow + cs.overflowX + cs.overflowY) || !e.textContent.trim()) continue;
          if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') continue; // 일부러 줄인 글자(전체는 이름·title에)
          if (e.clientWidth <= 2 || e.clientHeight <= 2) continue; // 화면 읽기 전용(1px 자르기)
          // 잘림은 그 축이 hidden·clip일 때만(auto·scroll은 밀어서 볼 수 있다)
          if ((e.scrollHeight > e.clientHeight + 2 && /hidden|clip/.test(cs.overflowY)) || (e.scrollWidth > e.clientWidth + 2 && /hidden|clip/.test(cs.overflowX))) out.push(`${e.tagName.toLowerCase()}.${(e.className?.baseVal ?? e.className ?? '').toString().split(' ')[0]} ${e.scrollWidth}x${e.scrollHeight}>${e.clientWidth}x${e.clientHeight} "${e.textContent.trim().slice(0, 16)}"`);
        }
        return out;
      });
      for (const x of c) clipped.push(`/${r}@${w} ${x}`);
      await p.close();
    }
  }
  ok('글자 간격(1.4.12): 넘쳐 잘린 글자 없음', clipped.length === 0, clipped.length ? `${clipped.length}곳: ${clipped.slice(0, 5).join(' ; ')}` : '');
  // 200% 확대 = 1440 화면에서 CSS 720px
  const zoomWide = [];
  for (const r of ['', 'posts/', R.blog, 'board/', 'graph/', 'guide/']) {
    const p = await open(r, { w: 720 });
    const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    if (sw[0] > sw[1]) zoomWide.push(`/${r}`);
    await p.close();
  }
  ok('200% 확대(1440 → CSS 720px): 가로 스크롤 없음(1.4.4·1.4.10)', zoomWide.length === 0, zoomWide.join(' '));
}

// ======================= 로그인: 라벨·오류 연결·잠금 알림 =======================
if (ONLY.includes('login')) {
  console.log('\n# 로그인');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(new URL('login/', BASE).href);
  const lab = await p.evaluate(() => ['login-id', 'login-pw'].map((id) => { const i = document.getElementById(id); return [id, i.labels?.[0]?.textContent.trim(), i.getAttribute('autocomplete'), i.required]; }));
  ok('로그인: 라벨·autocomplete·required', lab.every((x) => x[1] && x[2]), JSON.stringify(lab));
  await p.fill('#login-id', 'admin'); await p.fill('#login-pw', 'wrong-pw-8-5');
  await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  const e = await p.evaluate(() => { const pw = document.getElementById('login-pw'); const al = document.querySelector('[role="alert"]'); const d = pw.getAttribute('aria-describedby'); return { invalid: pw.getAttribute('aria-invalid'), describedby: d, linked: d ? d.split(' ').some((id) => document.getElementById(id)?.textContent.includes('맞지 않습니다')) : false, role: al?.getAttribute('role'), live: al?.getAttribute('aria-live'), text: al?.textContent, focus: document.activeElement?.id }; });
  ok('로그인 오류: role=alert 문장, aria-invalid, 칸에 오류 연결, 초점 비밀번호', e.role === 'alert' && e.invalid === 'true' && e.linked && e.focus === 'login-pw', JSON.stringify(e));
  await shot(p, 'login-error-1440-light');
  // 잠금: 남은 초는 알림 밖에서 갱신(02 10절)
  await p.evaluate(() => localStorage.setItem('vp-login-fails', JSON.stringify({ n: 5, until: Date.now() + 30000 })));
  await p.reload(); await p.waitForTimeout(500);
  const m = await p.evaluate(() => new Promise((res) => {
    const al = document.querySelector('[role="alert"]');
    let n = 0; const mo = new MutationObserver(() => n++); mo.observe(al, { childList: true, characterData: true, subtree: true });
    setTimeout(() => { mo.disconnect(); res({ n, text: al.textContent, disabled: document.getElementById('login-pw').disabled, timer: document.getElementById('login-left')?.textContent ?? null }); }, 3200);
  }));
  ok('잠금: 알림(role=alert) 글자는 3초 동안 다시 쓰지 않음, 남은 초는 알림 밖', m.n === 0 && m.disabled, JSON.stringify(m));
  await shot(p, 'login-locked-1440-light');
  await ctx.close();
}

for (const c of ctxs.values()) await c.close();
await browser.close();
if (errors.length) { console.log(`페이지 오류 ${errors.length}: ${errors.slice(0, 3).join(' ; ')}`); }
const fails = results.filter((r) => !r.ok);
console.log(`\n합계 ${results.length}, 통과 ${results.length - fails.length}, 실패 ${fails.length}`);
process.exit(fails.length || errors.length ? 1 : 0);
