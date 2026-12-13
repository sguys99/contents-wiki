// 도구 보기 (04 6.1 "도구", 4.2, 5, 8, 10, 11, 13, 17절. 시안 graph-v2/v2 graph.js). 무채 고리 + 오른쪽 칸, 사이트 테마.
// 칸 위치(비율)·사람 칸·태그 방향은 빌드 값(layout.tool), 반지름 R·태그 겹침 풀기·나무는 tool-geom.ts.
// 표식은 잉크 세 단계, 제품 색은 가리키거나 고른 갈래에만(15절 11). 형식·구간 필터는 이 보기에서만 적용(8절).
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
  const addE = (kind: Edge["kind"], ids: string[], beta: number, a: string, b: string, fam?: string) => {
    const e = el("path", { class: `e e--${kind}` }, gEdge) as SVGPathElement;
    edges.push({ el: e, kind, ids, beta, a, b, fam });
  };
  const company = m.company[0]?.id ?? "company";
  for (const p of m.products) addE("carry", [company, p.id], 1, company, p.id, p.family ?? undefined);
  for (const p of m.posts) {
    const f = famOf.get(p.id)!;
    addE("feat", [`anc:${f}`, `fam:${f}`, groupOf.get(p.id)!, p.id], 0.86, `fam:${f}`, p.id, f);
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
  const arcs = groups.filter((g) => g.posts.length > 1).map((g) => ({ g, el: el("path", { class: "arc" }, gArc) }));

  // 노드
  const NODE = new Map<string, { el: SVGElement; w?: number; kind: string }>();
  const co = el("g", { class: "n co", "data-id": company }, gNode);
  el("circle", { r: 7 }, co);
  el("circle", { class: "in", r: 2.5 }, co);
  el("circle", { class: "hit", r: 14 }, co);
  NODE.set(company, { el: co, kind: "company" });
  const chipW = (p: ProductNode) => textW(productName(p), `${p.count ? 600 : 500} 13px ${FONT}`) + (p.count ? textW(String(p.count), `450 13px ${FONT}`) + 26 : 0) + 16 + (p.count ? 8 : 0);
  const drawBadge = (p: ProductNode, g: SVGElement) => {
    g.replaceChildren();
    const w = chipW(p);
    const h = 24;
    el("rect", { class: "b", x: -w / 2, y: -h / 2, width: w, height: h, rx: 2 }, g);
    let x = -w / 2 + 8;
    if (p.count) {
      const mk = el("rect", { class: "tone", x: -w / 2 + 6, y: -3, width: 6, height: 6 }, g);
      mk.style.fill = `var(--data-${p.tone})`;
      x += 10;
    }
    el("text", { x, y: 0.5 }, g).textContent = productName(p);
    if (p.count) {
      const lx = x + textW(productName(p), `600 13px ${FONT}`) + 8;
      el("line", { x1: lx, x2: lx, y1: -h / 2 + 5, y2: h / 2 - 5 }, g);
      el("text", { class: "c", x: lx + 7, y: 0.5 }, g).textContent = String(p.count);
    }
    return w;
  };
  for (const p of m.products) {
    const g = el("g", { class: `n badge${p.count ? "" : " badge--empty"}`, "data-id": p.id }, gNode);
    NODE.set(p.id, { el: g, w: drawBadge(p, g), kind: "product" });
  }
  for (const gr of groups) {
    const g = el("g", { class: "n hub", "data-id": gr.id, "data-sel": gr.person }, gNode);
    el("circle", { class: "hit", r: 9 }, g);
    el("circle", { class: "dot", r: 2.2 }, g);
    NODE.set(gr.id, { el: g, kind: "joint" });
  }
  for (const f of fams) {
    const g = el("g", { class: "n famhub" }, gNode);
    el("circle", { r: 1.6 }, g);
    NODE.set(`fam:${f.key}`, { el: g, kind: "hub" });
  }
  for (const p of m.posts) {
    const g = el("g", { class: "n post", "data-id": p.id }, gNode);
    el("circle", { class: "hit", r: 11 }, g);
    const mk = el("g", { class: "mk" }, g);
    const r = markR(p);
    const shade = p.likes == null ? "s3" : likeShare(m, p) > 0.5 ? "s1" : likeShare(m, p) > 0.15 ? "s2" : "s3";
    if (p.format === "carousel") el("rect", { class: `gly ${shade}`, x: -r, y: -r, width: r * 2, height: r * 2, rx: 0.8 }, mk);
    else if (p.format === "reel") el("path", { class: `gly ${shade}`, d: `M${-r * 0.95},${r * 0.85}L0,${-r * 1.1}L${r * 0.95},${r * 0.85}Z` }, mk);
    else el("circle", { class: `gly ${shade}`, r }, mk);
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
      // 작은 고리(320)에서 0.44R은 배지 폭의 절반보다 가까워 왼쪽·오른쪽 갈래 배지가 가운데서 겹친다. 가운데 선에서 6px 떨어질 때까지 바깥으로 민다(화면 px, 8-6)
      const kf = ringFit().k;
      const half = Math.max(...f.products.map((id) => chipW(m.node.get(id) as ProductNode))) / 2 + 6;
      const sx = Math.abs(c[0]) * kf < half ? Math.sign(c[0] || 1) * (half - Math.abs(c[0]) * kf) : 0;
      f.products.forEach((id, i) => {
        T.set(id, c);
        OFF.set(id, [sx, (i - (f.products.length - 1) / 2) * 27]);
      });
      if (notes.some((n) => n.id === `note:${f.key}`)) {
        T.set(`note:${f.key}`, c);
        OFF.set(`note:${f.key}`, [sx, f.products.length * 13.5 + 18]);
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
        const t = notes.find((x) => x.id === id)!.el.textContent ?? "";
        boxes.push({ id, x: x + dx / kf, y: y + dy / kf, w: (textW(t, `400 13px ${FONT}`) + 12) / kf, h: 24 / kf, fixed: true });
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
      const fam = n.kind === "post" ? famOf.get(nid) : n.kind === "product" ? (m.node.get(nid) as ProductNode).family : null;
      n.el.classList.toggle("is-tone", !!fam && fam === hf && (isHot || !!st.focus));
      if (n.kind === "post" && fam) (n.el as SVGElement).style.setProperty("--tone", `var(--data-${(m.node.get(m.family.get(fam)!.products[0]) as ProductNode).tone})`);
      const sc = n.kind === "post" || n.kind === "joint" || n.kind === "company" ? ns * (isHot && n.kind === "post" ? 1.4 : 1) : 1;
      n.el.setAttribute("transform", `translate(${sx(p).toFixed(1)} ${sy(p).toFixed(1)})${sc !== 1 ? ` scale(${sc.toFixed(3)})` : ""}`);
    }
    flowN = 0;
    for (const e of edges) {
      const on = edgeOn(e, hot, id);
      e.el.classList.toggle("is-off", !on);
      if (!on) continue;
      const pts = e.ids.map((x) => {
        const p = P.get(x)!;
        return [sx(p), sy(p)] as XY;
      });
      const isHot = !!hot && hot.has(e.a) && hot.has(e.b) && (e.kind !== "feat" || !id || m.node.get(id)?.kind !== "post" || e.b === id);
      e.el.classList.toggle("is-hot", isHot);
      const tone = e.fam && e.fam === hf && isHot;
      e.el.classList.toggle("is-tone", !!tone);
      if (e.fam) e.el.style.setProperty("--tone", `var(--data-${(m.node.get(m.family.get(e.fam)!.products[0]) as ProductNode).tone})`);
      const flow = isHot && flowN < 60 && !motion.still;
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
    for (const l of LABEL) {
      let on = false;
      if (l.kind === "note") {
        const p = P.get(l.id);
        on = !!p && !moving && (l.id === "note:empty" ? !st.focus && W >= 640 : !st.focus || l.id === `note:${st.focus}`);
        if (on) {
          l.el.setAttribute("transform", `translate(${sx(p!).toFixed(1)} ${sy(p!).toFixed(1)})`);
          l.el.setAttribute("text-anchor", "middle");
          const w = textW(l.el.textContent ?? "", `400 13px ${FONT}`);
          blocked.push([sx(p!) - w / 2 - 2, sy(p!) - 12, w + 4, 18]);
        }
      } else if (l.kind === "inf") {
        const g = groups.find((x) => x.id === l.id)!;
        if (!st.focus) {
          // 좁은 판은 고리 밖 자리가 없어 가리키거나 고른 사람만
          const force = !!hot?.has(g.person) || st.node === g.person;
          if (!moving && ((!narrowNow() && slotPx * g.posts.length >= 14.5) || force) && !st.topic) {
            const a = ang(LT.slot[g.id]);
            const rr = R * k + 14;
            const font = `500 13px ${FONT}`;
            cands.push({ l, text: fitText(m.node.get(g.person)!.name, 160, font), font, x: cam.c.ox - cam.c.x * k + rr * Math.cos(a), y: cam.c.oy - cam.c.y * k + rr * Math.sin(a), ux: Math.cos(a), uy: Math.sin(a), steps: [0, 18], prio: st.node === g.person ? 100 : force ? 90 : 20 + g.posts.length, force });
          }
        } else if (g.fam === st.focus && tree && !moving) {
          on = true;
          const p = P.get(g.id)!;
          l.el.textContent = fitText(m.node.get(g.person)!.name, tree.wide ? 150 : W - 64, `500 13px ${FONT}`);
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
            const metaX = boardW() - 24;
            const max = tree.wide ? metaX - 96 - xT : boardW() - 16 - xT - 80;
            l.el.textContent = fitText((m.node.get(l.id) as PostNode).name, Math.max(60, max), `400 13px ${FONT}`);
            l.el.setAttribute("transform", `translate(${xT.toFixed(1)} ${sy(p).toFixed(1)})`);
            l.el.setAttribute("text-anchor", "start");
          } else {
            l.el.setAttribute("transform", `translate(${(boardW() - 16).toFixed(1)} ${sy(p).toFixed(1)})`);
            l.el.setAttribute("text-anchor", "end");
          }
          l.el.setAttribute("dy", "0.35em");
        } else if (!st.focus && l.kind === "post" && !moving && (slotPx >= 30 || hover === l.id || st.node === l.id) && !(filtering() && !passes(l.id))) {
          const a = ang(LT.slot[l.id]);
          const force = hover === l.id || st.node === l.id;
          const pn = m.node.get(l.id) as PostNode;
          cands.push({ l, text: pn.name, font: `400 13px ${FONT}`, x: sx(p) + Math.cos(a) * 12, y: sy(p) + Math.sin(a) * 12, ux: Math.cos(a), uy: Math.sin(a), steps: [0, 16], prio: st.node === l.id ? 100 : force ? 90 : 10 + likeShare(m, pn), force });
        }
        if (filtering() && !passes(l.id)) on = false;
      }
      l.el.classList.toggle("is-off", !on);
    }
    if (!cands.length) return;
    const placed: Array<[number, number, number, number]> = [...blocked];
    const free = (x: number, y: number, w: number, h: number) => x >= 4 && y >= 4 && x + w <= boardW() - 4 && y + h <= H - 4 && placed.every(([a, b, c, d]) => x >= a + c || x + w <= a || y >= b + d || y + h <= b);
    for (const [id, n] of NODE) if (n.kind === "product" && n.w && visibleNode(id)) placed.push([sx(P.get(id)!) - n.w / 2 - 2, sy(P.get(id)!) - 14, n.w + 4, 28]);
    for (const c of cands.sort((a, b) => b.prio - a.prio)) {
      const w = textW(c.text, c.font);
      const right = c.ux >= 0;
      let at: [number, number] | null = null;
      for (const d of c.steps) {
        const x = c.x + c.ux * d;
        const y = c.y + c.uy * d;
        if (c.force || free(right ? x : x - w, y - 9, w, 18)) {
          at = [x, y];
          break;
        }
      }
      if (!at) continue;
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
    const tight = narrow || bw < 640;
    const lx = tight ? 36 : 170;
    const ly = tight ? 36 : 150;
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
  const resize = () => {
    W = boardW();
    H = boardH();
    applyLayout(layoutNow(), false);
    cam.set(fitCam());
    // 원판에 싣는 태그 수가 판 크기를 따르므로 주제 설명도 다시 쓴다(8-6)
    if (st.topic && !st.node) renderPane();
    loop.kick();
  };

  // ---------- 들어오기(1.5초, 세션 한 번)
  if (motion.firstEnter && !motion.reduced && !st.focus && !st.node) {
    svg.classList.add("enter");
    for (const p of m.posts) {
      const a = ang(LT.slot[p.id]);
      const f = ((((a + Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI);
      (NODE.get(p.id)!.el as SVGElement).style.setProperty("--d", `${Math.round(60 + f * 560)}ms`);
    }
    window.setTimeout(() => svg.classList.remove("enter"), 1700);
  }

  // ---------- 시작
  renderChips();
  renderPane();
  W = boardW();
  H = boardH();
  applyLayout(layoutNow(), false);
  cam.set(fitCam());
  syncButtons();
  // 글꼴을 받기 전에 잰 배지 폭은 좁다: 받은 뒤 다시 그리고 다시 놓는다
  let alive = true;
  document.fonts?.ready.then(() => {
    if (!alive) return;
    resetTextW();
    for (const p of m.products) {
      const n = NODE.get(p.id)!;
      n.w = drawBadge(p, n.el);
    }
    resize();
  });
  ctx.onMotion((mo) => {
    motion = mo;
    loop.kick();
  });
  loop.kick();

  return {
    update(state, prev) {
      st = state;
      if (state.fmt.join() !== prev.fmt.join() || state.period !== prev.period) renderChips();
      renderPane();
      if (state.focus !== prev.focus || state.topic !== prev.topic) {
        applyLayout(layoutNow(), true);
        cam.set(fitCam(), motion.reduced ? 0 : 420);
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
      ctx.barSlot.removeEventListener("click", onChip);
      stage.classList.remove("gtool");
    },
    settle() {
      svg.classList.remove("enter");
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
