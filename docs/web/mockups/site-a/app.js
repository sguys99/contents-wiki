// 시안 A "고요한 농장" 공용 스크립트. 데이터는 ../data/*.json(build-data.mjs 스냅샷)만 쓴다. 지어낸 값 없음.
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
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
const productShort = (slug) => IDX?.prod.get(slug)?.name || slug;
const meaningful = (t) => !!t && t.replace(/#\S+/g, '').replace(/[\p{Extended_Pictographic}‍️]/gu, '').replace(/협찬|광고|제품제공/g, '').trim().length >= 4;
const cardTitle = (p) => (meaningful(p.topic) ? p.topic : p.summary_first_sentence).replace(/`/g, '');
const headTitle = (p) => (p.platform === 'blog' ? p.title : meaningful(p.topic) ? p.topic : `${p.handle}의 ${FORMAT_SHORT[p.format]}`);
const clip = (t, n) => ([...t].length > n ? [...t].slice(0, n).join('').trimEnd() + '…' : t);
const postHref = (stem) => DETAIL_PAGE[stem] || `posts.html?q=${encodeURIComponent(stem)}`;
const postAlias = (stem) => IDX?.post.get(stem)?.alias || stem;

// 표지 고르기: 대표 이미지 가운데 OCR 글자가 없는 첫 컷, 없으면 첫 대표 이미지
function coverOf(p) {
  const ocr = new Map();
  const m = p.media || {};
  for (const it of [...(m.images || []), ...(m.slides || []), m.cover].filter(Boolean)) ocr.set(it.path, it.ocr);
  for (const v of m.videos || []) for (const sc of v.scenes || []) for (const f of sc.frames || []) ocr.set(f.path, f.ocr);
  const reps = (p.rep_images || []).filter((r) => r.exists !== false);
  return reps.find((r) => ocr.get(r.path) && ocr.get(r.path).has_text === false) || reps[0] || m.cover || null;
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
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      pop.hidden = !open;
      if (open) $('[aria-pressed="true"]', pop)?.focus();
    });
    document.addEventListener('click', (e) => { if (!pop.hidden && !e.target.closest('.theme')) { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); } });
  }
  // 모바일 메뉴: 데스크톱 내비를 옮겨 담는다
  const menuBtn = $('[data-menu]');
  const mm = $('#mobile-menu');
  if (menuBtn && mm) {
    const links = $$('.nav a').map((a) => `<a href="${a.getAttribute('href')}"${a.getAttribute('aria-current') ? ' aria-current="page"' : ''}>${a.textContent}</a>`).join('');
    mm.innerHTML = `<div class="wrap"><nav class="mmenu-nav" aria-label="주요 메뉴">${links}</nav>
      <p class="mmenu-label">테마</p><div class="mmenu-row">${themeOptions()}</div>
      <button class="tool" type="button" data-logout>${ic('logout')}로그아웃</button></div>`;
    menuBtn.addEventListener('click', () => {
      const open = menuBtn.getAttribute('aria-expanded') !== 'true';
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
      $('.ic', menuBtn).className = `ic i-${open ? 'x' : 'menu'}`;
      mm.hidden = !open;
      if (open) $('a', mm)?.focus();
    });
    mm.addEventListener('keydown', (e) => { if (e.key === 'Escape') menuBtn.click(); });
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-set-theme]');
    if (t) setTheme(t.dataset.setTheme);
    if (e.target.closest('[data-logout]')) logout();
  });
  syncThemeButtons();
  // 사진 실패: 틀에 표시
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.closest('.frame')?.classList.add('is-failed'); }, true);
}

/* ---------- 로그인 흉내 (W5, W14). 실제 보호는 7-12의 암호화가 한다 ---------- */
const AUTH = 'vp-auth';
function logout() {
  try { localStorage.removeItem(AUTH); sessionStorage.removeItem(AUTH); } catch { /* 무시 */ }
  location.href = 'login.html';
}

/* ---------- 복사 ---------- */
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  if (!btn) return;
  const old = btn.innerHTML;
  btn.classList.add('is-done');
  btn.innerHTML = `${ic('check')}복사됨`;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.innerHTML = old; btn.classList.remove('is-done'); }, 2000);
}

/* ---------- 검색 (시안: 제목·요약 부분 문자열) ---------- */
function initSearch() {
  const dlg = document.createElement('dialog');
  dlg.className = 'search';
  dlg.setAttribute('aria-label', '검색');
  dlg.innerHTML = `<div class="search-top">${ic('search')}<label class="sr" for="q-global">검색어</label>
    <input class="input" id="q-global" type="search" autocomplete="off" placeholder="제목, 요약, 인플루언서, 제품" aria-describedby="q-hint">
    <button class="tool" type="button" data-close aria-label="검색 닫기">${ic('x')}</button></div>
    <div class="search-body" id="q-results"><p class="hint" id="q-hint">두 글자 이상 입력하면 게시물, 인플루언서, 제품을 찾습니다. 위아래 방향키로 고르고 Enter로 엽니다.</p></div>`;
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
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !dlg.open)) { e.preventDefault(); open(); }
  });
  const mark = (s, q) => { const i = s.toLowerCase().indexOf(q); return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + q.length)) + '</mark>' + esc(s.slice(i + q.length)); };
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2 || !SITE) { out.innerHTML = hint; return; }
    const hit = (arr) => arr.some((v) => v && String(v).toLowerCase().includes(q));
    const posts = SITE.posts.filter((p) => hit([p.title, p.topic, p.summary, p.alias, p.handle, p.influencer_display_name, p.stem, p.dish, ...(p.tags || [])]))
      .sort((a, b) => b.published_at.localeCompare(a.published_at));
    const infs = SITE.influencers.filter((i) => hit([i.slug, i.display_name, i.handles?.blog, i.handles?.insta]));
    const prods = SITE.products.filter((p) => hit([p.brand, p.name, p.category, ...(p.aliases || [])]));
    const group = (title, n, items) => (n ? `<h3>${title} ${n}건</h3><ul>${items}</ul>` : '');
    const html = group('게시물', posts.length, posts.slice(0, 8).map((p) => `<li><a href="${postHref(p.stem)}"><span>${mark(cardTitle(p), q)}</span><span class="sub">${esc(p.influencer_display_name)}, ${p.published_at}, ${FORMAT[p.format]}</span></a></li>`).join('')
      + (posts.length > 8 ? `<li><a href="posts.html?q=${encodeURIComponent(input.value.trim())}"><span>게시물 ${posts.length}건 모두 목록에서 보기</span></a></li>` : ''))
      + group('인플루언서', infs.length, infs.slice(0, 6).map((i) => `<li><a href="posts.html?influencer=${encodeURIComponent(i.slug)}"><span>${mark(i.display_name || i.slug, q)}</span><span class="sub">${esc(i.slug)}, 게시물 ${i.posts.length}건</span></a></li>`).join(''))
      + group('제품', prods.length, prods.map((p) => `<li><a href="posts.html?product=${p.slug}"><span>${mark(productName(p.slug), q)}</span><span class="sub">${esc(p.category)}, 게시물 ${p.posts.length}건</span></a></li>`).join(''));
    out.innerHTML = html || `<p class="hint">"${esc(input.value.trim())}"에 맞는 결과가 없습니다.</p>`;
  });
  dlg.addEventListener('keydown', (e) => {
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

/* ---------- 사진 크게 보기 ---------- */
let viewer = null;
function openViewer(list, index, opts = {}) {
  if (!viewer) {
    viewer = document.createElement('dialog');
    viewer.className = 'viewer';
    document.body.append(viewer);
    viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });
    viewer.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); viewer._go(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); viewer._go(-1); }
    });
  }
  let i = index;
  const draw = () => {
    const it = list[i];
    const p = IDX?.post.get(it.stem);
    viewer.innerHTML = `<div class="viewer-in">
      <div class="viewer-photo"><img src="${esc(med(it.src))}" alt="${esc(`${it.label}, ${p ? p.influencer_display_name : ''}`)}" ${it.w ? `width="${it.w}" height="${it.h}"` : ''}></div>
      <div class="viewer-side">
        <h2>${esc(it.label)}</h2>
        <dl>
          ${p ? `<div><dt>게시물</dt><dd><a href="${postHref(p.stem)}">${esc(cardTitle(p))}</a></dd></div>
          <div><dt>인플루언서</dt><dd>${esc(p.influencer_display_name)}</dd></div>
          <div><dt>게시일</dt><dd class="num">${p.published_at}</dd></div>` : ''}
          ${it.kind ? `<div><dt>종류</dt><dd>${KIND[it.kind] || it.kind}${it.time != null ? `, ${mmss(it.time)}` : ''}</dd></div>` : ''}
          ${it.w ? `<div><dt>크기</dt><dd class="num">${it.w} × ${it.h}${it.orient ? `, ${ORIENT[it.orient]}` : ''}</dd></div>` : ''}
          ${it.ocr != null ? `<div><dt>사진 속 글자</dt><dd>${it.ocr ? '있음' : '없음'}</dd></div>` : ''}
          <div><dt>경로</dt><dd class="mono">${esc(it.path)}</dd></div>
        </dl>
        <div class="row">
          <button class="tbtn" type="button" data-v-copy>${ic('copy')}경로 복사</button>
          ${opts.pick ? opts.pick(it) : ''}
        </div>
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
    opts.onDraw?.(viewer, it);
  };
  viewer._go = (d) => { const n = i + d; if (n < 0 || n >= list.length) return; i = n; draw(); $(d > 0 ? '[data-v-next]' : '[data-v-prev]', viewer)?.focus(); };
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
    return `<a href="${has ? `posts.html?product=${encodeURIComponent(id)}` : `home.html#p-${encodeURIComponent(id)}`}">${esc(alias || productName(id))}</a>`;
  }
  if (/^wiki\/posts\//.test(target)) {
    const id = target.split('/').pop();
    return `<a href="${postHref(id)}">${esc(alias || postAlias(id))}</a>`;
  }
  if (/^wiki\/influencers\//.test(target)) {
    const id = target.split('/').pop();
    return `<a href="posts.html?influencer=${encodeURIComponent(id)}">${esc(alias || IDX?.inf.get(id)?.display_name || id)}</a>`;
  }
  if (kind === 'clip') {
    return `<button class="seek" type="button" data-seek="${res.start}" data-video="${esc(res.video)}">${esc(alias || '클립')} ${mmss(res.start)}</button>`;
  }
  if (kind === 'raw-image' || /\.(jpe?g|png|gif|webp)$/i.test(target)) {
    const n = target.match(/\/images\/(\d{3})\.\w+$/)?.[1];
    const label = alias || ctx.labelOf?.(target) || target.split('/').pop();
    if (embed) return `\u0001${target}\u0001`;
    if (n && ctx.blog) return `<a class="imgref has-thumb" href="#img-${n}" data-n="${n}">${res ? `<img src="${esc(med(res.thumb || res.src))}" alt="" loading="lazy">` : ''}${esc(label)}</a>`;
    if (res) return `<button class="ref-img" type="button" data-view-path="${esc(target)}"><img src="${esc(med(res.thumb || res.src))}" alt="" loading="lazy">${esc(label)}</button>`;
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
  if (ctx.seekVideo) {
    s = s.replace(/장면 (\d+), (\d\d):(\d\d)~(\d\d):(\d\d)/g, (m, id, a, b) => {
      const sc = ctx.scenes?.get(Number(id));
      const t = sc ? sc.start : Number(a) * 60 + Number(b);
      return ph(`<button class="seek" type="button" data-seek="${t}" data-video="${esc(ctx.seekVideo)}">${m}</button>`);
    });
    s = s.replace(/(\d\d):(\d\d)~(\d\d):(\d\d)/g, (m, a, b) => ph(`<button class="seek" type="button" data-seek="${Number(a) * 60 + Number(b)}" data-video="${esc(ctx.seekVideo)}">${m}</button>`));
  }
  if (ctx.blog) {
    s = s.replace(/이미지 (\d{3})((?:\s?[~·,]\s?\d{3})*)/g, (m, first, rest) => {
      const a = (n) => ph(`<a class="imgref" href="#img-${n}" data-n="${n}">${n}</a>`);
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
  return `<figure class="quote"><blockquote><p>${body.split('\n').map((l) => inline(l, { ...ctx, blog: false })).join('<br>')}</p></blockquote>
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
    const img = res ? `<span class="frame r45"><img src="${esc(med(res.thumb || res.src))}" alt="${esc(label)}" loading="lazy"></span>` : '';
    const open = n && ctx.blog ? `<a class="imgref" href="#img-${n}" data-n="${n}" aria-label="${esc(label)}, 갤러리에서 보기">${img}</a>` : `<button type="button" data-view-path="${esc(p)}" aria-label="${esc(label)} 크게 보기">${img}</button>`;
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
      ctx.section = lvl === 2 ? m[2] : ctx.section;
      out.push(`<h${lvl}${id ? ` id="${id}"` : ''}>${inline(m[2], ctx)}</h${lvl}>`);
      if (lvl === 2 && m[2] === '해시태그') ctx.hashtags = true;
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
    const cls = ctx.hashtags ? ' class="hashtags"' : '';
    out.push(`<p${cls}>${para.map((l) => inline(l, ctx)).join('<br>')}</p>`);
  }
  return out.join('\n');
}

/* ---------- 영상 플레이어 + 장면 칩 ---------- */
function playerHtml(v, posterSrc, label) {
  const ratio = v.w && v.h ? `${v.w} / ${v.h}` : '9 / 16';
  return `<div class="player" data-player="${esc(v.video)}">
    <div class="player-frame" style="aspect-ratio: ${ratio}"><video controls preload="none" playsinline${posterSrc ? ` poster="${esc(posterSrc)}"` : ''} src="${esc(med(v.video_src))}" aria-label="${esc(label)}"></video></div>
    <div class="scenes">
      <h3>장면 ${v.scenes.length}개, 길이 ${mmss(v.duration)}${v.speech ? '' : ', 음성 없음'}</h3>
      <ol class="scene-list" aria-label="장면으로 이동">${v.scenes.map((sc) => `<li><button class="scene" type="button" data-t="${sc.start}" data-id="${sc.id}" aria-current="false">
        <span class="frame">${imgTag(sc.frames[0], {})}</span><span>장면 ${sc.id}</span><span class="t">${mmss(sc.start)}</span></button></li>`).join('')}</ol>
      <div class="scene-ocr" aria-live="polite"><h4 data-ocr-title>장면 1 화면 글자</h4><p class="ocr" data-ocr></p>
        <p class="note">화면 글자는 자동 인식(OCR) 결과라 틀린 글자가 섞여 있습니다. 인용은 본문의 원문 대조 인용을 쓰세요.</p></div>
    </div></div>`;
}
function wirePlayer(root, v) {
  const video = $('video', root);
  const btns = $$('.scene', root);
  const title = $('[data-ocr-title]', root);
  const text = $('[data-ocr]', root);
  let cur = -1;
  const show = (idx) => {
    if (idx === cur || idx < 0) return;
    cur = idx;
    btns.forEach((b, j) => b.setAttribute('aria-current', String(j === idx)));
    const sc = v.scenes[idx];
    title.textContent = `장면 ${sc.id} 화면 글자 (${mmss(sc.start)}~${mmss(sc.end)})`;
    text.textContent = sc.ocr_text ? sc.ocr_text : '이 장면에서 읽힌 글자가 없습니다.';
  };
  btns.forEach((b, j) => b.addEventListener('click', () => { video.currentTime = Number(b.dataset.t) + 0.05; show(j); }));
  video.addEventListener('timeupdate', () => {
    const t = video.currentTime;
    const j = v.scenes.findIndex((sc) => t >= sc.start && t < sc.end);
    show(j < 0 ? v.scenes.length - 1 : j);
  });
  video.addEventListener('error', () => { $('.player-frame', root).classList.add('is-failed'); });
  show(0);
  const sceneAt = (t) => { const j = v.scenes.findIndex((sc) => t >= sc.start && t < sc.end); return j < 0 ? v.scenes.length - 1 : j; };
  return { video, seek: (t) => { video.currentTime = t + 0.05; show(sceneAt(t + 0.05)); } };
}

/* ---------- 게시물 카드 ---------- */
function postCard(p, { facts = false } = {}) {
  const c = coverOf(p);
  return `<li class="card">
    <a class="card-link" href="${postHref(p.stem)}"><span class="frame r45">${imgTag(c)}</span>
      <h3 class="card-title">${esc(clip(cardTitle(p), 46))}</h3></a>
    <div class="card-meta">${facts ? `<p class="who">${esc(p.influencer_display_name)}<span class="muted">, ${TYPE[p.content_type] || p.content_type}</span></p>
      <dl class="cells"><div><dt>게시일</dt><dd class="num">${p.published_at}</dd></div><div><dt>형식</dt><dd>${FORMAT_SHORT[p.format]}</dd></div></dl>
      <dl class="cells"><div><dt>제품</dt><dd>${p.products.map(productShort).join(', ')}</dd></div><div><dt>좋아요</dt><dd class="num">좋아요 ${nf(p.metrics?.likes)}</dd></div></dl>`
    : `<p class="who">${esc(p.influencer_display_name)}</p>
      <dl class="cells"><div><dt>게시일</dt><dd class="num">${p.published_at}</dd></div><div><dt>형식</dt><dd>${FORMAT_SHORT[p.format]}</dd></div></dl>`}</div>
  </li>`;
}

function failBox(el, what) {
  el.innerHTML = `<div class="empty"><p>${what}을 불러오지 못했습니다.</p><button class="tbtn" type="button" onclick="location.reload()">다시 불러오기</button></div>`;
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
  let timer = null;
  const setLocked = (locked) => { [id, pw, remember, btn].forEach((el) => { el.disabled = locked; }); };
  const tick = () => {
    const st = read();
    const left = Math.ceil((st.until - Date.now()) / 1000);
    if (left > 0) {
      setLocked(true);
      alert.textContent = `5회 틀려 잠시 잠갔습니다. 30초 뒤에 다시 시도할 수 있습니다. 남은 시간 ${left}초.`;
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
  else if (demo === 'error') { alert.textContent = '아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 4회.'; pw.setAttribute('aria-invalid', 'true'); }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (read().until > Date.now()) return;
    if (!id.value.trim() || !pw.value) {
      alert.textContent = !id.value.trim() ? '아이디를 입력해 주세요.' : '비밀번호를 입력해 주세요.';
      (!id.value.trim() ? id : pw).setAttribute('aria-invalid', 'true');
      (!id.value.trim() ? id : pw).focus();
      return;
    }
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = '확인 중';
    // 시안: 실제 복호화 대신 값 비교만 한다(W5, W6는 7-12에서)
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
      const st = read();
      const n = st.n + 1;
      if (n >= 5) { write({ n, until: Date.now() + 30000 }); tick(); return; }
      write({ n, until: 0 });
      alert.textContent = `아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 ${5 - n}회.`;
      pw.setAttribute('aria-invalid', 'true');
      pw.select();
      pw.focus();
    }, 250);
  });
  [id, pw].forEach((el) => el.addEventListener('input', () => el.removeAttribute('aria-invalid')));
  window.addEventListener('pagehide', () => clearTimeout(timer));
}

/* 홈 */
async function pageHome() {
  let s;
  try { s = await site(); } catch { failBox($('#main-data'), '위키 데이터'); return; }
  $('#intro-text').innerHTML = `<p>인플루언서 ${nf(s.counts.influencers)}명이 올린 협찬 게시물 ${nf(s.counts.posts)}건의 원문 인용과 사진을 모았습니다. 고치는 일은 Obsidian에서 하고, 여기서는 읽고 고릅니다.</p>
    <ul class="jump"><li><a href="posts.html">게시물 ${nf(s.counts.posts)}건</a></li><li><a href="board.html">소재 ${nf(s.counts.board_items)}장</a></li><li><a href="#products">제품 ${s.counts.products}개와 빈칸</a></li></ul>`;
  const recent = [...s.posts].sort((a, b) => (b.published_at + b.stem).localeCompare(a.published_at + a.stem)).slice(0, 8);
  $('#recent').innerHTML = recent.map((p) => postCard(p)).join('');
  $('#recent-note').textContent = `${dLong(recent[0].published_at)} 게시물까지`;

  const prods = [...s.products].sort((a, b) => b.posts.length - a.posts.length || productName(a.slug).localeCompare(productName(b.slug)));
  const ctx = { links: null, toc: [], quotes: [] };
  const withPosts = prods.filter((p) => p.posts.length);
  const without = prods.filter((p) => !p.posts.length);
  const rows = withPosts.map((p) => {
    let gaps;
    if (p.gaps) {
      const items = p.gaps.md.split('\n').filter((l) => /^\s+- /.test(l)).map((l) => l.replace(/^\s+- /, ''))
        .map((l) => l.replace(/^([^:：(]{2,40}):\s/, '**$1**: '));
      gaps = `<h4>${esc(p.gaps.label)}</h4><ul>${items.map((l) => `<li>${inline(l, ctx)}</li>`).join('')}</ul>
        <p class="src">제품 위키 "회사 자료와 비교" 절에서 옮김</p>`;
    } else {
      gaps = '<p class="src">빈칸 비교가 아직 위키에 없습니다.</p>';
    }
    const img = p.images?.find((im) => im.exists);
    return `<li class="prod" id="p-${p.slug}">
      <span class="frame r45">${imgTag(img, { alt: '' })}</span>
      <div class="prod-id"><h3>${esc(productName(p.slug))}</h3>
        <dl class="meta"><div><dt>분류</dt><dd>${esc(p.category)}</dd></div><div><dt>규격</dt><dd>${esc(p.sizes.join(', '))}</dd></div>
        <div><dt>게시물</dt><dd><a href="posts.html?product=${p.slug}">${p.posts.length}건 보기</a></dd></div></dl></div>
      <div class="gaps">${gaps}</div></li>`;
  });
  if (without.length) {
    rows.push(`<li class="prod-none"><div class="prod-none-head"><h3>협찬 게시물이 없는 제품 ${without.length}개</h3>
      <p>비교할 게시물이 없어 빈칸을 판단하지 않았습니다. 첫 협찬을 브리핑할 때 쓸 회사 자료 셀링포인트만 적었습니다.</p></div>
      <ul class="none-grid">${without.map((p) => {
        const img = p.images?.find((im) => im.exists);
        const labeled = p.selling_points.some((sp) => sp.label);
        return `<li id="p-${p.slug}"><span class="frame r45">${imgTag(img, { alt: '' })}</span><div><h4>${esc(productName(p.slug))}</h4>
          <p class="status">${esc(p.category)}, ${esc(p.sizes.join(', '))}</p>
          <ul>${p.selling_points.map((sp) => `<li>${labeled ? esc(sp.label || '') : inline(sp.md.replace(/^- /, ''), ctx)}</li>`).join('')}</ul></div></li>`;
      }).join('')}</ul></li>`);
  }
  $('#products-list').innerHTML = rows.join('');

  try {
    const b = await getJSON(DATA + 'board.json');
    const clean = b.items.filter((it) => it.is_rep && it.ocr_has_text === false);
    const seen = new Set();
    const pick = clean.sort((x, y) => y.published_at.localeCompare(x.published_at)).filter((it) => (seen.has(it.stem) ? false : seen.add(it.stem))).slice(0, 8);
    $('#board-note').innerHTML = `위키가 대표 이미지로 고른 컷 가운데 사진 속 글자가 없는 것이 ${nf(clean.length)}장입니다. 게시물마다 한 장씩, 최근 순으로 8장을 보입니다.`;
    $('#board-strip').innerHTML = pick.map((it) => `<li><a href="board.html?rep=1&amp;notext=1&amp;inf=${encodeURIComponent(it.influencer)}" aria-label="${esc(`${it.label}, ${it.influencer}, 보드에서 보기`)}"><span class="frame r11">${imgTag(it)}</span></a></li>`).join('');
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
    if (st.from && p.published_at < st.from) return false;
    if (st.to && p.published_at > st.to) return false;
    if (st.q) { const q = lc(st.q); if (![p.title, p.topic, p.summary, p.alias, p.stem, p.influencer_display_name, p.handle, p.dish, ...p.tags].some((v) => lc(v).includes(q))) return false; }
    return true;
  };
  const count = (skip, fn) => P.filter((p) => test(p, skip) && fn(p)).length;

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
        <fieldset><legend>게시일</legend>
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
    const top = tags.slice(0, 10);
    $('[data-group="tag"]').innerHTML = top.map(([t]) => {
      const n = count('tag', (p) => p.tags.includes(t));
      return `<button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="${st.tag === t}">${esc(t)}<span class="n">${n}</span></button>`;
    }).join('');
    $('#f-tag').innerHTML = `<option value="">다른 태그 ${tags.length - 10}개</option>` + tags.slice(10).map(([t]) => `<option value="${esc(t)}"${st.tag === t ? ' selected' : ''}>${esc(t)} (${count('tag', (p) => p.tags.includes(t))})</option>`).join('');
    $('#f-inf').innerHTML = `<option value="">전체 ${infs.length}명</option>` + infs.map((i) => `<option value="${esc(i.slug)}"${st.influencer === i.slug ? ' selected' : ''}>${esc(i.display_name || i.slug)} (${count('influencer', (p) => p.influencer === i.slug)})</option>`).join('');
    const dn = (v) => count('disc', (p) => String(p.disclosure) === v);
    $('[data-group="disc"]').innerHTML = [['', '전체', P.filter((p) => test(p, 'disc')).length], ['yes', '표기 있음', dn('true')], ['no', '표기 없음', dn('false')]]
      .map(([v, l, n]) => `<label class="check"><input type="radio" name="disc" value="${v}"${st.disc === v ? ' checked' : ''}><span>${l}</span><span class="n">${n}</span></label>`).join('');
  };

  const sorted = (arr) => {
    const by = { date: (a, b) => (b.published_at + b.stem).localeCompare(a.published_at + a.stem), 'date-asc': (a, b) => (a.published_at + a.stem).localeCompare(b.published_at + b.stem),
      likes: (a, b) => (b.metrics.likes ?? -1) - (a.metrics.likes ?? -1) || b.published_at.localeCompare(a.published_at), 'likes-asc': (a, b) => (a.metrics.likes ?? -1) - (b.metrics.likes ?? -1) || b.published_at.localeCompare(a.published_at) };
    return [...arr].sort(by[st.sort] || by.date);
  };
  const ariaSort = (k) => (st.sort === k ? 'descending' : st.sort === `${k}-asc` ? 'ascending' : 'none');

  const draw = () => {
    const res = sorted(P.filter((p) => test(p)));
    $('#count').innerHTML = `${res.length}건<span>전체 ${P.length}건</span>`;
    $('#f-sort').value = st.sort;
    $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));
    const chips = [
      ...st.product.map((v) => ['product', v, productName(v)]), ...st.fmt.map((v) => ['fmt', v, FORMAT[v]]), ...st.type.map((v) => ['type', v, TYPE[v]]),
      ...(st.influencer ? [['influencer', st.influencer, IDX.inf.get(st.influencer)?.display_name || st.influencer]] : []),
      ...(st.tag ? [['tag', st.tag, `태그 ${st.tag}`]] : []), ...(st.disc ? [['disc', st.disc, st.disc === 'yes' ? '협찬 표기 있음' : '협찬 표기 없음']] : []),
      ...(st.from ? [['from', st.from, `${st.from}부터`]] : []), ...(st.to ? [['to', st.to, `${st.to}까지`]] : []), ...(st.q ? [['q', st.q, `"${st.q}"`]] : []),
    ];
    $('#active').innerHTML = chips.map(([k, v, l]) => `<button class="chip" type="button" data-unset="${k}" data-v="${esc(v)}" aria-label="${esc(l)} 필터 해제">${esc(l)}${ic('x')}</button>`).join('');
    const nActive = chips.length;
    $('[data-filters-toggle] span').textContent = nActive ? `필터 ${nActive}` : '필터';
    $('[data-filters-done]').textContent = `결과 ${res.length}건 보기`;
    const out = $('#out');
    if (!res.length) {
      out.innerHTML = '<div class="empty"><p>조건에 맞는 게시물이 없습니다.</p><button class="tbtn" type="button" data-clear>필터 지우기</button></div>';
    } else if (st.view === 'table') {
      out.innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="게시물 표"><table class="dtable">
        <thead><tr><th scope="col"><span class="sr">사진</span></th>
          <th scope="col" aria-sort="${ariaSort('date')}"><button class="sortbtn" type="button" data-sort="date">게시일${ic('down')}</button></th>
          <th scope="col">제목·주제</th><th scope="col">인플루언서</th><th scope="col">형식</th><th scope="col">제품</th><th scope="col">유형</th>
          <th scope="col" class="num" aria-sort="${ariaSort('likes')}"><button class="sortbtn" type="button" data-sort="likes">좋아요${ic('down')}</button></th>
          <th scope="col">협찬 표기</th></tr></thead>
        <tbody>${res.map((p) => `<tr>
          <td class="thumb"><span class="frame">${imgTag(coverOf(p))}</span></td>
          <td class="num nowrap">${p.published_at}</td>
          <td class="t"><a href="${postHref(p.stem)}">${esc(cardTitle(p))}</a></td>
          <td>${esc(p.influencer_display_name)}</td><td class="nowrap">${FORMAT[p.format]}</td>
          <td>${p.products.map(productShort).join(', ')}</td><td class="nowrap">${TYPE[p.content_type] || p.content_type}</td>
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
      if (Array.isArray(st[k])) st[k] = st[k].filter((x) => x !== b.dataset.v); else st[k] = '';
      if (k === 'q') $('#f-q').value = '';
      if (k === 'from') $('#f-from').value = '';
      if (k === 'to') $('#f-to').value = '';
      draw();
      ($('#active .chip') || $('#count')).focus?.();
    } else if (b.hasAttribute('data-clear')) {
      Object.assign(st, { product: [], fmt: [], type: [], influencer: '', tag: '', disc: '', from: '', to: '', q: '' });
      $('#f-q').value = ''; $('#f-from').value = ''; $('#f-to').value = '';
      draw();
    } else if (b.hasAttribute('data-filters-done')) {
      $('#filters').dataset.open = 'false';
      $('[data-filters-toggle]').setAttribute('aria-expanded', 'false');
      $('#count').focus();
      $('#count').scrollIntoView({ block: 'start' });
    } else if (b.hasAttribute('data-filters-toggle')) {
      const f = $('#filters');
      const open = f.dataset.open !== 'true';
      f.dataset.open = String(open);
      b.setAttribute('aria-expanded', String(open));
      if (open) $('input, select', f)?.focus();
    }
  });
  $('#count').setAttribute('tabindex', '-1');
  draw();
}

/* 게시물 상세 (릴스·블로그 공용) */
async function pagePost(stem) {
  const root = $('#post-app');
  let s, d;
  try { [s, d] = await Promise.all([site(), getJSON(`${DATA}detail/${stem}.json`)]); } catch { failBox(root, '게시물'); return; }
  const p = IDX.post.get(stem);
  const blog = p.platform === 'blog';
  const links = new Map(d.links.map((l) => [l.target, l.resolved]));
  const video = p.media.videos?.[0] || null;
  const scenes = new Map((video?.scenes || []).map((sc) => [sc.id, sc]));
  // 경로 → 표시 이름 (이미지 038, 장면 9 00:36, 표지)
  const labels = new Map();
  (p.media.images || []).forEach((im) => labels.set(im.path, im.label));
  (p.media.slides || []).forEach((im) => labels.set(im.path, im.label));
  if (p.media.cover) labels.set(p.media.cover.path, '표지');
  (p.media.videos || []).forEach((v) => v.scenes.forEach((sc) => sc.frames.forEach((f) => labels.set(f.path, `${f.label.replace(/ t[\d.]+$/, '')}, ${mmss(f.time)}`))));
  const ctx = { links, blog, toc: [], quotes: [], labelOf: (path) => labels.get(path), seekVideo: video?.video, scenes };
  const body = md(d.body_md, ctx);
  const ins = p.internal || {};
  const title = headTitle(p);
  const constructed = title !== p.title;
  const inf = IDX.inf.get(p.influencer);
  const platformName = blog ? '네이버 블로그' : '인스타그램';

  const metaCells = [
    ['인플루언서', `<a href="posts.html?influencer=${encodeURIComponent(p.influencer)}">${esc(p.influencer_display_name)}</a> <span class="muted">${esc(p.handle)}</span>`],
    ['게시일', dLong(p.published_at)],
    ['플랫폼', FORMAT[p.format] + (p.format === 'reel' && p.duration ? `, ${mmss(p.duration)}` : '')],
    ['제품', p.products.map((x) => `<a href="posts.html?product=${x}">${esc(productName(x))}</a>`).join('<br>')],
    ['유형', TYPE[p.content_type] || p.content_type],
    ['반응', `좋아요 ${nf(p.metrics.likes)}, 댓글 ${p.metrics.comments == null ? '기록 없음' : nf(p.metrics.comments)}${p.metrics.views != null ? `, 조회 ${nf(p.metrics.views)}` : ''}<br><span class="muted">${p.collected_at} 수집 시점</span>`],
    ['협찬 표기', p.disclosure ? '있음' : '없음'],
    ['원문', `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${platformName}에서 열기${ic('ext')}<span class="sr">새 창</span></a>`],
  ];
  if (constructed) metaCells.splice(7, 0, ['원문 제목', esc(p.title)]);

  const internal = `<aside class="internal" aria-labelledby="h-internal"><h2 id="h-internal">내부 정보</h2><p>로그인한 팀원에게만 보입니다.</p><dl>
    <dt>협찬 번호</dt><dd class="num">${ins.campaign_no ?? '기록 없음'}</dd>
    <dt>협찬 경로</dt><dd>${esc(ins.route ?? '기록 없음')}</dd>
    <dt>협찬 수량</dt><dd>${ins.sponsored_qty ?? '기록 없음'}</dd>
    <dt>Notion 태그</dt><dd>${esc((ins.notion_product_tags || []).join(', ') || '없음')}</dd>
    <dt>확인 필요</dt><dd>${p.check_needed ? `${p.check_needed}곳, 본문에 표시` : '없음'}</dd>
    <dt>Notion</dt><dd>${ins.notion_url ? `<a href="${esc(ins.notion_url)}" target="_blank" rel="noopener noreferrer">행 열기${ic('ext')}<span class="sr">새 창</span></a>` : '없음'}</dd></dl></aside>`;

  let band = '';
  if (!blog && video) {
    band = `<section class="band" aria-labelledby="h-media"><div class="wrap band-in"><h2 id="h-media" class="sr">영상과 장면</h2>
      ${playerHtml(video, med(p.media.cover?.thumb || p.media.cover?.src), `${title} 영상`)}</div></section>`;
  } else if (blog) {
    band = `<section class="band" aria-labelledby="h-media"><div class="wrap band-in"><h2 id="h-media" class="sr">대표 이미지</h2>
      <ul class="reps">${p.rep_images.map((r) => { const n = r.path.match(/(\d{3})\.\w+$/)?.[1]; return `<li><figure><a class="imgref" href="#img-${n}" data-n="${n}" aria-label="이미지 ${n}, 갤러리에서 보기"><span class="frame r45">${imgTag(r)}</span></a><figcaption>이미지 ${n}</figcaption></figure></li>`; }).join('')}</ul></div></section>`;
  }

  const tocItems = ctx.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('');
  let gallery = '';
  if (blog) {
    const imgs = p.media.images;
    gallery = `<section class="gallery-sec wrap" aria-labelledby="h-gal"><div class="block-head"><h2 id="h-gal">원문 이미지 ${imgs.length}장</h2>
      <p>본문이 "이미지 012"처럼 번호로 가리키는 사진입니다. 본문의 번호를 누르면 여기로 오고, 사진 아래 링크로 그 자리에 돌아갑니다.</p></div>
      <ul class="gallery">${imgs.map((im, k) => `<li class="gimg" id="img-${im.n}">
        <button class="open" type="button" data-gal="${k}" aria-label="이미지 ${im.n} 크게 보기"><span class="frame r45">${imgTag(im)}</span></button>
        <div class="cap"><b>${im.n}</b><span>${/\.gif$/i.test(im.path) ? '움직이는 GIF' : im.ocr?.has_text ? '글자 있음' : '글자 없음'}</span></div>
        <div class="back" data-back="${im.n}"></div></li>`).join('')}</ul>
      ${video ? `<div class="block-head" style="margin-top: var(--space-2xl)"><h2>동영상 01</h2><p>본문 끝에 실린 영상입니다. 장면을 누르면 그 시각으로 이동합니다.</p></div>${playerHtml(video, med(video.scenes[0]?.frames[0]?.thumb), '동영상 01')}` : ''}
    </section>`;
  }

  const idx = IDX.byDate.findIndex((x) => x.stem === stem);
  const prev = IDX.byDate[idx - 1];
  const next = IDX.byDate[idx + 1];
  const pairs = (p.pair_stems || []).map((x) => IDX.post.get(x)).filter(Boolean);

  root.innerHTML = `<article>
    <header class="post-head wrap">
      <div><h1${title.length > 28 ? ' class="long"' : ''}>${esc(title)}</h1>${constructed || !blog ? `<p class="lede">${esc(p.summary_first_sentence.replace(/`/g, ''))}</p>` : ''}</div>
      ${internal}
      <dl class="meta">${metaCells.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    </header>
    ${band}
    <div class="post-body wrap">
      <nav class="toc" aria-label="목차"><h2>목차</h2><ol>${tocItems}</ol></nav>
      <details class="toc-m"><summary>목차 ${ctx.toc.length}개 절${ic('down')}</summary><ol>${tocItems}</ol></details>
      <div class="prose">${body}</div>
    </div>
    ${gallery}
    <div class="wrap"><div class="post-after">
      <section class="pair-sec" aria-labelledby="h-pair"><h2 id="h-pair" class="sr">짝 게시물</h2>
        ${pairs.length ? pairs.map((q) => `<div class="pair"><span class="frame r45">${imgTag(coverOf(q))}</span><div><h2>같은 인플루언서의 ${FORMAT_SHORT[q.format]}, 같은 협찬 번호</h2>
          <p class="pair-title">${esc(cardTitle(q))}</p><p class="status">${dLong(q.published_at)}, <a href="${postHref(q.stem)}">${FORMAT_SHORT[q.format]} 열기</a></p></div></div>`).join('')
          : `<p class="status">같은 협찬 번호로 짝지어진 다른 플랫폼 게시물이 없습니다.${inf ? ` <a href="posts.html?influencer=${encodeURIComponent(inf.slug)}">${esc(inf.display_name)}의 게시물 ${inf.posts.length}건</a>` : ''}</p>`}
      </section>
      <nav class="prevnext" aria-label="게시일 순서">
        <div><h2>이전 게시물</h2>${prev ? `<p class="pn-title">${esc(cardTitle(prev))}</p><p class="status"><a href="${postHref(prev.stem)}">${esc(prev.alias)}</a></p>` : '<p class="end">가장 오래된 게시물입니다.</p>'}</div>
        <div><h2>다음 게시물</h2>${next ? `<p class="pn-title">${esc(cardTitle(next))}</p><p class="status"><a href="${postHref(next.stem)}">${esc(next.alias)}</a></p>` : '<p class="end">가장 최근 게시물입니다.</p>'}</div>
      </nav></div></div>
  </article>`;
  document.title = `${title}, 바나플레이스 위키`;

  // 플레이어
  const players = new Map();
  if (video) $$('.player').forEach((el) => players.set(el.dataset.player, wirePlayer(el, video)));
  root.addEventListener('click', (e) => {
    const sk = e.target.closest('[data-seek]');
    if (sk) {
      const pl = players.get(sk.dataset.video) || [...players.values()][0];
      if (!pl) return;
      pl.seek(Number(sk.dataset.seek));
      pl.video.closest('.player').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
      pl.video.focus({ preventScroll: true });
      return;
    }
    const qb = e.target.closest('[data-quote]');
    if (qb) {
      const q = ctx.quotes[Number(qb.dataset.quote)];
      copyText(`${q.body}\n출처: ${q.loc ? q.loc + ', ' : ''}${stem}`, qb);
      return;
    }
    const vp = e.target.closest('[data-view-path]');
    if (vp) {
      const items = [...labels.keys()].map((path) => { const r = links.get(path); return { path, src: '../../../' + path, thumb: r?.thumb, label: labels.get(path), stem, w: r?.w, h: r?.h }; });
      const one = { path: vp.dataset.viewPath, src: '../../../' + vp.dataset.viewPath, label: labels.get(vp.dataset.viewPath) || vp.dataset.viewPath.split('/').pop(), stem, w: links.get(vp.dataset.viewPath)?.w, h: links.get(vp.dataset.viewPath)?.h };
      const k = items.findIndex((x) => x.path === one.path);
      openViewer(k >= 0 ? items : [one], k >= 0 ? k : 0);
      return;
    }
    const g = e.target.closest('[data-gal]');
    if (g) {
      const imgs = p.media.images.map((im) => ({ path: im.path, src: im.src, label: im.label, stem, w: im.w, h: im.h, orient: im.orient, ocr: im.ocr ? im.ocr.has_text : null, kind: 'blog-image' }));
      openViewer(imgs, Number(g.dataset.gal));
      return;
    }
    const ref = e.target.closest('a.imgref');
    if (ref) {
      e.preventDefault();
      const tile = document.getElementById(`img-${ref.dataset.n}`);
      if (!tile) return;
      $$('.gimg.is-target').forEach((x) => x.classList.remove('is-target'));
      tile.classList.add('is-target');
      if (ref.id) tile.dataset.from = ref.id;
      tile.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
      $('button.open', tile).focus({ preventScroll: true });
      history.replaceState(null, '', `#img-${ref.dataset.n}`);
    }
    const back = e.target.closest('.back a');
    if (back) {
      e.preventDefault();
      const tgt = document.getElementById(back.getAttribute('href').slice(1));
      $$('.imgref.is-target').forEach((x) => x.classList.remove('is-target'));
      tgt.classList.add('is-target');
      tgt.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
      tgt.focus({ preventScroll: true });
    }
  });

  // 본문 언급 ↔ 갤러리 되돌아가기 링크
  if (blog) {
    const per = new Map();
    let section = '';
    $$('.prose h2, .prose a.imgref').forEach((el) => {
      if (el.tagName === 'H2') { section = el.textContent; return; }
      const n = el.dataset.n;
      const arr = per.get(n) || [];
      el.id = `ref-${n}-${arr.length + 1}`;
      arr.push({ id: el.id, section });
      per.set(n, arr);
    });
    $$('.back').forEach((b) => {
      const arr = per.get(b.dataset.back);
      if (!arr) return;
      b.innerHTML = `본문 언급 ${arr.map((r) => `<a href="#${r.id}">${esc(r.section)}</a>`).join('')}`;
    });
  }

  // 목차 현재 위치
  const tocLinks = $$('.toc a');
  const io = new IntersectionObserver((ents) => {
    ents.forEach((en) => { if (en.isIntersecting) tocLinks.forEach((a) => a.setAttribute('aria-current', String(a.getAttribute('href') === `#${en.target.id}`))); });
  }, { rootMargin: '0px 0px -70% 0px' });
  $$('.prose h2[id]').forEach((h) => io.observe(h));
  if (location.hash.startsWith('#img-')) $(`${location.hash} button.open`)?.closest('.gimg')?.classList.add('is-target');
}

/* 소재 보드 */
async function pageBoard() {
  const root = $('#board-app');
  let s, b;
  try { [s, b] = await Promise.all([site(), getJSON(DATA + 'board.json')]); } catch { failBox(root, '소재 보드'); return; }
  const items = b.items.filter((it) => it.exists !== false);
  const params = new URLSearchParams(location.search);
  const st = { product: params.get('product') || '', platform: params.get('platform') || '', inf: params.get('inf') || '', orient: params.get('orient') || '', notext: params.get('notext') === '1', rep: params.get('rep') === '1' };
  const KEY = 'vp-a-board-picks';
  let picks;
  try { picks = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { picks = new Set(); }
  const byPath = new Map(items.map((it) => [it.path, it]));
  picks = new Set([...picks].filter((x) => byPath.has(x)));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...picks])); } catch { /* 무시 */ } };
  const infs = [...new Set(items.map((it) => it.influencer))].map((x) => [x, IDX.inf.get(x)?.display_name || x]).sort((a, c) => a[1].localeCompare(c[1], 'ko'));
  const sel = (id, label, opts, val) => `<div class="field"><label class="label" for="${id}">${label}</label><div class="select-wrap"><select class="select" id="${id}">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${ic('down')}</div></div>`;
  root.innerHTML = `<form class="board-filters" onsubmit="return false" aria-label="소재 필터">
      ${sel('b-product', '제품', [['', '전체'], ...s.products.filter((p) => p.posts.length).map((p) => [p.slug, productName(p.slug)])], st.product)}
      ${sel('b-platform', '플랫폼', [['', '전체'], ['blog', '블로그'], ['insta', '인스타']], st.platform)}
      ${sel('b-inf', '인플루언서', [['', `전체 ${infs.length}명`], ...infs], st.inf)}
      <fieldset><legend>방향</legend><div class="seg" role="group" aria-label="방향">${[['', '전체'], ['landscape', '가로'], ['portrait', '세로'], ['square', '정사각']].map(([v, l]) => `<button type="button" data-orient="${v}" aria-pressed="${st.orient === v}">${l}</button>`).join('')}</div></fieldset>
      <fieldset><legend>골라 보기</legend><div class="checks">
        <label class="check"><input type="checkbox" id="b-notext"${st.notext ? ' checked' : ''}><span>글자 없는 컷</span></label>
        <label class="check"><input type="checkbox" id="b-rep"${st.rep ? ' checked' : ''}><span>위키 대표 이미지</span></label></div></fieldset>
      <button class="tbtn" type="button" data-b-clear>필터 지우기</button>
    </form>
    <div class="board-count"><p id="b-count" aria-live="polite"></p><p class="status">사진을 누르면 크게 보고, 담기로 여러 장을 모아 경로·출처 목록을 복사합니다.</p></div>
    <ul class="tiles" id="tiles"></ul>
    <div class="more" id="more"></div>`;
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
  const test = (it) => (!st.product || it.products.includes(st.product)) && (!st.platform || it.platform === st.platform) && (!st.inf || it.influencer === st.inf)
    && (!st.orient || it.orient === st.orient) && (!st.notext || it.ocr_has_text === false) && (!st.rep || it.is_rep);
  const tile = (it, i) => {
    const on = picks.has(it.path);
    const who = IDX.inf.get(it.influencer)?.display_name || it.influencer;
    return `<li class="tile${on ? ' is-picked' : ''}">
      <button class="open" type="button" data-i="${i}" aria-label="${esc(`${it.label}, ${who}, ${it.published_at} 크게 보기`)}"><span class="frame">${imgTag(it, { lazy: i >= 48 })}</span></button>
      <div class="tile-cap"><span class="l">${esc(it.label)}</span><span class="s">${esc(who)}</span>
        <button class="pick" type="button" data-pick="${i}" aria-pressed="${on}" aria-label="${esc(`${it.label}, ${who} 담기`)}">${ic('check')}<span>${on ? '담김' : '담기'}</span></button></div></li>`;
  };
  const more = () => {
    const next = res.slice(shown, shown + CHUNK);
    $('#tiles').insertAdjacentHTML('beforeend', next.map((it, k) => tile(it, shown + k)).join(''));
    shown += next.length;
    $('#more').innerHTML = shown < res.length ? `<button class="tbtn" type="button" data-more>다음 ${Math.min(CHUNK, res.length - shown)}장 보기 (${nf(shown)} / ${nf(res.length)})</button>` : (res.length > CHUNK ? `<p class="status">${nf(res.length)}장을 모두 보였습니다.</p>` : '');
  };
  const draw = () => {
    res = items.filter(test);
    shown = 0;
    $('#tiles').innerHTML = '';
    $('#b-count').innerHTML = `${nf(res.length)}장 <span class="status">전체 ${nf(items.length)}장</span>`;
    $$('[data-orient]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.orient === st.orient)));
    if (!res.length) $('#more').innerHTML = '<div class="empty"><p>조건에 맞는 소재가 없습니다.</p><button class="tbtn" type="button" data-b-clear>필터 지우기</button></div>';
    else more();
    const q = new URLSearchParams();
    for (const k of ['product', 'platform', 'inf', 'orient']) if (st[k]) q.set(k, st[k]);
    if (st.notext) q.set('notext', '1');
    if (st.rep) q.set('rep', '1');
    history.replaceState(null, '', `${location.pathname}${q.toString() ? '?' + q : ''}`);
  };
  const copyList = () => {
    const arr = [...picks].map((x) => byPath.get(x)).filter(Boolean);
    const lines = arr.map((it) => {
      const p = IDX.post.get(it.stem);
      return `- ${it.path}\n  출처: ${it.label}${it.time != null ? ` ${mmss(it.time)}` : ''}, wiki/posts/${it.stem}, ${p?.influencer_display_name || it.influencer}, ${it.published_at}, ${it.products.join(', ')}`;
    });
    return `소재 ${arr.length}장 (소재 보드에서 담음)\n${lines.join('\n')}`;
  };
  let undo = null;
  const drawTray = () => {
    const n = picks.size;
    tray.hidden = n === 0 && !undo;
    document.body.classList.toggle('has-tray', !tray.hidden);
    $('.n', tray).innerHTML = undo && !n ? '목록을 비웠습니다' : `담은 소재 ${n}장`;
    const clr = $('[data-t-clear]', tray);
    clr.textContent = undo && !n ? '되돌리기' : '비우기';
    $('[data-t-copy]', tray).disabled = n === 0;
    $('[data-t-list]', tray).disabled = n === 0;
    $('#tray-list ul').innerHTML = [...picks].map((x) => byPath.get(x)).map((it) => `<li><span class="frame">${imgTag(it)}</span><div><div>${esc(it.label)}, ${esc(IDX.inf.get(it.influencer)?.display_name || it.influencer)}</div><div class="p">${esc(it.path)}</div></div>
      <button class="tbtn" type="button" data-unpick="${esc(it.path)}" aria-label="${esc(it.label)} 빼기">빼기</button></li>`).join('');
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
    draw();
  });
  const clear = () => { Object.assign(st, { product: '', platform: '', inf: '', orient: '', notext: false, rep: false }); ['b-product', 'b-platform', 'b-inf'].forEach((x) => { $('#' + x).value = ''; }); $('#b-notext').checked = false; $('#b-rep').checked = false; draw(); };
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.orient != null) { st.orient = t.dataset.orient; draw(); }
    else if (t.hasAttribute('data-b-clear')) clear();
    else if (t.hasAttribute('data-more')) { const first = shown; more(); $(`#tiles li:nth-child(${first + 1}) .open`)?.focus(); }
    else if (t.dataset.pick != null) toggle(res[Number(t.dataset.pick)].path);
    else if (t.dataset.unpick) toggle(t.dataset.unpick);
    else if (t.dataset.i != null && t.closest('#tiles')) {
      const list = res.map((it) => ({ ...it, ocr: it.ocr_has_text }));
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
  // 스크롤이 끝에 가까우면 다음 묶음을 붙인다(전체 화면 캡처 때는 스크롤이 없어 첫 묶음만)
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
  if (page !== 'login') { initChrome(); initSearch(); initFoot(); } else initChrome();
  ({ login: pageLogin, home: pageHome, posts: pagePosts, board: pageBoard }[page] || (() => pagePost(document.body.dataset.stem)))();
});
