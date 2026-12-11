// 시안 C "시음 노트" 공용 스크립트: 테마, 헤더·모바일 메뉴, 검색 패널, 데이터, 위키 문법 렌더, 담은 소재.
// 데이터는 ../data/*.json (build-data.mjs 스냅샷). 값이 없으면 지어내지 않고 빈 상태로 보인다.

export const ROOT = '../../../../'; // site-c → 레포 루트
export const DATA = '../data/';
export const raw = (p) => (p ? ROOT + p.split('/').map(encodeURIComponent).join('/') : '');
export const thumb = (t) => (t ? '../' + t.split('/').map(encodeURIComponent).join('/') : '');
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const nf = new Intl.NumberFormat('ko-KR');
export const num = (n) => (n == null ? '' : nf.format(n));

export const DETAIL = {
  '20260306-insta-lalajipbop-DVi-5NAEtK2': 'post-reel.html',
  '20260306-blog-jh99716-224206775746': 'post-blog.html',
};
export const FORMAT_LABEL = { 'blog-post': '블로그', carousel: '인스타 캐러셀', reel: '인스타 릴스' };
export const PLATFORM_LABEL = { blog: '네이버 블로그', insta: '인스타그램' };
export const TYPE_LABEL = { recipe: '레시피', review: '리뷰', promo: '홍보', lifestyle: '라이프스타일', gift: '선물', info: '정보' };
export const KIND_LABEL = { 'blog-image': '블로그 이미지', slide: '캐러셀 슬라이드', 'slide-video-poster': '슬라이드 영상 표지', cover: '릴스 표지', keyframe: '영상 장면', 'text-frame': '자막 프레임' };
export const ORIENT_LABEL = { landscape: '가로', portrait: '세로', square: '정사각' };

export function postHref(stem) {
  return DETAIL[stem] || `posts.html?q=${encodeURIComponent(stem)}&open=${encodeURIComponent(stem)}`;
}
export function dateLong(d) {
  if (!d) return '';
  const [y, m, dd] = d.split('-').map(Number);
  return `${y}년 ${m}월 ${dd}일`;
}
export function clock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// 카드·목록 문구: 인스타 제목은 대부분 "#협찬"이라 요약 첫 문장을 쓴다
export const cut = (t, n = 80) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
export function postLine(p) {
  const t = p.platform === 'insta' ? p.summary_first_sentence || p.topic || p.title : p.topic || p.title;
  return String(t || '').replace(/`/g, '');
}

// ---------- 데이터 ----------
const cache = {};
export function load(name) {
  if (!cache[name]) cache[name] = fetch(DATA + name).then((r) => { if (!r.ok) throw new Error(`${name} ${r.status}`); return r.json(); });
  return cache[name];
}
export async function site() {
  const s = await load('site.json');
  if (!s._idx) {
    s._idx = {
      post: Object.fromEntries(s.posts.map((p) => [p.stem, p])),
      inf: Object.fromEntries(s.influencers.map((i) => [i.slug, i])),
      prod: Object.fromEntries(s.products.map((p) => [p.slug, p])),
    };
    const names = s.products.map((p) => p.name);
    for (const p of s.products) {
      p.short = names.filter((n) => n === p.name).length > 1 ? `${p.brand} ${p.name}` : p.name;
      p.label = `${p.brand.replace(/\s*\(.*\)/, '')} ${p.name}`;
    }
    s.products.sort((a, b) => order(a.slug) - order(b.slug));
  }
  return s;
}
const PROD_ORDER = ['vassilakis-eg200', 'vassilakis-mg200', 'trofico-4drops', 'castelli-iotti-dark', 'castelli-iotti-white', 'valeri-dark', 'valeri-dark-tube'];
const order = (slug) => { const i = PROD_ORDER.indexOf(slug); return i < 0 ? 99 : i; };
export const prodShort = (s, slug) => s._idx.prod[slug]?.short || slug;

// ---------- 테마 (W12): 라이트·다크·시스템, <html data-theme>, localStorage ----------
const THEME_KEY = 'vp-theme';
export function getTheme() { try { return localStorage.getItem(THEME_KEY) || 'system'; } catch { return 'system'; } }
export function setTheme(t) {
  try { t === 'system' ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, t); } catch {}
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  for (const b of $$('[data-theme-set]')) b.setAttribute('aria-pressed', String(b.dataset.themeSet === t));
}

// ---------- 헤더 ----------
function initHeader() {
  const cur = getTheme();
  for (const b of $$('[data-theme-set]')) {
    b.setAttribute('aria-pressed', String(b.dataset.themeSet === cur));
    b.addEventListener('click', () => setTheme(b.dataset.themeSet));
  }
  for (const b of $$('[data-logout]')) b.addEventListener('click', () => {
    try { localStorage.removeItem('vp-c-auth'); sessionStorage.removeItem('vp-c-auth'); } catch {}
    location.href = 'login.html';
  });
  const menuBtn = $('#menu-btn');
  const menu = $('#menu');
  if (menuBtn && menu) {
    const close = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); document.body.classList.remove('menu-open'); };
    menuBtn.addEventListener('click', () => {
      const open = menu.hidden;
      menu.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('menu-open', open);
      if (open) $('a, button', menu)?.focus();
    });
    menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); menuBtn.focus(); } });
    matchMedia('(min-width: 60.01rem)').addEventListener('change', (m) => { if (m.matches) close(); });
  }
  initSearch();
}

// ---------- 검색 패널 (⌘K, /) ----------
function initSearch() {
  const dlg = $('#search');
  if (!dlg) return;
  const input = $('#search-q', dlg);
  const out = $('#search-out', dlg);
  let active = -1;
  const open = () => { if (!dlg.open) { dlg.showModal(); input.select(); run(); } };
  for (const b of $$('[data-search-open]')) b.addEventListener('click', open);
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey)) { e.preventDefault(); open(); }
  });
  $('#search-close', dlg)?.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  input.addEventListener('input', () => { active = -1; run(); });
  input.addEventListener('keydown', (e) => {
    const items = $$('a', out);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((a, i) => a.classList.toggle('is-active', i === active));
      items[active].scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', items[active].id);
    } else if (e.key === 'Enter' && active >= 0 && items[active]) {
      e.preventDefault(); items[active].click();
    }
  });
  async function run() {
    const s = await site();
    const q = input.value.trim().toLowerCase();
    if (!q) { out.innerHTML = '<p class="s-empty">제목, 요약, 인플루언서, 제품 이름으로 찾습니다.</p>'; input.removeAttribute('aria-activedescendant'); return; }
    const hit = (...xs) => xs.some((x) => String(x ?? '').toLowerCase().includes(q));
    const posts = s.posts.filter((p) => hit(p.title, p.topic, p.summary, p.handle, p.influencer_display_name, p.stem, ...(p.tags || []))).slice(0, 8);
    const infs = s.influencers.filter((i) => hit(i.slug, i.display_name, i.handles?.blog, i.handles?.insta)).slice(0, 5);
    const prods = s.products.filter((p) => hit(p.name, p.brand, p.slug, ...(p.aliases || []))).slice(0, 5);
    let n = 0;
    const group = (title, rows) => rows.length ? `<section><div class="hrow"><h3>${title}</h3><span class="n">${rows.length}건</span></div><ul>${rows.join('')}</ul></section>` : '';
    const html = [
      group('게시물', posts.map((p) => `<li><a id="sr-${n++}" href="${postHref(p.stem)}"><span class="s-t">${esc(postLine(p))}</span><span class="s-m">${esc(p.published_at)}</span><span class="s-m">${esc(p.influencer_display_name || p.handle)}</span><span class="s-m">${FORMAT_LABEL[p.format]}</span></a></li>`)),
      group('인플루언서', infs.map((i) => `<li><a id="sr-${n++}" href="posts.html?influencer=${encodeURIComponent(i.slug)}"><span class="s-t">${esc(i.display_name)}</span><span class="s-m">${esc(i.slug)}</span><span class="s-m">게시물 ${i.posts.length}건</span></a></li>`)),
      group('제품', prods.map((p) => `<li><a id="sr-${n++}" href="posts.html?product=${p.slug}"><span class="s-t">${esc(p.label)}</span><span class="s-m">${esc(p.category)}</span><span class="s-m">게시물 ${s.posts.filter((x) => x.products.includes(p.slug)).length}건</span></a></li>`)),
    ].join('');
    out.innerHTML = html || `<p class="s-empty">"${esc(input.value)}"에 맞는 결과가 없습니다. <a href="posts.html">게시물 목록</a>에서 필터로 찾아보세요.</p>`;
  }
}

// ---------- 복사 (토스트 없이 버튼 자리에서 "복사됨") ----------
export async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove();
  }
  if (btn) {
    const label = btn.querySelector('.lbl') || btn;
    const was = btn.dataset.label || label.textContent;
    btn.dataset.label = was;
    label.textContent = '복사됨';
    btn.classList.add('is-done');
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { label.textContent = was; btn.classList.remove('is-done'); }, 1800);
  }
}

// ---------- 담은 소재 (보드·블로그 갤러리 공용, localStorage) ----------
const BASKET = 'vp-c-basket';
export const basket = {
  all() { try { return JSON.parse(localStorage.getItem(BASKET) || '[]'); } catch { return []; } },
  has(path) { return this.all().some((x) => x.path === path); },
  save(list) { try { localStorage.setItem(BASKET, JSON.stringify(list)); } catch {} dispatchEvent(new CustomEvent('basket')); },
  toggle(item, on) {
    const list = this.all().filter((x) => x.path !== item.path);
    const want = on ?? !this.has(item.path);
    if (want) list.push(item);
    this.save(list);
    return want;
  },
  clear() { this.save([]); },
};
export function basketItem(it, p) {
  return {
    path: it.path, label: it.label, kind: it.kind, stem: it.stem, time: it.time ?? null,
    influencer: p?.influencer || it.influencer, handle: p?.handle || null,
    published_at: it.published_at || p?.published_at, disclosure: p ? p.disclosure : null,
    thumb: it.thumb, w: it.w, h: it.h,
  };
}
export function basketMarkdown(list, basis) {
  const head = `소재 보드에서 고른 사진 ${list.length}장 (위키 기준일 ${basis?.generated_at?.slice(0, 10) || ''})\n\n| 파일 | 위치 | 게시물 | 인플루언서 | 게시일 | 협찬 표기 |\n|---|---|---|---|---|---|\n`;
  return head + list.map((x) => {
    const where = x.time != null && x.kind !== 'blog-image' && x.kind !== 'slide' ? `${x.label}, ${clock(x.time)}` : x.label;
    const disc = x.disclosure == null ? '' : x.disclosure ? '있음' : '없음';
    return `| ${x.path} | ${where} | [[wiki/posts/${x.stem}]] | ${x.handle || x.influencer || ''} | ${x.published_at || ''} | ${disc} |`;
  }).join('\n');
}

// ---------- 위키 문법 렌더 (detail JSON의 body_md, 제품 gaps md) ----------
// ctx: { s (site), stem, links: Map(target→resolved), mentions: 'blog'|'reel'|null, onImg, onScene }
export function inline(text, ctx = {}, opt = {}) {
  const parts = [];
  const re = /(!?)\[\[([^\]]+?)\]\]/g;
  let last = 0; let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(plain(text.slice(last, m.index), ctx, opt));
    parts.push(wikilink(m[2], !!m[1], ctx));
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(plain(text.slice(last), ctx, opt));
  return parts.join('');
}
function plain(t, ctx, opt) {
  let h = esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[\^(\d+)\]/g, '<sup class="fn">$1</sup>');
  if (opt.noMentions || !ctx.mentions) return h;
  if (ctx.mentions === 'blog') {
    h = h.replace(/동영상 01 장면 (\d+)/g, (all, n) => sceneBtn(all, n));
    h = h.replace(/이미지 (\d{3}(?:[~·]\d{3})*)/g, (all, nums) => '이미지 ' + nums.replace(/(\d{3})(?:~(\d{3}))?/g, (m, a, z) => (z ? `${imgBtn(a, `${a}~${z}`)}~${imgBtn(z, '')}` : imgBtn(a, ''))));
  } else if (ctx.mentions === 'reel') {
    h = h.replace(/장면 (\d+)(?=[,\s)~·]|$)/g, (all, n) => sceneBtn(all, n));
  }
  return h;
}
let mentionSeq = 0;
function imgBtn(n, range) {
  return `<button type="button" class="ref ref-img" data-img="${n}"${range ? ` data-range="${range}"` : ''} id="m-${++mentionSeq}">${n}</button>`;
}
function sceneBtn(label, n) {
  return `<button type="button" class="ref ref-scene" data-scene="${n}">${label}</button>`;
}
function wikilink(body, embed, ctx) {
  const [targetRaw, aliasRaw] = body.split(/\\?\|/);
  const target = targetRaw.trim();
  const alias = aliasRaw?.trim();
  const s = ctx.s;
  if (target.startsWith('references/')) {
    const mm = target.match(/^references\/(?:.*\/)?([^/#]+?)(?:\.pdf)?(?:#page=(\d+))?$/);
    const name = mm ? mm[1] : target;
    return `<span class="refdoc" title="회사 자료(사이트에 싣지 않음)">${esc(mm && mm[2] ? `${name} p.${mm[2]}` : alias || name)}</span>`;
  }
  let m;
  if ((m = target.match(/^wiki\/products\/(.+)$/))) {
    const p = s?._idx.prod[m[1]];
    return `<a class="wl" href="posts.html?product=${encodeURIComponent(m[1])}" data-site="/products/${esc(m[1])}/">${esc(alias || p?.label || m[1])}</a>`;
  }
  if ((m = target.match(/^wiki\/influencers\/(.+)$/))) {
    const i = s?._idx.inf[m[1]];
    return `<a class="wl" href="posts.html?influencer=${encodeURIComponent(m[1])}" data-site="/influencers/${esc(m[1])}/">${esc(alias || i?.display_name || m[1])}</a>`;
  }
  if ((m = target.match(/^wiki\/posts\/(.+)$/))) {
    const p = s?._idx.post[m[1]];
    return `<a class="wl" href="${postHref(m[1])}" data-site="/posts/${esc(m[1])}/">${esc(alias || p?.alias || m[1])}</a>`;
  }
  if ((m = target.match(/^wiki\/(overviews|company)\/(.+)$/))) {
    return `<span class="wl-off" title="/${m[1]}/${esc(m[2])}/ (시안에 없는 화면)">${esc(alias || m[2])}</span>`;
  }
  const r = ctx.links?.get(target);
  if (r?.kind === 'clip') {
    return `<button type="button" class="ref ref-clip" data-start="${r.start}" data-end="${r.end}" data-video="${esc(r.video)}">${esc(alias || `장면 ${r.scene}`)}</button>`;
  }
  if (r?.kind === 'raw-image' || /\.(jpe?g|png|webp|gif)$/i.test(target)) {
    const n = target.match(/images\/(\d{3})\.\w+$/)?.[1];
    const label = alias || target.split('/').pop();
    if (embed) return `<img class="emb" src="${thumb(r?.thumb) || raw(target)}" alt="" width="${r?.w || 4}" height="${r?.h || 5}" data-path="${esc(target)}">`;
    return `<button type="button" class="ref ref-file" data-path="${esc(target)}"${n ? ` data-img="${n}"` : ''}>${esc(label)}</button>`;
  }
  return `<span class="wl-off">${esc(alias || target)}</span>`;
}

// 블록 단위 마크다운. 위키 본문에 쓰이는 것만: 절 제목, 문단, 굵게, 인용, 목록(중첩), 표, 임베드
export function renderMd(md, ctx = {}) {
  const lines = md.replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  const isTable = (k) => /^\s*\|/.test(lines[k] || '') && /^\s*\|[\s:|-]+\|\s*$/.test(lines[k + 1] || '');
  while (i < lines.length) {
    const L = lines[i];
    if (!L.trim()) { i++; continue; }
    let m;
    if ((m = L.match(/^(#{2,4})\s+(.*)$/))) {
      const lvl = m[1].length; const text = m[2].trim();
      const id = ctx.slug ? ctx.slug(text) : '';
      out.push(`<h${lvl}${id ? ` id="${id}"` : ''}>${inline(text, ctx, { noMentions: lvl === 2 })}</h${lvl}>`);
      i++; continue;
    }
    if (isTable(i)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      out.push(table(rows, ctx)); continue;
    }
    if (/^>/.test(L)) {
      const q = [];
      while (i < lines.length && /^>/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.push(quote(q, ctx)); continue;
    }
    if (/^(\s*)([-*]|\d+\.)\s+/.test(L)) {
      const block = [];
      while (i < lines.length && (/^(\s*)([-*]|\d+\.)\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i])) || (!lines[i].trim() && /^\s{2,}\S/.test(lines[i + 1] || '')))) block.push(lines[i++]);
      out.push(list(block, ctx)); continue;
    }
    if (/^!\[\[/.test(L)) {
      const imgs = [];
      while (i < lines.length && /^!\[\[/.test(lines[i])) imgs.push(lines[i++]);
      out.push(`<div class="emb-strip">${imgs.map((x) => inline(x, ctx)).join('')}</div>`); continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,4}\s|>|!\[\[|\s*([-*]|\d+\.)\s)/.test(lines[i]) && !isTable(i)) para.push(lines[i++]);
    if (para.length) out.push(`<p>${inline(para.join(' '), ctx)}</p>`);
    else i++;
  }
  return out.join('\n');
}
function splitRow(r) {
  return r.trim().replace(/^\|/, '').replace(/\|$/, '').replace(/\\\|/g, '\u0000').split('|').map((c) => c.replace(/\u0000/g, '\\|').trim());
}
function table(rows, ctx) {
  const head = splitRow(rows[0]);
  const body = rows.slice(2).map(splitRow);
  const sceneCol = head[0] === '장면' && ctx.mentions === 'reel';
  const numCol = head.map((h, k) => body.every((r) => /^[\d,.\s~]*$/.test(r[k] || '')) && body.some((r) => r[k]));
  return `<div class="tbl-wrap"><table class="ledger md"><thead><tr>${head.map((h, k) => `<th scope="col"${numCol[k] ? ' class="num"' : ''}>${inline(h, ctx, { noMentions: true })}</th>`).join('')}</tr></thead><tbody>${
    body.map((r) => `<tr>${r.map((c, k) => {
      if (k === 0 && sceneCol && /^\d+$/.test(c)) return `<td class="num"><button type="button" class="ref ref-scene" data-scene="${c}">${c}</button></td>`;
      return `<td${numCol[k] ? ' class="num"' : ''} data-h="${esc(head[k])}">${inline(c, ctx)}</td>`;
    }).join('')}</tr>`).join('')
  }</tbody></table></div>`;
}
function quote(q, ctx) {
  const text = q.join('\n');
  // 마지막 줄 끝의 "(위치)"를 인용 본문과 나눈다
  const m = text.match(/^([\s\S]*")\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*$/);
  const body = m ? m[1] : text;
  const loc = m ? m[2] : '';
  const copy = ctx.stem ? `${body} (${loc || '위치 없음'}, [[wiki/posts/${ctx.stem}]])` : body;
  return `<figure class="q"><blockquote>${esc(body).replace(/\n/g, '<br>')}</blockquote>${
    loc ? `<figcaption class="q-loc">${inline(loc, ctx)}</figcaption>` : ''}${
    ctx.stem ? `<button type="button" class="btn-copy" data-copy="${esc(copy)}" aria-label="인용 복사: 원문, 위치, stem"><span class="ico i-copy" aria-hidden="true"></span><span class="lbl">복사</span></button>` : ''}</figure>`;
}
function list(block, ctx) {
  const ordered = /^\s*\d+\./.test(block[0]);
  const items = [];
  for (const line of block) {
    if (/^([-*]|\d+\.)\s+/.test(line)) items.push([line.replace(/^([-*]|\d+\.)\s+/, '')]);
    else if (items.length) items[items.length - 1].push(line.replace(/^\s{2,3}/, ''));
  }
  return `<${ordered ? 'ol' : 'ul'}>${items.map(([first, ...rest]) => {
    const sub = rest.join('\n').trim();
    return `<li>${inline(first, ctx)}${sub ? renderMd(rest.join('\n'), ctx) : ''}</li>`;
  }).join('')}</${ordered ? 'ol' : 'ul'}>`;
}

// 인용 복사 버튼 위임
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (b) copyText(b.dataset.copy, b);
});

initHeader();
