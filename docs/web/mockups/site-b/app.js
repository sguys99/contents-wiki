/* 시안 B 셀러: 공용 스크립트. 데이터는 ../data/*.json(7-1 스냅샷)만 쓴다.
 * 경로: 레포 루트 기준 path → ROOT + path, 시안 기준 thumb → MOCK + thumb */
'use strict';

const ROOT = '../../../../';
const MOCK = '../';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => (n == null ? '' : Number(n).toLocaleString('ko-KR'));
const KO_TYPE = { recipe: '레시피', review: '후기', promo: '홍보', lifestyle: '일상', gift: '선물', info: '정보' };
const KO_FMT = { 'blog-post': '블로그 글', carousel: '인스타 캐러셀', reel: '인스타 릴스' };
const KO_PLAT = { blog: '네이버 블로그', insta: '인스타그램' };
const KO_KIND = { 'blog-image': '블로그 이미지', slide: '캐러셀 슬라이드', 'slide-video-poster': '슬라이드 영상 표지', cover: '릴스 표지', keyframe: '영상 장면', 'text-frame': '자막 프레임' };
const KO_ORIENT = { landscape: '가로', portrait: '세로', square: '정사각' };
const BUILT = {
  '20260306-insta-lalajipbop-DVi-5NAEtK2': 'post-reel.html',
  '20260306-blog-jh99716-224206775746': 'post-blog.html',
};
const postHref = (stem) => BUILT[stem] || `posts.html?q=${encodeURIComponent(stem)}&view=table`;
const thumbOf = (o) => (o && o.thumb ? MOCK + o.thumb : o ? ROOT + o.path : '');
const fullOf = (o) => ROOT + o.path;
const dateKo = (d) => { if (!d) return ''; const [y, m, dd] = d.split('-').map(Number); return `${y}년 ${m}월 ${dd}일`; };
const timeFmt = (t) => { const s = Math.floor(t); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const brandShort = (b) => String(b || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const clip = (t, n) => { const a = Array.from(String(t || '')); return a.length > n ? a.slice(0, n - 1).join('').trimEnd() + '…' : a.join(''); };
const pLabel = (p) => (p ? `${brandShort(p.brand)} ${p.name}` : '');

let SITE = null;
async function loadSite() {
  if (SITE) return SITE;
  const r = await fetch(MOCK + 'data/site.json');
  if (!r.ok) throw new Error('site.json ' + r.status);
  SITE = await r.json();
  SITE.productMap = Object.fromEntries(SITE.products.map((p) => [p.slug, p]));
  SITE.postMap = Object.fromEntries(SITE.posts.map((p) => [p.stem, p]));
  SITE.infMap = Object.fromEntries(SITE.influencers.map((i) => [i.slug, i]));
  SITE.ordered = SITE.posts.slice().sort((a, b) => (a.published_at < b.published_at ? -1 : a.published_at > b.published_at ? 1 : a.stem < b.stem ? -1 : 1));
  return SITE;
}
const cardTitle = (p) => {
  const t = String(p.topic || p.title || '').trim();
  const weak = !t || /^#?\s*(협찬|제품제공)$/.test(t) || t.replace(/[\p{Emoji_Presentation}\s]/gu, '').length < 2;
  return (weak ? p.summary_first_sentence : t).replace(/`/g, '');
};

/* 복사: 버튼 자리에서 "복사됨"으로 바뀐다(토스트 없음) */
async function copyText(text, btn) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove();
  }
  if (!btn) return ok;
  const label = btn.querySelector('.lbl-t') || btn;
  const before = label.textContent;
  label.textContent = ok ? '복사됨' : '복사 안 됨';
  btn.toggleAttribute('data-done', ok);
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { label.textContent = before; btn.removeAttribute('data-done'); }, 1800);
  return ok;
}

/* 사진 실패: 틀 안에 한 줄 */
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t && t.tagName === 'IMG') { const n = t.closest('.niche'); if (n) n.classList.add('is-broken'); }
}, true);

/* ── 테마(W12): 라이트·다크·시스템, localStorage ───────────────── */
function applyTheme(t) {
  const html = document.documentElement;
  if (t === 'light' || t === 'dark') html.setAttribute('data-theme', t); else html.removeAttribute('data-theme');
  try { localStorage.setItem('vpb-theme', t); } catch {}
  $$('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === t)));
}
function initTheme() {
  let t = document.documentElement.getAttribute('data-theme') || 'system';
  try { t = localStorage.getItem('vpb-theme') || t; } catch {}
  $$('[data-theme-set]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.themeSet === t));
    b.addEventListener('click', () => applyTheme(b.dataset.themeSet));
  });
}

/* ── 로그아웃·모바일 메뉴 ──────────────────────────────────────── */
function initChrome() {
  $$('[data-logout]').forEach((b) => b.addEventListener('click', () => {
    try { localStorage.removeItem('vpb-session'); sessionStorage.removeItem('vpb-session'); } catch {}
    location.href = 'login.html';
  }));
  const menuBtn = $('.menubtn');
  const sheet = $('#mobile-menu');
  if (menuBtn && sheet) {
    const close = () => { sheet.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); document.body.style.overflow = ''; menuBtn.focus(); };
    menuBtn.addEventListener('click', () => {
      sheet.hidden = false; menuBtn.setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden';
      const f = sheet.querySelector('a, button'); if (f) f.focus();
    });
    sheet.querySelector('[data-close-menu]')?.addEventListener('click', close);
    sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
}

/* ── 기준일(푸터) ─────────────────────────────────────────────── */
function fillBasis(s) {
  $$('[data-basis]').forEach((el) => {
    const b = s.basis;
    el.innerHTML = `위키 기준 빌드 <time datetime="${esc(b.generated_at)}">${esc(b.generated_at.slice(0, 10))}</time>, 최신 게시일 <time>${esc(b.latest_published_at)}</time>, 원본 커밋 <span class="mono">${esc(b.source_commit.slice(0, 7))}</span>`;
  });
}

/* ── 검색(⌘K, /): site.json 제목·주제·요약·태그 부분 문자열 ─────── */
function initSearch() {
  const dlg = $('#search');
  if (!dlg) return;
  const input = $('#search-q', dlg);
  const res = $('.search__res', dlg);
  let active = -1;
  const open = async () => {
    if (!dlg.open) dlg.showModal();
    input.focus(); input.select();
    try { await loadSite(); run(); } catch { res.innerHTML = '<p class="none">검색 색인을 불러오지 못했습니다. 다시 열어 주세요.</p>'; }
  };
  $$('[data-open-search]').forEach((b) => b.addEventListener('click', open));
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !dlg.open)) { e.preventDefault(); open(); }
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  $('[data-close-search]', dlg)?.addEventListener('click', () => dlg.close());
  const mark = (text, terms) => {
    let h = esc(text);
    const t = terms[0]; if (!t) return h;
    const i = h.toLowerCase().indexOf(esc(t).toLowerCase());
    if (i < 0) return h;
    return h.slice(0, i) + '<mark>' + h.slice(i, i + esc(t).length) + '</mark>' + h.slice(i + esc(t).length);
  };
  function run() {
    const s = SITE; if (!s) return;
    const q = input.value.trim().toLowerCase();
    active = -1;
    if (!q) { res.innerHTML = `<p class="none">게시물 ${num(s.counts.posts)}건, 제품 ${num(s.counts.products)}개, 인플루언서 ${num(s.counts.influencers)}명에서 찾습니다. 제목, 요약, 태그, 핸들, stem을 봅니다.</p>`; return; }
    const terms = q.split(/\s+/);
    const hit = (hay) => terms.every((t) => hay.includes(t));
    const posts = s.posts.filter((p) => hit([p.title, p.topic, p.summary, p.dish, p.handle, p.influencer_display_name, p.stem, (p.tags || []).join(' ')].join(' ').toLowerCase()));
    const prods = s.products.filter((p) => hit([p.brand, p.name, p.category, p.slug, (p.aliases || []).join(' ')].join(' ').toLowerCase()));
    const infs = s.influencers.filter((i) => hit([i.slug, i.display_name, i.handles && i.handles.blog, i.handles && i.handles.insta].join(' ').toLowerCase()));
    if (!posts.length && !prods.length && !infs.length) { res.innerHTML = `<p class="none">"${esc(input.value.trim())}"에 맞는 항목이 없습니다. 다른 낱말로 찾아 보세요.</p>`; return; }
    const block = (title, list, fn) => list.length ? `<section><h2>${title} ${num(list.length)}</h2><ul>${list.slice(0, 8).map(fn).join('')}</ul></section>` : '';
    res.innerHTML =
      block('게시물', posts, (p) => `<li><a href="${postHref(p.stem)}"><span>${mark(cardTitle(p), terms)}</span><span class="sub">${esc(p.influencer_display_name || p.handle)}, ${esc(p.published_at)}, ${esc(KO_FMT[p.format] || p.format)}</span></a></li>`) +
      block('제품', prods, (p) => `<li><a href="posts.html?product=${esc(p.slug)}"><span>${mark(pLabel(p), terms)}</span><span class="sub">${esc(p.category)}, 게시물 ${num((p.posts || []).length)}건</span></a></li>`) +
      block('인플루언서', infs, (i) => `<li><a href="posts.html?inf=${esc(i.slug)}"><span>${mark(i.display_name || i.slug, terms)}</span><span class="sub">${esc(i.slug)}, 게시물 ${num(i.posts.length)}건</span></a></li>`) +
      (posts.length > 8 ? `<p><a href="posts.html?q=${encodeURIComponent(input.value.trim())}">게시물 ${num(posts.length)}건 모두 목록에서 보기</a></p>` : '');
  }
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    const links = $$('a', res);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!links.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
      links.forEach((a, i) => a.classList.toggle('is-active', i === active));
      links[active].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && links[active]) location.href = links[active].href;
      else if (input.value.trim()) location.href = `posts.html?q=${encodeURIComponent(input.value.trim())}`;
    }
  });
}

/* ── 위키 문법 → HTML (시안용 최소 변환기) ────────────────────── */
function wikilink(m, ctx) {
  const embed = m.startsWith('!');
  const inner = m.replace(/^!?\[\[/, '').replace(/\]\]$/, '');
  const [target, alias] = inner.split(/\\?\|/);
  const s = ctx.site;
  if (target.startsWith('wiki/products/')) {
    const slug = target.split('/').pop();
    return `<a href="posts.html?product=${esc(slug)}" title="사이트 경로 /products/${esc(slug)}/">${esc(alias || pLabel(s.productMap[slug]) || slug)}</a>`;
  }
  if (target.startsWith('wiki/posts/')) {
    const stem = target.split('/').pop(); const p = s.postMap[stem];
    return `<a href="${postHref(stem)}" title="${esc(stem)}">${esc(alias || (p ? p.handle : stem))}</a>`;
  }
  if (target.startsWith('wiki/influencers/')) {
    const slug = target.split('/').pop(); const inf = s.infMap[slug];
    return `<a href="posts.html?inf=${esc(slug)}" title="사이트 경로 /influencers/${esc(slug)}/">${esc(alias || (inf ? inf.display_name : slug))}</a>`;
  }
  if (target.startsWith('references/')) {
    const mm = target.match(/^references\/(?:.*\/)?([^/#]+?)(?:\.pdf)?(?:#page=(\d+))?$/);
    return `<span>${esc(mm ? mm[1] : target)}${mm && mm[2] ? ` p.${mm[2]}` : ''}</span>`;
  }
  if (target.startsWith('raw/')) {
    const r = ctx.links[target];
    if (/\.mp4$/i.test(target) && r && r.kind === 'clip') {
      return `<a class="ref" href="#player" data-seek="${r.start}" data-scene="${r.scene}">${esc(alias || '클립 ' + r.scene)}</a>`;
    }
    const mImg = target.match(/\/images\/(\d{3})\.\w+$/);
    if (!embed && mImg && ctx.imgRefs) return `<a class="ref" href="#img-${mImg[1]}" data-img="${mImg[1]}">${esc(alias || '이미지 ' + mImg[1])}</a>`;
    if (!embed) return `<a class="ref" href="${esc(ROOT + target)}" data-open="${esc(target)}">${esc(alias || target.split('/').pop())}</a>`;
    return '';
  }
  return `<span>${esc(alias || target.split('/').pop())}</span>`;
}

function inline(src, ctx) {
  const ph = [];
  const hold = (h) => `\u0001${ph.push(h) - 1}\u0002`;
  let s = src.replace(/!?\[\[[^\]]+?\]\]/g, (m) => hold(wikilink(m, ctx)));
  s = s.replace(/`([^`]+)`/g, (m, c) => hold(`<code>${esc(c)}</code>`));
  s = esc(s);
  s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[\^(\d+)\]/g, '<sup>$1</sup>');
  if (ctx.imgRefs) s = s.replace(/이미지 (\d{3}(?:[~·]\d{3})*)/g, (m, nums) => '이미지 ' + nums.replace(/\d{3}/g, (n) => `<a class="ref" href="#img-${n}" data-img="${n}">${n}</a>`));
  if (ctx.sceneRefs) s = s.replace(/장면 (\d{1,2})(?![\d개])/g, (m, n) => `<a class="ref" href="#player" data-scene="${n}">장면 ${n}</a>`);
  return s.replace(/\u0001(\d+)\u0002/g, (m, k) => ph[Number(k)]);
}

function renderMd(md, ctx) {
  const lines = md.replace(/\r/g, '').split('\n');
  const blank = (l) => /^\s*$/.test(l);
  const ind = (l) => l.match(/^\s*/)[0].length;
  const out = [];
  let i = 0;
  const startRe = /^(#{2,4}\s|\s*\||>|!\[\[|\s*([-*]|\d+\.)\s)/;
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (blank(l)) { i += 1; continue; }
    if ((m = l.match(/^(#{2,4})\s+(.*)$/))) {
      const lv = m[1].length; ctx.h = (ctx.h || 0) + 1;
      out.push(`<h${lv} id="s-${ctx.h}">${inline(m[2], ctx)}</h${lv}>`); i += 1; continue;
    }
    if (/^\s*\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      out.push(`<div class="tbl"><table><thead><tr>${head.map((h) => `<th scope="col">${inline(h, ctx)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c, ctx)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^>/.test(l)) {
      const q = []; while (i < lines.length && /^>/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      const raw = q.join('\n');
      out.push(`<div class="quote"><blockquote>${inline(raw, ctx)}</blockquote><button type="button" class="copy" data-quote="${esc(raw)}"><span class="i i-copy" aria-hidden="true"></span><span class="lbl-t">복사</span></button></div>`);
      continue;
    }
    if (/^!\[\[/.test(l)) {
      const figs = []; while (i < lines.length && /^!\[\[/.test(lines[i])) figs.push(lines[i++].trim());
      out.push(`<div class="figs">${figs.map((f) => {
        const target = f.replace(/^!\[\[/, '').replace(/\]\]$/, '').split(/\\?\|/)[0];
        const r = (ctx.media && ctx.media[target]) || ctx.links[target] || {};
        const label = ctx.labelOf ? ctx.labelOf(target) : target.split('/').pop();
        const ratio = r.w && r.h ? `${r.w} / ${r.h}` : '4 / 5';
        return `<figure><a class="pic ref-plain" href="${esc(ROOT + target)}" data-open="${esc(target)}" aria-label="${esc(label)} 크게 보기"><div class="niche" style="aspect-ratio:${ratio}"><img src="${esc(r.thumb ? MOCK + r.thumb : ROOT + target)}" alt="${esc(label)}" decoding="async"></div></a><figcaption class="src">${esc(label)}</figcaption></figure>`;
      }).join('')}</div>`);
      continue;
    }
    if ((m = l.match(/^(\s*)([-*]|\d+\.)\s+/))) {
      const ordered = /\d/.test(m[2]); const base = m[1].length; const items = []; let cur = null;
      while (i < lines.length) {
        const x = lines[i]; const mm = x.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if (mm && mm[1].length === base && /\d/.test(mm[2]) === ordered) { cur = [mm[3]]; items.push(cur); i += 1; continue; }
        if (blank(x)) {
          let j = i; while (j < lines.length && blank(lines[j])) j += 1;
          if (cur && j < lines.length && ind(lines[j]) > base) { cur.push(''); i += 1; continue; }
          break;
        }
        if (cur && ind(x) > base) { cur.push(x.slice(Math.min(ind(x), base + 2))); i += 1; continue; }
        break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((it) => {
        const first = inline(it[0], ctx);
        const rest = it.slice(1).join('\n');
        return `<li>${first}${rest.trim() ? renderMd(rest, ctx) : ''}</li>`;
      }).join('')}</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && !blank(lines[i]) && (para.length === 0 || !startRe.test(lines[i]))) para.push(lines[i++]);
    out.push(`<p>${para.map((x) => inline(x, ctx)).join('<br>')}</p>`);
  }
  return out.join('\n');
}

/* ── 공통 조각 ────────────────────────────────────────────────── */
function postTile(p, { facts = true, eager = false, likes = false } = {}) {
  const im = p.rep_images && p.rep_images[0];
  return `<li class="post-tile">
    <a class="plain" href="${postHref(p.stem)}">
      <div class="niche" data-ratio="portrait">${im ? `<img src="${esc(thumbOf(im))}" alt="" ${eager ? '' : 'loading="lazy"'} decoding="async">` : ''}</div>
    </a>
    <a class="plain" href="${postHref(p.stem)}" title="${esc(cardTitle(p))}"><span class="t">${esc(clip(cardTitle(p), 44))}</span></a>
    ${facts ? `<dl class="meta">
      <div><dt class="vh">게시일</dt><dd><time datetime="${esc(p.published_at)}">${esc(p.published_at)}</time></dd></div>
      <div><dt class="vh">형식</dt><dd>${esc((KO_FMT[p.format] || p.format).replace('인스타 ', ''))}</dd></div>
      <div><dt class="vh">계정</dt><dd>${esc(p.handle)}</dd></div>
      ${likes ? `<div><dt class="vh">좋아요</dt><dd>좋아요 <span class="num">${num(p.metrics.likes)}</span></dd></div>` : ''}
    </dl>` : ''}
  </li>`;
}
const selectHTML = (id, label, opts, val) => `<label class="field" for="${id}"><span>${label}</span><span class="select"><select id="${id}" name="${id}">${opts.map(([v, t, dis]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(t)}</option>`).join('')}</select><span class="i i-down" aria-hidden="true"></span></span></label>`;

/* ── 로그인 ───────────────────────────────────────────────────── */
function pageLogin() {
  const form = $('#login-form');
  const msg = $('#login-msg');
  const wait = $('#login-wait');
  const id = $('#login-id'); const pw = $('#login-pw'); const remember = $('#login-remember'); const btn = $('#login-submit');
  const MAX = 5; const LOCK = 30;
  const get = (k, d) => { try { return Number(sessionStorage.getItem(k) || d); } catch { return d; } };
  const set = (k, v) => { try { sessionStorage.setItem(k, String(v)); } catch {} };
  let timer = null;
  const lockUI = (on) => { [id, pw, remember, btn].forEach((el) => { el.disabled = on; }); };
  function tick() {
    const left = Math.ceil((get('vpb-lock', 0) - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(timer); timer = null; lockUI(false); wait.textContent = '';
      msg.dataset.kind = ''; msg.textContent = '다시 시도할 수 있습니다.'; id.focus(); return;
    }
    wait.textContent = `남은 시간 ${left}초`;
  }
  function startLock() {
    lockUI(true); msg.dataset.kind = 'wait'; msg.textContent = '5번 틀려 잠갔습니다. 30초 뒤에 다시 시도할 수 있습니다.';
    tick(); timer = setInterval(tick, 1000);
  }
  const params = new URLSearchParams(location.search);
  if (params.get('state') === 'locked') { set('vpb-lock', Date.now() + LOCK * 1000); }
  if (params.get('state') === 'error') {
    msg.textContent = '아이디 또는 비밀번호가 맞지 않습니다. 4번 더 틀리면 30초 동안 잠깁니다.';
    id.value = 'admin'; [id, pw].forEach((el) => el.setAttribute('aria-invalid', 'true'));
  }
  if (get('vpb-lock', 0) > Date.now()) startLock();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (get('vpb-lock', 0) > Date.now()) return;
    if (id.value.trim() === 'admin' && pw.value === 'vanaplace') {
      set('vpb-fails', 0);
      const sess = JSON.stringify({ user: 'admin', exp: Date.now() + 7 * 864e5 });
      try { if (remember.checked) localStorage.setItem('vpb-session', sess); else sessionStorage.setItem('vpb-session', sess); } catch {}
      const back = params.get('next');
      location.href = back && /^[a-z-]+\.html/.test(back) ? back : 'home.html';
      return;
    }
    const fails = get('vpb-fails', 0) + 1;
    [id, pw].forEach((el) => el.setAttribute('aria-invalid', 'true'));
    if (fails >= MAX) { set('vpb-fails', 0); set('vpb-lock', Date.now() + LOCK * 1000); startLock(); return; }
    set('vpb-fails', fails);
    msg.dataset.kind = '';
    msg.textContent = `아이디 또는 비밀번호가 맞지 않습니다. ${MAX - fails}번 더 틀리면 30초 동안 잠깁니다.`;
    pw.value = ''; pw.focus();
  });
  [id, pw].forEach((el) => el.addEventListener('input', () => el.removeAttribute('aria-invalid')));
}

/* ── 홈 ───────────────────────────────────────────────────────── */
async function pageHome() {
  const s = await loadSite();
  const b = s.basis;
  const blogN = s.posts.filter((p) => p.platform === 'blog').length;
  $('#intro-lede').textContent = `인플루언서 ${num(s.counts.influencers)}명이 쓴 협찬 게시물 ${num(s.counts.posts)}건을 원문 인용, 사진, 영상 장면과 함께 모았습니다. 네이버 블로그 ${num(blogN)}건, 인스타그램 ${num(s.counts.posts - blogN)}건입니다.`;
  $('#basis').innerHTML = `<dt>마지막 빌드</dt><dd><time>${esc(b.generated_at.slice(0, 10))}</time></dd><dt>최신 게시일</dt><dd><time>${esc(b.latest_published_at)}</time></dd><dt>최신 수집일</dt><dd><time>${esc(b.latest_collected_at)}</time></dd>`;
  $('#all-posts').textContent = `게시물 ${num(s.counts.posts)}건 보기`;
  const recent = s.ordered.slice().reverse().slice(0, 6);
  $('#recent').innerHTML = recent.map((p) => postTile(p, { eager: true })).join('');

  // 제품별 진입: 게시물 많은 순, 같은 수는 원래 순서
  const prods = s.products.slice().sort((a, b2) => (b2.posts || []).length - (a.posts || []).length);
  $('#products tbody').innerHTML = prods.map((p) => {
    const n = (p.posts || []).length; const im = p.images && p.images[0];
    const sizes = (p.sizes || []).map((z) => `${z} ${p.prices && p.prices[z] ? num(p.prices[z]) + '원' : ''}`.trim()).join(', ');
    return `<tr>
      <td class="thumb"><div class="niche" data-ratio="portrait">${im ? `<img src="${esc(thumbOf(im))}" alt="" decoding="async">` : ''}</div></td>
      <th scope="row"><span class="pname">${n ? `<a href="posts.html?product=${esc(p.slug)}">${esc(p.name)}</a>` : esc(p.name)}</span><span class="pbrand">${esc(brandShort(p.brand))}</span></th>
      <td class="hide-s">${esc(p.category)}</td>
      <td class="hide-s">${esc(sizes)}</td>
      <td class="r">${n ? `<a href="posts.html?product=${esc(p.slug)}">${num(n)}건</a>` : '0건'}</td>
      <td class="r hide-s">${num((p.selling_points || []).length)}개</td>
    </tr>`;
  }).join('');

  // 제품별 빈칸 묶음: 위키 제품 페이지 "회사 자료와 비교"의 빈칸 항목(gaps)
  const ctx = { site: s, links: {} };
  const withGaps = prods.filter((p) => p.gaps && p.gaps.md);
  $('#gaps').innerHTML = withGaps.map((p) => {
    const lines = p.gaps.md.split('\n').slice(1).filter((x) => /^\s+-\s/.test(x)).map((x) => x.replace(/^\s+-\s+/, ''));
    return `<section class="gap-col" aria-labelledby="gap-${esc(p.slug)}">
      <h3 id="gap-${esc(p.slug)}">${esc(pLabel(p))}</h3>
      <p class="sub">게시물 ${num((p.posts || []).length)}건, 회사 자료 셀링포인트 ${num((p.selling_points || []).length)}개와 비교</p>
      <ol>${lines.map((x) => {
        const k = x.indexOf(':');
        const label = k > 0 ? x.slice(0, k) : x; const rest = k > 0 ? x.slice(k + 1).trim() : '';
        return `<li><b>${inline(label, ctx)}</b><span>${inline(rest, ctx)}</span></li>`;
      }).join('')}</ol>
    </section>`;
  }).join('');
  const none = prods.filter((p) => !(p.posts || []).length);
  $('#nogap tbody').innerHTML = none.map((p) => `<tr><th scope="row"><span class="pname">${esc(pLabel(p))}</span></th><td><span class="st">게시물 없음. 회사 자료 셀링포인트 ${num((p.selling_points || []).length)}개는 아직 비교할 게시물이 없습니다.</span><br>${esc((p.selling_points || []).map((x) => x.label).join(', '))}</td></tr>`).join('');

  // 소재 보드 미리보기
  try {
    const r = await fetch(MOCK + 'data/board.json'); const bd = await r.json();
    const items = bd.items;
    const noText = items.filter((x) => x.ocr_has_text === false).length;
    const reps = items.filter((x) => x.is_rep && x.ocr_has_text === false);
    const seen = new Set(); const pick = [];
    for (const x of reps.slice().sort((a, c) => (a.published_at < c.published_at ? 1 : -1))) { if (seen.has(x.stem)) continue; seen.add(x.stem); pick.push(x); if (pick.length === 8) break; }
    $('#board-lede').textContent = `게시물 사진, 캐러셀 슬라이드, 릴스 표지와 장면 ${num(bd.count)}장. 글자가 없는 컷 ${num(noText)}장, 위키가 대표 이미지로 고른 컷 ${num(items.filter((x) => x.is_rep).length)}장입니다.`;
    $('#board-peek').innerHTML = pick.map((x) => `<li><a class="plain" href="board.html?rep=1&notext=1" aria-label="${esc(x.label)}, ${esc(x.influencer)}, 소재 보드에서 보기"><div class="niche niche--contain" data-ratio="square"><img src="${esc(thumbOf(x))}" alt="" decoding="async"></div></a></li>`).join('');
  } catch { $('#board-lede').textContent = '소재 보드 데이터를 불러오지 못했습니다.'; }
  fillBasis(s);
}

/* ── 게시물 목록 ───────────────────────────────────────────────── */
async function pagePosts() {
  const s = await loadSite();
  const P = s.posts;
  const params = new URLSearchParams(location.search);
  const multi = (k) => (params.get(k) || '').split(',').filter(Boolean);
  const st = {
    product: multi('product'), fmt: multi('fmt'), type: multi('type'),
    inf: params.get('inf') || '', tag: params.get('tag') || '', disc: params.get('disc') || '',
    from: params.get('from') || '', to: params.get('to') || '', q: params.get('q') || '',
    sort: params.get('sort') || 'date-desc', view: params.get('view') || 'photo',
  };
  const count = (fn) => P.filter(fn).length;
  const dates = P.map((p) => p.published_at).sort();
  const tagCounts = {}; P.forEach((p) => (p.tags || []).forEach((t) => { tagCounts[t] = (tagCounts[t] || 0) + 1; }));
  const tags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
  const infs = s.influencers.slice().sort((a, b) => b.posts.length - a.posts.length || a.slug.localeCompare(b.slug));
  const prods = s.products.slice().sort((a, b) => (b.posts || []).length - (a.posts || []).length);

  const checks = (name, list) => list.map(([v, t, n]) => `<label class="check"><input type="checkbox" name="${name}" value="${esc(v)}"${st[name].includes(v) ? ' checked' : ''}${n ? '' : ' disabled'}><span>${esc(t)}</span><span class="n num">${num(n)}</span></label>`).join('');
  $('#filters').innerHTML = `
    <label class="field" for="f-q"><span>낱말</span><input type="search" id="f-q" name="q" value="${esc(st.q)}" placeholder="요리, 핸들, stem" autocomplete="off"></label>
    <fieldset><legend>제품</legend>${checks('product', prods.map((p) => [p.slug, pLabel(p), count((x) => x.products.includes(p.slug))]))}</fieldset>
    <fieldset><legend>플랫폼과 형식</legend>${checks('fmt', Object.entries(KO_FMT).map(([k, t]) => [k, t, count((x) => x.format === k)]))}</fieldset>
    <fieldset><legend>유형</legend>${checks('type', Object.entries(KO_TYPE).map(([k, t]) => [k, t, count((x) => x.content_type === k)]))}</fieldset>
    ${selectHTML('f-inf', '인플루언서', [['', `전체 ${infs.length}명`], ...infs.map((i) => [i.slug, `${i.display_name || i.slug} (${i.posts.length})`])], st.inf)}
    ${selectHTML('f-tag', '태그', [['', `전체 ${tags.length}개`], ...tags.map(([t, n]) => [t, `${t} (${n})`])], st.tag)}
    <fieldset><legend>협찬 표기</legend>
      ${[['', '전체', P.length], ['yes', '표기 있음', count((x) => x.disclosure === true)], ['no', '표기 없음', count((x) => x.disclosure === false)]].map(([v, t, n]) => `<label class="check"><input type="radio" name="disc" value="${v}"${st.disc === v ? ' checked' : ''}><span>${t}</span><span class="n num">${num(n)}</span></label>`).join('')}
    </fieldset>
    <fieldset><legend>게시 기간</legend><div class="dates">
      <label class="field" for="f-from"><span>부터</span><input type="date" id="f-from" name="from" min="${dates[0]}" max="${dates[dates.length - 1]}" value="${esc(st.from)}"></label>
      <label class="field" for="f-to"><span>까지</span><input type="date" id="f-to" name="to" min="${dates[0]}" max="${dates[dates.length - 1]}" value="${esc(st.to)}"></label>
    </div></fieldset>`;
  $('#f-sort').value = st.sort;

  const LABEL = {
    product: (v) => pLabel(s.productMap[v]), fmt: (v) => KO_FMT[v], type: (v) => KO_TYPE[v],
    inf: (v) => (s.infMap[v] ? s.infMap[v].display_name : v), tag: (v) => `태그 ${v}`,
    disc: (v) => (v === 'yes' ? '협찬 표기 있음' : '협찬 표기 없음'), from: (v) => `${v}부터`, to: (v) => `${v}까지`, q: (v) => `"${v}"`,
  };
  function filtered() {
    const q = st.q.trim().toLowerCase();
    let list = P.filter((p) =>
      (!st.product.length || st.product.some((x) => p.products.includes(x))) &&
      (!st.fmt.length || st.fmt.includes(p.format)) &&
      (!st.type.length || st.type.includes(p.content_type)) &&
      (!st.inf || p.influencer === st.inf) &&
      (!st.tag || (p.tags || []).includes(st.tag)) &&
      (!st.disc || (st.disc === 'yes' ? p.disclosure === true : p.disclosure === false)) &&
      (!st.from || p.published_at >= st.from) && (!st.to || p.published_at <= st.to) &&
      (!q || [p.title, p.topic, p.summary, p.dish, p.handle, p.influencer_display_name, p.stem, (p.tags || []).join(' ')].join(' ').toLowerCase().includes(q)));
    const by = {
      'date-desc': (a, b) => (a.published_at < b.published_at ? 1 : a.published_at > b.published_at ? -1 : 0),
      'date-asc': (a, b) => (a.published_at > b.published_at ? 1 : a.published_at < b.published_at ? -1 : 0),
      'likes-desc': (a, b) => (b.metrics.likes ?? -1) - (a.metrics.likes ?? -1),
      'likes-asc': (a, b) => (a.metrics.likes ?? 1e9) - (b.metrics.likes ?? 1e9),
    }[st.sort] || ((a, b) => 0);
    return list.sort(by);
  }
  function syncURL() {
    const u = new URLSearchParams();
    ['product', 'fmt', 'type'].forEach((k) => { if (st[k].length) u.set(k, st[k].join(',')); });
    ['inf', 'tag', 'disc', 'from', 'to', 'q'].forEach((k) => { if (st[k]) u.set(k, st[k]); });
    if (st.sort !== 'date-desc') u.set('sort', st.sort);
    if (st.view !== 'photo') u.set('view', st.view);
    const qs = u.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  }
  const maxLikes = {};
  P.forEach((p) => { maxLikes[p.format] = Math.max(maxLikes[p.format] || 0, p.metrics.likes || 0); });
  function render() {
    const list = filtered();
    $('#count').innerHTML = `${num(P.length)}건 중 <b class="num">${num(list.length)}</b>건`;
    const chips = [];
    ['product', 'fmt', 'type'].forEach((k) => st[k].forEach((v) => chips.push([k, v])));
    ['inf', 'tag', 'disc', 'from', 'to', 'q'].forEach((k) => { if (st[k]) chips.push([k, st[k]]); });
    $('#active').innerHTML = chips.length ? chips.map(([k, v]) => `<button type="button" class="chip" data-k="${k}" data-v="${esc(v)}" aria-label="${esc(LABEL[k](v))} 조건 빼기"><span>${esc(LABEL[k](v))}</span><span class="i i-x" aria-hidden="true"></span></button>`).join('') + '<button type="button" class="textlink" data-clear>필터 지우기</button>' : '';
    $('#filter-n').textContent = chips.length ? `필터 ${chips.length}` : '필터';
    $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));
    const out = $('#results');
    if (!list.length) { out.innerHTML = '<div class="empty"><p>조건에 맞는 게시물이 없습니다.</p><button type="button" class="ghost" data-clear>필터 지우기</button></div>'; return; }
    if (st.view === 'table') {
      const sortBtn = (key, label, cls = '') => {
        const cur = st.sort.startsWith(key) ? (st.sort.endsWith('desc') ? 'descending' : 'ascending') : null;
        return `<th scope="col" class="${cls}"${cur ? ` aria-sort="${cur}"` : ''}><button type="button" data-sort="${key}">${label}${cur ? '<span class="i i-down" aria-hidden="true"></span>' : ''}</button></th>`;
      };
      out.innerHTML = `<p class="count">좋아요는 수집 시점 값입니다. 막대는 같은 형식 안의 최댓값에 견준 길이라 형식끼리는 비교하지 않습니다.</p>
      <div class="tbl"><table class="dtable"><thead><tr>${sortBtn('date', '게시일')}<th scope="col">게시물</th><th scope="col" class="hide-s">인플루언서</th><th scope="col" class="hide-s">형식</th><th scope="col" class="hide-s">제품</th><th scope="col" class="hide-s">유형과 표기</th>${sortBtn('likes', '좋아요', 'r')}</tr></thead>
      <tbody>${list.map((p) => `<tr>
        <td class="num"><time datetime="${p.published_at}">${p.published_at}</time></td>
        <td class="ttl"><a href="${postHref(p.stem)}" title="${esc(cardTitle(p))}">${esc(clip(cardTitle(p), 40))}</a><span class="sub mono stem">${esc(p.stem)}</span></td>
        <td class="hide-s">${esc(p.influencer_display_name || p.handle)}<span class="sub">${esc(p.handle)}</span></td>
        <td class="nw hide-s">${esc(KO_FMT[p.format].replace('인스타 ', ''))}<span class="sub">${p.platform === 'blog' ? '블로그' : '인스타'}</span></td>
        <td class="hide-s">${p.products.map((x) => esc(s.productMap[x] ? s.productMap[x].name : x)).join(', ')}</td>
        <td class="nw hide-s">${esc(KO_TYPE[p.content_type] || p.content_type)}${p.disclosure ? '' : '<span class="sub">협찬 표기 없음</span>'}</td>
        <td class="r"><span class="bar-cell"><span class="num">${num(p.metrics.likes)}</span><i style="transform:scaleX(${maxLikes[p.format] ? ((p.metrics.likes || 0) / maxLikes[p.format]).toFixed(3) : 0})" aria-hidden="true"></i></span>${p.metrics.comments == null ? '' : `<span class="sub">댓글 ${num(p.metrics.comments)}</span>`}</td>
</tr>`).join('')}</tbody></table></div>`;
    } else {
      out.innerHTML = `<ul class="grid">${list.map((p) => postTile(p, { eager: true, likes: true })).join('')}</ul>`;
    }
  }
  function update() { syncURL(); render(); }
  const form = $('#filters');
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.type === 'checkbox') st[t.name] = $$(`input[name="${t.name}"]:checked`, form).map((x) => x.value);
    else if (t.type === 'radio') st.disc = t.value;
    else if (t.id === 'f-inf') st.inf = t.value;
    else if (t.id === 'f-tag') st.tag = t.value;
    else if (t.id === 'f-from') st.from = t.value;
    else if (t.id === 'f-to') st.to = t.value;
    update();
  });
  $('#f-q').addEventListener('input', (e) => { st.q = e.target.value; update(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('#f-sort').addEventListener('change', (e) => { st.sort = e.target.value; update(); });
  $$('[data-view]').forEach((b) => b.addEventListener('click', () => { st.view = b.dataset.view; update(); }));
  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip[data-k]');
    if (chip) {
      const k = chip.dataset.k; const v = chip.dataset.v;
      if (Array.isArray(st[k])) st[k] = st[k].filter((x) => x !== v); else st[k] = '';
      reflect(); update(); $('#count').focus?.(); return;
    }
    if (e.target.closest('[data-clear]')) {
      ['product', 'fmt', 'type'].forEach((k) => { st[k] = []; }); ['inf', 'tag', 'disc', 'from', 'to', 'q'].forEach((k) => { st[k] = ''; });
      reflect(); update(); return;
    }
    const sb = e.target.closest('[data-sort]');
    if (sb) { const k = sb.dataset.sort; st.sort = st.sort === `${k}-desc` ? `${k}-asc` : `${k}-desc`; $('#f-sort').value = st.sort; update(); $(`[data-sort="${k}"]`)?.focus(); }
  });
  function reflect() {
    $$('input[type="checkbox"]', form).forEach((x) => { x.checked = st[x.name].includes(x.value); });
    $$('input[type="radio"]', form).forEach((x) => { x.checked = st.disc === x.value; });
    $('#f-inf').value = st.inf; $('#f-tag').value = st.tag; $('#f-from').value = st.from; $('#f-to').value = st.to; $('#f-q').value = st.q;
  }
  const tg = $('.filters-toggle');
  tg.addEventListener('click', () => { const open = !form.classList.contains('is-open'); form.classList.toggle('is-open', open); tg.setAttribute('aria-expanded', String(open)); });
  render();
  fillBasis(s);
}

/* ── 게시물 상세 ───────────────────────────────────────────────── */
async function pageDetail() {
  const stem = document.body.dataset.stem;
  const s = await loadSite();
  const p = s.postMap[stem];
  const d = await (await fetch(`${MOCK}data/detail/${stem}.json`)).json();
  const links = Object.fromEntries(d.links.map((l) => [l.target, l.resolved]));
  const isBlog = p.platform === 'blog';
  const video = p.media.videos && p.media.videos[0];
  const images = p.media.images || [];
  const labelOf = (target) => {
    const im = images.find((x) => x.path === target); if (im) return im.label;
    if (/cover\.jpg$/.test(target)) return '표지';
    const k = target.match(/keyframes\/scene-(\d+)(?:-t([\d.]+))?\.jpg$/); if (k) return `장면 ${Number(k[1])}${k[2] ? ` ${timeFmt(Number(k[2]))}` : ''}`;
    return target.split('/').pop();
  };

  // 머리
  document.title = `${isBlog ? p.title : `${p.handle} 릴스`} | 바나플레이스 위키 시안 B`;
  $('#crumb-cur').textContent = p.stem;
  $('#p-title').classList.toggle('long', isBlog && p.title.length > 24);
  $('#p-title').textContent = isBlog ? p.title : `${p.handle}의 ${KO_FMT[p.format].replace('인스타 ', '')}`;
  $('#p-orig').innerHTML = isBlog ? '' : `원문 첫 줄 <q>${esc(p.title)}</q>, 위키는 제목 대신 계정과 형식으로 부릅니다.`;
  $('#p-lede').textContent = p.summary;
  const prodLinks = p.products.map((x) => `<a href="posts.html?product=${esc(x)}">${esc(pLabel(s.productMap[x]))}</a>`).join(', ');
  const fmtExtra = video ? `, ${num(Math.round(video.duration * 10) / 10)}초` : '';
  $('#p-facts').innerHTML = `
    <dt>인플루언서</dt><dd><a href="posts.html?inf=${esc(p.influencer)}">${esc(p.influencer_display_name)}</a><br><span class="mono">${esc(p.handle)}</span></dd>
    <dt>게시일</dt><dd><time datetime="${p.published_at}">${dateKo(p.published_at)}</time></dd>
    <dt>플랫폼</dt><dd>${esc(KO_PLAT[p.platform])}, ${esc(KO_FMT[p.format].replace('인스타 ', ''))}${fmtExtra}</dd>
    <dt>제품</dt><dd>${prodLinks}</dd>
    <dt>유형</dt><dd>${esc(KO_TYPE[p.content_type])}</dd>
    <dt>성과</dt><dd>좋아요 <span class="num">${num(p.metrics.likes)}</span>, 댓글 <span class="num">${num(p.metrics.comments)}</span>${p.metrics.views != null ? `, 조회 <span class="num">${num(p.metrics.views)}</span>` : ''}<br><span class="src">수집 ${esc(p.collected_at)} 기준</span></dd>
    <dt>협찬 표기</dt><dd>${p.disclosure ? '있음' : '없음'}</dd>
    <dt>태그</dt><dd>${(p.tags || []).map((t) => `<a href="posts.html?tag=${encodeURIComponent(t)}">${esc(t)}</a>`).join(', ')}</dd>`;
  $('#p-src').href = p.url;
  $('#p-stem').dataset.copy = p.stem;
  const it = p.internal || {};
  $('#p-internal').innerHTML = `
    <div><dt>협찬 번호</dt><dd class="num">${it.campaign_no ?? '기록 없음'}</dd></div>
    <div><dt>협찬 경로</dt><dd>${esc(it.route || '기록 없음')}</dd></div>
    <div><dt>협찬 수량</dt><dd>${it.sponsored_qty ?? '기록 없음'}</dd></div>
    <div><dt>Notion 제품 태그</dt><dd>${esc((it.notion_product_tags || []).join(', ') || '없음')}</dd></div>
    <div><dt>확인 필요 메모</dt><dd>${p.check_needed ? `${p.check_needed}곳, 본문에 표시` : '없음'}</dd></div>
    <div><dt>Notion 행</dt><dd>${it.notion_url ? `<a href="${esc(it.notion_url)}" target="_blank" rel="noopener">Notion에서 열기<span class="vh"> (새 창)</span></a>` : '없음'}</dd></div>`;

  // 본문: 요약은 머리에 있으므로 "## 요약" 절은 뺀다
  const body = d.body_md.replace(/^\s*## 요약\n[\s\S]*?(?=\n## )/, '');
  const media = {};
  [...images, p.media.cover, ...(p.media.slides || []), ...(p.media.videos || []).flatMap((v) => v.scenes.flatMap((sc) => sc.frames))].filter(Boolean).forEach((m) => { if (m.path) media[m.path] = m; });
  const ctx = { site: s, links, media, imgRefs: isBlog, sceneRefs: true, labelOf };
  const prose = $('#prose');
  prose.innerHTML = renderMd(body, ctx);
  $$('h2', prose).forEach((h) => { if (h.textContent.trim() === '해시태그') h.nextElementSibling?.classList.add('tags'); });
  $$('p, li', prose).forEach((el) => { if (el.textContent.includes('확인 필요')) el.classList.add('note'); });
  $('#toc').innerHTML = $$('h2', prose).map((h) => `<li><a href="#${h.id}">${esc(h.textContent)}</a></li>`).join('');

  // 인용 복사: 원문 + 위치 + stem
  prose.addEventListener('click', (e) => {
    const c = e.target.closest('.copy[data-quote]');
    if (c) copyText(`> ${c.dataset.quote.replace(/\n/g, '\n> ')}\n출처: [[wiki/posts/${stem}]]`, c);
  });
  $('#p-stem').addEventListener('click', (e) => copyText(e.currentTarget.dataset.copy, e.currentTarget));

  // 동영상과 장면
  let seekTo = null;
  if (video) {
    const holder = $('#player');
    const ratio = video.h / video.w > 1.5 ? 'reel' : 'tall';
    const poster = video.poster ? ROOT + video.poster : (p.media.cover ? thumbOf(p.media.cover) : '');
    holder.innerHTML = `<div class="niche" data-ratio="${ratio}"><video id="vid" controls preload="none" playsinline ${poster ? `poster="${esc(poster)}"` : ''} aria-label="${esc(p.handle)} 영상, ${num(Math.round(video.duration))}초"><source src="${esc(ROOT + video.video)}" type="video/mp4"></video></div>
      <ol class="film" data-ratio="${ratio}" aria-label="장면 ${video.scenes.length}개">${video.scenes.map((sc) => {
        const fr = sc.frames.find((f) => !f.text_frame) || sc.frames[0];
        return `<li><a href="#t=${sc.start}" data-scene-btn="${sc.id}" aria-label="장면 ${sc.id}, ${timeFmt(sc.start)}부터"><div class="niche">${fr ? `<img src="${esc(thumbOf(fr))}" alt="" decoding="async">` : ''}</div><span class="num">${sc.id} ${timeFmt(sc.start)}</span></a></li>`;
      }).join('')}</ol>
      <section class="ocr" aria-live="polite"><h3 id="ocr-h">장면 1</h3><p>자막 OCR은 찾기용입니다. 인용 전에 화면을 확인합니다.</p><pre id="ocr-t"></pre></section>`;
    const vid = $('#vid');
    const showScene = (id) => {
      const sc = video.scenes.find((x) => x.id === id); if (!sc) return;
      $$('[data-scene-btn]').forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.sceneBtn) === id)));
      $('#ocr-h').textContent = `장면 ${sc.id}, ${timeFmt(sc.start)}~${timeFmt(sc.end)}`;
      $('#ocr-t').textContent = sc.ocr_text || '이 장면에서 읽힌 글자가 없습니다.';
    };
    let shown = 0;
    vid.addEventListener('timeupdate', () => {
      const t = vid.currentTime; const sc = video.scenes.find((x) => t >= x.start && t < x.end);
      if (sc && sc.id !== shown) { shown = sc.id; showScene(sc.id); }
    });
    seekTo = (id, at) => {
      const sc = video.scenes.find((x) => x.id === id);
      const t = at != null ? at : sc ? sc.start : 0;
      try { vid.currentTime = t + 0.05; } catch {}
      if (sc) { shown = sc.id; showScene(sc.id); }
    };
    holder.addEventListener('click', (e) => { const b = e.target.closest('[data-scene-btn]'); if (b) { e.preventDefault(); seekTo(Number(b.dataset.sceneBtn)); } });
    showScene(1);
  }

  // 블로그 이미지 번호 갤러리: 본문 언급과 서로 가리킨다
  const lb = $('#lightbox');
  let lbList = []; let lbIdx = 0;
  const lbShow = () => {
    const x = lbList[lbIdx]; if (!x) return;
    $('#lb-pic').innerHTML = `<img src="${esc(ROOT + x.path)}" alt="${esc(x.label)}">`;
    $('#lb-label').textContent = x.label; $('#lb-path').textContent = x.path;
    $('#lb-prev').disabled = lbIdx <= 0; $('#lb-next').disabled = lbIdx >= lbList.length - 1;
  };
  const lbOpen = (list, idx) => { lbList = list; lbIdx = idx; lbShow(); if (!lb.open) lb.showModal(); };
  $('#lb-prev').addEventListener('click', () => { lbIdx -= 1; lbShow(); });
  $('#lb-next').addEventListener('click', () => { lbIdx += 1; lbShow(); });
  $('#lb-close').addEventListener('click', () => lb.close());
  $('#lb-copy').addEventListener('click', (e) => copyText(`![[${lbList[lbIdx].path}]] ${lbList[lbIdx].label}, 출처 [[wiki/posts/${stem}]]`, e.currentTarget));
  lb.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' && lbIdx > 0) { lbIdx -= 1; lbShow(); }
    if (e.key === 'ArrowRight' && lbIdx < lbList.length - 1) { lbIdx += 1; lbShow(); }
  });
  lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });

  if (isBlog) {
    const mentions = {};
    $$('.ref[data-img]', prose).forEach((b) => {
      const n = b.dataset.img; mentions[n] = (mentions[n] || 0) + 1; b.id = `m-${n}-${mentions[n]}`;
      b.setAttribute('aria-label', `이미지 ${n} 보기`);
    });
    $('#gal-h').textContent = `이미지 ${num(images.length)}장`;
    $('#gallery').innerHTML = images.map((im, k) => `<li><figure id="img-${im.n}">
      <a class="pic" href="${esc(fullOf(im))}" data-gal="${k}" aria-label="${esc(im.label)} 크게 보기"><div class="niche niche--contain" data-ratio="square"><img src="${esc(thumbOf(im))}" alt="${esc(im.label)}" decoding="async"></div></a>
      <figcaption><span>${im.n}</span>${mentions[im.n] ? `<a href="#m-${im.n}-1" title="본문에서 이미지 ${im.n}을 말한 곳 ${mentions[im.n]}곳">언급 ${mentions[im.n]}</a>` : ''}</figcaption>
    </figure></li>`).join('');
    $('#gallery').addEventListener('click', (e) => {
      const b = e.target.closest('[data-gal]'); if (b) { e.preventDefault(); lbOpen(images, Number(b.dataset.gal)); return; }
      const a = e.target.closest('a[href^="#m-"]');
      if (a) {
        e.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1));
        if (t) { $$('.ref.is-target').forEach((x) => x.classList.remove('is-target')); t.classList.add('is-target'); t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); }
      }
    });
    const tabs = $$('[role="tab"]');
    const selectTab = (name) => tabs.forEach((t) => { const on = t.dataset.tab === name; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; document.getElementById(t.getAttribute('aria-controls')).hidden = !on; });
    tabs.forEach((t) => {
      t.addEventListener('click', () => selectTab(t.dataset.tab));
      t.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const i = tabs.indexOf(t); const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]; selectTab(n.dataset.tab); n.focus(); } });
    });
    ctx.selectTab = selectTab;
  }

  const narrow = () => matchMedia('(max-width: 60rem)').matches;
  prose.addEventListener('click', (e) => {
    const r = e.target.closest('.ref, .ref-plain'); if (!r) return;
    e.preventDefault();
    if (r.dataset.img) {
      const idx = images.findIndex((x) => x.n === r.dataset.img); if (idx < 0) return;
      if (narrow()) { lbOpen(images, idx); return; }
      ctx.selectTab && ctx.selectTab('img');
      $$('.gallery figure.is-target').forEach((x) => x.classList.remove('is-target'));
      const fig = document.getElementById(`img-${r.dataset.img}`);
      fig.classList.add('is-target'); fig.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (r.dataset.scene || r.dataset.seek) {
      if (!seekTo) return;
      ctx.selectTab && ctx.selectTab('vid');
      seekTo(Number(r.dataset.scene), r.dataset.seek ? Number(r.dataset.seek) : null);
      if (narrow()) $('#player').scrollIntoView({ block: 'start' });
      return;
    }
    if (r.dataset.open) {
      const t = r.dataset.open; const im = images.findIndex((x) => x.path === t);
      if (im >= 0) { lbOpen(images, im); return; }
      lbOpen([{ path: t, label: labelOf(t) }], 0);
    }
  });

  // 이어 보기: 짝 게시물, 이전·다음(게시일 순)
  const k = s.ordered.findIndex((x) => x.stem === stem);
  const prev = s.ordered[k - 1]; const next = s.ordered[k + 1];
  const mini = (x) => x ? `<ul><li class="post-tile">
      <a class="plain" href="${postHref(x.stem)}" tabindex="-1" aria-hidden="true"><div class="niche" data-ratio="portrait">${x.rep_images[0] ? `<img src="${esc(thumbOf(x.rep_images[0]))}" alt="">` : ''}</div></a>
      <div><a class="plain" href="${postHref(x.stem)}"><span class="t">${esc(clip(cardTitle(x), 60))}</span></a>
      <dl class="facts"><dt>게시일</dt><dd><time>${x.published_at}</time></dd><dt>형식</dt><dd>${esc(KO_FMT[x.format])}</dd><dt>계정</dt><dd>${esc(x.handle)}</dd></dl></div></li></ul>` : '<p class="count">없음</p>';
  const pair = (p.pair_stems || []).map((x) => s.postMap[x]).filter(Boolean)[0];
  $('#after').innerHTML = `
    <section><h2>같은 인플루언서의 ${pair ? (pair.platform === 'blog' ? '블로그 글' : '인스타 게시물') : '짝 게시물'}</h2>${mini(pair)}</section>
    <section><h2>이전 게시물</h2>${mini(prev)}</section>
    <section><h2>다음 게시물</h2>${mini(next)}</section>`;
  fillBasis(s);
}

/* ── 소재 보드 ─────────────────────────────────────────────────── */
async function pageBoard() {
  const s = await loadSite();
  const bd = await (await fetch(MOCK + 'data/board.json')).json();
  const items = bd.items;
  const byPath = Object.fromEntries(items.map((x) => [x.path, x]));
  const params = new URLSearchParams(location.search);
  const st = { product: params.get('product') || '', platform: params.get('platform') || '', inf: params.get('inf') || '', kind: params.get('kind') || '', orient: params.get('orient') || '', notext: params.get('notext') === '1', rep: params.get('rep') === '1' };
  const cnt = (fn) => items.filter(fn).length;
  const infs = [...new Set(items.map((x) => x.influencer))].sort();
  const prods = s.products.filter((p) => items.some((x) => x.products.includes(p.slug)));
  $('#board-filters').innerHTML = `
    ${selectHTML('b-product', '제품', [['', '전체'], ...prods.map((p) => [p.slug, `${pLabel(p)} (${num(cnt((x) => x.products.includes(p.slug)))})`])], st.product)}
    ${selectHTML('b-platform', '플랫폼', [['', '전체'], ['blog', `네이버 블로그 (${num(cnt((x) => x.platform === 'blog'))})`], ['insta', `인스타그램 (${num(cnt((x) => x.platform === 'insta'))})`]], st.platform)}
    ${selectHTML('b-inf', '인플루언서', [['', `전체 ${infs.length}명`], ...infs.map((i) => [i, `${(s.infMap[i] && s.infMap[i].display_name) || i} (${num(cnt((x) => x.influencer === i))})`])], st.inf)}
    ${selectHTML('b-kind', '종류', [['', '전체'], ...Object.entries(bd.by_kind).map(([k, n]) => [k, `${KO_KIND[k] || k} (${num(n)})`])], st.kind)}
    ${selectHTML('b-orient', '방향', [['', '전체'], ...['landscape', 'portrait', 'square'].map((o) => [o, `${KO_ORIENT[o]} (${num(cnt((x) => x.orient === o))})`])], st.orient)}
    <div class="checks">
      <label class="check"><input type="checkbox" id="b-notext"${st.notext ? ' checked' : ''}><span>글자 없는 컷</span><span class="n num">${num(cnt((x) => x.ocr_has_text === false))}</span></label>
      <label class="check"><input type="checkbox" id="b-rep"${st.rep ? ' checked' : ''}><span>대표 이미지</span><span class="n num">${num(cnt((x) => x.is_rep))}</span></label>
    </div>`;
  let picks = [];
  try { picks = JSON.parse(localStorage.getItem('vpb-picks') || '[]').filter((p) => byPath[p]); } catch {}
  const pickSet = new Set(picks);
  const savePicks = () => { try { localStorage.setItem('vpb-picks', JSON.stringify(picks)); } catch {} };
  let list = []; let shown = 0; const CHUNK = 96;
  const grid = $('#tiles'); const more = $('#more');
  const tile = (x, k) => {
    const on = pickSet.has(x.path);
    return `<li class="tile"><button type="button" aria-pressed="${on}" data-pick="${esc(x.path)}" aria-label="${esc(x.label)}, ${esc(x.influencer)}, ${esc(x.published_at)} 담기"><div class="niche niche--contain" data-ratio="square"><img src="${esc(thumbOf(x))}" alt="" ${shown + k < 48 ? '' : 'loading="lazy" '}decoding="async"></div></button>
      <div class="cap"><span class="lab">${on ? '<span class="picked">담김</span>' : esc(x.label)}</span><span class="who">${esc(x.influencer)}</span></div></li>`;
  };
  function filter() {
    list = items.filter((x) => (!st.product || x.products.includes(st.product)) && (!st.platform || x.platform === st.platform) && (!st.inf || x.influencer === st.inf) && (!st.kind || x.kind === st.kind) && (!st.orient || x.orient === st.orient) && (!st.notext || x.ocr_has_text === false) && (!st.rep || x.is_rep));
    shown = 0; grid.innerHTML = '';
    $('#b-count').innerHTML = `${num(items.length)}장 중 <b class="num">${num(list.length)}</b>장`;
    $('#b-empty').hidden = list.length > 0;
    renderMore();
    const u = new URLSearchParams();
    ['product', 'platform', 'inf', 'kind', 'orient'].forEach((k) => { if (st[k]) u.set(k, st[k]); });
    if (st.notext) u.set('notext', '1'); if (st.rep) u.set('rep', '1');
    history.replaceState(null, '', u.toString() ? `?${u}` : location.pathname);
  }
  function renderMore() {
    const next = list.slice(shown, shown + CHUNK);
    grid.insertAdjacentHTML('beforeend', next.map(tile).join(''));
    shown += next.length;
    more.textContent = shown < list.length ? `${num(shown)}장 표시, 내리면 더 불러옵니다` : '';
    more.hidden = shown >= list.length;
  }
  new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && shown < list.length) renderMore(); }, { rootMargin: '800px 0px' }).observe(more);
  $('#board-filters').addEventListener('change', (e) => {
    const t = e.target; const key = { 'b-product': 'product', 'b-platform': 'platform', 'b-inf': 'inf', 'b-kind': 'kind', 'b-orient': 'orient', 'b-notext': 'notext', 'b-rep': 'rep' }[t.id];
    if (!key) return; st[key] = t.type === 'checkbox' ? t.checked : t.value; filter();
  });
  function renderTray() {
    const n = picks.length;
    $('#tray-h').textContent = `담은 소재 ${num(n)}장`;
    $('#tray-picks').innerHTML = picks.slice(-14).map((p) => `<li><div class="niche niche--contain" data-ratio="square"><img src="${esc(thumbOf(byPath[p]))}" alt="" loading="lazy"></div></li>`).join('');
    $('#tray-note').hidden = n > 0;
    $('#tray-copy').disabled = n === 0; $('#tray-clear').disabled = n === 0; $('#tray-toggle').disabled = n === 0;
    $('#tray-list ol').innerHTML = picks.map((p) => { const x = byPath[p]; return `<li><div class="niche niche--contain" data-ratio="square"><img src="${esc(thumbOf(x))}" alt="" loading="lazy"></div><span><span class="mono">${esc(x.path)}</span><br>${esc(x.label)}, ${esc(x.influencer)}, ${esc(x.published_at)}</span><button type="button" class="textlink" data-unpick="${esc(p)}">빼기</button></li>`; }).join('');
    if (!n) { $('#tray-list').hidden = true; $('#tray-toggle').setAttribute('aria-expanded', 'false'); }
  }
  const togglePick = (path) => {
    if (pickSet.has(path)) { pickSet.delete(path); picks = picks.filter((p) => p !== path); } else { pickSet.add(path); picks.push(path); }
    savePicks(); renderTray();
    const b = grid.querySelector(`[data-pick="${CSS.escape(path)}"]`);
    if (b) { const on = pickSet.has(path); b.setAttribute('aria-pressed', String(on)); b.parentElement.querySelector('.cap .lab').innerHTML = on ? '<span class="picked">담김</span>' : esc(byPath[path].label); }
  };
  grid.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) togglePick(b.dataset.pick); });
  $('#tray-list').addEventListener('click', (e) => { const b = e.target.closest('[data-unpick]'); if (b) togglePick(b.dataset.unpick); });
  $('#tray-toggle').addEventListener('click', (e) => { const open = $('#tray-list').hidden; $('#tray-list').hidden = !open; e.currentTarget.setAttribute('aria-expanded', String(open)); });
  $('#tray-clear').addEventListener('click', () => { picks = []; pickSet.clear(); savePicks(); renderTray(); $$('[data-pick][aria-pressed="true"]', grid).forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.parentElement.querySelector('.cap .lab').textContent = byPath[b.dataset.pick].label; }); });
  $('#tray-copy').addEventListener('click', (e) => {
    const lines = picks.map((p) => { const x = byPath[p]; return `- ![[${x.path}]] ${x.label}, 출처 [[wiki/posts/${x.stem}]] (${x.influencer}, ${x.published_at})`; });
    copyText(`바나플레이스 위키 소재 보드에서 고른 사진 ${picks.length}장 (위키 기준 ${s.basis.generated_at.slice(0, 10)})\n${lines.join('\n')}`, e.currentTarget);
  });
  filter(); renderTray(); fillBasis(s);
}

/* ── 시작 ─────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  initTheme(); initChrome(); initSearch();
  const page = document.body.dataset.page;
  const run = { login: pageLogin, home: pageHome, posts: pagePosts, detail: pageDetail, board: pageBoard }[page];
  if (!run) return;
  Promise.resolve(run()).catch((err) => {
    const m = $('main');
    if (m) m.insertAdjacentHTML('afterbegin', `<div class="wrap"><p class="empty">데이터를 불러오지 못했습니다. 레포 루트에서 정적 서버로 열었는지 확인해 주세요. (${esc(err.message)})</p></div>`);
    console.warn(err);
  });
});
