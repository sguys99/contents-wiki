// 그래프 시안 V3 "밤의 성좌". 의존성 없음(캔버스 2D). 데이터는 ../data/graph.json(기준 주소 final/).
// 주소 인자: ?view=tags (주제 겹쳐 보기), ?sel=노드id, ?t=밀리초 (등장 장면을 그 시각에 멈춤, 스크린샷용), ?still=1 (흔들림 끔)
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const Q = new URLSearchParams(location.search);
const FREEZE = Q.has('t') ? Number(Q.get('t')) : null;
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = () => innerWidth <= 760;

/* ---------- 색 (README "색 전략": dataviz 검증기 dark, --pairs all, 바탕 #0f100c 통과) ---------- */
const P = {
  'trofico-4drops': { c: '#c8942d', lite: '#f1c977', rgb: [200, 148, 45], short: '4DROPS', full: 'Trofico 4DROPS' },
  'vassilakis-eg200': { c: '#00a7af', lite: '#66dadd', rgb: [0, 167, 175], short: 'EG200', full: 'Vassilakis EG200' },
  'vassilakis-mg200': { c: '#da5b76', lite: '#f49db1', rgb: [218, 91, 118], short: 'MG200', full: 'Vassilakis MG200' },
};
const NONE = '#6f6a5c', INK = '#ece6d6', INK2 = '#c9c0ac', MUTED = '#a39b87', SKY = '#0f100c', FOCUS = '#f3e7c4', CREAM = [237, 229, 207];
const BALSAMIC = { 'castelli-iotti-dark': ['Castelli Iotti', 'Dark'], 'castelli-iotti-white': ['Castelli Iotti', 'White'], 'valeri-dark': ['Valeri', 'Dark'], 'valeri-dark-tube': ['Valeri', 'Dark Tube'] };
const AVOID = new Set(['천연위고비']); // G5: 회사가 피하는 건강 효능 표현만. "공복"은 아님
const FORMAT = { 'blog-post': '블로그 글', carousel: '캐러셀', reel: '릴스' };
const SANS = '"VP Sans", -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const SERIF = '"EB Garamond", "Noto Serif KR", "AppleMyungjo", serif';

/* ---------- 배치 상수 (세계 좌표) ---------- */
const CL = {
  T: { id: 'T', cx: -360, cy: 10, r1: 148, r2: 190, rInf: 262, products: ['trofico-4drops'] },
  V: { id: 'V', cx: 330, cy: 0, r1: 166, r2: 212, rInf: 292, products: ['vassilakis-eg200', 'vassilakis-mg200'] },
};
const GAP_DEG = 18;
const R_POST = 17, R_PROD_T = 36, R_PROD_V = 28;

const S = {
  mode: Q.get('view') === 'tags' ? 'tags' : 'sky',
  sel: null, hover: null, kf: null, focusCl: null, list: false,
  still: Q.has('still') || RM.matches, paused: false,
  cam: { x: 0, y: 0, k: 1, ox: 0, oy: 0 }, camFrom: null, camTo: null, camT0: 0, camDur: 700,
  W: 0, H: 0, dpr: 1, t0: performance.now(), now: 0, dirty: true, entranceDone: false,
};
let nodes = [], byId = new Map(), posts = [], infls = [], tags = [], prods = [], edges = [], periods = [];
const cv = $('#cv'), ctx = cv.getContext('2d');

const isPortrait = () => { const r = document.getElementById('sky').getBoundingClientRect(); return narrow() && r.height > r.width * 1.15; };

/* ---------- 데이터 ---------- */
async function load() {
  const r = await fetch('../data/graph.json');
  if (!r.ok) throw new Error('graph.json ' + r.status);
  const g = await r.json();
  nodes = g.nodes.map((n) => ({ ...n, x: 0, y: 0, px: 0, py: 0, a: 1, seed: hash(n.id) }));
  nodes.forEach((n) => byId.set(n.id, n));
  posts = nodes.filter((n) => n.kind === 'post');
  infls = nodes.filter((n) => n.kind === 'influencer');
  tags = nodes.filter((n) => n.kind === 'tag');
  prods = nodes.filter((n) => n.kind === 'product');
  const company = byId.get('company:vanaplace');
  const tagSet = new Set(tags.map((t) => t.label));
  for (const p of posts) {
    p.slugs = p.products;
    p.cl = p.products.includes('trofico-4drops') ? 'T' : 'V';
    p.inf = byId.get('influencer:' + p.influencer);
    p.tagNodes = (p.tags || []).filter((t) => tagSet.has(t)).map((t) => byId.get('tag:' + t));
    p.sources = [];
  }
  for (const e of g.edges) if (e.kind === 'source') byId.get(e.target)?.sources?.push(byId.get(e.source));
  for (const i of infls) {
    i.posts = posts.filter((p) => p.inf === i);
    i.cls = new Set(i.posts.map((p) => p.cl));
    i.bridge = i.cls.size > 1;
    i.name = i.display_name || i.label;
  }
  for (const t of tags) {
    t.posts = posts.filter((p) => p.tagNodes.includes(t));
    t.nT = t.posts.filter((p) => p.cl === 'T').length;
    t.nV = t.posts.length - t.nT;
  }
  for (const pr of prods) {
    pr.slug = pr.id.slice(8);
    pr.posts = posts.filter((p) => p.products.includes(pr.slug));
    pr.infls = [...new Set(pr.posts.map((p) => p.inf))];
    pr.cl = pr.slug === 'trofico-4drops' ? 'T' : P[pr.slug] ? 'V' : null;
  }
  // G2 협찬 구간: 게시일 간격이 14일을 넘으면 새 구간
  const days = [...new Set(posts.map((p) => p.date))].sort();
  let cur = null;
  for (const d of days) {
    if (cur && (Date.parse(d) - Date.parse(cur.to)) / 864e5 <= 14) cur.to = d;
    else { cur = { from: d, to: d }; periods.push(cur); }
  }
  periods.forEach((pe, i) => { pe.n = i + 1; });
  for (const p of posts) p.period = periods.find((pe) => p.date >= pe.from && p.date <= pe.to);
  S.portrait = isPortrait();
  layout(company);
  buildEdges(company);
  loadImages();
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }
const periodLabel = (pe) => { const a = pe.from.slice(0, 7).replace('-', '.'), b = pe.to.slice(0, 7).replace('-', '.'); return a === b ? a : `${a}~${b.slice(5)}`; };

/* ---------- 배치: 제품마다 별자리 하나. 게시물은 12시부터 시계 방향으로 게시일 순, 구간 사이에 틈 ---------- */
function layout(company) {
  const por = S.portrait;
  Object.assign(CL.T, por ? { cx: 0, cy: -330 } : { cx: -360, cy: 10 });
  Object.assign(CL.V, por ? { cx: 0, cy: 340 } : { cx: 330, cy: 0 });
  for (const cl of Object.values(CL)) {
    const ps = posts.filter((p) => p.cl === cl.id).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
    const groups = periods.map((pe) => ps.filter((p) => p.period === pe)).filter((g) => g.length);
    const step = (360 - GAP_DEG * groups.length) / ps.length;
    let ang = -90 + GAP_DEG / 2, k = 0;
    cl.sectors = [];
    for (const g of groups) {
      const a0 = ang;
      g.forEach((p, j) => {
        const a = (ang + (j + 0.5) * step) * Math.PI / 180;
        const r = k % 2 ? cl.r2 : cl.r1;
        p.ang = a; p.x = cl.cx + Math.cos(a) * r; p.y = cl.cy + Math.sin(a) * r; p.rank = k / ps.length; k++;
      });
      ang += g.length * step;
      const mid = ((a0 + ang) / 2) * Math.PI / 180;
      const sec = { period: g[0].period, n: g.length, mid, wx: cl.cx + Math.cos(mid) * cl.r1 * 0.46, wy: cl.cy + Math.sin(mid) * cl.r1 * 0.46, a0: a0 * Math.PI / 180, a1: ang * Math.PI / 180 };
      cl.sectors.push(sec);
      g.forEach((p) => { p.sec = sec; });
      ang += GAP_DEG;
    }
    // 인플루언서: 자기 게시물 각도의 평균 자리, 바깥 고리. 겹치면 각도로 밀어낸다
    const ins = infls.filter((i) => !i.bridge && i.cls.has(cl.id));
    for (const i of ins) {
      let sx = 0, sy = 0; i.posts.forEach((p) => { sx += Math.cos(p.ang); sy += Math.sin(p.ang); });
      i.ang = Math.atan2(sy, sx);
    }
    ins.sort((a, b) => a.ang - b.ang);
    const minGap = 30 / cl.rInf;
    for (let it = 0; it < 80; it++) {
      for (let j = 0; j < ins.length; j++) {
        const a = ins[j], b = ins[(j + 1) % ins.length];
        let d = b.ang - a.ang; if (j === ins.length - 1) d += Math.PI * 2;
        if (d < minGap) { const m = (minGap - d) / 2; a.ang -= m; b.ang += m; }
      }
    }
    ins.forEach((i, j) => { const r = cl.rInf + (j % 2 ? 14 : 0); i.x = cl.cx + Math.cos(i.ang) * r; i.y = cl.cy + Math.sin(i.ang) * r; });
  }
  // 두 별자리를 모두 쓴 사람: 가운데 틈
  const br = infls.filter((i) => i.bridge).sort((a, b) => mean(a.posts, 'y') - mean(b.posts, 'y'));
  br.forEach((i, j) => { if (por) { i.x = -110 + j * 110; i.y = -10; } else { i.x = -29; i.y = -110 + j * 105; } });
  // 제품 별
  for (const pr of prods) {
    if (pr.slug === 'trofico-4drops') { pr.x = CL.T.cx; pr.y = CL.T.cy; pr.r = R_PROD_T; }
    else if (pr.slug === 'vassilakis-eg200') { pr.x = CL.V.cx - 30; pr.y = CL.V.cy; pr.r = R_PROD_V; }
    else if (pr.slug === 'vassilakis-mg200') { pr.x = CL.V.cx + 30; pr.y = CL.V.cy; pr.r = R_PROD_V; }
  }
  // 회사와 게시물 없는 발사믹 4종: 위쪽 한 줄
  const crownY = por ? CL.T.cy - CL.T.rInf - 80 : -372;
  company.x = -15; company.y = crownY; company.r = 8;
  const bx = { 'castelli-iotti-dark': -335, 'castelli-iotti-white': -195, 'valeri-dark': 165, 'valeri-dark-tube': 305 };
  for (const pr of prods) if (bx[pr.slug] != null) { pr.x = bx[pr.slug]; pr.y = crownY; pr.r = 8; pr.dim = true; }
  for (const p of posts) p.r = R_POST;
  for (const i of infls) i.r = 3.2;
}
const mean = (arr, k) => arr.reduce((s, x) => s + x[k], 0) / arr.length;

function buildEdges(company) {
  for (const pr of prods) edges.push({ kind: 'carries', a: company, b: pr, seed: hash(pr.id) });
  for (const p of posts) edges.push({ kind: 'feat', a: p, b: p.cl === 'T' ? byId.get('product:trofico-4drops') : byId.get('product:vassilakis-eg200'), seed: p.seed });
  for (const p of posts) if (p.inf) edges.push({ kind: 'auth', a: p, b: p.inf, seed: hash(p.id + 'a') });
  for (const t of tags) for (const p of t.posts) edges.push({ kind: 'tag', a: t, b: p, seed: hash(t.id + p.id) });
}

/* ---------- 주제 겹쳐 보기: 태그가 양옆 괄호 모양 줄로 선다 ---------- */
let tagLayoutKey = '';
function layoutTags() {
  const key = `${S.W}x${S.H}`;
  if (key === tagLayoutKey) return;
  tagLayoutKey = key;
  const fit = fitFor(skyBounds(), narrow() ? 0 : 190, true);
  const left = [], right = [];
  const lean = (t) => t.nT / 23 - t.nV / 34;
  [...tags].sort((a, b) => lean(b) - lean(a)).forEach((t) => (lean(t) > 0 ? left : right).push(t));
  while (left.length > right.length + 2) right.unshift(left.pop());
  while (right.length > left.length + 2) left.push(right.shift());
  const b = skyBounds();
  for (const [side, arr] of [[-1, left], [1, right]]) {
    arr.sort((a, c) => mean(a.posts, 'y') - mean(c.posts, 'y'));
    const avail = S.H - 120;
    const step = Math.min(24, avail / arr.length) / fit.k;
    const n = arr.length, half = (n - 1) / 2;
    arr.forEach((t, j) => {
      const u = (j - half) / Math.max(half, 1);
      const bulge = (1 - u * u) * 26 / fit.k;
      t.side = side;
      t.x = (side < 0 ? b.x0 : b.x1) + side * (34 / fit.k + bulge);
      t.y = (b.y0 + b.y1) / 2 + 10 + (j - half) * step;
      t.r = 3;
    });
  }
}

/* ---------- 사진: 원으로 잘라 둔다 ---------- */
const imgs = new Map();
function loadImages() {
  for (const n of [...posts, ...prods]) {
    if (!n.image?.thumb) continue;
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => { n.disc = disc(im, n.kind === 'product' ? 256 : 160, n.kind === 'product'); S.dirty = true; };
    im.src = '../' + n.image.thumb;
    imgs.set(n.id, im);
  }
}
function disc(im, size, contain) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); x.clip();
  const iw = im.naturalWidth, ih = im.naturalHeight;
  if (contain) { // 제품 사진은 병이 잘리지 않게 위쪽 중심으로 조금 넓게
    const s = Math.max(size / iw, size / ih) * 1.0;
    x.fillStyle = '#0b0c09'; x.fillRect(0, 0, size, size);
    x.drawImage(im, (size - iw * s) / 2, (size - ih * s) / 2.6, iw * s, ih * s);
  } else {
    const s = Math.max(size / iw, size / ih);
    x.drawImage(im, (size - iw * s) / 2, (size - ih * s) / 2, iw * s, ih * s);
  }
  return c;
}
// 빛 무리: 기름을 통과한 빛처럼 가운데가 밝고 넓게 퍼지는 따뜻한 원. 색마다 한 장
const halos = new Map();
function halo(rgb, lite) {
  const k = rgb.join(',');
  if (halos.has(k)) return halos.get(k);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  const [r, gg, b] = rgb, [lr, lg, lb] = lite || rgb;
  g.addColorStop(0, `rgba(${lr},${lg},${lb},0.50)`);
  g.addColorStop(0.22, `rgba(${r},${gg},${b},0.24)`);
  g.addColorStop(0.5, `rgba(${Math.round(r * 0.8 + 40)},${Math.round(gg * 0.8 + 28)},${Math.round(b * 0.8 + 8)},0.07)`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  halos.set(k, c); return c;
}
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/* ---------- 카메라 ---------- */
const compact = () => !!S.focusCl || !!S.sel;
function insets(noPanel) {
  const nar = narrow();
  const ledger = $('#ledger');
  const panelOpen = !noPanel && !$('#panel').hidden;
  const L = nar || compact() ? 0 : ledger.getBoundingClientRect().right - $('#well').getBoundingClientRect().left - 24;
  const T = nar && !S.focusCl ? ledger.getBoundingClientRect().height : nar ? 52 : 0;
  const R = !nar && panelOpen ? $('#panel').offsetWidth : 0;
  const B = nar ? (panelOpen ? $('#panel').offsetHeight : 0) + 44 : 40;
  return { L: Math.max(0, L), T, R, B };
}
function refLeft() { if (narrow()) return 0; const pad = Math.max(24, (innerWidth - 1360) / 2 + 24); return pad + (innerWidth <= 1100 ? 264 : 312); }
function skyBounds() {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const n of nodes) if (n.kind !== 'tag' && n.kind !== 'overview') { x0 = Math.min(x0, n.x - (n.r || 4)); x1 = Math.max(x1, n.x + (n.r || 4)); y0 = Math.min(y0, n.y - (n.r || 4)); y1 = Math.max(y1, n.y + (n.r || 4)); }
  return { x0: x0 - 10, y0: y0 - 10, x1: x1 + 10, y1: y1 + 34 };
}
function tagBounds() {
  const b = skyBounds();
  let x0 = b.x0, x1 = b.x1;
  for (const t of tags) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); }
  return { ...b, x0, x1 };
}
function fitFor(b, sidePx = 0, ref = false) {
  const i = ref ? { ...insets(true), L: refLeft() } : insets(), m = narrow() ? 14 : 28;
  const aw = Math.max(80, S.W - i.L - i.R - 2 * m - 2 * sidePx), ah = Math.max(80, S.H - i.T - i.B - 2 * m);
  const k = Math.min(aw / (b.x1 - b.x0), ah / (b.y1 - b.y0), 3);
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, k, ox: i.L + (S.W - i.L - i.R) / 2, oy: i.T + (S.H - i.T - i.B) / 2 };
}
function homeCam() {
  if (S.focusCl) { const c = CL[S.focusCl]; const r = c.rInf + 16, lx = narrow() ? 20 : 92; return fitFor({ x0: c.cx - r - lx, x1: c.cx + r + lx, y0: c.cy - r - 8, y1: c.cy + r + 12 }); }
  if (S.mode === 'tags' && !narrow()) { layoutTags(); return fitFor(tagBounds(), 130); }
  return fitFor(skyBounds());
}
function moveCam(to, dur = 700) {
  if (S.still || dur === 0) { Object.assign(S.cam, to); S.camTo = null; S.dirty = true; return; }
  S.camFrom = { ...S.cam }; S.camTo = to; S.camT0 = S.now; S.camDur = dur; S.dirty = true;
}
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function stepCam() {
  if (!S.camTo) return;
  const t = easeIO(Math.min(1, (S.now - S.camT0) / S.camDur));
  for (const k of ['x', 'y', 'ox', 'oy']) S.cam[k] = S.camFrom[k] + (S.camTo[k] - S.camFrom[k]) * t;
  S.cam.k = Math.exp(Math.log(S.camFrom.k) + (Math.log(S.camTo.k) - Math.log(S.camFrom.k)) * t);
  S.dirty = true;
  if (t >= 1) S.camTo = null;
}
const sx = (x) => (x - S.cam.x) * S.cam.k + S.cam.ox;
const sy = (y) => (y - S.cam.y) * S.cam.k + S.cam.oy;
const wx = (X) => (X - S.cam.ox) / S.cam.k + S.cam.x;
const wy = (Y) => (Y - S.cam.oy) / S.cam.k + S.cam.y;

/* ---------- 관계 ---------- */
function related(n) {
  const s = new Set();
  if (!n) return null;
  if (n.kind === 'set') { n.items.forEach((i) => { s.add(i); i.posts.forEach((p) => { s.add(p); p.products.forEach((sl) => s.add(byId.get('product:' + sl))); }); }); return s; }
  s.add(n);
  if (n.kind === 'company') return null;
  if (n.kind === 'product') {
    if (n.dim) { s.add(byId.get('company:vanaplace')); return s; }
    n.posts.forEach((p) => { s.add(p); if (p.inf) s.add(p.inf); p.products.forEach((sl) => s.add(byId.get('product:' + sl))); });
  } else if (n.kind === 'post') {
    n.products.forEach((sl) => s.add(byId.get('product:' + sl)));
    if (n.inf) s.add(n.inf);
    if (S.mode === 'tags') n.tagNodes.forEach((t) => s.add(t));
  } else if (n.kind === 'influencer') {
    n.posts.forEach((p) => { s.add(p); p.products.forEach((sl) => s.add(byId.get('product:' + sl))); });
  } else if (n.kind === 'tag') {
    n.posts.forEach((p) => { s.add(p); if (p.inf) s.add(p.inf); p.products.forEach((sl) => s.add(byId.get('product:' + sl))); });
  }
  return s;
}
const active = () => (S.hover && S.hover.kind !== 'company' ? S.hover : S.sel);

/* ---------- 그리기 ---------- */
function resize() {
  const r = $('#sky').getBoundingClientRect();
  S.W = r.width; S.H = r.height; S.dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(S.W * S.dpr); cv.height = Math.round(S.H * S.dpr);
  tagLayoutKey = '';
  const por = isPortrait();
  if (por !== S.portrait) { S.portrait = por; layout(byId.get('company:vanaplace')); }
  if (S.mode === 'tags' && !narrow()) layoutTags();
  moveCam(homeCam(), 0);
  S.dirty = true;
}

function entrance(E) {
  // 0~2.6초: 불이 꺼지고, 제품 별이 켜지고, 실이 게시일 순으로 뻗고, 사람의 빛이 맺힌다
  return {
    star: ease((E - 150) / 650),
    top: ease((E - 350) / 700),
    post: (p) => Math.min(1, Math.max(0, (E - 650 - p.rank * 900) / 520)),
    inf: (i) => ease((E - 1500 - (i.seed * 500)) / 500),
    label: ease((E - 2050) / 500),
    tag: (t) => ease((E - 400 - t.seed * 500) / 600),
  };
}

function draw() {
  const now = S.now;
  const E = FREEZE != null ? FREEZE : (S.still ? 1e9 : now - S.t0);
  const en = entrance(E);
  if (E > 2700) S.entranceDone = true;
  const k = S.cam.k, dpr = S.dpr, T = now;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, S.W, S.H);

  const act = active();
  const rel = related(act);
  const drift = !S.still && !S.paused && FREEZE == null;
  // 노드 위치(흔들림 + 당김)와 흐림 정도
  const pull = S.hover && rel && !S.still ? S.hover : null;
  for (const n of nodes) {
    let dx = 0, dy = 0;
    if (drift) {
      const A = n.kind === 'post' ? 1.8 : n.kind === 'influencer' ? 2.6 : n.kind === 'tag' ? 0.6 : 0.7;
      dx = Math.sin(T * 0.00029 * (0.7 + n.seed) + n.seed * 40) * A;
      dy = Math.cos(T * 0.00023 * (0.8 + n.seed) + n.seed * 70) * A;
    }
    let tx = 0, ty = 0;
    if (pull && rel.has(n) && n !== pull && n.kind !== 'product' && n.kind !== 'tag') {
      const vx = pull.x - n.x, vy = pull.y - n.y, d = Math.hypot(vx, vy) || 1;
      const m = Math.min(16 / k, d * 0.09);
      tx = vx / d * m; ty = vy / d * m;
    }
    n.px += (tx - n.px) * (S.still ? 1 : 0.12);
    n.py += (ty - n.py) * (S.still ? 1 : 0.12);
    n.dx = n.x + dx + n.px; n.dy = n.y + dy + n.py;
    const target = !rel ? 1 : rel.has(n) ? 1 : n.kind === 'tag' ? 0.32 : 0.13;
    n.a += (target - n.a) * (S.still ? 1 : 0.16);
    if (Math.abs(target - n.a) > 0.005 || Math.abs(tx - n.px) > 0.05 || Math.abs(ty - n.py) > 0.05) S.dirty = true;
  }
  const tagsOn = S.mode === 'tags';
  const showTagCols = tagsOn && !narrow();

  // 궤도 안내선: 별자리마다 가는 고리 두 줄, 구간 틈은 비운다
  ctx.lineWidth = 1;
  for (const cl of Object.values(CL)) {
    const fo = S.focusCl === cl.id;
    for (const sec of cl.sectors) {
      ctx.strokeStyle = `rgba(${CREAM},${(fo ? 0.09 : 0.05) * en.top})`;
      for (const r of [cl.r1, cl.r2]) { ctx.beginPath(); ctx.arc(sx(cl.cx), sy(cl.cy), r * k, sec.a0 + 0.02, sec.a1 - 0.02); ctx.stroke(); }
    }
  }

  ctx.globalCompositeOperation = 'lighter';
  // 실: 회사에서 제품으로
  for (const e of edges) {
    if (e.kind !== 'carries') continue;
    const a = e.a, b = e.b, on = rel && rel.has(a) && rel.has(b);
    const al = 0.11 * en.top * (rel ? (on ? 2.2 : 0.35) : 1);
    const mx = (a.dx + b.dx) / 2, my = Math.min(a.dy, b.dy) - (b.dim ? 26 : 0);
    const c = b.dim ? [111, 106, 92] : P[b.slug].rgb;
    curve(a, { x: mx, y: my }, { x: mx, y: my }, b, `rgba(${c},${al})`, 1, 1);
  }
  // 실: 제품에서 게시물로 (구간마다 한 다발로 묶여 나간다)
  for (const e of edges) {
    if (e.kind !== 'feat') continue;
    const p = e.a, cl = CL[p.cl];
    const prog = en.post(p);
    if (prog <= 0) continue;
    const hub = p.cl === 'T' ? byId.get('product:trofico-4drops') : { dx: cl.cx, dy: cl.cy };
    const on = rel ? rel.has(p) && (p.cl === 'T' ? rel.has(e.b) : rel.has(byId.get('product:vassilakis-eg200')) || rel.has(byId.get('product:vassilakis-mg200'))) : false;
    const base = tagsOn ? 0.1 : 0.3;
    const al = base * (rel ? (on ? 2.6 : 0.22) : 1);
    const w = { x: p.sec.wx, y: p.sec.wy };
    const c2 = { x: w.x + (p.dx - w.x) * 0.55, y: w.y + (p.dy - w.y) * 0.55 };
    if (p.cl === 'T') curve(hub, w, c2, p, `rgba(${P['trofico-4drops'].rgb},${al})`, on ? 1.4 : 1, prog);
    else {
      curve(hub, w, c2, p, `rgba(${P['vassilakis-eg200'].rgb},${al})`, on ? 1.4 : 1, prog, -1.1);
      curve(hub, w, c2, p, `rgba(${P['vassilakis-mg200'].rgb},${al})`, on ? 1.4 : 1, prog, 1.1);
    }
  }
  // 실: 게시물에서 인플루언서로
  for (const e of edges) {
    if (e.kind !== 'auth') continue;
    const p = e.a, i = e.b;
    const prog = Math.min(en.post(p), en.inf(i) > 0 ? 1 : 0.0001 + en.inf(i));
    const pi = en.inf(i);
    if (pi <= 0) continue;
    const on = rel && rel.has(p) && rel.has(i);
    const al = (tagsOn ? 0.06 : 0.19) * pi * (rel ? (on ? 3.4 : 0.25) : 1);
    const [c1, c2] = bend(p, i, 0.2);
    curve(p, c1, c2, i, `rgba(${CREAM},${al})`, on ? 1.2 : 1, Math.max(prog, pi));
  }
  // 실: 주제에서 게시물로 (주제 겹쳐 보기)
  if (showTagCols) {
    for (const e of edges) {
      if (e.kind !== 'tag') continue;
      const t = e.a, p = e.b;
      const on = !!act && ((act.kind === 'tag' && t === act && rel.has(p)) || (act.kind === 'post' && p === act && rel.has(t)));
      const al = (on ? 0.5 : rel ? 0.015 : 0.05) * en.tag(t);
      if (al < 0.004) continue;
      const cl = CL[p.cl];
      const c1 = { x: t.dx - t.side * 150 / k, y: t.dy };
      const ox = p.dx - cl.cx, oy = p.dy - cl.cy, ol = Math.hypot(ox, oy) || 1;
      const c2 = { x: p.dx + ox / ol * 90, y: p.dy + oy / ol * 90 };
      const col = p.cl === 'T' ? P['trofico-4drops'].rgb : CREAM;
      curve(t, c1, c2, p, `rgba(${col},${al})`, on ? 1.3 : 1, 1);
    }
  }

  // 빛 무리
  const pr = (n) => (n.kind === 'post' ? Math.max(9, Math.min(44, n.r * k)) : n.kind === 'product' ? (n.dim ? Math.max(5, n.r * k) : Math.max(16, Math.min(64, n.r * k))) : n.kind === 'influencer' ? Math.max(2.4, Math.min(5, n.r * k * 1.1)) : Math.max(4, n.r * k));
  for (const n of prods) {
    if (n.dim) continue;
    const s = en.star, r = pr(n) * (0.7 + 0.3 * s);
    const glowR = r * (3.4 + 0.25 * Math.sin(T * 0.0011 + n.seed * 9) * (drift ? 1 : 0));
    ctx.globalAlpha = s * n.a * 0.9;
    ctx.drawImage(halo(P[n.slug].rgb, hex2rgb(P[n.slug].lite)), sx(n.dx) - glowR, sy(n.dy) - glowR, glowR * 2, glowR * 2);
  }
  for (const p of posts) {
    const v = en.post(p); if (v <= 0.6) continue;
    const r = pr(p) * 2.1;
    const col = p.cl === 'T' ? P['trofico-4drops'] : (p.seed > 0.5 ? P['vassilakis-eg200'] : P['vassilakis-mg200']);
    ctx.globalAlpha = (v - 0.6) / 0.4 * p.a * (rel && rel.has(p) ? 0.7 : 0.4);
    ctx.drawImage(halo(col.rgb, hex2rgb(col.lite)), sx(p.dx) - r, sy(p.dy) - r, r * 2, r * 2);
  }
  for (const i of infls) {
    const v = en.inf(i); if (v <= 0) continue;
    const r = 16 + (rel && rel.has(i) ? 7 : 0);
    ctx.globalAlpha = v * i.a * 0.75 * (0.85 + 0.15 * Math.sin(T * 0.002 + i.seed * 20) * (drift ? 1 : 0));
    ctx.drawImage(halo(CREAM, [255, 248, 228]), sx(i.dx) - r, sy(i.dy) - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;

  // 흐르는 빛: 가리키거나 고른 노드의 실을 따라 짧은 빛이 나간다
  if (act && rel && drift && act.kind !== 'company') pulses(act, rel, T);
  ctx.globalCompositeOperation = 'source-over';

  // 노드
  const comp = byId.get('company:vanaplace');
  ctx.globalAlpha = en.top * comp.a;
  ring(sx(comp.dx), sy(comp.dy), 6, INK2, 1.2); ring(sx(comp.dx), sy(comp.dy), 2, INK2, 2);
  for (const n of prods) {
    if (!n.dim) continue;
    ctx.globalAlpha = en.top * Math.max(n.a, 0.25);
    ctx.setLineDash([2, 3]); ring(sx(n.dx), sy(n.dy), pr(n), NONE, 1.2); ctx.setLineDash([]);
  }
  for (const p of posts) {
    const v = en.post(p); if (v <= 0.55) continue;
    const a = Math.min(1, (v - 0.55) / 0.45);
    const r = pr(p) * (0.6 + 0.4 * a);
    const X = sx(p.dx), Y = sy(p.dy);
    if (X < -60 || Y < -60 || X > S.W + 60 || Y > S.H + 60) continue;
    ctx.globalAlpha = a * p.a;
    if (p.disc) ctx.drawImage(p.disc, X - r, Y - r, r * 2, r * 2);
    else { ctx.fillStyle = '#2a2a22'; ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill(); }
    // 테두리: 제품 색. EG200과 MG200이 함께 나오면 반반
    const lw = r > 20 ? 2 : 1.5;
    if (p.cl === 'T') ring(X, Y, r + lw / 2, P['trofico-4drops'].c, lw);
    else { arc(X, Y, r + lw / 2, Math.PI / 2, Math.PI * 1.5, P['vassilakis-eg200'].c, lw); arc(X, Y, r + lw / 2, -Math.PI / 2, Math.PI / 2, P['vassilakis-mg200'].c, lw); }
    if (r >= 18) formatMark(p, X, Y, r);
  }
  for (const n of prods) {
    if (n.dim) continue;
    const s = en.star; if (s <= 0) continue;
    const r = pr(n) * (0.7 + 0.3 * s), X = sx(n.dx), Y = sy(n.dy);
    ctx.globalAlpha = s * Math.max(n.a, 0.3);
    if (n.disc) ctx.drawImage(n.disc, X - r, Y - r, r * 2, r * 2);
    ring(X, Y, r + 1.5, P[n.slug].c, 3);
  }
  for (const i of infls) {
    const v = en.inf(i); if (v <= 0) continue;
    ctx.globalAlpha = v * Math.max(i.a, 0.18);
    ctx.fillStyle = `rgb(${CREAM})`;
    ctx.beginPath(); ctx.arc(sx(i.dx), sy(i.dy), pr(i) * (rel && rel.has(i) ? 1.3 : 1), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawLabels(en, rel, pr, showTagCols);
  drawFocus(pr);
  ctx.globalAlpha = 1;
}

function curve(a, c1, c2, b, style, w, t = 1, off = 0) {
  let p0 = [sx(a.dx ?? a.x), sy(a.dy ?? a.y)], p1 = [sx(c1.x), sy(c1.y)], p2 = [sx(c2.x), sy(c2.y)], p3 = [sx(b.dx ?? b.x), sy(b.dy ?? b.y)];
  if (off) {
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], l = Math.hypot(vx, vy) || 1, nx = -vy / l * off, ny = vx / l * off;
    p1 = [p1[0] + nx, p1[1] + ny]; p2 = [p2[0] + nx, p2[1] + ny]; p3 = [p3[0] + nx, p3[1] + ny];
  }
  if (t < 1) [p0, p1, p2, p3] = split(p0, p1, p2, p3, t);
  ctx.strokeStyle = style; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]); ctx.stroke();
}
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function split(p0, p1, p2, p3, t) { const q0 = lerp2(p0, p1, t), q1 = lerp2(p1, p2, t), q2 = lerp2(p2, p3, t), r0 = lerp2(q0, q1, t), r1 = lerp2(q1, q2, t); return [p0, q0, r0, lerp2(r0, r1, t)]; }
function bez(p0, p1, p2, p3, t) { const u = 1 - t; return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]; }
function bend(p, i, f) {
  const mx = (p.dx + i.dx) / 2, my = (p.dy + i.dy) / 2, vx = i.dx - p.dx, vy = i.dy - p.dy;
  const q = { x: mx - vy * f, y: my + vx * f };
  return [{ x: p.dx + (q.x - p.dx) * 2 / 3, y: p.dy + (q.y - p.dy) * 2 / 3 }, { x: i.dx + (q.x - i.dx) * 2 / 3, y: i.dy + (q.y - i.dy) * 2 / 3 }];
}
function edgePts(e) {
  const k = S.cam.k;
  if (e.kind === 'feat') {
    const p = e.a, cl = CL[p.cl];
    const hub = p.cl === 'T' ? byId.get('product:trofico-4drops') : { dx: cl.cx, dy: cl.cy };
    const w = { x: p.sec.wx, y: p.sec.wy }, c2 = { x: w.x + (p.dx - w.x) * 0.55, y: w.y + (p.dy - w.y) * 0.55 };
    return { pts: [[sx(hub.dx), sy(hub.dy)], [sx(w.x), sy(w.y)], [sx(c2.x), sy(c2.y)], [sx(p.dx), sy(p.dy)]], from: p.cl === 'T' ? e.b : null, to: p };
  }
  if (e.kind === 'auth') { const [c1, c2] = bend(e.a, e.b, 0.2); return { pts: [[sx(e.a.dx), sy(e.a.dy)], [sx(c1.x), sy(c1.y)], [sx(c2.x), sy(c2.y)], [sx(e.b.dx), sy(e.b.dy)]], from: e.a, to: e.b }; }
  if (e.kind === 'tag') {
    const t = e.a, p = e.b, cl = CL[p.cl];
    const ox = p.dx - cl.cx, oy = p.dy - cl.cy, ol = Math.hypot(ox, oy) || 1;
    return { pts: [[sx(t.dx), sy(t.dy)], [sx(t.dx - t.side * 150 / k), sy(t.dy)], [sx(p.dx + ox / ol * 90), sy(p.dy + oy / ol * 90)], [sx(p.dx), sy(p.dy)]], from: t, to: p };
  }
  return null;
}
function pulses(act, rel, T) {
  const list = [];
  for (const e of edges) {
    if (e.kind === 'carries') continue;
    if (e.kind === 'tag' && (S.mode !== 'tags' || narrow())) continue;
    if (!(rel.has(e.a) && rel.has(e.b))) continue;
    if (e.kind === 'feat' && !(act.kind === 'product' || act.kind === 'post' || act.kind === 'influencer' || act.kind === 'set' || (act.kind === 'tag' && S.mode !== 'tags'))) continue;
    if (e.kind === 'feat' && act.kind === 'product' && !rel.has(e.a)) continue;
    if (e.kind === 'tag' && !(act.kind === 'tag' || act.kind === 'post')) continue;
    if (e.kind === 'tag' && act.kind === 'post' && e.b !== act) continue;
    if (e.kind === 'auth' && act.kind === 'post' && e.a !== act) continue;
    list.push(e);
  }
  if (list.length > 160) list.length = 160;
  for (const e of list) {
    const g = edgePts(e); if (!g) continue;
    // 고른 쪽에서 바깥으로 흐른다
    const outward = g.from === act || (e.kind === 'feat' && act.kind === 'product') || (e.kind === 'auth' && act.kind === 'post');
    let s = ((T / 1700) + e.seed) % 1;
    const len = 0.16;
    const col = e.kind === 'auth' ? [255, 246, 224] : e.kind === 'tag' && e.b.cl === 'V' ? [255, 246, 224] : e.kind === 'feat' && e.a.cl === 'V' ? hex2rgb(e.seed > 0.5 ? P['vassilakis-eg200'].lite : P['vassilakis-mg200'].lite) : hex2rgb(P['trofico-4drops'].lite);
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    let prev = null;
    for (let j = 0; j <= 8; j++) {
      const u = s + len * (j / 8); if (u > 1) break;
      const pt = bez(...g.pts, outward ? u : 1 - u);
      if (prev) {
        const fade = Math.sin(Math.PI * j / 8) * Math.sin(Math.PI * Math.min(1, s / (1 - len)));
        ctx.strokeStyle = `rgba(${col},${0.55 * fade})`;
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(pt[0], pt[1]); ctx.stroke();
      }
      prev = pt;
    }
    ctx.lineCap = 'butt';
  }
  S.dirty = true;
}
function ring(x, y, r, col, w) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
function arc(x, y, r, a0, a1, col, w) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke(); }
function formatMark(p, X, Y, r) {
  if (p.format === 'blog-post') return;
  const cx = X + r * 0.72, cy = Y + r * 0.72, s = Math.max(6, r * 0.26);
  ctx.fillStyle = 'rgba(15,16,12,0.86)'; ctx.beginPath(); ctx.arc(cx, cy, s + 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
  if (p.format === 'reel') { ctx.beginPath(); ctx.moveTo(cx - s * 0.4, cy - s * 0.55); ctx.lineTo(cx + s * 0.6, cy); ctx.lineTo(cx - s * 0.4, cy + s * 0.55); ctx.closePath(); ctx.fill(); }
  else { ctx.strokeRect(cx - s * 0.55, cy - s * 0.55, s * 0.8, s * 0.8); ctx.strokeRect(cx - s * 0.25, cy - s * 0.25, s * 0.8, s * 0.8); }
}

/* ---------- 글자: 우선순위대로 놓고 겹치면 뺀다 ---------- */
const measured = new Map();
function tw(text, font) { const k = font + '|' + text; if (!measured.has(k)) { ctx.font = font; measured.set(k, ctx.measureText(text).width); } return measured.get(k); }
function drawLabels(en, rel, pr, showTagCols) {
  const placed = [];
  const fits = (x, y, w, h) => { for (const r of placed) if (x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) return false; placed.push({ x, y, w, h }); return true; };
  const k = S.cam.k, act = active();
  const lab = (text, x, y, font, col, align = 'center', alpha = 1, force = false, base = 'top') => {
    const w = tw(text, font), h = parseInt(font.match(/(\d+)px/)[1], 10) + 4;
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const y0 = base === 'top' ? y : y - h / 2;
    if (!force && !fits(x0 - 3, y0 - 1, w + 6, h + 2)) return false;
    if (force) placed.push({ x: x0 - 3, y: y0 - 1, w: w + 6, h: h + 2 });
    ctx.globalAlpha = alpha;
    ctx.font = font; ctx.textAlign = align; ctx.textBaseline = base === 'top' ? 'top' : 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(15,16,12,0.88)';
    ctx.strokeText(text, x, y); ctx.fillStyle = col; ctx.fillText(text, x, y);
    return { x0, y0, w, h };
  };
  const la = en.label;
  // 노드 자리를 먼저 막아 글자가 사진을 덮지 않게
  for (const p of posts) { const r = pr(p); placed.push({ x: sx(p.dx) - r, y: sy(p.dy) - r, w: r * 2, h: r * 2 }); }
  for (const n of prods) if (!n.dim) { const r = pr(n); placed.push({ x: sx(n.dx) - r, y: sy(n.dy) - r, w: r * 2, h: r * 2 }); }

  // 고른 것과 가리킨 것
  for (const n of [S.sel, S.hover]) {
    if (!n || n.kind === 'set' || n.kind === 'tag' || n.kind === 'product' || n.kind === 'company') continue;
    const r = pr(n);
    if (n.kind === 'post') lab(n.short_title, sx(n.dx), sy(n.dy) + r + 6, `600 13px ${SANS}`, INK, 'center', 1, true);
    if (n.kind === 'influencer') lab(n.name, sx(n.dx), sy(n.dy) + 8, `600 13px ${SANS}`, INK, 'center', 1, true);
  }
  // 제품 이름
  ctx.globalAlpha = 1;
  const sizeP = Math.round(Math.max(17, Math.min(26, 20 * Math.sqrt(k))));
  for (const n of prods) {
    if (n.dim) continue;
    const r = pr(n), X = sx(n.dx), Y = sy(n.dy);
    const a = en.star * Math.max(n.a, 0.35);
    if (n.slug === 'trofico-4drops') {
      lab('4DROPS', X, Y + r + 8, `500 ${sizeP}px ${SERIF}`, INK, 'center', a, true);
      if (k >= 0.6) lab(`게시물 ${n.posts.length}건`, X, Y + r + 10 + sizeP, `400 12px ${SANS}`, MUTED, 'center', a, true);
    } else {
      const left = n.slug === 'vassilakis-eg200';
      lab(P[n.slug].short, X + (left ? -4 : 4), Y + r + 8, `500 ${sizeP}px ${SERIF}`, INK, left ? 'right' : 'left', a, true);
      if (left && k >= 0.6) lab('두 제품이 게시물 34건에 늘 함께', (X + sx(byId.get('product:vassilakis-mg200').dx)) / 2, Y + r + 10 + sizeP, `400 12px ${SANS}`, MUTED, 'center', a, true);
    }
  }
  // 회사와 발사믹
  const comp = byId.get('company:vanaplace');
  lab('바나플레이스', sx(comp.dx), sy(comp.dy) + 11, `500 12px ${SANS}`, INK2, 'center', en.top * Math.max(comp.a, 0.4), true);
  for (const n of prods) if (n.dim && S.cam.k > 0.7) {
    const [b, m] = BALSAMIC[n.slug], a = en.top * Math.max(n.a, 0.5);
    lab(b, sx(n.dx), sy(n.dy) + pr(n) + 5, `400 11px ${SANS}`, MUTED, 'center', a, true);
    lab(`${m}, 게시물 없음`, sx(n.dx), sy(n.dy) + pr(n) + 20, `400 11px ${SANS}`, MUTED, 'center', a, true);
  }
  // 구간 이름: 별자리에 다가갔을 때
  if (S.focusCl || k > 1.25) {
    for (const cl of Object.values(CL)) {
      if (S.focusCl && S.focusCl !== cl.id) continue;
      for (const sec of cl.sectors) {
        const gx = sx(cl.cx + Math.cos(sec.a0 - (GAP_DEG / 2) * Math.PI / 180) * (cl.r2 + 34));
        const gy = sy(cl.cy + Math.sin(sec.a0 - (GAP_DEG / 2) * Math.PI / 180) * (cl.r2 + 34));
        const al = la * 0.95;
        const r0 = lab(`${sec.period.n}구간`, gx, gy - 8, `600 12px ${SANS}`, INK2, 'center', al, false, 'mid');
        if (r0) lab(`${periodLabel(sec.period)}, ${sec.n}건`, gx, gy + 8, `400 11px ${SANS}`, MUTED, 'center', al, true, 'mid');
      }
    }
  }
  // 게시물 이름: 별자리에 다가갔거나 관련된 것만
  const showPostAll = S.focusCl || k > 1.5;
  const relPosts = rel ? posts.filter((p) => rel.has(p)) : [];
  const postSet = showPostAll ? posts.filter((p) => !S.focusCl || p.cl === S.focusCl) : relPosts.length <= 14 ? relPosts : [];
  for (const p of postSet) {
    if (p === S.sel || p === S.hover) continue;
    const r = pr(p), a = la * (rel ? (rel.has(p) ? 1 : 0.2) : 0.92);
    if (a < 0.05) continue;
    lab(p.short_title, sx(p.dx), sy(p.dy) + r + 5, `500 12px ${SANS}`, INK, 'center', a);
  }
  // 인플루언서 이름
  const showInf = S.focusCl || k > 1.5 || (rel && act && act.kind !== 'product');
  for (const i of infls) {
    if (i === S.sel || i === S.hover) continue;
    if (!showInf) break;
    if (S.focusCl && !i.cls.has(S.focusCl) && !(rel && rel.has(i))) continue;
    if (rel && !rel.has(i)) continue;
    if (!rel && !S.focusCl && k <= 1.5) continue;
    const cap = narrow() ? 8 : 12, name = i.name.length > cap ? i.name.slice(0, cap - 1) + '…' : i.name;
    const cl = i.bridge ? null : CL[[...i.cls][0]];
    const ang = cl ? Math.atan2(i.dy - cl.cy, i.dx - cl.cx) : 0;
    const right = Math.cos(ang) >= 0;
    lab(name, sx(i.dx) + (right ? 8 : -8), sy(i.dy), `400 11.5px ${SANS}`, INK2, i.bridge ? 'center' : right ? 'left' : 'right', la * 0.95, false, 'mid');
  }
  // 주제 기둥
  if (showTagCols) {
    for (const t of tags) {
      const v = en.tag(t);
      const relHit = rel ? rel.has(t) || (act && act.kind === 'tag' && coTags(act).has(t)) : true;
      const fs = t.posts.length >= 10 ? 15 : t.posts.length >= 4 ? 13 : 12;
      const font = `${t.posts.length >= 10 ? 600 : 400} ${fs}px ${SANS}`;
      const label = t.label + (AVOID.has(t.label) ? ' (피할 표현)' : '');
      const X = sx(t.dx) + (t.side < 0 ? -8 : 8), Y = sy(t.dy);
      const col = relHit ? (t.posts.length >= 4 ? INK : INK2) : MUTED;
      const r = lab(label, X, Y, font, col, t.side < 0 ? 'right' : 'left', v * (relHit ? 1 : 0.55), true, 'mid');
      const cnt = String(t.posts.length);
      lab(cnt, t.side < 0 ? X - r.w - 6 : X + r.w + 6, Y, `400 11px ${SANS}`, MUTED, t.side < 0 ? 'right' : 'left', v * (relHit ? 0.9 : 0.4), true, 'mid');
      t.hit = { x: Math.min(X, t.side < 0 ? X - r.w - 24 : X), y: Y - 10, w: r.w + 28, h: 20 };
      ctx.globalAlpha = v * (relHit ? 1 : 0.5);
      if (AVOID.has(t.label)) { ctx.strokeStyle = INK2; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sx(t.dx), sy(t.dy), 4, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(sx(t.dx) - 3, sy(t.dy) + 3); ctx.lineTo(sx(t.dx) + 3, sy(t.dy) - 3); ctx.stroke(); }
      else { ctx.fillStyle = relHit ? INK : MUTED; ctx.beginPath(); ctx.arc(sx(t.dx), sy(t.dy), t === act ? 3.5 : 2, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  ctx.globalAlpha = 1;
}
function drawFocus(pr) {
  const n = S.kf;
  if (!n || document.activeElement?.closest?.('#knodes') == null) return;
  let X, Y, r;
  if (n.kind === 'tag' && n.hit && S.mode === 'tags' && !narrow()) { ctx.strokeStyle = FOCUS; ctx.lineWidth = 2; ctx.strokeRect(n.hit.x - 2, n.hit.y - 2, n.hit.w + 4, n.hit.h + 4); return; }
  X = sx(n.dx); Y = sy(n.dy); r = (n.kind === 'company' ? 8 : pr(n)) + 5;
  ctx.globalAlpha = 1; ring(X, Y, r, FOCUS, 2);
}

const coCache = new Map();
function coTags(t) { if (!coCache.has(t)) { const s = new Set(); t.posts.forEach((p) => p.tagNodes.forEach((x) => s.add(x))); coCache.set(t, s); } return coCache.get(t); }

/* ---------- 고리: 매 프레임 ---------- */
let frames = [], last = 0;
function loop(t) {
  S.now = t;
  frames.push(t); if (frames.length > 90) frames.shift();
  if (frames.length > 10) window.__fps = Math.round((frames.length - 1) * 1000 / (frames[frames.length - 1] - frames[0]));
  stepCam();
  const animating = !S.still && !S.paused && FREEZE == null;
  if (S.dirty || animating || !S.entranceDone) { S.dirty = false; if (!S.list) draw(); }
  requestAnimationFrame(loop);
}

/* ---------- 고르기 ---------- */
function hitTest(X, Y) {
  const k = S.cam.k;
  if (S.mode === 'tags' && !narrow()) for (const t of tags) if (t.hit && X >= t.hit.x && X <= t.hit.x + t.hit.w && Y >= t.hit.y && Y <= t.hit.y + t.hit.h) return t;
  let best = null, bd = 1e9;
  const cand = [...prods, ...posts, ...infls, byId.get('company:vanaplace')];
  for (const n of cand) {
    const r = n.kind === 'post' ? Math.max(9, Math.min(44, n.r * k)) : n.kind === 'product' ? (n.dim ? 12 : Math.max(16, Math.min(64, n.r * k))) : n.kind === 'influencer' ? 9 : 12;
    const d = Math.hypot(sx(n.dx) - X, sy(n.dy) - Y);
    if (d <= r + 3 && d - r < bd) { best = n; bd = d - r; }
  }
  return best;
}
function select(n, opts = {}) {
  S.sel = n;
  if (n && n.kind === 'product' && n.cl && opts.zoom !== false && opts.cam !== false) S.focusCl = n.cl;
  if (!n && !opts.keepFocus) S.focusCl = null;
  renderPanel();
  syncFocus();
  renderLedger();
  const layoutKey = `${!$('#panel').hidden}|${compact()}`;
  if (opts.cam !== false || layoutKey !== S.layoutKey) moveCam(homeCam());
  S.layoutKey = layoutKey;
  if (n && n.kind !== 'set' && opts.ensure) ensureVisible(n);
  syncURL();
  S.dirty = true;
  const msg = n ? (n.kind === 'set' ? '두 제품을 모두 쓴 3명' : nodeName(n)) + ' 고름' : '고른 것 없음';
  $('#live').textContent = msg;
}
function ensureVisible(n) {
  const i = insets(), X = sx(n.x), Y = sy(n.y);
  if (X < i.L + 30 || X > S.W - i.R - 30 || Y < i.T + 30 || Y > S.H - i.B - 30) moveCam({ ...S.cam, x: n.x, y: n.y, ox: i.L + (S.W - i.L - i.R) / 2, oy: i.T + (S.H - i.T - i.B) / 2 }, 500);
}
function syncURL() {
  const q = new URLSearchParams();
  if (S.mode === 'tags') q.set('view', 'tags');
  if (S.sel && S.sel.id) q.set('sel', S.sel.id);
  if (Q.has('still')) q.set('still', '1');
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
}
function nodeName(n) {
  if (!n) return '';
  if (n.kind === 'post') return n.short_title;
  if (n.kind === 'influencer') return n.name;
  if (n.kind === 'product') return BALSAMIC[n.slug] ? BALSAMIC[n.slug].join(' ') : P[n.slug].short;
  if (n.kind === 'company') return '바나플레이스';
  return n.label;
}

function syncFocus() {
  const w = $('#well');
  w.classList.toggle('is-focus', compact());
  let b = $('#back');
  if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'back'; b.className = 'skb back'; $('#sky').appendChild(b); b.addEventListener('click', () => { const back = S.sel; select(null); if (back?.id) focusKey(back); }); }
  b.hidden = !compact();
  b.textContent = S.focusCl ? '전체 별자리로' : S.mode === 'tags' ? '주제 목록으로' : '제품별 요약으로';
}

/* ---------- 왼쪽 장부 ---------- */
const topTags = (ps, n = 3) => {
  const c = new Map(); ps.forEach((p) => p.tagNodes.forEach((t) => c.set(t.label, (c.get(t.label) || 0) + 1)));
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
};
function renderLedger() {
  const el = $('#ledger');
  const T = byId.get('product:trofico-4drops'), EG = byId.get('product:vassilakis-eg200'), MG = byId.get('product:vassilakis-mg200');
  const br = infls.filter((i) => i.bridge);
  const pressed = (n) => String(S.sel === n);
  const dot = (c) => `<span class="lrow__dot" style="background:${c}"></span>`;
  const sky = `
    <h2>제품마다 누가 무엇을 했나</h2>
    <p class="slede">협찬 게시물 ${posts.length}건이 제품마다 별자리로 모였습니다. 사진 하나가 게시물, 작은 빛 하나가 인플루언서입니다.</p>
    <div class="rows">
      <button type="button" class="lrow" data-sel="${T.id}" aria-pressed="${pressed(T)}">${dot(P['trofico-4drops'].c)}<span class="lrow__name">4DROPS</span><span class="lrow__n">${T.posts.length}건</span>
        <span class="lrow__sub">인플루언서 <b>${T.infls.length}명</b>. 자주 나온 주제는 ${topTags(T.posts).join(', ')}</span></button>
      <button type="button" class="lrow" data-sel="${EG.id}" aria-pressed="${pressed(EG)}">${dot(P['vassilakis-eg200'].c)}<span class="lrow__name">EG200</span><span class="lrow__n">${EG.posts.length}건</span>
        <span class="lrow__sub">인플루언서 <b>${EG.infls.length}명</b>. 34건 모두 MG200과 함께 나옵니다</span></button>
      <button type="button" class="lrow" data-sel="${MG.id}" aria-pressed="${pressed(MG)}">${dot(P['vassilakis-mg200'].c)}<span class="lrow__name">MG200</span><span class="lrow__n">${MG.posts.length}건</span>
        <span class="lrow__sub">자주 나온 주제는 ${topTags(MG.posts).join(', ')}</span></button>
      <button type="button" class="lrow lrow--none" data-sel="product:castelli-iotti-dark" aria-pressed="${pressed(byId.get('product:castelli-iotti-dark'))}"><span class="lrow__dot"></span><span class="lrow__name">발사믹 4종</span><span class="lrow__n">0건</span>
        <span class="lrow__sub">Castelli Iotti 2종, Valeri 2종. 아직 협찬 게시물이 없습니다</span></button>
    </div>
    <p class="note">${br.length}명은 4DROPS와 EG200, MG200을 모두 썼습니다. <button type="button" data-bridge>이 ${br.length}명 보기</button></p>`;
  const tagsSorted = [...tags].sort((a, b) => b.posts.length - a.posts.length || a.label.localeCompare(b.label, 'ko'));
  const split = (t) => `<span class="split" aria-hidden="true"><i style="width:${t.nT / t.posts.length * 100}%;background:${P['trofico-4drops'].c}"></i><i style="width:${t.nV / t.posts.length * 100}%;background:linear-gradient(${P['vassilakis-eg200'].c} 50%, ${P['vassilakis-mg200'].c} 50%)"></i></span>`;
  const tagsHtml = `
    <h2>주제 겹쳐 보기</h2>
    <p class="slede">게시물 2건 이상에 붙은 주제 ${tags.length}개가 양옆에 섭니다. 주제를 고르면 그 주제를 쓴 게시물에 불이 들어옵니다.</p>
    <div class="rows tlist">${tagsSorted.map((t) => `<button type="button" class="trow" data-sel="${esc(t.id)}" aria-pressed="${pressed(t)}"><span class="trow__name">${esc(t.label)}${AVOID.has(t.label) ? '<i class="savoid">피할 표현</i>' : ''}</span><span class="trow__n">${t.posts.length}건</span>${split(t)}<span class="sr">4DROPS ${t.nT}건, EG200과 MG200 ${t.nV}건</span></button>`).join('')}</div>
    <div class="tags-m rows">${tagsSorted.map((t) => `<button type="button" class="lrow" data-sel="${esc(t.id)}" aria-pressed="${pressed(t)}"><span class="lrow__dot" style="background:${t.nT >= t.nV ? P['trofico-4drops'].c : P['vassilakis-eg200'].c}"></span><span class="lrow__name">${esc(t.label)}</span><span class="lrow__n">${t.posts.length}</span></button>`).join('')}</div>`;
  const keepScroll = el.querySelector('.tlist')?.scrollTop;
  el.innerHTML = S.mode === 'tags' ? tagsHtml : sky;
  if (keepScroll && el.querySelector('.tlist')) el.querySelector('.tlist').scrollTop = keepScroll;
  if (S.mode === 'tags' && narrow()) el.querySelector('.rows:not(.tags-m)')?.setAttribute('hidden', '');
}

/* ---------- 오른쪽 패널 ---------- */
const thumb = (n) => (n.image?.thumb ? '../' + n.image.thumb : '');
const postRow = (p) => `<button type="button" class="prow" data-sel="${esc(p.id)}"><img src="${esc(thumb(p))}" alt="" loading="lazy"><b>${esc(p.short_title)}</b><span>${esc(p.inf?.name || p.influencer)}, ${p.date}, ${FORMAT[p.format] || p.format}</span></button>`;
function renderPanel() {
  const el = $('#panel'), n = S.sel;
  const well = $('#well');
  if (!n || n.kind === 'company' && false) { el.hidden = true; well.classList.remove('has-panel'); return; }
  let h = '';
  const close = '<button type="button" class="skb skb--icon panel__close" data-close aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>';
  if (n.kind === 'post') {
    const prods2 = n.products.map((s) => P[s]?.short).join(', ');
    h = `<p class="kind">게시물</p><h2>${esc(n.short_title)}</h2>
      <img class="ph" src="${esc(thumb(n))}" alt="${esc(n.short_title)} 대표 사진">
      <dl class="sfacts"><dt>인플루언서</dt><dd><button type="button" class="linkish" data-sel="${esc(n.inf?.id)}">${esc(n.inf?.name)}</button></dd>
      <dt>게시일</dt><dd>${n.date}, ${n.period.n}구간</dd><dt>형식</dt><dd>${FORMAT[n.format] || n.format}</dd><dt>제품</dt><dd>${esc(prods2)}</dd>
      <dt>좋아요</dt><dd>${n.likes ?? '없음'}</dd></dl>
      <p>${esc((n.summary_first_sentence || '').replace(/`/g, ''))}</p>
      ${n.tagNodes.length ? `<h3>주제</h3><ul class="chips">${n.tagNodes.map((t) => `<li><button type="button" data-tag="${esc(t.id)}">${esc(t.label)}</button></li>`).join('')}</ul>` : ''}
      ${n.sources.length ? `<h3>인용한 종합 페이지</h3><p>${n.sources.map((s) => esc(s.label)).join(', ')}</p>` : ''}
      <p class="period">좋아요는 수집 시점 값이라 같은 형식끼리만 비교합니다.</p>
      <a class="go" href="${n.format === 'reel' ? 'post-reel.html' : 'post-blog.html'}">게시물 페이지로</a>`;
  } else if (n.kind === 'influencer') {
    const hs = Object.entries(n.handles || {}).map(([k, v]) => `<dt>${k === 'blog' ? '블로그' : '인스타'}</dt><dd>${esc(v)}</dd>`).join('');
    h = `<p class="kind">인플루언서</p><h2>${esc(n.name)}</h2><dl class="sfacts">${hs}<dt>게시물</dt><dd>${n.posts.length}건</dd><dt>제품</dt><dd>${[...new Set(n.posts.flatMap((p) => p.products))].map((s) => P[s].short).join(', ')}</dd></dl>
      <h3>게시물 ${n.posts.length}건</h3>${n.posts.slice().sort((a, b) => a.date.localeCompare(b.date)).map(postRow).join('')}`;
  } else if (n.kind === 'product') {
    if (n.dim) {
      h = `<p class="kind">제품</p><h2>발사믹 4종</h2><p>Castelli Iotti Dark, White와 Valeri Dark, Dark Tube는 아직 협찬 게시물이 없습니다. 그래서 별자리 없이 위쪽에 점선 고리로만 둡니다.</p>
        ${['castelli-iotti-dark', 'castelli-iotti-white', 'valeri-dark', 'valeri-dark-tube'].map((s) => { const b = byId.get('product:' + s); return `<div class="prow" style="cursor:default"><img src="${esc(thumb(b))}" alt=""><b>${esc(BALSAMIC[s].join(' '))}</b><span>${esc(b.category)}, 게시물 0건</span></div>`; }).join('')}`;
    } else {
      const both = n.cl === 'V';
      const byPer = periods.map((pe) => ({ pe, ps: n.posts.filter((p) => p.period === pe) })).filter((x) => x.ps.length);
      h = `<p class="kind">제품</p><h2>${esc(P[n.slug].full)}</h2>
        <img class="ph ph--tall" src="${esc(thumb(n))}" alt="${esc(P[n.slug].full)} 제품 사진">
        <dl class="sfacts"><dt>분류</dt><dd>${esc(n.category)}</dd><dt>게시물</dt><dd>${n.posts.length}건</dd><dt>인플루언서</dt><dd>${n.infls.length}명</dd></dl>
        ${both ? `<p>게시물 ${n.posts.length}건 모두 ${n.slug === 'vassilakis-eg200' ? 'MG200' : 'EG200'}과 함께 나옵니다. 두 별을 따로 두고 실은 한 다발로 묶었습니다.</p>` : ''}
        <p>자주 나온 주제: ${topTags(n.posts, 5).join(', ')}</p>
        ${byPer.map(({ pe, ps }) => `<h3>${pe.n}구간, ${periodLabel(pe)}, ${ps.length}건</h3>${ps.map(postRow).join('')}`).join('')}`;
    }
  } else if (n.kind === 'tag') {
    const co = new Map(); n.posts.forEach((p) => p.tagNodes.forEach((t) => { if (t !== n) co.set(t, (co.get(t) || 0) + 1); }));
    const cos = [...co.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    h = `<p class="kind">주제</p><h2>${esc(n.label)}</h2>
      ${AVOID.has(n.label) ? '<p><i class="savoid" style="margin:0 6px 0 0">피할 표현</i>회사가 피하는 건강 효능 표현입니다. 새 컨텐츠에 그대로 쓰지 않습니다.</p>' : ''}
      <dl class="sfacts"><dt>게시물</dt><dd>${n.posts.length}건</dd><dt>4DROPS</dt><dd>${n.nT}건</dd><dt>EG200과 MG200</dt><dd>${n.nV}건</dd><dt>인플루언서</dt><dd>${new Set(n.posts.map((p) => p.inf)).size}명</dd></dl>
      ${cos.length ? `<h3>함께 쓴 주제</h3><ul class="chips">${cos.map(([t, c]) => `<li><button type="button" data-tag="${esc(t.id)}">${esc(t.label)} ${c}</button></li>`).join('')}</ul>` : ''}
      <h3>게시물 ${n.posts.length}건</h3>${n.posts.slice().sort((a, b) => a.date.localeCompare(b.date)).map(postRow).join('')}`;
  } else if (n.kind === 'set') {
    h = `<p class="kind">인플루언서</p><h2>두 제품을 모두 쓴 ${n.items.length}명</h2><p>별자리 사이 틈에 섰습니다. 실이 양쪽으로 뻗습니다.</p>
      ${n.items.map((i) => `<h3><button type="button" class="linkish" data-sel="${esc(i.id)}">${esc(i.name)}</button>, ${i.posts.length}건</h3>${i.posts.map(postRow).join('')}`).join('')}`;
  } else if (n.kind === 'company') {
    h = `<p class="kind">회사</p><h2>바나플레이스</h2><p>제품 7종을 들여옵니다. 그중 4DROPS, EG200, MG200에 협찬 게시물이 있고 발사믹 4종은 아직 없습니다.</p>`;
  }
  el.innerHTML = close + h;
  el.hidden = false;
  well.classList.add('has-panel');
  el.scrollTop = 0;
}

/* ---------- 목록 (불을 켠 방) ---------- */
function renderList() {
  const el = $('#list');
  if (S.mode === 'tags') {
    const ts = [...tags].sort((a, b) => b.posts.length - a.posts.length);
    el.innerHTML = `<h2>주제 ${tags.length}개</h2><p class="lsub">게시물 2건 이상에 붙은 주제. 많이 쓴 순서</p><div class="tbl"><table><thead><tr><th scope="col">주제</th><th scope="col" class="num">게시물</th><th scope="col" class="num">4DROPS</th><th scope="col" class="num">EG200과 MG200</th><th scope="col">함께 쓴 주제</th></tr></thead><tbody>
      ${ts.map((t) => { const co = new Map(); t.posts.forEach((p) => p.tagNodes.forEach((x) => { if (x !== t) co.set(x.label, (co.get(x.label) || 0) + 1); })); return `<tr><th scope="row">${esc(t.label)}${AVOID.has(t.label) ? ' (피할 표현)' : ''}</th><td class="num">${t.posts.length}</td><td class="num">${t.nT}</td><td class="num">${t.nV}</td><td>${[...co.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => esc(x[0])).join(', ')}</td></tr>`; }).join('')}</tbody></table></div>`;
    return;
  }
  const sect = (title, sw, ps, sub) => `<h2><span class="sw" style="background:${sw}"></span>${title}</h2><p class="lsub">${sub}</p><div class="tbl"><table><thead><tr><th scope="col">게시물</th><th scope="col">인플루언서</th><th scope="col">게시일</th><th scope="col">구간</th><th scope="col">형식</th><th scope="col">주제</th></tr></thead><tbody>
    ${ps.slice().sort((a, b) => a.date.localeCompare(b.date)).map((p) => `<tr><th scope="row">${esc(p.short_title)}</th><td>${esc(p.inf?.name)}</td><td>${p.date}</td><td>${p.period.n}구간</td><td>${FORMAT[p.format]}</td><td>${p.tagNodes.slice(0, 3).map((t) => esc(t.label)).join(', ')}</td></tr>`).join('')}</tbody></table></div>`;
  const T = byId.get('product:trofico-4drops'), EG = byId.get('product:vassilakis-eg200');
  el.innerHTML = sect('4DROPS', P['trofico-4drops'].c, T.posts, `게시물 ${T.posts.length}건, 인플루언서 ${T.infls.length}명`)
    + sect('EG200과 MG200', `linear-gradient(90deg, ${P['vassilakis-eg200'].c} 50%, ${P['vassilakis-mg200'].c} 50%)`, EG.posts, `게시물 ${EG.posts.length}건, 인플루언서 ${EG.infls.length}명. 두 제품이 모든 게시물에 함께 나옵니다`)
    + `<h2><span class="sw" style="box-shadow: inset 0 0 0 1.5px var(--ink-muted)"></span>발사믹 4종</h2><p class="lsub">Castelli Iotti Dark, White와 Valeri Dark, Dark Tube. 아직 협찬 게시물이 없습니다</p>`;
}

/* ---------- 키보드 노드 ---------- */
function renderKnodes() {
  const el = $('#knodes');
  const order = S.mode === 'tags' ? [...tags.slice().sort((a, b) => b.posts.length - a.posts.length), ...posts] : [...prods.filter((p) => !p.dim), ...prods.filter((p) => p.dim), byId.get('company:vanaplace'), ...posts, ...infls];
  el.innerHTML = order.map((n, i) => `<button type="button" tabindex="${i === 0 ? 0 : -1}" data-k="${esc(n.id)}" aria-label="${esc(kindName(n))}: ${esc(nodeName(n))}${n.kind === 'post' ? `, ${esc(n.inf?.name)}, ${n.date}` : n.kind === 'tag' || n.kind === 'influencer' || (n.kind === 'product' && n.posts) ? `, 게시물 ${n.posts.length}건` : ''}"></button>`).join('');
}
const kindName = (n) => ({ post: '게시물', influencer: '인플루언서', product: '제품', tag: '주제', company: '회사' })[n.kind];
function moveKey(dir) {
  const cur = S.kf; if (!cur) return;
  const X = sx(cur.dx), Y = sy(cur.dy);
  const pool = S.mode === 'tags' && !narrow() ? [...tags, ...posts] : [...prods, ...posts, ...infls, byId.get('company:vanaplace')];
  const [ux, uy] = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[dir];
  let best = null, bs = 1e9;
  for (const n of pool) {
    if (n === cur) continue;
    const vx = sx(n.dx) - X, vy = sy(n.dy) - Y, along = vx * ux + vy * uy;
    if (along <= 2) continue;
    const perp = Math.abs(vx * uy - vy * ux);
    if (perp > along * 1.6) continue;
    const sc = along + perp * 2.2;
    if (sc < bs) { bs = sc; best = n; }
  }
  if (best) focusKey(best);
}
function focusKey(n) {
  const b = $(`#knodes [data-k="${CSS.escape(n.id)}"]`);
  if (!b) return;
  $('#knodes').querySelectorAll('[tabindex="0"]').forEach((x) => x.setAttribute('tabindex', '-1'));
  b.setAttribute('tabindex', '0'); b.focus();
}

/* ---------- 찾기 ---------- */
function initSearch() {
  const inp = $('#find'), list = $('#find-list');
  let items = [], idx = -1;
  const pool = () => [...prods, ...posts, ...infls, ...tags];
  const label = (n) => n.kind === 'influencer' ? n.name : nodeName(n);
  const show = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); return; }
    items = pool().filter((n) => [label(n), n.label, n.title, n.handles && Object.values(n.handles).join(' ')].filter(Boolean).join(' ').toLowerCase().includes(q)).slice(0, 12);
    idx = -1;
    list.innerHTML = items.length ? items.map((n, i) => `<li role="option" id="fo-${i}" aria-selected="false" data-i="${i}"><span>${esc(label(n))}</span><span>${kindName(n)}</span></li>`).join('') : '<li role="option" aria-disabled="true"><span>찾은 것이 없습니다</span></li>';
    list.hidden = false; inp.setAttribute('aria-expanded', 'true');
  };
  const pick = (n) => {
    list.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.value = '';
    if (n.kind === 'tag' && S.mode !== 'tags') setMode('tags');
    if (S.list) toggleList(false);
    select(n, { ensure: true, cam: n.kind === 'product' });
  };
  inp.addEventListener('input', show);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!items.length) return;
      idx = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      list.querySelectorAll('li').forEach((li, i) => li.setAttribute('aria-selected', String(i === idx)));
      inp.setAttribute('aria-activedescendant', 'fo-' + idx);
    } else if (e.key === 'Enter' && items.length) { e.preventDefault(); pick(items[Math.max(0, idx)]); }
    else if (e.key === 'Escape') { inp.value = ''; show(); }
  });
  list.addEventListener('mousedown', (e) => { const li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); pick(items[+li.dataset.i]); } });
  inp.addEventListener('blur', () => setTimeout(() => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); }, 150));
}

/* ---------- 모드, 목록, 움직임 ---------- */
function setMode(m) {
  S.mode = m;
  $('#well').dataset.mode = m;
  document.querySelectorAll('.sviews [data-mode]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
  if (S.sel && S.sel.kind === 'tag' && m === 'sky') S.sel = null;
  S.focusCl = null; syncFocus();
  if (m === 'tags') { tagLayoutKey = ''; if (!narrow()) layoutTags(); }
  renderLedger(); renderPanel(); renderKnodes(); renderKey();
  if (S.list) renderList();
  moveCam(homeCam(), 800);
  syncURL();
}
function toggleList(on = !S.list) {
  S.list = on;
  $('#well').classList.toggle('is-list', on);
  $('#list').hidden = !on;
  const b = $('#list-toggle'); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '그래프로 보기' : '목록으로 보기';
  if (on) renderList(); else S.dirty = true;
}
function renderKey() {
  const k = $('#key');
  const tg = S.mode === 'tags';
  k.innerHTML = `<span><svg viewBox="0 0 18 14"><circle cx="7" cy="7" r="5.5" fill="#55513f" stroke="${P['trofico-4drops'].c}" stroke-width="1.5"/></svg>게시물 사진</span>
    <span><svg viewBox="0 0 18 14"><path d="M7 1.5a5.5 5.5 0 0 0 0 11" fill="none" stroke="${P['vassilakis-eg200'].c}" stroke-width="1.5"/><path d="M7 1.5a5.5 5.5 0 0 1 0 11" fill="none" stroke="${P['vassilakis-mg200'].c}" stroke-width="1.5"/></svg>EG200과 MG200 함께</span>
    <span><svg viewBox="0 0 18 14"><circle cx="7" cy="7" r="2.6" fill="rgb(${CREAM})"/></svg>인플루언서</span>
    ${tg ? '<span class="k-long">주제 줄의 숫자는 게시물 수</span>' : '<span class="k-long">12시부터 시계 방향으로 게시일 순, 틈은 협찬 구간 4개</span>'}`;
}
function setPaused(p) {
  S.paused = p;
  const b = $('#motion'); b.setAttribute('aria-pressed', String(p)); b.querySelector('.tbtn__label').textContent = p ? '움직임 켜기' : '움직임 멈추기';
  S.dirty = true;
}

/* ---------- 입력 ---------- */
function initInput() {
  const pts = new Map();
  let drag = null, pinch = null, moved = 0;
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    moved = 0;
    if (pts.size === 1) drag = { x: e.offsetX, y: e.offsetY, cx: S.cam.x, cy: S.cam.y };
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: S.cam.k }; drag = null; }
    S.camTo = null;
  });
  cv.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.k * d / pinch.d) / S.cam.k); moved = 99; return;
    }
    if (drag) {
      const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; moved = Math.max(moved, Math.hypot(dx, dy));
      if (moved > 4) { cv.classList.add('is-drag'); S.cam.x = drag.cx - dx / S.cam.k; S.cam.y = drag.cy - dy / S.cam.k; S.dirty = true; hideTip(); }
      return;
    }
    const n = hitTest(e.offsetX, e.offsetY);
    if (n !== S.hover) { S.hover = n; S.dirty = true; cv.classList.toggle('is-hover', !!n); }
    if (n) showTip(n, e.offsetX, e.offsetY); else hideTip();
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (drag && moved <= 4) {
      const n = hitTest(e.offsetX, e.offsetY);
      if (n) select(n, { cam: n.kind === 'product' && !n.dim });
      else if (S.sel) select(null);
    }
    drag = null; cv.classList.remove('is-drag');
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { if (S.hover) { S.hover = null; S.dirty = true; } hideTip(); });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
    const z = b.dataset.zoom;
    if (z === 'fit') { S.focusCl = null; syncFocus(); moveCam(homeCam()); return; }
    const i = insets(); zoomAt(i.L + (S.W - i.L - i.R) / 2, i.T + (S.H - i.T - i.B) / 2, z === 'in' ? 1.35 : 1 / 1.35, true);
  }));
  $('#motion').addEventListener('click', () => setPaused(!S.paused));
  document.querySelectorAll('.sviews [data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('.sviews').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const m = S.mode === 'sky' ? 'tags' : 'sky'; setMode(m); $(`[data-mode="${m}"]`).focus();
  });
  $('#list-toggle').addEventListener('click', () => toggleList());
  // 장부, 패널의 고르기
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-sel],[data-tag],[data-bridge],[data-close]');
    if (!t || !t.closest('#well')) return;
    if (t.dataset.close != null) { const back = S.sel; select(null); const k = back && $(`#knodes [data-k="${CSS.escape(back.id)}"]`); if (k) focusKey(back); return; }
    if (t.dataset.bridge != null) { select({ kind: 'set', id: null, items: infls.filter((i) => i.bridge) }); return; }
    const id = t.dataset.sel || t.dataset.tag;
    const n = byId.get(id); if (!n) return;
    if (n.kind === 'tag' && S.mode !== 'tags') setMode('tags');
    if (S.sel === n && n.kind === 'product') { select(null); return; }
    select(n, { ensure: true, cam: n.kind === 'product' && !n.dim });
  });
  // 키보드 노드
  const kn = $('#knodes');
  kn.addEventListener('focusin', (e) => { const n = byId.get(e.target.dataset.k); if (n) { S.kf = n; ensureVisible(n); S.dirty = true; const X = sx(n.dx), Y = sy(n.dy); showTip(n, X, Y, true); } });
  kn.addEventListener('focusout', () => { S.kf = null; S.dirty = true; hideTip(); });
  kn.addEventListener('keydown', (e) => {
    if (e.key.startsWith('Arrow')) { e.preventDefault(); moveKey(e.key); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (S.kf) select(S.kf, { cam: S.kf.kind === 'product' && !S.kf.dim }); }
    else if (e.key === '+' || e.key === '=') zoomAt(S.W / 2, S.H / 2, 1.3, true);
    else if (e.key === '-') zoomAt(S.W / 2, S.H / 2, 1 / 1.3, true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.target.closest('.ssearch') && (S.sel || S.focusCl)) { const back = S.sel; select(null); if (back && back.id) focusKey(back); }
  });
  // base 주소 때문에 #sky가 final/로 가지 않게
  $('.skip').addEventListener('click', (e) => { e.preventDefault(); const f = $('#knodes [tabindex="0"]'); (f || $('#sky')).focus(); });
  new ResizeObserver(() => resize()).observe($('#sky'));
  RM.addEventListener?.('change', () => { S.still = Q.has('still') || RM.matches; S.dirty = true; });
}
function zoomAt(X, Y, f, anim) {
  const k = Math.max(0.25, Math.min(4, S.cam.k * f)), wxx = wx(X), wyy = wy(Y);
  const to = { ...S.cam, k, x: wxx - (X - S.cam.ox) / k, y: wyy - (Y - S.cam.oy) / k };
  if (anim) moveCam(to, 280); else { Object.assign(S.cam, to); S.dirty = true; }
}
function showTip(n, X, Y, kb) {
  const tip = $('#tip');
  let h = '';
  if (n.kind === 'post') h = `<b>${esc(n.short_title)}</b><span>${esc(n.inf?.name)}, ${n.date}, ${FORMAT[n.format]}</span>`;
  else if (n.kind === 'influencer') h = `<b>${esc(n.name)}</b><span>게시물 ${n.posts.length}건${n.bridge ? ', 두 별자리 모두' : ''}</span>`;
  else if (n.kind === 'product') h = n.dim ? `<b>${esc(BALSAMIC[n.slug].join(' '))}</b><span>아직 게시물 없음</span>` : `<b>${esc(P[n.slug].full)}</b><span>게시물 ${n.posts.length}건, 인플루언서 ${n.infls.length}명</span>`;
  else if (n.kind === 'tag') h = `<b>${esc(n.label)}</b><span>게시물 ${n.posts.length}건, 4DROPS ${n.nT}건, EG200과 MG200 ${n.nV}건</span>`;
  else h = '<b>바나플레이스</b><span>제품 7종</span>';
  tip.innerHTML = h; tip.hidden = false;
  const w = tip.offsetWidth, hh = tip.offsetHeight;
  let x = X + 16, y = Y + 16;
  if (x + w > S.W - 8) x = X - w - 16;
  if (y + hh > S.H - 8) y = Y - hh - 16;
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
}
function hideTip() { $('#tip').hidden = true; }

/* ---------- 시작 ---------- */
(async function start() {
  try { await load(); } catch (err) { $('#sky').insertAdjacentHTML('beforeend', `<p class="noscript" style="position:absolute;inset:auto 0 0 0">그래프 데이터를 불러오지 못했습니다. ${esc(err.message)}</p>`); return; }
  $('#well').dataset.mode = S.mode;
  document.querySelectorAll('.sviews [data-mode]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === S.mode)));
  renderLedger(); renderKey(); renderKnodes(); initInput(); initSearch();
  if (S.still) $('#motion').hidden = true;
  try { await document.fonts.ready; } catch { /* 글꼴 없이도 그린다 */ }
  resize();
  const sel = Q.get('sel') && byId.get(Q.get('sel'));
  if (sel) select(sel, { cam: sel.kind === 'product' && !sel.dim });
  if (!S.still && FREEZE == null) { const w = $('#well'); w.classList.add('is-dimming'); w.addEventListener('animationend', () => w.classList.remove('is-dimming'), { once: true }); }
  S.t0 = performance.now();
  window.__v3 = { S, byId, select, setMode, toggleList, setPaused, focusKey, hover: (id) => { S.hover = id ? byId.get(id) : null; S.dirty = true; }, sx, sy };
  requestAnimationFrame(loop);
})();
