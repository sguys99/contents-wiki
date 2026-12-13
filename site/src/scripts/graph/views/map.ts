// 지도 보기 (04 6.1 "지도", 4.2, 5, 10, 11, 13, 17절. 시안 graph-v2/v1 ink.js). SVG 잉크 지도, 사이트 테마를 따른다.
// 배치는 빌드 값(layout.map: 관계 지도·갈래 펼침·주제 낱말·줄기 조절점). 375 덩굴과 의미 확대만 브라우저가 계산한다.
// 노드 크기는 √k로만, 이름표는 늘 화면 글자 크기(이름표 묶음에 1/k 배율). 데이터 글자는 모델에서만(14절).
// CSS(graph-map.css)는 main.ts가 이 보기를 열 때 붙인다(8-7)
import type { MountView, Motion } from "../view-api.ts";
import type { InfluencerNode, PostNode, ProductNode, TagNode, XY } from "../../../lib/graph/types.ts";
import { MAP, jointId } from "../../../lib/graph/consts.ts";
import { placeTopicLabels, type PxBox, type TopicItem } from "../../../lib/graph/tool-geom.ts";
import { basisSample, bundleControl } from "../../../lib/graph/curves.ts";
import { FORMAT_SHORT, familyName, likeShare, postsOf, productName, related } from "../../../lib/graph/model.ts";
import { withJosa } from "../../../lib/josa.ts";
import { Camera, NodeButtons, bindPointer, clamp, easeIO, esc, frameLoop, lerp, narrowNow, textW, type Bounds } from "./kit.ts";

const NS = "http://www.w3.org/2000/svg";
const el = (tag: string, attrs: Record<string, string | number> = {}, parent?: Element) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent?.append(e);
  return e;
};
type Lay = "map" | "focus" | "topic" | "vine";
interface Strand {
  id: string;
  post: string;
  product: string;
  fam: string;
  tone: string;
  off: number;
  path: SVGPathElement;
  beta: number;
}
interface Rec {
  id: string;
  sel: string;
  kind: "product" | "joint" | "post" | "tag";
  g: SVGGElement;
  nb: SVGGElement;
  lb: SVGGElement;
  r: number;
  fam?: string;
}

/** 꺾은선을 법선으로 off만큼, 양 끝은 한 점으로 모이게 줄여서 옮긴다(두 색 띠) */
function ribbon(pts: XY[], off: number): string {
  let d = "";
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const w = off * Math.min(1, i / 6, (pts.length - 1 - i) / 4);
    d += `${i ? "L" : "M"}${(pts[i][0] + nx * w).toFixed(1)},${(pts[i][1] + ny * w).toFixed(1)}`;
  }
  return d;
}

export const mount: MountView = (ctx) => {
  const m = ctx.model;
  const LM = m.data.layout.map as typeof m.data.layout.map & {
    ctl: Record<string, { trunk: XY; conf?: XY }>;
    focusCtl: Record<string, { trunk: XY; conf?: XY }>;
    topicFont: Record<string, number>;
  };
  const stage = ctx.stage;
  stage.classList.add("gmapv");
  const fams = [...m.families].sort((a, b) => a.side - b.side);
  const famOf = new Map<string, string>();
  for (const f of m.families) for (const p of f.posts) famOf.set(p, f.key);
  const bySlug = new Map(m.products.map((p) => [p.slug, p]));
  const empty = m.products.filter((p) => !p.family);
  const topPerFormat = new Set<string>();
  for (const fmt of Object.keys(m.data.format_max)) {
    const best = m.posts.filter((p) => p.format === fmt && p.likes != null).sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0))[0];
    if (best) topPerFormat.add(best.id);
  }
  const postR = (p: PostNode) => 2.6 + 8.6 * Math.sqrt(likeShare(m, p));

  // ---------- DOM
  // 판 그림은 낭독에서 뺀다: 노드는 판 위 단추 목록(kit NodeButtons)이 이름과 함께 맡는다. 그림 글자가 단추 이름과 겹쳐 읽히던 것(8-5)
  const svg = el("svg", { class: "gmap", "aria-hidden": "true" }) as SVGSVGElement;
  const lede = document.createElement("div");
  lede.className = "gmap__lede";
  const key = document.createElement("div");
  key.className = "gmap__key";
  const pick = document.createElement("div");
  pick.className = "gmap__pick";
  const tlist = document.createElement("div");
  tlist.className = "gmap__tlist";
  tlist.hidden = true;
  stage.append(svg, lede, pick, key, tlist);
  const defs = el("defs", {}, svg);
  const world = el("g", { class: "gmap__world" }, svg) as SVGGElement;
  const gExtra = el("g", { class: "extra" }, world);
  const gStrand = el("g", { class: "strands" }, world);
  const gTag = el("g", { class: "tstrands" }, world);
  const gLedger = el("g", { class: "ledger" }, world);
  const gNode = el("g", { class: "nodes" }, world);
  const gAnnot = el("g", { class: "annot" }, world);
  const R = new Map<string, Rec>();
  const strands: Strand[] = [];

  for (const p of m.posts) {
    const fam = famOf.get(p.id)!;
    const fp = m.family.get(fam)!.products.map((id) => m.node.get(id) as ProductNode).filter((x) => p.products.includes(x.slug));
    fp.forEach((prod, i) => {
      const path = el("path", { class: `strand t-${prod.tone}`, "data-post": p.id }, gStrand) as SVGPathElement;
      path.style.stroke = `var(--data-${prod.tone})`;
      strands.push({ id: `${p.id}>${prod.id}`, post: p.id, product: prod.id, fam, tone: prod.tone!, off: fp.length > 1 ? (i ? 1.15 : -1.15) : 0, path, beta: MAP.beta });
    });
  }
  // 회사·줄기
  el("line", { class: "spine", x1: 0, y1: -290, x2: 0, y2: 432 }, gExtra);
  const co = el("g", { class: "company", transform: "translate(0,-318)" }, gExtra);
  const coLb = el("g", { class: "lb" }, co);
  for (const c of m.company) el("text", { class: "t-company", "text-anchor": "middle" }, coLb).textContent = c.name;
  el("text", { class: "t-small lo-hide", "text-anchor": "middle", y: 18 }, coLb).textContent = `수입 제품 ${m.products.length}종`;
  const ferries = m.people.filter((p) => p.bridge).map((p) => {
    const path = el("path", { class: "ferry", "data-inf": p.id }, gExtra) as SVGPathElement;
    return { id: p.id, path };
  });
  const mkNode = (id: string, sel: string, kind: Rec["kind"], cls: string, r: number, fam?: string) => {
    const g = el("g", { class: `node ${cls}`, "data-id": id, "data-sel": sel }, gNode) as SVGGElement;
    const nb = el("g", { class: "nb" }, g) as SVGGElement;
    const lb = el("g", { class: "lb" }, g) as SVGGElement;
    const rec: Rec = { id, sel, kind, g, nb, lb, r, fam };
    R.set(id, rec);
    return rec;
  };
  // 제품
  for (const p of m.products) {
    const big = !!p.family;
    const w = big ? 56 : 36;
    const h = big ? 70 : 46;
    const rec = mkNode(p.id, p.id, "product", `prod${big ? "" : " is-empty"}`, h / 2, p.family ?? undefined);
    const cp = el("clipPath", { id: `gm-clip-${p.slug}` }, defs);
    el("rect", { x: -w / 2, y: -h / 2, width: w, height: h }, cp);
    el("rect", { class: "ring", x: -w / 2 - 5, y: -h / 2 - 5, width: w + 10, height: h + 10 }, rec.nb);
    el("rect", { class: "well", x: -w / 2, y: -h / 2, width: w, height: h }, rec.nb);
    if (p.image) el("image", { href: ctx.media(p.image.m, "480.webp"), x: -w / 2, y: -h / 2, width: w, height: h, preserveAspectRatio: "xMidYMin meet", "clip-path": `url(#gm-clip-${p.slug})` }, rec.nb);
    el("rect", { class: "frame", x: -w / 2, y: -h / 2, width: w, height: h }, rec.nb);
    if (big) {
      const bar = el("line", { class: "mark", x1: -w / 2, x2: w / 2, y1: h / 2 + 3, y2: h / 2 + 3 }, rec.nb);
      (bar as SVGElement).style.stroke = `var(--data-${p.tone})`;
      el("text", { class: "t-prod", "text-anchor": "middle", "data-dy": h / 2 + 24 }, rec.lb).textContent = productName(p);
      el("text", { class: "t-small lo-hide", "text-anchor": "middle", "data-dy": h / 2 + 42 }, rec.lb).textContent = `${p.brand} ${p.count}건`;
    }
  }
  const emptyCap = el("g", { class: "balsamic" }, gExtra);
  if (empty.length) {
    const cat = [...new Set(empty.map((p) => p.category).filter(Boolean))].join(", ");
    el("text", { class: "t-small", "text-anchor": "middle", y: 0 }, el("g", { class: "lb" }, emptyCap)).textContent = `${cat} ${empty.length}종`;
    el("text", { class: "t-small lo-hide", "text-anchor": "middle", y: 17 }, emptyCap.firstChild as Element).textContent = "아직 게시물 없음";
  }
  // 가지점(사람 × 갈래)
  for (const f of fams) {
    for (const pid of f.people) {
      const p = m.node.get(pid) as InfluencerNode;
      const rec = mkNode(jointId(pid, f.key), pid, "joint", `joint${p.bridge ? " is-shared" : ""}`, 4, f.key);
      el("circle", { class: "ring", r: 7 }, rec.nb);
      el("circle", { class: "hit", r: 9 }, rec.nb);
      el("circle", { class: "knot", r: p.bridge ? 3.4 : 2.6 }, rec.nb);
      if (p.bridge) el("circle", { class: "knot-o", r: 5.6 }, rec.nb);
      el("text", { class: "t-inf" }, rec.lb).textContent = p.name;
    }
  }
  // 게시물 잎: 블로그 채운 점, 캐러셀 고리, 릴스 고리 + 가운데 점. 갈래 제품이 둘이면 반반
  for (const p of m.posts) {
    const fam = famOf.get(p.id)!;
    const r = postR(p);
    const rec = mkNode(p.id, p.id, "post", `leaf f-${p.format}`, r, fam);
    el("circle", { class: "ring", r: r + 4 }, rec.nb);
    el("circle", { class: "hit", r: Math.max(12, r + 3) }, rec.nb);
    const filled = p.format === "blog-post";
    const tones = p.products.map((s) => bySlug.get(s)?.tone).filter(Boolean) as string[];
    const rr = filled ? r : r - 0.75;
    if (tones.length <= 1) {
      const c = el("circle", { class: `dot ${filled ? "fill" : "hollow"}`, r: rr }, rec.nb) as SVGElement;
      c.style.setProperty("--c", `var(--data-${tones[0]})`);
    } else
      tones.slice(0, 2).forEach((t, i) => {
        const d = el("path", { class: `dot ${filled ? "fill" : "hollow"}`, d: `M0,${-rr}A${rr},${rr} 0 0 ${i} 0,${rr}${filled ? "Z" : ""}` }, rec.nb) as SVGElement;
        d.style.setProperty("--c", `var(--data-${t})`);
      });
    if (p.format === "reel") el("circle", { class: "pip", r: 1.6 }, rec.nb);
    const t = el("text", { class: "t-post" }, rec.lb);
    t.textContent = p.name;
    if (topPerFormat.has(p.id)) el("tspan", { class: "t-likes" }, t).textContent = `  좋아요 ${p.likes}, ${FORMAT_SHORT[p.format] ?? p.format} 중 최다`;
    el("text", { class: "t-meta" }, rec.lb).textContent = `${p.date.slice(0, 10)}, ${FORMAT_SHORT[p.format] ?? p.format}${p.likes != null ? `, 좋아요 ${p.likes}` : ""}`;
  }
  // 주제 낱말. 이름표 글자는 달 때만 만든다(syncTagLabels). 이름을 숨긴 주제는 점과 가리킴 원만 둔다(8-6 후속)
  for (const t of m.tags) {
    const rec = mkNode(t.id, t.id, "tag", `tag${t.avoid ? " is-avoid" : ""}`, 6);
    el("circle", { class: "tdot", r: 4 }, rec.nb);
    // 가리킴 원: 노드 크기 배율(1/√k) 뒤 화면 지름 24px 이상(맞춤 배율 0.4 기준)
    el("circle", { class: "hit", r: 20 }, rec.nb);
  }
  const tagLabel = (rec: Rec, on: boolean) => {
    if (on === rec.lb.hasChildNodes()) return;
    if (!on) return rec.lb.replaceChildren();
    const t = m.node.get(rec.id) as TagNode;
    const fs = LM.topicFont[t.id] ?? 14;
    const tx = el("text", { class: "t-tag", "text-anchor": "middle", dy: "0.35em" }, rec.lb) as SVGElement;
    tx.style.fontSize = `${fs}px`;
    tx.textContent = t.name;
    if (t.avoid) {
      const tw = Array.from(t.name).length * fs * 0.98;
      el("path", { class: "avoid-mark", d: "M0,-5L5,0L0,5L-5,0Z", transform: `translate(${(-tw / 2 - 10).toFixed(1)},0)` }, rec.lb);
      el("text", { class: "t-avoid", "text-anchor": "middle", dy: "2.1em" }, rec.lb).textContent = "회사 피할 표현";
    }
  };
  const tagRecs = m.tags.map((t) => R.get(t.id)!);
  // 주석
  const notes: Array<{ g: Element; for: Lay }> = [];
  /** 주제 모드 축 안내 글자: 아래 둘(왼쪽·오른쪽), 위 하나. 단 이름표 바깥으로 민다(fitTags, 8-6 후속) */
  const axisLb: SVGGElement[] = [];
  {
    const a = el("g", { class: "note" }, gAnnot);
    for (const f of fams) {
      if (f.products.length < 2) continue;
      const together = f.posts.every((id) => (m.node.get(id) as PostNode).products.length === f.products.length);
      if (!together) continue;
      const y = Math.max(...f.products.map((id) => LM.pos[id]?.[1] ?? 0)) + 134;
      const lb = el("g", { class: "lb", "data-x": 0, "data-y": y }, a);
      const names = f.products.map((id) => productName(m.node.get(id) as ProductNode));
      const last = names.at(-1)!;
      const head = names.length === 2 ? withJosa(names[0], "과/와") + " " + last : names.join("·");
      el("text", { class: "t-note lo-hide", "text-anchor": "middle" }, lb).textContent = `${withJosa(head, "은/는")} ${f.posts.length}건 모두`;
      el("text", { class: "t-note lo-hide", "text-anchor": "middle", y: 20 }, lb).textContent = "한 게시물에 함께 나옵니다";
    }
    if (ferries.length) {
      const lb = el("g", { class: "lb", "data-x": 0, "data-y": 556 }, a);
      el("text", { class: "t-note", "text-anchor": "middle" }, lb).textContent = `${ferries.length}명은 두 제품을 모두 다뤘습니다`;
    }
    notes.push({ g: a, for: "map" });
    const c = el("g", { class: "note" }, gAnnot);
    el("line", { class: "axis", x1: 0, y1: -450, x2: 0, y2: 446 }, c);
    const left = fams.find((f) => f.side < 0);
    const right = fams.find((f) => f.side > 0);
    const l1 = el("g", { class: "lb", "data-x": -14, "data-y": 476 }, c) as SVGGElement;
    if (left) el("text", { class: "t-note", "text-anchor": "end" }, l1).textContent = `← ${familyName(m, left.key)} 게시물에 많이`;
    const l2 = el("g", { class: "lb", "data-x": 14, "data-y": 476 }, c) as SVGGElement;
    if (right) el("text", { class: "t-note" }, l2).textContent = `${familyName(m, right.key)} 게시물에 많이 →`;
    const l3 = el("g", { class: "lb", "data-x": 0, "data-y": -470 }, c) as SVGGElement;
    el("text", { class: "t-note", "text-anchor": "middle" }, l3).textContent = "위로 갈수록 많이 붙은 주제";
    axisLb.push(l1, l2, l3);
    notes.push({ g: c, for: "topic" });
  }

  // ---------- 상태
  const cam = new Camera();
  let W = 0;
  let H = 0;
  let st = ctx.getState();
  let motion: Motion = ctx.motion;
  let lay: Lay = "map";
  let vineFam: string = fams[0]?.key ?? "";
  let pos = new Map<string, XY>();
  let ctl: Record<string, { trunk: XY; conf?: XY }> = LM.ctl;
  let hover: string | null = null;
  let lo = false;
  let tween = 0;
  let vineH = 0;

  // ---------- 주제 이름표 고르기(8-6 후속, 04 5절)
  // 낱말 자리는 빌드 때 배율 0.74로 겹침을 풀어 고정했는데 실제 맞춤 배율은 0.45~0.55라 화면 크기 글자가 붙는다.
  // 도구 보기 주제 원판(8-6)과 같은 원리: 지금 배율의 낱말 띠 넓이 예산만큼 피할 표현 → 건수 많은 순으로 싣되,
  // 이미 단 이름표와 붙으면 가까운 자리로 옮겨 보고 자리가 없으면 뺀다(tool-geom placeTopicLabels). 나머지는 빌드 자리에
  // 점으로 두고 글자 요소를 DOM에서 뺀다. 가리키거나 초점을 주거나 고르면 이름을 단다.
  let tagFit = new Set<string>();
  let tagFitK = 0;
  const tagOrder = [...m.tags].sort((a, b) => Number(!!b.avoid) - Number(!!a.avoid) || b.count - a.count || a.name.localeCompare(b.name, "ko"));
  const fonts = () => {
    const cs = getComputedStyle(svg);
    return { d: cs.getPropertyValue("--font-display").trim() || "serif", b: cs.getPropertyValue("--font-body").trim() || "sans-serif" };
  };
  const syncTagLabels = () => {
    const topic = lay === "topic";
    for (const r of tagRecs) {
      const on = topic && (tagFit.has(r.id) || r.id === hover || r.id === st.node || r.g.classList.contains("is-kf"));
      // 이름을 다는 낱말은 노드 묶음 맨 뒤로 옮겨 다른 낱말의 점 위에 그린다
      if (on && !r.lb.hasChildNodes()) gNode.append(r.g);
      tagLabel(r, on);
      r.g.classList.toggle("is-dot", !on);
    }
    const row = key.querySelector<HTMLElement>("[data-tdot]");
    if (row) {
      const n = m.tags.length - tagFit.size;
      row.style.visibility = topic && tagFit.size && n > 0 ? "" : "hidden";
      row.lastChild!.textContent = `이름을 숨긴 주제 ${n}개, 가리키면 보입니다`;
    }
  };
  /** 주제 모드 낱말 자리(판 좌표). 실은 낱말은 다시 푼 자리, 나머지는 빌드 자리 */
  let topicAt = new Map<string, XY>(Object.entries(LM.topic));
  const fitTags = (k: number) => {
    if (lay !== "topic" || narrowNow()) {
      if (tagFit.size) {
        tagFit = new Set();
        tagFitK = 0;
      }
      syncTagLabels();
      return false;
    }
    if (tagFitK && Math.abs(k - tagFitK) / k < 0.01) {
      syncTagLabels();
      return false;
    }
    tagFitK = k;
    const f = fonts();
    // 낱말 띠(화면 px): 가로는 가지점 열(x ±392) 12px 안, 세로는 빌드 가운데 제한(y -420~430)에서 위아래 30px
    const rect = { x0: -392 * k + 12, x1: 392 * k - 12, y0: -420 * k - 30, y1: 430 * k + 30 };
    const items: Array<TopicItem & { dy: number }> = tagOrder.map((t) => {
      const [x, y] = LM.topic[t.id] ?? [0, 0];
      const fs = LM.topicFont[t.id] ?? 14;
      // 글자 폭은 엔진마다 조금 다르다(Firefox가 넓음). 6% 여유 + 4px. 높이는 글자 줄 상자(1.4em)
      let w = textW(t.name, `400 ${fs}px ${f.d}`) * 1.06 + 4;
      let h = fs * 1.4;
      let dy = 0;
      if (t.avoid) {
        // 앞 마름모(글자 왼쪽 10px)와 아래 "회사 피할 표현"(기준선 2.1em × 13px)
        w = Math.max(w + 32, textW("회사 피할 표현", `500 13px ${f.b}`) * 1.06 + 4);
        const bottom = 27.3 + 5;
        dy = (bottom - fs * 0.7) / 2;
        h = fs * 0.7 + bottom;
      }
      return { id: t.id, x: x * k, y: y * k + dy, w, h, dy, must: !!t.avoid };
    });
    const at = placeTopicLabels(items, rect);
    tagFit = new Set(at.keys());
    topicAt = new Map<string, XY>(Object.entries(LM.topic));
    const picked: PxBox[] = [];
    for (const b of items) {
      const p = at.get(b.id);
      if (!p) continue;
      topicAt.set(b.id, [p[0] / k, (p[1] - b.dy) / k]);
      picked.push({ id: b.id, x0: p[0] - b.w / 2, x1: p[0] + b.w / 2, y0: p[1] - b.h / 2, y1: p[1] + b.h / 2 });
    }
    // 단 이름표 밑에 깔리는 점(숨긴 낱말의 빌드 자리)은 감춘다. 그 낱말은 키보드·찾기·목록으로 닿는다
    for (const r of tagRecs) {
      const [x, y] = LM.topic[r.id] ?? [0, 0];
      const under = !tagFit.has(r.id) && picked.some((b) => x * k > b.x0 - 4 && x * k < b.x1 + 4 && y * k > b.y0 - 4 && y * k < b.y1 + 4);
      r.g.classList.toggle("is-under", under);
    }
    // 축 안내(위 "위로 갈수록…", 아래 갈래 둘)는 실은 이름표 바깥으로 민다(빌드 자리 -470·476에서 더 바깥으로만).
    // 1024에서 "회사 피할 표현"이 아래 안내와 붙던 것
    const top = Math.min(...picked.map((b) => b.y0));
    const bot = Math.max(...picked.map((b) => b.y1));
    axisLb.forEach((g, i) => {
      // 안내 글자 14px: 기준선 위 13px, 아래 5px. 이름표와 8px 띄움
      g.dataset.y = (i < 2 ? Math.max(476, (bot + 8 + 13) / k) : Math.min(-470, (top - 8 - 5) / k)).toFixed(1);
    });
    syncTagLabels();
    return true;
  };
  /**
   * 지도에서 사람 이름(가지점 오른쪽·왼쪽, 가운데 쪽으로 뻗음)이 가운데 제품 사진·이름에 닿으면 닿지 않는 만큼 줄임표로 줄인다
   * (8-6 후속). 768 지도에서 "4DROPS"와 긴 이름 2명이, iPad 820에서 회사 이름과 1명이 겹치던 것. 온 이름은 노드 단추 이름·상세 패널에 있다.
   */
  const clipPeople = (k: number) => {
    const sq = Math.sqrt(k);
    const f = fonts();
    const font = `500 13px ${f.b}`;
    const prods =
      lay === "map"
        ? m.products
            .filter((p) => p.family && pos.has(p.id))
            .map((p) => {
              const [x, y] = pos.get(p.id)!;
              const half = Math.max(textW(productName(p), `500 18px ${f.d}`) / 2, 33 * sq);
              return { x0: x * k - half, x1: x * k + half, y0: y * k - 40 * sq, y1: y * k + (lo ? 59 : 77) * sq + 6 };
            })
        : [];
    // 회사 이름(줄기 위 y -318, 글자 16px, 아래 "수입 제품 N종"은 의미 확대에서 숨김). iPad 820 지도에서 오른쪽 긴 이름과 닿던 것
    if (prods.length)
      for (const c of m.company) {
        const half = textW(c.name, `500 16px ${f.d}`) / 2 + 2;
        prods.push({ x0: -half, x1: half, y0: -318 * k - 15, y1: -318 * k + (lo ? 5 : 23) });
      }
    for (const r of R.values()) {
      if (r.kind !== "joint") continue;
      const t = r.lb.firstChild as SVGTextElement;
      const full = (m.node.get(r.sel) as InfluencerNode).name;
      let s = full;
      const p = pos.get(r.id);
      if (prods.length && p && !r.g.classList.contains("off")) {
        const X = p[0] * k;
        const Y = p[1] * k;
        const right = r.lb.dataset.side === "jr";
        let lim = Infinity;
        // 이름 글자 줄: 기준선 y - 6, 위 13px·아래 4px
        for (const b of prods) if (Y - 19 < b.y1 && Y - 2 > b.y0) lim = Math.min(lim, right ? b.x0 - 6 - (X + 9) : X - 9 - (b.x1 + 6));
        if (lim < textW(full, font)) {
          const cs = Array.from(full);
          let n = cs.length - 1;
          while (n > 1 && textW(cs.slice(0, n).join("").trimEnd() + "…", font) > lim) n--;
          s = n > 1 ? cs.slice(0, n).join("").trimEnd() + "…" : "";
        }
      }
      if (t.textContent !== s) t.textContent = s;
    }
  };
  /** 확대·축소·판 크기 변경 뒤 낱말을 다시 고르고 자리를 옮긴다(끌기·굴리기 중에는 멈춘 뒤 160ms) */
  let refitTimer = 0;
  const refitTags = () => {
    clearTimeout(refitTimer);
    refitTimer = 0;
    if (tween || !fitTags(cam.c.k)) return;
    for (const [id, v] of topicAt) {
      pos.set(id, v);
      R.get(id)?.g.setAttribute("transform", `translate(${v[0].toFixed(1)},${v[1].toFixed(1)})`);
    }
    applyScale();
    const n = st.node ? m.node.get(st.node) : null;
    drawTagStrands(n?.kind === "tag" ? (n as TagNode) : null);
  };

  const layoutName = (): Lay => {
    if (narrowNow()) return st.topic ? "topic" : "vine";
    if (st.topic) return "topic";
    if (st.focus) return "focus";
    return "map";
  };
  const visibleIn = (l: Lay, r: Rec) => {
    if (l === "map") return r.kind !== "tag";
    if (l === "topic") return r.kind !== "product";
    const f = l === "focus" ? st.focus : vineFam;
    return r.kind !== "tag" && r.fam === f;
  };
  const vineLayout = () => {
    const P = new Map<string, XY>();
    const f = m.family.get(vineFam)!;
    let y = 148;
    for (const pid of f.people) {
      const jid = jointId(pid, f.key);
      P.set(jid, [30, y + 14]);
      y += 30;
      for (const p of f.posts.filter((x) => (m.node.get(x) as PostNode).influencer === pid).sort((a, b) => (LM.pos[a]?.[1] ?? 0) - (LM.pos[b]?.[1] ?? 0))) {
        P.set(p, [62, y + 18]);
        y += 46;
      }
      y += 6;
    }
    // 아래 56px: 판 조작 단추(움직임 멈추기, 44px)가 마지막 줄을 덮지 않게 스크롤 여유(8-6)
    vineH = y + 24 + 56;
    f.products.forEach((id, i) => P.set(id, [44 + i * 68, 52]));
    return P;
  };
  const posFor = (l: Lay): Map<string, XY> => {
    if (l === "vine") return vineLayout();
    const P = new Map<string, XY>();
    if (l === "focus" && st.focus) {
      for (const [k, v] of Object.entries(LM.pos)) P.set(k, v);
      for (const [k, v] of Object.entries(LM.focus[st.focus] ?? {})) P.set(k, v);
      return P;
    }
    for (const [k, v] of Object.entries(LM.pos)) P.set(k, v);
    if (l === "topic") for (const [k, v] of Object.entries(LM.topic)) P.set(k, v);
    return P;
  };
  const ctlFor = (l: Lay) => (l === "focus" ? LM.focusCtl : LM.ctl);
  const strandPts = (s: Strand, l: Lay, P: Map<string, XY>, C: Record<string, { trunk: XY; conf?: XY }>): XY[] => {
    const Pp = P.get(s.product) ?? [0, 0];
    const post = m.node.get(s.post) as PostNode;
    const J = P.get(jointId(post.influencer, s.fam)) ?? [0, 0];
    const Lf = P.get(s.post) ?? [0, 0];
    if (l === "vine") return [[Pp[0], Pp[1] + 40], [Pp[0], Pp[1] + 62], [20, 118], [16, J[1] - 40], [24, J[1]], [40, Lf[1] - 4], Lf];
    const fam = m.family.get(s.fam)!;
    const dir = l === "focus" ? 1 : fam.side;
    const ax = Pp[0] + dir * (l === "focus" ? 40 : 30);
    const E: XY = [ax + dir * (l === "focus" ? 34 : 46), Pp[1]];
    const c = C[s.fam] ?? { trunk: [0, 0] as XY };
    const mid: XY = c.conf ?? [lerp(E[0], c.trunk[0], 0.5), lerp(E[1], c.trunk[1], 0.5)];
    return [[ax, Pp[1]], E, mid, c.trunk, J, [lerp(J[0], Lf[0], l === "focus" ? 0.45 : 0.42), J[1]], Lf];
  };
  const renderStrands = (P: Map<string, XY>, C: Record<string, { trunk: XY; conf?: XY }>, cps?: Map<string, XY[]>, only?: Strand[]) => {
    for (const s of only ?? strands) {
      const pts = cps?.get(s.id) ?? strandPts(s, lay, P, C);
      s.path.setAttribute("d", ribbon(basisSample(bundleControl(pts, s.beta), 8), s.off));
    }
  };
  const renderNodes = (P: Map<string, XY>) => {
    for (const r of R.values()) {
      const p = P.get(r.id);
      if (p) r.g.setAttribute("transform", `translate(${p[0].toFixed(1)},${p[1].toFixed(1)})`);
    }
    for (const f of ferries) {
      const js = fams.map((fm) => P.get(jointId(f.id, fm.key))).filter(Boolean) as XY[];
      if (js.length < 2) continue;
      const [a, b] = [js[0], js[js.length - 1]];
      const low = 540 + (a[1] + b[1]) * 0.02;
      f.path.setAttribute("d", `M${a[0]},${a[1] + 6} C${a[0] + 40},${low} ${b[0] - 40},${low} ${b[0]},${b[1] + 6}`);
    }
    if (empty.length) {
      const ys = empty.map((p) => P.get(p.id)?.[1] ?? 0);
      emptyCap.setAttribute("transform", `translate(0,${Math.max(...ys) + 48})`);
    }
  };
  /** 이름표 방향(잎·가지점), 배율 보정은 applyScale */
  const orientLabels = (l: Lay) => {
    for (const r of R.values()) {
      if (r.kind === "post") {
        const fam = m.family.get(r.fam!)!;
        const right = l === "map" || l === "topic" ? fam.side > 0 : true;
        r.lb.dataset.side = right ? "r" : "l";
        for (const t of r.lb.querySelectorAll("text")) t.setAttribute("text-anchor", right ? "start" : "end");
      } else if (r.kind === "joint") {
        const fam = m.family.get(r.fam!)!;
        r.lb.dataset.side = l === "vine" ? "vine" : l === "map" && fam.side < 0 ? "jr" : "jl";
        const t = r.lb.querySelector("text")!;
        t.setAttribute("text-anchor", r.lb.dataset.side === "jl" ? "end" : "start");
      }
    }
  };
  /** 배율 k에 맞춰 노드 크기(1/√k)와 이름표(1/k) */
  const applyScale = () => {
    const k = cam.c.k;
    const ns = 1 / Math.sqrt(k);
    const ik = 1 / k;
    world.setAttribute("transform", `translate(${(cam.c.ox - cam.c.x * k).toFixed(1)},${(cam.c.oy - cam.c.y * k).toFixed(1)}) scale(${k.toFixed(4)})`);
    const sq = Math.sqrt(k);
    for (const r of R.values()) {
      r.nb.setAttribute("transform", `scale(${ns.toFixed(4)})`);
      r.lb.setAttribute("transform", `scale(${ik.toFixed(4)})`);
      const rs = r.r * sq;
      if (r.kind === "post") {
        const side = r.lb.dataset.side;
        const dx = (side === "l" ? -1 : 1) * (rs + 6);
        const [t, meta] = r.lb.querySelectorAll("text");
        t.setAttribute("x", dx.toFixed(1));
        t.setAttribute("y", lay === "vine" ? "-2" : "4.5");
        meta?.setAttribute("x", dx.toFixed(1));
        meta?.setAttribute("y", "15");
      } else if (r.kind === "joint") {
        const t = r.lb.querySelector("text")!;
        const s = r.lb.dataset.side;
        t.setAttribute("x", s === "jl" ? "-9" : s === "jr" ? "9" : "12");
        t.setAttribute("y", s === "vine" ? "4.5" : "-6");
      } else if (r.kind === "product") {
        for (const t of r.lb.querySelectorAll<SVGTextElement>("text")) t.setAttribute("y", (Number(t.dataset.dy) * sq).toFixed(1));
      }
    }
    if (!tween && lay === "topic" && !refitTimer && Math.abs(k - tagFitK) / k >= 0.01) refitTimer = window.setTimeout(refitTags, 160);
    for (const lb of world.querySelectorAll<SVGGElement>(".annot .lb, .ledger .lb")) lb.setAttribute("transform", `translate(${lb.dataset.x},${lb.dataset.y}) scale(${ik.toFixed(4)})`);
    for (const lb of [coLb, emptyCap.firstChild as SVGGElement]) lb?.setAttribute?.("transform", `scale(${ik.toFixed(4)})`);
    // 의미 확대(5절): 맞춤 배율에서 행 간격이 14.5px 아래면 게시물 이름을 숨긴다
    const nextLo = (lay === "map" || lay === "topic") && MAP.row * k < 14.5;
    if (nextLo !== lo) {
      lo = nextLo;
      svg.classList.toggle("lo", lo);
      renderKey();
    }
    clipPeople(k);
  };

  // ---------- 화면 맞춤
  const boundsOf = (l: Lay, P: Map<string, XY>): Bounds => {
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    const font = `400 13px ${getComputedStyle(stage).fontFamily}`;
    for (const r of R.values()) {
      if (!visibleIn(l, r)) continue;
      const p = P.get(r.id);
      if (!p) continue;
      let lw = 0;
      let rw = 0;
      if (r.kind === "post") {
        const pn = m.node.get(r.id) as PostNode;
        const extra = l === "map" && topPerFormat.has(r.id) ? textW(`  좋아요 ${pn.likes}, ${FORMAT_SHORT[pn.format] ?? pn.format} 중 최다`, font) : 0;
        const w = textW(pn.name, font) + extra + 12;
        if (r.lb.dataset.side === "l") lw = w;
        else rw = w;
      }
      if (r.kind === "product") lw = rw = 56;
      if (r.kind === "tag") lw = rw = (Array.from((m.node.get(r.id) as TagNode).name).length * (LM.topicFont[r.id] ?? 14)) / 2;
      x0 = Math.min(x0, p[0] - r.r - lw);
      x1 = Math.max(x1, p[0] + r.r + rw);
      y0 = Math.min(y0, p[1] - r.r - (r.kind === "product" ? 4 : 0));
      y1 = Math.max(y1, p[1] + r.r + (r.kind === "product" ? 44 : 0));
    }
    if (l === "map") {
      y0 = Math.min(y0, -330);
      y1 = Math.max(y1, 566);
    }
    if (l === "topic") {
      y0 = Math.min(y0, -490);
      y1 = Math.max(y1, 490);
    }
    if (l === "focus") {
      x1 = Math.max(x1, 650);
      y0 -= 56;
      y1 += 60;
    }
    return { x0, y0, x1, y1 };
  };
  const ledeInset = () => {
    if (lay === "vine" || narrowNow()) return { left: 0, top: 0 };
    const s = stage.getBoundingClientRect();
    const r = lede.getBoundingClientRect();
    // 머리글 문단이 왼쪽 위를 차지: 지도는 아래로, 펼침·주제는 위 여백만
    return { left: 0, top: lay === "map" ? 0 : Math.max(0, r.bottom - s.top - 8) };
  };
  const fitCam = (l: Lay, P: Map<string, XY>) => {
    const ins = ctx.insets();
    const li = ledeInset();
    const pad = narrowNow() ? 14 : 28;
    const b = boundsOf(l, P);
    const c = Camera.fit(b, W, H, { left: ins.left, right: ins.right, top: li.top, bottom: ins.bottom + (narrowNow() || l === "map" ? 0 : key.offsetHeight * 0.6) }, pad, 1.6);
    if (l === "focus" && c.k < 0.8) {
      // 펼침 표는 행이 읽히는 배율(행 17.6px 이상)을 지키고 위쪽에 붙인다. 넘치는 아래는 끌어서 본다
      const k = 0.8;
      const aw = W - ins.right - 2 * pad;
      return { k, x: (b.x0 + b.x1) / 2, y: b.y0, ox: pad + Math.max(aw / 2, ((b.x1 - b.x0) * k) / 2), oy: li.top + pad };
    }
    return c;
  };

  // ---------- 강조
  const hotNow = () => hover ?? st.node;
  const refreshHot = () => {
    const id = hotNow();
    const rel = id ? related(m, id) : null;
    const node = id ? m.node.get(id) : null;
    svg.classList.toggle("has-hot", !!id);
    for (const r of R.values()) {
      const on = !!rel && (rel.has(r.sel) || (r.kind === "joint" && rel.has(r.sel)));
      r.g.classList.toggle("hot", on);
      r.g.classList.toggle("is-sel", r.sel === st.node && (r.kind !== "joint" || true));
    }
    const hotStr = new Set<string>();
    if (rel && node && node.kind !== "tag")
      for (const s of strands) {
        const ok = node.kind === "product" ? s.product === id : rel.has(s.post) && (node.kind === "post" ? s.post === id : true);
        if (ok) hotStr.add(s.id);
      }
    for (const s of strands) s.path.classList.toggle("hot", hotStr.has(s.id));
    for (const f of ferries) f.path.classList.toggle("hot", !!rel && rel.has(f.id));
    // 흐름: 바탕색 틈이 제품 → 게시물로 0.9초 × 5(5초 안에 멈춤)
    svg.classList.remove("flowing");
    if (id && !motion.still) requestAnimationFrame(() => svg.classList.add("flowing"));
    // 팽팽해지는 가닥(beta 0.86 → 0.97, 260ms)
    const from = new Map(strands.map((s) => [s.id, s.beta]));
    const t0 = performance.now();
    const ms = motion.reduced ? 0 : 260;
    // 값이 바뀌는 가닥만 다시 그린다(300건 가정에서 가리킴 한 프레임 16ms 안, 04 13절)
    const moving = strands.filter((s) => s.beta !== (hotStr.has(s.id) ? MAP.betaHot : MAP.beta));
    betaAnim = (now: number) => {
      const t = ms ? clamp((now - t0) / ms, 0, 1) : 1;
      for (const s of moving) s.beta = lerp(from.get(s.id)!, hotStr.has(s.id) ? MAP.betaHot : MAP.beta, easeIO(t));
      if (!tween) renderStrands(pos, ctl, undefined, moving);
      return t < 1;
    };
    loop.kick();
    drawTagStrands(node?.kind === "tag" && lay === "topic" ? (node as TagNode) : null);
    syncTagLabels();
  };
  let betaAnim: ((now: number) => boolean) | null = null;
  const drawTagStrands = (tag: TagNode | null) => {
    gTag.replaceChildren();
    if (!tag) return;
    const P = pos;
    const T = P.get(tag.id);
    if (!T) return;
    const fs = LM.topicFont[tag.id] ?? 14;
    for (const p of postsOf(m, tag.id)) {
      const fam = m.family.get(famOf.get(p.id)!)!;
      const dir = fam.side;
      const J = P.get(jointId(p.influencer, fam.key));
      const Lf = P.get(p.id);
      if (!J || !Lf) continue;
      const half = (Array.from(tag.name).length * fs * 0.5) / cam.c.k + 8 / cam.c.k;
      const a: XY = [T[0] + dir * half, T[1] - 2];
      const pts: XY[] = [a, [a[0] + dir * 40, T[1]], [dir * 250, lerp(T[1], J[1], 0.35)], [dir * 300, lerp(T[1], J[1], 0.7)], J, [lerp(J[0], Lf[0], 0.42), J[1]], Lf];
      el("path", { class: `tstrand${tag.avoid ? " is-avoid" : ""}`, d: ribbon(basisSample(bundleControl(pts, 0.9), 8), 0) }, gTag);
    }
  };

  // ---------- 머리글·범례·덩굴 단추·주제 목록(375)
  const renderLede = () => {
    const nar = narrowNow();
    if (lay === "topic") {
      const left = fams.find((f) => f.side < 0);
      const right = fams.find((f) => f.side > 0);
      lede.innerHTML = `<h2 class="gmap__h">주제</h2><p>게시물 2건 이상에 붙은 주제 ${m.tags.length}개입니다.${nar ? " 많이 붙은 순입니다. 누르면 그 주제가 붙은 게시물이 펼쳐집니다." : ` 왼쪽으로 갈수록 ${esc(left ? familyName(m, left.key) : "")}, 오른쪽으로 갈수록 ${esc(right ? familyName(m, right.key) : "")} 게시물에 많이 붙은 주제입니다. 위로 갈수록 건수가 많습니다.`}</p>`;
    } else if (lay === "focus" && st.focus) {
      const f = m.family.get(st.focus)!;
      lede.innerHTML = `<p class="gmap__crumb"><button type="button" class="gmap__out" data-out>전체 지도</button><b>${esc(familyName(m, f.key))}</b><span>${f.people.length}명이 ${f.posts.length}건을 올렸습니다. 사람별로 묶고 게시일 순으로 놓았습니다.</span></p>`;
    } else {
      const per = fams.map((f) => `${esc(familyName(m, f.key))} ${f.people.length}명 ${f.posts.length}건`).join(", ");
      lede.innerHTML = nar
        ? `<p class="gmap__vcap"><b>${esc(familyName(m, vineFam))}</b> ${m.family.get(vineFam)!.people.length}명 ${m.family.get(vineFam)!.posts.length}건</p>`
        : `<h2 class="gmap__h">제품별 인플루언서와 게시물</h2><p>협찬 게시물 ${m.posts.length}건을 제품, 인플루언서, 게시물 순으로 이었습니다. ${per}.</p>`;
    }
    pick.hidden = lay !== "vine";
    if (lay === "vine")
      pick.innerHTML = fams
        .map((f) => `<button type="button" class="gmap__seg" data-fam="${f.key}" aria-pressed="${String(f.key === vineFam)}">${esc(familyName(m, f.key))} <span>${f.posts.length}건</span></button>`)
        .join("");
  };
  const renderKey = () => {
    key.hidden = lay === "focus" || lay === "vine";
    if (lay === "topic") {
      key.innerHTML = `<p class="gmap__krow"><span class="gmap__sw is-topic" aria-hidden="true"></span>고른 주제에서 게시물로</p><p class="gmap__krow"><span class="gmap__dia" aria-hidden="true"></span>회사 피할 표현</p><p class="gmap__krow is-muted">글자 크기는 붙은 건수</p><p class="gmap__krow is-muted" data-tdot style="visibility:hidden"><span class="gmap__kdot" aria-hidden="true"></span><span></span></p>`;
      syncTagLabels();
      return;
    }
    const tones = fams.flatMap((f) => f.products.map((id) => m.node.get(id) as ProductNode));
    const two = fams.find((f) => f.products.length > 1);
    key.innerHTML = `<p class="gmap__krow">${tones.map((p) => `<span class="gmap__sw" style="background:var(--data-${p.tone})" aria-hidden="true"></span>${esc(productName(p))}`).join(" ")}</p>
      ${two ? `<p class="gmap__krow"><svg class="gmap__ksv" viewBox="-7 -7 14 14" aria-hidden="true">${two.products.slice(0, 2).map((id, i) => `<path d="M0,-6A6,6 0 0 ${i} 0,6Z" style="fill:var(--data-${(m.node.get(id) as ProductNode).tone})"/>`).join("")}</svg>${esc(withJosa(familyName(m, two.key), "이/가"))} 함께 나온 게시물</p>` : ""}
      <p class="gmap__krow"><svg class="gmap__ksv" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="5" class="k-fill"/></svg>블로그 <svg class="gmap__ksv" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="4.5" class="k-ring"/></svg>캐러셀 <svg class="gmap__ksv" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="4.5" class="k-ring"/><circle r="1.6" class="k-fill"/></svg>릴스</p>
      <p class="gmap__krow is-muted">점 크기는 좋아요 수입니다. 같은 포맷끼리 비교해 주세요.</p>
      ${lay === "map" ? `<p class="gmap__krow is-muted">제품을 누르면 그 제품만 펼칩니다.${lo ? " 게시물 이름은 확대하거나 가리키면 보입니다." : ""}</p>` : ""}`;
  };
  const renderTopicList = () => {
    const on = narrowNow() && st.topic;
    tlist.hidden = !on;
    svg.style.display = on ? "none" : "";
    if (!on) return;
    const rows = [...m.tags].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
    tlist.innerHTML = rows
      .map((t) => {
        const bars = fams.map((f) => `<i style="--w:${(t.by[f.key] ?? 0) * 4}px;background:var(--data-${(m.node.get(f.products[0]) as ProductNode).tone})"></i>`).join("");
        const posts = postsOf(m, t.id).sort((a, b) => b.date.localeCompare(a.date));
        return `<details class="gmap__tl"${st.node === t.id ? " open" : ""} data-tag="${esc(t.id)}"><summary><span class="gmap__tn">${esc(t.name)}${t.avoid ? '<span class="gmap__avoid">회사 피할 표현</span>' : ""}</span><span class="gmap__tc">${t.count}건</span><span class="gmap__lean" aria-hidden="true">${bars}</span></summary><ul>${posts
          .map((p) => `<li><button type="button" class="gmap__pl" data-sel="${p.id}">${esc(p.name)}</button><span>${esc(m.node.get(p.influencer)?.name ?? "")}, ${p.date.slice(0, 10)}</span></li>`)
          .join("")}</ul></details>`;
      })
      .join("");
  };

  // ---------- 바꾸기
  const go = (animate: boolean) => {
    const from = lay;
    const P0 = pos;
    const C0 = ctl;
    lay = layoutName();
    const P1 = posFor(lay);
    const C1 = ctlFor(lay);
    svg.dataset.layout = lay;
    stage.dataset.layout = lay;
    for (const r of R.values()) r.g.classList.toggle("off", !visibleIn(lay, r));
    for (const s of strands) s.path.classList.toggle("off", lay === "topic" || ((lay === "focus" || lay === "vine") && s.fam !== (lay === "focus" ? st.focus : vineFam)));
    for (const n of notes) n.g.classList.toggle("off", n.for !== lay);
    orientLabels(lay);
    buildLedger();
    renderLede();
    renderKey();
    renderTopicList();
    if (lay === "vine") {
      svg.style.height = `${vineH}px`;
      stage.classList.add("is-vine");
    } else {
      svg.style.height = "";
      stage.classList.remove("is-vine");
    }
    measure();
    const target = lay === "vine" ? { x: W / 2 - 0, y: 0, k: 1, ox: W / 2, oy: 0 } : fitCam(lay, P1);
    if (lay === "vine") Object.assign(target, { x: 0, ox: 0 });
    const instant = !animate || motion.reduced || from === "vine" || lay === "vine" || !P0.size;
    fitTags(target.k);
    if (lay === "topic") for (const [id, v] of topicAt) P1.set(id, v);
    tween++;
    if (instant) {
      pos = P1;
      ctl = C1;
      cam.set(target);
      renderNodes(P1);
      renderStrands(P1, C1);
      applyScale();
      refreshHot();
      syncButtons();
      tween = 0;
      return;
    }
    // 위치와 가닥 조절점을 함께 보간(680ms)
    const my = tween;
    const c0 = new Map(strands.map((s) => [s.id, strandPts(s, from, P0, C0)]));
    const c1 = new Map(strands.map((s) => [s.id, strandPts(s, lay, P1, C1)]));
    svg.classList.add("moving");
    const t0 = performance.now();
    cam.set(target, 680, t0);
    const P = new Map<string, XY>();
    const cps = new Map<string, XY[]>();
    const live = strands.filter((s) => !s.path.classList.contains("off"));
    tweenStep = (now: number) => {
      if (my !== tween) return false;
      const t = clamp((now - t0) / 680, 0, 1);
      const e = easeIO(t);
      for (const [k, b] of P1) {
        const a = P0.get(k) ?? b;
        P.set(k, [lerp(a[0], b[0], e), lerp(a[1], b[1], e)]);
      }
      for (const s of live) {
        const a = c0.get(s.id)!;
        const b = c1.get(s.id)!;
        cps.set(s.id, a.map((q, i) => [lerp(q[0], b[i][0], e), lerp(q[1], b[i][1], e)] as XY));
      }
      renderNodes(P);
      // 사라지는 가닥(도착 배치에서 off)은 제자리에서 흐려지게 두고 다시 그리지 않는다(04 13절 "넘으면")
      renderStrands(P, C1, cps, t >= 1 ? undefined : live);
      if (t >= 1) {
        pos = P1;
        ctl = C1;
        tween = 0;
        svg.classList.remove("moving");
        refreshHot();
        return false;
      }
      return true;
    };
    pos = P1;
    ctl = C1;
    syncButtons();
    loop.kick();
  };
  let tweenStep: ((now: number) => boolean) | null = null;

  // 펼침 표의 열(포맷, 게시일 띠, 좋아요)
  const buildLedger = () => {
    gLedger.replaceChildren();
    if (lay !== "focus" || !st.focus) return;
    const f = m.family.get(st.focus)!;
    const F = LM.focus[st.focus];
    const ys = f.posts.map((id) => F[id]?.[1] ?? 0);
    const top = Math.min(...ys) - 40;
    const bot = Math.max(...ys);
    const shift = Math.min(...ys);
    const h = bot - shift;
    const X0 = 236;
    const X1 = 560;
    const gapW = 16;
    const pers = m.data.periods;
    const durs = pers.map((p) => (Date.parse(p.to) - Date.parse(p.from)) / 864e5 + 3);
    const tot = durs.reduce((a, b) => a + b, 0);
    const avail = X1 - X0 - gapW * (pers.length - 1);
    let x = X0;
    const seg = pers.map((p, i) => {
      const w = (durs[i] / tot) * avail;
      const s = { p, x0: x, x1: x + w };
      x += w + gapW;
      return s;
    });
    const tx = (d: string) => {
      const s = seg.find((q) => d.slice(0, 10) >= q.p.from.slice(0, 10) && d.slice(0, 10) <= q.p.to.slice(0, 10)) ?? seg[seg.length - 1];
      const t = (Date.parse(d) - Date.parse(s.p.from)) / (Date.parse(s.p.to) - Date.parse(s.p.from) || 1);
      return lerp(s.x0 + 3, s.x1 - 3, clamp(t, 0, 1));
    };
    const txt = (x2: number, y: number, s: string, cls: string, anchor = "start") => {
      const g = el("g", { class: "lb", "data-x": x2, "data-y": y }, gLedger);
      el("text", { class: cls, "text-anchor": anchor, dy: "0.35em" }, g).textContent = s;
    };
    txt(-196, top, "게시물", "t-head");
    txt(-318, top, "인플루언서", "t-head", "end");
    txt(132, top, "포맷", "t-head");
    txt(X0, top, "게시일, 협찬 구간", "t-head");
    txt(640, top, "좋아요", "t-head", "end");
    el("line", { class: "hair", x1: -680, x2: 650, y1: top + 12, y2: top + 12 }, gLedger);
    for (const s of seg) {
      el("rect", { class: "bandfill", x: s.x0, y: shift - 8, width: s.x1 - s.x0, height: h + 16 }, gLedger);
      for (const yb of [shift - 14, shift + h + 14]) el("line", { class: "band", x1: s.x0, x2: s.x1, y1: yb, y2: yb }, gLedger);
      txt((s.x0 + s.x1) / 2, shift + h + 32, `${s.p.n}구간`, "t-small", "middle");
      txt((s.x0 + s.x1) / 2, shift + h + 48, s.p.from.slice(2, 7).replace("-", "."), "t-small", "middle");
    }
    for (const id of f.posts) {
      const p = m.node.get(id) as PostNode;
      const y = F[id]?.[1] ?? 0;
      txt(132, y, FORMAT_SHORT[p.format] ?? p.format, "t-cell");
      el("line", { class: "tick", x1: X0, x2: X1, y1: y, y2: y }, gLedger);
      const c = el("circle", { class: "when", cx: tx(p.date).toFixed(1), cy: y, r: 3.2 }, gLedger) as SVGElement;
      c.style.fill = `var(--data-${(m.node.get(f.products[0]) as ProductNode).tone})`;
      txt(640, y, p.likes == null ? "" : String(p.likes), "t-cell num", "end");
    }
  };

  // ---------- 입력
  const buttons = new NodeButtons(stage, m, {
    screen: (id) => {
      const r = R.get(id) ?? [...R.values()].find((x) => x.sel === id && !x.g.classList.contains("off"));
      const p = r ? pos.get(r.id) : null;
      return p ? { id, x: cam.sx(p[0]), y: cam.sy(p[1]) } : null;
    },
    select: (id) => ctx.select(id === st.node && !st.focus ? null : id),
    focus: (id) => {
      for (const r of R.values()) r.g.classList.toggle("is-kf", !!id && r.sel === id && !r.g.classList.contains("off"));
      syncTagLabels();
      if (id) ensureVisible(id);
    },
  });
  const order = () => {
    const ids: string[] = [];
    for (const r of R.values()) if (!ids.includes(r.sel)) ids.push(r.sel);
    return ids;
  };
  const allIds = order();
  const syncButtons = () => {
    const vis = new Set([...R.values()].filter((r) => visibleIn(lay, r)).map((r) => r.sel));
    buttons.sync(allIds, (id) => vis.has(id));
    buttons.setPressed(st.node);
  };
  const ensureVisible = (id: string) => {
    if (lay === "vine") {
      const r = [...R.values()].find((x) => x.sel === id && !x.g.classList.contains("off"));
      r?.g.scrollIntoView?.({ block: "nearest" });
      return;
    }
    // 사람은 기록이 여럿(갈래마다 이음점 등)이라 지금 배치에 자리가 있는 것을 고른다. 첫 기록만 보면 자리가 없어 그냥 돌아갔다(8-6)
    const r = [...R.values()].find((x) => x.sel === id && !x.g.classList.contains("off") && pos.has(x.id));
    const p = r ? pos.get(r.id) : null;
    if (!p) return;
    const ins = ctx.insets();
    const X = cam.sx(p[0]);
    const Y = cam.sy(p[1]);
    const x0 = 24;
    const x1 = W - ins.right - 24;
    const y0 = 24;
    const y1 = H - ins.bottom - 24;
    // 이웃 이름표(게시물 이름은 점 오른쪽에 붙음)가 패널 밑으로 들어가면 그만큼 왼쪽으로 민다(8-6). 고른 점은 왼쪽 가장자리 안에 둔다
    let dx = 0;
    if (ins.right > 0) {
      const s = stage.getBoundingClientRect();
      let right = -Infinity;
      for (const t of svg.querySelectorAll<SVGGraphicsElement>(".node.hot text, .node.is-sel text")) {
        const b = t.getBoundingClientRect();
        if (b.width > 0 && getComputedStyle(t).opacity !== "0") right = Math.max(right, b.right - s.left);
      }
      if (right > x1) dx = -Math.min(right - x1, Math.max(0, X - x0));
    }
    if (X >= x0 && X <= x1 && Y >= y0 && Y <= y1 && !dx) return;
    const c = { ...cam.c };
    c.ox += X < x0 ? x0 - X + 60 : X > x1 ? x1 - X - 60 : dx;
    c.oy += Y < y0 ? y0 - Y + 60 : Y > y1 ? y1 - Y - 60 : 0;
    cam.set(c, motion.reduced ? 0 : 420);
    loop.kick();
    // 움직임 줄이기면 카메라가 바로 옮겨져 프레임 루프의 cam.step이 false라 그려지지 않았다(확대·축소·맞춤 단추가 듣지 않음, 8-6)
    if (motion.reduced) applyScale();
  };
  const unbind = bindPointer(
    svg as unknown as HTMLElement,
    cam,
    {
      change: () => {
        applyScale();
      },
      tap: (_x, _y, e) => {
        const g = (e.target as Element).closest?.("[data-sel]") as SVGGElement | null;
        const id = g && !g.classList.contains("off") ? g.dataset.sel! : null;
        ctx.select(id && id === st.node && !st.focus ? null : id);
      },
    },
    { pan: true },
  );
  const over = (e: Event) => {
    if ((e as PointerEvent).pointerType !== "mouse") return;
    const g = (e.target as Element).closest?.("[data-sel]") as SVGGElement | null;
    const id = g && !g.classList.contains("off") ? g.dataset.sel! : null;
    if (id !== hover) {
      hover = id;
      refreshHot();
    }
  };
  svg.addEventListener("pointerover", over);
  svg.addEventListener("pointerleave", () => {
    if (hover) {
      hover = null;
      refreshHot();
    }
  });
  const onClick = (e: Event) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-out]")) return ctx.setState({ focus: null, node: null, panel: false });
    const fam = t.closest<HTMLElement>("[data-fam]")?.dataset.fam;
    if (fam) {
      vineFam = fam;
      go(false);
      return;
    }
    const sel = t.closest<HTMLElement>("[data-sel]")?.dataset.sel;
    if (sel && stage.contains(t) && !svg.contains(t)) ctx.select(sel);
  };
  stage.addEventListener("click", onClick);
  tlist.addEventListener("toggle", (e) => {
    const d = e.target as HTMLDetailsElement;
    if (d.open && d.dataset.tag && st.node !== d.dataset.tag) ctx.setState({ node: d.dataset.tag, panel: false });
  }, true);

  const loop = frameLoop((now) => {
    let busy = false;
    if (tweenStep && tweenStep(now)) busy = true;
    else tweenStep = null;
    if (betaAnim) {
      if (betaAnim(now)) busy = true;
      else betaAnim = null;
    }
    if (cam.step(now)) {
      applyScale();
      busy = true;
    }
    return busy;
  });
  const measure = () => {
    const r = stage.getBoundingClientRect();
    W = r.width;
    H = r.height;
  };

  // ---------- 들어오기(세션 한 번, 17절)
  const entrance = () => {
    if (!motion.firstEnter || motion.reduced || lay !== "map" || st.node) return;
    svg.classList.add("enter");
    for (const s of strands) {
      const len = s.path.getTotalLength();
      const y = pos.get(s.post)?.[1] ?? 0;
      s.path.style.setProperty("--len", len.toFixed(0));
      s.path.style.setProperty("--d", `${(380 + (y + 460) * 0.9).toFixed(0)}ms`);
    }
    for (const r of R.values()) {
      const y = pos.get(r.id)?.[1] ?? 0;
      const d = r.kind === "product" ? 60 + (y + 200) * 0.6 : r.kind === "joint" ? 700 + (y + 460) * 0.9 : r.kind === "post" ? 1050 + (y + 460) * 0.9 : 0;
      r.g.style.setProperty("--d", `${d.toFixed(0)}ms`);
    }
    entTimer = window.setTimeout(() => svg.classList.remove("enter"), 2900);
  };
  let entTimer = 0;

  // ---------- 시작
  if (st.focus) vineFam = st.focus;
  measure();
  go(false);
  entrance();
  ctx.onMotion((mo) => {
    motion = mo;
    svg.classList.toggle("is-still", mo.still);
  });
  svg.classList.toggle("is-still", motion.still);

  return {
    update(state, prev) {
      st = state;
      if (state.focus && state.focus !== prev.focus) vineFam = state.focus;
      const relayout = state.focus !== prev.focus || state.topic !== prev.topic;
      if (relayout) go(true);
      else {
        if (lay === "topic" && narrowNow() && state.node !== prev.node) renderTopicList();
        refreshHot();
        syncButtons();
        if (state.node && state.panel && (!prev.panel || state.node !== prev.node)) requestAnimationFrame(() => state.node && ensureVisible(state.node));
      }
    },
    focusNode(id) {
      buttons.focus(id);
    },
    zoom(f) {
      if (lay === "vine") return;
      cam.set(cam.zoomAt(f, W / 2, H / 2), motion.reduced ? 0 : 420);
      loop.kick();
      // 움직임 줄이기면 카메라가 바로 옮겨져 프레임 루프의 cam.step이 false라 그려지지 않았다(확대·축소·맞춤 단추가 듣지 않음, 8-6)
      if (motion.reduced) applyScale();
    },
    fit() {
      if (lay === "vine") return;
      cam.set(fitCam(lay, pos), motion.reduced ? 0 : 420);
      loop.kick();
      // 움직임 줄이기면 카메라가 바로 옮겨져 프레임 루프의 cam.step이 false라 그려지지 않았다(확대·축소·맞춤 단추가 듣지 않음, 8-6)
      if (motion.reduced) applyScale();
    },
    resize() {
      const was = lay;
      measure();
      if (layoutName() !== was) return go(false);
      if (lay === "vine") return;
      cam.set(fitCam(lay, pos));
      applyScale();
      refitTags();
      // 패널이 열려 판 크기가 바뀐 뒤 다시 맞추면, 고른 노드 이웃 이름표가 패널 밑으로 들어가지 않게 한 번 더 민다(8-6)
      if (st.node && st.panel) requestAnimationFrame(() => st.node && ensureVisible(st.node));
    },
    destroy() {
      loop.stop();
      unbind();
      clearTimeout(entTimer);
      clearTimeout(refitTimer);
      stage.removeEventListener("click", onClick);
      stage.classList.remove("gmapv", "is-vine");
      delete stage.dataset.layout;
    },
    settle() {
      clearTimeout(entTimer);
      svg.classList.remove("enter", "flowing");
      if (tweenStep) tweenStep(performance.now() + 1e5);
      tweenStep = null;
      if (betaAnim) betaAnim(performance.now() + 1e5);
      betaAnim = null;
      cam.finish();
      applyScale();
    },
  };
};
