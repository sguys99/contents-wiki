// 그래프 개정 시안 V1 "잉크 지도". 데이터는 ../data/graph.json, ../data/site.json(build-data.mjs 스냅샷)만 쓴다. 지어낸 값 없음.
// 의존성 없음: 묶음 곡선(d3.curveBundle과 같은 계산), 확대·이동, 배치를 이 파일에서 직접 한다.
// 보기: 관계 지도(map) / 제품 펼침(focus, p=T|V) / 주제(topic) / 목록(list=1). 주소 해시에 상태를 남긴다.

const DATA = '../data/';
const SVGNS = 'http://www.w3.org/2000/svg';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const isNarrow = () => matchMedia('(max-width: 45rem)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const FORMAT = { 'blog-post': '블로그', carousel: '캐러셀', reel: '릴스' };
const TYPE = { recipe: '레시피', review: '후기', promo: '홍보', lifestyle: '일상', gift: '선물', info: '정보' };
const AVOID = new Set(['천연위고비']); // 건강 효능 주장 태그만(G5). 공복은 먹는 때라 넣지 않는다
const DETAIL_PAGE = { '20260306-insta-lalajipbop-DVi-5NAEtK2': 'post-reel.html', '20260306-blog-jh99716-224206775746': 'post-blog.html' };
const SIDE = {
  T: { dir: -1, name: '4DROPS', products: ['trofico-4drops'], long: 'Trofico 4DROPS' },
  V: { dir: 1, name: 'EG200과 MG200', products: ['vassilakis-eg200', 'vassilakis-mg200'], long: '바실라키스 EG200과 MG200' },
};
const PCOLOR = { 'trofico-4drops': 'gold', 'vassilakis-eg200': 'olive', 'vassilakis-mg200': 'ripe' };

// 배치 상수(월드 좌표, k=1일 때 px)
const ROW = 22, GAP = 6, XJ = 392, XL = 584, BETA = 0.86, BETA_HOT = 0.97;

/* ---------- 데이터 ---------- */
const M = { nodes: new Map(), posts: [], infs: new Map(), joints: [], products: [], tags: [], strands: [], periods: [] };

async function load() {
  const [g, s] = await Promise.all(['graph.json', 'site.json'].map((f) => fetch(DATA + f).then((r) => r.json())));
  const site = new Map(s.posts.map((p) => [p.stem, p]));
  const prodSite = new Map(s.products.map((p) => [p.slug, p]));
  // 협찬 구간(G2): 게시일 간격이 14일을 넘으면 새 구간
  const days = [...new Set(g.nodes.filter((n) => n.kind === 'post').map((n) => n.date))].sort();
  let cur = null;
  for (const d of days) {
    if (cur && (Date.parse(d) - Date.parse(cur.to)) / 864e5 <= 14) cur.to = d; else { cur = { from: d, to: d }; M.periods.push(cur); }
  }
  M.periods.forEach((p, i) => { p.n = i + 1; });
  const periodOf = (d) => M.periods.find((p) => d >= p.from && d <= p.to);

  for (const n of g.nodes) {
    if (n.kind === 'product') {
      const side = n.id.includes('trofico') ? 'T' : n.id.includes('vassilakis') ? 'V' : null;
      const slug = n.id.slice(8);
      const p = { ...n, slug, side, site: prodSite.get(slug), color: PCOLOR[slug] || null, empty: !n.post_count };
      M.products.push(p); M.nodes.set(n.id, p);
    } else if (n.kind === 'influencer') {
      const f = { ...n, slug: n.id.slice(11), sides: new Set(), posts: [] };
      M.infs.set(f.slug, f); M.nodes.set(n.id, f);
    } else if (n.kind === 'post') {
      const stem = n.id.slice(5);
      const p = { ...n, stem, site: site.get(stem), side: n.products.includes('trofico-4drops') ? 'T' : 'V', period: periodOf(n.date), tags: n.tags || [], overviews: [], pair: null };
      p.r = 2.6 + Math.sqrt(p.likes || 0) * 0.78;
      M.posts.push(p); M.nodes.set(n.id, p);
    } else if (n.kind === 'tag') {
      const t = { ...n, posts: [], nT: 0, nV: 0, avoid: AVOID.has(n.label) };
      M.tags.push(t); M.nodes.set(n.id, t);
    } else if (n.kind === 'company') M.company = n;
    else if (n.kind === 'overview') M.nodes.set(n.id, n);
  }
  for (const e of g.edges) {
    const a = M.nodes.get(e.source), b = M.nodes.get(e.target);
    if (e.kind === 'tagged' && a && b) { b.posts.push(a); if (a.side === 'T') b.nT += 1; else b.nV += 1; }
    if (e.kind === 'source' && a && b) b.overviews.push(a);
    if (e.kind === 'pair' && a && b) { a.pair = b; b.pair = a; }
  }
  for (const p of M.posts) { const f = M.infs.get(p.influencer); f.posts.push(p); f.sides.add(p.side); p.inf = f; }
  // 가지(인플루언서 × 쪽). 두 제품을 다 다룬 세 사람은 양쪽 맨 아래에 같은 순서로 둔다
  const firstDate = (f, side) => f.posts.filter((p) => p.side === side).map((p) => p.date).sort()[0];
  for (const side of ['T', 'V']) {
    const fs = [...M.infs.values()].filter((f) => f.sides.has(side));
    fs.sort((a, b) => (a.sides.size - b.sides.size) || firstDate(a, side).localeCompare(firstDate(b, side)) || a.slug.localeCompare(b.slug));
    fs.forEach((f, i) => {
      const posts = f.posts.filter((p) => p.side === side).sort((a, b) => a.date.localeCompare(b.date) || (a.platform === 'blog' ? -1 : 1));
      const j = { id: `joint:${side}:${f.slug}`, kind: 'joint', side, inf: f, posts, order: i, shared: f.sides.size > 1 };
      posts.forEach((p) => { p.joint = j; });
      M.joints.push(j); M.nodes.set(j.id, j);
    });
  }
  // 가닥: 4DROPS 게시물은 한 가닥, 바실라키스 게시물은 EG200·MG200 두 가닥(같은 길로 가다 나란히 갈라 칠한다)
  for (const p of M.posts) {
    const prods = p.side === 'T' ? ['trofico-4drops'] : ['vassilakis-eg200', 'vassilakis-mg200'];
    prods.forEach((slug, i) => M.strands.push({ id: `s:${p.stem}:${slug}`, post: p, product: M.nodes.get('product:' + slug), color: PCOLOR[slug], off: p.side === 'T' ? 0 : (i ? 1.15 : -1.15), beta: BETA }));
  }
  M.topPerFormat = new Set(['blog-post', 'carousel', 'reel'].map((f) => M.posts.filter((p) => p.format === f).sort((a, b) => b.likes - a.likes)[0].id));
  M.basis = g.basis;
}

/* ---------- 묶음 곡선: d3.curveBundle(beta) + curveBasis를 점 열로 샘플 ---------- */
function bundlePoints(pts, beta, out) {
  const n = pts.length, x0 = pts[0][0], y0 = pts[0][1], dx = pts[n - 1][0] - x0, dy = pts[n - 1][1] - y0;
  const s = pts.map((p, i) => [beta * p[0] + (1 - beta) * (x0 + (i / (n - 1)) * dx), beta * p[1] + (1 - beta) * (y0 + (i / (n - 1)) * dy)]);
  // curveBasis: moveTo s0, lineTo (5s0+s1)/6, 이후 3차 베지어
  out.length = 0;
  out.push(s[0]);
  const bez = (a, b, c, d) => { for (let t = 0.125; t <= 1.0001; t += 0.125) { const u = 1 - t; out.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]); } };
  let last = [(5 * s[0][0] + s[1][0]) / 6, (5 * s[0][1] + s[1][1]) / 6];
  out.push(last);
  const seg = (p0, p1, p) => { const c1 = [(2 * p0[0] + p1[0]) / 3, (2 * p0[1] + p1[1]) / 3], c2 = [(p0[0] + 2 * p1[0]) / 3, (p0[1] + 2 * p1[1]) / 3], e = [(p0[0] + 4 * p1[0] + p[0]) / 6, (p0[1] + 4 * p1[1] + p[1]) / 6]; bez(last, c1, c2, e); last = e; };
  for (let i = 2; i < n; i++) seg(s[i - 2], s[i - 1], s[i]);
  seg(s[n - 2], s[n - 1], s[n - 1]);
  out.push(s[n - 1]);
  return out;
}
function offsetPath(pts, off) {
  let d = '';
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    // 양 끝(제품, 게시물 점)에서는 두 가닥이 한 점으로 모이게 띄움을 줄인다
    const w = off * Math.min(1, i / 6, (pts.length - 1 - i) / 4);
    d += (i ? 'L' : 'M') + (pts[i][0] + nx * w).toFixed(1) + ',' + (pts[i][1] + ny * w).toFixed(1);
  }
  return d;
}

/* ---------- 배치 ---------- */
function columnRows(side, rowH, gap) {
  const js = M.joints.filter((j) => j.side === side).sort((a, b) => a.order - b.order);
  const rows = new Map(); const jy = new Map();
  let y = 0;
  for (const j of js) {
    const start = y;
    for (const p of j.posts) { rows.set(p.id, y); y += rowH; }
    jy.set(j.id, (start + y - rowH) / 2);
    y += gap;
  }
  const h = y - gap - rowH;
  return { rows, jy, h, shift: -h / 2 };
}

const PROD_MAP = {
  'trofico-4drops': [0, -160], 'vassilakis-eg200': [0, 0], 'vassilakis-mg200': [0, 146],
  'castelli-iotti-dark': [-26, 346], 'castelli-iotti-white': [26, 346], 'valeri-dark': [-26, 404], 'valeri-dark-tube': [26, 404],
};

function layoutMap() {
  const pos = new Map(), vis = new Map();
  const ctl = { T: { trunk: [-206, -30] }, V: { trunk: [196, 74], conf: [118, 74] } };
  for (const side of ['T', 'V']) {
    const { rows, jy, shift } = columnRows(side, ROW, GAP);
    const dir = SIDE[side].dir;
    for (const [id, y] of rows) pos.set(id, [dir * XL, y + shift]);
    for (const [id, y] of jy) pos.set(id, [dir * XJ, y + shift]);
  }
  for (const p of M.products) pos.set(p.id, PROD_MAP[p.slug]);
  // 주제 낱말은 지도에선 가운데에 숨겨 둔다(주제 보기로 갈 때 제자리에서 나타남)
  const tl = layoutTagsPos();
  for (const t of M.tags) pos.set(t.id, tl.get(t.id));
  for (const id of M.nodes.keys()) vis.set(id, 1);
  for (const t of M.tags) vis.set(t.id, 0);
  return { name: 'map', pos, vis, ctl, anchor: () => null, bundle: mapBundle, strandsOn: (s) => 1, labels: 'map' };
}

function mapBundle(s, L) {
  const p = s.post, side = p.side, dir = SIDE[side].dir;
  const P = L.pos.get(s.product.id), J = L.pos.get(p.joint.id), Lf = L.pos.get(p.id);
  const ax = P[0] + dir * 30;
  const E = [ax + dir * 46, P[1]];
  const Tk = L.ctl[side].trunk;
  const C = side === 'V' ? L.ctl.V.conf : [lerp(E[0], Tk[0], 0.5), lerp(E[1], Tk[1], 0.5)];
  return [[ax, P[1]], E, C, Tk, J, [lerp(J[0], Lf[0], 0.42), J[1]], Lf];
}

function layoutFocus(side) {
  const L = layoutMap();
  L.name = 'focus'; L.side = side;
  const { rows, jy, shift } = columnRows(side, ROW, GAP);
  for (const [id, y] of rows) L.pos.set(id, [-196, y + shift]);
  for (const [id, y] of jy) L.pos.set(id, [-318, y + shift]);
  const py = shift + 70;
  if (side === 'T') L.pos.set('product:trofico-4drops', [-640, py]);
  else { L.pos.set('product:vassilakis-eg200', [-640, py - 30]); L.pos.set('product:vassilakis-mg200', [-640, py + 96]); }
  L.ctl = { T: { trunk: [-470, py + 120] }, V: { trunk: [-470, py + 120], conf: [-536, py + 40] } };
  for (const id of L.vis.keys()) {
    const n = M.nodes.get(id);
    const on = (n.kind === 'post' && n.side === side) || (n.kind === 'joint' && n.side === side) || (n.kind === 'product' && n.side === side);
    L.vis.set(id, on ? 1 : 0);
  }
  L.bundle = (s, LL) => {
    const p = s.post, P = LL.pos.get(s.product.id), J = LL.pos.get(p.joint.id), Lf = LL.pos.get(p.id);
    const ax = P[0] + 40, E = [ax + 34, P[1]];
    const Tk = LL.ctl[p.side].trunk;
    const C = p.side === 'V' ? LL.ctl.V.conf : [lerp(E[0], Tk[0], 0.5), lerp(E[1], Tk[1], 0.5)];
    return [[ax, P[1]], E, C, Tk, J, [lerp(J[0], Lf[0], 0.45), J[1]], Lf];
  };
  L.strandsOn = (s) => (s.post.side === side ? 1 : 0);
  L.labels = 'focus';
  return L;
}

// 좁은 화면: 한 제품씩 위에서 아래로 흐르는 덩굴
function layoutVine(side, width) {
  const L = layoutMap();
  L.name = 'vine'; L.side = side;
  const js = M.joints.filter((j) => j.side === side).sort((a, b) => a.order - b.order);
  let y = 148;
  for (const j of js) {
    L.pos.set(j.id, [30, y + 14]);
    y += 30;
    for (const p of j.posts) { L.pos.set(p.id, [62, y + 18]); y += 46; }
    y += 6;
  }
  L.height = y + 24;
  if (side === 'T') L.pos.set('product:trofico-4drops', [44, 52]);
  else { L.pos.set('product:vassilakis-eg200', [44, 52]); L.pos.set('product:vassilakis-mg200', [112, 52]); }
  L.caption = side === 'T' ? ['4DROPS', `Trofico, ${js.length}명 ${M.posts.filter((p) => p.side === 'T').length}건`, 92] : ['EG200과 MG200', `Vassilakis, ${js.length}명 ${M.posts.filter((p) => p.side === 'V').length}건`, 160];
  for (const id of L.vis.keys()) {
    const n = M.nodes.get(id);
    L.vis.set(id, ((n.kind === 'post' || n.kind === 'joint' || n.kind === 'product') && n.side === side) ? 1 : 0);
  }
  L.bundle = (s, LL) => {
    const p = s.post, P = LL.pos.get(s.product.id), J = LL.pos.get(p.joint.id), Lf = LL.pos.get(p.id);
    const top = [P[0], P[1] + 40];
    return [top, [P[0], P[1] + 62], [20, 118], [16, J[1] - 40], [24, J[1]], [40, Lf[1] - 4], Lf];
  };
  L.strandsOn = (s) => (s.post.side === side ? 1 : 0);
  L.labels = 'vine';
  L.width = width;
  return L;
}

// 주제: 낱말을 가운데 띠에. 가로 = 어느 제품 쪽 게시물에 많이 붙었나(왼쪽 4DROPS, 오른쪽 바실라키스), 세로 = 붙은 건수(위가 많음)
let TAGPOS = null;
const tagFont = (t) => 13 + 9 * Math.sqrt(Math.max(0, t.post_count - 2) / 27);
function layoutTagsPos() {
  if (TAGPOS) return TAGPOS;
  const k = 0.74;
  const rank = new Map(M.tags.slice().sort((a, b) => b.post_count - a.post_count || Math.abs((a.nV - a.nT) / a.post_count) - Math.abs((b.nV - b.nT) / b.post_count) || a.label.localeCompare(b.label)).map((t, i) => [t.id, i]));
  const items = M.tags.map((t) => {
    const lean = (t.nV - t.nT) / (t.nV + t.nT);
    const fs = tagFont(t);
    const w = (t.label.length * fs * 1.04 + (t.avoid ? 20 : 0)) / k, h = (fs * 1.45 + (t.avoid ? 18 : 0)) / k;
    const y = -410 + (rank.get(t.id) / (M.tags.length - 1)) * 830;
    return { t, x: lean * 235, y, w, h, x0: lean * 235 };
  });
  for (let it = 0; it < 700; it++) {
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      const ox = (a.w + b.w) / 2 + 10 - Math.abs(a.x - b.x), oy = (a.h + b.h) / 2 + 2 - Math.abs(a.y - b.y);
      if (ox > 0 && oy > 0) {
        if (oy < ox * 0.9) { const s = (a.y < b.y ? -1 : 1) * oy / 2; a.y += s; b.y -= s; }
        else { const s = (a.x < b.x ? -1 : 1) * ox / 2; a.x += s * 0.6; b.x -= s * 0.6; }
      }
    }
    for (const a of items) { a.x += (a.x0 - a.x) * 0.04; a.x = Math.max(-330 + a.w / 2, Math.min(330 - a.w / 2, a.x)); a.y = Math.max(-420, Math.min(430, a.y)); }
  }
  TAGPOS = new Map(items.map((a) => [a.t.id, [a.x, a.y]]));
  return TAGPOS;
}
function layoutTopic() {
  const L = layoutMap();
  L.name = 'topic';
  for (const id of L.vis.keys()) {
    const n = M.nodes.get(id);
    L.vis.set(id, n.kind === 'product' ? 0 : 1);
  }
  L.strandsOn = () => 0;
  L.labels = 'topic';
  return L;
}
function tagBundle(t, p, L) {
  const T = L.pos.get(t.id), J = L.pos.get(p.joint.id), Lf = L.pos.get(p.id), dir = SIDE[p.side].dir;
  const half = (t.label.length * tagFont(t) * 0.5) / S.k + 8 / S.k;
  const a = [T[0] + dir * half, T[1] - 2];
  return [a, [a[0] + dir * 40, T[1]], [dir * 250, lerp(T[1], J[1], 0.35)], [dir * 300, lerp(T[1], J[1], 0.7)], J, [lerp(J[0], Lf[0], 0.42), J[1]], Lf];
}

/* ---------- 상태 ---------- */
const S = { view: 'map', side: null, sel: null, hover: null, tag: null, list: false, k: 1, tx: 0, ty: 0, L: null, entered: false };

/* ---------- 그리기 ---------- */
const svg = $('#map');
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.append(e); return e; };
let world, gStrand, gTag, gExtra, gNode, gAnnot, gLedger;
const R = new Map(); // id → { g, ... }
const SR = new Map(); // strand id → path
let tagPaths = [];

function buildSvg() {
  svg.innerHTML = '';
  const defs = el('defs', {}, svg);
  for (const p of M.products) {
    const cp = el('clipPath', { id: 'clip-' + p.slug }, defs);
    const big = !p.empty;
    el('rect', { x: big ? -28 : -18, y: big ? -35 : -23, width: big ? 56 : 36, height: big ? 70 : 46 }, cp);
  }
  world = el('g', { class: 'world' }, svg);
  el('rect', { class: 'catch', x: -5000, y: -5000, width: 10000, height: 10000 }, world);
  gExtra = el('g', { class: 'extra' }, world);
  gStrand = el('g', { class: 'strands' }, world);
  gTag = el('g', { class: 'tagstrands' }, world);
  gLedger = el('g', { class: 'ledger' }, world);
  gNode = el('g', { class: 'nodes' }, world);
  gAnnot = el('g', { class: 'annot' }, world);

  for (const s of M.strands) SR.set(s.id, el('path', { class: `strand c-${s.color}`, 'data-post': s.post.id, 'data-prod': s.product.id }, gStrand));

  // 회사와 제품 줄기(carries)
  el('line', { class: 'spine', x1: 0, y1: -290, x2: 0, y2: 432 }, gExtra);
  const co = el('g', { class: 'company', transform: 'translate(0,-318)' }, gExtra);
  el('text', { class: 't-company', 'text-anchor': 'middle' }, co).textContent = 'VANAPLACE';
  el('text', { class: 't-small lo-hide', 'text-anchor': 'middle', y: 18 }, co).textContent = '수입 제품 7종';

  // 두 제품을 다 다룬 사람 잇는 점선(지도에서만)
  for (const f of M.infs.values()) if (f.sides.size > 1) el('path', { class: 'ferry', 'data-inf': f.id }, gExtra);

  // 제품
  for (const p of M.products) {
    const g = el('g', { class: `node prod${p.empty ? ' is-empty' : ''}`, 'data-id': p.id, tabindex: -1, role: 'button', 'aria-label': `${p.brand} ${p.label}, ${p.category}, 게시물 ${p.post_count}건` }, gNode);
    const big = !p.empty, w = big ? 56 : 36, h = big ? 70 : 46;
    el('rect', { class: 'ring', x: -w / 2 - 5, y: -h / 2 - 5, width: w + 10, height: h + 10 }, g);
    const thumb = p.image && p.image.thumb ? '../' + p.image.thumb : '';
    if (thumb) el('image', { href: thumb, x: -w / 2, y: -h / 2, width: w, height: h, preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#clip-${p.slug})` }, g);
    el('rect', { class: 'frame', x: -w / 2, y: -h / 2, width: w, height: h }, g);
    if (big) {
      el('line', { class: `mark c-${p.color}`, x1: -w / 2, x2: w / 2, y1: h / 2 + 4, y2: h / 2 + 4 }, g);
      const t = el('text', { class: 't-prod', y: h / 2 + 4, dy: '1.15em', 'text-anchor': 'middle' }, g); t.textContent = p.label;
      const c = el('text', { class: 't-small lo-hide', y: h / 2 + 4, dy: '2.75em', 'text-anchor': 'middle' }, g); c.textContent = `${p.brand.replace(' (4Drops)', '')} ${p.post_count}건`;
    }
    R.set(p.id, { g, n: p });
  }
  const bal = el('g', { class: 'balsamic' }, gExtra);
  el('text', { class: 't-small', x: 0, y: 452, 'text-anchor': 'middle' }, bal).textContent = '발사믹 4종';
  const vc = el('g', { class: 'vinecap' }, gExtra);
  el('text', { class: 't-prod', id: 'vc1' }, vc); el('text', { class: 't-small', id: 'vc2' }, vc);
  el('text', { class: 't-small lo-hide', x: 0, y: 452, dy: '1.35em', 'text-anchor': 'middle' }, bal).textContent = '아직 게시물 없음';

  // 인플루언서 가지
  for (const j of M.joints) {
    const g = el('g', { class: `node joint${j.shared ? ' is-shared' : ''}`, 'data-id': j.id, 'data-inf': j.inf.id, tabindex: -1, role: 'button', 'aria-label': `${j.inf.label}, ${j.inf.display_name}, ${SIDE[j.side].name} 게시물 ${j.posts.length}건${j.shared ? ', 두 제품 모두 다룸' : ''}` }, gNode);
    el('circle', { class: 'ring', r: 7 }, g);
    el('circle', { class: 'knot', r: j.shared ? 3.4 : 2.6 }, g);
    if (j.shared) el('circle', { class: 'knot-o', r: 5.6 }, g);
    const t = el('text', { class: 't-inf' }, g); t.textContent = j.inf.label;
    R.set(j.id, { g, n: j, t });
  }
  // 게시물 잎
  for (const p of M.posts) {
    const g = el('g', { class: `node leaf f-${p.format} s-${p.side}`, 'data-id': p.id, tabindex: -1, role: 'button', 'aria-label': `${p.short_title}, ${p.inf.label}, ${FORMAT[p.format]}, ${p.date}, 좋아요 ${p.likes}` }, gNode);
    el('circle', { class: 'ring', r: p.r + 4 }, g);
    el('circle', { class: 'hit', r: Math.max(9, p.r + 3) }, g);
    const r = p.r, filled = p.format === 'blog-post';
    const halves = p.side === 'T' ? [['gold', null]] : [['olive', 'L'], ['ripe', 'R']];
    for (const [c, h] of halves) {
      if (!h) el('circle', { class: `dot c-${c}${filled ? ' fill' : ' hollow'}`, r: filled ? r : r - 0.75 }, g);
      else {
        const rr = filled ? r : r - 0.75, sw = h === 'L' ? 0 : 1;
        el('path', { class: `dot c-${c}${filled ? ' fill' : ' hollow'}`, d: `M0,${-rr}A${rr},${rr} 0 0 ${sw} 0,${rr}${filled ? 'Z' : ''}` }, g);
      }
    }
    if (p.format === 'reel') el('circle', { class: 'pip', r: 1.6 }, g);
    const t = el('text', { class: 't-post' }, g);
    t.textContent = p.short_title;
    if (M.topPerFormat.has(p.id)) { const ts = el('tspan', { class: 't-likes' }, t); ts.textContent = `  좋아요 ${p.likes}, ${FORMAT[p.format]} 중 최다`; }
    const m = el('text', { class: 't-meta' }, g);
    m.textContent = `${Number(p.date.slice(5, 7))}월 ${Number(p.date.slice(8))}일, ${FORMAT[p.format]}, 좋아요 ${p.likes}`;
    R.set(p.id, { g, n: p, t });
  }
  // 주제 낱말
  for (const t of M.tags) {
    const g = el('g', { class: `node tag${t.avoid ? ' is-avoid' : ''}`, 'data-id': t.id, tabindex: -1, role: 'button', 'aria-label': `주제 ${t.label}, 게시물 ${t.post_count}건, 4DROPS ${t.nT}건, 바실라키스 ${t.nV}건${t.avoid ? ', 회사 피할 표현' : ''}` }, gNode);
    g.style.setProperty('--fs', tagFont(t).toFixed(1) + 'px');
    g.style.setProperty('--tw', (t.label.length * tagFont(t) * 0.98).toFixed(1) + 'px');
    const tx = el('text', { class: 't-tag', 'text-anchor': 'middle', dy: '0.35em' }, g); tx.textContent = t.label;
    if (t.avoid) {
      el('path', { class: 'avoid-mark', d: 'M0,-5L5,0L0,5L-5,0Z' }, g);
      const n = el('text', { class: 't-avoid', 'text-anchor': 'middle', dy: '2.1em' }, g); n.textContent = '회사 피할 표현';
    }
    R.set(t.id, { g, n: t, t: tx });
  }
  buildAnnot();
}

function buildAnnot() {
  gAnnot.innerHTML = '';
  // 합류 주석: EG200과 MG200은 34건 모두 함께
  const a = el('g', { class: 'note', 'data-for': 'map' }, gAnnot);
  const t1 = el('text', { class: 't-note lo-hide', x: 0, y: 280, 'text-anchor': 'middle' }, a); t1.textContent = 'EG200과 MG200은 34건 모두';
  const t2 = el('text', { class: 't-note lo-hide', x: 0, y: 280, dy: '1.4em', 'text-anchor': 'middle' }, a); t2.textContent = '한 게시물에 함께 나온다';
  const b = el('g', { class: 'note', 'data-for': 'map', id: 'note-ferry' }, gAnnot);
  const t3 = el('text', { class: 't-note', x: 0, y: 0, 'text-anchor': 'middle' }, b); t3.textContent = '세 사람은 두 제품을 모두 다뤘다';
  // 주제 축
  const c = el('g', { class: 'note', 'data-for': 'topic' }, gAnnot);
  el('line', { class: 'axis', x1: 0, y1: -450, x2: 0, y2: 446 }, c);
  const l = el('text', { class: 't-note', x: -14, y: 476, 'text-anchor': 'end' }, c); l.textContent = '← 4DROPS 게시물에 많이';
  const r = el('text', { class: 't-note', x: 14, y: 476 }, c); r.textContent = '바실라키스 게시물에 많이 →';
  const u = el('text', { class: 't-note', x: 0, y: -470, 'text-anchor': 'middle' }, c); u.textContent = '위로 갈수록 많이 붙은 주제';
}

// 펼침 보기의 표 열(포맷, 게시일 띠, 좋아요)
function buildLedger(side) {
  gLedger.innerHTML = '';
  if (!side) return;
  const L = S.L; const { rows, shift, h } = columnRows(side, ROW, GAP);
  const top = shift - 40;
  const X0 = 236, X1 = 560, gapW = 16;
  const durs = M.periods.map((p) => (Date.parse(p.to) - Date.parse(p.from)) / 864e5 + 3);
  const tot = durs.reduce((a, b) => a + b, 0), avail = X1 - X0 - gapW * (M.periods.length - 1);
  let x = X0; const seg = M.periods.map((p, i) => { const w = (durs[i] / tot) * avail; const s = { p, x0: x, x1: x + w }; x += w + gapW; return s; });
  const tx = (d) => { const s = seg.find((q) => d >= q.p.from && d <= q.p.to); const t = (Date.parse(d) - Date.parse(s.p.from)) / ((Date.parse(s.p.to) - Date.parse(s.p.from)) || 1); return lerp(s.x0 + 3, s.x1 - 3, t); };
  const head = (x, txt, anchor = 'start') => { const t = el('text', { class: 't-head', x, y: top, 'text-anchor': anchor }, gLedger); t.textContent = txt; };
  head(-196, '게시물'); head(-318, '인플루언서', 'end'); head(132, '포맷'); head(X0, '게시일, 협찬 구간'); head(640, '좋아요', 'end');
  el('line', { class: 'hair', x1: -680, x2: 650, y1: top + 10, y2: top + 10 }, gLedger);
  for (const s of seg) {
    el('line', { class: 'band', x1: s.x0, x2: s.x1, y1: shift - 14, y2: shift - 14 }, gLedger);
    for (const yb of [shift - 14, shift + h + 14]) el('line', { class: 'band', x1: s.x0, x2: s.x1, y1: yb, y2: yb }, gLedger);
    el('rect', { class: 'bandfill', x: s.x0, y: shift - 8, width: s.x1 - s.x0, height: h + 16 }, gLedger);
    const t = el('text', { class: 't-small', x: (s.x0 + s.x1) / 2, y: shift + h + 34, 'text-anchor': 'middle' }, gLedger); t.textContent = `구간 ${s.p.n}`;
    const t2 = el('text', { class: 't-small', x: (s.x0 + s.x1) / 2, y: shift + h + 50, 'text-anchor': 'middle' }, gLedger); t2.textContent = `${s.p.from.slice(2, 7).replace('-', '.')}`;
  }
  for (const p of M.posts.filter((q) => q.side === side)) {
    const y = rows.get(p.id) + shift;
    const f = el('text', { class: 't-cell', x: 132, y, dy: '0.35em' }, gLedger); f.textContent = FORMAT[p.format];
    el('line', { class: 'tick', x1: X0, x2: X1, y1: y, y2: y }, gLedger);
    const c = el('circle', { class: `when s-${side}`, cx: tx(p.date), cy: y, r: 3.2, 'data-id': p.id }, gLedger);
    c.append(Object.assign(document.createElementNS(SVGNS, 'title'), { textContent: p.date }));
    const lk = el('text', { class: 't-cell num', x: 640, y, dy: '0.35em', 'text-anchor': 'end' }, gLedger); lk.textContent = p.likes;
  }
  void L;
}

/* 위치·가닥 갱신 */
const CUR = { pos: new Map(), ctl: null };
const tmp = [];
function strandPts(s, L) { return L.bundle(s, L); }
function renderStrands(L, pts) {
  for (const s of M.strands) {
    const path = SR.get(s.id);
    const cp = pts ? pts.get(s.id) : strandPts(s, L);
    bundlePoints(cp, s.beta, tmp);
    path.setAttribute('d', offsetPath(tmp, s.off));
  }
}
function renderNodes(posMap) {
  for (const [id, r] of R) { const p = posMap.get(id); if (p) r.g.setAttribute('transform', `translate(${p[0].toFixed(1)},${p[1].toFixed(1)})`); }
  // 두 제품 사람 점선
  $$('.ferry', gExtra).forEach((f) => {
    const id = f.dataset.inf.slice(11);
    const a = posMap.get(`joint:T:${id}`), b = posMap.get(`joint:V:${id}`);
    if (!a || !b) return;
    const low = 540 + (a[1] + b[1]) * 0.02;
    f.setAttribute('d', `M${a[0]},${a[1] + 6} C${a[0] + 40},${low} ${b[0] - 40},${low} ${b[0]},${b[1] + 6}`);
  });
}
function placeFerryNote() {
  const n = $('#note-ferry text'); if (n) { n.setAttribute('y', 556); }
}

function applyVis(L) {
  for (const [id, r] of R) r.g.classList.toggle('off', !L.vis.get(id));
  for (const s of M.strands) SR.get(s.id).classList.toggle('off', !L.strandsOn(s));
  svg.dataset.layout = L.name;
  if (L.caption) { const [a, b, x] = L.caption; const t1 = $('#vc1'), t2 = $('#vc2'); t1.textContent = a; t2.textContent = b; t1.setAttribute('x', x); t1.setAttribute('y', 46); t2.setAttribute('x', x); t2.setAttribute('y', 70); }
  // 잎·가지 글자 방향
  for (const [, r] of R) {
    const n = r.n;
    if (n.kind === 'post') {
      const right = L.name !== 'map' && L.name !== 'topic' ? true : n.side === 'V';
      r.t.setAttribute('text-anchor', right ? 'start' : 'end');
      r.t.setAttribute('x', 0); r.t.setAttribute('dx', (right ? 1 : -1) * (n.r + 6));
      r.t.setAttribute('dy', L.name === 'vine' ? '-0.15em' : '0.35em');
      const m = r.g.querySelector('.t-meta'); m.setAttribute('dx', n.r + 6 + 0); m.setAttribute('dy', '1.25em');
    } else if (n.kind === 'joint') {
      if (L.name === 'vine') { r.t.setAttribute('text-anchor', 'start'); r.t.setAttribute('x', 12); r.t.setAttribute('dy', '0.35em'); }
      else { r.t.setAttribute('text-anchor', 'end'); r.t.setAttribute('x', -9); r.t.setAttribute('dy', '-0.45em'); }
      if (L.name === 'map' && n.side === 'T') { r.t.setAttribute('text-anchor', 'start'); r.t.setAttribute('x', 9); }
    }
  }
}

/* ---------- 확대·이동 ---------- */
function stageSize() { const b = svg.getBoundingClientRect(); return [b.width, b.height]; }
function setView(k, tx, ty) {
  S.k = k; S.tx = tx; S.ty = ty;
  world.setAttribute('transform', `translate(${tx.toFixed(1)},${ty.toFixed(1)}) scale(${k.toFixed(4)})`);
  svg.style.setProperty('--k', k.toFixed(4));
  // 의미 확대: 줄 간격이 글자보다 좁아지면 게시물 이름을 숨기고 가리킨 것만 단다
  const lo = !!(S.L && S.L.name !== 'vine' && ROW * k < 14.5);
  svg.classList.toggle('lo', lo); document.body.classList.toggle('is-lo', lo);
}
function panelW() { return 0; }
// 상세 패널이 열려도 배율은 그대로 두고, 고른 노드와 이름이 패널에 가리면 그만큼만 왼쪽으로 민다
function ensureVisible(id) {
  if (isNarrow() || !S.L || S.L.name === 'vine') return;
  const r = R.get(id); if (!r) return;
  const p = (CUR.pos.get(id) || S.L.pos.get(id)); if (!p) return;
  const [W] = stageSize();
  const right = W - 368 - 24;
  const sx = S.tx + p[0] * S.k + (r.n.kind === 'post' && (r.n.side === 'V' || S.L.name === 'focus') ? 250 : 40);
  if (sx > right) tweenView(S.k, S.tx - (sx - right), S.ty);
}
function fit(L = S.L, animate = false) {
  let [W, H] = stageSize();
  if (L.name === 'vine') { svg.setAttribute('height', L.height); setView(1, 0, 0); return; }
  svg.removeAttribute('height');
  W -= panelW();
  let k, tx, ty;
  const pad = 28;
  if (L.name === 'focus') {
    // 펼침은 표처럼 읽는다: 줄 간격 17px 이상을 지키고, 넘치면 휠로 아래로 내린다
    const { h, shift } = columnRows(L.side, ROW, GAP);
    const top = 150;
    k = Math.min((W - 2 * pad) / 1360, Math.max(0.78, (H - top - 70) / (h + 60)));
    tx = W / 2 + 20 * k; ty = top + 30 * k - (shift - 40) * k;
  } else {
    const label = 205;
    k = Math.min((W - 2 * label - 2 * pad) / (2 * XL), (H - 2 * pad) / 1030);
    tx = W / 2; ty = H / 2 - 52 * k;
  }
  k = Math.max(0.3, Math.min(1.6, k));
  if (animate && !reduce()) tweenView(k, tx, ty); else setView(k, tx, ty);
}
function tweenView(k, tx, ty, ms = 420) {
  const a = { k: S.k, tx: S.tx, ty: S.ty }, t0 = performance.now();
  const step = (now) => { const t = Math.min(1, (now - t0) / ms), e = ease(t); setView(lerp(a.k, k, e), lerp(a.tx, tx, e), lerp(a.ty, ty, e)); if (t < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function zoomAt(f, px, py) {
  const k = Math.max(0.3, Math.min(3, S.k * f));
  const wx = (px - S.tx) / S.k, wy = (py - S.ty) / S.k;
  setView(k, px - wx * k, py - wy * k);
}
function bindZoom() {
  svg.addEventListener('wheel', (e) => {
    if (S.L.name === 'vine') return;
    e.preventDefault();
    const b = svg.getBoundingClientRect();
    if (S.L.name === 'focus' && !e.ctrlKey) { setView(S.k, S.tx - e.deltaX, S.ty - e.deltaY); return; }
    zoomAt(Math.exp(-e.deltaY * 0.0016), e.clientX - b.left, e.clientY - b.top);
  }, { passive: false });
  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    if (S.L.name === 'vine' || e.button !== 0 || e.target.closest('.node')) return;
    drag = { x: e.clientX, y: e.clientY, tx: S.tx, ty: S.ty, moved: false };
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) { drag.moved = true; svg.classList.add('panning'); }
    setView(S.k, drag.tx + dx, drag.ty + dy);
  });
  const end = () => { if (drag && !drag.moved) clearSel(); drag = null; svg.classList.remove('panning'); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', () => { drag = null; svg.classList.remove('panning'); });
  $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    const [W, H] = stageSize();
    if (b.dataset.zoom === 'fit') fit(S.L, true); else zoomAt(b.dataset.zoom === 'in' ? 1.3 : 1 / 1.3, W / 2, H / 2);
  }));
  addEventListener('resize', () => { renderTopicNarrow(); const want = layoutFor(); if (want.name !== S.L.name) go(want, false); else fit(); });
}

/* ---------- 보기 전환 ---------- */
function layoutFor() {
  if (isNarrow() && (S.view === 'map' || S.view === 'focus')) return layoutVine(S.side || 'T', stageSize()[0]);
  if (S.view === 'focus' && S.side) return layoutFocus(S.side);
  if (S.view === 'topic') return layoutTopic();
  return layoutMap();
}
let tweenId = 0;
function go(L, animate = true) {
  const from = S.L;
  S.L = L;
  document.body.dataset.view = S.view;
  document.body.dataset.layout = L.name;
  applyVis(L);
  buildLedger(L.name === 'focus' ? L.side : null);
  $$('.note', gAnnot).forEach((n) => n.classList.toggle('off', n.dataset.for !== L.name));
  renderLede(); renderPick(); renderKey();
  const id = ++tweenId;
  if (!from || !animate || reduce() || from.name === 'vine' || L.name === 'vine') {
    renderNodes(L.pos); renderStrands(L); CUR.pos = L.pos; placeFerryNote(); fit(L); refreshHot(); return;
  }
  // 위치와 가닥 조절점을 함께 보간한다
  const p0 = new Map(), p1 = L.pos, c0 = new Map(), c1 = new Map();
  for (const [k, v] of CUR.pos) p0.set(k, v);
  for (const s of M.strands) { c0.set(s.id, strandPts(s, from)); c1.set(s.id, strandPts(s, L)); }
  svg.classList.add('moving');
  const t0 = performance.now(), ms = 680;
  fit(L, true);
  const pos = new Map(), cps = new Map();
  const step = (now) => {
    if (id !== tweenId) return;
    const t = Math.min(1, (now - t0) / ms), e = ease(t);
    for (const [k, b] of p1) { const a = p0.get(k) || b; pos.set(k, [lerp(a[0], b[0], e), lerp(a[1], b[1], e)]); }
    for (const s of M.strands) { const a = c0.get(s.id), b = c1.get(s.id); cps.set(s.id, a.map((q, i) => [lerp(q[0], b[i][0], e), lerp(q[1], b[i][1], e)])); }
    renderNodes(pos); renderStrands(L, cps);
    if (t < 1) requestAnimationFrame(step); else { CUR.pos = L.pos; svg.classList.remove('moving'); refreshHot(); }
  };
  requestAnimationFrame(step);
}

function setState(patch, animate = true) {
  Object.assign(S, patch);
  writeHash();
  if (S.list) { renderList(); return; }
  renderTopicNarrow();
  go(layoutFor(), animate);
}
// 좁은 화면의 주제 보기: 지도 대신 낱말 줄. 막대는 4DROPS와 바실라키스 건수, 펼치면 게시물
function renderTopicNarrow() {
  const box = $('#tlist');
  const on = isNarrow() && S.view === 'topic';
  box.hidden = !on; svg.style.display = on ? 'none' : '';
  if (!on) return;
  const rows = M.tags.slice().sort((a, b) => b.post_count - a.post_count || a.label.localeCompare(b.label));
  box.innerHTML = rows.map((t) => `<details class="tl"${S.tag === t.id ? ' open' : ''} data-id="${esc(t.id)}"><summary><span class="tl-n">${esc(t.label)}${t.avoid ? '<span class="avoid-tx">회사 피할 표현</span>' : ''}</span><span class="tl-c">${t.post_count}건</span><span class="lean" aria-hidden="true"><span class="b c-gold" style="--w:${t.nT * 4}px"></span><span class="b c-olive" style="--w:${t.nV * 4}px"></span></span><span class="sr">4DROPS ${t.nT}건, 바실라키스 ${t.nV}건</span></summary>
    <ul class="p-list">${t.posts.slice().sort((a, b) => b.date.localeCompare(a.date)).map((p) => `<li><button type="button" class="lnk" data-open-post="${p.id}">${esc(p.short_title)}</button><span class="d">${esc(p.inf.label)}, ${p.side === 'T' ? '4DROPS' : 'EG200과 MG200'}</span></li>`).join('')}</ul></details>`).join('');
}

/* ---------- 강조(가리킴·고름) ---------- */
function related(id) {
  const n = M.nodes.get(id); const set = new Set([id]); const strands = new Set(); let tagStrands = [];
  if (!n) return { set, strands, tagStrands };
  const addPost = (p) => { set.add(p.id); set.add(p.joint.id); M.strands.filter((s) => s.post === p).forEach((s) => { strands.add(s.id); set.add(s.product.id); }); };
  if (n.kind === 'post') addPost(n);
  if (n.kind === 'joint') { n.inf.posts.forEach(addPost); }
  if (n.kind === 'product') M.strands.filter((s) => s.product === n).forEach((s) => addPost(s.post));
  if (n.kind === 'tag') { n.posts.forEach((p) => { set.add(p.id); set.add(p.joint.id); }); tagStrands = n.posts; }
  return { set, strands, tagStrands };
}
let hotIds = null, betaAnim = 0;
function refreshHot() {
  const id = S.hover || S.sel || (S.view === 'topic' ? S.tag : null);
  const { set, strands, tagStrands } = id ? related(id) : { set: null, strands: new Set(), tagStrands: [] };
  svg.classList.toggle('has-hot', !!id);
  for (const [nid, r] of R) r.g.classList.toggle('hot', !!set && set.has(nid));
  for (const s of M.strands) SR.get(s.id).classList.toggle('hot', strands.has(s.id));
  // 같은 사람의 다른 쪽 가지도 함께
  $$('.ferry', gExtra).forEach((f) => f.classList.toggle('hot', !!set && [...set].some((x) => x.startsWith('joint:') && x.endsWith(':' + f.dataset.inf.slice(11)))));
  // 고른 노드는 흐름을 4.5초만 돌린다(5초 넘는 움직임 없음)
  svg.classList.remove('flowing'); void svg.getBBox; requestAnimationFrame(() => svg.classList.add('flowing'));
  // 팽팽해지는 가닥: 강조된 가닥의 beta를 올린다
  const target = new Map(M.strands.map((s) => [s.id, strands.has(s.id) ? BETA_HOT : BETA]));
  const t0 = performance.now(), from = new Map(M.strands.map((s) => [s.id, s.beta])), my = ++betaAnim;
  const ms = reduce() ? 0 : 260;
  const step = (now) => {
    if (my !== betaAnim) return;
    const t = ms ? Math.min(1, (now - t0) / ms) : 1, e = ease(t);
    for (const s of M.strands) s.beta = lerp(from.get(s.id), target.get(s.id), e);
    if (!svg.classList.contains('moving')) renderStrands(S.L);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  drawTagStrands(id && M.nodes.get(id)?.kind === 'tag' ? M.nodes.get(id) : (S.view === 'topic' && S.tag ? M.nodes.get(S.tag) : null), tagStrands);
  hotIds = set;
}
function drawTagStrands(tag) {
  gTag.innerHTML = '';
  if (!tag || S.view !== 'topic') return;
  for (const p of tag.posts) {
    bundlePoints(tagBundle(tag, p, S.L), 0.9, tmp);
    el('path', { class: 'tstrand' + (tag.avoid ? ' is-avoid' : ''), d: offsetPath(tmp, 0) }, gTag);
  }
}
function clearSel() { if (S.sel || S.tag) { S.sel = null; if (S.view === 'topic') S.tag = null; writeHash(); closePanel(); refreshHot(); } }

/* ---------- 노드 이벤트·키보드 ---------- */
let roving = null;
function focusables() { return [...R.values()].filter((r) => !r.g.classList.contains('off')).map((r) => r.g); }
function setRoving(g, focus = true) {
  if (roving && roving !== g) roving.setAttribute('tabindex', -1);
  roving = g; g.setAttribute('tabindex', 0);
  if (focus) g.focus({ preventScroll: S.L.name !== 'vine' });
}
function activate(id) {
  const n = M.nodes.get(id);
  if (!n) return;
  if (n.kind === 'product') {
    if (n.empty) { S.sel = id; writeHash(); openPanel(n); refreshHot(); return; }
    setState({ view: 'focus', side: n.side, sel: id }); openPanel(n); return;
  }
  if (n.kind === 'tag') { S.tag = S.tag === id ? null : id; S.sel = S.tag; writeHash(); closePanel(); renderKey(); refreshHot(); live(S.tag ? `${n.label}, 게시물 ${n.post_count}건, 4DROPS ${n.nT}건, 바실라키스 ${n.nV}건` : ''); return; }
  S.sel = id; writeHash(); openPanel(n); refreshHot();
}
function bindNodes() {
  gNode.addEventListener('pointerover', (e) => { const g = e.target.closest('.node'); if (!g || g.classList.contains('off')) return; if (S.hover !== g.dataset.id) { S.hover = g.dataset.id; refreshHot(); } });
  gNode.addEventListener('pointerout', (e) => { const g = e.target.closest('.node'); if (!g) return; if (e.relatedTarget && g.contains(e.relatedTarget)) return; S.hover = null; refreshHot(); });
  gNode.addEventListener('click', (e) => { const g = e.target.closest('.node'); if (!g) return; setRoving(g, false); activate(g.dataset.id); });
  svg.addEventListener('focusin', (e) => { const g = e.target.closest('.node'); if (g) { S.hover = g.dataset.id; refreshHot(); live(g.getAttribute('aria-label')); } });
  svg.addEventListener('focusout', () => { S.hover = null; refreshHot(); });
  svg.addEventListener('keydown', (e) => {
    const g = e.target.closest('.node'); if (!g) return;
    const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (dirs[e.key]) {
      e.preventDefault();
      const [dx, dy] = dirs[e.key];
      const a = g.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      let best = null, bd = Infinity;
      for (const o of focusables()) {
        if (o === g) continue;
        const b = o.querySelector('.ring, .t-tag')?.getBoundingClientRect() || o.getBoundingClientRect();
        const bx = b.left + b.width / 2, by = b.top + b.height / 2, vx = bx - ax, vy = by - ay;
        const along = vx * dx + vy * dy; if (along <= 2) continue;
        const across = Math.abs(vx * dy - vy * dx);
        const d = along + across * 2.4;
        if (d < bd) { bd = d; best = o; }
      }
      if (best) setRoving(best);
    } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(g.dataset.id); }
    else if (e.key === 'Home') { e.preventDefault(); const f = focusables()[0]; if (f) setRoving(f); }
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#panel').hidden) { closePanel(true); S.sel = null; writeHash(); refreshHot(); return; }
  if (S.view === 'focus' && !isNarrow()) setState({ view: 'map', side: null, sel: null });
});
function live(t) { $('#live').textContent = t || ''; }

/* ---------- 머리글 문단·제품 고르기·범례 ---------- */
function renderLede() {
  const box = $('#lede');
  const nT = new Set(M.posts.filter((p) => p.side === 'T').map((p) => p.influencer)).size;
  const nV = new Set(M.posts.filter((p) => p.side === 'V').map((p) => p.influencer)).size;
  const nt = M.posts.filter((p) => p.side === 'T').length, nv = M.posts.length - nt;
  if (S.view === 'topic') {
    const t = S.tag && M.nodes.get(S.tag);
    box.innerHTML = isNarrow()
      ? `<h2>어떤 주제로 썼나</h2><p>게시물에 2건 이상 붙은 주제 ${M.tags.length}개, 많이 붙은 순입니다. 막대 앞은 4DROPS, 뒤는 바실라키스 건수이고, 누르면 쓴 게시물이 펼쳐집니다.</p>`
      : `<h2>어떤 주제로 썼나</h2><p>게시물에 2건 이상 붙은 주제 ${M.tags.length}개입니다. 왼쪽에 있을수록 4DROPS, 오른쪽일수록 바실라키스 게시물에 많이 붙었고, 위로 갈수록 건수가 많습니다.</p>`;
    return;
  }
  if (S.view === 'focus' && S.side) {
    const s = S.side, n = s === 'T' ? nT : nV, c = s === 'T' ? nt : nv;
    box.innerHTML = `<h2>${SIDE[s].long}</h2><p>${n}명이 ${c}건을 올렸습니다. 사람별로 묶고 게시일 순으로 놓았습니다.${s === 'V' ? ' EG200과 MG200은 34건 모두 한 게시물에 함께 나옵니다.' : ''}</p><p class="now"><a href="#view=map" data-go="map">관계 지도로 돌아가기</a></p>`;
    return;
  }
  box.innerHTML = `<h2>제품마다 누가 무엇을 했나</h2><p>협찬 게시물 ${M.posts.length}건을 제품에서 사람으로, 사람에서 게시물로 이었습니다. 4DROPS는 ${nT}명이 ${nt}건, 바실라키스 EG200과 MG200은 ${nV}명이 ${nv}건입니다.</p>`;
}
function renderPick() {
  const box = $('#pick');
  const narrow = isNarrow();
  const show = narrow ? (S.view !== 'topic') : (S.view === 'focus');
  box.hidden = !show;
  if (!show) return;
  const cur = S.side || 'T';
  const btn = (side, label, n) => `<button type="button" class="ibtn ibtn--seg" data-side="${side}" aria-pressed="${cur === side}">${label} <span class="n">${n}건</span></button>`;
  const nt = M.posts.filter((p) => p.side === 'T').length;
  box.innerHTML = (narrow ? '' : '<button type="button" class="ibtn" data-go="map">전체 지도</button>') + btn('T', '4DROPS', nt) + btn('V', 'EG200과 MG200', M.posts.length - nt);
}
function renderKey() {
  const box = $('#key');
  if (S.view === 'topic') {
    const t = S.tag && M.nodes.get(S.tag);
    const now = t ? `<div class="k-now"><p class="k-t">${esc(t.label)} <span>${t.post_count}건</span></p><p>4DROPS ${t.nT}건, 바실라키스 ${t.nV}건</p>${t.avoid ? '<p class="k-avoid">회사 피할 표현(건강 효능 주장). 재생성에 그대로 쓰지 않습니다.</p>' : ''}</div>` : '<div class="k-now"><p>낱말을 누르면 그 주제를 쓴 게시물로 이어집니다.</p></div>';
    box.innerHTML = now + `<p class="k-row"><span class="k-sw tline" aria-hidden="true"></span>고른 주제에서 게시물로</p><p class="k-row"><svg class="k-sv" viewBox="-6 -6 12 12" aria-hidden="true"><path d="M0,-5L5,0L0,5L-5,0Z" class="avoid-mark"/></svg>회사 피할 표현(건강 효능)</p><p class="k-row muted">글자 크기는 붙은 건수</p>`;
    return;
  }
  box.innerHTML = `
  <p class="k-row"><span class="k-sw c-gold" aria-hidden="true"></span>4DROPS <span class="k-sw c-olive" aria-hidden="true"></span>EG200 <span class="k-sw c-ripe" aria-hidden="true"></span>MG200</p>
  <p class="k-row"><svg class="k-sv" viewBox="-7 -7 14 14" aria-hidden="true"><path class="dot c-olive fill" d="M0,-6A6,6 0 0 0 0,6Z"/><path class="dot c-ripe fill" d="M0,-6A6,6 0 0 1 0,6Z"/></svg>두 오일을 함께 다룬 게시물</p>
  <p class="k-row"><svg class="k-sv" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="5" class="kdot"/></svg>블로그 <svg class="k-sv" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="4.5" class="kring"/></svg>캐러셀 <svg class="k-sv" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="4.5" class="kring"/><circle r="1.6" class="kpip"/></svg>릴스</p>
  <p class="k-row muted">점 크기는 좋아요. 경과일이 달라 같은 포맷끼리만 견줍니다.</p>
  <p class="k-row muted">제품을 누르면 그 제품만 펼칩니다.</p>
  <p class="k-row muted k-lo">게시물 이름은 확대하거나 가리키면 보입니다.</p>`;
}

/* ---------- 상세 패널 ---------- */
let lastFocus = null;
function openPanel(n) {
  const box = $('#panel');
  lastFocus = document.activeElement;
  const img = (src, alt) => (src ? `<img src="../${esc(src)}" alt="${esc(alt)}" loading="lazy">` : '');
  let html = '';
  if (n.kind === 'post') {
    const href = DETAIL_PAGE[n.stem] || 'posts.html';
    const prods = n.side === 'T' ? '4DROPS' : 'EG200과 MG200';
    html = `<p class="p-kind">게시물</p><h2>${esc(n.short_title)}</h2>
      <figure class="p-photo">${img(n.image && n.image.thumb, n.short_title + ' 대표 이미지')}</figure>
      <dl class="p-meta"><dt>인플루언서</dt><dd><button type="button" class="lnk" data-open="${esc(n.joint.id)}">${esc(n.inf.label)}</button></dd>
      <dt>제품</dt><dd>${prods}</dd><dt>게시일</dt><dd>${n.date} (구간 ${n.period.n})</dd><dt>포맷</dt><dd>${FORMAT[n.format]}, ${TYPE[n.content_type] || ''}</dd><dt>좋아요</dt><dd>${n.likes}</dd></dl>
      <p class="p-sum">${esc((n.summary_first_sentence || '').replace(/`/g, ''))}</p>
      ${n.pair ? `<p class="p-line">같은 협찬의 짝: <button type="button" class="lnk" data-open="${esc(n.pair.id)}">${esc(n.pair.short_title)}</button> (${FORMAT[n.pair.format]})</p>` : ''}
      ${n.overviews.length ? `<p class="p-line">인용한 종합 페이지: ${n.overviews.map((o) => esc(o.label)).join(', ')}</p>` : ''}
      ${n.tags.length ? `<p class="p-sub">주제</p><p class="p-tags">${n.tags.map((t) => M.nodes.get('tag:' + t) ? `<button type="button" class="chip" data-tag="tag:${esc(t)}">${esc(t)}</button>` : `<span class="chip is-plain">${esc(t)}</span>`).join('')}</p>` : ''}
      <p class="p-go"><a href="${href}">게시물 페이지 열기</a></p>`;
  } else if (n.kind === 'joint') {
    const f = n.inf;
    html = `<p class="p-kind">인플루언서</p><h2>${esc(f.label)}</h2><p class="p-sub2">${esc(f.display_name)}</p>
      <p class="p-line">${f.sides.size > 1 ? '두 제품을 모두 다뤘습니다. ' : ''}게시물 ${f.posts.length}건</p>
      <ul class="p-list">${f.posts.slice().sort((a, b) => a.date.localeCompare(b.date)).map((p) => `<li><button type="button" class="lnk" data-open="${p.id}">${esc(p.short_title)}</button><span class="d">${p.date} ${FORMAT[p.format]}, ${p.side === 'T' ? '4DROPS' : 'EG200과 MG200'}</span></li>`).join('')}</ul>`;
  } else if (n.kind === 'product') {
    const ps = M.posts.filter((p) => p.side === n.side);
    html = `<p class="p-kind">제품</p><h2>${esc(n.brand.replace(' (4Drops)', ''))} ${esc(n.label)}</h2>
      <figure class="p-photo">${img(n.image && n.image.thumb, n.brand + ' ' + n.label)}</figure>
      <dl class="p-meta"><dt>분류</dt><dd>${esc(n.category)}</dd><dt>게시물</dt><dd>${n.post_count}건</dd>${n.empty ? '' : `<dt>인플루언서</dt><dd>${new Set(ps.map((p) => p.influencer)).size}명</dd>`}</dl>
      ${n.empty ? '<p class="p-line">아직 협찬 게시물이 없습니다.</p>' : n.side === 'V' ? '<p class="p-line">EG200과 MG200은 34건 모두 한 게시물에 함께 나옵니다.</p>' : ''}
      ${n.empty ? '' : `<p class="p-go"><button type="button" class="ibtn" data-focus-side="${n.side}">${n.side === 'T' ? '4DROPS' : 'EG200과 MG200'}만 펼치기</button></p>`}`;
  } else if (n.kind === 'tag') {
    html = `<p class="p-kind">주제</p><h2>${esc(n.label)}</h2>${n.avoid ? '<p class="p-avoid">회사 피할 표현(건강 효능 주장). 재생성에 그대로 쓰지 않습니다.</p>' : ''}
      <dl class="p-meta"><dt>게시물</dt><dd>${n.post_count}건</dd><dt>4DROPS</dt><dd>${n.nT}건</dd><dt>바실라키스</dt><dd>${n.nV}건</dd></dl>
      <ul class="p-list">${n.posts.slice().sort((a, b) => b.date.localeCompare(a.date)).map((p) => `<li><button type="button" class="lnk" data-open="${p.id}">${esc(p.short_title)}</button><span class="d">${esc(p.inf.label)}, ${p.date}</span></li>`).join('')}</ul>`;
  }
  box.innerHTML = `<button type="button" class="ibtn ibtn--icon p-close" aria-label="상세 닫기"><span class="ic i-x" aria-hidden="true"></span></button>${html}`;
  const was = box.hidden;
  box.hidden = false;
  document.body.classList.add('has-panel');
  const nid = n.kind === 'joint' || n.kind === 'post' || n.kind === 'product' ? n.id : null;
  if (S.L && !S.list && nid) requestAnimationFrame(() => ensureVisible(nid));
  void was;
}
function closePanel(restore = false) {
  const box = $('#panel'); if (box.hidden) return;
  box.hidden = true; document.body.classList.remove('has-panel');
  if (restore && lastFocus && document.contains(lastFocus)) lastFocus.focus();
}
function bindPanel() {
  $('#panel').addEventListener('click', (e) => {
    if (e.target.closest('.p-close')) { closePanel(true); S.sel = null; if (S.view === 'topic') S.tag = null; writeHash(); refreshHot(); return; }
    const o = e.target.closest('[data-open]');
    if (o) { const id = o.dataset.open; const n = M.nodes.get(id); if (n.kind === 'post' && S.view === 'focus' && S.side !== n.side) setState({ view: 'map', side: null }); activate(id); const g = R.get(id)?.g; if (g) setRoving(g, false); return; }
    const t = e.target.closest('[data-tag]');
    if (t) { closePanel(); setState({ view: 'topic', side: null, tag: t.dataset.tag, sel: t.dataset.tag }); return; }
    const f = e.target.closest('[data-focus-side]');
    if (f) { setState({ view: 'focus', side: f.dataset.focusSide }); }
  });
}

/* ---------- 목록 판 ---------- */
function renderList() {
  const stage = $('#stage'), list = $('#list');
  stage.hidden = S.list; list.hidden = !S.list;
  $('[data-list-toggle]').setAttribute('aria-pressed', String(S.list));
  $('[data-list-toggle]').textContent = S.list ? '지도로 보기' : '목록으로 보기';
  document.body.dataset.list = S.list ? '1' : '0';
  if (!S.list) return;
  closePanel();
  if (S.view === 'topic') {
    const rows = M.tags.slice().sort((a, b) => b.post_count - a.post_count || a.label.localeCompare(b.label));
    list.innerHTML = `<div class="l-in"><h2>주제 ${rows.length}개</h2><p class="l-lede">게시물 2건 이상에 붙은 주제. 막대는 4DROPS와 바실라키스 게시물 건수입니다.</p>
    <table class="ltab"><thead><tr><th scope="col">주제</th><th scope="col" class="num">4DROPS</th><th scope="col" class="num">바실라키스</th><th scope="col" class="num">합계</th><th scope="col"><span class="sr">비율</span></th></tr></thead><tbody>
    ${rows.map((t) => `<tr><th scope="row">${esc(t.label)}${t.avoid ? ' <span class="avoid-tx">회사 피할 표현</span>' : ''}</th><td class="num">${t.nT}</td><td class="num">${t.nV}</td><td class="num">${t.post_count}</td><td class="lean" aria-hidden="true"><span class="b c-gold" style="--w:${t.nT * 6}px"></span><span class="b c-olive" style="--w:${t.nV * 6}px"></span></td></tr>`).join('')}
    </tbody></table></div>`;
    return;
  }
  const block = (side) => {
    const js = M.joints.filter((j) => j.side === side).sort((a, b) => a.order - b.order);
    return `<section class="l-sec"><h2>${SIDE[side].long} <span class="l-n">${js.length}명, ${js.reduce((a, j) => a + j.posts.length, 0)}건</span></h2>
    <table class="ltab"><thead><tr><th scope="col">인플루언서</th><th scope="col">게시물</th><th scope="col" class="c-fmt">포맷</th><th scope="col">게시일</th><th scope="col" class="num c-per">구간</th><th scope="col" class="num">좋아요</th></tr></thead><tbody>
    ${js.map((j) => j.posts.map((p, i) => `<tr${i === 0 ? ' class="grp"' : ''}>${i === 0 ? `<th scope="rowgroup" rowspan="${j.posts.length}">${esc(j.inf.label)}${j.shared ? '<span class="l-both">두 제품</span>' : ''}</th>` : ''}<td><a href="${DETAIL_PAGE[p.stem] || 'posts.html'}">${esc(p.short_title)}</a></td><td class="c-fmt">${FORMAT[p.format]}</td><td class="num nw">${p.date}</td><td class="num c-per">${p.period.n}</td><td class="num">${p.likes}</td></tr>`).join('')).join('')}
    </tbody></table></section>`;
  };
  const empty = M.products.filter((p) => p.empty);
  list.innerHTML = `<div class="l-in">${block('T')}${block('V')}<section class="l-sec"><h2>게시물 없는 제품 <span class="l-n">${empty.length}종</span></h2><p>${empty.map((p) => `${esc(p.brand)} ${esc(p.label)}`).join(', ')}</p></section></div>`;
}

/* ---------- 찾기 ---------- */
function bindSearch() {
  const inp = $('#isearch'), ul = $('#isearch-list');
  let items = [], idx = -1;
  const pool = () => [
    ...M.posts.map((p) => ({ id: p.id, label: p.short_title, sub: `${p.inf.label}, ${FORMAT[p.format]}` })),
    ...[...M.infs.values()].map((f) => ({ id: M.joints.find((j) => j.inf === f).id, label: f.label, sub: f.display_name })),
    ...M.tags.map((t) => ({ id: t.id, label: t.label, sub: `주제 ${t.post_count}건` })),
    ...M.products.map((p) => ({ id: p.id, label: `${p.brand} ${p.label}`, sub: `제품 ${p.post_count}건` })),
  ];
  const close = () => { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); idx = -1; };
  const show = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { close(); return; }
    items = pool().filter((x) => (x.label + ' ' + x.sub).toLowerCase().includes(q)).slice(0, 8);
    ul.innerHTML = items.length ? items.map((x, i) => `<li role="option" id="sr-${i}" data-i="${i}" aria-selected="false"><span class="o-l">${esc(x.label)}</span><span class="o-s">${esc(x.sub)}</span></li>`).join('') : '<li class="o-none" role="option" aria-disabled="true">찾은 항목이 없습니다</li>';
    ul.hidden = false; inp.setAttribute('aria-expanded', 'true'); idx = -1;
  };
  const pick = (x) => {
    close(); inp.value = '';
    const n = M.nodes.get(x.id);
    if (n.kind === 'tag') { setState({ view: 'topic', side: null, tag: x.id, sel: x.id }); if (isNarrow()) openPanel(n); return; }
    if (S.view !== 'map' && !isNarrow()) setState({ view: 'map', side: null });
    if (isNarrow() && n.side && S.side !== n.side) setState({ view: 'map', side: n.side });
    activate(x.id); const g = R.get(x.id)?.g; if (g) setRoving(g);
  };
  inp.addEventListener('input', show);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (ul.hidden || !items.length) return;
      idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      $$('li', ul).forEach((li, i) => li.setAttribute('aria-selected', String(i === idx)));
      inp.setAttribute('aria-activedescendant', 'sr-' + idx);
    } else if (e.key === 'Enter') { e.preventDefault(); const x = items[idx >= 0 ? idx : 0]; if (x && !ul.hidden) pick(x); }
    else if (e.key === 'Escape') { close(); }
  });
  ul.addEventListener('pointerdown', (e) => { const li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); pick(items[Number(li.dataset.i)]); } });
  inp.addEventListener('blur', () => setTimeout(close, 120));
}

/* ---------- 주소 ---------- */
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const v = h.get('view');
  S.view = v === 'topic' || v === 'focus' ? v : 'map';
  S.side = h.get('p') === 'V' ? 'V' : h.get('p') === 'T' ? 'T' : null;
  if (S.view === 'focus' && !S.side) S.view = 'map';
  S.tag = h.get('tag') ? 'tag:' + h.get('tag') : null;
  S.sel = h.get('node') || (S.view === 'topic' ? S.tag : null);
  S.list = h.get('list') === '1';
}
function writeHash() {
  const h = new URLSearchParams();
  if (S.view !== 'map') h.set('view', S.view);
  if (S.side && (S.view === 'focus' || isNarrow())) h.set('p', S.side);
  if (S.view === 'topic' && S.tag) h.set('tag', S.tag.slice(4));
  else if (S.sel) h.set('node', S.sel);
  if (S.list) h.set('list', '1');
  const s = h.toString();
  history.replaceState(null, '', s ? '#' + s : location.pathname + location.search);
  $$('[data-go]').forEach((a) => { if (a.closest('.iviews')) a.toggleAttribute('aria-current', a.dataset.go === (S.view === 'topic' ? 'topic' : 'map')); if (a.closest('.iviews') && a.dataset.go === (S.view === 'topic' ? 'topic' : 'map')) a.setAttribute('aria-current', 'page'); });
}

/* ---------- 첫 진입 연출 ---------- */
function entrance() {
  if (reduce() || S.view !== 'map' || S.list || isNarrow() || S.sel) return;
  svg.classList.add('enter');
  let i = 0;
  const order = M.strands.slice().sort((a, b) => (a.post.side === b.post.side ? 0 : a.post.side === 'T' ? -1 : 1) || CUR.pos.get(a.post.id)[1] - CUR.pos.get(b.post.id)[1]);
  for (const s of order) {
    const p = SR.get(s.id); const len = p.getTotalLength();
    const side = s.post.side, rank = side === 'T' ? i : i - 23 * 0;
    p.style.setProperty('--len', len.toFixed(0));
    p.style.setProperty('--d', (380 + (CUR.pos.get(s.post.id)[1] + 460) * 0.9).toFixed(0) + 'ms');
    i += 1; void rank;
  }
  for (const [id, r] of R) {
    const n = r.n; const y = CUR.pos.get(id)?.[1] ?? 0;
    const d = n.kind === 'product' ? 60 + (y + 200) * 0.6 : n.kind === 'joint' ? 700 + (y + 460) * 0.9 : n.kind === 'post' ? 1050 + (y + 460) * 0.9 : 0;
    r.g.style.setProperty('--d', d.toFixed(0) + 'ms');
  }
  setTimeout(() => { svg.classList.remove('enter'); svg.classList.add('entered'); }, 2900);
}

/* ---------- 시작 ---------- */
async function main() {
  await load();
  buildSvg();
  readHash();
  bindZoom(); bindNodes(); bindPanel(); bindSearch();
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-go]');
    if (a) { e.preventDefault(); setState({ view: a.dataset.go, side: null, sel: null, tag: null, list: false }); closePanel(); renderList(); return; }
    const b = e.target.closest('[data-side]');
    if (b) { setState({ view: isNarrow() ? 'map' : 'focus', side: b.dataset.side, sel: null }); closePanel(); }
  });
  $('#tlist').addEventListener('click', (e) => { const b = e.target.closest('[data-open-post]'); if (b) openPanel(M.nodes.get(b.dataset.openPost)); });
  $('#tlist').addEventListener('toggle', (e) => { const d = e.target.closest('details'); if (d && d.open) { S.tag = d.dataset.id; writeHash(); } }, true);
  $('[data-list-toggle]').addEventListener('click', () => { S.list = !S.list; writeHash(); renderList(); if (!S.list) go(layoutFor(), false); });
  // 첫 포커스 노드
  const first = R.get('product:trofico-4drops').g; first.setAttribute('tabindex', 0); roving = first;
  renderList();
  renderTopicNarrow();
  go(layoutFor(), false);
  if (S.sel && M.nodes.get(S.sel) && M.nodes.get(S.sel).kind !== 'tag') openPanel(M.nodes.get(S.sel));
  refreshHot();
  entrance();
  document.documentElement.classList.add('ink-ready');
  addEventListener('vp-theme', () => {});
  window.__ink = { S, M, perf };
}

// 성능 측정(시안 확인용): 전환·가리킴을 돌리며 rAF 간격을 잰다
async function perf() {
  const frames = []; let last = performance.now(), run = true;
  const tick = (t) => { frames.push(t - last); last = t; if (run) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const leaves = M.posts.slice(0, 20);
  for (const p of leaves) { S.hover = p.id; refreshHot(); await wait(60); }
  S.hover = null; refreshHot();
  setState({ view: 'focus', side: 'V' }); await wait(900);
  setState({ view: 'topic', side: null }); await wait(900);
  for (const t of M.tags.slice(0, 10)) { S.hover = t.id; refreshHot(); await wait(60); }
  S.hover = null; setState({ view: 'map', side: null, tag: null, sel: null }); await wait(900);
  run = false;
  const f = frames.slice(2).sort((a, b) => a - b);
  const avg = f.reduce((a, b) => a + b, 0) / f.length;
  return { frames: f.length, avgMs: +avg.toFixed(2), fps: +(1000 / avg).toFixed(1), p95Ms: +f[Math.floor(f.length * 0.95)].toFixed(2), worstMs: +f[f.length - 1].toFixed(2) };
}

main();
