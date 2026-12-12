// 통합 시안 7-4 공용 스크립트. 뼈대는 시안 A. 데이터는 ../data/*.json(build-data.mjs 스냅샷)과 ../graph/layout-*.json만 쓴다. 지어낸 값 없음.
'use strict';

const DATA = '../data/';
const DETAIL_PAGE = {
  '20260306-insta-lalajipbop-DVi-5NAEtK2': 'post-reel.html',
  '20260306-blog-jh99716-224206775746': 'post-blog.html',
};
const FORMAT = { 'blog-post': '블로그', carousel: '인스타 캐러셀', reel: '인스타 릴스' };
const FORMAT_SHORT = { 'blog-post': '블로그 글', carousel: '캐러셀', reel: '릴스' };
const TYPE = { recipe: '레시피', review: '후기', promo: '홍보', lifestyle: '일상', gift: '선물', info: '정보' };
const KIND = { 'blog-image': '블로그 이미지', keyframe: '영상 장면', 'text-frame': '자막 프레임', slide: '캐러셀 슬라이드', 'slide-video-poster': '슬라이드 영상 표지', cover: '릴스 표지' };
const ORIENT = { landscape: '가로', portrait: '세로', square: '정사각' };
const PRODUCT_SHORT = { 'trofico-4drops': '4DROPS', 'vassilakis-eg200': 'EG200', 'vassilakis-mg200': 'MG200' };
// 회사 피할 표현(건강 효능, wiki/company/vanaplace.md)에 닿는 위키 태그. 숨기지 않고 표시만 붙인다(G5)
const AVOID_TAGS = new Set(['천연위고비']); // 건강 효능 주장 태그만. 공복은 사용 장면(vanaplace.md 시음 포인트 '아침 공복 레몬 샷')이라 넣지 않는다
const NAV = [
  ['posts', '게시물', 'posts.html'], ['influencers', '인플루언서', null], ['products', '제품', null], ['overviews', '종합', null],
  ['board', '소재 보드', 'board.html'], ['graph', '그래프', 'graph.html'], ['outputs', '초안', null],
];
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = () => matchMedia('(max-width: 60rem)').matches;

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const med = (src) => (src ? '../' + src : '');
const nf = (n) => (n == null ? '' : Number(n).toLocaleString('ko-KR'));
const ic = (n) => `<span class="ic i-${n}" aria-hidden="true"></span>`;
const dLong = (iso) => { if (!iso) return ''; const [y, mo, d] = iso.slice(0, 10).split('-').map(Number); return `${y}년 ${mo}월 ${d}일`; };
const mmss = (t) => { t = Math.floor(t || 0); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
const imgTag = (it, { cls = '', alt = '', lazy = false } = {}) => it
  ? `<img${cls ? ` class="${cls}"` : ''} src="${esc(med(it.thumb || it.src))}" alt="${esc(alt)}"${it.w ? ` width="${it.w}" height="${it.h}"` : ''}${lazy ? ' loading="lazy"' : ''}>`
  : '';

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}
let SITE = null;
let IDX = null;
async function site() {
  if (SITE) return SITE;
  SITE = await getJSON(DATA + 'site.json');
  IDX = {
    post: new Map(SITE.posts.map((p) => [p.stem, p])),
    prod: new Map(SITE.products.map((p) => [p.slug, p])),
    inf: new Map(SITE.influencers.map((i) => [i.slug, i])),
    byDate: [...SITE.posts].sort((a, b) => (a.published_at + a.stem).localeCompare(b.published_at + b.stem)),
  };
  return SITE;
}

const productName = (slug) => { const p = IDX?.prod.get(slug); return p ? `${p.brand.replace(/\s*\(.*?\)/, '')} ${p.name}` : slug; };
const productShort = (slug) => PRODUCT_SHORT[slug] || IDX?.prod.get(slug)?.name || slug;
const shortTitle = (p) => p.short_title || p.dish || `${p.handle} ${FORMAT_SHORT[p.format]}`;
const infName = (slug) => IDX?.inf.get(slug)?.display_name || slug;
const postHref = (stem) => DETAIL_PAGE[stem] || `posts.html?q=${encodeURIComponent(stem)}`;
const postAlias = (stem) => IDX?.post.get(stem)?.alias || stem;
const handlesHtml = (inf) => {
  const h = inf?.handles || {};
  const parts = [h.blog ? `<span>블로그 ${esc(h.blog)}</span>` : '', h.insta ? `<span>인스타 ${esc(h.insta)}</span>` : ''].filter(Boolean);
  return parts.length ? `<span class="handles">${parts.join('')}</span>` : '';
};

// 협찬 구간: 게시일 간격이 14일을 넘으면 새 구간(G2)
function periodsOf(posts) {
  const days = [...new Set(posts.map((p) => p.published_at))].sort();
  const out = [];
  let cur = null;
  for (const d of days) {
    if (cur && (Date.parse(d) - Date.parse(cur.to)) / 864e5 <= 14) cur.to = d;
    else { cur = { from: d, to: d }; out.push(cur); }
  }
  out.forEach((pr, i) => { pr.n = i + 1; pr.count = posts.filter((p) => p.published_at >= pr.from && p.published_at <= pr.to).length; });
  return out;
}

// 표지: 대표 이미지 가운데 OCR 글자가 없는 첫 컷, 없으면 첫 대표 이미지
function coverOf(p) {
  const ocr = new Map();
  const m = p.media || {};
  for (const it of [...(m.images || []), ...(m.slides || []), m.cover].filter(Boolean)) ocr.set(it.path, it.ocr);
  for (const v of m.videos || []) for (const sc of v.scenes || []) for (const f of sc.frames || []) ocr.set(f.path, f.ocr);
  const reps = (p.rep_images || []).filter((r) => r.exists !== false);
  return reps.find((r) => ocr.get(r.path) && ocr.get(r.path).has_text === false) || reps[0] || m.cover || null;
}

/* ---------- 머리 (S6: 바탕색 머리글, 테마는 메뉴 하나) ---------- */
function renderHead() {
  const head = $('#head');
  if (!head) return;
  const cur = document.body.dataset.nav || '';
  const links = NAV.map(([k, l, href]) => (href
    ? `<a href="${href}"${k === cur ? ' aria-current="page"' : ''}>${l}</a>`
    : `<a aria-disabled="true">${l}</a>`)).join('');
  head.innerHTML = `<div class="head-in wrap">
    <a class="brand" href="home.html" aria-label="VANAPLACE 위키 홈"${cur === 'home' ? ' aria-current="page"' : ''}><span class="wm" aria-hidden="true"></span><span class="brand-sub">위키</span></a>
    <nav class="nav" aria-label="주요 메뉴">${links}</nav>
    <div class="tools">
      <button class="tool" type="button" data-open-search aria-keyshortcuts="/ Meta+K Control+K"><span class="ic i-search" aria-hidden="true"></span><span class="tool-label">검색</span><kbd>/</kbd><span class="sr">검색 열기</span></button>
      <div class="theme">
        <button class="tool" type="button" data-theme-btn aria-expanded="false" aria-controls="theme-pop"><span class="ic i-monitor" aria-hidden="true"></span><span class="tool-label">테마</span><span class="sr">테마 바꾸기</span></button>
        <div class="pop" id="theme-pop" role="group" aria-label="테마" hidden></div>
      </div>
      <button class="tool" type="button" data-logout><span class="ic i-logout" aria-hidden="true"></span><span class="tool-label">로그아웃</span></button>
      <button class="tool menu-btn" type="button" data-menu aria-expanded="false" aria-controls="mobile-menu" aria-label="메뉴 열기"><span class="ic i-menu" aria-hidden="true"></span></button>
    </div></div>
    <div class="mmenu" id="mobile-menu" hidden></div>`;
}

/* ---------- 테마 (W12) ---------- */
function applyTheme(v) {
  const r = document.documentElement;
  if (v === 'light' || v === 'dark') r.setAttribute('data-theme', v); else r.removeAttribute('data-theme');
}
function currentTheme() { try { return localStorage.getItem('vp-theme') || 'system'; } catch { return 'system'; } }
function setTheme(v) {
  try { if (v === 'system') localStorage.removeItem('vp-theme'); else localStorage.setItem('vp-theme', v); } catch { /* 저장 불가 */ }
  applyTheme(v);
  syncThemeButtons();
  document.dispatchEvent(new CustomEvent('vp-theme'));
}
function syncThemeButtons() {
  const v = currentTheme();
  $$('[data-set-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setTheme === v)));
  const icon = $('[data-theme-btn] .ic');
  if (icon) icon.className = `ic i-${v === 'dark' ? 'moon' : v === 'light' ? 'sun' : 'monitor'}`;
}
const themeOptions = () => [['light', '라이트', 'sun'], ['dark', '다크', 'moon'], ['system', '시스템 설정', 'monitor']]
  .map(([v, l, i]) => `<button class="opt" type="button" data-set-theme="${v}" aria-pressed="false">${ic(i)}${l}</button>`).join('');

function initChrome() {
  const pop = $('#theme-pop');
  const btn = $('[data-theme-btn]');
  if (pop && btn) {
    pop.innerHTML = themeOptions();
    const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      pop.hidden = !open;
      if (open) $('[aria-pressed="true"]', pop)?.focus();
    });
    document.addEventListener('click', (e) => { if (!pop.hidden && !e.target.closest('.theme')) close(); });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); btn.focus(); } });
    pop.addEventListener('click', (e) => { if (e.target.closest('[data-set-theme]')) { close(); btn.focus(); } });
    // Tab으로 팝오버 밖으로 나가면 닫는다
    btn.closest('.theme')?.addEventListener('focusout', (e) => { if (!pop.hidden && !e.currentTarget.contains(e.relatedTarget)) close(); });
  }
  const menuBtn = $('[data-menu]');
  const mm = $('#mobile-menu');
  if (menuBtn && mm) {
    const links = $$('.nav a').map((a) => (a.hasAttribute('href') ? `<a href="${a.getAttribute('href')}"${a.getAttribute('aria-current') ? ' aria-current="page"' : ''}>${a.textContent}</a>` : `<a aria-disabled="true">${a.textContent}</a>`)).join('');
    mm.innerHTML = `<div class="wrap"><nav class="mmenu-nav" aria-label="주요 메뉴">${links}</nav>
      <p class="mmenu-label">테마</p><div class="mmenu-row">${themeOptions()}</div>
      <button class="tool" type="button" data-logout>${ic('logout')}로그아웃</button></div>`;
    menuBtn.addEventListener('click', () => {
      const open = menuBtn.getAttribute('aria-expanded') !== 'true';
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
      $('.ic', menuBtn).className = `ic i-${open ? 'x' : 'menu'}`;
      mm.hidden = !open;
      if (open) $('a[href]', mm)?.focus();
    });
    mm.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menuBtn.click(); menuBtn.focus(); } });
    // 테마를 고르면 메뉴를 닫고 메뉴 단추로 초점을 돌린다(T6 한 단계 줄임)
    mm.addEventListener('click', (e) => { if (e.target.closest('[data-set-theme]')) { setTimeout(() => { menuBtn.click(); menuBtn.focus(); }, 0); } });
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-set-theme]');
    if (t) setTheme(t.dataset.setTheme);
    if (e.target.closest('[data-logout]')) logout();
  });
  syncThemeButtons();
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.closest('.frame')?.classList.add('is-failed'); }, true);
}

/* ---------- 로그인 흉내 (W5, W14). 실제 보호는 7-12의 암호화가 한다 ---------- */
const AUTH = 'vp-auth';
function logout() {
  try { localStorage.removeItem(AUTH); sessionStorage.removeItem(AUTH); } catch { /* 무시 */ }
  location.href = 'login.html';
}

/* ---------- 복사: 토스트 없이 버튼 자리에서 "복사됨" ---------- */
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  window.__lastCopy = text;
  if (!btn) return;
  if (!btn._orig) btn._orig = btn.innerHTML;
  btn.classList.add('is-done');
  btn.innerHTML = `${ic('check')}복사됨`;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.innerHTML = btn._orig; btn._orig = null; btn.classList.remove('is-done'); }, 2000);
}
// S8: 인용은 "…" (위치, [[wiki/posts/{stem}]])
const quoteCopy = (body, loc, stem) => `${body.trim()} (${loc ? loc + ', ' : ''}[[wiki/posts/${stem}]])`;

/* ---------- 검색 (시안: 부분 문자열) ---------- */
function initSearch() {
  const dlg = document.createElement('dialog');
  dlg.className = 'search';
  dlg.setAttribute('aria-label', '검색');
  dlg.innerHTML = `<div class="search-top">${ic('search')}<label class="sr" for="q-global">검색어</label>
    <input class="input" id="q-global" type="search" autocomplete="off" placeholder="게시물, 인플루언서, 제품" aria-describedby="q-hint">
    <button class="tool" type="button" data-close aria-label="검색 닫기">${ic('x')}</button></div>
    <div class="search-body" id="q-results"><p class="hint" id="q-hint">두 글자 이상 입력하세요.</p></div>`;
  document.body.append(dlg);
  const input = $('input', dlg);
  const out = $('#q-results', dlg);
  const hint = out.innerHTML;
  const open = async () => {
    if (!dlg.open) dlg.showModal();
    input.focus(); input.select();
    try { await site(); } catch { out.innerHTML = '<p class="hint">색인을 불러오지 못했습니다. 새로고침해 주세요.</p>'; }
  };
  $$('[data-open-search]').forEach((b) => b.addEventListener('click', open));
  $('[data-close]', dlg).addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !dlg.open && document.body.dataset.page !== 'graph')) { e.preventDefault(); open(); }
  });
  const mark = (s, q) => { const i = s.toLowerCase().indexOf(q); return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length)); };
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2 || !SITE) { out.innerHTML = hint; return; }
    const hit = (arr) => arr.some((v) => v && String(v).toLowerCase().includes(q));
    const posts = SITE.posts.filter((p) => hit([p.short_title, p.title, p.topic, p.summary, p.handle, p.influencer_display_name, p.stem, p.dish, ...(p.tags || [])]))
      .sort((a, b) => b.published_at.localeCompare(a.published_at));
    const infs = SITE.influencers.filter((i) => hit([i.slug, i.display_name, i.handles?.blog, i.handles?.insta]));
    const prods = SITE.products.filter((p) => hit([p.brand, p.name, p.category, ...(p.aliases || [])]));
    const group = (title, n, items) => (n ? `<h3>${title} ${n}건</h3><ul>${items}</ul>` : '');
    const html = group('게시물', posts.length, posts.slice(0, 8).map((p) => `<li><a href="${postHref(p.stem)}"><span>${mark(shortTitle(p), q)}</span><span class="sub">${esc(p.influencer_display_name)}, ${p.published_at}, ${FORMAT[p.format]}</span></a></li>`).join('')
      + (posts.length > 8 ? `<li><a href="posts.html?q=${encodeURIComponent(input.value.trim())}"><span>게시물 ${posts.length}건 모두 보기</span></a></li>` : ''))
      + group('인플루언서', infs.length, infs.slice(0, 6).map((i) => `<li><a href="posts.html?influencer=${encodeURIComponent(i.slug)}"><span>${mark(i.display_name || i.slug, q)}</span><span class="sub">게시물 ${i.posts.length}건</span></a></li>`).join(''))
      + group('제품', prods.length, prods.map((p) => `<li><a href="${p.posts.length ? `posts.html?product=${p.slug}` : `home.html#gap-${p.slug}`}"><span>${mark(productName(p.slug), q)}</span><span class="sub">${esc(p.category)}, 게시물 ${p.posts.length}건</span></a></li>`).join(''));
    out.innerHTML = html || `<p class="hint">"${esc(input.value.trim())}"에 맞는 결과가 없습니다.</p>`;
  });
  dlg.addEventListener('keydown', (e) => {
    // type="search"는 첫 Esc에 글자만 지운다. 한 번에 닫는다
    if (e.key === 'Escape') { e.preventDefault(); dlg.close(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = $$('a', out);
    if (!links.length) return;
    e.preventDefault();
    const i = links.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? (i < 0 ? 0 : Math.min(i + 1, links.length - 1)) : (i <= 0 ? -1 : i - 1);
    (next < 0 ? input : links[next]).focus();
  });
}

/* ---------- 바닥글: 위키 기준일 ---------- */
async function initFoot() {
  const dl = $('#basis');
  if (!dl) return;
  try {
    const s = await site();
    dl.innerHTML = `<div><dt>마지막 빌드</dt><dd>${s.basis.generated_at.slice(0, 10)} ${s.basis.generated_at.slice(11, 16)}</dd></div>
      <div><dt>최신 게시일</dt><dd>${s.basis.latest_published_at}</dd></div>
      <div><dt>최신 수집일</dt><dd>${s.basis.latest_collected_at}</dd></div>`;
  } catch { dl.innerHTML = '<div><dt>기준일</dt><dd>불러오지 못함</dd></div>'; }
}

/* ---------- 사진 크게 보기 (대화상자, 닫으면 누른 자리로 돌아간다) ---------- */
let viewer = null;
function openViewer(list, index, opts = {}) {
  const back = document.activeElement;
  if (!viewer) {
    viewer = document.createElement('dialog');
    viewer.className = 'viewer';
    document.body.append(viewer);
    viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
    viewer.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); viewer._go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); viewer._go(-1); }
    });
    viewer.addEventListener('close', () => { viewer._back?.focus?.({ preventScroll: true }); viewer.innerHTML = ''; });
  }
  viewer._back = back;
  let i = index;
  const draw = () => {
    const it = list[i];
    const p = IDX?.post.get(it.stem);
    viewer.innerHTML = `<div class="viewer-in">
      <div class="viewer-photo"><img src="${esc(med(it.src))}" alt="${esc(`${it.label}, ${p ? shortTitle(p) : ''}`)}" ${it.w ? `width="${it.w}" height="${it.h}"` : ''}></div>
      <div class="viewer-side">
        <h2>${esc(it.label)}</h2>
        <dl>
          ${p ? `<div><dt>게시물</dt><dd><a href="${postHref(p.stem)}">${esc(shortTitle(p))}</a></dd></div>
          <div><dt>인플루언서</dt><dd>${esc(p.influencer_display_name)}</dd></div>
          <div><dt>게시일</dt><dd class="num">${p.published_at}</dd></div>` : ''}
          ${it.kind ? `<div><dt>종류</dt><dd>${KIND[it.kind] || it.kind}${it.time != null ? `, ${mmss(it.time)}` : ''}</dd></div>` : ''}
          ${it.w ? `<div><dt>크기</dt><dd class="num">${it.w} × ${it.h}${it.orient ? `, ${ORIENT[it.orient]}` : ''}</dd></div>` : ''}
          ${it.ocr != null ? `<div><dt>사진 속 글자</dt><dd>${it.ocr ? '있음' : '없음'}</dd></div>` : ''}
          <div><dt>경로</dt><dd class="mono">${esc(it.path)}</dd></div>
        </dl>
        <div class="row"><button class="tbtn" type="button" data-v-copy>${ic('copy')}경로 복사</button>${opts.pick ? opts.pick(it) : ''}</div>
        <div class="row">
          <button class="tool" type="button" data-v-prev aria-label="이전 사진"${i === 0 ? ' disabled' : ''}>${ic('left')}</button>
          <span class="status num">${i + 1} / ${list.length}</span>
          <button class="tool" type="button" data-v-next aria-label="다음 사진"${i === list.length - 1 ? ' disabled' : ''}>${ic('right')}</button>
        </div>
      </div></div>
      <button class="tool viewer-close" type="button" data-v-close aria-label="닫기">${ic('x')}</button>`;
    $('[data-v-copy]', viewer).addEventListener('click', (e) => copyText(it.path, e.currentTarget));
    $('[data-v-close]', viewer).addEventListener('click', () => viewer.close());
    $('[data-v-prev]', viewer).addEventListener('click', () => viewer._go(-1));
    $('[data-v-next]', viewer).addEventListener('click', () => viewer._go(1));
    opts.onDraw?.(viewer, it, i);
  };
  viewer._go = (d) => {
    const n = i + d; if (n < 0 || n >= list.length) return; i = n; draw();
    // 끝 사진에서 가던 쪽 단추가 비활성이면 반대쪽 단추, 그것도 없으면 닫기로 초점을 둔다(초점이 body로 빠지면 화살표 키가 멈춘다)
    const want = $(d > 0 ? '[data-v-next]' : '[data-v-prev]', viewer);
    const other = $(d > 0 ? '[data-v-prev]' : '[data-v-next]', viewer);
    (!want.disabled ? want : !other.disabled ? other : $('[data-v-close]', viewer)).focus();
  };
  viewer._redraw = draw;
  draw();
  if (!viewer.open) viewer.showModal();
  $('[data-v-close]', viewer).focus();
}

/* ---------- 위키 마크다운 → HTML (시안용 최소 변환기) ---------- */
function wikiLink(raw, inner, ctx) {
  const embed = raw.startsWith('!');
  const [target, alias] = inner.split(/\\?\|/);
  const res = ctx.links?.get(target);
  const kind = res?.kind;
  if (/^references\//.test(target)) {
    const m = target.match(/^references\/(?:img\/)?(.+?)(?:\.pdf)?(?:#page=(\d+))?$/);
    return esc(alias || (m ? `${m[1].split('/').pop()}${m[2] ? ` p.${m[2]}` : ''}` : target));
  }
  if (kind === 'product' || /^wiki\/products\//.test(target)) {
    const id = res?.id || target.split('/').pop();
    const has = IDX?.prod.get(id)?.posts.length;
    return `<a href="${has ? `posts.html?product=${encodeURIComponent(id)}` : `home.html#gap-${encodeURIComponent(id)}`}">${esc(alias || productName(id))}</a>`;
  }
  if (/^wiki\/posts\//.test(target)) {
    const id = target.split('/').pop();
    const p = IDX?.post.get(id);
    return `<a href="${postHref(id)}">${esc(alias || (p ? shortTitle(p) : postAlias(id)))}</a>`;
  }
  if (/^wiki\/influencers\//.test(target)) {
    const id = target.split('/').pop();
    return `<a href="posts.html?influencer=${encodeURIComponent(id)}">${esc(alias || infName(id))}</a>`;
  }
  if (kind === 'clip') {
    return `<button class="seek" type="button" data-seek="${res.start}">${esc(alias || '클립')} ${mmss(res.start)}</button>`;
  }
  if (kind === 'raw-image' || /\.(jpe?g|png|gif|webp)$/i.test(target)) {
    const n = target.match(/\/images\/(\d{3})\.\w+$/)?.[1];
    const label = alias || ctx.labelOf?.(target) || target.split('/').pop();
    if (embed) return `\u0001${target}\u0001`;
    if (n && ctx.blog) return `<button class="imgref" type="button" data-n="${n}">${esc(label)}</button>`;
    if (res) return `<button class="imgref" type="button" data-view-path="${esc(target)}">${esc(label)}</button>`;
    return esc(label);
  }
  return esc(alias || target.split('/').pop());
}

function inline(s, ctx) {
  const keep = [];
  const ph = (h) => `\u0000${keep.push(h) - 1}\u0000`;
  s = s.replace(/`([^`]+)`/g, (m, c) => ph(`<code>${esc(c)}</code>`));
  s = s.replace(/!?\[\[([^\]]+)\]\]/g, (m, inner) => ph(wikiLink(m, inner, ctx)));
  s = esc(s);
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[\^(\d+)\]/g, '<sup>$1</sup>');
  if (ctx.seek) {
    s = s.replace(/장면 (\d+), (\d\d):(\d\d)~(\d\d):(\d\d)/g, (m, id, a, b) => {
      const sc = ctx.scenes?.get(Number(id));
      const t = sc ? sc.start : Number(a) * 60 + Number(b);
      return ph(`<button class="seek" type="button" data-seek="${t}">${m}</button>`);
    });
    s = s.replace(/(\d\d):(\d\d)~(\d\d):(\d\d)/g, (m, a, b) => ph(`<button class="seek" type="button" data-seek="${Number(a) * 60 + Number(b)}">${m}</button>`));
  }
  if (ctx.blog) {
    s = s.replace(/이미지 (\d{3})((?:\s?[~·,]\s?\d{3})*)/g, (m, first, rest) => {
      const a = (n) => ph(`<button class="imgref" type="button" data-n="${n}">${n}</button>`);
      return '이미지 ' + a(first) + rest.replace(/(\s?[~·,]\s?)(\d{3})/g, (x, sep, n) => sep + a(n));
    });
  }
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[Number(i)]);
}

function renderQuote(lines, ctx) {
  const text = lines.join('\n');
  const m = text.match(/^([\s\S]*?["”])\s*\(([^()]*(?:\([^()]*\))?[^()]*)\)\s*$/);
  const body = m ? m[1] : text;
  const loc = m ? m[2] : '';
  const id = ctx.quotes.push({ body, loc }) - 1;
  return `<figure class="quote"><blockquote><p>${body.split('\n').map((l) => inline(l, { ...ctx, blog: false, seek: false })).join('<br>')}</p></blockquote>
    <figcaption>${loc ? `<span>${inline(loc, ctx)}</span>` : ''}<button class="tbtn" type="button" data-quote="${id}">${ic('copy')}인용 복사</button></figcaption></figure>`;
}

function renderTable(rows, ctx) {
  const split = (r) => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
  const head = split(rows[0]);
  const body = rows.slice(2).map(split);
  const numCol = head.map((_, ci) => body.length > 0 && body.every((r) => /^[\d,.]+$/.test(r[ci] || '')));
  const wide = head.length >= 4;
  return `<div class="table-wrap${wide ? ' t-wide' : ''}" tabindex="0" role="region" aria-label="${esc(head.join(', '))} 표"><table>
    <thead><tr>${head.map((h, i) => `<th scope="col"${numCol[i] ? ' class="num"' : ''}>${inline(h, ctx)}</th>`).join('')}</tr></thead>
    <tbody>${body.map((r) => `<tr>${head.map((_, i) => `<td${numCol[i] ? ' class="num"' : ''}>${inline(r[i] || '', ctx)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function renderEmbeds(paths, ctx) {
  return `<ul class="embeds">${paths.map((p) => {
    const res = ctx.links?.get(p);
    const n = p.match(/\/images\/(\d{3})\.\w+$/)?.[1];
    const label = ctx.labelOf?.(p) || p.split('/').pop();
    const img = res ? `<span class="frame r45"><img src="${esc(med(res.thumb || res.src))}" alt="" loading="lazy"></span>` : '';
    const open = n && ctx.blog ? `<button class="emb" type="button" data-n="${n}" aria-label="${esc(label)} 옆 칸에 보기">${img}</button>` : `<button type="button" data-view-path="${esc(p)}" aria-label="${esc(label)} 크게 보기">${img}</button>`;
    return `<li><figure>${open}<figcaption>${esc(label)}</figcaption></figure></li>`;
  }).join('')}</ul>`;
}

function md(src, ctx) {
  const lines = src.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const isBlockStart = (l) => /^(#{2,4} |\||>|!\[\[|\s*(?:[-*]|\d+\.) )/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = line.match(/^(#{2,4}) (.*)$/))) {
      const lvl = m[1].length;
      const id = lvl === 2 ? `s-${ctx.toc.length + 1}` : '';
      if (lvl === 2) ctx.toc.push({ id, text: m[2] });
      out.push(`<h${lvl}${id ? ` id="${id}"` : ''}>${inline(m[2], ctx)}</h${lvl}>`);
      if (lvl === 2) ctx.hashtags = m[2] === '해시태그';
      i++; continue;
    }
    if (line.startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      out.push(renderTable(rows, ctx)); continue;
    }
    if (line.startsWith('>')) {
      const q = [];
      while (i < lines.length && lines[i].startsWith('>')) q.push(lines[i++].replace(/^> ?/, ''));
      out.push(renderQuote(q, ctx)); continue;
    }
    if (/^!\[\[[^\]]+\]\]\s*$/.test(line)) {
      const ps = [];
      while (i < lines.length && /^!\[\[[^\]]+\]\]\s*$/.test(lines[i])) ps.push(lines[i++].match(/^!\[\[([^\]|]+)/)[1]);
      out.push(renderEmbeds(ps, ctx)); continue;
    }
    if ((m = line.match(/^(\s*)([-*]|\d+\.) /))) {
      const ordered = /\d/.test(m[2]);
      const items = [];
      while (i < lines.length) {
        const l = lines[i];
        const im = l.match(/^([-*]|\d+\.) (.*)$/);
        if (im) { items.push([im[2]]); i++; continue; }
        if (items.length && /^\s{2,}\S/.test(l)) { items[items.length - 1].push(l.replace(/^\s{2,3}/, '')); i++; continue; }
        if (items.length && !l.trim() && /^\s{2,}\S/.test(lines[i + 1] || '')) { items[items.length - 1].push(''); i++; continue; }
        break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((it) => {
        const [first, ...rest] = it;
        const child = rest.length ? md(rest.join('\n'), ctx) : '';
        return `<li>${inline(first, ctx)}${child}</li>`;
      }).join('')}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i]))) para.push(lines[i++]);
    out.push(`<p${ctx.hashtags ? ' class="hashtags"' : ''}>${para.map((l) => inline(l, ctx)).join('<br>')}</p>`);
  }
  return out.join('\n');
}

// 위키 "구성 분석"의 장면 표(| 장면 | 시각 | 화면 | 자막·음성 |)에서 장면별 정리본을 읽는다 (S11)
function sceneNotes(body) {
  const m = body.match(/^\| 장면 \| 시각 \| 화면 \| 자막·음성 \|\n\|[-| ]+\|\n((?:\|.*\|\n?)+)/m);
  const map = new Map();
  if (!m) return map;
  for (const row of m[1].trim().split('\n')) {
    const c = row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((x) => x.trim());
    if (/^\d+$/.test(c[0])) map.set(Number(c[0]), { time: c[1], screen: c[2], sub: c[3] });
  }
  return map;
}

/* ---------- 게시물 카드 ---------- */
function postCard(p, { facts = false } = {}) {
  const c = coverOf(p);
  const fx = facts
    ? `<dl class="facts"><div class="bare"><dt>게시일</dt><dd>${p.published_at}</dd></div><div class="bare"><dt>형식</dt><dd>${FORMAT_SHORT[p.format]}</dd></div></dl>
       <dl class="facts"><div class="bare"><dt>제품</dt><dd>${p.products.map(productShort).join(', ')}</dd></div><div><dt>좋아요</dt><dd>${nf(p.metrics?.likes)}</dd></div></dl>`
    : `<dl class="facts"><div class="bare"><dt>게시일</dt><dd>${p.published_at}</dd></div><div class="bare"><dt>형식</dt><dd>${FORMAT_SHORT[p.format]}</dd></div></dl>`;
  return `<li class="card">
    <a class="card-link" href="${postHref(p.stem)}"><span class="frame r45">${imgTag(c, { lazy: true })}</span>
      <h3 class="card-title">${esc(shortTitle(p))}</h3></a>
    <div class="card-meta"><p class="who">${esc(p.influencer_display_name)}</p>${fx}</div>
  </li>`;
}

function failBox(el, what) {
  el.innerHTML = `<div class="empty"><p>${what}을 불러오지 못했습니다.</p><button class="tbtn" type="button" onclick="location.reload()">다시 불러오기</button></div>`;
}

/* ---------- 데이터 표식 (그래프와 같은 인코딩) ---------- */
const DATA_VAR = { 'trofico-4drops': '--data-trofico', 'vassilakis-eg200': '--data-eg200', 'vassilakis-mg200': '--data-mg200' };
function postMark(p, r) {
  const both = p.products.includes('vassilakis-eg200') && p.products.includes('vassilakis-mg200');
  const cols = both ? ['var(--data-eg200)', 'var(--data-mg200)'] : [`var(${DATA_VAR[p.products[0]] || '--ink-muted'})`];
  const insta = p.platform === 'insta';
  if (!insta) {
    if (cols.length === 1) return `<circle r="${r}" style="fill:${cols[0]}"/>`;
    return `<path d="M0,${-r}A${r},${r} 0 0 0 0,${r}Z" style="fill:${cols[0]}"/><path d="M0,${-r}A${r},${r} 0 0 1 0,${r}Z" style="fill:${cols[1]}"/>`;
  }
  const ri = r - 1;
  if (cols.length === 1) return `<circle r="${ri}" style="fill:var(--surface);stroke:${cols[0]};stroke-width:2"/>`;
  return `<circle r="${ri}" style="fill:var(--surface)"/><path d="M0,${-ri}A${ri},${ri} 0 0 0 0,${ri}" style="fill:none;stroke:${cols[0]};stroke-width:2"/><path d="M0,${-ri}A${ri},${ri} 0 0 1 0,${ri}" style="fill:none;stroke:${cols[1]};stroke-width:2"/>`;
}

/* 제품 페이지용 정적 고리(G2 초점): 그 제품의 게시물을 12시부터 시계 방향 게시일 순으로 */
function ringSvg(prodSlug, layout) {
  const f = layout?.focus?.[`product:${prodSlug}`];
  if (!f) return '';
  const R = layout.radii.post;
  const S = 64 / R;
  const dots = Object.entries(f.pos).filter(([id]) => id.startsWith('post:')).map(([id, [x, y]]) => {
    const p = IDX.post.get(id.slice(5));
    return p ? `<g transform="translate(${(x * S).toFixed(1)} ${(y * S).toFixed(1)})">${postMark(p, 3.6)}</g>` : '';
  }).join('');
  const ticks = f.months.map((m) => {
    const a = (m.angle * Math.PI) / 180;
    return `<line class="tick" x1="${(Math.cos(a) * 56).toFixed(1)}" y1="${(Math.sin(a) * 56).toFixed(1)}" x2="${(Math.cos(a) * 72).toFixed(1)}" y2="${(Math.sin(a) * 72).toFixed(1)}"/>`;
  }).join('');
  return `<svg class="ring" viewBox="-80 -80 160 160" role="img" aria-label="${esc(productShort(prodSlug))} 게시물 ${f.count}건을 게시일 순으로 놓은 고리"><circle class="rg" r="64"/>${ticks}${dots}<rect x="-7" y="-7" width="14" height="14" style="fill:var(${DATA_VAR[prodSlug]})"/></svg>`;
}

/* ================= 화면 ================= */

/* 로그인 */
function pageLogin() {
  const form = $('#login-form');
  const id = $('#login-id');
  const pw = $('#login-pw');
  const remember = $('#login-remember');
  const alert = $('#login-alert');
  const btn = $('button[type="submit"]', form);
  const KEY = 'vp-login-fails';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };
  const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 무시 */ } };
  const demo = new URLSearchParams(location.search).get('demo');
  if (demo === 'locked') write({ n: 5, until: Date.now() + 30000 });
  if (demo === 'error') write({ n: 1, until: 0 });
  if (!demo) { const st = read(); if (st.until && st.until < Date.now()) write({ n: 0, until: 0 }); }
  let timer = null;
  const setLocked = (locked) => { [id, pw, remember, btn].forEach((el) => { el.disabled = locked; }); };
  const tick = () => {
    const st = read();
    const left = Math.ceil((st.until - Date.now()) / 1000);
    if (left > 0) {
      setLocked(true);
      alert.textContent = `5번 틀려서 잠시 잠갔습니다. ${left}초 뒤에 다시 시도할 수 있습니다.`;
      timer = setTimeout(tick, 1000);
    } else if (st.until) {
      write({ n: 0, until: 0 });
      setLocked(false);
      alert.textContent = '다시 시도할 수 있습니다.';
      id.focus();
    }
  };
  const st0 = read();
  if (st0.until > Date.now()) tick();
  else if (demo === 'error') { alert.textContent = '아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 4번.'; pw.setAttribute('aria-invalid', 'true'); }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (read().until > Date.now()) return;
    if (!id.value.trim() || !pw.value) {
      const f = !id.value.trim() ? id : pw;
      alert.textContent = f === id ? '아이디를 입력해 주세요.' : '비밀번호를 입력해 주세요.';
      f.setAttribute('aria-invalid', 'true'); f.focus();
      return;
    }
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = '확인 중';
    setTimeout(() => {
      btn.removeAttribute('aria-busy');
      btn.textContent = '로그인';
      if (id.value.trim() === 'admin' && pw.value === 'vanaplace') {
        write({ n: 0, until: 0 });
        const rec = JSON.stringify({ at: Date.now(), until: remember.checked ? Date.now() + 7 * 864e5 : null });
        try { (remember.checked ? localStorage : sessionStorage).setItem(AUTH, rec); } catch { /* 무시 */ }
        const next = new URLSearchParams(location.search).get('next');
        location.href = next && /^[\w-]+\.html/.test(next) ? next : 'home.html';
        return;
      }
      const n = read().n + 1;
      if (n >= 5) { write({ n, until: Date.now() + 30000 }); tick(); return; }
      write({ n, until: 0 });
      alert.textContent = `아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 ${5 - n}번.`;
      pw.setAttribute('aria-invalid', 'true');
      pw.select(); pw.focus();
    }, 250);
  });
  [id, pw].forEach((el) => el.addEventListener('input', () => el.removeAttribute('aria-invalid')));
  window.addEventListener('pagehide', () => clearTimeout(timer));
}

/* 홈 */
async function pageHome() {
  let s;
  try { s = await site(); } catch { failBox($('#main-data'), '위키 데이터'); return; }
  const prods = [...s.products].sort((a, b) => b.posts.length - a.posts.length || productName(a.slug).localeCompare(productName(b.slug)));
  const gapCount = (p) => (p.gaps ? p.gaps.md.split('\n').filter((l) => /^\s+- /.test(l)).length : 0);
  $('#intro-text').innerHTML = `<p>인플루언서 ${nf(s.counts.influencers)}명이 올린 협찬 게시물 ${nf(s.counts.posts)}건의 원문 인용과 사진을 모았습니다. 고치는 일은 Obsidian에서 하고, 여기서는 읽고 고릅니다.</p>
    <ul class="jump"><li><a href="posts.html">게시물 ${nf(s.counts.posts)}건</a></li><li><a href="board.html">소재 ${nf(s.counts.board_items)}장</a></li><li><a href="#gaps">제품별 빈칸</a></li></ul>`;
  // 블로그·인스타 짝(pair_stems)은 사진이 거의 같아 하나만 둔다(최근 것)
  const taken = new Set();
  const recent = [...s.posts].sort((a, b) => (b.published_at + b.stem).localeCompare(a.published_at + a.stem))
    .filter((p) => { if (taken.has(p.stem)) return false; taken.add(p.stem); (p.pair_stems || []).forEach((x) => taken.add(x)); return true; }).slice(0, 6);
  $('#recent').innerHTML = recent.map((p) => postCard(p)).join('');
  $('#recent-note').textContent = `${dLong(recent[0].published_at)}까지, 블로그·인스타 짝은 한 건만`;

  const lastOf = (p) => p.posts.map((x) => IDX.post.get(x)?.published_at).filter(Boolean).sort().at(-1);
  $('#ptable').innerHTML = `<table class="ptable"><caption class="sr">제품 ${prods.length}개</caption>
    <thead><tr><th scope="col">제품</th><th scope="col" class="hide-s">분류</th><th scope="col" class="hide-s">규격</th><th scope="col" class="num">게시물</th><th scope="col" class="hide-s num">최근 게시일</th><th scope="col" class="num">빈칸</th></tr></thead>
    <tbody>${prods.map((p) => {
      const img = p.images?.find((im) => im.exists);
      const g = gapCount(p);
      return `<tr><td class="name"><span class="pname"><span class="frame">${imgTag(img, { alt: '' })}</span><b>${esc(productName(p.slug))}</b></span></td>
        <td class="hide-s">${esc(p.category)}</td><td class="hide-s">${esc(p.sizes.join(', '))}</td>
        <td class="num">${p.posts.length ? `<a href="posts.html?product=${p.slug}">${p.posts.length}건</a>` : '<span class="none">0건</span>'}</td>
        <td class="hide-s num">${lastOf(p) || '<span class="none">없음</span>'}</td>
        <td class="num">${p.posts.length ? (g ? `<a href="#gap-${p.slug}">${g}개</a>` : '<span class="none">비교 없음</span>') : `<a href="#gap-none">협찬 전</a>`}</td></tr>`;
    }).join('')}</tbody></table>`;

  let layout = null;
  try { layout = await getJSON('../graph/layout-g2.json'); } catch { /* 고리 없이 */ }
  const ctx = { links: null, toc: [], quotes: [] };
  const withPosts = prods.filter((p) => p.posts.length);
  const without = prods.filter((p) => !p.posts.length);
  const rows = withPosts.map((p) => {
    const dates = p.posts.map((x) => IDX.post.get(x)?.published_at).filter(Boolean).sort();
    let gaps = '<p class="status gp">빈칸 비교가 아직 위키에 없습니다.</p>';
    if (p.gaps) {
      const items = p.gaps.md.split('\n').filter((l) => /^\s+- /.test(l)).map((l) => l.replace(/^\s+- /, '')).map((l) => l.replace(/^([^:：(]{2,40}):\s/, '**$1**: '));
      gaps = `<div class="gp"><ul>${items.map((l) => `<li>${inline(l, ctx)}</li>`).join('')}</ul></div>`;
    }
    return `<li class="gap-row" id="gap-${p.slug}">
      <div>${ringSvg(p.slug, layout)}</div>
      <div><h3>${esc(productName(p.slug))}</h3><p class="status">게시물 ${p.posts.length}건, ${dates[0]}부터 ${dates.at(-1)}까지</p></div>
      ${gaps}</li>`;
  });
  if (without.length) {
    rows.push(`<li class="gap-none" id="gap-none"><div class="gap-none-head"><h3>협찬 전인 제품 ${without.length}개</h3>
      <p>게시물이 없어 빈칸을 판단하지 않았습니다. 첫 협찬 브리핑에 쓸 회사 자료 셀링포인트입니다.</p></div>
      <ul class="none-grid">${without.map((p) => {
        const img = p.images?.find((im) => im.exists);
        const labeled = p.selling_points.some((sp) => sp.label);
        return `<li id="gap-${p.slug}"><span class="frame r45">${imgTag(img, { alt: '' })}</span><div><h4>${esc(productName(p.slug))}</h4>
          <p class="status">${esc(p.sizes.join(', '))}</p>
          <ul>${p.selling_points.map((sp) => `<li>${labeled ? esc(sp.label || '') : inline(sp.md.replace(/^- /, ''), ctx)}</li>`).join('')}</ul></div></li>`;
      }).join('')}</ul></li>`);
  }
  $('#gaps-list').innerHTML = rows.join('');
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();

  try {
    const b = await getJSON(DATA + 'board.json');
    const clean = b.items.filter((it) => it.is_rep && it.ocr_has_text === false);
    const seen = new Set();
    const pick = clean.sort((x, y) => y.published_at.localeCompare(x.published_at)).filter((it) => (seen.has(it.influencer) ? false : seen.add(it.influencer))).slice(0, 8);
    $('#board-note').textContent = `글자 없는 대표 컷 ${nf(clean.length)}장 가운데 인플루언서마다 한 장씩, 최근 순`;
    $('#board-strip').innerHTML = pick.map((it) => `<li><a href="board.html?rep=1&amp;notext=1&amp;inf=${encodeURIComponent(it.influencer)}" aria-label="${esc(`${it.label}, ${infName(it.influencer)}, 보드에서 보기`)}"><span class="frame r11">${imgTag(it)}</span></a></li>`).join('');
  } catch { $('#board-strip').innerHTML = '<li class="status">보드 미리보기를 불러오지 못했습니다.</li>'; }
}

/* 게시물 목록 */
async function pagePosts() {
  const root = $('#posts-app');
  let s;
  try { s = await site(); } catch { failBox(root, '게시물'); return; }
  const P = s.posts;
  const params = new URLSearchParams(location.search);
  const list = (k) => (params.get(k) ? params.get(k).split(',').filter(Boolean) : []);
  const st = {
    product: list('product'), fmt: list('fmt'), type: list('type'),
    influencer: params.get('influencer') || '', tag: params.get('tag') || '', disc: params.get('disc') || '',
    from: params.get('from') || '', to: params.get('to') || '', q: params.get('q') || '',
    sort: params.get('sort') || 'date', view: params.get('view') || 'grid',
  };
  const periods = periodsOf(P);
  const tags = Object.entries(P.reduce((a, p) => { p.tags.forEach((t) => { a[t] = (a[t] || 0) + 1; }); return a; }, {})).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const infs = [...s.influencers].sort((a, b) => (a.display_name || a.slug).localeCompare(b.display_name || b.slug, 'ko'));
  const dates = P.map((p) => p.published_at).sort();
  const lc = (x) => String(x || '').toLowerCase();
  const test = (p, skip) => {
    if (skip !== 'product' && st.product.length && !st.product.some((x) => p.products.includes(x))) return false;
    if (skip !== 'fmt' && st.fmt.length && !st.fmt.includes(p.format)) return false;
    if (skip !== 'type' && st.type.length && !st.type.includes(p.content_type)) return false;
    if (skip !== 'influencer' && st.influencer && p.influencer !== st.influencer) return false;
    if (skip !== 'tag' && st.tag && !p.tags.includes(st.tag)) return false;
    if (skip !== 'disc' && st.disc && String(p.disclosure) !== (st.disc === 'yes' ? 'true' : 'false')) return false;
    if (skip !== 'date' && st.from && p.published_at < st.from) return false;
    if (skip !== 'date' && st.to && p.published_at > st.to) return false;
    if (st.q) { const q = lc(st.q); if (![p.short_title, p.title, p.topic, p.summary, p.stem, p.influencer_display_name, p.handle, p.dish, ...p.tags].some((v) => lc(v).includes(q))) return false; }
    return true;
  };
  const count = (skip, fn) => P.filter((p) => test(p, skip) && fn(p)).length;
  const avoidMark = (t) => (AVOID_TAGS.has(t) ? `<span class="avoid"><span class="sr">,</span>회사 피할 표현</span>` : '');

  root.innerHTML = `<div class="posts-layout">
    <aside class="filters" id="filters" data-open="false" aria-label="필터">
      <form id="filter-form" onsubmit="return false">
        <div class="field" style="padding-bottom: var(--space-md)"><label class="label" for="f-q">제목·요약에서 찾기</label><input class="input" id="f-q" name="q" type="search" value="${esc(st.q)}" autocomplete="off"></div>
        <fieldset><legend>제품</legend><div data-group="product"></div></fieldset>
        <fieldset><legend>플랫폼·포맷</legend><div data-group="fmt"></div></fieldset>
        <fieldset><legend>유형</legend><div data-group="type"></div></fieldset>
        <fieldset><legend>인플루언서</legend><div class="select-wrap"><label class="sr" for="f-inf">인플루언서</label><select class="select" id="f-inf"></select>${ic('down')}</div></fieldset>
        <fieldset><legend>태그</legend><div class="tags" data-group="tag"></div>
          <div class="select-wrap" style="margin-top: var(--space-sm)"><label class="sr" for="f-tag">다른 태그</label><select class="select" id="f-tag"></select>${ic('down')}</div></fieldset>
        <fieldset><legend>협찬 표기</legend><div data-group="disc"></div></fieldset>
        <fieldset><legend>게시일</legend><div data-group="period"></div>
          <div class="field"><label class="label" for="f-from">부터</label><input class="input" type="date" id="f-from" min="${dates[0]}" max="${dates.at(-1)}" value="${st.from}"></div>
          <div class="field"><label class="label" for="f-to">까지</label><input class="input" type="date" id="f-to" min="${dates[0]}" max="${dates.at(-1)}" value="${st.to}"></div></fieldset>
        <div class="filters-end"><button class="tbtn" type="button" data-clear>필터 지우기</button><button class="btn filters-done" type="button" data-filters-done>결과 보기</button></div>
      </form>
    </aside>
    <section class="results" aria-labelledby="count">
      <div class="bar">
        <p class="count" id="count" aria-live="polite"></p>
        <button class="tool filters-toggle" type="button" aria-expanded="false" aria-controls="filters" data-filters-toggle>${ic('filter')}<span>필터</span></button>
        <div class="field"><label class="label" for="f-sort">정렬</label><div class="select-wrap"><select class="select" id="f-sort">
          <option value="date">게시일 최근 순</option><option value="date-asc">게시일 오래된 순</option><option value="likes">좋아요 많은 순</option><option value="likes-asc">좋아요 적은 순</option></select>${ic('down')}</div></div>
        <div class="seg" role="group" aria-label="보기"><button type="button" data-view="grid">사진</button><button type="button" data-view="table">표</button></div>
      </div>
      <div class="active-filters" id="active" aria-label="적용한 필터"></div>
      <div id="out"></div>
    </section></div>`;

  const groups = {
    product: [...s.products].sort((a, b) => b.posts.length - a.posts.length).map((p) => [p.slug, productName(p.slug)]),
    fmt: Object.entries(FORMAT),
    type: Object.entries(TYPE),
  };
  const drawChecks = () => {
    for (const [g, opts] of Object.entries(groups)) {
      const field = g === 'fmt' ? 'format' : g === 'type' ? 'content_type' : null;
      $(`[data-group="${g}"]`).innerHTML = opts.map(([v, l]) => {
        const n = count(g, (p) => (g === 'product' ? p.products.includes(v) : p[field] === v));
        const on = st[g].includes(v);
        return `<label class="check"><input type="checkbox" name="${g}" value="${v}"${on ? ' checked' : ''}${!n && !on ? ' disabled' : ''}><span>${esc(l)}</span><span class="n">${n}</span></label>`;
      }).join('');
    }
    $('[data-group="tag"]').innerHTML = tags.slice(0, 10).map(([t]) => {
      const n = count('tag', (p) => p.tags.includes(t));
      return `<button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="${st.tag === t}">${esc(t)}<span class="n">${n}</span></button>${avoidMark(t)}`;
    }).join('');
    $('#f-tag').innerHTML = `<option value="">다른 태그 ${tags.length - 10}개</option>` + tags.slice(10).map(([t]) => `<option value="${esc(t)}"${st.tag === t ? ' selected' : ''}>${esc(t)} (${count('tag', (p) => p.tags.includes(t))})${AVOID_TAGS.has(t) ? ', 회사 피할 표현' : ''}</option>`).join('');
    $('#f-inf').innerHTML = `<option value="">전체 ${infs.length}명</option>` + infs.map((i) => `<option value="${esc(i.slug)}"${st.influencer === i.slug ? ' selected' : ''}>${esc(i.display_name || i.slug)} (${count('influencer', (p) => p.influencer === i.slug)})</option>`).join('');
    const dn = (v) => count('disc', (p) => String(p.disclosure) === v);
    $('[data-group="disc"]').innerHTML = [['', '전체', P.filter((p) => test(p, 'disc')).length], ['yes', '표기 있음', dn('true')], ['no', '표기 없음', dn('false')]]
      .map(([v, l, n]) => `<label class="check"><input type="radio" name="disc" value="${v}"${st.disc === v ? ' checked' : ''}><span>${l}</span><span class="n">${n}</span></label>`).join('');
    $('[data-group="period"]').innerHTML = periods.map((pr) => {
      const on = st.from === pr.from && st.to === pr.to;
      const n = count('date', (p) => p.published_at >= pr.from && p.published_at <= pr.to);
      return `<label class="check"><input type="radio" name="period" value="${pr.n}"${on ? ' checked' : ''}><span>구간 ${pr.n} <span class="muted num">${pr.from}~${pr.to.slice(5)}</span></span><span class="n">${n}</span></label>`;
    }).join('');
  };

  const sorted = (arr) => {
    const by = { date: (a, b) => (b.published_at + b.stem).localeCompare(a.published_at + a.stem), 'date-asc': (a, b) => (a.published_at + a.stem).localeCompare(b.published_at + b.stem),
      likes: (a, b) => (b.metrics.likes ?? -1) - (a.metrics.likes ?? -1) || b.published_at.localeCompare(a.published_at), 'likes-asc': (a, b) => (a.metrics.likes ?? -1) - (b.metrics.likes ?? -1) || b.published_at.localeCompare(a.published_at) };
    return [...arr].sort(by[st.sort] || by.date);
  };
  const ariaSort = (k) => (st.sort === k ? 'descending' : st.sort === `${k}-asc` ? 'ascending' : 'none');

  const draw = () => {
    const res = sorted(P.filter((p) => test(p)));
    $('#count').innerHTML = `${res.length}건${res.length !== P.length ? `<span>전체 ${P.length}건</span>` : ''}`;
    $('#f-sort').value = st.sort;
    $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));
    const pr = periods.find((x) => x.from === st.from && x.to === st.to);
    const chips = [
      ...st.product.map((v) => ['product', v, productName(v)]), ...st.fmt.map((v) => ['fmt', v, FORMAT[v]]), ...st.type.map((v) => ['type', v, TYPE[v]]),
      ...(st.influencer ? [['influencer', st.influencer, infName(st.influencer)]] : []),
      ...(st.tag ? [['tag', st.tag, `태그 ${st.tag}`]] : []), ...(st.disc ? [['disc', st.disc, st.disc === 'yes' ? '협찬 표기 있음' : '협찬 표기 없음']] : []),
      ...(pr ? [['period', '', `구간 ${pr.n}`]] : [...(st.from ? [['from', st.from, `${st.from}부터`]] : []), ...(st.to ? [['to', st.to, `${st.to}까지`]] : [])]),
      ...(st.q ? [['q', st.q, `"${st.q}"`]] : []),
    ];
    $('#active').innerHTML = chips.map(([k, v, l]) => `<button class="chip" type="button" data-unset="${k}" data-v="${esc(v)}" aria-label="${esc(l)} 필터 해제">${esc(l)}${ic('x')}</button>`).join('');
    const tg = $('[data-filters-toggle]');
    $('span', tg).textContent = chips.length ? `필터 ${chips.length}` : '필터';
    tg.setAttribute('aria-label', chips.length ? `필터, ${chips.length}개 적용` : '필터');
    $('[data-filters-done]').textContent = `결과 ${res.length}건 보기`;
    const out = $('#out');
    if (!res.length) {
      out.innerHTML = '<div class="empty"><p>조건에 맞는 게시물이 없습니다.</p><button class="tbtn" type="button" data-clear>필터 지우기</button></div>';
    } else if (st.view === 'table') {
      out.innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="게시물 표"><table class="dtable">
        <thead><tr><th scope="col"><span class="sr">사진</span></th>
          <th scope="col" aria-sort="${ariaSort('date')}"><button class="sortbtn" type="button" data-sort="date">게시일${ic('down')}</button></th>
          <th scope="col">제목</th><th scope="col">인플루언서</th><th scope="col">형식</th><th scope="col">제품</th><th scope="col">유형</th>
          <th scope="col" class="num" aria-sort="${ariaSort('likes')}"><button class="sortbtn" type="button" data-sort="likes">좋아요${ic('down')}</button></th>
          <th scope="col">협찬 표기</th></tr></thead>
        <tbody>${res.map((p) => `<tr>
          <td class="thumb"><span class="frame">${imgTag(coverOf(p), { lazy: true })}</span></td>
          <td class="num nowrap">${p.published_at}</td>
          <td class="t"><a href="${postHref(p.stem)}">${esc(shortTitle(p))}</a></td>
          <td>${esc(p.influencer_display_name)}</td><td class="nowrap">${FORMAT[p.format]}</td>
          <td class="nowrap">${p.products.map(productShort).join(', ')}</td><td class="nowrap">${TYPE[p.content_type] || p.content_type}</td>
          <td class="num">${nf(p.metrics.likes)}</td><td class="nowrap">${p.disclosure ? '있음' : '없음'}</td></tr>`).join('')}</tbody></table></div>
        <p class="status" style="padding-top: var(--space-md)">좋아요는 ${s.basis.latest_collected_at}까지 수집한 시점의 값입니다. 포맷이 다르면 나란히 비교하지 않습니다.</p>`;
    } else {
      out.innerHTML = `<ul class="post-grid">${res.map((p) => postCard(p, { facts: true })).join('')}</ul>`;
    }
    drawChecks();
    const q = new URLSearchParams();
    for (const k of ['product', 'fmt', 'type']) if (st[k].length) q.set(k, st[k].join(','));
    for (const k of ['influencer', 'tag', 'disc', 'from', 'to', 'q']) if (st[k]) q.set(k, st[k]);
    if (st.sort !== 'date') q.set('sort', st.sort);
    if (st.view !== 'grid') q.set('view', st.view);
    history.replaceState(null, '', `${location.pathname}${q.toString() ? '?' + q : ''}`);
  };

  root.addEventListener('change', (e) => {
    const t = e.target;
    if (['product', 'fmt', 'type'].includes(t.name)) st[t.name] = $$(`input[name="${t.name}"]:checked`).map((x) => x.value);
    else if (t.name === 'disc') st.disc = t.value;
    else if (t.name === 'period') { const pr = periods[Number(t.value) - 1]; st.from = pr.from; st.to = pr.to; $('#f-from').value = pr.from; $('#f-to').value = pr.to; }
    else if (t.id === 'f-inf') st.influencer = t.value;
    else if (t.id === 'f-tag') st.tag = t.value;
    else if (t.id === 'f-from') st.from = t.value;
    else if (t.id === 'f-to') st.to = t.value;
    else if (t.id === 'f-sort') st.sort = t.value;
    else return;
    const keep = t.name ? `input[name="${t.name}"][value="${CSS.escape(t.value)}"]` : `#${t.id}`;
    draw();
    $(keep)?.focus();
  });
  let qt;
  $('#f-q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { st.q = e.target.value.trim(); draw(); }, 200); });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.view) { st.view = b.dataset.view; draw(); $(`[data-view="${st.view}"]`).focus(); }
    else if (b.dataset.tag != null) { st.tag = st.tag === b.dataset.tag ? '' : b.dataset.tag; draw(); $(`[data-tag="${CSS.escape(b.dataset.tag)}"]`)?.focus(); }
    else if (b.dataset.sort) { const k = b.dataset.sort; st.sort = st.sort === k ? `${k}-asc` : k; draw(); $(`[data-sort="${k}"]`)?.focus(); }
    else if (b.dataset.unset) {
      const k = b.dataset.unset;
      if (k === 'period') { st.from = ''; st.to = ''; }
      else if (Array.isArray(st[k])) st[k] = st[k].filter((x) => x !== b.dataset.v); else st[k] = '';
      $('#f-q').value = st.q; $('#f-from').value = st.from; $('#f-to').value = st.to;
      draw();
      ($('#active .chip') || $('#count')).focus?.();
    } else if (b.hasAttribute('data-clear')) {
      Object.assign(st, { product: [], fmt: [], type: [], influencer: '', tag: '', disc: '', from: '', to: '', q: '' });
      $('#f-q').value = ''; $('#f-from').value = ''; $('#f-to').value = '';
      draw();
    } else if (b.hasAttribute('data-filters-done')) {
      closeSheet();
    } else if (b.hasAttribute('data-filters-toggle')) {
      openSheet();
    }
  });
  // 시트가 열려 있는 동안 나머지 화면은 inert(초점·클릭 불가). 시트 안에서 Tab이 돈다
  const sheetOutside = () => {
    const out = [];
    for (let el = $('#filters'); el && el !== document.body; el = el.parentElement) {
      for (const sib of el.parentElement.children) if (sib !== el && !['SCRIPT', 'DIALOG'].includes(sib.tagName)) out.push(sib);
    }
    return out;
  };
  const openSheet = () => {
    const f = $('#filters');
    f.dataset.open = 'true';
    f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
    $('[data-filters-toggle]').setAttribute('aria-expanded', 'true');
    document.body.classList.add('has-sheet');
    sheetOutside().forEach((el) => { el.inert = true; });
    $('input, select', f)?.focus();
  };
  // 좁은 화면의 필터는 화면 전체를 덮는 시트. 닫으면 결과 건수로 돌아간다
  const closeSheet = (focus = true) => {
    const f = $('#filters');
    if (f.dataset.open !== 'true') return;
    f.dataset.open = 'false';
    f.removeAttribute('role'); f.removeAttribute('aria-modal');
    $('[data-filters-toggle]').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('has-sheet');
    sheetOutside().forEach((el) => { el.inert = false; });
    if (focus) $('[data-filters-toggle]').focus();
  };
  $('#filters').addEventListener('keydown', (e) => {
    if ($('#filters').dataset.open !== 'true') return;
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const items = $$('input, select, button, a[href]', $('#filters')).filter((el) => !el.disabled && el.offsetParent !== null);
    const first = items[0], last = items.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // 넓어져 시트가 사라지면 inert를 푼다
  matchMedia('(min-width: 60.0625rem)').addEventListener('change', (e) => { if (e.matches) closeSheet(false); });
  $('#count').setAttribute('tabindex', '-1');
  draw();
}

/* 게시물 상세 (릴스·블로그 공용). 미디어는 본문 옆 고정 칸에 두어 참조를 눌러도 읽던 자리가 그대로다 */
async function pagePost(stem) {
  const root = $('#post-app');
  let s, d;
  try { [s, d] = await Promise.all([site(), getJSON(`${DATA}detail/${stem}.json`)]); } catch { failBox(root, '게시물'); return; }
  const p = IDX.post.get(stem);
  const blog = p.platform === 'blog';
  const links = new Map(d.links.map((l) => [l.target, l.resolved]));
  const video = p.media.videos?.[0] || null;
  const scenes = new Map((video?.scenes || []).map((sc) => [sc.id, sc]));
  const notes = sceneNotes(d.body_md);
  const labels = new Map();
  (p.media.images || []).forEach((im) => labels.set(im.path, im.label));
  (p.media.slides || []).forEach((im) => labels.set(im.path, im.label));
  if (p.media.cover) labels.set(p.media.cover.path, '표지');
  (p.media.videos || []).forEach((v) => v.scenes.forEach((sc) => sc.frames.forEach((f) => labels.set(f.path, `${f.label.replace(/ t[\d.]+$/, '')}, ${mmss(f.time)}`))));
  const ctx = { links, blog, toc: [], quotes: [], labelOf: (path) => labels.get(path), seek: !!video, scenes };
  // 머리의 요약 문장(S10)이 "요약" 절 첫 문장과 같으므로 절에서는 그 문장을 빼고 나머지만 둔다. 남는 게 없으면 절을 통째로 뺀다
  const bodyMd = d.body_md.replace(/(^|\n)## 요약\n\n([^\n]*)(\n|$)/, (m, pre, para, end) => {
    const first = p.summary_first_sentence || '';
    if (!first || !para.startsWith(first)) return m;
    const rest = para.slice(first.length).trim();
    return rest ? `${pre}## 요약\n\n${rest}${end}` : pre;
  });
  const body = md(bodyMd, ctx);
  const ins = p.internal || {};
  const title = shortTitle(p);
  const inf = IDX.inf.get(p.influencer);
  const platformName = blog ? '네이버 블로그' : '인스타그램';
  const original = blog ? p.title : (p.topic || '').replace(/\s*#\S+/g, '').trim();
  const lede = p.summary_first_sentence.replace(/`/g, '');

  const metaCells = [
    ['인플루언서', `<a href="posts.html?influencer=${encodeURIComponent(p.influencer)}">${esc(p.influencer_display_name)}</a>`],
    ['게시일', dLong(p.published_at)],
    ['플랫폼', FORMAT[p.format]],
    ...(p.format === 'reel' && p.duration ? [['길이', `${p.duration.toFixed(1)}초`]] : []),
    ['제품', p.products.map((x) => `<a href="posts.html?product=${x}">${esc(productShort(x))}</a>`).join(', ')],
    ['유형', TYPE[p.content_type] || p.content_type],
    ['좋아요', `${nf(p.metrics.likes)}<span class="sub">${p.collected_at} 수집</span>`],
    ['댓글', p.metrics.comments == null ? '기록 없음' : nf(p.metrics.comments)],
    ['협찬 표기', p.disclosure ? '있음' : '없음'],
  ];
  if (original && original !== title) metaCells.push(['원문 제목', esc(original)]);

  const internal = `<div class="internal" role="group" aria-labelledby="h-internal"><p id="h-internal">내부 정보</p><dl>
    <div><dt>협찬 번호</dt><dd class="num">${ins.campaign_no ?? '기록 없음'}</dd></div>
    <div><dt>경로</dt><dd>${esc(ins.route ?? '기록 없음')}</dd></div>
    <div><dt>수량</dt><dd>${ins.sponsored_qty ?? '기록 없음'}</dd></div>
    <div><dt>확인 필요</dt><dd>${p.check_needed ? `${p.check_needed}곳` : '기록 없음'}</dd></div>
    <div><dt>Notion</dt><dd>${ins.notion_url ? `<a class="ext" href="${esc(ins.notion_url)}" target="_blank" rel="noopener noreferrer">행 열기${ic('ext')}<span class="sr">새 창</span></a>` : '없음'}</dd></div></dl></div>`;

  // 미디어 칸
  const vid = video ? `<div class="pv" data-pv>
      <p class="pane-title">${blog ? '동영상 01' : '영상'} <span>${video.duration.toFixed(1)}초, 장면 ${video.scenes.length}개${video.speech ? '' : ', 음성 없음'}</span></p>
      <div class="pv-frame"><video${video.w > video.h ? ' class="is-wide"' : ''} controls preload="none" playsinline poster="${esc(med((blog ? video.scenes[0]?.frames[0] : p.media.cover)?.thumb || ''))}" src="${esc(med(video.video_src))}" aria-label="${esc(title)} 영상"></video></div>
      <div class="scene-now" aria-live="polite"></div>
      <ol class="scene-chips" aria-label="장면으로 이동">${video.scenes.map((sc) => `<li><button type="button" data-scene="${sc.id}" aria-current="false" aria-label="장면 ${sc.id}, ${mmss(sc.start)}"><b>${sc.id}</b>${mmss(sc.start)}</button></li>`).join('')}</ol>
    </div>` : '';
  const imgs = blog ? p.media.images : [];
  const photo = blog ? `<div class="pp" data-pp>
      <button class="pp-frame" type="button" data-pp-open></button>
      <p class="pp-bar"><b data-pp-n></b><span class="s" data-pp-s></span>
        <button class="tool" type="button" data-pp-step="-1" aria-label="이전 이미지">${ic('left')}</button><button class="tool" type="button" data-pp-step="1" aria-label="다음 이미지">${ic('right')}</button></p>
      <p class="pp-back" data-pp-back></p>
      <ul class="pp-strip" aria-label="이미지 ${imgs.length}장">${imgs.map((im, k) => `<li><button type="button" data-pp-go="${k}" aria-current="false" aria-label="이미지 ${im.n}"><span class="frame">${imgTag(im, { lazy: true })}</span>${im.n}</button></li>`).join('')}</ul>
    </div>` : '';
  const pane = blog
    ? `<aside class="pane" id="pane" aria-label="사진과 영상">
        <div class="pane-tabs" role="tablist" aria-label="미디어"><button type="button" role="tab" id="tab-ph" aria-controls="tp-ph" aria-selected="true">사진 ${imgs.length}장</button>${video ? `<button type="button" role="tab" id="tab-pv" aria-controls="tp-pv" aria-selected="false" tabindex="-1">영상</button>` : ''}</div>
        <div role="tabpanel" id="tp-ph" aria-labelledby="tab-ph">${photo}</div>
        ${video ? `<div role="tabpanel" id="tp-pv" aria-labelledby="tab-pv" hidden>${vid}</div>` : ''}
      </aside>`
    : `<aside class="pane" id="pane" aria-label="영상과 장면">${vid}</aside>`;

  const tocItems = ctx.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('');
  const gallery = blog ? `<section class="gallery-sec wrap" aria-labelledby="h-gal"><div class="block-head"><h2 id="h-gal">원문 이미지 ${imgs.length}장</h2></div>
      <ul class="gallery">${imgs.map((im, k) => `<li class="gimg"><button type="button" data-gal="${k}" aria-label="이미지 ${im.n} 크게 보기"><span class="frame r45">${imgTag(im, { lazy: true })}</span></button>
        <div class="cap"><b>${im.n}</b><span>${/\.gif$/i.test(im.path) ? 'GIF' : im.ocr?.has_text ? '글자 있음' : '글자 없음'}</span></div></li>`).join('')}</ul></section>` : '';

  const idx = IDX.byDate.findIndex((x) => x.stem === stem);
  const prev = IDX.byDate[idx - 1];
  const next = IDX.byDate[idx + 1];
  const pairs = (p.pair_stems || []).map((x) => IDX.post.get(x)).filter(Boolean);

  root.innerHTML = `<article>
    <div class="post-layout wrap">
      <header class="post-head">
        <h1${title.length > 24 ? ' class="long"' : ''}>${esc(title)}</h1>
        <p class="who">${esc(p.influencer_display_name)}${handlesHtml(inf)}</p>
        <p class="lede">${esc(lede)}</p>
        <div class="post-actions">
          <a class="btn-line ext" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${platformName}에서 열기${ic('ext')}<span class="sr">새 창</span></a>
          <button class="btn-line" type="button" data-copy-stem>${ic('copy')}stem 복사</button><span class="stem">${esc(stem)}</span>
        </div>
        <dl class="meta">${metaCells.map(([k, v]) => `<div${k === '원문 제목' ? ' class="wide"' : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
        ${internal}
      </header>
      ${pane}
      <nav class="toc" aria-label="목차"><h2>목차</h2><ol>${tocItems}</ol></nav>
      <div class="prose-col">
        <details class="toc-m"><summary>목차 ${ctx.toc.length}개 절${ic('down')}</summary><ol>${tocItems}</ol></details>
        <div class="prose">${body}</div>
      </div>
    </div>
    ${gallery}
    <div class="wrap"><div class="post-after">
      <section class="mini" aria-labelledby="h-mini"><h2 class="after-h" id="h-mini">관계</h2><div id="mini"><p class="status">관계를 불러오는 중입니다.</p></div></section>
      <div class="side-after">
        <section aria-labelledby="h-pair"><h2 class="after-h" id="h-pair">같은 협찬 번호의 다른 게시물</h2>
          ${pairs.length ? pairs.map((q) => `<div class="pair"><span class="frame r45">${imgTag(coverOf(q), { lazy: true })}</span><div>
            <p class="pair-title"><a href="${postHref(q.stem)}">${esc(shortTitle(q))}</a></p><p class="status">${FORMAT[q.format]}, ${q.published_at}</p></div></div>`).join('')
            : `<p class="status">짝지어진 다른 플랫폼 게시물이 없습니다.</p>`}
        </section>
        <nav class="prevnext" aria-label="게시일 순서">
          <div><h2 class="after-h">이전 게시물</h2>${prev ? `<p class="pn-title"><a href="${postHref(prev.stem)}">${esc(shortTitle(prev))}</a></p><p class="status num">${prev.published_at}</p>` : '<p class="end">가장 오래된 게시물입니다.</p>'}</div>
          <div><h2 class="after-h">다음 게시물</h2>${next ? `<p class="pn-title"><a href="${postHref(next.stem)}">${esc(shortTitle(next))}</a></p><p class="status num">${next.published_at}</p>` : '<p class="end">가장 최근 게시물입니다.</p>'}</div>
        </nav>
      </div>
    </div></div>
  </article>`;
  document.title = `${title}, 바나플레이스 위키`;

  const paneEl = $('#pane');
  const flash = () => { paneEl.classList.remove('is-flash'); void paneEl.offsetWidth; paneEl.classList.add('is-flash'); clearTimeout(paneEl._t); paneEl._t = setTimeout(() => paneEl.classList.remove('is-flash'), 700); };

  // 영상과 장면
  let player = null;
  if (video) {
    const pv = $('[data-pv]', root);
    const v = $('video', pv);
    const now = $('.scene-now', pv);
    let cur = -1;
    const show = (j) => {
      if (j === cur || j < 0) return;
      cur = j;
      const sc = video.scenes[j];
      const w = notes.get(sc.id);
      $$('[data-scene]', pv).forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.scene) === sc.id)));
      now.innerHTML = `<p class="k"><b>장면 ${sc.id}</b><span class="t">${mmss(sc.start)}~${mmss(sc.end)}</span>
          <button class="tool" type="button" data-scene-step="-1" aria-label="이전 장면"${j === 0 ? ' disabled' : ''}>${ic('left')}</button><button class="tool" type="button" data-scene-step="1" aria-label="다음 장면"${j === video.scenes.length - 1 ? ' disabled' : ''}>${ic('right')}</button></p>
        ${w ? `<p class="sub-text">${esc(w.sub)}</p><p class="scr">${esc(w.screen)}</p>` : '<p class="scr">위키에 이 장면의 자막 정리가 없습니다.</p>'}
        <details><summary>화면 글자 인식 원문</summary><p>${esc(sc.ocr_text || '읽힌 글자가 없습니다.')}</p></details>`;
    };
    const sceneAt = (t) => { const j = video.scenes.findIndex((sc) => t >= sc.start && t < sc.end); return j < 0 ? video.scenes.length - 1 : j; };
    v.addEventListener('timeupdate', () => { if (pending == null) show(sceneAt(v.currentTime)); });
    v.addEventListener('error', () => $('.pv-frame', pv).classList.add('is-failed'));
    let pending = null; // 메타데이터 전에 누른 장면. 불러온 뒤 그 시각으로 옮긴다
    v.addEventListener('loadedmetadata', () => { if (pending != null) v.currentTime = pending; });
    v.addEventListener('seeked', () => { pending = null; show(sceneAt(v.currentTime)); });
    v.addEventListener('play', () => { pending = null; });
    const seek = (t) => {
      const to = t + 0.05;
      if (v.readyState === 0) {
        pending = to;
        if (v.preload === 'none') { v.preload = 'metadata'; v.load(); }
      } else { pending = to; v.currentTime = to; }
      show(sceneAt(to));
    };
    pv.addEventListener('click', (e) => {
      const c = e.target.closest('[data-scene]');
      if (c) { seek(scenes.get(Number(c.dataset.scene)).start); return; }
      const st = e.target.closest('[data-scene-step]');
      if (st) { const j = Math.max(0, Math.min(video.scenes.length - 1, cur + Number(st.dataset.sceneStep))); seek(video.scenes[j].start); $(`[data-scene-step="${st.dataset.sceneStep}"]`, pv)?.focus(); }
    });
    show(0);
    player = { seek, sceneAt, notes };
  }

  // 사진 칸 (블로그)
  let photoShow = null;
  if (blog) {
    const ph = $('[data-pp]', root);
    const per = new Map();
    let section = '';
    $$('.prose h2, .prose .imgref[data-n]').forEach((el) => {
      if (el.tagName === 'H2') { section = el.textContent; return; }
      const arr = per.get(el.dataset.n) || [];
      el.id = `ref-${el.dataset.n}-${arr.length + 1}`;
      arr.push({ id: el.id, section });
      per.set(el.dataset.n, arr);
    });
    let k = 0;
    photoShow = (j, from) => {
      k = Math.max(0, Math.min(imgs.length - 1, j));
      const im = imgs[k];
      $('[data-pp-open]', ph).innerHTML = `<img src="${esc(med(im.thumb || im.src))}" alt="이미지 ${im.n}"${im.w ? ` width="${im.w}" height="${im.h}"` : ''}>`;
      $('[data-pp-open]', ph).setAttribute('aria-label', `이미지 ${im.n} 크게 보기`);
      $('[data-pp-n]', ph).textContent = `이미지 ${im.n}`;
      $('[data-pp-s]', ph).textContent = /\.gif$/i.test(im.path) ? 'GIF' : im.ocr?.has_text ? '글자 있음' : '글자 없음';
      const refs = per.get(im.n) || [];
      $('[data-pp-back]', ph).innerHTML = refs.length ? `본문 ${refs.map((r) => `<a href="#${r.id}">${esc(r.section)}</a>`).join('')}` : '본문에서 번호로 가리키지 않는 사진';
      $$('[data-pp-go]', ph).forEach((b, i) => b.setAttribute('aria-current', String(i === k)));
      const cb = $(`[data-pp-go="${k}"]`, ph);
      if (cb) { const strip = cb.closest('.pp-strip'); strip.scrollLeft = cb.offsetLeft - strip.clientWidth / 2 + cb.offsetWidth / 2; }
      $$('.imgref.is-target').forEach((x) => x.classList.remove('is-target'));
      if (from) from.classList.add('is-target');
    };
    const first = (p.rep_images[0]?.path.match(/(\d{3})\.\w+$/) || [])[1];
    photoShow(Math.max(0, imgs.findIndex((im) => im.n === first)));
    ph.addEventListener('click', (e) => {
      const go = e.target.closest('[data-pp-go]');
      if (go) { photoShow(Number(go.dataset.ppGo)); return; }
      const stp = e.target.closest('[data-pp-step]');
      if (stp) { photoShow(k + Number(stp.dataset.ppStep)); return; }
      if (e.target.closest('[data-pp-open]')) { openViewer(blogList(), k, { onDraw: (dlg, it, i) => photoShow(i) }); return; }
      const back = e.target.closest('.pp-back a');
      if (back) {
        e.preventDefault();
        const tgt = document.getElementById(back.getAttribute('href').slice(1));
        $$('.imgref.is-target').forEach((x) => x.classList.remove('is-target'));
        tgt.classList.add('is-target');
        tgt.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
        tgt.focus({ preventScroll: true });
      }
    });
    // 탭
    const tabs = $$('[role="tab"]', paneEl);
    const setTab = (id) => {
      tabs.forEach((t) => { const on = t.id === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; });
    };
    paneEl.addEventListener('click', (e) => { const t = e.target.closest('[role="tab"]'); if (t) setTab(t.id); });
    paneEl.addEventListener('keydown', (e) => {
      const t = e.target.closest('[role="tab"]');
      if (!t || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const i = (tabs.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      setTab(tabs[i].id); tabs[i].focus();
    });
    paneEl._setTab = setTab;
  }
  const blogList = () => imgs.map((im) => ({ path: im.path, src: im.src, label: `이미지 ${im.n}`, stem, w: im.w, h: im.h, orient: im.orient, ocr: im.ocr ? im.ocr.has_text : null, kind: 'blog-image' }));

  // 좁은 화면: 장면 참조는 대화상자에서 그 장면부터 재생
  const sceneDialog = (t) => {
    const j = player.sceneAt(t + 0.05);
    const sc = video.scenes[j];
    const w = notes.get(sc.id);
    const dlg = document.createElement('dialog');
    dlg.className = 'viewer';
    const back = document.activeElement;
    dlg.innerHTML = `<div class="viewer-in"><div class="viewer-photo"><video controls playsinline preload="metadata" src="${esc(med(video.video_src))}#t=${sc.start}" aria-label="장면 ${sc.id}부터 재생"></video></div>
      <div class="viewer-side"><h2>장면 ${sc.id}</h2><p class="status num">${mmss(sc.start)}~${mmss(sc.end)}</p>
      ${w ? `<p class="sub-text">${esc(w.sub)}</p><p class="status">${esc(w.screen)}</p>` : ''}</div></div>
      <button class="tool viewer-close" type="button" aria-label="닫기">${ic('x')}</button>`;
    document.body.append(dlg);
    dlg.addEventListener('close', () => { dlg.remove(); back?.focus({ preventScroll: true }); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('.viewer-close')) dlg.close(); });
    dlg.showModal();
    $('.viewer-close', dlg).focus();
  };

  root.addEventListener('click', (e) => {
    const sk = e.target.closest('.prose [data-seek]');
    if (sk && player) {
      const t = Number(sk.dataset.seek);
      if (narrow()) { sceneDialog(t); return; }
      paneEl._setTab?.('tab-pv');
      player.seek(t);
      flash();
      return;
    }
    const ir = e.target.closest('.prose [data-n]');
    if (ir && blog) {
      const j = imgs.findIndex((im) => im.n === ir.dataset.n);
      if (j < 0) return;
      if (narrow()) { openViewer(blogList(), j); return; }
      paneEl._setTab?.('tab-ph');
      photoShow(j, ir.classList.contains('imgref') ? ir : null);
      flash();
      return;
    }
    const qb = e.target.closest('[data-quote]');
    if (qb) { const q = ctx.quotes[Number(qb.dataset.quote)]; copyText(quoteCopy(q.body, q.loc, stem), qb); return; }
    if (e.target.closest('[data-copy-stem]')) { copyText(stem, e.target.closest('[data-copy-stem]')); return; }
    const vp = e.target.closest('[data-view-path]');
    if (vp) {
      const items = [...labels.keys()].map((path) => { const r = links.get(path); return { path, src: '../../../' + path, thumb: r?.thumb, label: labels.get(path), stem, w: r?.w, h: r?.h }; });
      const k = items.findIndex((x) => x.path === vp.dataset.viewPath);
      openViewer(k >= 0 ? items : [{ path: vp.dataset.viewPath, src: '../../../' + vp.dataset.viewPath, label: vp.textContent, stem }], Math.max(0, k));
      return;
    }
    const g = e.target.closest('[data-gal]');
    if (g) openViewer(blogList(), Number(g.dataset.gal), { onDraw: (dlg, it, i) => photoShow?.(i) });
  });

  // 목차 현재 위치
  const tocLinks = $$('.toc a');
  // 화면 위 30% 선을 지난 마지막 절이 현재 위치. 위로 되돌아가도 다시 계산하고, 첫 절 위에서는 표시하지 않는다
  const heads = $$('.prose h2[id]');
  let tocTick = false;
  const markToc = () => {
    tocTick = false;
    const line = innerHeight * 0.3;
    let cur = null;
    for (const h of heads) { if (h.getBoundingClientRect().top <= line) cur = h.id; else break; }
    tocLinks.forEach((a) => { if (cur && a.getAttribute('href') === `#${cur}`) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
  };
  addEventListener('scroll', () => { if (!tocTick) { tocTick = true; requestAnimationFrame(markToc); } }, { passive: true });
  markToc();

  miniGraph(stem).catch(() => { $('#mini').innerHTML = '<p class="status">관계를 불러오지 못했습니다.</p>'; });
}

/* 미니 그래프(G1 이웃): 게시물 → 제품, 인플루언서 → 그 사람의 다른 게시물. 정적 SVG */
async function miniGraph(stem) {
  const g = await getJSON(DATA + 'graph.json');
  const id = `post:${stem}`;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const me = byId.get(id);
  const prods = g.edges.filter((e) => e.kind === 'features' && e.source === id).map((e) => byId.get(e.target));
  const infId = g.edges.find((e) => e.kind === 'authored' && e.source === id)?.target;
  const inf = byId.get(infId);
  const pairSet = new Set(g.edges.filter((e) => e.kind === 'pair' && (e.source === id || e.target === id)).map((e) => (e.source === id ? e.target : e.source)));
  const others = g.edges.filter((e) => e.kind === 'authored' && e.target === infId && e.source !== id).map((e) => byId.get(e.source)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  // 왼쪽 제품(이름표는 왼쪽) → 가운데 이 게시물 → 인플루언서 → 오른쪽 한 열에 그 사람의 다른 게시물(이름표는 오른쪽).
  // 선이 이름표를 지나지 않도록 이름표는 선이 없는 쪽에 두고, 바탕색 테두리(paint-order)로 한 번 더 띄운다
  const W = 720, rowH = 48, H = Math.max(260, others.length * rowH + 40), C = [250, H / 2], I = [430, H / 2];
  const pos = new Map([[id, C], [infId, I]]);
  prods.forEach((n, i) => pos.set(n.id, [90, H / 2 + (i - (prods.length - 1) / 2) * 80]));
  others.forEach((n, i) => pos.set(n.id, [540, H / 2 + (i - (others.length - 1) / 2) * rowH]));
  const P = (n) => IDX.post.get(n.id.slice(5));
  const href = (n) => (n.kind === 'post' && DETAIL_PAGE[n.id.slice(5)] ? DETAIL_PAGE[n.id.slice(5)] : `graph.html#node=${encodeURIComponent(n.id)}`);
  const line = (a, b, cls = '', style = '') => `<line class="e ${cls}" x1="${pos.get(a)[0]}" y1="${pos.get(a)[1]}" x2="${pos.get(b)[0]}" y2="${pos.get(b)[1]}"${style ? ` style="${style}"` : ''}/>`;
  const edges = prods.map((n) => line(id, n.id, '', `stroke:var(${DATA_VAR[n.id.slice(8)]});stroke-opacity:.8`)).join('')
    + (inf ? line(id, infId) : '') + others.map((n) => line(infId, n.id, pairSet.has(n.id) ? 'pair' : '')).join('')
    + [...pairSet].filter((x) => pos.has(x) && !others.some((o) => o.id === x)).map((x) => line(id, x, 'pair')).join('');
  // 같은 짧은 제목이 둘 이상이면 포맷을 붙여 구분한다
  const titleCount = new Map();
  others.forEach((n) => { const t = shortTitle(P(n)); titleCount.set(t, (titleCount.get(t) || 0) + 1); });
  const otherTitle = (n) => { const p = P(n); const t = shortTitle(p); return titleCount.get(t) > 1 ? `${t} (${FORMAT[p.format]})` : t; };
  const node = (n, shape, lines, cls, anchor = 'start', dx = 12, dy = 4) => {
    const [x, y] = pos.get(n.id);
    const nm = n.kind === 'post' ? `${shortTitle(P(n))}, ${P(n).published_at}` : lines[0];
    const tx = (x + (anchor === 'end' ? -dx : anchor === 'start' ? dx : 0)).toFixed(1);
    const tspans = lines.map((l, k) => `<tspan x="${tx}" ${k ? 'dy="16" class="sub"' : `y="${(y + dy).toFixed(1)}"`}>${esc(l)}</tspan>`).join('');
    return `<a href="${href(n)}" aria-label="${esc(nm)}"><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle class="hl" r="14"/>${shape}</g>
      <text class="lab ${cls}" text-anchor="${anchor}">${tspans}</text></a>`;
  };
  const nodes = prods.map((n) => node(n, `<rect x="-9" y="-9" width="18" height="18" style="fill:var(${DATA_VAR[n.id.slice(8)]})"/>`, [PRODUCT_SHORT[n.id.slice(8)] || n.label], 'anchor', 'end', 16, 5)).join('')
    + node(me, postMark(P(me), 11), [shortTitle(P(me)), P(me).published_at], '', 'middle', 0, 30)
    + (inf ? node(inf, `<path d="M0,-8L8,0L0,8L-8,0Z" style="fill:var(--data-influencer)"/>`, [inf.display_name || inf.label], '', 'middle', 0, -18) : '')
    + others.map((n) => node(n, postMark(P(n), 6), [otherTitle(n), `${P(n).published_at}${pairSet.has(n.id) ? ', 짝' : ''}`], 'dim', 'start', 14, -1)).join('');
  $('#mini').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="이 게시물의 이웃: 제품 ${prods.length}개, 인플루언서, 같은 사람의 다른 게시물 ${others.length}건">${edges}${nodes}</svg>
    <p class="mini-foot"><a href="graph.html#node=${encodeURIComponent(id)}">그래프에서 보기</a><span class="status">점선은 같은 협찬 번호의 짝, 채운 원은 블로그, 테두리 원은 인스타</span></p>`;
}

/* 소재 보드 */
async function pageBoard() {
  const root = $('#board-app');
  let s, b;
  try { [s, b] = await Promise.all([site(), getJSON(DATA + 'board.json')]); } catch { failBox(root, '소재 보드'); return; }
  const items = b.items.filter((it) => it.exists !== false);
  const params = new URLSearchParams(location.search);
  const st = { product: params.get('product') || '', platform: params.get('platform') || '', inf: params.get('inf') || '', orient: params.get('orient') || '', notext: params.get('notext') === '1', rep: params.get('rep') === '1' };
  const KEY = 'vp-final-board-picks';
  let picks;
  try { picks = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { picks = new Set(); }
  const byPath = new Map(items.map((it) => [it.path, it]));
  picks = new Set([...picks].filter((x) => byPath.has(x)));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...picks])); } catch { /* 무시 */ } };
  const infs = [...new Set(items.map((it) => it.influencer))].map((x) => [x, infName(x)]).sort((a, c) => a[1].localeCompare(c[1], 'ko'));
  const where = (it) => (it.time != null && it.kind !== 'blog-image' && it.kind !== 'slide' ? `${it.label}, ${mmss(it.time)}` : it.label);
  const sel = (id, label, opts, val) => `<div class="field"><label class="label" for="${id}">${label}</label><div class="select-wrap"><select class="select" id="${id}">${opts.map(([v, l, n]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}${n != null ? ` (${nf(n)})` : ''}</option>`).join('')}</select>${ic('down')}</div></div>`;
  root.innerHTML = `<form class="board-filters" onsubmit="return false" aria-label="소재 필터" id="b-form"></form>
    <div class="board-count"><p id="b-count" aria-live="polite"></p><p class="status">사진을 누르면 크게 보고, 담기로 모아 목록을 복사합니다.</p></div>
    <ul class="tiles" id="tiles"></ul>
    <div class="more" id="more"></div>`;
  const test = (it, skip) => (skip === 'product' || !st.product || it.products.includes(st.product)) && (skip === 'platform' || !st.platform || it.platform === st.platform) && (skip === 'inf' || !st.inf || it.influencer === st.inf)
    && (skip === 'orient' || !st.orient || it.orient === st.orient) && (skip === 'notext' || !st.notext || it.ocr_has_text === false) && (skip === 'rep' || !st.rep || it.is_rep);
  const cnt = (skip, fn) => items.filter((it) => test(it, skip) && fn(it)).length;
  const drawFilters = () => {
    $('#b-form').innerHTML = `${sel('b-product', '제품', [['', '전체', cnt('product', () => true)], ...s.products.filter((p) => p.posts.length).map((p) => [p.slug, productName(p.slug), cnt('product', (it) => it.products.includes(p.slug))])], st.product)}
      ${sel('b-platform', '플랫폼', [['', '전체', cnt('platform', () => true)], ['blog', '블로그', cnt('platform', (it) => it.platform === 'blog')], ['insta', '인스타', cnt('platform', (it) => it.platform === 'insta')]], st.platform)}
      ${sel('b-inf', '인플루언서', [['', `전체 ${infs.length}명`], ...infs.map(([v, l]) => [v, l, cnt('inf', (it) => it.influencer === v)])], st.inf)}
      <fieldset><legend>방향</legend><div class="seg" role="group" aria-label="방향">${[['', '전체'], ['landscape', '가로'], ['portrait', '세로'], ['square', '정사각']].map(([v, l]) => `<button type="button" data-orient="${v}" aria-pressed="${st.orient === v}">${l} <span class="num">${nf(cnt('orient', (it) => !v || it.orient === v))}</span></button>`).join('')}</div></fieldset>
      <fieldset><legend>골라 보기</legend><div class="checks">
        <label class="check"><input type="checkbox" id="b-notext"${st.notext ? ' checked' : ''}><span>글자 없는 컷</span><span class="n">${nf(cnt('notext', (it) => it.ocr_has_text === false))}</span></label>
        <label class="check"><input type="checkbox" id="b-rep"${st.rep ? ' checked' : ''}><span>위키 대표 이미지</span><span class="n">${nf(cnt('rep', (it) => it.is_rep))}</span></label></div></fieldset>
      <button class="tbtn" type="button" data-b-clear>필터 지우기</button>`;
  };
  const tray = document.createElement('div');
  tray.className = 'tray';
  tray.hidden = true;
  tray.setAttribute('role', 'region');
  tray.setAttribute('aria-label', '담은 소재');
  tray.innerHTML = `<div class="tray-list wrap" id="tray-list" hidden><ul></ul></div>
    <div class="wrap tray-in"><p class="n" aria-live="polite"></p>
      <button class="tbtn" type="button" data-t-list aria-expanded="false" aria-controls="tray-list">목록 보기</button>
      <button class="tbtn" type="button" data-t-clear>비우기</button>
      <button class="btn" type="button" data-t-copy>${ic('copy')}목록 복사</button></div>`;
  document.body.append(tray);

  const CHUNK = 120;
  let res = [];
  let shown = 0;
  const tile = (it, i) => {
    const on = picks.has(it.path);
    const p = IDX.post.get(it.stem);
    const t = p ? shortTitle(p) : infName(it.influencer);
    return `<li class="tile${on ? ' is-picked' : ''}">
      <button class="open" type="button" data-i="${i}" aria-label="${esc(`${where(it)}, ${t}, 크게 보기`)}"><span class="frame">${imgTag(it, { lazy: i >= 48 })}</span></button>
      <div class="tile-cap"><span class="l">${esc(where(it))}</span><span class="s">${esc(t)}</span>
        <button class="pick" type="button" data-pick="${i}" aria-pressed="${on}" aria-label="${esc(`${where(it)}, ${t} 담기`)}">${ic('check')}<span>${on ? '담김' : '담기'}</span></button></div></li>`;
  };
  const more = () => {
    const nx = res.slice(shown, shown + CHUNK);
    $('#tiles').insertAdjacentHTML('beforeend', nx.map((it, k) => tile(it, shown + k)).join(''));
    shown += nx.length;
    $('#more').innerHTML = shown < res.length ? `<button class="btn-line" type="button" data-more>다음 ${Math.min(CHUNK, res.length - shown)}장 (${nf(shown)} / ${nf(res.length)})</button>` : '';
  };
  const draw = () => {
    res = items.filter((it) => test(it));
    shown = 0;
    $('#tiles').innerHTML = '';
    $('#b-count').innerHTML = `${nf(res.length)}장${res.length !== items.length ? `<span>전체 ${nf(items.length)}장</span>` : ''}`;
    drawFilters();
    if (!res.length) $('#more').innerHTML = '<div class="empty"><p>조건에 맞는 소재가 없습니다.</p><button class="tbtn" type="button" data-b-clear>필터 지우기</button></div>';
    else more();
    const q = new URLSearchParams();
    for (const k of ['product', 'platform', 'inf', 'orient']) if (st[k]) q.set(k, st[k]);
    if (st.notext) q.set('notext', '1');
    if (st.rep) q.set('rep', '1');
    history.replaceState(null, '', `${location.pathname}${q.toString() ? '?' + q : ''}`);
  };
  // S8: 마크다운 표 + 위키링크 (create-content sources.md와 같은 형식)
  const copyList = () => {
    const arr = [...picks].map((x) => byPath.get(x)).filter(Boolean);
    const rows = arr.map((it) => {
      const p = IDX.post.get(it.stem);
      return `| [[${it.path}]] | ${where(it)} | [[wiki/posts/${it.stem}\\|${p ? shortTitle(p) : postAlias(it.stem)}]] | [[wiki/influencers/${it.influencer}\\|${infName(it.influencer)}]] | ${it.published_at} | ${p?.disclosure ? '있음' : '없음'} |`;
    });
    return `소재 보드에서 고른 사진 ${arr.length}장 (위키 기준일 ${s.basis.generated_at.slice(0, 10)})\n\n| 파일 | 위치 | 게시물 | 인플루언서 | 게시일 | 협찬 표기 |\n|---|---|---|---|---|---|\n${rows.join('\n')}`;
  };
  let undo = null;
  const drawTray = () => {
    const n = picks.size;
    tray.hidden = n === 0 && !undo;
    document.body.classList.toggle('has-tray', !tray.hidden);
    $('.n', tray).innerHTML = undo && !n ? '목록을 비웠습니다' : `담은 소재 ${n}장<span>마크다운 표로 복사</span>`;
    const clr = $('[data-t-clear]', tray);
    clr.textContent = undo && !n ? '되돌리기' : '비우기';
    $('[data-t-copy]', tray).disabled = n === 0;
    $('[data-t-list]', tray).disabled = n === 0;
    if (n === 0) { $('#tray-list').hidden = true; const lb = $('[data-t-list]', tray); lb.setAttribute('aria-expanded', 'false'); lb.textContent = '목록 보기'; }
    $('#tray-list ul').innerHTML = [...picks].map((x) => byPath.get(x)).map((it) => `<li><span class="frame">${imgTag(it)}</span><div><div>${esc(where(it))}, ${esc(infName(it.influencer))}</div><div class="p">${esc(it.path)}</div></div>
      <button class="tbtn" type="button" data-unpick="${esc(it.path)}" aria-label="${esc(where(it))} 빼기">빼기</button></li>`).join('');
  };
  const toggle = (path) => {
    if (picks.has(path)) picks.delete(path); else picks.add(path);
    undo = null; save(); drawTray();
    $$('#tiles .pick').forEach((btn) => {
      const it = res[Number(btn.dataset.pick)];
      if (it.path !== path) return;
      const on = picks.has(path);
      btn.setAttribute('aria-pressed', String(on));
      $('span:last-child', btn).textContent = on ? '담김' : '담기';
      btn.closest('.tile').classList.toggle('is-picked', on);
    });
  };
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'b-product') st.product = t.value;
    else if (t.id === 'b-platform') st.platform = t.value;
    else if (t.id === 'b-inf') st.inf = t.value;
    else if (t.id === 'b-notext') st.notext = t.checked;
    else if (t.id === 'b-rep') st.rep = t.checked;
    else return;
    const id = t.id;
    draw();
    $('#' + id)?.focus();
  });
  const clear = () => { Object.assign(st, { product: '', platform: '', inf: '', orient: '', notext: false, rep: false }); draw(); };
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.orient != null) { st.orient = t.dataset.orient; draw(); $(`[data-orient="${st.orient}"]`)?.focus(); }
    else if (t.hasAttribute('data-b-clear')) clear();
    else if (t.hasAttribute('data-more')) { const first = shown; more(); $(`#tiles li:nth-child(${first + 1}) .open`)?.focus(); }
    else if (t.dataset.pick != null) toggle(res[Number(t.dataset.pick)].path);
    else if (t.dataset.unpick) {
      // 빼기 뒤 초점: 같은 자리(다음 항목)의 빼기, 없으면 목록 단추, 목록이 비면 첫 담기 단추
      const at = $$('[data-unpick]', tray).indexOf(t);
      toggle(t.dataset.unpick);
      const rest = $$('[data-unpick]', tray);
      (rest[at] || (picks.size ? $('[data-t-list]', tray) : $('#tiles .pick')))?.focus();
    }
    else if (t.dataset.i != null && t.closest('#tiles')) {
      const list = res.map((it) => ({ ...it, label: where(it), ocr: it.ocr_has_text }));
      openViewer(list, Number(t.dataset.i), {
        pick: (it) => `<button class="pick" type="button" data-v-pick aria-pressed="${picks.has(it.path)}">${ic('check')}<span>${picks.has(it.path) ? '담김' : '담기'}</span></button>`,
        onDraw: (dlg, it) => $('[data-v-pick]', dlg).addEventListener('click', () => { toggle(it.path); dlg._redraw?.(); $('[data-v-pick]', dlg)?.focus(); }),
      });
    } else if (t.hasAttribute('data-t-copy')) copyText(copyList(), t);
    else if (t.hasAttribute('data-t-list')) { const l = $('#tray-list'); l.hidden = !l.hidden; t.setAttribute('aria-expanded', String(!l.hidden)); t.textContent = l.hidden ? '목록 보기' : '목록 접기'; }
    else if (t.hasAttribute('data-t-clear')) {
      if (undo && !picks.size) { picks = new Set(undo); undo = null; save(); draw(); drawTray(); return; }
      undo = [...picks]; picks.clear(); save(); draw(); drawTray();
      setTimeout(() => { if (undo) { undo = null; drawTray(); } }, 8000);
    }
  });
  let busy = false;
  addEventListener('scroll', () => {
    if (busy || shown >= res.length) return;
    if (innerHeight + scrollY > document.body.scrollHeight - 1200) { busy = true; requestAnimationFrame(() => { more(); busy = false; }); }
  }, { passive: true });
  draw();
  drawTray();
}

/* ---------- 시작 ---------- */
document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  renderHead();
  initChrome();
  if (page !== 'login') { initSearch(); initFoot(); }
  const run = { login: pageLogin, home: pageHome, posts: pagePosts, board: pageBoard, post: () => pagePost(document.body.dataset.stem), graph: () => {} }[page];
  run?.();
});
