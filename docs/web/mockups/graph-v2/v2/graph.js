// V2 "정밀 도구" 관계 그래프. 데이터는 ../../data/graph.json, site.json(build-data.mjs 스냅샷)만 쓴다. 지어낸 값 없음.
// 판 하나에 의미 확대: 조감(고리)에서는 누가, 제품 초점(나무)에서는 무엇을. 묶음 곡선은 d3 curveBundle과 같은 방식(곧게 펴기 + B-스플라인)을 직접 구현했다.
'use strict';

const DATA = '../../data/';
const MED = '../../';
const FINAL = '../../final/';
const DETAIL_PAGE = { '20260306-insta-lalajipbop-DVi-5NAEtK2': 'post-reel.html', '20260306-blog-jh99716-224206775746': 'post-blog.html' };
const PRODUCT_ORDER = ['trofico-4drops', 'vassilakis-eg200', 'vassilakis-mg200', 'castelli-iotti-dark', 'castelli-iotti-white', 'valeri-dark', 'valeri-dark-tube'];
const PRODUCT_SHORT = { 'trofico-4drops': '4DROPS', 'vassilakis-eg200': 'EG200', 'vassilakis-mg200': 'MG200', 'castelli-iotti-dark': 'Iotti Dark', 'castelli-iotti-white': 'Iotti White', 'valeri-dark': 'Valeri Dark', 'valeri-dark-tube': 'Valeri Dark Tube' };
const FAM = { T: { key: 'T', name: '4DROPS', prods: ['trofico-4drops'] }, V: { key: 'V', name: 'EG200, MG200', prods: ['vassilakis-eg200', 'vassilakis-mg200'] } };
const FORMAT = { 'blog-post': '블로그', carousel: '캐러셀', reel: '릴스' };
const FORMAT_LONG = { 'blog-post': '블로그 글', carousel: '인스타 캐러셀', reel: '인스타 릴스' };
const TYPE = { recipe: '레시피', review: '후기', promo: '홍보', lifestyle: '일상', gift: '선물', info: '정보' };
const AVOID_TAGS = new Set(['천연위고비']); // 건강 효능 주장 태그만(vanaplace.md 피할 표현). 공복은 먹는 때라 해당 없음
const NAV = [['posts', '게시물', FINAL + 'posts.html'], ['influencers', '인플루언서', null], ['products', '제품', null], ['overviews', '종합', null], ['board', '소재 보드', FINAL + 'board.html'], ['graph', '그래프', 'index.html'], ['outputs', '초안', null]];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const nf = (n) => Number(n).toLocaleString('ko-KR');

/* ---------------- 머리(사이트 머리와 같은 마크업, final/style.css) ---------------- */
function renderHead() {
  const links = NAV.map(([k, l, href]) => (href ? `<a href="${href}"${k === 'graph' ? ' aria-current="page"' : ''}>${l}</a>` : `<a aria-disabled="true">${l}</a>`)).join('');
  $('#head').innerHTML = `<div class="head-in wrap">
    <a class="brand" href="${FINAL}home.html" aria-label="VANAPLACE 위키 홈"><span class="wm" aria-hidden="true"></span><span class="brand-sub">위키</span></a>
    <nav class="nav" aria-label="주요 메뉴">${links}</nav>
    <div class="tools">
      <button class="tool" type="button" data-open-search><span class="ic i-search" aria-hidden="true"></span><span class="tool-label">검색</span><kbd>/</kbd><span class="sr">검색 열기</span></button>
      <div class="theme">
        <button class="tool" type="button" data-theme-btn aria-expanded="false" aria-controls="theme-pop"><span class="ic i-monitor" aria-hidden="true"></span><span class="tool-label">테마</span><span class="sr">테마 바꾸기</span></button>
        <div class="pop" id="theme-pop" role="group" aria-label="테마" hidden></div>
      </div>
      <button class="tool" type="button" data-logout><span class="ic i-logout" aria-hidden="true"></span><span class="tool-label">로그아웃</span></button>
      <button class="tool menu-btn" type="button" data-menu aria-expanded="false" aria-controls="mobile-menu" aria-label="메뉴 열기"><span class="ic i-menu" aria-hidden="true"></span></button>
    </div></div>
    <div class="mmenu" id="mobile-menu" hidden></div>`;
}
const themeNow = () => { try { return localStorage.getItem('vp-theme') || 'system'; } catch { return 'system'; } };
const themeOpts = () => [['light', '라이트', 'sun'], ['dark', '다크', 'moon'], ['system', '시스템 설정', 'monitor']].map(([v, l, i]) => `<button class="opt" type="button" data-set-theme="${v}" aria-pressed="false"><span class="ic i-${i}" aria-hidden="true"></span>${l}</button>`).join('');
function setTheme(v) {
  try { if (v === 'system') localStorage.removeItem('vp-theme'); else localStorage.setItem('vp-theme', v); } catch { /* 저장 불가 */ }
  if (v === 'light' || v === 'dark') document.documentElement.setAttribute('data-theme', v); else document.documentElement.removeAttribute('data-theme');
  syncTheme();
}
function syncTheme() {
  const v = themeNow();
  $$('[data-set-theme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setTheme === v)));
  const icon = $('[data-theme-btn] .ic');
  if (icon) icon.className = `ic i-${v === 'dark' ? 'moon' : v === 'light' ? 'sun' : 'monitor'}`;
}
function initChrome() {
  const pop = $('#theme-pop'), btn = $('[data-theme-btn]');
  pop.innerHTML = themeOpts();
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', () => { const o = btn.getAttribute('aria-expanded') !== 'true'; btn.setAttribute('aria-expanded', String(o)); pop.hidden = !o; if (o) $('[aria-pressed="true"]', pop)?.focus(); });
  document.addEventListener('click', (e) => { if (!pop.hidden && !e.target.closest('.theme')) close(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); btn.focus(); } });
  pop.addEventListener('click', (e) => { if (e.target.closest('[data-set-theme]')) { close(); btn.focus(); } });
  const mb = $('[data-menu]'), mm = $('#mobile-menu');
  mm.innerHTML = `<div class="wrap"><nav class="mmenu-nav" aria-label="주요 메뉴">${$$('.nav a').map((a) => a.outerHTML).join('')}</nav><p class="mmenu-label">테마</p><div class="mmenu-row">${themeOpts()}</div><button class="tool" type="button" data-logout><span class="ic i-logout" aria-hidden="true"></span>로그아웃</button></div>`;
  mb.addEventListener('click', () => {
    const o = mb.getAttribute('aria-expanded') !== 'true';
    mb.setAttribute('aria-expanded', String(o)); mb.setAttribute('aria-label', o ? '메뉴 닫기' : '메뉴 열기');
    $('.ic', mb).className = `ic i-${o ? 'x' : 'menu'}`; mm.hidden = !o; if (o) $('a[href]', mm)?.focus();
  });
  mm.addEventListener('keydown', (e) => { if (e.key === 'Escape') { mb.click(); mb.focus(); } });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-set-theme]'); if (t) setTheme(t.dataset.setTheme);
    if (e.target.closest('[data-logout]')) { try { localStorage.removeItem('vp-auth'); sessionStorage.removeItem('vp-auth'); } catch { /* */ } location.href = FINAL + 'login.html'; }
    if (e.target.closest('[data-open-search]')) openPal();
  });
  syncTheme();
}

/* ---------------- 모델 ---------------- */
const M = { posts: [], byId: new Map(), groups: [], prods: [], tags: [], infs: new Map(), pairs: [], overviews: [], periods: [], fams: {} };

function periodsOf(posts) {
  const days = [...new Set(posts.map((p) => p.date))].sort();
  const out = []; let cur = null;
  for (const d of days) { if (cur && (Date.parse(d) - Date.parse(cur.to)) / 864e5 <= 14) cur.to = d; else { cur = { from: d, to: d }; out.push(cur); } }
  return out.map((p, i) => ({ n: i + 1, from: p.from, to: p.to, count: posts.filter((x) => x.date >= p.from && x.date <= p.to).length }));
}

function build(g, s) {
  const gn = new Map(g.nodes.map((n) => [n.id, n]));
  const sp = new Map(s.products.map((p) => [p.slug, p]));
  for (const slug of PRODUCT_ORDER) {
    const n = gn.get('product:' + slug), p = sp.get(slug);
    const fam = slug === 'trofico-4drops' ? 'T' : slug.startsWith('vassilakis') ? 'V' : null;
    const o = { id: 'product:' + slug, kind: 'product', slug, short: PRODUCT_SHORT[slug], name: `${p.brand.replace(/\s*\(.*?\)/, '')} ${p.name}`, brand: p.brand, category: p.category, count: n.post_count || 0, fam, img: n.image?.thumb ? MED + n.image.thumb : null, posts: [] };
    M.prods.push(o); M.byId.set(o.id, o);
  }
  for (const inf of s.influencers) {
    const o = { id: 'influencer:' + inf.slug, kind: 'influencer', slug: inf.slug, display: inf.display_name || inf.slug, handles: inf.handles, posts: [], groups: [] };
    M.infs.set(inf.slug, o); M.byId.set(o.id, o);
  }
  for (const p of s.posts) {
    const n = gn.get('post:' + p.stem);
    const o = {
      id: 'post:' + p.stem, kind: 'post', stem: p.stem, title: p.short_title, full: p.title, inf: p.influencer, infName: p.influencer_display_name || p.influencer,
      fmt: p.format, date: p.published_at, likes: p.metrics?.likes ?? 0, comments: p.metrics?.comments, prods: p.products, tags: p.tags || [], type: p.content_type,
      fam: p.products.includes('trofico-4drops') ? 'T' : 'V', thumb: n?.image?.thumb ? MED + n.image.thumb : null, summary: p.summary_first_sentence || '', tagIds: [], pairs: [],
    };
    M.posts.push(o); M.byId.set(o.id, o);
    M.infs.get(o.inf)?.posts.push(o);
    for (const slug of o.prods) M.byId.get('product:' + slug)?.posts.push(o);
  }
  M.periods = periodsOf(M.posts);
  for (const p of M.posts) p.period = M.periods.find((x) => p.date >= x.from && p.date <= x.to).n;
  // 좋아요 크기: 같은 형식 안에서만 비교(performance.md 기준과 한계)
  const maxBy = {};
  for (const p of M.posts) maxBy[p.fmt] = Math.max(maxBy[p.fmt] || 1, p.likes || 0);
  for (const p of M.posts) p.r = 2.6 + 3.4 * Math.sqrt((p.likes || 0) / maxBy[p.fmt]);
  // 그룹: 제품 갈래(T, V) 안에서 인플루언서별, 첫 게시일 순
  for (const fk of ['T', 'V']) {
    const by = new Map();
    for (const p of M.posts.filter((x) => x.fam === fk)) { if (!by.has(p.inf)) by.set(p.inf, []); by.get(p.inf).push(p); }
    const groups = [...by.entries()].map(([inf, posts]) => ({ id: `grp:${fk}:${inf}`, kind: 'group', fam: fk, inf, posts: posts.sort((a, b) => a.date.localeCompare(b.date) || a.stem.localeCompare(b.stem)) }))
      .sort((a, b) => a.posts[0].date.localeCompare(b.posts[0].date) || a.inf.localeCompare(b.inf));
    for (const gr of groups) { M.groups.push(gr); M.byId.set(gr.id, gr); gr.posts.forEach((p) => { p.group = gr; }); M.infs.get(gr.inf)?.groups.push(gr); }
    M.fams[fk] = { ...FAM[fk], groups, posts: groups.flatMap((x) => x.posts), prodObjs: FAM[fk].prods.map((sl) => M.byId.get('product:' + sl)) };
  }
  for (const n of g.nodes.filter((x) => x.kind === 'tag')) {
    const o = { id: n.id, kind: 'tag', label: n.label, count: n.post_count, avoid: AVOID_TAGS.has(n.label), posts: [] };
    M.tags.push(o); M.byId.set(o.id, o);
  }
  for (const e of g.edges) {
    if (e.kind === 'tagged') { const p = M.byId.get(e.source), t = M.byId.get(e.target); if (p && t) { t.posts.push(p); p.tagIds.push(t.id); } }
    if (e.kind === 'pair') { const a = M.byId.get(e.source), b = M.byId.get(e.target); if (a && b) { M.pairs.push({ a, b, no: e.campaign_no }); a.pairs.push(b); b.pairs.push(a); } }
  }
  for (const n of g.nodes.filter((x) => x.kind === 'overview')) {
    const o = { id: n.id, kind: 'overview', label: n.label, posts: g.edges.filter((e) => e.kind === 'source' && e.source === n.id).map((e) => M.byId.get(e.target)).filter(Boolean) };
    M.overviews.push(o); M.byId.set(o.id, o);
  }
  M.company = { id: 'company:vanaplace', kind: 'company', label: '바나플레이스' };
  M.byId.set(M.company.id, M.company);
  M.tags.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));
}

/* ---------------- 상태 ---------------- */
const S = { mode: 'product', focus: null, sel: null, hover: null, kb: null, fmt: new Set(), period: 0, view: 'graph' };
const passes = (p) => (S.fmt.size === 0 || S.fmt.has(p.fmt)) && (!S.period || p.period === S.period);

/* ---------------- 글자 재기 ---------------- */
let measureCtx = null;
function textW(s, size = 13, weight = 400) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(s).width;
}
function fit(s, px, size = 13, weight = 400) {
  if (textW(s, size, weight) <= px) return s;
  let t = s;
  while (t.length > 1 && textW(t + '…', size, weight) > px) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

/* ---------------- 배치 ---------------- */
const P = new Map(); // id -> 점 {x,y,fx,fy,tx,ty,d}
const pt = (id) => { let p = P.get(id); if (!p) { p = { x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, d: 0 }; P.set(id, p); } return p; };
let W = 800, H = 600, R = 260, NARROW = false;
const RING = { ang: new Map() };

function ringLayout() {
  NARROW = W < 640;
  R = NARROW ? Math.max(110, Math.min(W, H) / 2 - 40) : clamp(Math.min(W / 2 - 150, H / 2 - 130), 150, 340);
  // 칸: 발사믹 빈 구간 5 + 간격 2 + 4DROPS 그룹(사이 0.7) + 간격 2 + EG·MG 그룹 + 간격 2
  let s = 0; const slots = new Map(); const grpSpan = new Map();
  const EMPTY = 5, GAP = 2.2, GG = 0.7;
  const emptyMid = EMPTY / 2; s = EMPTY + GAP;
  const famSpan = {};
  for (const fk of ['T', 'V']) {
    const f0 = s;
    M.fams[fk].groups.forEach((gr, i) => { if (i) s += GG; const g0 = s; for (const p of gr.posts) { slots.set(p.id, s + 0.5); s += 1; } grpSpan.set(gr.id, [g0 + 0.5, s - 0.5]); });
    famSpan[fk] = [f0, s]; s += GAP;
  }
  const total = s;
  const base = Math.PI / 2 - (emptyMid / total) * 2 * Math.PI;
  const A = (x) => base + (x / total) * 2 * Math.PI;
  RING.total = total; RING.A = A; RING.slotPx = (2 * Math.PI * R) / total;
  RING.empty = [A(0.4), A(EMPTY - 0.4)];
  const T = new Map();
  const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
  for (const p of M.posts) { const a = A(slots.get(p.id)); RING.ang.set(p.id, a); T.set(p.id, pol(R, a)); }
  for (const gr of M.groups) { const [a0, a1] = grpSpan.get(gr.id); const a = A((a0 + a1) / 2); RING.ang.set(gr.id, a); T.set(gr.id, pol(R * 0.86, a)); T.set('lbl:' + gr.id, pol(R + 16, a)); }
  for (const fk of ['T', 'V']) {
    const a = A((famSpan[fk][0] + famSpan[fk][1]) / 2); RING.ang.set('fam:' + fk, a);
    T.set('hub:' + fk, pol(R * 0.66, a));
    const c = pol(R * 0.44, a);
    if (fk === 'T') T.set('product:trofico-4drops', c);
    else { T.set('product:vassilakis-eg200', [c[0], c[1] - 13]); T.set('product:vassilakis-mg200', [c[0], c[1] + 13]); T.set('note:V', [c[0], c[1] + 40]); }
    T.set('anc:' + fk, c);
  }
  const empties = M.prods.filter((p) => !p.count);
  const ey = R * 0.62, ex = NARROW ? 46 : 62;
  empties.forEach((p, i) => T.set(p.id, [(i % 2 ? 1 : -1) * ex, ey + (i < 2 ? -14 : 14)]));
  T.set('note:empty', [0, R + 20]);
  T.set(M.company.id, [0, 0]);
  // 태그: 쓴 게시물 각도의 평균 방향. 한쪽 제품에만 나온 태그는 그 호 가까이, 두루 나온 태그는 가운데
  const all = M.tags.map((t) => {
    let vx = 0, vy = 0; for (const p of t.posts) { const a = RING.ang.get(p.id); vx += Math.cos(a); vy += Math.sin(a); }
    vx /= t.posts.length || 1; vy /= t.posts.length || 1;
    t.fs = Math.round(13 + (NARROW ? 3 : 5) * Math.sqrt(t.count / 29));
    const tn = NODE.get(t.id); if (tn) tn.text.style.fontSize = `${t.fs}px`;
    const w = textW(t.label, t.fs, t.count >= 10 ? 600 : 400) + (t.avoid ? 14 : 0);
    return { t, x: vx * R * 0.74, y: vy * R * 0.74, w: w + 8, h: t.fs + 6 };
  });
  for (const b of all) T.set(b.t.id, [b.x, b.y]);
  const boxes = all.filter((b) => !NARROW || b.t.count >= 6 || b.t.avoid);
  for (let it = 0; it < 240; it++) {
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const ox = (a.w + b.w) / 2 - Math.abs(a.x - b.x), oy = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
      if (ox > 0 && oy > 0) { if (ox < oy) { const m = (ox / 2) * Math.sign(a.x - b.x || 1); a.x += m; b.x -= m; } else { const m = (oy / 2) * Math.sign(a.y - b.y || 1); a.y += m; b.y -= m; } }
    }
    for (const b of boxes) { const lim = R * 0.9; const d = Math.hypot(b.x + Math.sign(b.x) * b.w / 2, b.y); if (d > lim) { const k = lim / d; b.x *= k; b.y *= k; } }
  }
  for (const b of boxes) T.set(b.t.id, [b.x, b.y]);
  return T;
}

function treeLayout(fk) {
  const T = ringLayout(); // 꺼지는 노드는 고리 자리에서 사라진다
  const F = M.fams[fk];
  const n = F.posts.length, g = F.groups.length;
  const wide = W >= 640;
  const GG = wide ? 4 : 26;
  const rowH = wide ? clamp((H - 104 - (g - 1) * GG) / n, 18, 30) : 26;
  const total = n * rowH + (g - 1) * GG;
  let y = Math.max(-total / 2, -H / 2 + (wide ? 56 : 104)) + rowH / 2;
  const left = -W / 2;
  const xInf = wide ? left + W * 0.33 : left + 22;
  const xPost = wide ? left + W * 0.45 : left + 40;
  for (const gr of F.groups) {
    const y0 = y;
    for (const p of gr.posts) { T.set(p.id, [xPost, y]); y += rowH; }
    const ym = (y0 + y - rowH) / 2;
    T.set(gr.id, [xInf, ym]);
    T.set('lbl:' + gr.id, wide ? [xInf - 12, ym] : [xPost + 12, y0 - 17]);
    y += GG;
  }
  const top = T.get(F.groups[0].posts[0].id)[1];
  const prodY = wide ? 0 : top - (rowH + 40);
  const ws = F.prodObjs.map((p) => chipW(p));
  let cx = left + 28;
  F.prodObjs.forEach((p, i) => {
    if (wide) T.set(p.id, [left + 28 + ws[i] / 2, prodY + (F.prodObjs.length > 1 ? (i ? 15 : -15) : 0)]);
    else { T.set(p.id, [cx + ws[i] / 2, prodY]); cx += ws[i] + 6; }
  });
  const maxW = Math.max(...ws);
  T.set('anc:' + fk, wide ? [left + 28 + maxW, prodY] : [cx - 6, prodY + 12]);
  if (wide) { T.set('hub:' + fk, [left + 28 + maxW + (xInf - left - 28 - maxW) * 0.32, prodY]); T.set('note:V', [left + 28, prodY + 44]); }
  else { T.set('hub:' + fk, [xInf, prodY + 22]); T.set('note:V', [cx + 4, prodY]); }
  TREE.metaX = W / 2 - 24; TREE.titleX = xPost + 12; TREE.wide = wide; TREE.rowH = rowH;
  TREE.titleMax = wide ? (W >= 900 ? TREE.metaX - 96 - TREE.titleX : W / 2 - 20 - TREE.titleX) : W / 2 - 16 - TREE.titleX;
  TREE.infMax = wide ? xInf - 24 - (left + 28 + maxW + 24) : W - 64;
  TREE.top = Math.min(top - rowH, prodY - 30); TREE.bottom = y;
  return T;
}
const TREE = {};

function chipW(p) { return textW(p.short, 13, p.count ? 600 : 500) + (p.count ? textW(String(p.count), 13, 450) + 26 : 0) + 16; }

/* ---------------- 움직임: 감쇠 스프링(k 170, c 22, 넘침 1% 미만) ---------------- */
const SPR = { k: 170, c: 22 };
function spring(t) {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(SPR.k), z = SPR.c / (2 * w0), wd = w0 * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t));
}
let animT0 = 0, animOn = false, raf = 0;
const cam = { x: 0, y: 0, k: 1, fx: 0, fy: 0, fk: 1, tx: 0, ty: 0, tk: 1, t0: 0, on: false };

function applyLayout(T, animate) {
  const now = performance.now();
  const instant = !animate || reduce();
  for (const [id, v] of T) {
    const p = pt(id);
    p.fx = p.x; p.fy = p.y; p.tx = v[0]; p.ty = v[1];
    p.d = 0;
    if (instant) { p.x = p.tx; p.y = p.ty; }
  }
  // 아래로 갈수록 조금 늦게: 위에서 아래로 쏟아지는 순서
  const ys = [...T.entries()].filter(([id]) => M.byId.get(id)?.kind === 'post').map(([, v]) => v[1]);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (const [id, v] of T) if (M.byId.get(id)?.kind === 'post') pt(id).d = y1 > y0 ? ((v[1] - y0) / (y1 - y0)) * 140 : 0;
  if (!instant) { animT0 = now; animOn = true; canvas.classList.add('is-moving'); }
  kick();
}
function setCam(x, y, k, animate) {
  if (!animate || reduce()) { Object.assign(cam, { x, y, k, on: false }); kick(); return; }
  Object.assign(cam, { fx: cam.x, fy: cam.y, fk: cam.k, tx: x, ty: y, tk: k, t0: performance.now(), on: true });
  kick();
}
function kick() { if (!raf) raf = requestAnimationFrame(frame); }

let frames = [];
function frame(now) {
  raf = 0;
  let more = false;
  if (animOn) {
    let done = true;
    for (const p of P.values()) {
      const e = spring((now - animT0 - p.d) / 1000);
      p.x = p.fx + (p.tx - p.fx) * e; p.y = p.fy + (p.ty - p.fy) * e;
      if (now - animT0 - p.d < 700) done = false;
    }
    if (done) { for (const p of P.values()) { p.x = p.tx; p.y = p.ty; } animOn = false; canvas.classList.remove('is-moving'); updateLabels(); }
    more = more || !done;
  }
  if (cam.on) {
    const e = spring((now - cam.t0) / 1000);
    cam.x = cam.fx + (cam.tx - cam.fx) * e; cam.y = cam.fy + (cam.ty - cam.fy) * e; cam.k = cam.fk + (cam.tk - cam.fk) * e;
    if (now - cam.t0 > 700) { cam.x = cam.tx; cam.y = cam.ty; cam.k = cam.tk; cam.on = false; updateLabels(); } else more = true;
  }
  draw();
  if (window.__fps) frames.push(now);
  if (more) kick();
}

/* ---------------- 그리기 ---------------- */
let canvas, L = {};
const E = []; // 엣지 {el, kind, pts:[ids], beta, a, b}
const NODE = new Map(); // id -> {el, kind}
const LABEL = []; // {el, id, kind}
const ARC = []; // {el, gr}

const sx = (p) => W / 2 + cam.x + p.x * cam.k;
const sy = (p) => H / 2 + cam.y + p.y * cam.k;

function glyph(fmt, r, parent, cls = 'gly') {
  if (fmt === 'carousel') return svgEl('rect', { class: cls, x: -r * 0.9, y: -r * 0.9, width: r * 1.8, height: r * 1.8, rx: 1 }, parent);
  if (fmt === 'reel') { const a = r * 1.15; return svgEl('path', { class: cls, d: `M${-a * 0.7},${-a}L${a * 1.05},0L${-a * 0.7},${a}Z` }, parent); }
  return svgEl('circle', { class: cls, r }, parent);
}
const glyphSvg = (fmt) => fmt === 'carousel' ? '<svg viewBox="-6 -6 12 12" aria-hidden="true"><rect x="-4" y="-4" width="8" height="8" rx="1"/></svg>'
  : fmt === 'reel' ? '<svg viewBox="-6 -6 12 12" aria-hidden="true"><path d="M-3.4,-4.8L5,0L-3.4,4.8Z"/></svg>' : '<svg viewBox="-6 -6 12 12" aria-hidden="true"><circle r="4.4"/></svg>';

function buildScene(T0) {
  canvas = $('#canvas');
  L = { edges: $('#l-edges'), pulse: $('#l-pulse'), arcs: $('#l-arcs'), nodes: $('#l-nodes'), labels: $('#l-labels') };
  const addE = (kind, ids, beta, extra = {}) => {
    const el = svgEl('path', { class: `e e--${kind}${extra.cls ? ' ' + extra.cls : ''}` }, L.edges);
    E.push({ el, kind, ids, beta, ...extra });
  };
  for (const pr of M.prods) addE('carry', [M.company.id, pr.id], 1, { a: M.company.id, b: pr.id, cls: pr.count ? '' : 'is-empty' });
  for (const p of M.posts) for (const slug of p.prods) addE('feat', ['anc:' + p.fam, 'hub:' + p.fam, p.group.id, p.id], 0.86, { a: 'product:' + slug, b: p.id });
  // 태그 묶음: 먼 태그는 제품 갈래 허브를 거쳐 휘고, 그룹 가까이 있는 태그는 바로 들어간다
  const dist = (a, b) => Math.hypot(T0.get(a)[0] - T0.get(b)[0], T0.get(a)[1] - T0.get(b)[1]);
  for (const t of M.tags) for (const p of t.posts) addE('tag', dist(t.id, p.group.id) < dist(t.id, 'hub:' + p.fam) ? [t.id, p.group.id, p.id] : [t.id, 'hub:' + p.fam, p.group.id, p.id], 0.8, { a: t.id, b: p.id });
  for (const pr of M.pairs) addE('pair', pr.a.group === pr.b.group ? [pr.a.id, pr.a.group.id, pr.b.id] : [pr.a.id, pr.a.group.id, pr.b.group.id, pr.b.id], 0.9, { a: pr.a.id, b: pr.b.id });
  for (const inf of M.infs.values()) if (inf.groups.length > 1) addE('cross', [inf.groups[0].id, M.company.id, inf.groups[1].id], 0.9, { a: inf.groups[0].id, b: inf.groups[1].id, inf: inf.id });

  // 인플루언서 호, 빈 구간
  for (const gr of M.groups) if (gr.posts.length > 1) { const el = svgEl('path', { class: 'arc' }, L.arcs); ARC.push({ el, gr }); }
  RING.emptyEl = svgEl('path', { class: 'arc arc--empty' }, L.arcs);

  // 회사
  const co = svgEl('g', { class: 'n co', 'data-id': M.company.id }, L.nodes);
  svgEl('circle', { r: 7 }, co); svgEl('circle', { class: 'in', r: 2.5 }, co); svgEl('circle', { class: 'hit', r: 14 }, co);
  NODE.set(M.company.id, { el: co });
  // 제품 배지
  for (const p of M.prods) {
    const g = svgEl('g', { class: `n badge${p.count ? '' : ' badge--empty'}`, 'data-id': p.id }, L.nodes);
    const w = chipW(p), h = 24;
    svgEl('rect', { class: 'b', x: -w / 2, y: -h / 2, width: w, height: h, rx: 2 }, g);
    const tw = textW(p.short, 13, p.count ? 600 : 500);
    const t = svgEl('text', { x: -w / 2 + 8, y: 0.5 }, g); t.textContent = p.short;
    if (p.count) {
      const lx = -w / 2 + 8 + tw + 8;
      svgEl('line', { x1: lx, x2: lx, y1: -h / 2 + 5, y2: h / 2 - 5 }, g);
      const c = svgEl('text', { class: 'c', x: lx + 7, y: 0.5 }, g); c.textContent = p.count;
    }
    NODE.set(p.id, { el: g, w });
  }
  // 게시물
  for (const p of M.posts) {
    const g = svgEl('g', { class: 'n n--post', 'data-id': p.id }, L.nodes);
    svgEl('circle', { class: 'hit', r: 11 }, g);
    glyph(p.fmt, p.r, g);
    NODE.set(p.id, { el: g });
  }
  // 태그(글자가 노드)
  for (const t of M.tags) {
    const g = svgEl('g', { class: 'n n--tag', 'data-id': t.id }, L.nodes);
    const tx = svgEl('text', { class: `t t--tag${t.count >= 10 ? ' is-common' : ''}`, 'text-anchor': 'middle', style: `font-size:${t.fs}px` }, g);
    tx.textContent = t.label;
    if (t.avoid) { const w = textW(t.label, t.fs); svgEl('path', { class: 'avoid', d: 'M0,-4.5L4.5,0L0,4.5L-4.5,0Z', transform: `translate(${(w / 2 + 9).toFixed(1)} 0)` }, g); }
    NODE.set(t.id, { el: g, text: tx });
  }
  // 글자
  const addL = (id, kind, cls, text) => { const el = svgEl('text', { class: `t ${cls}` }, L.labels); el.textContent = text; LABEL.push({ el, id, kind }); return el; };
  for (const gr of M.groups) addL('lbl:' + gr.id, 'inf', 't--inf', gr.inf);
  for (const p of M.posts) addL(p.id, 'post', 't--post', p.title);
  for (const p of M.posts) addL(p.id, 'meta', 't--meta', p.date);
  addL('note:V', 'noteV', 't--note', '34건 모두 함께');
  addL('note:empty', 'noteEmpty', 't--note', '발사믹 4종은 게시물 없음');
  addL(M.company.id, 'co', 't--note', '바나플레이스');

  // 들어오는 순서: 12시부터 시계 방향
  for (const p of M.posts) {
    const a = RING.ang.get(p.id); const f = (((a + Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI);
    NODE.get(p.id).el.style.setProperty('--d', `${Math.round(60 + f * 560)}ms`);
    p.enterF = f;
  }
  for (const e of E) if (e.kind === 'feat' || e.kind === 'carry') { const b = M.byId.get(e.b); e.el.setAttribute('pathLength', '1'); e.el.style.setProperty('--d', `${Math.round(e.kind === 'carry' ? 120 : 320 + (b.enterF || 0) * 380)}ms`); }
  for (const a of ARC) { a.el.setAttribute('pathLength', '1'); a.el.style.setProperty('--d', `${Math.round(200 + (a.gr.posts[0].enterF || 0) * 560)}ms`); }
  for (const l of LABEL) l.el.style.setProperty('--d', `${l.kind === 'inf' ? 760 + (M.byId.get(l.id.slice(4))?.posts[0].enterF || 0) * 300 : 900}ms`);
}

/* 묶음 곡선: 곧게 펴기(beta) + 균일 3차 B-스플라인. d3-shape curveBundle과 같은 계산 */
function bundle(pts, beta) {
  const n = pts.length - 1, [x0, y0] = pts[0], [xn, yn] = pts[n];
  const q = pts.map(([x, y], i) => [beta * x + (1 - beta) * (x0 + ((xn - x0) * i) / n), beta * y + (1 - beta) * (y0 + ((yn - y0) * i) / n)]);
  if (q.length === 2) return `M${q[0][0].toFixed(1)},${q[0][1].toFixed(1)}L${q[1][0].toFixed(1)},${q[1][1].toFixed(1)}`;
  let d = `M${q[0][0].toFixed(1)},${q[0][1].toFixed(1)}`;
  let ax = q[0][0], ay = q[0][1], bx = q[1][0], by = q[1][1];
  d += `L${((5 * ax + bx) / 6).toFixed(1)},${((5 * ay + by) / 6).toFixed(1)}`;
  for (let i = 2; i < q.length; i++) {
    const [x, y] = q[i];
    d += `C${((2 * ax + bx) / 3).toFixed(1)},${((2 * ay + by) / 3).toFixed(1)} ${((ax + 2 * bx) / 3).toFixed(1)},${((ay + 2 * by) / 3).toFixed(1)} ${((ax + 4 * bx + x) / 6).toFixed(1)},${((ay + 4 * by + y) / 6).toFixed(1)}`;
    ax = bx; ay = by; bx = x; by = y;
  }
  d += `C${((2 * ax + bx) / 3).toFixed(1)},${((2 * ay + by) / 3).toFixed(1)} ${((ax + 2 * bx) / 3).toFixed(1)},${((ay + 2 * by) / 3).toFixed(1)} ${((ax + 4 * bx + bx) / 6).toFixed(1)},${((ay + 4 * by + by) / 6).toFixed(1)}`;
  d += `L${bx.toFixed(1)},${by.toFixed(1)}`;
  return d;
}

function edgeVisible(e) {
  if (e.el.classList.contains('is-off')) return false;
  if (e.kind === 'tag' || e.kind === 'pair' || e.kind === 'cross') return e.el.classList.contains('is-hot');
  return true;
}

function draw() {
  // 노드 위치
  for (const [id, n] of NODE) {
    const p = P.get(id); if (!p) continue;
    n.el.setAttribute('transform', `translate(${sx(p).toFixed(1)} ${sy(p).toFixed(1)})`);
  }
  // 엣지
  for (const e of E) {
    if (!edgeVisible(e)) continue;
    const pts = e.ids.map((id) => { const p = P.get(id); return [sx(p), sy(p)]; });
    e.d = bundle(pts, e.beta);
    e.el.setAttribute('d', e.d);
    if (e.pulse) e.pulse.setAttribute('d', e.d);
  }
  // 호: 인플루언서 그룹 게시물 바깥쪽 2px
  const ring = !S.focus;
  for (const a of ARC) {
    if (!ring) continue;
    const ps = a.gr.posts.map((p) => P.get(p.id));
    const rr = R * cam.k;
    const cx = W / 2 + cam.x, cy = H / 2 + cam.y;
    const angs = ps.map((p) => Math.atan2(p.y, p.x));
    let a0 = angs[0], a1 = angs[angs.length - 1];
    if (a1 < a0 - Math.PI) a1 += 2 * Math.PI;
    const pad = 0;
    a0 -= pad; a1 += pad;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    a.el.setAttribute('d', `M${(cx + rr * Math.cos(a0)).toFixed(1)},${(cy + rr * Math.sin(a0)).toFixed(1)}A${rr.toFixed(1)},${rr.toFixed(1)} 0 ${large} 1 ${(cx + rr * Math.cos(a1)).toFixed(1)},${(cy + rr * Math.sin(a1)).toFixed(1)}`);
  }
  if (ring) {
    const rr = R * cam.k, cx = W / 2 + cam.x, cy = H / 2 + cam.y, [a0, a1] = RING.empty;
    RING.emptyEl.setAttribute('d', `M${(cx + rr * Math.cos(a0)).toFixed(1)},${(cy + rr * Math.sin(a0)).toFixed(1)}A${rr},${rr} 0 0 1 ${(cx + rr * Math.cos(a1)).toFixed(1)},${(cy + rr * Math.sin(a1)).toFixed(1)}`);
  }
  // 글자
  for (const l of LABEL) {
    if (l.el.classList.contains('is-off')) continue;
    placeLabel(l);
  }
  // 키보드 초점 고리
  const kf = $('#kfocus');
  if (S.kb && P.get(S.kb) && NODE.get(S.kb)) {
    const p = P.get(S.kb), n = NODE.get(S.kb);
    let w = 22, h = 22;
    if (n.w) { w = n.w + 8; h = 32; }
    const it = M.byId.get(S.kb);
    if (it.kind === 'tag') { w = textW(it.label, it.fs) + 12; h = it.fs + 12; }
    kf.setAttribute('x', (sx(p) - w / 2).toFixed(1)); kf.setAttribute('y', (sy(p) - h / 2).toFixed(1)); kf.setAttribute('width', w); kf.setAttribute('height', h);
    kf.classList.add('is-on');
  } else if (S.kb && M.byId.get(S.kb)?.kind === 'group') {
    const l = LABEL.find((x) => x.id === 'lbl:' + S.kb); const b = l?.el.getBBox?.();
    if (b) { kf.setAttribute('x', b.x - 4); kf.setAttribute('y', b.y - 3); kf.setAttribute('width', b.width + 8); kf.setAttribute('height', b.height + 6); kf.removeAttribute('transform'); kf.setAttribute('transform', l.el.getAttribute('transform') || ''); kf.classList.add('is-on'); }
  } else kf.classList.remove('is-on');
  if (S.kb && M.byId.get(S.kb)?.kind !== 'group') kf.removeAttribute('transform');
  // 판 점 격자도 함께 움직인다
  const gs = 24 * cam.k;
  $('#stage').style.backgroundSize = `${gs}px ${gs}px`;
  $('#stage').style.backgroundPosition = `${(W / 2 + cam.x) % gs}px ${(H / 2 + cam.y) % gs}px`;
  $('#zval').textContent = `${Math.round(cam.k * 100)}%`;
  if (TIP.id) placeTip();
}

function placeLabel(l) {
  const el = l.el;
  if (l.kind === 'inf') {
    const gid = l.id.slice(4), gp = P.get(l.id);
    if (!S.focus) {
      const a = RING.ang.get(gid);
      const rr = R * cam.k + 16, x = W / 2 + cam.x + rr * Math.cos(a), y = H / 2 + cam.y + rr * Math.sin(a);
      const flip = Math.cos(a) < 0; const deg = (a * 180) / Math.PI + (flip ? 180 : 0);
      el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(2)})`);
      el.setAttribute('text-anchor', flip ? 'end' : 'start');
    } else {
      el.setAttribute('transform', `translate(${sx(gp).toFixed(1)} ${sy(gp).toFixed(1)})`);
      el.setAttribute('text-anchor', TREE.wide ? 'end' : 'start');
    }
    return;
  }
  if (l.kind === 'post' || l.kind === 'meta') {
    const p = P.get(l.id);
    if (S.focus) {
      if (l.kind === 'post') { el.setAttribute('transform', `translate(${(sx(p) + 12).toFixed(1)} ${sy(p).toFixed(1)})`); el.setAttribute('text-anchor', 'start'); }
      else { el.setAttribute('transform', `translate(${(W - 24).toFixed(1)} ${sy(p).toFixed(1)})`); el.setAttribute('text-anchor', 'end'); }
    } else {
      const a = RING.ang.get(l.id); const rr = R * cam.k + 15;
      const x = W / 2 + cam.x + rr * Math.cos(a), y = H / 2 + cam.y + rr * Math.sin(a);
      const flip = Math.cos(a) < 0; const deg = (a * 180) / Math.PI + (flip ? 180 : 0);
      el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(2)})`);
      el.setAttribute('text-anchor', flip ? 'end' : 'start');
    }
    return;
  }
  const p = P.get(l.id);
  if (!p) return;
  let dx = 0, dy = 0, anchor = 'middle';
  if (l.kind === 'co') dy = 20;
  if (l.kind === 'noteV') anchor = S.focus ? 'start' : 'middle';
  el.setAttribute('transform', `translate(${(sx(p) + dx).toFixed(1)} ${(sy(p) + dy).toFixed(1)})`);
  el.setAttribute('text-anchor', anchor);
}

/* 보이기 규칙(의미 확대). 판 모드·초점·확대 배율로 정한다 */
function updateVisibility() {
  const F = S.focus, topic = S.mode === 'topic' && !F;
  canvas.classList.toggle('is-topic', topic);
  $('#stage').classList.toggle('is-focus', !!F);
  const famOn = (fam) => !F || fam === F;
  for (const p of M.posts) {
    const n = NODE.get(p.id).el;
    n.classList.toggle('is-off', !famOn(p.fam));
    n.classList.toggle('is-filtered', !passes(p));
  }
  for (const pr of M.prods) NODE.get(pr.id).el.classList.toggle('is-off', topic || (F ? pr.fam !== F : false));
  NODE.get(M.company.id).el.classList.toggle('is-off', topic || !!F);
  for (const t of M.tags) NODE.get(t.id).el.classList.toggle('is-off', !topic);
  for (const e of E) {
    let off = false;
    if (e.kind === 'carry') off = topic || !!F;
    if (e.kind === 'feat') { const p = M.byId.get(e.b); off = topic || !famOn(p.fam) || !passes(p); }
    if (e.kind === 'tag') off = !topic || !passes(M.byId.get(e.b));
    if (e.kind === 'pair') off = !famOn(M.byId.get(e.a).fam);
    if (e.kind === 'cross') off = !!F;
    e.el.classList.toggle('is-off', off);
  }
  for (const a of ARC) { a.el.classList.toggle('is-off', !!F); a.el.classList.toggle('is-filtered', !a.gr.posts.some(passes)); }
  RING.emptyEl.classList.toggle('is-off', !!F || topic);
  updateLabels();
}

function updateLabels() {
  const F = S.focus, topic = S.mode === 'topic' && !F;
  const k = cam.k;
  const ringPosts = !F && k * RING.slotPx >= 30; // 크게 당기면 고리에서도 게시물 이름
  const infOn = !F ? (!ringPosts && k * RING.slotPx >= 14.5) : true;
  for (const l of LABEL) {
    let on = false;
    if (l.kind === 'inf') {
      const gr = M.byId.get(l.id.slice(4));
      on = F ? gr.fam === F : infOn;
      if (on) {
        const inf = M.infs.get(gr.inf);
        l.el.textContent = F ? fit(inf.display, TREE.infMax, 13) : gr.inf;
      }
      l.el.classList.toggle('t--grp-head', !!F && !TREE.wide);
    } else if (l.kind === 'post') {
      const p = M.byId.get(l.id);
      on = F ? p.fam === F : ringPosts;
      if (on) l.el.textContent = F ? fit(p.title, TREE.titleMax, 13) : fit(p.title, 120, 13);
    } else if (l.kind === 'meta') {
      const p = M.byId.get(l.id); on = !!F && p.fam === F && TREE.wide && W >= 900;
    } else if (l.kind === 'noteV') on = !topic && (!F || F === 'V') && (F || !NARROW || k >= 1.3);
    else if (l.kind === 'noteEmpty') on = !topic && !F;
    else if (l.kind === 'co') on = !topic && !F && R * k >= 220;
    l.el.classList.toggle('is-off', !on);
  }
  // 좁은 판 조감에서는 빈 제품 배지를 접고 "발사믹 4종은 게시물 없음" 한 줄만. 당기면 나온다
  for (const pr of M.prods) if (!pr.count) NODE.get(pr.id).el.classList.toggle('is-off', topic || !!F || (NARROW && k < 1.4));
  // 좁은 판 주제 보기: 6건 이상 태그와 피할 표현만, 당기면 나머지
  for (const t of M.tags) NODE.get(t.id).el.classList.toggle('is-off', !topic || (NARROW && k < 1.6 && t.count < 6 && !t.avoid && t.id !== S.sel));
  draw();
}

/* ---------------- 강조(가리키기·고르기) ---------------- */
function neighborhood(id) {
  const hot = new Set(); const it = M.byId.get(id); if (!it) return hot;
  hot.add(id);
  const addPost = (p, withProd = true) => { hot.add(p.id); hot.add(p.group.id); hot.add('lbl:' + p.group.id); if (withProd) p.prods.forEach((s) => hot.add('product:' + s)); };
  if (it.kind === 'post') { addPost(it); it.pairs.forEach((q) => addPost(q, false)); if (S.mode === 'topic') it.tagIds.forEach((t) => hot.add(t)); }
  if (it.kind === 'product') it.posts.forEach((p) => addPost(p, false));
  if (it.kind === 'group') { const inf = M.infs.get(it.inf); inf.groups.forEach((g) => g.posts.forEach((p) => addPost(p))); hot.add(inf.id); }
  if (it.kind === 'influencer') { it.groups.forEach((g) => g.posts.forEach((p) => addPost(p))); }
  if (it.kind === 'tag') it.posts.forEach((p) => addPost(p, false));
  if (it.kind === 'overview') it.posts.forEach((p) => addPost(p, false));
  if (it.kind === 'company') M.prods.forEach((p) => hot.add(p.id));
  return hot;
}
function edgeHot(e, hot, id) {
  const it = M.byId.get(id);
  if (!it) return false;
  if (e.kind === 'feat') {
    if (it.kind === 'post') return e.b === id || (it.pairs.some((q) => q.id === e.b) && false);
    if (it.kind === 'product') return e.a === id;
    if (it.kind === 'group' || it.kind === 'influencer' || it.kind === 'overview') return hot.has(e.b);
    return false;
  }
  if (e.kind === 'tag') return (it.kind === 'tag' && e.a === id) || (it.kind === 'post' && S.mode === 'topic' && e.b === id);
  if (e.kind === 'pair') return it.kind === 'post' && (e.a === id || e.b === id);
  if (e.kind === 'cross') { const inf = it.kind === 'group' ? 'influencer:' + it.inf : it.id; return e.inf === inf; }
  if (e.kind === 'carry') return it.kind === 'company' || e.b === id;
  return false;
}
function setHot() {
  const id = S.hover || S.sel;
  const hot = id ? neighborhood(id) : null;
  canvas.classList.toggle('has-hot', !!hot);
  for (const [nid, n] of NODE) {
    n.el.classList.toggle('is-hot', !!hot && hot.has(nid));
    n.el.classList.toggle('is-sel', nid === S.sel);
    n.el.classList.toggle('is-hover', nid === S.hover && nid !== S.sel);
  }
  for (const l of LABEL) {
    const lid = l.kind === 'inf' ? l.id.slice(4) : l.id;
    l.el.classList.toggle('is-hot', !!hot && (hot.has(l.id) || hot.has(lid)));
    l.el.classList.toggle('is-sel', lid === S.sel || (l.kind === 'inf' && M.byId.get(lid)?.inf && 'influencer:' + M.byId.get(lid).inf === S.sel));
  }
  for (const a of ARC) a.el.classList.toggle('is-hot', !!hot && hot.has(a.gr.id));
  // 흐름: 강조된 묶음에만, 최대 60줄
  L.pulse.replaceChildren();
  let np = 0;
  for (const e of E) {
    const h = !!hot && edgeHot(e, hot, id);
    e.el.classList.toggle('is-hot', h);
    e.pulse = null;
    if (h && (e.kind === 'feat' || e.kind === 'tag') && np < 60 && !e.el.classList.contains('is-off')) {
      e.pulse = svgEl('path', { class: 'pulse', pathLength: 1, style: `animation-delay:${(-(np * 0.37) % 1.8).toFixed(2)}s` }, L.pulse); np++;
    }
  }
  draw();
}

/* ---------------- 떠 있는 설명 ---------------- */
const TIP = { id: null };
function showTip(id) {
  const tip = $('#tip'); const it = M.byId.get(id);
  if (!it || !P.get(it.kind === 'group' ? 'lbl:' + id : id)) return hideTip();
  TIP.id = id;
  let html = '', text = true;
  if (it.kind === 'post') {
    text = false;
    html = `${it.thumb ? `<img class="tip__img" src="${esc(it.thumb)}" alt="">` : '<span class="tip__img"></span>'}<div><p class="tip__t">${esc(it.title)}</p><p class="tip__s">${esc(it.infName)}</p>
      <dl><dt>형식</dt><dd>${FORMAT_LONG[it.fmt]}</dd><dt>게시일</dt><dd>${it.date}</dd><dt>좋아요</dt><dd>${nf(it.likes)}</dd></dl></div>`;
  } else if (it.kind === 'product') html = `<div><p class="tip__t">${esc(it.name)}</p><p class="tip__s">${it.count ? `게시물 ${it.count}건, 인플루언서 ${new Set(it.posts.map((p) => p.inf)).size}명` : '게시물 없음'}</p></div>`;
  else if (it.kind === 'group') { const inf = M.infs.get(it.inf); html = `<div><p class="tip__t">${esc(inf.display)}</p><p class="tip__s">${esc(inf.slug)}, 게시물 ${inf.posts.length}건</p></div>`; }
  else if (it.kind === 'tag') html = `<div><p class="tip__t">${esc(it.label)}</p><p class="tip__s">게시물 ${it.count}건${it.avoid ? ', 회사 피할 표현' : ''}</p></div>`;
  else if (it.kind === 'company') html = `<div><p class="tip__t">바나플레이스</p><p class="tip__s">제품 7종 수입</p></div>`;
  tip.className = `tip${text ? ' tip--text' : ''}`;
  tip.innerHTML = html; tip.hidden = false;
  placeTip();
  requestAnimationFrame(() => tip.classList.add('is-on'));
}
function placeTip() {
  const tip = $('#tip'); const it = M.byId.get(TIP.id); if (!it) return;
  const p = P.get(it.kind === 'group' ? 'lbl:' + it.id : it.id); if (!p) return;
  let x = sx(p), y = sy(p);
  if (it.kind === 'group' && !S.focus) { const a = RING.ang.get(it.id); x = W / 2 + cam.x + (R * cam.k + 60) * Math.cos(a); y = H / 2 + cam.y + (R * cam.k + 60) * Math.sin(a); }
  const tw = tip.offsetWidth || 272, th = tip.offsetHeight || 100;
  let lx = x + 16, ly = y - th / 2;
  if (lx + tw > W - 12) lx = x - 16 - tw;
  lx = clamp(lx, 8, W - tw - 8); ly = clamp(ly, 8, H - th - 8);
  tip.style.left = `${lx}px`; tip.style.top = `${ly}px`;
}
function hideTip() { TIP.id = null; const t = $('#tip'); t.classList.remove('is-on'); t.hidden = true; }

/* ---------------- 상호작용 ---------------- */
function hover(id) {
  if (S.hover === id) return;
  S.hover = id;
  setHot();
  $$('.insp [data-node]').forEach((b) => b.classList.toggle('is-hover', !!id && b.dataset.node === id));
  if (id && !isTouch) showTip(id); else hideTip();
}
let isTouch = false;

function select(id, { announce = true, keepFocus = false } = {}) {
  const it = id ? M.byId.get(id) : null;
  if (it?.kind === 'group') id = 'influencer:' + it.inf;
  S.sel = id;
  if (id && M.byId.get(id).kind === 'tag' && S.mode !== 'topic' ) setMode('topic', false);
  setHot(); renderInsp(); writeHash();
  if (announce && id) say(describe(id));
}
const isNarrowLayout = () => matchMedia('(max-width: 64rem)').matches;

function focusFam(fk, animate = true) {
  S.focus = fk;
  if (fk) S.mode = 'product';
  syncMode();
  const T = fk ? treeLayout(fk) : ringLayout();
  updateVisibility();
  applyLayout(T, animate);
  setCam(0, fk ? treeCamY() : 0, 1, animate);
  const crumb = $('#crumb');
  if (fk) { crumb.hidden = false; crumb.innerHTML = `<button type="button" class="crumb-back" data-act="unfocus"><span class="ic i-left" aria-hidden="true"></span>전체</button><span class="crumb-cur">${esc(M.fams[fk].name)}</span>`; }
  else crumb.hidden = true;
  setHot(); renderInsp(); writeHash();
}

function setMode(m, render = true) {
  S.mode = m;
  if (m === 'topic' && S.focus) { S.focus = null; applyLayout(ringLayout(), true); setCam(0, 0, 1, true); $('#crumb').hidden = true; }
  if (m === 'product' && S.sel && M.byId.get(S.sel)?.kind === 'tag') S.sel = null;
  syncMode(); updateVisibility();
  if (render) { setHot(); renderInsp(); writeHash(); renderList(); }
}
function syncMode() { $$('#mode [data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === S.mode))); }

function activate(id) {
  const it = M.byId.get(id); if (!it) return;
  if (it.kind === 'product' && it.count) { S.sel = null; focusFam(it.fam); say(`${it.name} 펼침. 게시물 ${it.count}건`); return; }
  select(id);
}

function describe(id) {
  const it = M.byId.get(id); if (!it) return '';
  if (it.kind === 'post') return `게시물 ${it.title}, ${it.infName}, ${it.date}, ${FORMAT[it.fmt]}, 좋아요 ${it.likes}`;
  if (it.kind === 'product') return `제품 ${it.name}, ${it.count ? `게시물 ${it.count}건` : '게시물 없음'}`;
  if (it.kind === 'group') return `인플루언서 ${M.infs.get(it.inf).display}, 이 제품 게시물 ${it.posts.length}건`;
  if (it.kind === 'influencer') return `인플루언서 ${it.display}, 게시물 ${it.posts.length}건`;
  if (it.kind === 'tag') return `태그 ${it.label}, 게시물 ${it.count}건${it.avoid ? ', 회사 피할 표현' : ''}`;
  if (it.kind === 'company') return '바나플레이스';
  return it.label || '';
}
function say(t) { const l = $('#live'); l.textContent = ''; setTimeout(() => { l.textContent = t; }, 30); }

/* 키보드: ←→ 같은 층, ↑↓ 층 사이(제품, 인플루언서, 게시물 / 주제에서는 태그, 게시물) */
function layers() {
  const F = S.focus, topic = S.mode === 'topic' && !F;
  const posts = (F ? M.fams[F].posts : [...M.fams.T.posts, ...M.fams.V.posts]);
  const groups = F ? M.fams[F].groups : M.groups;
  if (topic) return { tag: [...M.tags].sort((a, b) => Math.atan2(P.get(a.id).y, P.get(a.id).x) - Math.atan2(P.get(b.id).y, P.get(b.id).x)).map((t) => t.id), post: posts.map((p) => p.id) };
  return { product: (F ? M.fams[F].prodObjs : M.prods).map((p) => p.id), group: groups.map((g) => g.id), post: posts.map((p) => p.id) };
}
function onKey(e) {
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'Escape', 'Home'];
  if (!keys.includes(e.key)) return;
  const Ls = layers(); const order = Object.keys(Ls);
  let cur = S.kb && M.byId.get(S.kb) ? S.kb : null;
  const kindOf = (id) => { const k = M.byId.get(id).kind; return k; };
  if (e.key === 'Escape') {
    e.preventDefault();
    if (S.sel) { select(null, { announce: false }); say('고른 것 해제'); }
    else if (S.focus) { focusFam(null); say('전체 보기'); }
    else if (S.kb) { S.kb = null; hover(null); }
    return;
  }
  if (e.key === 'Home') { e.preventDefault(); fitView(); return; }
  if (!cur) { e.preventDefault(); cur = Ls[order[0]][0]; return moveKb(cur); }
  const layer = kindOf(cur); const list = Ls[layer] || Ls[order[0]];
  const i = list.indexOf(cur);
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const d = e.key === 'ArrowRight' ? 1 : -1; return moveKb(list[(i + d + list.length) % list.length]); }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const it = M.byId.get(cur); const up = e.key === 'ArrowUp';
    let next = null;
    if (it.kind === 'post') next = up ? (S.mode === 'topic' && !S.focus ? it.tagIds.find((t) => Ls.tag?.includes(t)) : it.group.id) : null;
    else if (it.kind === 'group') next = up ? M.fams[it.fam].prodObjs[0].id : it.posts[0].id;
    else if (it.kind === 'product') next = up ? null : (it.fam ? M.fams[it.fam].groups[0].id : null);
    else if (it.kind === 'tag') next = up ? null : it.posts[0].id;
    if (next) moveKb(next); else say(up ? '가장 안쪽입니다' : '가장 바깥쪽입니다');
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(cur); }
}
function moveKb(id) {
  S.kb = id; hover(id); say(describe(id));
  // 화면 밖이면 데려온다
  const p = P.get(M.byId.get(id).kind === 'group' ? 'lbl:' + id : id);
  if (p) { const x = sx(p), y = sy(p); if (x < 40 || x > W - 40 || y < 40 || y > H - 40) setCam(cam.x - (x - W / 2), cam.y - (y - H / 2), cam.k, true); }
  draw();
}

function treeCamY() { return (TREE.bottom - TREE.top) > H - 40 ? 56 - H / 2 - TREE.top : 0; }
function fitView() {
  setCam(0, S.focus ? treeCamY() : 0, 1, true);
}
function zoomBy(f, px = W / 2, py = H / 2, animate = true) {
  const k = clamp(cam.k * f, 0.5, 4);
  const wx = (px - W / 2 - cam.x) / cam.k, wy = (py - H / 2 - cam.y) / cam.k;
  setCam(px - W / 2 - wx * k, py - H / 2 - wy * k, k, animate);
  if (!animate) updateLabels();
  else setTimeout(updateLabels, reduce() ? 0 : 260);
}

function bindCanvas() {
  const ptrs = new Map(); let drag = null, pinch = null, moved = false;
  const idAt = (t) => t.closest?.('[data-id]')?.dataset.id || null;
  canvas.addEventListener('pointerdown', (e) => {
    isTouch = e.pointerType === 'touch';
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    moved = false;
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, id: idAt(e.target) };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: cam.k }; drag = null; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]; const r = canvas.getBoundingClientRect();
      const d = Math.hypot(a.x - b.x, a.y - b.y); const k = clamp(pinch.k * (d / pinch.d), 0.5, 4);
      zoomBy(k / cam.k, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, false); moved = true; return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) > 4) { moved = true; canvas.classList.add('is-panning'); hideTip(); }
      if (moved) { cam.on = false; cam.x = drag.cx + dx; cam.y = drag.cy + dy; kick(); }
      return;
    }
    if (e.pointerType !== 'touch') { const id = idAt(e.target); hover(id && !M.byId.get(id)?.isOff ? id : null); }
  });
  const end = (e) => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (drag && !moved && ptrs.size === 0) {
      const id = drag.id;
      if (id) { S.kb = null; activate(id); if (isTouch) showTip(id); }
      else if (S.sel) select(null, { announce: false });
    }
    if (ptrs.size === 0) { drag = null; canvas.classList.remove('is-panning'); if (moved) updateLabels(); }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch' && !drag) hover(S.kb || null); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    if (S.focus && !e.ctrlKey && !e.metaKey) { cam.on = false; cam.x -= e.deltaX; cam.y -= e.deltaY; kick(); return; }
    zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top, false);
  }, { passive: false });
  canvas.addEventListener('keydown', onKey);
  canvas.addEventListener('focus', () => { if (!S.kb) { /* 첫 Tab: 안내만 */ say('관계 그래프. 화살표로 옮기고 Enter로 엽니다'); } });
  canvas.addEventListener('blur', () => { if (S.kb) { S.kb = null; hover(null); draw(); } });
  $('.zoom').addEventListener('click', (e) => {
    const b = e.target.closest('[data-zoom]'); if (!b) return;
    if (b.dataset.zoom === 'in') zoomBy(1.35); else if (b.dataset.zoom === 'out') zoomBy(1 / 1.35); else fitView();
  });
  $('#crumb').addEventListener('click', (e) => { if (e.target.closest('[data-act="unfocus"]')) { focusFam(null); canvas.focus(); } });
}

/* ---------------- 거르기 칩 ---------------- */
function renderChips() {
  const fc = (f) => M.posts.filter((p) => p.fmt === f).length;
  $('#chips').innerHTML = ['blog-post', 'carousel', 'reel'].map((f) => `<button type="button" class="chip-f" data-fmt="${f}" aria-pressed="${S.fmt.has(f)}">${glyphSvg(f).replace('<svg ', '<svg ')}${FORMAT[f]}<span class="n">${fc(f)}</span></button>`).join('')
    + '<span class="chips__sep" aria-hidden="true"></span>'
    + M.periods.map((p) => `<button type="button" class="chip-f" data-period="${p.n}" aria-pressed="${S.period === p.n}" title="${p.from}~${p.to}">구간 ${p.n}<span class="n">${p.count}</span></button>`).join('')
    + (S.fmt.size || S.period ? '<button type="button" class="chip-f chip-f--clear" data-clear>모두 보기</button>' : '');
}
function bindChips() {
  $('#chips').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const refocus = b.dataset.fmt ? `[data-fmt="${b.dataset.fmt}"]` : b.dataset.period ? `[data-period="${b.dataset.period}"]` : null;
    if (b.dataset.fmt) { S.fmt.has(b.dataset.fmt) ? S.fmt.delete(b.dataset.fmt) : S.fmt.add(b.dataset.fmt); }
    if (b.dataset.period) S.period = S.period === +b.dataset.period ? 0 : +b.dataset.period;
    if (b.hasAttribute('data-clear')) { S.fmt.clear(); S.period = 0; }
    renderChips(); updateVisibility(); setHot(); renderInsp(); renderList(); writeHash();
    const n = M.posts.filter(passes).length; say(`게시물 ${n}건 보임`);
    (refocus && $(refocus)) ? $(refocus).focus() : $('#chips .chip-f')?.focus();
  });
}

/* ---------------- 상세 칸 ---------------- */
const badgeHtml = (p) => `<span class="pbadge${p.count ? '' : ' pbadge--empty'}">${esc(p.short)}</span>`;
const plItem = (p, thumb = false) => `<li><button type="button" class="pl${thumb ? ' pl--thumb' : ''}" data-node="${p.id}" data-pick="${p.id}">${thumb ? (p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy">` : '<span></span>') : glyphSvg(p.fmt)}<span class="pl__t">${esc(p.title)}</span><span class="pl__d">${p.date}</span></button></li>`;
const postHref = (stem) => FINAL + (DETAIL_PAGE[stem] || `posts.html?q=${encodeURIComponent(stem)}`);

function famStats(fk) {
  const F = M.fams[fk]; const ps = F.posts.filter(passes);
  return { n: ps.length, inf: new Set(ps.map((p) => p.inf)).size, fmt: ['blog-post', 'carousel', 'reel'].map((f) => ps.filter((p) => p.fmt === f).length), ps };
}
function topTags(posts, n = 6, exclude = null) {
  const c = new Map();
  for (const p of posts) for (const t of p.tagIds) if (t !== exclude) c.set(t, (c.get(t) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, n).map(([id, k]) => ({ t: M.byId.get(id), k }));
}
const tchip = (t, k) => `<button type="button" class="tchip${t.avoid ? ' tchip--avoid' : ''}" data-node="${t.id}" data-pick="${t.id}">${esc(t.label)}${t.avoid ? '<span class="avoid-mark" aria-label="회사 피할 표현"></span>' : ''}<span class="n">${k}</span></button>`;
const fmtBar = (f) => { const tot = f.reduce((a, b) => a + b, 0) || 1; return `<div class="fbar" aria-hidden="true">${f.map((v, i) => v ? `<span class="b${i + 1}" style="flex:${v / tot}"></span>` : '').join('')}</div><p class="barkey"><span><i class="b1" style="background:var(--g-node)"></i>블로그 ${f[0]}</span><span><i style="background:var(--g-node-2)"></i>캐러셀 ${f[1]}</span><span><i style="background:var(--g-node-3)"></i>릴스 ${f[2]}</span></p>`; };
const filterNote = () => (S.fmt.size || S.period ? `<p class="insp-note">거르기 적용: 전체 ${M.posts.length}건 중 ${M.posts.filter(passes).length}건</p>` : '');

function renderInsp() {
  const el = $('#insp');
  const it = S.sel ? M.byId.get(S.sel) : null;
  let h = '';
  if (it?.kind === 'post') h = inspPost(it);
  else if (it?.kind === 'influencer') h = inspInf(it);
  else if (it?.kind === 'tag') h = inspTag(it);
  else if (it?.kind === 'product' && !it.count) h = inspEmpty(it);
  else if (it?.kind === 'company') h = inspDefault();
  else if (S.focus) h = inspFam(S.focus);
  else if (S.mode === 'topic') h = inspTopic();
  else h = inspDefault();
  el.innerHTML = `<div class="insp__in">${h}</div>`;
}

function inspDefault() {
  const T = famStats('T'), V = famStats('V');
  const empties = M.prods.filter((p) => !p.count);
  return `<header class="insp-head"><p class="insp-kind">제품마다 누가 무엇을 했나</p><h2>제품별 협찬</h2><p class="insp-sub">게시물 ${M.posts.filter(passes).length}건, 인플루언서 ${new Set(M.posts.filter(passes).map((p) => p.inf)).size}명. 제품을 누르면 누가 무엇을 올렸는지 펼칩니다.</p>${filterNote()}</header>
  <div>
    <button type="button" class="prow" data-node="product:trofico-4drops" data-focus="T"><span class="prow__b">${badgeHtml(M.byId.get('product:trofico-4drops'))}</span><span class="prow__nums"><span><b>${T.n}</b>게시물</span><span><b>${T.inf}</b>사람</span></span><span class="prow__name">Trofico 4DROPS</span></button>
    <button type="button" class="prow" data-node="product:vassilakis-eg200" data-focus="V"><span class="prow__b">${badgeHtml(M.byId.get('product:vassilakis-eg200'))}${badgeHtml(M.byId.get('product:vassilakis-mg200'))}</span><span class="prow__nums"><span><b>${V.n}</b>게시물</span><span><b>${V.inf}</b>사람</span></span><span class="prow__name">Vassilakis EG200, MG200</span><span class="prow__note">두 제품은 34건 모두 한 게시물에 함께 나옵니다. 따로 나온 게시물은 없습니다.</span></button>
    <div class="prow" aria-disabled="true"><span class="prow__b">${empties.map(badgeHtml).join('')}</span><span class="prow__name">발사믹 4종은 아직 협찬 게시물이 없습니다.</span></div>
  </div>
  <section class="insp-sec"><h3>형식</h3>
    <div class="fam"><div class="fam__h"><span>4DROPS</span><span class="num">${T.n}건</span></div>${fmtBar(T.fmt)}</div>
    <div class="fam"><div class="fam__h"><span>EG200, MG200</span><span class="num">${V.n}건</span></div>${fmtBar(V.fmt)}</div>
  </section>
  <section class="insp-sec"><h3>자주 쓴 주제</h3>
    <div class="fam"><div class="fam__h"><span>4DROPS</span></div><div class="tchips" style="margin-top:6px">${topTags(T.ps, 5).map((x) => tchip(x.t, x.k)).join('')}</div></div>
    <div class="fam"><div class="fam__h"><span>EG200, MG200</span></div><div class="tchips" style="margin-top:6px">${topTags(V.ps, 5).map((x) => tchip(x.t, x.k)).join('')}</div></div>
  </section>
  <section class="insp-sec"><h3>종합 페이지</h3><ul class="plist">${M.overviews.map((o) => `<li><button type="button" class="pl" data-node="${o.id}"><svg viewBox="-6 -6 12 12" aria-hidden="true"><path d="M0,-5L4.3,-2.5L4.3,2.5L0,5L-4.3,2.5L-4.3,-2.5Z"/></svg><span class="pl__t">${esc(o.label)}</span><span class="pl__d">근거 ${o.posts.length}건</span></button></li>`).join('')}</ul><p class="insp-note">가리키면 근거 게시물이 그래프에 켜집니다.</p></section>`;
}

function inspFam(fk) {
  const F = M.fams[fk]; const st = famStats(fk);
  const pr = F.prodObjs[0];
  const periods = M.periods.map((p) => `${st.ps.filter((x) => x.period === p.n).length}`);
  return `<header class="insp-head"><p class="insp-kind">제품 초점</p>
    <div class="prod-head">${pr.img ? `<img class="prod-img" src="${esc(pr.img)}" alt="${esc(pr.name)} 제품 사진">` : '<span></span>'}<div><h2>${esc(fk === 'V' ? 'Vassilakis EG200, MG200' : pr.name)}</h2><p class="insp-sub">${esc(pr.category)}</p></div></div>${filterNote()}</header>
    ${fk === 'V' ? '<p class="insp-note" style="margin:0">EG200과 MG200은 따로 두되, 34건 모두 두 제품을 함께 다룹니다.</p>' : ''}
    <dl class="stats"><div><dt>게시물</dt><dd>${st.n}</dd></div><div><dt>인플루언서</dt><dd>${st.inf}</dd></div><div><dt>좋아요 합</dt><dd>${nf(st.ps.reduce((a, p) => a + (p.likes || 0), 0))}</dd></div></dl>
    <div><h3>구간별 게시물</h3><dl class="pers">${M.periods.map((p, i) => `<div><dt title="${p.from}~${p.to}">구간 ${p.n}</dt><dd>${periods[i]}</dd><span class="pers__bar" style="--v:${periods[i] / Math.max(1, ...periods.map(Number))}"></span></div>`).join('')}</dl><p class="insp-note">게시일 사이가 14일 넘게 비면 다음 구간입니다.</p></div>
    <section class="insp-sec"><h3>누가 무엇을 <span class="n">${F.groups.length}명</span></h3>
    ${F.groups.map((g) => { const inf = M.infs.get(g.inf); const ps = g.posts; return `<div class="grp"><button type="button" class="grp__h" data-node="${g.id}" data-pick="${inf.id}"><b>${esc(inf.display)}</b><span>${esc(inf.slug)}</span></button><ul class="plist">${ps.map((p) => plItem(p)).join('')}</ul></div>`; }).join('')}
    </section>`;
}

function inspPost(p) {
  const inf = M.infs.get(p.inf);
  const per = M.periods[p.period - 1];
  return `<header class="insp-head"><p class="insp-kind">게시물</p><h2>${esc(p.title)}</h2><p class="insp-sub"><button type="button" class="linkbtn" data-pick="${inf.id}" data-node="${p.group.id}">${esc(p.infName)}</button></p></header>
    ${p.thumb ? `<img class="hero-img" src="${esc(p.thumb)}" alt="${esc(p.title)} 대표 사진">` : ''}
    <dl class="facts"><dt>제품</dt><dd>${p.prods.map((s) => esc(PRODUCT_SHORT[s])).join(', ')}</dd><dt>형식</dt><dd>${FORMAT_LONG[p.fmt]}</dd><dt>유형</dt><dd>${TYPE[p.type] || p.type}</dd><dt>게시일</dt><dd>${p.date}</dd><dt>구간</dt><dd>구간 ${p.period} (${per.from}~${per.to.slice(5)})</dd><dt>좋아요</dt><dd>${nf(p.likes)}${p.comments != null ? `, 댓글 ${nf(p.comments)}` : ''}</dd></dl>
    ${p.pairs.length ? `<section class="insp-sec"><h3>같은 협찬 번호의 짝</h3><ul class="plist">${p.pairs.map((q) => plItem(q)).join('')}</ul></section>` : ''}
    <section class="insp-sec"><h3>태그 <span class="n">${p.tags.length}</span></h3><div class="tchips">${p.tags.map((t) => { const n = M.byId.get('tag:' + t); return n ? tchip(n, n.count) : `<span class="tchip" style="cursor:default">${esc(t)}<span class="n">1</span></span>`; }).join('')}</div><p class="insp-note">숫자는 그 태그를 쓴 게시물 수. 2건 이상인 태그만 그래프에 있습니다.</p></section>
    <div class="links"><a href="${postHref(p.stem)}">게시물 위키 열기</a></div>`;
}

function inspInf(inf) {
  const fams = inf.groups.map((g) => g.fam);
  return `<header class="insp-head"><p class="insp-kind">인플루언서</p><h2>${esc(inf.display)}</h2><p class="insp-sub">${[inf.handles?.blog && `블로그 ${esc(inf.handles.blog)}`, inf.handles?.insta && `인스타 ${esc(inf.handles.insta)}`].filter(Boolean).join(', ') || esc(inf.slug)}</p></header>
    <dl class="stats"><div><dt>게시물</dt><dd>${inf.posts.length}</dd></div><div><dt>제품 갈래</dt><dd>${fams.length}</dd></div><div><dt>좋아요 합</dt><dd>${nf(inf.posts.reduce((a, p) => a + (p.likes || 0), 0))}</dd></div></dl>
    ${inf.groups.map((g) => `<section class="insp-sec"><h3>${esc(M.fams[g.fam].name)} <span class="n">${g.posts.length}건</span></h3><ul class="plist">${g.posts.map((p) => plItem(p, true)).join('')}</ul></section>`).join('')}
    ${fams.length > 1 ? '<p class="insp-note">두 제품 갈래를 모두 맡은 사람입니다. 그래프에서 두 호를 잇는 점선이 같은 사람입니다.</p>' : ''}`;
}

function inspTag(t) {
  const ps = t.posts.filter(passes);
  const nT = ps.filter((p) => p.fam === 'T').length, nV = ps.length - nT;
  const co = topTags(ps, 8, t.id);
  return `<header class="insp-head"><p class="insp-kind">주제 태그</p><h2>${esc(t.label)}</h2>${t.avoid ? '<p class="avoid-note"><span class="avoid-mark" aria-hidden="true"></span>회사 피할 표현(건강 효능 주장)</p>' : ''}${filterNote()}</header>
    <dl class="stats"><div><dt>게시물</dt><dd>${ps.length}</dd></div><div><dt>4DROPS</dt><dd>${nT}</dd></div><div><dt>EG200, MG200</dt><dd>${nV}</dd></div></dl>
    <section class="insp-sec"><h3>함께 쓴 태그</h3><div class="tchips">${co.map((x) => tchip(x.t, x.k)).join('') || '<span class="insp-note">없음</span>'}</div><p class="insp-note">숫자는 이 태그와 함께 쓴 게시물 수입니다. 소재를 묶을 때 씁니다.</p></section>
    <section class="insp-sec"><h3>게시물 <span class="n">${ps.length}</span></h3><ul class="plist">${ps.map((p) => plItem(p, true)).join('')}</ul></section>`;
}

function inspEmpty(p) {
  return `<header class="insp-head"><p class="insp-kind">제품</p><div class="prod-head">${p.img ? `<img class="prod-img" src="${esc(p.img)}" alt="${esc(p.name)} 제품 사진">` : '<span></span>'}<div><h2>${esc(p.name)}</h2><p class="insp-sub">${esc(p.category)}</p></div></div></header>
    <p class="insp-sub">아직 협찬 게시물이 없습니다. 그래프 아래쪽 점선 구간이 이 빈자리입니다.</p>`;
}

function inspTopic() {
  const ps = M.posts.filter(passes);
  const by = (pred) => M.tags.map((t) => ({ t, k: t.posts.filter((p) => passes(p) && pred(p)).length, all: t.posts.filter(passes).length })).filter((x) => x.k && x.k === x.all).sort((a, b) => b.k - a.k);
  const onlyT = by((p) => p.fam === 'T'), onlyV = by((p) => p.fam === 'V');
  const both = M.tags.map((t) => { const q = t.posts.filter(passes); return { t, k: q.length, a: q.filter((p) => p.fam === 'T').length }; }).filter((x) => x.a && x.a < x.k).sort((a, b) => b.k - a.k);
  return `<header class="insp-head"><p class="insp-kind">주제</p><h2>무엇을 다뤘나</h2><p class="insp-sub">태그 ${M.tags.length}개(2건 이상). 한 제품에만 나온 태그는 그 제품 호 가까이, 두루 나온 태그는 가운데에 놓입니다.</p>${filterNote()}</header>
    <section class="insp-sec"><h3>두 갈래 모두 <span class="n">${both.length}</span></h3><div class="tchips">${both.slice(0, 12).map((x) => tchip(x.t, x.k)).join('')}</div></section>
    <section class="insp-sec"><h3>4DROPS에만 <span class="n">${onlyT.length}</span></h3><div class="tchips">${onlyT.map((x) => tchip(x.t, x.k)).join('') || '<span class="insp-note">없음</span>'}</div></section>
    <section class="insp-sec"><h3>EG200, MG200에만 <span class="n">${onlyV.length}</span></h3><div class="tchips">${onlyV.map((x) => tchip(x.t, x.k)).join('') || '<span class="insp-note">없음</span>'}</div></section>
    <p class="insp-note">마름모 테두리는 회사가 피하는 건강 효능 표현입니다(천연위고비). 공복은 먹는 때라 해당하지 않습니다.</p>`;
}

function bindInsp() {
  const insp = $('#insp');
  insp.addEventListener('click', (e) => {
    const f = e.target.closest('[data-focus]'); if (f) { S.sel = null; focusFam(f.dataset.focus); return; }
    const b = e.target.closest('[data-pick]'); if (!b) return;
    const id = b.dataset.pick;
    const it = M.byId.get(id);
    if (it.kind === 'post' && S.focus && it.fam !== S.focus) focusFam(it.fam);
    select(id, { keepFocus: true });
    $('#insp').scrollTop = 0;
  });
  insp.addEventListener('pointerover', (e) => { const b = e.target.closest('[data-node]'); if (b && e.pointerType !== 'touch') hoverFromList(b.dataset.node); });
  insp.addEventListener('pointerout', (e) => { const b = e.target.closest('[data-node]'); if (b && !b.contains(e.relatedTarget)) hoverFromList(null); });
  insp.addEventListener('focusin', (e) => { const b = e.target.closest('[data-node]'); if (b) hoverFromList(b.dataset.node); });
  insp.addEventListener('focusout', () => hoverFromList(null));
}
function hoverFromList(id) { S.hover = id; setHot(); hideTip(); }

/* ---------------- 목록 판 ---------------- */
function renderList() {
  const lv = $('#listview');
  if (S.view !== 'list') return;
  if (S.mode === 'topic') {
    lv.innerHTML = `<div class="lv"><h2>주제 목록</h2><p>그래프의 태그 ${M.tags.length}개를 표로 봅니다. 건수는 거르기를 반영합니다.</p>
      <table class="tbl"><thead><tr><th scope="col">태그</th><th scope="col" class="num">게시물</th><th scope="col" class="num">4DROPS</th><th scope="col" class="num">EG200, MG200</th><th scope="col" class="hide-sm">표시</th></tr></thead><tbody>
      ${M.tags.map((t) => { const q = t.posts.filter(passes); const a = q.filter((p) => p.fam === 'T').length; return `<tr><th scope="row"><button type="button" class="linkbtn" data-list-pick="${t.id}">${esc(t.label)}</button></th><td class="num">${q.length}</td><td class="num">${a}</td><td class="num">${q.length - a}</td><td class="hide-sm">${t.avoid ? '<span class="avoid-note" style="font-size:var(--text-xs)"><span class="avoid-mark" aria-hidden="true"></span>회사 피할 표현</span>' : ''}</td></tr>`; }).join('')}
      </tbody></table></div>`;
    return;
  }
  const famTable = (fk) => {
    const F = M.fams[fk];
    return `<table class="tbl"><caption>${esc(F.prodObjs.map((p) => p.name).join(', '))}: 게시물 ${F.posts.filter(passes).length}건</caption><thead><tr><th scope="col">인플루언서</th><th scope="col">게시물</th><th scope="col" class="hide-sm">형식</th><th scope="col">게시일</th><th scope="col" class="num hide-sm">구간</th><th scope="col" class="num">좋아요</th></tr></thead><tbody>
      ${F.groups.map((g) => g.posts.filter(passes).map((p, i) => `<tr>${i === 0 ? `<th scope="rowgroup" rowspan="${g.posts.filter(passes).length}"><button type="button" class="linkbtn" data-list-pick="influencer:${g.inf}">${esc(M.infs.get(g.inf).display)}</button></th>` : ''}<td><button type="button" class="linkbtn" data-list-pick="${p.id}">${esc(p.title)}</button></td><td class="hide-sm">${FORMAT[p.fmt]}</td><td class="num">${p.date}</td><td class="num hide-sm">${p.period}</td><td class="num">${nf(p.likes)}</td></tr>`).join('')).join('')}
      </tbody></table>`;
  };
  lv.innerHTML = `<div class="lv"><h2>제품별 목록</h2><p>그래프와 같은 내용입니다. 제품마다 인플루언서와 게시물을 게시일 순으로 둡니다. 발사믹 4종은 게시물이 없어 표가 없습니다.</p>${famTable('T')}${famTable('V')}</div>`;
}
function setView(v) {
  S.view = v;
  $$('#view [data-view]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === v)));
  $('#stage').hidden = v === 'list'; $('#listview').hidden = v !== 'list';
  renderList(); writeHash();
  if (v === 'graph') { resize(); }
}

/* ---------------- 명령 팔레트(⌘K) ---------------- */
let palItems = [], palIdx = 0, palReturn = null;
function openPal() {
  const d = $('#pal'); if (d.open) return;
  palReturn = document.activeElement;
  d.showModal(); $('#pal-q').value = ''; palSearch(''); $('#pal-q').focus();
}
function closePal() { const d = $('#pal'); if (d.open) d.close(); palReturn?.focus?.(); }
function palSearch(q) {
  q = q.trim().toLowerCase();
  const hit = (s) => String(s || '').toLowerCase().includes(q);
  const mark = (s) => { if (!q) return esc(s); const i = s.toLowerCase().indexOf(q); return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + q.length))}</mark>${esc(s.slice(i + q.length))}`; };
  const groups = [];
  const prods = M.prods.filter((p) => !q || hit(p.short) || hit(p.name)).map((p) => ({ id: p.id, ic: '<svg viewBox="-6 -6 12 12" aria-hidden="true"><rect x="-5" y="-3.5" width="10" height="7" rx="1"/></svg>', t: mark(p.short), s: esc(p.brand), m: p.count ? `${p.count}건` : '게시물 없음' }));
  const infs = [...M.infs.values()].filter((i) => q && (hit(i.display) || hit(i.slug))).slice(0, 6).map((i) => ({ id: i.id, ic: '<svg viewBox="-6 -6 12 12" aria-hidden="true"><path d="M-4.5,3A4.5,4.5 0 0 1 4.5,3Z"/><circle cy="-2" r="2.4"/></svg>', t: mark(i.display), s: esc(i.slug), m: `${i.posts.length}건` }));
  const posts = M.posts.filter((p) => q && (hit(p.title) || hit(p.full) || hit(p.infName))).slice(0, 8).map((p) => ({ id: p.id, ic: glyphSvg(p.fmt), t: mark(p.title), s: esc(p.infName), m: p.date }));
  const tags = M.tags.filter((t) => !q ? t.count >= 12 : hit(t.label)).slice(0, 8).map((t) => ({ id: t.id, ic: '<svg viewBox="-6 -6 12 12" aria-hidden="true"><path d="M-4,-2H4M-4,2H4M-1.5,-5L-2.5,5M2.5,-5L1.5,5" stroke="currentColor" stroke-width="1.3" fill="none"/></svg>', t: mark(t.label), s: t.avoid ? '회사 피할 표현' : '', m: `${t.count}건` }));
  if (prods.length) groups.push(['제품', prods]);
  if (infs.length) groups.push(['인플루언서', infs]);
  if (posts.length) groups.push(['게시물', posts]);
  if (tags.length) groups.push([q ? '태그' : '자주 쓴 태그', tags]);
  palItems = groups.flatMap((g) => g[1]); palIdx = 0;
  let i = 0;
  $('#pal-list').innerHTML = groups.length ? groups.map(([h, arr]) => `<li class="pal__grp" role="presentation">${h}</li>` + arr.map((x) => `<li class="pal__opt" role="option" id="po-${i}" data-i="${i++}" aria-selected="false">${x.ic}<span>${x.t} <span class="s">${x.s}</span></span><span class="m">${x.m}</span></li>`).join('')).join('')
    : '<li class="pal__empty" role="presentation">맞는 항목이 없습니다.</li>';
  palMark();
}
function palMark() {
  $$('#pal-list .pal__opt').forEach((o) => o.setAttribute('aria-selected', String(+o.dataset.i === palIdx)));
  const cur = $(`#po-${palIdx}`);
  $('#pal-q').setAttribute('aria-activedescendant', cur ? cur.id : '');
  cur?.scrollIntoView({ block: 'nearest' });
}
function palPick(i) {
  const x = palItems[i]; if (!x) return;
  const d = $('#pal'); d.close();
  if (S.view === 'list') setView('graph');
  goTo(x.id);
  canvas.focus({ preventScroll: true });
}
function goTo(id) {
  const it = M.byId.get(id);
  if (it.kind === 'product' && it.count) { S.sel = null; focusFam(it.fam); S.kb = id; draw(); return; }
  if (it.kind === 'tag') { if (S.mode !== 'topic') setMode('topic'); }
  else if (S.mode === 'topic' && it.kind !== 'post') setMode('product');
  if (it.kind === 'post' && S.focus && it.fam !== S.focus) focusFam(it.fam);
  select(id, { keepFocus: true });
  S.kb = it.kind === 'influencer' ? it.groups[0].id : id;
  draw();
}
function bindPal() {
  const d = $('#pal'), q = $('#pal-q');
  q.addEventListener('input', () => palSearch(q.value));
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); palMark(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); palMark(); }
    if (e.key === 'Enter') { e.preventDefault(); palPick(palIdx); }
  });
  d.addEventListener('close', () => { if (document.activeElement === document.body) palReturn?.focus?.(); });
  d.addEventListener('click', (e) => { const o = e.target.closest('.pal__opt'); if (o) palPick(+o.dataset.i); else if (e.target === d) closePal(); });
  $('#pal-list').addEventListener('pointermove', (e) => { const o = e.target.closest('.pal__opt'); if (o && +o.dataset.i !== palIdx) { palIdx = +o.dataset.i; palMark(); } });
  $('#cmd-open').addEventListener('click', openPal);
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !d.open)) { e.preventDefault(); openPal(); }
  });
}

/* ---------------- 주소 상태 ---------------- */
function writeHash() {
  const h = new URLSearchParams();
  if (S.mode === 'topic') h.set('mode', 'topic');
  if (S.focus) h.set('focus', S.focus === 'T' ? '4drops' : 'eg200-mg200');
  if (S.sel) h.set('node', S.sel);
  if (S.view === 'list') h.set('view', 'list');
  if (S.fmt.size) h.set('fmt', [...S.fmt].join(','));
  if (S.period) h.set('period', S.period);
  const s = h.toString();
  history.replaceState(null, '', s ? '#' + s : location.pathname + location.search);
}
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('mode') === 'topic') S.mode = 'topic';
  const f = h.get('focus'); if (f) S.focus = f === '4drops' ? 'T' : 'V';
  const n = h.get('node'); if (n && M.byId.get(n)) S.sel = n;
  if (h.get('view') === 'list') S.view = 'list';
  (h.get('fmt') || '').split(',').filter((x) => FORMAT[x]).forEach((x) => S.fmt.add(x));
  S.period = +h.get('period') || 0;
}

/* ---------------- 크기 ---------------- */
function resize() {
  const st = $('#stage'); if (st.hidden) return;
  const r = st.getBoundingClientRect();
  W = Math.max(280, r.width); H = Math.max(300, r.height);
  canvas.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const T = S.focus ? treeLayout(S.focus) : ringLayout();
  applyLayout(T, false);
  updateVisibility();
}

/* ---------------- 시작 ---------------- */
document.addEventListener('DOMContentLoaded', async () => {
  renderHead(); initChrome();
  let g, s;
  try { [g, s] = await Promise.all([fetch(DATA + 'graph.json').then((r) => r.json()), fetch(DATA + 'site.json').then((r) => r.json())]); }
  catch { $('#stage').innerHTML = '<p class="noscript">그래프 자료를 불러오지 못했습니다.</p>'; return; }
  build(g, s);
  try { await document.fonts.ready; } catch { /* */ }
  readHash();
  canvas = $('#canvas');
  const st = $('#stage').getBoundingClientRect(); W = st.width; H = st.height;
  buildScene(ringLayout());
  applyLayout(ringLayout(), false);
  renderChips(); bindChips(); bindCanvas(); bindInsp(); bindPal();
  $('#mode').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b && b.dataset.mode !== S.mode) { S.sel = null; setMode(b.dataset.mode); } });
  $('#mode').addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const m = S.mode === 'product' ? 'topic' : 'product'; S.sel = null; setMode(m); $(`#mode [data-mode="${m}"]`).focus(); } });
  $('#view').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
  $('#view').addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const v = S.view === 'graph' ? 'list' : 'graph'; setView(v); $(`#view [data-view="${v}"]`).focus(); } });
  $('#listview').addEventListener('click', (e) => { const b = e.target.closest('[data-list-pick]'); if (b) { setView('graph'); goTo(b.dataset.listPick); } });
  syncMode();
  if (S.view === 'list') setView('list');
  resize();
  if (S.focus) focusFam(S.focus, false); else { setHot(); renderInsp(); }
  // 들어오는 움직임이 끝나면 길이 정규화를 거둔다(점선 엣지가 다시 픽셀 단위로)
  const endEnter = () => { canvas.classList.remove('is-entering'); for (const e of E) e.el.removeAttribute('pathLength'); for (const a of ARC) a.el.removeAttribute('pathLength'); };
  window.__freezeEntrance = (ms) => { document.getAnimations().forEach((a) => { a.pause(); a.currentTime = ms; }); };
  const qs = new URLSearchParams(location.search);
  if (qs.has('freeze')) requestAnimationFrame(() => window.__freezeEntrance(+qs.get('freeze'))); // 시안 스크린샷용: 들어오는 움직임의 한 장면
  else if (reduce() || S.focus || S.sel || S.view === 'list' || qs.has('still')) endEnter(); else setTimeout(endEnter, 1500);
  window.__state = S; window.__M = M;
  window.__measure = (fn, ms = 1200) => new Promise((res) => { frames = []; window.__fps = true; fn(); const t0 = performance.now(); const loop = () => { if (performance.now() - t0 < ms) { kick(); requestAnimationFrame(loop); } else { window.__fps = false; const d = frames.slice(1).map((t, i) => t - frames[i]); res({ frames: frames.length, avg: d.reduce((a, b) => a + b, 0) / (d.length || 1), worst: Math.max(...d) }); } }; requestAnimationFrame(loop); });
  let rt = 0; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(resize, 60); }).observe($('#stage'));
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => draw());
});
