// 그래프 시안 G3 흐름 · G4 계절 공용 스크립트 (7-3)
// 데이터: ../data/graph.json(노드·엣지), ../data/site.json(게시물 요약·내부 정보). 둘 다 build-data.mjs가 만든 실제 스냅샷.
// 경로: data의 path는 레포 루트 기준 → 이 폴더에서는 "../../../../" + path, thumb은 docs/web/mockups 기준 → "../" + thumb.
// 배치는 데이터만으로 정해진다(난수 없음). 같은 데이터면 같은 그림.

export const MEDIA = "../../../../";
export const THUMB = "../";
export const TYPE_ORDER = ["recipe", "review", "promo", "info", "lifestyle", "gift"];
export const TYPE_KO = { recipe: "레시피", review: "리뷰", promo: "홍보", info: "정보", lifestyle: "라이프스타일", gift: "선물" };
export const FORMAT_ORDER = ["blog-post", "carousel", "reel"];
export const FORMAT_KO = { "blog-post": "블로그 글", carousel: "캐러셀", reel: "릴스" };
export const PLATFORM_KO = { blog: "블로그", insta: "인스타" };
export const GAP_DAYS = 14; // 게시일 간격이 이보다 길면 다른 구간
const SVGNS = "http://www.w3.org/2000/svg";

/* ---------- 작은 도우미 ---------- */
export const $ = (sel, root = document) => root.querySelector(sel);
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") el.textContent = v;
    else if (k === "class") el.setAttribute("class", v);
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid) el.append(kid);
  return el;
}
export const num = (n) => (n == null ? "값 없음" : n.toLocaleString("ko-KR"));
export const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
export const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
export const short = (isoStr) => isoStr.slice(5); // 10-25
export const plain = (t) => (t || "").replace(/`/g, "").replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]]*)\]\]/g, "$1");
export const productClass = (slug) => "c-" + slug;
export function truncate(text, max) { return text.length > max ? text.slice(0, max - 1) + "…" : text; }

/* ---------- 데이터 모델 ---------- */
export async function loadModel() {
  const [g, site] = await Promise.all([
    fetch("../data/graph.json").then((r) => r.json()),
    fetch("../data/site.json").then((r) => r.json()),
  ]);
  const sp = new Map(site.posts.map((p) => [p.stem, p]));
  const pairOf = new Map();
  for (const e of g.edges) if (e.kind === "pair") { pairOf.set(e.source, e.target); pairOf.set(e.target, e.source); }

  const posts = g.nodes.filter((n) => n.kind === "post").map((n) => {
    const stem = n.id.slice(5);
    const p = sp.get(stem) || {};
    const internal = p.internal || {};
    return {
      id: n.id, kind: "post", stem,
      title: p.topic || n.title, short: p.dish || (p.tags || []).slice(0, 3).join(", ") || p.topic || n.title, platform: n.platform, format: n.format, type: n.content_type,
      products: n.products, influencer: n.influencer, date: n.date, d: day(n.date),
      likes: n.likes, comments: n.comments, image: n.image,
      summary1: plain(n.summary_first_sentence), wiki: n.wiki, url: p.url,
      handle: p.handle, campaign: internal.campaign_no ?? null, route: internal.route ?? null,
      collected: p.collected_at, pair: pairOf.get(n.id) || null, tags: p.tags || [],
      anniversary: /1주년/.test(p.summary || ""),
    };
  });
  const byId = new Map(posts.map((p) => [p.id, p]));

  // 포맷 안 좋아요 순위(0~1). 포맷이 다르면 비교하지 않는다
  const fmtMax = {};
  for (const f of FORMAT_ORDER) {
    const list = posts.filter((p) => p.format === f && p.likes != null).sort((a, b) => a.likes - b.likes);
    fmtMax[f] = list.length ? list[list.length - 1].likes : 0;
    list.forEach((p) => {
      const lower = list.filter((q) => q.likes < p.likes).length;
      p.likePct = list.length > 1 ? lower / (list.length - 1) : 1;
      p.likeRank = 1 + list.filter((q) => q.likes > p.likes).length; // 같은 값은 같은 순위
      p.fmtN = list.length;
    });
  }

  const siteInf = new Map(site.influencers.map((i) => [i.slug, i]));
  const influencers = g.nodes.filter((n) => n.kind === "influencer").map((n) => {
    const slug = n.id.slice(11);
    const mine = posts.filter((p) => p.influencer === slug).sort((a, b) => a.d - b.d || a.platform.localeCompare(b.platform));
    return { id: n.id, kind: "influencer", slug, label: slug, displayName: n.display_name, handles: n.handles, wiki: n.wiki, posts: mine, intro: siteInf.get(slug)?.intro_text || "" };
  });
  const infById = new Map(influencers.map((i) => [i.id, i]));
  for (const p of posts) p.inf = infById.get("influencer:" + p.influencer);

  const siteProd = new Map(site.products.map((x) => [x.slug, x]));
  const products = g.nodes.filter((n) => n.kind === "product").map((n) => {
    const slug = n.id.slice(8);
    const sp2 = siteProd.get(slug) || {};
    return {
      id: n.id, kind: "product", slug, name: n.label, brand: n.brand, category: n.category, image: n.image, wiki: n.wiki,
      posts: posts.filter((p) => p.products.includes(slug)).sort((a, b) => a.d - b.d),
      selling: (sp2.selling_points || []).map((x) => (typeof x === "string" ? x : x.text || x.point || "")).filter(Boolean),
    };
  });
  // 게시물이 있는 제품을 앞에, 그 안에서는 브랜드 이름순(결정적)
  products.sort((a, b) => (b.posts.length > 0) - (a.posts.length > 0) || a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
  const prodBySlug = new Map(products.map((p) => [p.slug, p]));

  const all = new Map([...posts.map((p) => [p.id, p]), ...influencers.map((i) => [i.id, i]), ...products.map((p) => [p.id, p])]);

  return {
    basis: g.basis, legendNote: g.legend_note, posts, byId, influencers, infById, products, prodBySlug, all,
    fmtMax, clusters: clusters(posts),
    typesPresent: TYPE_ORDER.filter((t) => posts.some((p) => p.type === t)),
  };
}

// 게시일을 정렬해 GAP_DAYS보다 긴 공백에서 끊는다. 공식 "회차" 자료가 없어 게시일로만 나눈 구간이다
export function clusters(posts) {
  const sorted = [...posts].sort((a, b) => a.d - b.d);
  const out = [];
  let cur = null;
  for (const p of sorted) {
    if (!cur || p.d - cur.end > GAP_DAYS) { cur = { start: p.d, end: p.d, posts: [] }; out.push(cur); }
    cur.end = p.d; cur.posts.push(p);
  }
  return out.map((c, i) => {
    const nos = c.posts.map((p) => p.campaign).filter((x) => x != null);
    const routes = {};
    c.posts.forEach((p) => { if (p.route) routes[p.route] = (routes[p.route] || 0) + 1; });
    return {
      key: "c" + (i + 1), index: i + 1, start: c.start, end: c.end, from: iso(c.start), to: iso(c.end), posts: c.posts, n: c.posts.length,
      noMin: Math.min(...nos), noMax: Math.max(...nos), routes,
      anniversary: c.posts.filter((p) => p.anniversary).length,
      label: `구간 ${i + 1}`,
      range: `${iso(c.start)} ~ ${iso(c.start).slice(0, 4) === iso(c.end).slice(0, 4) ? short(iso(c.end)) : iso(c.end)}`,
    };
  });
}

/* ---------- 상태와 주소(#) ---------- */
export function defaultState(model) {
  return {
    node: null, q: "",
    products: new Set(model.products.filter((p) => p.posts.length).map((p) => p.slug)),
    platforms: new Set(["blog", "insta"]),
    types: new Set(model.typesPresent),
    from: null, to: null, color: "product", view: "chart", sort: "count", gap: null,
  };
}
export function readHash(model, st) {
  const q = new URLSearchParams(location.hash.slice(1));
  const csv = (k) => (q.has(k) ? new Set(q.get(k).split(",").filter(Boolean)) : null);
  if (q.has("node") && model.all.has(q.get("node"))) st.node = q.get("node");
  st.products = csv("p") || st.products;
  st.platforms = csv("pf") || st.platforms;
  st.types = csv("t") || st.types;
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get("from") || "")) st.from = q.get("from");
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.get("to") || "")) st.to = q.get("to");
  if (["product", "type"].includes(q.get("color"))) st.color = q.get("color");
  if (["chart", "list"].includes(q.get("view"))) st.view = q.get("view");
  if (["count", "likes", "name", "recent"].includes(q.get("sort"))) st.sort = q.get("sort");
  if (["on", "off"].includes(q.get("gap"))) st.gap = q.get("gap");
  if (q.has("q")) st.q = q.get("q");
  return st;
}
export function writeHash(model, st) {
  const d = defaultState(model);
  const q = new URLSearchParams();
  if (st.node) q.set("node", st.node);
  const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
  if (!same(st.products, d.products)) q.set("p", [...st.products].join(","));
  if (!same(st.platforms, d.platforms)) q.set("pf", [...st.platforms].join(","));
  if (!same(st.types, d.types)) q.set("t", [...st.types].join(","));
  if (st.from) q.set("from", st.from);
  if (st.to) q.set("to", st.to);
  if (st.color !== "product") q.set("color", st.color);
  if (st.view !== "chart") q.set("view", st.view);
  if (st.sort !== "count") q.set("sort", st.sort);
  if (st.gap) q.set("gap", st.gap);
  if (st.q) q.set("q", st.q);
  const str = q.toString().replace(/%3A/gi, ":").replace(/%2C/gi, ",");
  history.replaceState(null, "", str ? "#" + str : location.pathname + location.search);
}

export function filterPosts(model, st, { ignorePeriod = false } = {}) {
  const f = st.from ? day(st.from) : -Infinity;
  const t = st.to ? day(st.to) : Infinity;
  return model.posts.filter((p) =>
    p.products.some((x) => st.products.has(x)) && st.platforms.has(p.platform) && st.types.has(p.type) && (ignorePeriod || (p.d >= f && p.d <= t)));
}

// 검색: 게시물 제목·태그·인플루언서·핸들·제품 이름
export function searchIds(model, q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return null;
  const hit = new Set();
  const has = (...xs) => xs.some((x) => x && String(x).toLowerCase().includes(needle));
  for (const p of model.posts) if (has(p.title, p.stem, p.handle, p.influencer, p.inf?.displayName, ...p.tags, TYPE_KO[p.type], FORMAT_KO[p.format])) hit.add(p.id);
  for (const i of model.influencers) if (has(i.slug, i.displayName, i.handles?.blog, i.handles?.insta)) hit.add(i.id);
  for (const p of model.products) if (has(p.name, p.brand, p.slug)) hit.add(p.id);
  return hit;
}

// 이웃: 가리키거나 고른 노드와 바로 이어진 노드
export function neighbors(model, id) {
  const n = model.all.get(id);
  const out = new Set([id]);
  if (!n) return out;
  if (n.kind === "post") { out.add(n.inf.id); n.products.forEach((x) => out.add("product:" + x)); if (n.pair) out.add(n.pair); }
  if (n.kind === "influencer") n.posts.forEach((p) => { out.add(p.id); p.products.forEach((x) => out.add("product:" + x)); });
  if (n.kind === "product") n.posts.forEach((p) => { out.add(p.id); out.add(p.inf.id); });
  return out;
}

/* ---------- 테마 ---------- */
const THEME_KEY = "vp-graph-theme";
export function initTheme(btn) {
  const root = document.documentElement;
  const preset = root.getAttribute("data-theme"); // 스크린샷 도구가 먼저 넣은 값은 그대로 둔다
  let mode = preset || localStorage.getItem(THEME_KEY) || "system";
  const label = { system: "시스템", light: "라이트", dark: "다크" };
  const icon = { system: "i-monitor", light: "i-sun", dark: "i-moon" };
  const apply = () => {
    if (mode === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", mode);
    btn.replaceChildren(h("span", { class: "icon " + icon[mode], "aria-hidden": "true" }), h("span", { text: "테마 " + label[mode] }));
    btn.setAttribute("aria-label", `테마: ${label[mode]}. 눌러서 바꾸기`);
  };
  btn.addEventListener("click", () => {
    mode = { system: "light", light: "dark", dark: "system" }[mode];
    localStorage.setItem(THEME_KEY, mode);
    apply();
  });
  apply();
}

/* ---------- 알림(스크린 리더) ---------- */
export function announce(msg) {
  const el = $("#live");
  if (el) { el.textContent = ""; requestAnimationFrame(() => { el.textContent = msg; }); }
}

/* ---------- 도구 줄 ---------- */
// opts.extra: 페이지별 추가 조작(정렬, 빈 기간 접기)을 tool-end 앞에 넣는 함수
export function buildToolbar(root, model, st, onChange, opts = {}) {
  const prodCount = (slug) => model.posts.filter((p) => p.products.includes(slug)).length;
  const search = h("input", { type: "search", id: "q", placeholder: "인플루언서, 요리, 태그, 제품", autocomplete: "off", value: st.q, "aria-describedby": "q-count" });
  const count = h("span", { class: "search-count", id: "q-count", "aria-live": "polite" });
  search.addEventListener("input", () => { st.q = search.value; onChange("search"); });
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); onChange("search-enter"); }
    if (e.key === "Escape") { search.value = ""; st.q = ""; onChange("search"); }
  });

  const filtersId = "filters";
  const ftoggle = h("button", { class: "btn filter-toggle", type: "button", "aria-expanded": "false", "aria-controls": filtersId },
    h("span", { class: "icon i-filter", "aria-hidden": "true" }), h("span", { text: "필터" }));

  const chk = (group, value, text, n, swClass) => {
    const input = h("input", { type: "checkbox", value, checked: st[group].has(value) || null, disabled: n === 0 || null });
    input.addEventListener("change", () => {
      if (input.checked) st[group].add(value); else st[group].delete(value);
      onChange("filter");
    });
    return h("label", { class: "chk" }, input, swClass !== undefined ? h("span", { class: "sw " + (swClass || ""), "data-sw": group }) : null, h("span", { text }), h("span", { class: "n", text: `${n}건` }));
  };
  const fProd = h("fieldset", {}, h("legend", { text: "제품" }),
    model.products.filter((p) => p.posts.length).map((p) => chk("products", p.slug, p.name, prodCount(p.slug), productClass(p.slug))));
  const fPlat = h("fieldset", {}, h("legend", { text: "플랫폼" }),
    ["blog", "insta"].map((k) => chk("platforms", k, PLATFORM_KO[k], model.posts.filter((p) => p.platform === k).length)));
  const fType = h("fieldset", {}, h("legend", { text: "유형" }),
    model.typesPresent.map((k) => chk("types", k, TYPE_KO[k], model.posts.filter((p) => p.type === k).length, "c-" + k)));
  const period = h("select", { class: "sel", id: "period", "aria-label": "기간" });
  const fillPeriod = () => {
    const opts2 = [h("option", { value: "all", text: "전체 기간" })];
    for (const c of model.clusters) opts2.push(h("option", { value: c.key, text: `${c.label}: ${c.range}, ${c.n}건` }));
    const match = model.clusters.find((c) => c.from === st.from && c.to === st.to);
    if (st.from || st.to) if (!match) opts2.push(h("option", { value: "custom", text: `${st.from || "처음"} ~ ${st.to || "끝"}` }));
    period.replaceChildren(...opts2);
    period.value = !st.from && !st.to ? "all" : match ? match.key : "custom";
  };
  period.addEventListener("change", () => {
    const c = model.clusters.find((x) => x.key === period.value);
    if (period.value === "all") { st.from = null; st.to = null; }
    else if (c) { st.from = c.from; st.to = c.to; }
    onChange("period");
  });
  const fPer = h("fieldset", {}, h("legend", { text: "기간" }), period);
  const filters = h("div", { class: "filters", id: filtersId, "data-open": "false" }, fProd, fPlat, fType, fPer);
  ftoggle.addEventListener("click", () => {
    const open = filters.dataset.open !== "true";
    filters.dataset.open = String(open);
    ftoggle.setAttribute("aria-expanded", String(open));
  });

  const seg = (name, label, items) => {
    const wrap = h("div", { class: "seg", role: "group", "aria-label": label });
    for (const [v, t] of items) {
      const b = h("button", { type: "button", "aria-pressed": String(st[name] === v), text: t });
      b.addEventListener("click", () => { st[name] = v; [...wrap.children].forEach((x) => x.setAttribute("aria-pressed", String(x === b))); onChange(name); });
      wrap.append(b);
    }
    return wrap;
  };
  const colorSeg = h("div", { class: "tool-row" }, h("span", { class: "lbl", id: "color-l", text: "색" }), seg("color", "색 기준", [["product", "제품"], ["type", "유형"]]));
  const viewSeg = seg("view", "보기", [["chart", "그림"], ["list", "목록"]]);
  const end = h("div", { class: "tool-end" }, colorSeg, viewSeg);

  root.replaceChildren(
    h("div", { class: "tool-row" }, h("div", { class: "search" }, h("span", { class: "icon i-search", "aria-hidden": "true" }), h("label", { class: "vh", for: "q", text: "검색" }), search), count, ftoggle, opts.extra ? opts.extra() : null, end),
    filters,
  );
  fillPeriod();

  return {
    setCount(text) { count.textContent = text; },
    refresh() {
      fillPeriod();
      // 색 기준에 따라 범례 겸 필터의 색 견본을 보이거나 숨긴다(색은 한 번에 하나만)
      root.querySelectorAll('[data-sw="products"]').forEach((el) => { el.hidden = st.color !== "product"; });
      root.querySelectorAll('[data-sw="types"]').forEach((el) => { el.hidden = st.color !== "type"; });
      for (const [group, fs] of [["products", fProd], ["platforms", fPlat], ["types", fType]])
        fs.querySelectorAll("input").forEach((i) => { i.checked = st[group].has(i.value); });
      search.value = st.q;
    },
    focusSearch() { search.focus(); },
  };
}

/* ---------- 상세 패널 ---------- */
export function createPanel(el, model, onSelect, onClose) {
  const mobile = () => matchMedia("(max-width: 40rem)").matches;
  const closeBtn = h("button", { class: "btn btn-quiet close", type: "button", "aria-label": "선택 풀기" }, h("span", { class: "icon i-x", "aria-hidden": "true" }));
  closeBtn.addEventListener("click", () => onClose());
  const relBtn = (n, right) => {
    const b = h("button", { type: "button" }, h("span", { text: n.kind === "post" ? `${n.date} ${FORMAT_KO[n.format]}` : n.kind === "influencer" ? n.slug : n.name }), h("span", { class: "r", text: right }));
    b.addEventListener("click", () => onSelect(n.id, { from: "panel" }));
    return h("li", {}, b);
  };
  const figure = (img, caption) => {
    if (!img) return null;
    const ratio = img.w && img.h ? `${img.w} / ${img.h}` : null;
    const im = h("img", { src: img.thumb ? THUMB + img.thumb : MEDIA + img.path, alt: caption.alt, loading: "lazy", width: img.w, height: img.h, style: ratio ? `aspect-ratio:${ratio}` : null });
    im.addEventListener("error", () => { im.replaceWith(h("p", { class: "hint", text: "이미지를 불러오지 못했습니다." })); });
    return h("figure", {}, im, h("figcaption", { text: caption.where }));
  };
  const ext = (href, text) => h("a", { href, target: "_blank", rel: "noopener" }, text, h("span", { class: "icon i-ext", "aria-hidden": "true" }), h("span", { class: "vh", text: "(새 창)" }));
  const wiki = (path) => h("a", { href: MEDIA + path }, "위키 문서 열기");

  function empty() {
    el.classList.remove("open");
    el.inert = mobile();
    closeBtn.hidden = true;
    el.replaceChildren(
      h("div", { class: "panel-head" }, h("div", {}, h("p", { class: "kind", text: "상세" }), h("h2", { text: "고른 항목 없음" })), closeBtn),
      h("div", { class: "panel-body" },
        h("p", { class: "hint", text: "그림에서 인플루언서, 게시물, 제품을 고르면 대표 이미지와 요약 첫 문장, 위키 문서 링크가 여기에 나옵니다." }),
        h("p", { class: "hint", text: "키보드: Tab으로 그림에 들어가 화살표로 옮기고 Enter로 고릅니다. Esc는 선택을 풉니다. /는 검색 칸으로 갑니다." })),
    );
  }

  function show(id, { focus = false } = {}) {
    const n = model.all.get(id);
    if (!n) return empty();
    closeBtn.hidden = false;
    el.inert = false;
    const body = h("div", { class: "panel-body" });
    let kind = "", title = "";
    if (n.kind === "post") {
      kind = `게시물, ${FORMAT_KO[n.format]}`;
      title = n.short;
      const where = n.image ? n.image.path.split("/").slice(-2).join("/") : "";
      body.append(
        figure(n.image, { alt: `${n.influencer}의 ${FORMAT_KO[n.format]} 대표 이미지`, where: `대표 이미지 ${where}` }),
        n.summary1 ? h("p", { class: "summary", text: n.summary1 }) : h("p", { class: "hint", text: "요약이 없습니다." }),
        h("dl", { class: "meta" },
          h("dt", { text: "원문 제목" }), h("dd", { text: n.title }),
          h("dt", { text: "인플루언서" }), h("dd", { text: `${n.influencer}${n.handle && n.handle !== n.influencer ? ` (계정 ${n.handle})` : ""}` }),
          h("dt", { text: "게시일" }), h("dd", { text: n.date }),
          h("dt", { text: "플랫폼" }), h("dd", { text: `${PLATFORM_KO[n.platform]}, ${FORMAT_KO[n.format]}` }),
          h("dt", { text: "제품" }), h("dd", { text: n.products.map((x) => model.prodBySlug.get(x)?.name || x).join(", ") }),
          h("dt", { text: "유형" }), h("dd", { text: TYPE_KO[n.type] }),
          h("dt", { text: n.platform === "blog" ? "공감" : "좋아요" }), h("dd", { text: `${num(n.likes)} (수집 ${n.collected || "날짜 없음"})` }),
          h("dt", { text: "포맷 안 순위" }), h("dd", { text: n.likeRank == null ? "값 없음" : `${FORMAT_KO[n.format]} ${n.fmtN}건 중 ${n.likeRank}위` }),
          h("dt", { text: "댓글" }), h("dd", { text: num(n.comments) }),
          h("dt", { text: "협찬 번호" }), h("dd", { text: n.campaign == null ? "값 없음" : String(n.campaign) }),
          h("dt", { text: "경로" }), h("dd", { text: n.route || "값 없음" }),
        ),
        h("div", { class: "links" }, wiki(n.wiki), n.url ? ext(n.url, "원문 열기") : null),
      );
      const rel = h("ul", { class: "rel" });
      if (n.pair) { const p = model.byId.get(n.pair); rel.append(relBtn(p, "짝 게시물")); }
      rel.append(relBtn(n.inf, "인플루언서"));
      n.products.forEach((x) => { const p = model.prodBySlug.get(x); if (p) rel.append(relBtn(p, "제품")); });
      body.append(h("h3", { text: "이어진 항목" }), rel);
    } else if (n.kind === "influencer") {
      kind = "인플루언서";
      title = n.slug;
      const nb = n.posts.filter((p) => p.platform === "blog").length;
      body.append(
        n.intro ? h("p", { class: "summary", text: truncate(n.intro.split(/(?<=다\.)\s/)[0], 160) }) : null,
        h("dl", { class: "meta" },
          h("dt", { text: "이름" }), h("dd", { text: n.displayName || "값 없음" }),
          h("dt", { text: "블로그" }), h("dd", { text: n.handles?.blog || "없음" }),
          h("dt", { text: "인스타" }), h("dd", { text: n.handles?.insta || "없음" }),
          h("dt", { text: "게시물" }), h("dd", { text: `${n.posts.length}건 (블로그 ${nb}, 인스타 ${n.posts.length - nb})` }),
        ),
        h("div", { class: "links" }, wiki(n.wiki)),
        h("h3", { text: "게시물" }),
        h("ul", { class: "rel" }, n.posts.map((p) => relBtn(p, `${p.platform === "blog" ? "공감" : "좋아요"} ${num(p.likes)}`))),
      );
    } else {
      kind = `제품, ${n.brand}`;
      title = n.name;
      body.append(
        figure(n.image, { alt: `${n.brand} ${n.name} 제품 사진`, where: n.image ? `회사 자료 ${n.image.path.split("/").pop()}` : "" }),
        h("dl", { class: "meta" },
          h("dt", { text: "분류" }), h("dd", { text: n.category || "값 없음" }),
          h("dt", { text: "협찬 게시물" }), h("dd", { text: `${n.posts.length}건` }),
        ),
        n.posts.length ? null : h("p", { class: "hint", text: "협찬 게시물이 없습니다. 위키 제품 페이지에는 회사 자료만 있습니다." }),
        h("div", { class: "links" }, wiki(n.wiki)),
        n.posts.length ? h("h3", { text: "게시물" }) : null,
        n.posts.length ? h("ul", { class: "rel" }, n.posts.map((p) => relBtn(p, p.influencer))) : null,
      );
    }
    el.replaceChildren(h("div", { class: "panel-head" }, h("div", {}, h("p", { class: "kind", text: kind }), h("h2", { text: title })), closeBtn), body);
    if (mobile()) { el.classList.add("open"); if (focus) closeBtn.focus({ preventScroll: true }); }
  }
  empty();
  return { show, empty };
}

/* ---------- 목록 판 ---------- */
export function renderList(el, model, posts, st, onSelect, caption) {
  const key = el.dataset.sort || "date";
  const dir = el.dataset.dir || "asc";
  const cols = [
    ["date", "게시일", (p) => p.d, false],
    ["inf", "인플루언서", (p) => p.influencer, false],
    ["fmt", "포맷", (p) => FORMAT_ORDER.indexOf(p.format), false],
    ["prod", "제품", (p) => p.products.join(","), false],
    ["type", "유형", (p) => TYPE_ORDER.indexOf(p.type), false],
    ["likes", "좋아요", (p) => p.likePct ?? -1, true],
    ["no", "협찬 번호", (p) => p.campaign ?? -1, true],
  ];
  const getter = cols.find((c) => c[0] === key)[2];
  const rows = [...posts].sort((a, b) => {
    const x = getter(a), y = getter(b);
    const c = typeof x === "string" ? x.localeCompare(y) : x - y;
    return (dir === "asc" ? c : -c) || a.d - b.d || a.stem.localeCompare(b.stem);
  });
  const thead = h("tr", {}, cols.map(([k, t, , r]) => {
    const b = h("button", { type: "button", text: t });
    b.addEventListener("click", () => { el.dataset.dir = key === k && dir === "asc" ? "desc" : "asc"; el.dataset.sort = k; renderList(el, model, posts, st, onSelect, caption); el.querySelector(`th[data-k="${k}"] button`)?.focus(); });
    return h("th", { scope: "col", class: r ? "r" : null, "data-k": k, "aria-sort": key === k ? (dir === "asc" ? "ascending" : "descending") : null }, b);
  }));
  const tbody = h("tbody", {}, rows.map((p) => {
    const b = h("button", { type: "button", class: "link-btn", text: p.date });
    b.addEventListener("click", () => onSelect(p.id, { from: "list" }));
    return h("tr", { class: st.node === p.id ? "is-sel" : null },
      h("td", { class: "first" }, b, " ", h("span", { text: truncate(p.short, 40) })),
      h("td", { "data-l": "인플루언서" }, p.influencer),
      h("td", { "data-l": "포맷" }, FORMAT_KO[p.format]),
      h("td", { "data-l": "제품" }, h("span", { class: "chips" }, p.products.map((x) => h("span", { class: "chip" }, h("span", { class: "sw " + productClass(x), "aria-hidden": "true" }), model.prodBySlug.get(x)?.name || x)))),
      h("td", { "data-l": "유형" }, TYPE_KO[p.type]),
      h("td", { class: "r", "data-l": p.platform === "blog" ? "공감" : "좋아요" }, num(p.likes)),
      h("td", { class: "r", "data-l": "협찬 번호" }, p.campaign == null ? "값 없음" : String(p.campaign)),
    );
  }));
  el.replaceChildren(h("table", {}, h("caption", { text: caption(rows.length) }), h("thead", {}, thead), tbody),
    h("p", { class: "legend" }, h("span", { class: "note", text: "좋아요 열은 같은 포맷 안 순위로 정렬합니다. 블로그 공감과 인스타 좋아요는 다른 지표입니다." })));
}

/* ---------- 말풍선 ---------- */
export function tipFor(wrap) {
  const tip = h("div", { class: "tip", role: "presentation" });
  wrap.append(tip);
  return {
    show(html, x, y) {
      tip.replaceChildren(...html);
      tip.classList.add("show");
      const w = wrap.clientWidth;
      const tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(w - tw, x + 12)) + "px";
      tip.style.top = Math.max(0, y - tip.offsetHeight - 10) + "px";
    },
    hide() { tip.classList.remove("show"); },
  };
}
export function postTip(model, p) {
  return [
    h("b", { text: `${p.influencer}, ${FORMAT_KO[p.format]}` }),
    h("div", { text: truncate(p.short, 44) }),
    h("dl", {},
      h("dt", { text: "게시일" }), h("dd", { text: p.date }),
      h("dt", { text: "제품" }), h("dd", { text: p.products.map((x) => model.prodBySlug.get(x)?.name).join(", ") }),
      h("dt", { text: "유형" }), h("dd", { text: TYPE_KO[p.type] }),
      h("dt", { text: p.platform === "blog" ? "공감" : "좋아요" }), h("dd", { text: num(p.likes) }),
    ),
  ];
}

/* ---------- 게시물 표식 ---------- */
// 블로그 채운 원, 캐러셀 테두리 원, 릴스 테두리 원 + 가운데 점. 여러 제품이면 반원씩 나눠 칠한다
export function postMark(p, cx, cy, r, colorClasses) {
  const g = s("g", {});
  const cls = colorClasses;
  if (cls.length === 2) {
    const [a, b] = cls;
    if (p.platform === "blog") {
      g.append(s("path", { class: "mk-fill " + a, d: `M${cx},${cy - r}A${r},${r} 0 0 0 ${cx},${cy + r}Z` }));
      g.append(s("path", { class: "mk-fill " + b, d: `M${cx},${cy - r}A${r},${r} 0 0 1 ${cx},${cy + r}Z` }));
    } else {
      g.append(s("circle", { class: "mk-ring c-none", cx, cy, r, style: "stroke:none" }));
      g.append(s("path", { class: "mk-ring " + a, d: `M${cx},${cy - r}A${r},${r} 0 0 0 ${cx},${cy + r}`, style: "fill:none" }));
      g.append(s("path", { class: "mk-ring " + b, d: `M${cx},${cy - r}A${r},${r} 0 0 1 ${cx},${cy + r}`, style: "fill:none" }));
      if (p.format === "reel") g.append(s("circle", { class: "mk-dot " + a, cx, cy, r: Math.max(1.6, r * 0.32) }));
    }
  } else {
    const c = cls[0] || "c-none";
    if (p.platform === "blog") g.append(s("circle", { class: "mk-fill " + c, cx, cy, r }));
    else {
      g.append(s("circle", { class: "mk-ring " + c, cx, cy, r }));
      if (p.format === "reel") g.append(s("circle", { class: "mk-dot " + c, cx, cy, r: Math.max(1.6, r * 0.32) }));
    }
  }
  return g;
}

// 모양 범례(SVG 조각)
export function shapeLegend() {
  const one = (fmt, text) => {
    const svg = s("svg", { width: 16, height: 16, viewBox: "-8 -8 16 16", "aria-hidden": "true" });
    svg.append(postMark({ platform: fmt === "blog-post" ? "blog" : "insta", format: fmt }, 0, 0, 5.5, ["c-none"]));
    return h("span", { class: "item" }, svg, text);
  };
  return [one("blog-post", "블로그 글"), one("carousel", "캐러셀"), one("reel", "릴스")];
}

/* ---------- 공통 페이지 뼈대 연결 ---------- */
// 각 페이지가 render(changes)를 넘긴다. 상태 변경 → 주소 기록 → 그리기
export async function boot({ render, toolbarExtra, captionFor, title }) {
  const model = await loadModel();
  const st = readHash(model, defaultState(model));
  const panelEl = $("#panel");
  const listEl = $("#list");
  const stage = $("#stage");
  let toolbar;
  const ctx = { model, st };

  const select = (id, { from = "chart", focus = false } = {}) => {
    st.node = id;
    writeHash(model, st);
    if (id) panel.show(id, { focus: focus || from !== "chart" }); else panel.empty();
    ctx.rerender("select", { from });
    if (id) { const n = model.all.get(id); announce(`${n.kind === "post" ? "게시물" : n.kind === "influencer" ? "인플루언서" : "제품"} ${n.kind === "post" ? n.short : n.slug || n.name} 선택됨`); }
  };
  const panel = createPanel(panelEl, model, (id, o) => select(id, o), () => { select(null); ctx.focusChart?.(); });
  ctx.select = select;

  ctx.rerender = (why, info) => {
    const posts = filterPosts(model, st);
    const hits = searchIds(model, st.q);
    if (toolbar) {
      toolbar.refresh();
      toolbar.setCount(hits ? `${[...hits].filter((id) => !id.startsWith("post:") || posts.some((p) => p.id === id)).length}건 일치` : "");
    }
    stage.hidden = st.view !== "chart";
    listEl.hidden = st.view !== "list";
    if (st.view === "list") renderList(listEl, model, posts, st, (id, o) => select(id, o), captionFor(posts.length));
    else render(ctx, posts, hits, why, info);
  };

  toolbar = buildToolbar($("#toolbar"), model, st, (why) => {
    if (why === "search-enter") {
      const hits = searchIds(model, st.q);
      const first = hits && ctx.firstHit ? ctx.firstHit(hits) : null;
      if (first) select(first, { from: "search", focus: true });
      return;
    }
    if (st.node && why !== "search") {
      // 필터로 고른 게시물이 사라지면 선택을 푼다
      const vis = filterPosts(model, st);
      const n = model.all.get(st.node);
      if (n?.kind === "post" && !vis.includes(n)) { st.node = null; panel.empty(); }
    }
    writeHash(model, st);
    ctx.rerender(why);
  }, { extra: toolbarExtra ? () => toolbarExtra(ctx) : null });
  ctx.toolbar = toolbar;

  initTheme($("#theme"));
  $("#basis").replaceChildren(
    h("p", { text: `데이터 스냅샷 ${model.basis.generated_at.slice(0, 10)} 생성, 최신 게시일 ${model.basis.latest_published_at}, 최근 수집일 ${model.basis.latest_collected_at}. 원천은 wiki/와 raw/의 meta.json입니다.` }),
    h("p", { text: `좋아요는 수집 시점 값이고 게시물마다 경과일이 달라 같은 포맷 안에서만 비교합니다(wiki/overviews/performance.md 기준과 한계). 조회수는 57건 모두 값이 없어 쓰지 않습니다.` }),
  );

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/input|select|textarea/i.test(document.activeElement?.tagName || "")) { e.preventDefault(); toolbar.focusSearch(); }
    if (e.key === "Escape" && st.node && !/input/i.test(document.activeElement?.tagName || "")) { select(null); ctx.focusChart?.(); }
  });
  window.addEventListener("hashchange", () => { readHash(model, Object.assign(st, defaultState(model))); if (st.node) panel.show(st.node); else panel.empty(); ctx.rerender("hash"); });
  let rt = 0;
  let lastW = innerWidth;
  window.addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rt); rt = setTimeout(() => ctx.rerender("resize"), 120); });

  if (st.node) panel.show(st.node);
  ctx.rerender("init");
  // 고른 항목으로 스크롤. 모바일은 바닥 시트에 가리지 않게 위쪽 1/4에 둔다
  const target = st.node && document.querySelector(`[data-node="${CSS.escape(st.node)}"]`);
  if (target && st.view === "chart") {
    const r = target.getBoundingClientRect();
    const want = matchMedia("(max-width: 40rem)").matches ? innerHeight * 0.18 : innerHeight * 0.45;
    window.scrollTo(0, Math.max(0, scrollY + r.top - want));
  }
  document.title = title;
  return ctx;
}
