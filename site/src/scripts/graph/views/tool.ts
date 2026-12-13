// 도구 보기 (04 6.1 "도구", 4.2, 5, 8, 10, 11, 13, 17절. 시안 graph-v2/v2 graph.js). 고리 + 오른쪽 칸, 사이트 테마.
// 칸 위치(비율)·사람 칸·태그 방향은 빌드 값(layout.tool), 반지름 R·태그 겹침 풀기·나무는 tool-geom.ts.
// 색(8-9): 가지 선·사람 고리·게시물 표식을 제품 데이터 색으로 칠한다. 두 제품 게시물은 표식을 반반(왼쪽 첫 제품), 선은 갈래 첫 제품 색.
// 제품 이름표는 판 색 알약(제품 색 점 + 이름 + 건수). 형식·구간 필터는 이 보기에서만 적용(8절).
// 움직임(8-9): 들어오기에 가지 그리기 + 표식 피어남, 갈래 펼침·복귀에 가지 다시 그리기, 고른 노드 광채. 줄이기·움직임 멈추기면 모두 즉시.
// CSS(graph-tool.css)는 main.ts가 이 보기를 열 때 붙인다(8-7)
import type { MountView, Motion } from "../view-api.ts";
import type { PostNode, ProductNode, TagNode, XY } from "../../../lib/graph/types.ts";
import { jointId, toolAngle } from "../../../lib/graph/consts.ts";
import { bundlePath } from "../../../lib/graph/curves.ts";
import { passFilter } from "../../../lib/graph/list.ts";
import { FILTER_FORMATS } from "../../../lib/graph/url.ts";
import { FORMAT_SHORT, coTags, familyName, likeShare, pairOf, periodLabel, postsOf, productName, related, topTags } from "../../../lib/graph/model.ts";
import { relaxTags, ringRadius, spring, treeLayout, type TagBox } from "../../../lib/graph/tool-geom.ts";
import { Camera, NodeButtons, bindPointer, clamp, esc, fitText, frameLoop, narrowNow, resetTextW, textW } from "./kit.ts";

const NS = "http://www.w3.org/2000/svg";
const el = (tag: string, attrs: Record<string, string | number> = {}, parent?: Element) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent?.append(e);
  return e as SVGElement;
};
interface Edge {
  el: SVGPathElement;
  kind: "carry" | "feat" | "tag" | "pair";
  ids: string[];
  a: string;
  b: string;
  beta: number;
  fam?: string;
}
interface Pt {
  x: number;
  y: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  d: number;
  /** 화면 px 옮김(배지는 배율과 관계없이 같은 크기라 쌓기·나란히는 화면 기준) */
  ox: number;
  oy: number;
  fox: number;
  foy: number;
  tox: number;
  toy: number;
}

export const mount: MountView = (ctx) => {
  const m = ctx.model;
  const LT = m.data.layout.tool as typeof m.data.layout.tool & { empty: [number, number]; famSpan: Record<string, [number, number]> };
  const stage = ctx.stage;
  stage.classList.add("gtool");
  const fams = [...m.families].sort((a, b) => a.side - b.side);
  const famOf = new Map<string, string>();
  for (const f of m.families) for (const p of f.posts) famOf.set(p, f.key);
  const groups = fams.flatMap((f) =>
    f.people.map((pid) => ({ id: jointId(pid, f.key), person: pid, fam: f.key, posts: f.posts.filter((p) => (m.node.get(p) as PostNode).influencer === pid).sort((a, b) => LT.slot[a] - LT.slot[b]) })),
  );
  const groupOf = new Map<string, string>();
  for (const g of groups) for (const p of g.posts) groupOf.set(p, g.id);
  const empty = m.products.filter((p) => !p.family);
  const markR = (p: PostNode) => 2.6 + 3.4 * Math.sqrt(likeShare(m, p));
  const FONT = getComputedStyle(stage).fontFamily;
  // 좁은 판(화면 45rem 이하 또는 판 폭 640 미만): 배지·이름표 글자 12px, 고리 밖 이름표 여백을 줄인다
  // 판 폭은 resize에서 잰 값을 쓴다(그리기마다 clientWidth를 읽으면 배치를 강제해 5배 그래프 가리킴이 33fps로 떨어졌다, 8-9)
  let boardWc = 0;
  const tightNow = () => narrowNow() || (boardWc || board.clientWidth) < 640;
  // 제품 색(04 4.1). 갈래 색 = 갈래 첫 제품 색
  const toneOfSlug = new Map(m.products.map((p) => [p.slug, p.tone] as const));
  const famTone = (fk: string) => (m.node.get(m.family.get(fk)!.products[0]) as ProductNode).tone;
  const tones = (p: PostNode) => {
    const ts = new Set(p.products.map((s) => toneOfSlug.get(s)).filter((t): t is string => !!t));
    const ord = m.products.map((x) => x.tone).filter((t): t is string => !!t && ts.has(t));
    return ord.length ? [...new Set(ord)] : [famTone(p.family) ?? "trofico"];
  };

  // ---------- DOM: 판(svg) + 칸
  const board = document.createElement("div");
  board.className = "gtool__board";
  // 판 그림은 낭독에서 뺀다(노드는 단추 목록이 맡음, 8-5)
  const svg = el("svg", { class: "gtool__svg", "aria-hidden": "true" }) as SVGSVGElement;
  board.append(svg);
  const pane = document.createElement("aside");
  pane.className = "gtool__pane";
  pane.setAttribute("aria-label", "요약");
  stage.append(board, pane);
  // 두 제품 게시물의 반반 채움(왼쪽 첫 제품, 오른쪽 둘째 제품). 색은 토큰이라 테마를 따른다
  const defs = el("defs", {}, svg);
  const fillOf = (p: PostNode) => {
    const ts = tones(p);
    if (ts.length < 2) return `var(--data-${ts[0]})`;
    const id = `gt-split-${ts[0]}-${ts[1]}`;
    if (!defs.querySelector(`#${id}`)) {
      const lg = el("linearGradient", { id, x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
      for (const [o, t] of [[0, ts[0]], [0.5, ts[0]], [0.5, ts[1]], [1, ts[1]]] as const) el("stop", { offset: o, style: `stop-color:var(--data-${t})` }, lg);
    }
    return `url(#${id})`;
  };
  const gArc = el("g", { class: "l-arcs" }, svg);
  const gEdge = el("g", { class: "l-edges" }, svg);
  const gNode = el("g", { class: "l-nodes" }, svg);
  const gLab = el("g", { class: "l-labels" }, svg);
  const kf = el("rect", { class: "kfocus", rx: 3 }, svg);
  const emptyArc = el("path", { class: "arc arc--empty" }, gArc);
  const P = new Map<string, Pt>();
  const pt = (id: string) => {
    let p = P.get(id);
    if (!p) P.set(id, (p = { x: 0, y: 0, fx: 0, fy: 0, tx: 0, ty: 0, d: 0, ox: 0, oy: 0, fox: 0, foy: 0, tox: 0, toy: 0 }));
    return p;
  };
  const edges: Edge[] = [];
  const addE = (kind: Edge["kind"], ids: string[], beta: number, a: string, b: string, fam?: string, tone?: string | null) => {
    const e = el("path", { class: `e e--${kind}` }, gEdge) as SVGPathElement;
    if (tone) e.style.setProperty("--tone", `var(--data-${tone})`);
    edges.push({ el: e, kind, ids, beta, a, b, fam });
  };
  const company = m.company[0]?.id ?? "company";
  for (const p of m.products) addE("carry", [company, p.id], 1, company, p.id, p.family ?? undefined, p.tone);
  const featOf = new Map<string, Edge>();
  for (const p of m.posts) {
    const f = famOf.get(p.id)!;
    addE("feat", [`anc:${f}`, `fam:${f}`, groupOf.get(p.id)!, p.id], 0.86, `fam:${f}`, p.id, f, famTone(f));
    featOf.set(p.id, edges[edges.length - 1]);
  }
  for (const t of m.tags) for (const p of postsOf(m, t.id)) addE("tag", [t.id, `fam:${famOf.get(p.id)}`, groupOf.get(p.id)!, p.id], 0.8, t.id, p.id, famOf.get(p.id));
  const seenPair = new Set<string>();
  for (const p of m.posts)
    for (const q of pairOf(m, p.id)) {
      const k = [p.id, q.id].sort().join("|");
      if (seenPair.has(k)) continue;
      seenPair.add(k);
      addE("pair", [p.id, groupOf.get(p.id)!, groupOf.get(q.id)!, q.id], 0.9, p.id, q.id);
    }
  const arcs = groups
    .filter((g) => g.posts.length > 1)
    .map((g) => {
      const a = el("path", { class: "arc" }, gArc);
      a.style.setProperty("--tone", `var(--data-${famTone(g.fam)})`);
      return { g, el: a };
    });

  // 노드
  const NODE = new Map<string, { el: SVGElement; w?: number; kind: string }>();
  // 고른 노드·가리킨 게시물 뒤의 광채(제품 색 원, 천천히 숨 쉼). 노드 층 맨 아래
  const haloAt = el("g", { class: "halo-at" }, gNode);
  const halo = el("circle", { class: "halo", r: 10 }, haloAt);
  const co = el("g", { class: "n co", "data-id": company }, gNode);
  el("circle", { r: 7 }, co);
  el("circle", { class: "in", r: 2.5 }, co);
  el("circle", { class: "hit", r: 14 }, co);
  NODE.set(company, { el: co, kind: "company" });
  // 갈래 가지점: 배지보다 먼저 그려 배지(알약)가 덮게 한다(좁은 고리에서 배지 안에 점이 비치던 것)
  for (const f of fams) {
    const g = el("g", { class: "n famhub" }, gNode);
    g.style.setProperty("--tone", `var(--data-${famTone(f.key)})`);
    el("circle", { r: 2 }, g);
    NODE.set(`fam:${f.key}`, { el: g, kind: "hub" });
  }
  // 제품 이름표(8-9): 판 색 알약 + 제품 색 점 + 굵은 이름 + 건수. 좁은 판은 12px
  const badgeFs = () => (tightNow() ? 12 : 13);
  const chipW = (p: ProductNode) => {
    const fs = badgeFs();
    const name = textW(productName(p), `${p.count ? 600 : 500} ${fs}px ${FONT}`);
    const pad = fs < 13 ? 7 : 9;
    return p.count ? pad + 7 + (pad - 4) + name + 5 + textW(String(p.count), `500 ${fs}px ${FONT}`) + pad + 1 : name + 2 * pad;
  };
  const drawBadge = (p: ProductNode, g: SVGElement) => {
    g.replaceChildren();
    const fs = badgeFs();
    const w = chipW(p);
    const h = fs + 12;
    el("rect", { class: "b", x: -w / 2, y: -h / 2, width: w, height: h, rx: h / 2 }, g);
    const pad = fs < 13 ? 7 : 9;
    let x = -w / 2 + pad;
    if (p.count) {
      el("circle", { class: "tone", cx: x + 3.5, cy: 0, r: 3.5 }, g);
      x += 7 + pad - 4;
    }
    const t = el("text", { x, y: 0.5 }, g);
    t.textContent = productName(p);
    t.style.fontSize = `${fs}px`;
    if (p.count) {
      const c = el("text", { class: "c", x: x + textW(productName(p), `600 ${fs}px ${FONT}`) + 5, y: 0.5 }, g);
      c.textContent = String(p.count);
      c.style.fontSize = `${fs}px`;
    }
    return w;
  };
  for (const p of m.products) {
    const g = el("g", { class: `n badge${p.count ? "" : " badge--empty"}`, "data-id": p.id }, gNode);
    if (p.tone) g.style.setProperty("--tone", `var(--data-${p.tone})`);
    NODE.set(p.id, { el: g, w: drawBadge(p, g), kind: "product" });
  }
  // 사람: 갈래 색 테두리 고리(속은 판 색). 게시물(채운 표식)과 위계를 나눈다
  for (const gr of groups) {
    const g = el("g", { class: "n hub", "data-id": gr.id, "data-sel": gr.person }, gNode);
    g.style.setProperty("--tone", `var(--data-${famTone(gr.fam)})`);
    el("circle", { class: "hit", r: 9 }, g);
    el("circle", { class: "dot", r: 3 }, g);
    NODE.set(gr.id, { el: g, kind: "joint" });
  }
  for (const p of m.posts) {
    const g = el("g", { class: "n post", "data-id": p.id }, gNode);
    g.style.setProperty("--tone", `var(--data-${tones(p)[0]})`);
    g.style.setProperty("--fill", fillOf(p));
    el("circle", { class: "hit", r: 11 }, g);
    const mk = el("g", { class: "mk" }, g);
    const r = markR(p);
    if (p.format === "carousel") el("rect", { class: "gly", x: -r, y: -r, width: r * 2, height: r * 2, rx: 0.8 }, mk);
    else if (p.format === "reel") el("path", { class: "gly", d: `M${-r * 0.95},${r * 0.85}L0,${-r * 1.1}L${r * 0.95},${r * 0.85}Z` }, mk);
    else el("circle", { class: "gly", r }, mk);
    NODE.set(p.id, { el: g, kind: "post" });
  }
  const tagFs = (t: TagNode, nar: boolean) => Math.round(13 + (nar ? 3 : 5) * Math.sqrt(t.count / 29));
  for (const t of m.tags) {
    const g = el("g", { class: "n tag", "data-id": t.id }, gNode);
    const tx = el("text", { class: `t--tag${t.count >= 10 ? " is-common" : ""}`, "text-anchor": "middle", dy: "0.35em" }, g);
    tx.textContent = t.name;
    if (t.avoid) el("path", { class: "avoid", d: "M0,-4.5L4.5,0L0,4.5L-4.5,0Z" }, g);
    NODE.set(t.id, { el: g, kind: "tag" });
  }
  // 글자
  interface Lab {
    el: SVGTextElement;
    id: string;
    kind: "inf" | "post" | "meta" | "note";
  }
  const LABEL: Lab[] = [];
  const addL = (id: string, kind: Lab["kind"], cls: string, text: string) => {
    const t = el("text", { class: `t ${cls}` }, gLab) as SVGTextElement;
    t.textContent = text;
    LABEL.push({ el: t, id, kind });
    return t;
  };
  for (const g of groups) addL(g.id, "inf", "t--inf", m.node.get(g.person)!.name);
  for (const p of m.posts) addL(p.id, "post", "t--post", p.name);
  for (const p of m.posts) addL(p.id, "meta", "t--meta", p.date.slice(0, 10));
  const notes: Array<{ id: string; el: SVGTextElement }> = [];
  for (const f of fams) {
    if (f.products.length < 2) continue;
    if (f.posts.every((id) => (m.node.get(id) as PostNode).products.length === f.products.length)) notes.push({ id: `note:${f.key}`, el: addL(`note:${f.key}`, "note", "t--note", `${f.posts.length}건 모두 함께 나옴`) });
  }
  if (empty.length) notes.push({ id: "note:empty", el: addL("note:empty", "note", "t--note", `${[...new Set(empty.map((p) => p.category))].join(", ")} ${empty.length}종은 게시물 없음`) });
  // 안내 글자의 줄: 좁은 판 고리에서는 갈래 묶음 안내("34건 모두 함께 나옴")를 두 줄로 접어 고리 안에 둔다(8-9, 375에서 사람 고리와 닿던 것).
  // 줄을 바꿀 때만 tspan을 다시 만든다
  const NOTE_LH = 16;
  const noteText = new Map(notes.map((n) => [n.id, n.el.textContent ?? ""]));
  const noteLines = (id: string): string[] => {
    const t = noteText.get(id) ?? "";
    if (id === "note:empty" || st.focus || !tightNow()) return [t];
    const sp = [...t.matchAll(/ /g)].map((x) => x.index!);
    if (!sp.length) return [t];
    const cut = sp.reduce((a, b) => (Math.abs(b - t.length / 2) < Math.abs(a - t.length / 2) ? b : a));
    return [t.slice(0, cut), t.slice(cut + 1)];
  };
  const noteSize = (id: string) => {
    const ls = noteLines(id);
    return { lines: ls, w: Math.max(...ls.map((s) => textW(s, `400 13px ${FONT}`))), h: ls.length * NOTE_LH };
  };
  // 둘째 줄은 따로 둔 글자 요소(tspan은 WebKit에서 글자 상자가 부모 text 밖으로 8px 나가 배치 점검에 걸린다)
  const note2 = new Map(notes.map((n) => [n.id, el("text", { class: "t t--note is-off", "text-anchor": "middle" }, gLab) as SVGTextElement]));
  const setNote = (id: string, n: SVGTextElement, ls: string[] | null, x = 0, y = 0) => {
    const l2 = note2.get(id)!;
    if (!ls) return l2.classList.add("is-off");
    if (n.textContent !== ls[0]) n.textContent = ls[0];
    const two = ls.length > 1;
    l2.classList.toggle("is-off", !two);
    if (!two) return;
    if (l2.textContent !== ls[1]) l2.textContent = ls[1];
    l2.setAttribute("transform", `translate(${x.toFixed(1)} ${(y + NOTE_LH).toFixed(1)})`);
  };

  // ---------- 상태
  const cam = new Camera();
  let W = 0;
  let H = 0;
  let R = 260;
  let st = ctx.getState();
  let motion: Motion = ctx.motion;
  let hover: string | null = null;
  let animT0 = 0;
  let animOn = false;
  let tree: ReturnType<typeof treeLayout> | null = null;
  const tagsShown = new Set<string>();

  const passes = (id: string) => {
    const p = m.node.get(id) as PostNode;
    return passFilter(p, st.fmt, st.period);
  };
  const filtering = () => st.fmt.length > 0 || st.period != null;

  // ---------- 배치(화면 기준, 원점 = 판 가운데)
  const ang = (ratio: number) => toolAngle(LT, ratio);
  const pol = (r: number, a: number): XY => [r * Math.cos(a), r * Math.sin(a)];
  const ringLayout = () => {
    const nar = W < 640;
    R = ringRadius(W, H);
    const T = new Map<string, XY>();
    OFF.clear();
    for (const p of m.posts) T.set(p.id, pol(R, ang(LT.slot[p.id])));
    for (const g of groups) T.set(g.id, pol(R * 0.86, ang(LT.slot[g.id])));
    for (const f of fams) {
      const a = ang(LT.slot[`fam:${f.key}`]);
      T.set(`fam:${f.key}`, pol(R * 0.66, a));
      const c = pol(R * 0.44, a);
      T.set(`anc:${f.key}`, c);
      // 작은 고리(320)에서 0.44R은 배지 폭의 절반보다 가까워 왼쪽·오른쪽 갈래 배지가 가운데서 겹친다. 가운데 선에서 4px(8-6은 6px, 8-9 알약 배지에서 4px) 떨어질 때까지 바깥으로 민다(화면 px)
      const kf = ringFit().k;
      const half = Math.max(...f.products.map((id) => chipW(m.node.get(id) as ProductNode))) / 2 + 4;
      const sx = Math.abs(c[0]) * kf < half ? Math.sign(c[0] || 1) * (half - Math.abs(c[0]) * kf) : 0;
      f.products.forEach((id, i) => {
        T.set(id, c);
        OFF.set(id, [sx, (i - (f.products.length - 1) / 2) * 30]);
      });
      if (notes.some((n) => n.id === `note:${f.key}`)) {
        T.set(`note:${f.key}`, c);
        OFF.set(`note:${f.key}`, [sx, f.products.length * 15 + 16]);
      }
    }
    const ey = R * 0.62;
    // 빈 제품 배지 2열: 왼쪽 열은 오른쪽 끝을, 오른쪽 열은 왼쪽 끝을 가운데 4px 옆에 맞춘다
    empty.forEach((p, i) => {
      const w = chipW(p);
      T.set(p.id, [0, ey]);
      OFF.set(p.id, [(i % 2 ? 1 : -1) * (w / 2 + 3), (Math.floor(i / 2) - (Math.ceil(empty.length / 2) - 1) / 2) * 28]);
    });
    T.set("note:empty", [0, R + 22]);
    T.set(company, [0, 0]);
    // 태그: 평균 방향 × 0.74R, 겹침 풀기 240회(좁은 판은 6건 이상 + 피할 표현만).
    // 글자는 화면 크기, 자리는 맞춤 배율 k로 줄어드므로 상자를 1/k로 키워 판 좌표에서 푼다. 제품 배지·안내 글자는 고정 장애물(8-6)
    tagsShown.clear();
    const kf = ringFit().k;
    const boxes: TagBox[] = [];
    for (const [id, [x, y]] of T) {
      const n = m.node.get(id);
      const [dx, dy] = OFF.get(id) ?? [0, 0];
      // 빈 제품 배지는 넓은 판에서만 보인다(visible 규칙과 같게)
      if (n?.kind === "product" && ((n as ProductNode).family || W >= 640)) boxes.push({ id, x: x + dx / kf, y: y + dy / kf, w: (chipW(n as ProductNode) + 8) / kf, h: 30 / kf, fixed: true });
      else if (id.startsWith("note:") && id !== "note:empty") {
        const ns = noteSize(id);
        boxes.push({ id, x: x + dx / kf, y: y + (dy + (ns.h - NOTE_LH) / 2) / kf, w: (ns.w + 12) / kf, h: (ns.h + 8) / kf, fixed: true });
      }
    }
    // 원판(0.9R) 넓이의 60%에서 고정 상자 넓이를 뺀 만큼만 태그를 싣는다. 건수 많은 순, 피할 표현은 늘 싣는다.
    // 좁은 판의 "6건 이상 + 피할 표현"을 넓은 판에도 넓이로 일반화한 것(1024에서 51개가 다 들어가지 않아 글자가 포개지던 것, 8-6).
    // 빠진 태그는 목록 판(태그 표)과 그래프 찾기에 그대로 있다
    let room = 0.6 * Math.PI * (0.9 * R) ** 2 - boxes.reduce((a, b) => a + b.w * b.h, 0);
    const cand = m.tags.map((t, i) => {
      const [vx, vy] = LT.tagDir[t.id] ?? [0, 0];
      const fs = tagFs(t, nar);
      const w = textW(t.name, `${t.count >= 10 ? 600 : 400} ${fs}px ${FONT}`) + (t.avoid ? 14 : 0);
      const b = { id: t.id, x: vx * R * 0.74, y: vy * R * 0.74, w: (w + 8) / kf, h: (fs * 1.35 + 4) / kf };
      T.set(t.id, [b.x, b.y]);
      (NODE.get(t.id)!.el.querySelector("text") as SVGTextElement).style.fontSize = `${fs}px`;
      const av = NODE.get(t.id)!.el.querySelector(".avoid");
      av?.setAttribute("transform", `translate(${(w / 2 + 3).toFixed(1)} 0)`);
      return { t, b, i };
    });
    const order = [...cand].sort((a, b) => Number(b.t.avoid) - Number(a.t.avoid) || b.t.count - a.t.count || a.i - b.i);
    for (const { t, b } of order) {
      if (nar && t.count < 6 && !t.avoid) continue;
      const area = b.w * b.h;
      if (!t.avoid && area > room) continue;
      room -= area;
      tagsShown.add(t.id);
    }
    for (const { t, b } of cand) if (tagsShown.has(t.id)) boxes.push(b);
    relaxTags(boxes, R);
    // 겹침 풀기가 다 풀지 못한 쌍은 건수가 적은 쪽을 뺀다(피할 표현은 남김). 8-9에서 넓은 판 고리가 커져(세로 여백 150 → 64px)
    // 실리는 태그가 늘자 1440·1024에서 한 쌍씩 남던 것. 빠진 태그는 목록 판·찾기에 있다
    const rank = new Map(order.map((o, i) => [o.t.id, i]));
    const live = boxes.filter((b) => !b.fixed).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    const hit = (a: TagBox, b: TagBox) => (a.w + b.w) / 2 - Math.abs(a.x - b.x) > 0 && (a.h + b.h) / 2 - Math.abs(a.y - b.y) > 0;
    const kept: TagBox[] = boxes.filter((b) => b.fixed);
    for (const b of live) {
      if (!(m.node.get(b.id) as TagNode).avoid && kept.some((k) => hit(b, k))) {
        tagsShown.delete(b.id);
        continue;
      }
      kept.push(b);
    }
    for (const b of boxes) if (!b.fixed) T.set(b.id, [b.x, b.y]);
    return T;
  };
  const treeFor = (fk: string) => {
    const T = ringLayout();
    for (const id of [...m.family.get(fk)!.products, `note:${fk}`]) OFF.delete(id);
    const f = m.family.get(fk)!;
    const gs = groups.filter((g) => g.fam === fk);
    const t = treeLayout(W, H, gs.map((g) => ({ id: g.id, posts: g.posts })));
    tree = t;
    for (const [k, v] of t.pos) T.set(k, v);
    const left = -W / 2;
    const prods = f.products.map((id) => m.node.get(id) as ProductNode);
    const ws = prods.map(chipW);
    const maxW = Math.max(...ws);
    const prodY = t.wide ? 0 : t.top - 40;
    let cx = left + 22;
    prods.forEach((p, i) => {
      if (t.wide) T.set(p.id, [left + 28 + ws[i] / 2, prodY + (prods.length > 1 ? (i - (prods.length - 1) / 2) * 30 : 0)]);
      else {
        T.set(p.id, [cx + ws[i] / 2, prodY]);
        cx += ws[i] + 6;
      }
    });
    T.set(`anc:${fk}`, t.wide ? [left + 28 + maxW, prodY] : [cx - 6, prodY + 12]);
    T.set(`fam:${fk}`, t.wide ? [left + 28 + maxW + (t.xInf - left - 28 - maxW) * 0.32, prodY] : [t.xInf, prodY + 22]);
    if (notes.some((n) => n.id === `note:${fk}`)) T.set(`note:${fk}`, t.wide ? [left + 28 + maxW / 2, prodY + 44] : [cx + 40, prodY]);
    return T;
  };
  const OFF = new Map<string, XY>();
  const layoutNow = () => (st.focus ? treeFor(st.focus) : ((tree = null), ringLayout()));
  const applyLayout = (T: Map<string, XY>, animate: boolean) => {
    const now = performance.now();
    const inst = !animate || motion.reduced;
    for (const [id, v] of T) {
      const p = pt(id);
      p.fx = p.x;
      p.fy = p.y;
      p.tx = v[0];
      p.ty = v[1];
      p.fox = p.ox;
      p.foy = p.oy;
      [p.tox, p.toy] = OFF.get(id) ?? [0, 0];
      p.d = 0;
      if (inst) {
        p.x = p.tx;
        p.y = p.ty;
        p.ox = p.tox;
        p.oy = p.toy;
      }
    }
    const ys = m.posts.map((p) => T.get(p.id)![1]);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    for (const p of m.posts) pt(p.id).d = y1 > y0 ? ((T.get(p.id)![1] - y0) / (y1 - y0)) * 140 : 0;
    if (!inst) {
      animT0 = now;
      animOn = true;
      svg.classList.add("is-moving");
    }
    loop.kick();
  };

  // ---------- 화면 좌표
  const boardW = () => board.clientWidth;
  const boardH = () => board.clientHeight;
  const sx = (p: { x: number; ox?: number }) => cam.sx(p.x) + (p.ox ?? 0);
  const sy = (p: { y: number; oy?: number }) => cam.sy(p.y) + (p.oy ?? 0);
  const visibleNode = (id: string) => {
    const n = m.node.get(id);
    const kind = NODE.get(id)?.kind;
    if (kind === "joint") {
      const g = groups.find((x) => x.id === id)!;
      return !st.focus || g.fam === st.focus;
    }
    if (!n) return kind === "hub" ? !st.focus || id === `fam:${st.focus}` : false;
    if (n.kind === "tag") return st.topic && !st.focus && tagsShown.has(id);
    if (n.kind === "post") return !st.focus || famOf.get(id) === st.focus;
    // 좁은 판은 빈 제품 배지를 고리에 두지 않는다(칸의 "발사믹 식초 4종 0건" 줄로 대신)
    if (n.kind === "product") return n.family ? !st.focus || n.family === st.focus : !st.focus && W >= 640;
    if (n.kind === "company") return !st.focus;
    return true;
  };

  // ---------- 그리기
  const hotSet = () => {
    const id = hover ?? st.node;
    if (!id) return null;
    const s = related(m, id);
    const n = m.node.get(id);
    if (n?.kind === "tag") for (const x of coTags(m, id, 99)) s.add(x.tag.id);
    if (n?.kind === "influencer") for (const g of groups) if (g.person === id) s.add(g.id);
    for (const g of groups) if (s.has(g.person)) s.add(g.id);
    return s;
  };
  const hotFam = () => {
    const id = hover ?? st.node;
    const n = id ? m.node.get(id) : null;
    if (!n) return st.focus;
    if (n.kind === "product") return n.family;
    if (n.kind === "post") return n.family;
    if (n.kind === "influencer") return n.families.length === 1 ? n.families[0] : null;
    return st.focus;
  };
  const edgeOn = (e: Edge, hot: Set<string> | null, id: string | null) => {
    if (e.kind === "carry") return !st.focus && !st.topic && visibleNode(e.b);
    if (st.focus && e.fam !== st.focus) return false;
    if (e.kind === "feat") return !st.topic || !!(hot && hot.has(e.b));
    if (e.kind === "tag") return !!id && st.topic && !st.focus && (id === e.a || id === e.b);
    if (e.kind === "pair") return !!hot && !!id && (id === e.a || id === e.b);
    return true;
  };
  let flowN = 0;
  const draw = () => {
    const k = cam.c.k;
    const ns = Math.sqrt(k);
    const id = hover ?? st.node;
    const hot = hotSet();
    const hf = hotFam();
    svg.classList.toggle("has-hot", !!hot);
    for (const [nid, n] of NODE) {
      const p = P.get(nid);
      if (!p) continue;
      const on = visibleNode(nid);
      n.el.classList.toggle("is-off", !on);
      if (!on) continue;
      const isHot = !!hot && (hot.has(nid) || hot.has((n.el as SVGElement).dataset.sel ?? ""));
      n.el.classList.toggle("is-hot", isHot);
      n.el.classList.toggle("is-sel", nid === st.node || (n.el as SVGElement).dataset.sel === st.node);
      n.el.classList.toggle("is-out", n.kind === "post" && filtering() && !passes(nid));
      const fam = n.kind === "product" ? (m.node.get(nid) as ProductNode).family : null;
      n.el.classList.toggle("is-tone", !!fam && fam === hf && (isHot || !!st.focus));
      const sc = n.kind === "post" || n.kind === "joint" || n.kind === "company" ? ns * (isHot && n.kind === "post" ? 1.4 : 1) : 1;
      n.el.setAttribute("transform", `translate(${sx(p).toFixed(1)} ${sy(p).toFixed(1)})${sc !== 1 ? ` scale(${sc.toFixed(3)})` : ""}`);
    }
    // 광채: 가리킨 게시물·사람, 없으면 고른 게시물·사람(8-9)
    const haloId = (() => {
      for (const c of [hover, st.node]) {
        if (!c) continue;
        const kind = m.node.get(c)?.kind;
        if (kind === "post" && visibleNode(c)) return c;
        if (kind === "influencer") {
          const g = groups.find((x) => x.person === c && visibleNode(x.id));
          if (g) return g.id;
        }
      }
      return null;
    })();
    const hp = haloId ? P.get(haloId) : null;
    haloAt.classList.toggle("is-on", !!hp && !(haloId && filtering() && NODE.get(haloId)?.kind === "post" && !passes(haloId)));
    if (hp && haloId) {
      const pn = m.node.get(haloId) as PostNode | undefined;
      const r = pn?.kind === "post" ? markR(pn) * ns * (hot?.has(haloId) ? 1.4 : 1) + 7 : 3 * ns + 7;
      halo.setAttribute("r", r.toFixed(1));
      haloAt.setAttribute("transform", `translate(${sx(hp).toFixed(1)} ${sy(hp).toFixed(1)})`);
      haloAt.style.setProperty("--tone", NODE.get(haloId)!.el.style.getPropertyValue("--tone"));
    }
    flowN = 0;
    const idKind = id ? m.node.get(id)?.kind : undefined;
    const pathHot = idKind === "post" || idKind === "influencer" || idKind === "tag";
    // 제품을 가리키거나 고르면 갈래 전체가 강조라 선을 굵히지 않고 기본보다 조금만 진하게(CSS .is-fam)
    svg.classList.toggle("is-fam", idKind === "product");
    for (const e of edges) {
      const on = edgeOn(e, hot, id);
      e.el.classList.toggle("is-off", !on);
      if (!on) continue;
      const pts = e.ids.map((x) => {
        const p = P.get(x)!;
        return [sx(p), sy(p)] as XY;
      });
      // 가리킴 경로(8-9): 회사 → 제품(carry), 제품 갈래 → 사람 → 게시물(feat). 게시물을 가리키면 그 게시물 가지 하나만
      const isHot =
        !!hot &&
        (e.kind === "feat" ? hot.has(e.b) && (idKind !== "post" || e.b === id) : e.kind === "carry" ? hot.has(e.b) : hot.has(e.a) && hot.has(e.b));
      e.el.classList.toggle("is-hot", isHot);
      // 흐름은 경로(게시물·사람·주제를 가리키거나 고름)에만. 제품을 고르면 갈래 전체가 강조라 흐름 없이 진한 선만(8-9)
      const flow = isHot && pathHot && flowN < 60 && !motion.still && !drawing.has(e.el);
      if (flow) flowN++;
      e.el.classList.toggle("is-flow", flow);
      e.el.setAttribute("d", bundlePath(pts, e.beta));
    }
    // 같은 사람 실(고리 위 호)
    const ring = !st.focus;
    const rr = R * k;
    const cx = cam.c.ox - cam.c.x * k;
    const cy = cam.c.oy - cam.c.y * k;
    for (const a of arcs) {
      a.el.classList.toggle("is-off", !ring);
      if (!ring) continue;
      const a0 = ang(LT.slot[a.g.posts[0]]);
      let a1 = ang(LT.slot[a.g.posts[a.g.posts.length - 1]]);
      if (a1 < a0) a1 += 2 * Math.PI;
      a.el.classList.toggle("is-hot", !!hot && hot.has(a.g.person));
      a.el.setAttribute("d", `M${(cx + rr * Math.cos(a0)).toFixed(1)},${(cy + rr * Math.sin(a0)).toFixed(1)}A${rr.toFixed(1)},${rr.toFixed(1)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${(cx + rr * Math.cos(a1)).toFixed(1)},${(cy + rr * Math.sin(a1)).toFixed(1)}`);
    }
    emptyArc.classList.toggle("is-off", !ring || !empty.length);
    if (ring) {
      const [e0, e1] = [ang(LT.empty[0]), ang(LT.empty[1])];
      emptyArc.setAttribute("d", `M${(cx + rr * Math.cos(e0)).toFixed(1)},${(cy + rr * Math.sin(e0)).toFixed(1)}A${rr.toFixed(1)},${rr.toFixed(1)} 0 0 1 ${(cx + rr * Math.cos(e1)).toFixed(1)},${(cy + rr * Math.sin(e1)).toFixed(1)}`);
    }
    drawLabels(hot);
    // 키보드 초점 고리
    const f = buttons.focusedId;
    const fid = f ? (groups.find((g) => g.person === f && visibleNode(g.id))?.id ?? f) : null;
    const fp = fid ? P.get(fid) : null;
    if (fp && fid && visibleNode(fid)) {
      const n = NODE.get(fid)!;
      let w = 24;
      let h = 24;
      if (n.w) {
        w = n.w + 8;
        h = 32;
      }
      const t = m.node.get(fid);
      if (t?.kind === "tag") {
        const fs = tagFs(t, W < 640);
        w = textW(t.name, `600 ${fs}px ${FONT}`) + 14;
        h = fs + 12;
      }
      kf.setAttribute("x", (sx(fp) - w / 2).toFixed(1));
      kf.setAttribute("y", (sy(fp) - h / 2).toFixed(1));
      kf.setAttribute("width", String(w));
      kf.setAttribute("height", String(h));
      kf.classList.add("is-on");
    } else kf.classList.remove("is-on");
  };
  const drawLabels = (hot: Set<string> | null) => {
    const k = cam.c.k;
    const slotPx = ((2 * Math.PI * R) / Math.max(1, (LT as { total?: number }).total ?? 100)) * k;
    const moving = animOn;
    // 고리(전체) 이름표는 수평 글자(8-3 C6). 고리 바깥 방향으로 두고, 우선순위 순으로 겹치지 않는 자리(그 자리, 한 줄 더 바깥)를 찾고 없으면 뺀다(5절)
    interface Cand { l: Lab; text: string; font: string; x: number; y: number; ux: number; uy: number; steps: number[]; prio: number; force: boolean }
    const cands: Cand[] = [];
    const blocked: Array<[number, number, number, number]> = [];
    const tight = tightNow();
    const lfs = tight ? 12 : 13;
    svg.classList.toggle("is-tight", tight);
    // 줄여도 네 글자 이상 남을 때만 단다("뷰티패…" 같은 조각은 빼고 나머지 이름은 노드 단추·패널에)
    const fitOk = (s: string, t: string) => t === s || Array.from(t).length >= 5;
    for (const l of LABEL) {
      let on = false;
      if (l.kind === "note") {
        const p = P.get(l.id);
        on = !!p && !moving && (l.id === "note:empty" ? !st.focus && W >= 640 : !st.focus || l.id === `note:${st.focus}`);
        if (on) {
          const ns = noteSize(l.id);
          setNote(l.id, l.el, ns.lines, sx(p!), sy(p!));
          l.el.setAttribute("transform", `translate(${sx(p!).toFixed(1)} ${sy(p!).toFixed(1)})`);
          l.el.setAttribute("text-anchor", "middle");
          blocked.push([sx(p!) - ns.w / 2 - 2, sy(p!) - 12, ns.w + 4, ns.h + 2]);
        } else setNote(l.id, l.el, null);
      } else if (l.kind === "inf") {
        const g = groups.find((x) => x.id === l.id)!;
        if (!st.focus) {
          // 고른·가리킨 사람은 늘 단다. 이웃(가리킨 게시물의 사람 등)과 나머지는 빈자리가 있을 때만(8-9: 좁은 판도 자리가 있으면 단다, 칸 폭 조건 없음)
          const self = st.node === g.person || hover === g.person;
          const near = !!hot?.has(g.person);
          if (!moving && !st.topic) {
            const a = ang(LT.slot[g.id]);
            const rr = R * k + 12;
            const font = `500 ${lfs}px ${FONT}`;
            const x = cam.c.ox - cam.c.x * k + rr * Math.cos(a);
            // 판 가장자리까지 남은 폭에 맞춰 줄인다(좁은 판에서 이름 일부라도)
            const room = Math.min(160, Math.cos(a) >= 0 ? W - 6 - x : x - 6);
            const name = m.node.get(g.person)!.name;
            const text = fitText(name, self ? Math.max(room, 60) : room, font);
            if (self || (room >= 40 && fitOk(name, text)))
              cands.push({ l, text, font, x, y: cam.c.oy - cam.c.y * k + rr * Math.sin(a), ux: Math.cos(a), uy: Math.sin(a), steps: [0, 14], prio: st.node === g.person ? 100 : self ? 95 : near ? 85 : 20 + g.posts.length, force: self });
          }
        } else if (g.fam === st.focus && tree && !moving) {
          on = true;
          const p = P.get(g.id)!;
          // 넓은 나무: 배지 아래 안내 글자("34건 모두 함께 나옴")와 같은 줄이면 그 오른쪽 끝까지 줄인다(1024 EG200 펼침에서 겹치던 것, 8-9)
          let maxW = tree.wide ? 150 : W - 64;
          const nt = tree.wide ? notes.find((x) => x.id === `note:${st.focus}`) : undefined;
          const np = nt ? P.get(nt.id) : undefined;
          if (np && Math.abs(sy(p) - (sy(np) - 4)) < 18) maxW = Math.min(maxW, sx(p) - 12 - (sx(np) + noteSize(nt!.id).w / 2) - 8);
          l.el.textContent = fitText(m.node.get(g.person)!.name, Math.max(24, maxW), `500 13px ${FONT}`);
          l.el.setAttribute("transform", `translate(${(sx(p) + (tree.wide ? -12 : 0)).toFixed(1)} ${(sy(p) + (tree.wide ? 0 : -17)).toFixed(1)})`);
          l.el.setAttribute("text-anchor", tree.wide ? "end" : "start");
          l.el.setAttribute("dy", "0.35em");
        }
      } else {
        const p = P.get(l.id)!;
        const fam = famOf.get(l.id);
        if (st.focus && fam === st.focus && tree && !moving) {
          on = true;
          const xT = sx(p) + 12;
          if (l.kind === "post") {
            const metaX = W - 24;
            const max = tree.wide ? metaX - 96 - xT : W - 16 - xT - 80;
            l.el.textContent = fitText((m.node.get(l.id) as PostNode).name, Math.max(60, max), `400 13px ${FONT}`);
            l.el.setAttribute("transform", `translate(${xT.toFixed(1)} ${sy(p).toFixed(1)})`);
            l.el.setAttribute("text-anchor", "start");
          } else {
            l.el.setAttribute("transform", `translate(${(W - 16).toFixed(1)} ${sy(p).toFixed(1)})`);
            l.el.setAttribute("text-anchor", "end");
          }
          l.el.setAttribute("dy", "0.35em");
        } else if (!st.focus && l.kind === "post" && !moving && (slotPx >= 30 || hover === l.id || st.node === l.id) && !(filtering() && !passes(l.id))) {
          const a = ang(LT.slot[l.id]);
          const force = hover === l.id || st.node === l.id;
          const pn = m.node.get(l.id) as PostNode;
          const font = `400 ${lfs}px ${FONT}`;
          const x = sx(p) + Math.cos(a) * 12;
          const room = Math.min(260, Math.cos(a) >= 0 ? W - 6 - x : x - 6);
          cands.push({ l, text: fitText(pn.name, Math.max(room, 60), font), font, x, y: sy(p) + Math.sin(a) * 12, ux: Math.cos(a), uy: Math.sin(a), steps: [0, 16, 32], prio: st.node === l.id ? 100 : force ? 98 : 10 + likeShare(m, pn), force });
        }
        if (filtering() && !passes(l.id)) on = false;
      }
      l.el.classList.toggle("is-off", !on);
    }
    if (!cands.length) return;
    // 판 조작 단추(움직임 멈추기·확대·맞춤) 자리도 막는다(좁은 판에서 고리 아래 이름표가 단추 밑으로 들어가지 않게)
    const placed: Array<[number, number, number, number]> = [...blocked, ...ctlBox];
    const free = (x: number, y: number, w: number, h: number) => x >= 4 && y >= 4 && x + w <= W - 4 && y + h <= H - 4 && placed.every(([a, b, c, d]) => x >= a + c || x + w <= a || y >= b + d || y + h <= b);
    for (const [id, n] of NODE) if (n.kind === "product" && n.w && visibleNode(id)) placed.push([sx(P.get(id)!) - n.w / 2 - 2, sy(P.get(id)!) - 14, n.w + 4, 28]);
    for (const c of cands.sort((a, b) => b.prio - a.prio)) {
      const w = textW(c.text, c.font);
      const right = c.ux >= 0;
      let at: [number, number] | null = null;
      // 고른·가리킨 노드도 빈자리를 먼저 찾고, 없으면 첫 자리에 겹쳐 단다(5절)
      for (const d of c.steps) {
        const x = c.x + c.ux * d;
        const y = c.y + c.uy * d;
        if (free(right ? x : x - w, y - 9, w, 18)) {
          at = [x, y];
          break;
        }
      }
      if (!at && c.force) at = [c.x, c.y];
      if (!at) continue;
      // 가리키거나 고른 것과 상관없는 이름표는 흐리게(8-9)
      const who = c.l.kind === "inf" ? groups.find((g) => g.id === c.l.id)!.person : c.l.id;
      c.l.el.classList.toggle("is-dim", !!hot && !hot.has(who));
      placed.push([right ? at[0] : at[0] - w, at[1] - 9, w, 18]);
      c.l.el.textContent = c.text;
      c.l.el.setAttribute("transform", `translate(${at[0].toFixed(1)} ${at[1].toFixed(1)})`);
      c.l.el.setAttribute("text-anchor", right ? "start" : "end");
      c.l.el.setAttribute("dy", "0.35em");
      c.l.el.classList.remove("is-off");
    }
  };

  // ---------- 칸(오른쪽 요약, 좁은 판은 판 아래)
  const bar = (n: number, max: number) => `<span class="gtool__bar" style="--w:${max ? (n / max) * 100 : 0}%"></span>`;
  const renderPane = () => {
    const id = st.node;
    const n = id ? m.node.get(id) : null;
    let html = "";
    if (st.topic && n?.kind === "tag") {
      const t = n as TagNode;
      html = `<h2 class="gtool__h">${esc(t.name)}</h2>${t.avoid ? '<p class="gtool__avoid">회사 피할 표현</p>' : ""}<p class="gtool__lede">게시물 ${t.count}건에 붙은 주제입니다.</p>
        <dl class="gtool__dl">${fams.map((f) => `<div><dt>${esc(familyName(m, f.key))}</dt><dd>${t.by[f.key] ?? 0}건</dd></div>`).join("")}</dl>
        <h3 class="gtool__h3">함께 붙은 태그</h3><ul class="gtool__tags">${coTags(m, t.id, 10).map((c) => `<li><button type="button" class="gtool__link" data-sel="${esc(c.tag.id)}">${esc(c.tag.name)}</button> ${c.n}</li>`).join("")}</ul>`;
    } else if (st.topic) {
      html = `<h2 class="gtool__h">주제</h2><p class="gtool__lede">게시물 2건 이상에 붙은 주제 ${m.tags.length}개${tagsShown.size < m.tags.length ? ` 중 ${tagsShown.size}개(건수가 많은 것과 회사 피할 표현)` : ""}를 원판 안에 놓았습니다.${tagsShown.size < m.tags.length ? " 나머지는 목록으로 보기에서 볼 수 있습니다." : ""} 각 주제는 해당 게시물 가까이에 있고 글자가 클수록 건수가 많습니다. 주제를 고르면 그 게시물로 선이 모입니다.</p>
        <h3 class="gtool__h3">많이 붙은 주제</h3><ul class="gtool__tags">${[...m.tags].sort((a, b) => b.count - a.count).slice(0, 12).map((t) => `<li><button type="button" class="gtool__link" data-sel="${esc(t.id)}">${esc(t.name)}</button> ${t.count}</li>`).join("")}</ul>`;
    } else if (st.focus) {
      const f = m.family.get(st.focus)!;
      const prods = f.products.map((x) => m.node.get(x) as ProductNode);
      const img = prods.find((p) => p.image)?.image;
      const per = m.data.periods.map((pe) => ({ pe, n: f.posts.filter((x) => (m.node.get(x) as PostNode).period === pe.n).length }));
      const maxPer = Math.max(...per.map((x) => x.n));
      html = `<div class="gtool__crumb"><button type="button" class="gtool__btn" data-out>전체로</button></div>
        <h2 class="gtool__h">${esc(familyName(m, f.key))}</h2>
        ${img ? `<img class="gtool__photo" src="${ctx.media(img.m, "480.webp")}" width="${img.w}" height="${img.h}" alt="" loading="lazy">` : ""}
        <dl class="gtool__dl"><div><dt>게시물</dt><dd>${f.posts.length}건</dd></div><div><dt>인플루언서</dt><dd>${f.people.length}명</dd></div></dl>
        <h3 class="gtool__h3">구간별</h3><ul class="gtool__bars">${per.map((x) => `<li><span>${esc(periodLabel(m, x.pe.n))}</span>${bar(x.n, maxPer)}<b>${x.n}</b></li>`).join("")}</ul>
        <h3 class="gtool__h3">인플루언서별 게시물</h3><ul class="gtool__who">${groups
          .filter((g) => g.fam === f.key)
          .map((g) => `<li><button type="button" class="gtool__row" data-sel="${g.person}" data-hot="${g.person}"><b>${esc(m.node.get(g.person)!.name)}</b><span>${g.posts.map((p) => esc(FORMAT_SHORT[(m.node.get(p) as PostNode).format] ?? "")).join(", ")}</span></button></li>`)
          .join("")}</ul>`;
    } else {
      const rows = fams
        .flatMap((f) => f.products.map((x) => m.node.get(x) as ProductNode))
        .map((p) => {
          const ps = postsOf(m, p.id);
          const people = new Set(ps.map((x) => x.influencer)).size;
          const byF = FILTER_FORMATS.map((fm) => ({ fm, n: ps.filter((x) => x.format === fm).length }));
          const mx = Math.max(...byF.map((x) => x.n));
          return `<li class="gtool__prod"><button type="button" class="gtool__row" data-sel="${p.id}" data-hot="${p.id}"><span class="gtool__tone" style="background:var(--data-${p.tone})"></span><b>${esc(productName(p))}</b><span>${p.count}건, ${people}명</span></button>
            <ul class="gtool__bars is-fmt">${byF.map((x) => `<li><span>${esc(FORMAT_SHORT[x.fm])}</span>${bar(x.n, mx)}<b>${x.n}</b></li>`).join("")}</ul></li>`;
        })
        .join("");
      const topics = fams.map((f) => `<li><span>${esc(familyName(m, f.key))}</span> ${topTags(m, f.key, 4).map((t) => `<button type="button" class="gtool__link" data-sel="${esc(t.id)}">${esc(t.name)}</button>`).join(", ")}</li>`).join("");
      html = `<h2 class="gtool__h">제품별 요약</h2><p class="gtool__lede">협찬 게시물 ${m.posts.length}건입니다. 제품을 고르면 그 제품의 인플루언서와 게시물을 펼쳐 보여 줍니다.</p>
        <ul class="gtool__prods">${rows}${empty.length ? `<li class="gtool__prod is-none"><span class="gtool__row is-static"><span class="gtool__tone is-none"></span><b>${esc([...new Set(empty.map((p) => p.category))].join(", "))} ${empty.length}종</b><span>0건</span></span></li>` : ""}</ul>
        <h3 class="gtool__h3">자주 붙은 주제</h3><ul class="gtool__plain">${topics}</ul>
        <h3 class="gtool__h3">종합 페이지</h3><ul class="gtool__plain">${m.overviews.map((o) => `<li><a href="${esc(o.href)}">${esc(o.name)}</a> <span>근거 ${o.count}건</span></li>`).join("")}</ul>`;
    }
    pane.innerHTML = html;
  };
  pane.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-out]")) return ctx.setState({ focus: null, node: null, panel: false });
    const sel = t.closest<HTMLElement>("[data-sel]")?.dataset.sel;
    if (sel) ctx.select(sel);
  });
  pane.addEventListener("pointerover", (e) => {
    const h = (e.target as HTMLElement).closest<HTMLElement>("[data-hot]")?.dataset.hot ?? null;
    if (h !== hover) {
      hover = h;
      loop.kick();
    }
  });
  pane.addEventListener("pointerleave", () => {
    hover = null;
    loop.kick();
  });

  // ---------- 칩(막대 칸)
  const renderChips = () => {
    const slot = ctx.barSlot;
    const fm = FILTER_FORMATS.map((f) => `<button type="button" class="gchip" data-fmt="${f}" aria-pressed="${String(st.fmt.includes(f))}">${esc(FORMAT_SHORT[f])}</button>`).join("");
    const pe = m.data.periods.map((p) => `<button type="button" class="gchip" data-period="${p.n}" aria-pressed="${String(st.period === p.n)}" title="${esc(periodLabel(m, p.n))}">${p.n}구간</button>`).join("");
    const n = m.posts.filter((p) => passes(p.id)).length;
    slot.innerHTML = `<div class="gchips" role="group" aria-label="형식">${fm}</div><div class="gchips" role="group" aria-label="구간">${pe}</div>${filtering() ? `<span class="gchips__n" aria-live="polite">게시물 ${m.posts.length}건 중 ${n}건</span><button type="button" class="gchips__clear" data-clear>지우기</button>` : ""}`;
    slot.hidden = false;
  };
  const onChip = (e: Event) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!t) return;
    if (t.dataset.fmt) {
      const f = t.dataset.fmt;
      ctx.setState({ fmt: st.fmt.includes(f) ? st.fmt.filter((x) => x !== f) : [...st.fmt, f] });
    } else if (t.dataset.period) {
      const p = Number(t.dataset.period);
      ctx.setState({ period: st.period === p ? null : p });
    } else if (t.dataset.clear !== undefined) ctx.setState({ fmt: [], period: null });
  };
  ctx.barSlot.addEventListener("click", onChip);

  // ---------- 입력
  const order = [...m.products.map((p) => p.id), ...fams.flatMap((f) => f.people), ...fams.flatMap((f) => f.posts), ...m.tags.map((t) => t.id), company].filter((v, i, a) => a.indexOf(v) === i);
  const buttons = new NodeButtons(stage, m, {
    screen: (id) => {
      const nid = m.node.get(id)?.kind === "influencer" ? groups.find((g) => g.person === id && visibleNode(g.id))?.id : id;
      const p = nid ? P.get(nid) : null;
      return p && nid && visibleNode(nid) ? { id, x: sx(p), y: sy(p) } : null;
    },
    select: (id) => ctx.select(id === st.node && !st.focus ? null : id),
    focus: () => loop.kick(),
  });
  const syncButtons = () => {
    buttons.sync(order, (id) => {
      const n = m.node.get(id);
      if (n?.kind === "influencer") return groups.some((g) => g.person === id && visibleNode(g.id));
      return visibleNode(id);
    });
    buttons.setPressed(st.node);
  };
  const unbind = bindPointer(board, cam, {
    change: () => loop.kick(),
    tap: (_x, _y, e) => {
      const g = (e.target as Element).closest?.("[data-id]") as SVGElement | null;
      const id = g && !g.classList.contains("is-off") ? (g.dataset.sel ?? g.dataset.id!) : null;
      ctx.select(id && id === st.node && !st.focus ? null : id);
    },
  });
  const over = (e: Event) => {
    if ((e as PointerEvent).pointerType !== "mouse") return;
    const g = (e.target as Element).closest?.("[data-id]") as SVGElement | null;
    const id = g && !g.classList.contains("is-off") ? (g.dataset.sel ?? g.dataset.id!) : null;
    if (id !== hover) {
      hover = id;
      loop.kick();
    }
  };
  svg.addEventListener("pointerover", over);
  svg.addEventListener("pointerleave", () => {
    hover = null;
    loop.kick();
  });

  const loop = frameLoop((now) => {
    let busy = false;
    if (animOn) {
      const t = (now - animT0) / 1000;
      let done = true;
      for (const p of P.values()) {
        const tt = Math.max(0, t - p.d / 1000);
        const s = spring(tt);
        p.x = p.fx + (p.tx - p.fx) * s;
        p.y = p.fy + (p.ty - p.fy) * s;
        p.ox = p.fox + (p.tox - p.fox) * s;
        p.oy = p.foy + (p.toy - p.foy) * s;
        if (tt < 0.75) done = false;
      }
      if (done) {
        for (const p of P.values()) {
          p.x = p.tx;
          p.y = p.ty;
          p.ox = p.tox;
          p.oy = p.toy;
        }
        animOn = false;
        svg.classList.remove("is-moving");
      } else busy = true;
    }
    if (cam.step(now)) busy = true;
    draw();
    return busy;
  });

  // ---------- 맞춤
  // 고리 보기의 맞춤 배율. 판의 좌표는 배율을 따라 줄지만 글자는 화면 크기라 태그 겹침 풀기도 이 배율로 잰다(ringLayout, 8-6)
  const ringFit = () => {
    const bw = boardW();
    const bh = boardH();
    const ins = ctx.insets();
    const narrow = narrowNow();
    const paneRight = narrow ? 0 : stage.getBoundingClientRect().right - board.getBoundingClientRect().right;
    const right = Math.max(0, ins.right - paneRight);
    // 고리 바깥 이름표는 화면 글자 크기라 배율과 따로 자리를 남긴다(가로 170px, 세로 150px, 좁은 판 36px).
    // 좁은 판은 화면 폭이 아니라 판 폭(< 640, ringRadius·ringLayout과 같은 기준)으로 본다. 768·820 세로 태블릿에서 판이 480~532px인데
    // 넓은 판 여백(170px)을 남겨 고리가 지름 84~136px로 작아지고 제품 배지가 겹치던 것(8-6)
    // 8-9: 좁은 판도 고리 밖 사람 이름 일부가 들어가게 가로 여백 36 → 48px(375에서 화면 고리 반지름 약 137 → 125px)
    const tight = narrow || bw < 640;
    const lx = tight ? 48 : 170;
    // 세로 여백 150 → 64px(8-9): 이름표가 수평(8-3 C6)이라 고리 위아래에는 한 줄 높이만 있으면 된다. 1440 고리 반지름 190 → 237px
    const ly = tight ? 40 : 64;
    const pad = tight ? 14 : 28;
    const aw = bw - right - 2 * pad;
    const ah = bh - (narrow ? 0 : ins.bottom) - 2 * pad;
    const k = clamp(Math.min((aw / 2 - lx) / R, (ah / 2 - ly) / R, 1), 0.2, 1);
    return { k, ox: pad + aw / 2, oy: pad + ah / 2 };
  };
  const fitCam = (): ReturnType<typeof Camera.fit> => {
    const bw = boardW();
    const bh = boardH();
    if (st.focus && tree) {
      const tall = tree.bottom - (tree.top - 40) > bh;
      return { k: 1, x: 0, y: tall ? tree.top - 40 + bh / 2 : 0, ox: bw / 2, oy: bh / 2 };
    }
    const { k, ox, oy } = ringFit();
    return { k, x: 0, y: 0, ox, oy };
  };
  // 판 조작 단추 상자(판 기준). 판 크기가 바뀔 때만 잰다(그리기마다 재면 배치를 강제한다)
  let ctlBox: Array<[number, number, number, number]> = [];
  const measureCtl = () => {
    const c = document.querySelector<HTMLElement>(".gctl");
    const r = c?.getBoundingClientRect();
    const b = board.getBoundingClientRect();
    ctlBox = r && r.width && r.height && r.bottom > b.top && r.top < b.bottom ? [[r.left - b.left - 4, r.top - b.top - 4, r.width + 8, r.height + 8]] : [];
  };
  let badgeTight = tightNow();
  const redrawBadges = () => {
    badgeTight = tightNow();
    for (const p of m.products) {
      const n = NODE.get(p.id)!;
      n.w = drawBadge(p, n.el);
    }
  };
  const resize = () => {
    W = boardW();
    H = boardH();
    boardWc = W;
    if (tightNow() !== badgeTight) redrawBadges();
    measureCtl();
    applyLayout(layoutNow(), false);
    cam.set(fitCam());
    // 원판에 싣는 태그 수가 판 크기를 따르므로 주제 설명도 다시 쓴다(8-6)
    if (st.topic && !st.node) renderPane();
    loop.kick();
  };

  // ---------- 움직임(8-9)
  // 가지 그리기: pathLength=1로 길이를 맞추고 stroke-dashoffset 1 → 0(17절, 이 화면만 허용). 끝나면 pathLength를 떼어
  // 다른 점선(carry 2 3, 흐름 10 6)이 원래 길이로 돌아오게 한다
  const drawing = new Set<SVGElement>();
  let drawTimer = 0;
  const growEdges = (list: Array<{ el: SVGElement; delay: number }>, cls: string, ms: number) => {
    for (const { el: e, delay } of list) {
      e.setAttribute("pathLength", "1");
      e.style.setProperty("--dd", `${Math.round(delay)}ms`);
      e.classList.add(cls);
      drawing.add(e);
    }
    window.clearTimeout(drawTimer);
    drawTimer = window.setTimeout(endDraw, ms);
  };
  const endDraw = () => {
    for (const e of drawing) {
      e.removeAttribute("pathLength");
      e.classList.remove("is-draw", "is-grow");
    }
    drawing.clear();
    svg.classList.remove("enter");
    loop.kick();
  };
  // 12시부터 시계 방향 비율(0~1)
  const clockF = (id: string) => {
    const a = ang(LT.slot[id]);
    return ((((a + Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI);
  };
  // 들어오기(약 1.2초, 세션 한 번): 가지가 가운데에서 12시부터 시계 방향으로 자라고(80~1000ms), 끝에 게시물 표식이 피어난다(440~1120ms).
  // 사람 고리는 가지가 지날 때, 제품 이름표는 처음 300ms, 이름은 900ms부터. 줄이기·움직임 멈추기면 하지 않는다
  if (motion.firstEnter && !motion.reduced && !motion.still && !st.focus && !st.node) {
    svg.classList.add("enter");
    const list: Array<{ el: SVGElement; delay: number }> = [];
    const first = new Map<string, number>();
    for (const p of m.posts) {
      const dd = 80 + clockF(p.id) * 380;
      list.push({ el: featOf.get(p.id)!.el, delay: dd });
      NODE.get(p.id)!.el.style.setProperty("--d", `${Math.round(dd + 360)}ms`);
      const g = groupOf.get(p.id)!;
      first.set(g, Math.min(first.get(g) ?? Infinity, dd));
    }
    for (const g of groups) NODE.get(g.id)!.el.style.setProperty("--d", `${Math.round((first.get(g.id) ?? 0) + 220)}ms`);
    for (const a of arcs) list.push({ el: a.el, delay: (first.get(a.g.id) ?? 0) + 300 });
    growEdges(list, "is-grow", 1500);
  }
  // 갈래 펼침·복귀: 보이는 가지를 위에서 아래 순(스프링 지연 p.d와 같게)으로 다시 그린다
  const regrow = () => {
    if (motion.reduced || motion.still) return;
    const list: Array<{ el: SVGElement; delay: number }> = [];
    for (const p of m.posts) if (!st.focus || famOf.get(p.id) === st.focus) list.push({ el: featOf.get(p.id)!.el, delay: 120 + (P.get(p.id)?.d ?? 0) * 1.6 });
    growEdges(list, "is-draw", 1100);
  };
  // 60초 동안 입력이 없거나 탭이 숨으면 흐름·광채 CSS 움직임을 멈춘다(17절. rAF는 frameLoop가 숨은 탭에서 멈춘다)
  let idleTimer = 0;
  const wake = () => {
    svg.classList.remove("is-idle");
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => svg.classList.add("is-idle"), 60000);
  };
  const onVis = () => (document.hidden ? svg.classList.add("is-idle") : wake());
  stage.addEventListener("pointermove", wake, { passive: true });
  stage.addEventListener("pointerdown", wake, { passive: true });
  stage.addEventListener("keydown", wake);
  document.addEventListener("visibilitychange", onVis);
  wake();
  const syncMotionCls = () => svg.classList.toggle("is-still", motion.still || motion.reduced);
  syncMotionCls();

  // ---------- 시작
  renderChips();
  renderPane();
  W = boardW();
  H = boardH();
  boardWc = W;
  applyLayout(layoutNow(), false);
  cam.set(fitCam());
  syncButtons();
  // 글꼴을 받기 전에 잰 배지 폭은 좁다: 받은 뒤 다시 그리고 다시 놓는다
  let alive = true;
  document.fonts?.ready.then(() => {
    if (!alive) return;
    resetTextW();
    redrawBadges();
    resize();
  });
  ctx.onMotion((mo) => {
    motion = mo;
    syncMotionCls();
    if (mo.still || mo.reduced) endDraw();
    loop.kick();
  });
  measureCtl();
  loop.kick();

  return {
    update(state, prev) {
      st = state;
      if (state.fmt.join() !== prev.fmt.join() || state.period !== prev.period) renderChips();
      renderPane();
      if (state.focus !== prev.focus || state.topic !== prev.topic) {
        applyLayout(layoutNow(), true);
        cam.set(fitCam(), motion.reduced ? 0 : 420);
        if (state.focus !== prev.focus) regrow();
      }
      syncButtons();
      loop.kick();
    },
    focusNode(id) {
      buttons.focus(id);
    },
    zoom(f) {
      cam.set(cam.zoomAt(f, boardW() / 2, boardH() / 2), motion.reduced ? 0 : 420);
      loop.kick();
    },
    fit() {
      cam.set(fitCam(), motion.reduced ? 0 : 420);
      loop.kick();
    },
    resize,
    destroy() {
      alive = false;
      loop.stop();
      unbind();
      window.clearTimeout(drawTimer);
      window.clearTimeout(idleTimer);
      document.removeEventListener("visibilitychange", onVis);
      ctx.barSlot.removeEventListener("click", onChip);
      stage.classList.remove("gtool");
    },
    settle() {
      window.clearTimeout(drawTimer);
      endDraw();
      for (const p of P.values()) {
        p.x = p.tx;
        p.y = p.ty;
        p.ox = p.tox;
        p.oy = p.toy;
      }
      animOn = false;
      svg.classList.remove("is-moving");
      cam.finish();
      draw();
    },
  };
};
