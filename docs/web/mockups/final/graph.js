// 그래프 시안 G1·G2·G5 공용 스크립트 (Phase 7-3)
// 데이터 로드, SVG 그리기, 확대·이동, 호버 이웃 강조, 상세 패널, 필터(범례 겸), 검색, 딥링크 #node=, 목록 판, 키보드, 테마 전환.
// 배치는 layout.mjs가 d3-force로 미리 계산한 좌표(layout-g*.json)만 읽는다. 화면에서 시뮬레이션을 돌리지 않는다.
// 각 시안 HTML은 window.GRAPH_VIEW에 보기별 설정과 훅(guides, onSelect 등)을 두고 이 파일을 불러온다.
// 7-4 통합 시안판: graph/common.js에서 옮겼다. 머리는 사이트 머리(app.js), 색은 tokens.css --data-*,
// 이름은 short_title, 필터도 주소(#)에 남겨 관계·태그 지도 사이를 오갈 때 유지한다. 건강 효능 태그에 "회사 피할 표현" 표시.
(() => { // app.js와 이름이 겹치지 않게 한 묶음으로 감싼다

const DATA = "../data/graph.json";
const DERIVED = "../graph/derived.json";
const MEDIA = "../../../../"; // graph/ → 레포 루트
const THUMB = "../"; // graph/ → docs/web/mockups/ (thumb 경로 기준)

const KIND_NAMES = { company: "회사", product: "제품", overview: "종합", influencer: "인플루언서", post: "게시물", tag: "태그" };
const KIND_ORDER = ["company", "product", "overview", "tag", "influencer", "post"];
const TYPE_NAMES = { review: "후기", promo: "홍보", recipe: "레시피", info: "정보", lifestyle: "일상", gift: "선물" };
const TYPE_ORDER = ["review", "promo", "recipe", "info", "lifestyle", "gift"];
const AVOID_TAGS = new Set(["천연위고비"]); // 건강 효능 주장 태그만(vanaplace.md 피할 표현). 공복은 사용 장면이라 넣지 않는다
const DETAIL_PAGE = { "20260306-insta-lalajipbop-DVi-5NAEtK2": "post-reel.html", "20260306-blog-jh99716-224206775746": "post-blog.html" };
const postPage = (stem) => DETAIL_PAGE[stem] || `posts.html?q=${encodeURIComponent(stem)}`;
const FORMAT_NAMES = { "blog-post": "블로그 글", carousel: "캐러셀", reel: "릴스" };
const PLATFORM_NAMES = { blog: "블로그", insta: "인스타" };
const PRODUCT_COLOR = { "trofico-4drops": "--g-trofico", "vassilakis-eg200": "--g-eg200", "vassilakis-mg200": "--g-mg200" };
const PRODUCT_SHORT = { "trofico-4drops": "4DROPS", "vassilakis-eg200": "EG200", "vassilakis-mg200": "MG200" };
const EDGE_NAMES = { authored: "작성", features: "협찬 제품", pair: "같은 회차의 블로그와 인스타 짝", source: "종합 페이지의 근거", carries: "회사가 다루는 제품", tagged: "태그" };

const ICON = {
  search: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg>',
  x: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  sun: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
  moon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/></svg>',
  monitor: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>',
  filter: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 5h20"/><path d="M6 12h12"/><path d="M9 19h6"/></svg>',
  ext: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  plus: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="M12 5v14"/></svg>',
  minus: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/></svg>',
  fit: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>',
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtNum = (n) => (n == null ? "없음" : n.toLocaleString("ko-KR"));
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrow = () => matchMedia("(max-width: 45rem)").matches;
function textWidth(s, fs) {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    w += c >= 0x1100 ? fs * 0.94 : c >= 65 && c <= 90 ? fs * 0.64 : fs * 0.55;
  }
  return w;
}

// ---------- 테마 (라이트·다크·시스템, 첫 그리기 전 값은 HTML 머리의 짧은 스크립트가 넣음) ----------
function themePref() {
  try { return localStorage.getItem("vp-theme") || "system"; } catch { return "system"; }
}
function setTheme(pref) {
  try { localStorage.setItem("vp-theme", pref); } catch { /* 저장 못 해도 화면은 바꾼다 */ }
  if (pref === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", pref);
  syncThemeButtons();
}
function syncThemeButtons() {
  const attr = document.documentElement.getAttribute("data-theme");
  const pref = themePref();
  const cur = pref === "system" && attr ? attr : pref;
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === cur)));
}

// ---------- 앱 ----------
class GraphApp {
  constructor(view) {
    this.view = view;
    this.k = 1; this.tx = 0; this.ty = 0;
    this.hover = null; this.selected = null; this.cursor = null;
    this.colorMode = view.color || "product";
    this.query = "";
    this.filters = { products: new Set(), platforms: new Set(), types: new Set(), from: null, to: null };
    this.showOptional = Object.fromEntries(Object.entries(view.optionalEdges || {}).map(([k, v]) => [k, v.on]));
    this.hiddenIds = new Set(); // 보기 훅이 숨긴 노드 (G2 초점 등)
    this.mode = "map";
  }

  async load() {
    const [g, lay, der] = await Promise.all([DATA, this.view.layout, DERIVED].map((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); })));
    this.graph = g; this.layout = lay; this.derived = der;
    if (this.view.focusLayout) this.focusLayout = await fetch(this.view.focusLayout).then((r) => r.json());
    const kinds = new Set(this.view.kinds);
    this.nodes = g.nodes.filter((n) => kinds.has(n.kind) && lay.pos[n.id]).map((d) => ({
      id: d.id, kind: d.kind, d, x: lay.pos[d.id][0], y: lay.pos[d.id][1], home: lay.pos[d.id],
    }));
    this.byId = new Map(this.nodes.map((n) => [n.id, n]));
    const maxLikes = {};
    for (const n of this.nodes) if (n.kind === "post") maxLikes[n.d.format] = Math.max(maxLikes[n.d.format] || 0, n.d.likes || 0);
    this.maxLikes = maxLikes;
    const scale = this.view.postScale || 1;
    for (const n of this.nodes) {
      if (n.kind === "post") {
        n.r = (n.d.likes == null ? 5 : 5 + 9 * Math.sqrt(n.d.likes / (maxLikes[n.d.format] || 1))) * scale;
        n.dish = der.dish[n.id];
        n.handle = n.d.label.split(" ").slice(1).join(" ") || n.d.influencer;
        n.name = n.d.short_title || n.dish || `${n.handle} ${FORMAT_NAMES[n.d.format]}`;
        n.group = n.d.products.includes("trofico-4drops") ? "trofico" : "vassilakis";
      } else if (n.kind === "product") {
        const slug = n.id.split(":")[1];
        n.slug = slug;
        n.name = PRODUCT_SHORT[slug] || `${n.d.brand} ${n.d.label}`;
        n.r = 13;
      } else if (n.kind === "influencer") { n.name = n.d.display_name || n.d.label; n.r = 6; }
      else if (n.kind === "overview") { n.name = n.d.label; n.r = 11; }
      else if (n.kind === "company") { n.name = "바나플레이스"; n.r = 13; }
      else if (n.kind === "tag") {
        n.name = n.d.label; n.avoid = AVOID_TAGS.has(n.d.label); n.common = n.d.post_count >= (lay.common_tag_min || 10);
        n.fs = n.d.post_count >= 10 ? 20 : n.d.post_count >= 5 ? 17 : n.d.post_count >= 3 ? 15 : 14;
        n.r = textWidth(n.name, n.fs) / 2;
      }
    }
    const edgeKinds = new Set([...this.view.edges, ...Object.keys(this.view.optionalEdges || {})]);
    this.edges = g.edges.filter((e) => edgeKinds.has(e.kind) && this.byId.has(e.source) && this.byId.has(e.target))
      .map((e) => ({ ...e, s: this.byId.get(e.source), t: this.byId.get(e.target) }));
    this.adj = new Map(this.nodes.map((n) => [n.id, []]));
    for (const e of this.edges) { this.adj.get(e.source).push(e); this.adj.get(e.target).push(e); }
    // 인플루언서 → 게시물 (필터 통과 계산용)
    this.inflPosts = new Map();
    for (const e of g.edges) if (e.kind === "authored") {
      if (!this.inflPosts.has(e.target)) this.inflPosts.set(e.target, []);
      this.inflPosts.get(e.target).push(e.source);
    }
    this.postsById = new Map(g.nodes.filter((n) => n.kind === "post").map((n) => [n.id, n]));
    this.tagPosts = new Map();
    for (const e of g.edges) if (e.kind === "tagged") {
      if (!this.tagPosts.has(e.target)) this.tagPosts.set(e.target, []);
      this.tagPosts.get(e.target).push(e.source);
    }
    const months = new Set();
    for (const p of this.postsById.values()) months.add(p.date.slice(0, 7));
    const sorted = [...months].sort();
    const all = [];
    let [y, m] = sorted[0].split("-").map(Number);
    const [ly, lm] = sorted[sorted.length - 1].split("-").map(Number);
    while (y < ly || (y === ly && m <= lm)) { all.push(`${y}-${String(m).padStart(2, "0")}`); m += 1; if (m > 12) { m = 1; y += 1; } }
    this.months = all;
  }

  // ---------- 필터 ----------
  postPasses(p) {
    const f = this.filters;
    if (p.products.some((s) => f.products.has(s))) return false;
    if (f.platforms.has(p.platform)) return false;
    if (f.types.has(p.content_type)) return false;
    const m = p.date.slice(0, 7);
    if (f.from && m < f.from) return false;
    if (f.to && m > f.to) return false;
    return true;
  }
  passes(n) {
    if (n.kind === "post") return this.postPasses(n.d);
    if (n.kind === "influencer") return (this.inflPosts.get(n.id) || []).some((id) => this.postPasses(this.postsById.get(id)));
    if (n.kind === "tag") return (this.tagPosts.get(n.id) || []).some((id) => this.postPasses(this.postsById.get(id)));
    if (n.kind === "product") return !this.filters.products.has(n.slug);
    return true;
  }
  filterActive() {
    const f = this.filters;
    return f.products.size || f.platforms.size || f.types.size || f.from || f.to;
  }

  // ---------- 좌표 ----------
  sx(x) { return x * this.k + this.tx; }
  sy(y) { return y * this.k + this.ty; }
  ns() { return clamp(Math.sqrt(this.k) * (this.view.nodeScale || 1), 0.62, 1.6); }
  stageRect() { return this.svg.getBoundingClientRect(); }
  fit(animate = false) {
    const ids = this.nodes.filter((n) => !this.hiddenIds.has(n.id));
    if (!ids.length) return;
    const extra = this.view.fitExtra ? this.view.fitExtra(this) : null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of ids) { x0 = Math.min(x0, n.x - n.r); y0 = Math.min(y0, n.y - n.r); x1 = Math.max(x1, n.x + n.r); y1 = Math.max(y1, n.y + n.r); }
    if (extra) { x0 = Math.min(x0, extra[0]); y0 = Math.min(y0, extra[1]); x1 = Math.max(x1, extra[2]); y1 = Math.max(y1, extra[3]); }
    const rect = this.stageRect();
    const panelOpen = !narrow() && this.selected && !this.panel.hidden;
    const padL = narrow() ? 16 : 40, padR = panelOpen ? this.panel.offsetWidth + 40 : (narrow() ? 16 : 40);
    const padT = narrow() ? 24 : 48, padB = narrow() ? 24 : 56;
    const w = Math.max(80, rect.width - padL - padR), h = Math.max(80, rect.height - padT - padB);
    const k = clamp(Math.min(w / (x1 - x0 + 120), h / (y1 - y0 + 60)), 0.2, 2.2);
    const tx = padL + (w - (x1 - x0) * k) / 2 - x0 * k;
    const ty = padT + (h - (y1 - y0) * k) / 2 - y0 * k;
    this.zoomTo(k, tx, ty, animate);
  }
  zoomTo(k, tx, ty, animate) {
    if (!animate || reduceMotion()) { this.k = k; this.tx = tx; this.ty = ty; this.render(); return; }
    const from = { k: this.k, tx: this.tx, ty: this.ty };
    const t0 = performance.now(), dur = 360;
    const step = (now) => {
      const t = clamp((now - t0) / dur, 0, 1);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.k = from.k + (k - from.k) * e; this.tx = from.tx + (tx - from.tx) * e; this.ty = from.ty + (ty - from.ty) * e;
      this.render();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  zoomBy(f, cx, cy) {
    const rect = this.stageRect();
    cx ??= rect.width / 2; cy ??= rect.height / 2;
    const k = clamp(this.k * f, 0.2, 6);
    const wx = (cx - this.tx) / this.k, wy = (cy - this.ty) / this.k;
    this.k = k; this.tx = cx - wx * k; this.ty = cy - wy * k;
    this.render();
  }
  // 보기 훅이 좌표를 바꿀 때 (G2 초점). 움직임 줄이기면 바로 옮긴다
  moveTo(pos, hidden, done) {
    const targets = this.nodes.map((n) => {
      const p = pos[n.id];
      return { n, fx: n.x, fy: n.y, tx: p ? p[0] : n.x, ty: p ? p[1] : n.y };
    });
    this.hiddenIds = hidden;
    this.syncHidden();
    const finish = () => { done && done(); this.render(); };
    if (reduceMotion()) { for (const t of targets) { t.n.x = t.tx; t.n.y = t.ty; } finish(); return; }
    const t0 = performance.now(), dur = 360;
    const step = (now) => {
      const t = clamp((now - t0) / dur, 0, 1);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      for (const q of targets) { q.n.x = q.fx + (q.tx - q.fx) * e; q.n.y = q.fy + (q.ty - q.fy) * e; }
      this.render();
      if (t < 1) requestAnimationFrame(step); else finish();
    };
    requestAnimationFrame(step);
  }

  // 노드 묶음 위에 붙이는 짧은 설명 (화면 좌표, 묶음 상자의 왼쪽 위)
  caption(ids, text) {
    const ns = this.ns();
    const list = ids.map((id) => this.byId.get(id)).filter((n) => n && !this.hiddenIds.has(n.id));
    if (!list.length) return "";
    const x = Math.min(...list.map((n) => this.sx(n.x) - n.r * ns));
    const y = Math.min(...list.map((n) => this.sy(n.y) - n.r * ns));
    this.guideBox(x, y - 12, text, 13, "start");
    return `<text class="guide-text guide-text--strong" x="${x.toFixed(1)}" y="${(y - 12).toFixed(1)}">${esc(text)}</text>`;
  }
  // 안내 글자 자리를 이름표 충돌 계산에 넣는다
  guideBox(x, y, text, fs = 13, anchor = "start") {
    const w = textWidth(text, fs);
    const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
    this.guideBoxes.push([x0 - 2, y - fs, x0 + w + 2, y + 4]);
  }
  // 세로로 긴 판(모바일)에서는 가로로 긴 배치를 대각선으로 뒤집어 쓴다 (x↔y). 같은 좌표에서 나온 결정적 변환
  applyOrientation() {
    if (!this.view.portrait || this.view.focus) return;
    const r = this.stageRect();
    const portrait = r.height > r.width * 1.15;
    if (portrait === this.portrait) return;
    this.portrait = portrait;
    for (const n of this.nodes) { n.x = portrait ? n.home[1] : n.home[0]; n.y = portrait ? n.home[0] : n.home[1]; }
  }

  // ---------- 모양 ----------
  postColors(n) {
    if (this.colorMode === "type") return [`var(--g-${n.d.content_type})`];
    return n.group === "trofico" ? ["var(--g-trofico)"] : ["var(--g-eg200)", "var(--g-mg200)"];
  }
  shape(n) {
    const r = n.r;
    if (n.kind === "post") {
      const c = this.postColors(n);
      const insta = n.d.platform === "insta";
      if (!insta) {
        if (c.length === 1) return `<circle class="node-shape" r="${r}" style="fill:${c[0]}"/>`;
        return `<path class="node-shape" d="M0,${-r}A${r},${r} 0 0 0 0,${r}Z" style="fill:${c[0]}"/><path class="node-shape" d="M0,${-r}A${r},${r} 0 0 1 0,${r}Z" style="fill:${c[1]}"/>`;
      }
      const ri = r - 1.2;
      if (c.length === 1) return `<circle class="stroke-only" r="${ri}" style="stroke:${c[0]};stroke-width:2.4"/>`;
      return `<circle class="stroke-only" r="${ri}" style="stroke:none"/><path d="M0,${-ri}A${ri},${ri} 0 0 0 0,${ri}" style="fill:none;stroke:${c[0]};stroke-width:2.4"/><path d="M0,${-ri}A${ri},${ri} 0 0 1 0,${ri}" style="fill:none;stroke:${c[1]};stroke-width:2.4"/>`;
    }
    if (n.kind === "product") {
      const s = r;
      if (!n.d.post_count) return `<rect x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" style="fill:var(--surface);stroke:var(--rule-strong);stroke-width:1.5;stroke-dasharray:4 3"/>`;
      const fill = this.colorMode === "product" ? `var(${PRODUCT_COLOR[n.slug]})` : "var(--ink-2)";
      return `<rect class="node-shape" x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}" style="fill:${fill}"/>`;
    }
    if (n.kind === "influencer") {
      const s = r + 1;
      return `<path class="node-shape" d="M0,${-s}L${s},0L0,${s}L${-s},0Z" style="fill:var(--g-influencer)"/>`;
    }
    if (n.kind === "overview") {
      const pts = Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i - Math.PI / 2; return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`; }).join(" ");
      return `<polygon points="${pts}" style="fill:var(--surface-3);stroke:var(--ink);stroke-width:1.5"/>`;
    }
    if (n.kind === "company") return `<circle r="${r}" style="fill:var(--surface);stroke:var(--ink);stroke-width:1.5"/><circle r="${r - 4}" style="fill:none;stroke:var(--ink);stroke-width:1.5"/>`;
    if (n.kind === "tag") {
      const w = textWidth(n.name, n.fs);
      return `<rect class="hit" x="${-w / 2 - 4}" y="${-n.fs * 0.75}" width="${w + 8}" height="${n.fs * 1.5}"/><rect class="tag-dot" x="-3" y="-3" width="6" height="6"/><text class="tag-text${n.common ? " tag-text--common" : ""}" text-anchor="middle" dy="0.35em" style="font-size:${n.fs}px">${esc(n.name)}</text>${n.avoid ? `<path class="tag-avoid" transform="translate(${(w / 2 + 9).toFixed(1)} 0)" d="M0,-4.5L4.5,0L0,4.5L-4.5,0Z"/>` : ""}`;
    }
    return "";
  }
  ariaLabel(n) {
    const d = n.d;
    if (n.kind === "post") return `게시물 ${n.name}, ${PLATFORM_NAMES[d.platform]} ${FORMAT_NAMES[d.format]}, ${d.date}, ${d.products.map((s) => PRODUCT_SHORT[s] || s).join("과 ")}, ${TYPE_NAMES[d.content_type]}, 좋아요 ${fmtNum(d.likes)}`;
    if (n.kind === "product") return `제품 ${d.brand} ${d.label}, 게시물 ${d.post_count}건`;
    if (n.kind === "influencer") return `인플루언서 ${n.name}, 게시물 ${d.post_count}건`;
    if (n.kind === "overview") return `종합 ${d.label}, 근거 게시물 ${d.source_count}건`;
    if (n.kind === "tag") return `태그 ${d.label}, 게시물 ${d.post_count}건${n.avoid ? ", 회사 피할 표현" : ""}`;
    return "회사 바나플레이스";
  }

  // ---------- DOM 만들기 ----------
  build() {
    const NS = "http://www.w3.org/2000/svg";
    this.svg = document.querySelector("svg.graph");
    this.panel = document.getElementById("panel");
    this.svg.innerHTML = '<g class="guides" aria-hidden="true"></g><g class="edges" aria-hidden="true"></g><g class="nodes"></g><g class="labels" aria-hidden="true"></g><g class="overlay" aria-hidden="true"><circle class="select-ring" r="0" style="display:none"/><circle class="focus-ring" r="0" style="display:none"/></g>';
    this.gGuides = this.svg.querySelector(".guides");
    this.gEdges = this.svg.querySelector(".edges");
    this.gNodes = this.svg.querySelector(".nodes");
    this.gLabels = this.svg.querySelector(".labels");
    this.selectRing = this.svg.querySelector(".select-ring");
    this.focusRing = this.svg.querySelector(".focus-ring");
    for (const e of this.edges) {
      const el = document.createElementNS(NS, "line");
      el.setAttribute("class", `edge edge--${e.kind}`);
      e.el = el;
      this.gEdges.appendChild(el);
    }
    const order = [...this.nodes].sort((a, b) => KIND_ORDER.indexOf(b.kind) - KIND_ORDER.indexOf(a.kind));
    for (const n of order) {
      const el = document.createElementNS(NS, "g");
      el.setAttribute("class", `node is-${n.kind}`);
      el.setAttribute("tabindex", "-1");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", this.ariaLabel(n));
      el.dataset.id = n.id;
      n.el = el;
      this.gNodes.appendChild(el);
    }
    this.paintShapes();
    this.svg.setAttribute("aria-label", `${this.view.title} 그래프, 노드 ${this.nodes.length}개. 화살표로 노드를 옮겨 다니고 Enter로 엽니다.`);
  }
  paintShapes() {
    for (const n of this.nodes) {
      const hit = n.kind === "tag" ? "" : `<circle class="hit" r="${Math.max(n.r + 6, 12)}"/>`;
      n.el.innerHTML = hit + this.shape(n);
    }
    for (const e of this.edges) {
      const prod = e.kind === "features" ? e.t.slug : null;
      e.el.style.stroke = prod && this.colorMode === "product" && PRODUCT_COLOR[prod] ? `var(${PRODUCT_COLOR[prod]})` : "";
    }
  }
  syncHidden() {
    for (const n of this.nodes) n.el.classList.toggle("is-hidden", this.hiddenIds.has(n.id));
  }

  // ---------- 그리기 ----------
  render() {
    const ns = this.ns();
    for (const n of this.nodes) n.el.setAttribute("transform", `translate(${this.sx(n.x).toFixed(1)} ${this.sy(n.y).toFixed(1)}) scale(${ns.toFixed(3)})`);
    for (const e of this.edges) {
      const off = this.hiddenIds.has(e.source) || this.hiddenIds.has(e.target) || (e.kind in this.showOptional && !this.showOptional[e.kind]);
      e.el.style.display = off ? "none" : "";
      if (off) continue;
      e.el.setAttribute("x1", this.sx(e.s.x).toFixed(1)); e.el.setAttribute("y1", this.sy(e.s.y).toFixed(1));
      e.el.setAttribute("x2", this.sx(e.t.x).toFixed(1)); e.el.setAttribute("y2", this.sy(e.t.y).toFixed(1));
    }
    this.guideBoxes = [];
    this.gGuides.innerHTML = this.view.guides ? this.view.guides(this) : "";
    this.paintState();
    this.collapseTags();
    this.placeLabels();
    this.placeRings();
  }
  // 태그 글자끼리 겹치면 건수가 적은 쪽을 작은 사각형으로 접는다 (가리키거나 고르면 다시 글자)
  collapseTags() {
    const tags = this.nodes.filter((n) => n.kind === "tag");
    if (!tags.length) return;
    const ns = this.ns();
    const rel = this.related();
    const order = [...tags].sort((a, b) => (rel ? (rel.set.has(b.id) - rel.set.has(a.id)) : 0) || (a.out - b.out) || b.d.post_count - a.d.post_count || a.id.localeCompare(b.id));
    const boxes = [];
    for (const n of order) {
      const w = n.r * 2 * ns + 6, h = n.fs * 1.15 * ns;
      const b = [this.sx(n.x) - w / 2, this.sy(n.y) - h / 2, this.sx(n.x) + w / 2, this.sy(n.y) + h / 2];
      const keep = (rel && n.id === rel.id) || !boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
      n.collapsed = !keep;
      n.el.classList.toggle("is-collapsed", !keep);
      if (keep) boxes.push(b);
    }
  }
  related() {
    const id = this.hover || this.selected;
    if (!id) return null;
    const set = new Set([id]);
    for (const e of this.adj.get(id) || []) {
      if (e.kind in this.showOptional && !this.showOptional[e.kind]) continue;
      set.add(e.source); set.add(e.target);
    }
    return { id, set };
  }
  paintState() {
    const rel = this.related();
    const q = this.matches;
    for (const n of this.nodes) {
      const out = !this.passes(n);
      n.out = out;
      n.el.classList.toggle("is-out", out && !(rel && rel.set.has(n.id)));
      n.el.classList.toggle("is-faint", rel ? !rel.set.has(n.id) : q ? !q.has(n.id) : false);
      n.el.classList.toggle("is-match", !!(q && q.has(n.id)));
    }
    for (const e of this.edges) {
      const hot = rel && (e.source === rel.id || e.target === rel.id);
      e.el.classList.toggle("is-hot", !!hot);
      e.el.classList.toggle("is-faint", !!(rel && !hot) || !!(q && !rel && !(q.has(e.source) && q.has(e.target))));
      e.el.classList.toggle("is-out", !rel && (e.s.out || e.t.out));
    }
  }
  placeLabels() {
    const rect = this.stageRect();
    const ns = this.ns();
    const rel = this.related();
    const zoomRule = this.view.labelZoom || { influencer: 1.5, post: 2.4 };
    // 제품 초점(G2)처럼 게시물이 한 바퀴에 몰리면 이름표가 서로·바큇살과 겹친다.
    // 그때는 가리키거나 초점을 둔 노드(와 그 이웃)만 이름을 달고, 전체 이름은 옆 패널 목록으로 본다
    const quiet = !!(this.view.focus && this.view.quietLabels);
    const keep = new Set([this.hover, this.focused].filter(Boolean));
    if (quiet) for (const id of [...keep]) for (const e of this.adj.get(id) || []) if (e.kind !== "features") { keep.add(e.source); keep.add(e.target); }
    const cands = [];
    for (const n of this.nodes) {
      if (this.hiddenIds.has(n.id) || n.kind === "tag") continue;
      if (quiet && (n.kind === "post" || n.kind === "influencer") && !keep.has(n.id)) continue;
      const inRel = rel && rel.set.has(n.id);
      let pri = -1;
      if (quiet && keep.has(n.id)) pri = n.id === this.hover || n.id === this.focused ? 100 : 90;
      else if (rel && n.id === rel.id) pri = 100;
      else if (inRel) pri = 80 - KIND_ORDER.indexOf(n.kind);
      else if (n.out && this.filterActive()) continue;
      else if (n.kind === "product") pri = n.d.post_count ? 60 : 40;
      else if (n.kind === "company" || n.kind === "overview") pri = 50;
      else if (n.kind === "influencer" && this.k >= zoomRule.influencer) pri = 20 + (n.d.post_count || 0);
      else if (n.kind === "post" && this.k >= zoomRule.post) pri = 10 + (n.d.likes || 0) / 200;
      else if (this.matches && this.matches.has(n.id)) pri = 70;
      if (pri < 0) continue;
      const anchor = n.kind === "product" && n.d.post_count;
      const fs = anchor ? 15 : 14;
      const w = textWidth(n.name, fs);
      const x = this.sx(n.x), y = this.sy(n.y);
      const rr = n.r * ns;
      cands.push({ n, pri, fs, w, x, y, rr, anchor });
    }
    cands.sort((a, b) => b.pri - a.pri);
    const placed = [];
    const boxes = [...(this.guideBoxes || [])];
    // 태그(G5)는 노드 자체가 글자라 이름표 상자에 미리 넣어 둔다
    for (const n of this.nodes) if (n.kind === "tag" && !this.hiddenIds.has(n.id) && !n.collapsed) {
      const w = n.r * 2 * ns, h = n.fs * 1.2 * ns;
      boxes.push([this.sx(n.x) - w / 2, this.sy(n.y) - h / 2, this.sx(n.x) + w / 2, this.sy(n.y) + h / 2]);
    }
    // 늘 이름이 붙는 노드(제품, 회사, 종합) 자리도 피한다
    for (const n of this.nodes) if (!this.hiddenIds.has(n.id) && (n.kind === "product" || n.kind === "company" || n.kind === "overview")) {
      const rr = n.r * ns * (n.kind === "product" ? 1.1 : 1) + 2;
      boxes.push([this.sx(n.x) - rr, this.sy(n.y) - rr, this.sx(n.x) + rr, this.sy(n.y) + rr]);
    }
    const hits = (b) => boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    for (const c of cands) {
      const h = c.fs * 1.25;
      const opts = [
        [c.x + c.rr + 6, c.y + c.fs * 0.35, "start"],
        [c.x - c.rr - 6, c.y + c.fs * 0.35, "end"],
        [c.x, c.y - c.rr - 6, "middle"],
        [c.x, c.y + c.rr + c.fs + 2, "middle"],
      ];
      for (const [lx, ly, anc] of opts) {
        const bx0 = anc === "start" ? lx : anc === "end" ? lx - c.w : lx - c.w / 2;
        const b = [bx0 - 2, ly - c.fs, bx0 + c.w + 2, ly - c.fs + h];
        if (b[0] < 4 || b[2] > rect.width - 4 || b[1] < 4 || b[3] > rect.height - 4) continue;
        if (hits(b) && c.pri < 100) continue;
        boxes.push(b);
        placed.push({ ...c, lx, ly, anc });
        break;
      }
    }
    this.gLabels.innerHTML = placed.map((p) => {
      const cls = ["label"];
      if (p.anchor) cls.push("label--anchor");
      if (p.n.kind === "overview" || (p.n.kind === "product" && !p.n.d.post_count)) cls.push("label--muted");
      if (rel && !rel.set.has(p.n.id)) cls.push("is-faint");
      return `<text class="${cls.join(" ")}" x="${p.lx.toFixed(1)}" y="${p.ly.toFixed(1)}" text-anchor="${p.anc}" style="font-size:${p.fs}px">${esc(p.n.name)}</text>`;
    }).join("");
  }
  placeRings() {
    const ns = this.ns();
    const ring = (el, id, pad) => {
      const n = id && this.byId.get(id);
      if (!n || this.hiddenIds.has(id)) { el.style.display = "none"; return; }
      el.style.display = "";
      const r = n.kind === "tag" ? n.r * ns + 6 : n.r * ns * (n.kind === "product" ? 1.42 : 1) + pad;
      el.setAttribute("cx", this.sx(n.x).toFixed(1)); el.setAttribute("cy", this.sy(n.y).toFixed(1)); el.setAttribute("r", r.toFixed(1));
    };
    ring(this.selectRing, this.selected, 4);
    ring(this.focusRing, this.focused, 7);
  }

  // ---------- 선택과 패널 ----------
  select(id, { fromHash = false, keepView = false } = {}) {
    if (id && !this.byId.has(id)) id = null;
    this.selected = id;
    if (this.view.onSelect) this.view.onSelect(this, id);
    if (id) {
      this.cursor = id;
      this.setRoving(id);
      this.openPanel(id);
      const n = this.byId.get(id);
      const nb = (this.adj.get(id) || []).length;
      this.announce(`${KIND_NAMES[n.kind]} ${n.name} 선택, 연결 ${nb}개`);
      if (!keepView && this.mode === "map") this.ensureVisible(n);
    } else {
      this.panel.hidden = true;
    }
    document.querySelector(".app").classList.toggle("has-panel", !!id);
    if (!fromHash) this.writeHash();
    this.render();
    this.syncListSelection();
  }
  ensureVisible(n) {
    const rect = this.stageRect();
    const panelW = !narrow() && !this.panel.hidden ? this.panel.offsetWidth + 32 : 0;
    const sheetH = narrow() && !this.panel.hidden ? 0 : 0;
    const x = this.sx(n.x), y = this.sy(n.y);
    const maxX = rect.width - panelW - 40, maxY = rect.height - sheetH - 40;
    if (x >= 40 && x <= maxX && y >= 40 && y <= maxY) return;
    const tx = this.tx + ((40 + maxX) / 2 - x), ty = this.ty + ((40 + maxY) / 2 - y);
    this.zoomTo(this.k, tx, ty, true);
  }
  neighborsOf(id) {
    const list = [];
    for (const e of this.adj.get(id) || []) {
      if (e.kind in this.showOptional && !this.showOptional[e.kind]) continue;
      const other = e.source === id ? e.t : e.s;
      if (this.hiddenIds.has(other.id) && !this.view.listHidden) continue;
      list.push({ n: other, kind: e.kind });
    }
    const seen = new Set();
    return list.filter((x) => (seen.has(x.n.id) ? false : seen.add(x.n.id)))
      .sort((a, b) => KIND_ORDER.indexOf(a.n.kind) - KIND_ORDER.indexOf(b.n.kind) || String(b.n.d.date || "").localeCompare(String(a.n.d.date || "")) || a.n.name.localeCompare(b.n.name));
  }
  glyph(n) {
    const s = `<svg class="swatch" viewBox="-11 -11 22 22" width="18" height="18" aria-hidden="true" focusable="false">${this.shape({ ...n, r: n.kind === "tag" ? 0 : Math.min(n.r, n.kind === "product" ? 7 : 7) })}</svg>`;
    return n.kind === "tag" ? '<span aria-hidden="true"></span>' : s;
  }
  linkList(items, { title = "연결" } = {}) {
    if (!items.length) return "";
    return `<h3>${esc(title)} <span class="sub">${items.length}개</span></h3><ul class="links">${items.map(({ n, kind }) => `<li><button type="button" data-go="${esc(n.id)}">${this.glyph(n)}<span class="t">${esc(n.name)}</span><span class="sub">${esc(this.subOf(n, kind))}</span></button></li>`).join("")}</ul>`;
  }
  subOf(n, kind) {
    if (n.kind === "post") return `${n.d.date} ${FORMAT_NAMES[n.d.format]}${kind === "pair" ? " 짝" : ""}`;
    if (n.kind === "influencer") return `${n.d.post_count}건`;
    if (n.kind === "tag") return `${n.d.post_count}건`;
    if (n.kind === "product") return `${n.d.post_count}건`;
    return KIND_NAMES[n.kind];
  }
  image(img, alt) {
    if (!img) return "";
    const src = img.thumb ? THUMB + img.thumb : MEDIA + img.path;
    const ratio = img.w && img.h ? ` width="${img.w}" height="${img.h}"` : "";
    return `<figure class="panel__img"><img src="${esc(encodeURI(src))}" alt="${esc(alt)}"${ratio} loading="lazy" decoding="async"></figure>`;
  }
  openPanel(id) {
    const n = this.byId.get(id);
    const d = n.d;
    let body = "";
    const open = (href, text) => `<p><a class="panel__open" href="${esc(href)}">${esc(text)}</a></p>`;
    const infName = (slug) => this.graph.nodes.find((x) => x.id === `influencer:${slug}`)?.display_name || slug;
    if (n.kind === "post") {
      const summary = (d.summary_first_sentence || "").replace(/`/g, "");
      body = `<h2 id="panel-title">${esc(n.name)}</h2>
        ${this.image(d.image, `${n.name} 대표 이미지`)}
        <dl class="gmeta">
          <dt>인플루언서</dt><dd>${esc(infName(d.influencer))}</dd>
          <dt>게시일</dt><dd>${esc(d.date)}</dd>
          <dt>플랫폼</dt><dd>${esc(PLATFORM_NAMES[d.platform])}</dd>
          <dt>포맷</dt><dd>${esc(FORMAT_NAMES[d.format])}</dd>
          <dt>제품</dt><dd>${esc(d.products.map((s) => PRODUCT_SHORT[s] || s).join(", "))}</dd>
          <dt>유형</dt><dd>${esc(TYPE_NAMES[d.content_type])}</dd>
          <dt>좋아요</dt><dd>${esc(fmtNum(d.likes))} <span class="sub">(${esc(FORMAT_NAMES[d.format])} 최대 ${esc(this.maxLikes[d.format])})</span></dd>
        </dl>
        ${summary ? `<p>${esc(summary)}</p>` : ""}${open(postPage(d.id.slice(5)), "게시물 페이지 열기")}
        ${this.linkList(this.neighborsOf(id))}`;
    } else if (n.kind === "product") {
      body = `<h2 id="panel-title">${esc(d.brand)} ${esc(d.label)}</h2>
        ${this.image(d.image, `${d.brand} ${d.label} 제품 사진`)}
        <dl class="gmeta"><dt>분류</dt><dd>${esc(d.category)}</dd><dt>게시물</dt><dd>${esc(d.post_count)}건</dd></dl>
        ${d.post_count ? "" : "<p>협찬 게시물이 아직 없습니다. 위키 제품 문서에는 회사 자료로 쓴 정보만 있습니다.</p>"}
        ${this.view.productAction ? this.view.productAction(this, n) : ""}${d.post_count ? open(`posts.html?product=${n.slug}`, `게시물 ${d.post_count}건 목록`) : open(`home.html#gap-${n.slug}`, "홈의 제품별 빈칸")}
        ${this.linkList(this.neighborsOf(id).filter((x) => x.n.kind !== "company"), { title: "게시물" })}`;
    } else if (n.kind === "influencer") {
      body = `<h2 id="panel-title">${esc(n.name)}</h2>
        <dl class="gmeta"><dt>블로그</dt><dd>${esc(d.handles?.blog || "없음")}</dd><dt>인스타</dt><dd>${esc(d.handles?.insta || "없음")}</dd>
          <dt>게시물</dt><dd>${esc(d.post_count)}건</dd></dl>${open(`posts.html?influencer=${encodeURIComponent(n.id.slice(11))}`, "게시물 목록")}
        ${this.linkList(this.neighborsOf(id), { title: "게시물" })}`;
    } else if (n.kind === "overview") {
      body = `<h2 id="panel-title">${esc(d.label)}</h2><p>게시물 ${esc(d.source_count)}건을 근거로 쓴 종합 페이지입니다.</p>
        ${this.linkList(this.neighborsOf(id), { title: "근거 게시물" })}`;
    } else if (n.kind === "company") {
      const withPosts = this.nodes.filter((x) => x.kind === "product" && x.d.post_count).length;
      body = `<h2 id="panel-title">바나플레이스</h2><p>위키에 제품 ${this.nodes.filter((x) => x.kind === "product").length}개가 있고, 그중 협찬 게시물이 있는 제품은 ${withPosts}개입니다.</p>
        ${this.linkList(this.neighborsOf(id), { title: "제품" })}`;
    } else if (n.kind === "tag") {
      body = this.view.tagPanel ? this.view.tagPanel(this, n) : `<h2 id="panel-title">${esc(n.name)}</h2>`;
    }
    this.panel.innerHTML = `<div class="panel__head"><p class="panel__kind">${esc(KIND_NAMES[n.kind])}</p><button type="button" class="gbtn gbtn--icon" data-close aria-label="닫기">${ICON.x}</button></div>${body}`;
    this.panel.setAttribute("aria-labelledby", "panel-title");
    this.panel.hidden = false;
    this.panel.scrollTop = 0;
  }

  // ---------- 주소 ----------
  readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    const set = (k) => new Set((h.get(k) || "").split(",").filter(Boolean));
    return { node: h.get("node"), list: h.get("view") === "list", color: h.get("color"),
      filters: { products: set("np"), platforms: set("npl"), types: set("nt"), from: h.get("from"), to: h.get("to") } };
  }
  filterHash() {
    const f = this.filters, parts = [];
    if (f.products.size) parts.push(`np=${[...f.products].join(",")}`);
    if (f.platforms.size) parts.push(`npl=${[...f.platforms].join(",")}`);
    if (f.types.size) parts.push(`nt=${[...f.types].join(",")}`);
    if (f.from) parts.push(`from=${f.from}`);
    if (f.to) parts.push(`to=${f.to}`);
    return parts;
  }
  writeHash() {
    const parts = [];
    if (this.selected) parts.push(`node=${encodeURIComponent(this.selected)}`);
    if (this.mode === "list") parts.push("view=list");
    if (this.colorMode !== (this.view.color || "product")) parts.push(`color=${this.colorMode}`);
    parts.push(...this.filterHash());
    // 다른 보기로 갈 때 필터와 (게시물이면) 고른 노드를 함께 넘긴다
    const carry = [...(this.selected && this.selected.startsWith("post:") ? [`node=${encodeURIComponent(this.selected)}`] : []), ...this.filterHash()];
    document.querySelectorAll("[data-view-link]").forEach((a) => { a.href = a.dataset.viewLink + (carry.length ? `#${carry.join("&")}` : ""); });
    const next = parts.length ? `#${parts.join("&")}` : location.pathname + location.search;
    history.replaceState(null, "", next);
  }

  // ---------- 키보드 ----------
  setRoving(id) {
    for (const n of this.nodes) n.el.setAttribute("tabindex", n.id === id ? "0" : "-1");
  }
  move(dir) {
    const cur = this.byId.get(this.cursor) || this.nodes[0];
    const cx = this.sx(cur.x), cy = this.sy(cur.y);
    let best = null;
    for (const n of this.nodes) {
      if (n === cur || this.hiddenIds.has(n.id)) continue;
      const dx = this.sx(n.x) - cx, dy = this.sy(n.y) - cy;
      const main = dir === "ArrowRight" ? dx : dir === "ArrowLeft" ? -dx : dir === "ArrowDown" ? dy : -dy;
      const side = dir === "ArrowRight" || dir === "ArrowLeft" ? Math.abs(dy) : Math.abs(dx);
      if (main <= 1 || side > main * 2.2) continue;
      const score = main + side * 2 + (n.out ? 400 : 0);
      if (!best || score < best.score) best = { n, score };
    }
    if (!best) return;
    this.cursor = best.n.id;
    this.setRoving(best.n.id);
    best.n.el.focus({ preventScroll: true });
    this.ensureVisible(best.n);
  }

  announce(msg) { const live = document.getElementById("live"); if (live) live.textContent = msg; }

  // ---------- 레일(범례 겸 필터) ----------
  counts() {
    const posts = [...this.postsById.values()];
    const by = (f) => posts.reduce((m, p) => { const k = f(p); for (const x of [].concat(k)) m[x] = (m[x] || 0) + 1; return m; }, {});
    return { posts, product: by((p) => p.products), type: by((p) => p.content_type), platform: by((p) => p.platform), month: by((p) => p.date.slice(0, 7)) };
  }
  swatch(inner) { return `<svg class="swatch" viewBox="-11 -11 22 22" aria-hidden="true" focusable="false">${inner}</svg>`; }
  buildRail() {
    const c = this.counts();
    const rail = document.getElementById("rail");
    const prodColored = this.colorMode === "product";
    const productRows = ["trofico-4drops", "vassilakis-eg200", "vassilakis-mg200"].map((s) => {
      const sw = this.swatch(`<rect x="-7" y="-7" width="14" height="14" style="fill:${prodColored ? `var(${PRODUCT_COLOR[s]})` : "var(--ink-muted)"}"/>`);
      return `<li><label>${sw}<span class="name">${PRODUCT_SHORT[s]}</span><span class="count">${c.product[s] || 0}건</span><input type="checkbox" data-filter="products" value="${s}" ${this.filters.products.has(s) ? "" : "checked"}></label></li>`;
    }).join("");
    const typeRows = TYPE_ORDER.map((t) => {
      const n = c.type[t] || 0;
      const sw = this.swatch(`<circle r="6.5" style="fill:${!prodColored ? `var(--g-${t})` : "var(--ink-muted)"}"/>`);
      return `<li><label>${sw}<span class="name">${TYPE_NAMES[t]}</span><span class="count">${n}건</span><input type="checkbox" data-filter="types" value="${t}" ${n ? "" : "disabled"} ${this.filters.types.has(t) ? "" : "checked"}></label></li>`;
    }).join("");
    const split = this.swatch('<path d="M0,-7A7,7 0 0 0 0,7Z" style="fill:var(--g-eg200)"/><path d="M0,-7A7,7 0 0 1 0,7Z" style="fill:var(--g-mg200)"/>');
    const platRows = [["blog", '<circle r="6.5" style="fill:var(--ink-muted)"/>'], ["insta", '<circle r="5.5" style="fill:none;stroke:var(--ink-muted);stroke-width:2.4"/>']].map(([p, s]) =>
      `<li><label>${this.swatch(s)}<span class="name">${PLATFORM_NAMES[p]} ${p === "blog" ? "(채운 원)" : "(테두리 원)"}</span><span class="count">${c.platform[p]}건</span><input type="checkbox" data-filter="platforms" value="${p}" ${this.filters.platforms.has(p) ? "" : "checked"}></label></li>`).join("");
    const monthOpts = (sel, isEnd) => this.months.map((m) => `<option value="${m}" ${sel === m || (!sel && (isEnd ? m === this.months[this.months.length - 1] : m === this.months[0])) ? "selected" : ""}>${m} (${c.month[m] || 0}건)</option>`).join("");
    const kindsPresent = this.view.kinds.filter((k) => this.nodes.some((n) => n.kind === k));
    const kindRow = (k) => {
      const sample = this.nodes.find((n) => n.kind === k && (k !== "product" || n.d.post_count));
      const cnt = this.nodes.filter((n) => n.kind === k).length;
      const glyph = k === "tag" ? '<svg class="swatch" viewBox="-11 -11 22 22" aria-hidden="true" focusable="false"><text text-anchor="middle" dy="0.35em" style="font-size:12px;fill:var(--ink)">가</text></svg>' : this.glyph({ ...sample, r: Math.min(sample.r, 7) });
      const note = k === "product" ? ` (게시물 없는 ${this.nodes.filter((n) => n.kind === "product" && !n.d.post_count).length}개는 점선)` : k === "tag" ? " (2건 이상 공유)" : "";
      return `<li><span class="row">${glyph}<span class="name">${KIND_NAMES[k]}${note}</span><span class="count">${cnt}</span></span></li>`;
    };
    const edgeRow = (k) => {
      const sample = { authored: 'stroke:var(--g-edge)', features: `stroke:${prodColored ? "var(--g-trofico)" : "var(--g-edge)"}`, pair: "stroke:var(--ink-2);stroke-dasharray:4 3", source: "stroke:var(--g-edge);stroke-dasharray:2 3", carries: "stroke:var(--g-edge-soft)", tagged: "stroke:var(--g-edge-soft)" }[k];
      const cnt = this.edges.filter((e) => e.kind === k).length;
      const line = `<svg class="swatch" viewBox="0 0 22 22" aria-hidden="true" focusable="false"><line x1="1" y1="11" x2="21" y2="11" style="${sample};stroke-width:1.5"/></svg>`;
      if (k in this.showOptional) return `<li><label>${line}<span class="name">${EDGE_NAMES[k]}</span><span class="count">${cnt}</span><input type="checkbox" data-edge="${k}" ${this.showOptional[k] ? "checked" : ""}></label></li>`;
      return `<li><span class="row">${line}<span class="name">${EDGE_NAMES[k]}</span><span class="count">${cnt}</span></span></li>`;
    };
    const b = this.graph.basis;
    const maxes = Object.entries(this.maxLikes).map(([f, m]) => `${FORMAT_NAMES[f]} ${m}`).join(", ");
    rail.innerHTML = `
      <p class="lede">${this.view.lede}</p>
      <h2>색 기준</h2>
      <div class="gseg" role="group" aria-label="색 기준">
        <button type="button" class="gbtn" data-color="product" aria-pressed="${prodColored}">제품</button>
        <button type="button" class="gbtn" data-color="type" aria-pressed="${!prodColored}">유형</button>
      </div>
      <h2 id="lg-product">제품</h2>
      <ul class="legend" aria-labelledby="lg-product">${productRows}</ul>
      <ul class="legend"><li><span class="row">${prodColored ? split : this.swatch('<circle r="6.5" style="fill:var(--ink-muted)"/>')}<span class="name">EG200과 MG200 함께 (반반 원)</span><span class="count">34건</span></span></li></ul>
      <p>EG200과 MG200은 같은 게시물 34건에 함께 나옵니다. 둘 중 하나만 끄면 34건이 모두 흐려집니다.</p>
      <h2 id="lg-type">유형</h2>
      <ul class="legend" aria-labelledby="lg-type">${typeRows}</ul>
      <h2 id="lg-platform">플랫폼</h2>
      <ul class="legend" aria-labelledby="lg-platform">${platRows}</ul>
      <h2>기간 (게시일)</h2>
      <div class="period"><label class="sr-only" for="from">시작 월</label><select id="from" data-period="from">${monthOpts(this.filters.from, false)}</select><span aria-hidden="true">부터</span><label class="sr-only" for="to">끝 월</label><select id="to" data-period="to">${monthOpts(this.filters.to, true)}</select></div>
      <h2>크기</h2>
      <p>게시물 원의 크기는 좋아요 수입니다. 포맷이 다르면 비교하지 않습니다(최대값 ${esc(maxes)}). 조회수는 수집되지 않았습니다.</p>
      <p>좋아요는 수집한 날의 값이고 게시물마다 지난 날수가 달라 같은 포맷 안에서만 견줍니다.</p>
      <h2 id="lg-kind">노드</h2>
      <ul class="legend" aria-labelledby="lg-kind">${kindsPresent.map(kindRow).join("")}</ul>
      <h2 id="lg-edge">연결선</h2>
      <ul class="legend" aria-labelledby="lg-edge">${[...this.view.edges, ...Object.keys(this.view.optionalEdges || {})].map(edgeRow).join("")}</ul>
      ${this.view.railExtra ? this.view.railExtra(this) : ""}
      <h2>기준</h2>
      <dl class="basis"><dt>최신 게시일</dt><dd>${esc(b.latest_published_at)}</dd><dt>좋아요 수집</dt><dd>${esc(b.latest_collected_at)}까지</dd></dl>
      <div class="rail__foot"><output id="result" aria-live="polite"></output><button type="button" class="gbtn" data-clear>필터 지우기</button></div>`;
    this.updateResult();
  }
  updateResult() {
    const out = document.getElementById("result");
    if (!out) return;
    const total = this.postsById.size;
    const pass = [...this.postsById.values()].filter((p) => this.postPasses(p)).length;
    out.textContent = pass === total ? `게시물 ${total}건 모두` : `게시물 ${total}건 중 ${pass}건`;
    const clear = document.querySelector("[data-clear]");
    if (clear) clear.disabled = !this.filterActive();
  }

  // ---------- 목록 판 ----------
  buildList() {
    const list = document.getElementById("list");
    const sort = this.listSort || { key: "kind", dir: 1 };
    const rows = this.nodes.filter((n) => !this.hiddenIds.has(n.id) || this.view.listHidden).filter((n) => this.passes(n));
    const deg = (n) => (this.adj.get(n.id) || []).filter((e) => !(e.kind in this.showOptional && !this.showOptional[e.kind])).length;
    const val = (n) => sort.key === "date" ? n.d.date || "" : sort.key === "likes" ? (n.d.likes ?? -1) : sort.key === "deg" ? deg(n) : KIND_ORDER.indexOf(n.kind);
    rows.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va < vb) return -sort.dir; if (va > vb) return sort.dir;
      return String(b.d.date || "").localeCompare(String(a.d.date || "")) || a.name.localeCompare(b.name);
    });
    const th = (key, label, cls = "") => {
      const on = sort.key === key;
      const mark = on ? `<svg class="sort-mark${sort.dir > 0 ? " is-asc" : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg><span class="sr-only">${sort.dir > 0 ? "오름차순" : "내림차순"}</span>` : "";
      return `<th scope="col" class="${cls}" ${on ? `aria-sort="${sort.dir > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-sort="${key}">${label}${mark}</button></th>`;
    };
    list.innerHTML = `<h2>목록</h2><p>노드 ${rows.length}개. 범례의 필터가 그대로 적용됩니다${this.hiddenIds.size && !this.view.listHidden ? ". 지금 그래프에 보이는 노드만 나옵니다" : ""}.</p>
      <table class="table"><thead><tr>${th("kind", "종류")}<th scope="col">이름</th><th scope="col" class="gopt">제품</th><th scope="col" class="gopt">플랫폼</th><th scope="col" class="gopt">유형</th>${th("date", "게시일")}${th("likes", "좋아요", "num")}${th("deg", "연결", "num gopt")}</tr></thead>
      <tbody>${rows.map((n) => {
        const d = n.d;
        const isPost = n.kind === "post";
        return `<tr data-row="${esc(n.id)}"${this.selected === n.id ? ' class="is-selected"' : ""}><td class="muted">${KIND_NAMES[n.kind]}</td><td><button type="button" data-go="${esc(n.id)}">${esc(n.name)}</button></td>
          <td class="gopt">${isPost ? esc(d.products.map((s) => PRODUCT_SHORT[s] || s).join(", ")) : n.kind === "product" ? `${esc(d.post_count)}건` : ""}</td>
          <td class="gopt">${isPost ? `${PLATFORM_NAMES[d.platform]} ${FORMAT_NAMES[d.format]}` : ""}</td><td class="gopt">${isPost ? TYPE_NAMES[d.content_type] : ""}</td>
          <td>${isPost ? esc(d.date) : ""}</td><td class="num">${isPost ? esc(fmtNum(d.likes)) : ""}</td><td class="num gopt">${deg(n)}</td></tr>`;
      }).join("")}</tbody></table>`;
  }
  syncListSelection() {
    if (this.mode !== "list") return;
    document.querySelectorAll("#list tr[data-row]").forEach((tr) => tr.classList.toggle("is-selected", tr.dataset.row === this.selected));
  }
  setMode(mode) {
    this.mode = mode;
    document.getElementById("stage").hidden = mode !== "map";
    document.getElementById("list").hidden = mode !== "list";
    document.querySelectorAll("[data-mode-toggle]").forEach((b) => { b.setAttribute("aria-pressed", String(mode === "list")); b.querySelector(".lbl").textContent = mode === "list" ? "그래프로 보기" : "목록으로 보기"; });
    if (mode === "list") this.buildList(); else { this.fit(); }
    this.writeHash();
  }

  // ---------- 검색 ----------
  search(q) {
    this.query = q.trim().toLowerCase();
    const box = document.getElementById("search-results");
    if (!this.query) { this.matches = null; box.hidden = true; this.render(); return; }
    const hay = (n) => [n.name, n.d.label, n.d.title, n.d.display_name, n.d.handles?.blog, n.d.handles?.insta, n.d.brand, n.d.influencer].filter(Boolean).join(" ").toLowerCase();
    const found = this.nodes.filter((n) => !this.hiddenIds.has(n.id) && hay(n).includes(this.query));
    found.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
    this.matches = new Set(found.map((n) => n.id));
    this.results = found.slice(0, 8);
    this.activeResult = 0;
    box.innerHTML = this.results.length
      ? this.results.map((n, i) => `<li role="option" id="sr-${i}" aria-selected="${i === 0}"><button type="button" tabindex="-1" data-go="${esc(n.id)}" aria-selected="${i === 0}"><span class="kind">${KIND_NAMES[n.kind]}</span><span>${esc(n.name)}</span></button></li>`).join("") + (found.length > 8 ? `<li class="gempty">${found.length}개 중 8개. 그래프에는 모두 표시</li>` : "")
      : '<li class="gempty">맞는 노드가 없습니다.</li>';
    box.hidden = false;
    document.getElementById("search").setAttribute("aria-activedescendant", this.results.length ? "sr-0" : "");
    this.render();
  }
  moveResult(d) {
    if (!this.results?.length) return;
    this.activeResult = (this.activeResult + d + this.results.length) % this.results.length;
    document.querySelectorAll("#search-results [role=option]").forEach((li, i) => { li.setAttribute("aria-selected", String(i === this.activeResult)); li.querySelector("button").setAttribute("aria-selected", String(i === this.activeResult)); });
    document.getElementById("search").setAttribute("aria-activedescendant", `sr-${this.activeResult}`);
  }
  closeSearch(clear) {
    const input = document.getElementById("search");
    document.getElementById("search-results").hidden = true;
    if (clear) { input.value = ""; this.query = ""; this.matches = null; this.render(); }
  }

  // ---------- 이벤트 ----------
  bind() {
    const svg = this.svg;
    let down = null; const pointers = new Map(); let pinch = null;
    svg.addEventListener("pointerdown", (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      svg.setPointerCapture(e.pointerId);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: this.k };
        down = null; return;
      }
      down = { x: e.clientX, y: e.clientY, tx: this.tx, ty: this.ty, moved: false, target: e.target.closest(".node"), touch: e.pointerType !== "mouse" };
    });
    svg.addEventListener("pointermove", (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const rect = this.stageRect();
        const f = Math.hypot(a.x - b.x, a.y - b.y) / pinch.d;
        this.zoomBy((pinch.k * f) / this.k, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
        return;
      }
      if (down) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (!down.moved && Math.hypot(dx, dy) > (down.touch ? 8 : 4)) { down.moved = true; svg.classList.add("is-panning"); }
        if (down.moved) { this.tx = down.tx + dx; this.ty = down.ty + dy; this.render(); }
        return;
      }
      if (e.pointerType === "mouse") {
        const n = e.target.closest(".node");
        const id = n && !n.classList.contains("is-hidden") ? n.dataset.id : null;
        if (id !== this.hover) { this.hover = id; this.paintState(); this.placeLabels(); }
      }
    });
    const end = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!down) return;
      svg.classList.remove("is-panning");
      if (!down.moved) {
        const id = down.target && !down.target.classList.contains("is-hidden") ? down.target.dataset.id : null;
        if (id) this.select(id, { keepView: true });
        else if (this.selected) this.select(null);
      }
      down = null;
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
    svg.addEventListener("pointerleave", () => { if (this.hover) { this.hover = null; this.paintState(); this.placeLabels(); } });
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const rect = this.stageRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      this.zoomBy(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });
    svg.addEventListener("focusin", (e) => { const n = e.target.closest(".node"); this.focused = n ? n.dataset.id : null; if (n) this.cursor = n.dataset.id; this.placeRings(); if (this.view.focus) this.placeLabels(); });
    svg.addEventListener("focusout", () => { this.focused = null; this.placeRings(); if (this.view.focus) this.placeLabels(); });
    svg.addEventListener("keydown", (e) => {
      const n = e.target.closest(".node");
      if (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key)) { e.preventDefault(); this.move(e.key); return; }
      if ((e.key === "Enter" || e.key === " ") && n) { e.preventDefault(); this.select(n.dataset.id, { keepView: true }); return; }
      if (e.key === "+" || e.key === "=") { this.zoomBy(1.4); }
      else if (e.key === "-") { this.zoomBy(1 / 1.4); }
      else if (e.key === "0") { this.fit(true); }
    });
    document.addEventListener("keydown", (e) => {
      const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
      if (e.key === "/" && !typing) { e.preventDefault(); document.getElementById("search").focus(); return; }
      if (e.key === "Escape") {
        if (!document.getElementById("search-results").hidden) { this.closeSearch(false); return; }
        if (this.selected) {
          const id = this.selected;
          this.select(null);
          const n = this.byId.get(id);
          if (n && this.mode === "map" && !this.hiddenIds.has(id)) n.el.focus({ preventScroll: true });
          return;
        }
        if (this.view.onEscape) this.view.onEscape(this);
      }
    });
    document.addEventListener("click", (e) => {
      const go = e.target.closest("[data-go]");
      if (go) {
        e.preventDefault();
        this.closeSearch(true);
        this.select(go.dataset.go);
        if (this.mode === "map" && narrow()) this.svg.scrollIntoView({ block: "nearest" });
        return;
      }
      if (e.target.closest("[data-close]")) {
        const id = this.selected; this.select(null);
        const n = this.byId.get(id); if (n && this.mode === "map") n.el.focus({ preventScroll: true });
        return;
      }
      const color = e.target.closest("[data-color]");
      if (color) { this.colorMode = color.dataset.color; this.writeHash(); this.paintShapes(); this.buildRail(); this.render(); if (this.selected) this.openPanel(this.selected); document.querySelector(`[data-color="${this.colorMode}"]`).focus(); return; }
      if (e.target.closest("[data-clear]")) {
        this.filters = { products: new Set(), platforms: new Set(), types: new Set(), from: null, to: null };
        this.writeHash(); this.buildRail(); this.render(); if (this.mode === "list") this.buildList(); return;
      }
      if (e.target.closest("[data-mode-toggle]")) { this.setMode(this.mode === "list" ? "map" : "list"); return; }
      if (e.target.closest("[data-rail-toggle]")) {
        const r = document.getElementById("rail"); const open = !r.classList.contains("is-open");
        r.classList.toggle("is-open", open); e.target.closest("[data-rail-toggle]").setAttribute("aria-expanded", String(open)); return;
      }
      const z = e.target.closest("[data-zoom]");
      if (z) { const v = z.dataset.zoom; if (v === "fit") this.fit(true); else this.zoomBy(v === "in" ? 1.4 : 1 / 1.4); return; }
      const s = e.target.closest("[data-sort]");
      if (s) {
        const key = s.dataset.sort; const cur = this.listSort || { key: "kind", dir: 1 };
        this.listSort = { key, dir: cur.key === key ? -cur.dir : key === "kind" ? 1 : -1 };
        this.buildList(); document.querySelector(`[data-sort="${key}"]`).focus(); return;
      }
      if (this.view.onClick) this.view.onClick(this, e);
    });
    document.addEventListener("change", (e) => {
      const f = e.target.closest("[data-filter]");
      if (f) { const set = this.filters[f.dataset.filter]; if (f.checked) set.delete(f.value); else set.add(f.value); }
      const p = e.target.closest("[data-period]");
      if (p) {
        this.filters[p.dataset.period] = p.value;
        if (this.filters.from === this.months[0]) this.filters.from = null;
        if (this.filters.to === this.months[this.months.length - 1]) this.filters.to = null;
      }
      const ed = e.target.closest("[data-edge]");
      if (ed) this.showOptional[ed.dataset.edge] = ed.checked;
      if (f || p || ed) { this.writeHash(); this.updateResult(); this.render(); if (this.mode === "list") this.buildList(); if (this.selected) this.openPanel(this.selected); }
    });
    const input = document.getElementById("search");
    input.addEventListener("input", () => this.search(input.value));
    input.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "ArrowDown") { e.preventDefault(); this.moveResult(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); this.moveResult(-1); }
      else if (e.key === "Enter" && this.results?.length && this.query) { e.preventDefault(); const id = this.results[this.activeResult].id; this.closeSearch(true); this.select(id); }
    });
    input.addEventListener("blur", () => setTimeout(() => { if (!document.activeElement?.closest("#search-results")) document.getElementById("search-results").hidden = true; }, 150));
    input.addEventListener("focus", () => { if (this.query) document.getElementById("search-results").hidden = false; });
    addEventListener("hashchange", () => { const h = this.readHash(); if (h.node !== this.selected) this.select(h.node, { fromHash: true }); });
    let rt = null;
    addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { this.applyOrientation(); this.fit(); }, 120); });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.render());
    new MutationObserver(syncThemeButtons).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  async start() {
    try {
      await this.load();
    } catch (err) {
      document.getElementById("stage").innerHTML = `<p class="nojs">그래프 데이터를 불러오지 못했습니다. 새로고침해 주세요.</p>`;
      return;
    }
    const h0 = this.readHash();
    this.filters = h0.filters;
    this.build();
    this.buildRail();
    this.bind();
    syncThemeButtons();
    if (this.view.setup) this.view.setup(this);
    const first = this.view.firstCursor ? this.view.firstCursor(this) : this.nodes.find((n) => n.kind === "product" && n.d.post_count) || this.nodes[0];
    this.cursor = first.id; this.setRoving(first.id);
    const h = this.readHash();
    if (h.color === "type" || h.color === "product") { this.colorMode = h.color; this.paintShapes(); this.buildRail(); }
    if (h.list) this.setMode("list");
    this.applyOrientation();
    this.fit();
    if (h.node && this.byId.has(h.node)) { this.select(h.node, { fromHash: true }); this.fit(); }
    document.documentElement.classList.add("is-ready");
  }
}

window.GraphApp = GraphApp;
window.graphHelpers = { esc, textWidth, KIND_NAMES, TYPE_NAMES, FORMAT_NAMES, PRODUCT_SHORT, THUMB, MEDIA, ICON };
document.addEventListener("DOMContentLoaded", () => {
  const app = new GraphApp(window.GRAPH_VIEW);
  window.graphApp = app;
  app.start();
});
})();
