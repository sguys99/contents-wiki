// 별자리 보기 (04 6.1 "별자리", 4.2, 5, 10, 11, 13, 17절. 시안 graph-v2/v3). 캔버스 2D 한 장 + 숨긴 노드 단추 + 왼쪽 장부.
// 늘 어두운 방(--g-room-*). 좌표는 빌드 배치(layout.sky land·port)이고 브라우저는 카메라·주제 기둥·움직임만 계산한다.
// 데이터 글자는 모델에서만 온다(14절). 색은 CSS 변수에서 읽는다.
import "../../../styles/graph-sky.css";
import type { MountView, Motion } from "../view-api.ts";
import type { InfluencerNode, PostNode, ProductNode, TagNode, XY } from "../../../lib/graph/types.ts";
import { SKY } from "../../../lib/graph/consts.ts";
import { clip } from "../../../lib/graph/nav.ts";
import { coTags, familyName, periodLabel, postsOf, productName, related, topTags } from "../../../lib/graph/model.ts";
import { Camera, NodeButtons, bindPointer, clamp, easeOut, esc, frameLoop, narrowNow, rgba, seedOf, textW, tokens, type Bounds } from "./kit.ts";

const TOK = ["g-room", "g-room-panel", "g-room-ink", "g-room-ink-2", "g-room-muted", "g-room-focus", "g-room-none", "g-room-danger", "g-room-dawn", "g-room-trofico", "g-room-eg200", "g-room-mg200", "g-room-glow-trofico", "g-room-glow-eg200", "g-room-glow-mg200", "font-body", "font-display"] as const;
const IDLE_MS = 60_000;

interface SNode {
  id: string;
  kind: string;
  x: number;
  y: number;
  r: number;
  seed: number;
  /** 당김 */
  px: number;
  py: number;
  /** 그린 자리(흔들림 + 당김) */
  dx: number;
  dy: number;
  /** 흐림 */
  a: number;
  side?: number;
  top?: boolean;
}

export const mount: MountView = (ctx) => {
  const m = ctx.model;
  const L = m.data.layout.sky;
  const stage = ctx.stage;
  stage.classList.add("gsky");
  const cv = document.createElement("canvas");
  cv.className = "gsky__cv";
  cv.setAttribute("aria-hidden", "true");
  const ledger = document.createElement("div");
  ledger.className = "gsky__ledger";
  stage.append(cv, ledger);
  const g = cv.getContext("2d")!;
  const T = tokens(stage, TOK);
  const SANS = T["font-body"] || "sans-serif";
  const SERIF = T["font-display"] || "serif";
  const tone = (t: string | null) => (t ? T[`g-room-${t}`] : T["g-room-none"]);
  const glow = (t: string | null) => (t ? T[`g-room-glow-${t}`] : T["g-room-ink"]);

  // ---------- 노드
  const N = new Map<string, SNode>();
  const famOfPost = new Map<string, string>();
  const rank = new Map<string, number>();
  const sectorOf = new Map<string, { mid: number; key: string }>();
  for (const f of m.families) {
    f.posts.forEach((id, i) => {
      famOfPost.set(id, f.key);
      rank.set(id, i / f.posts.length);
    });
    for (const s of L.sectors[f.key] ?? []) for (const id of f.posts) if ((m.node.get(id) as PostNode).period === s.period) sectorOf.set(id, { mid: (s.a0 + s.a1) / 2, key: f.key });
  }
  const famProducts = (key: string) => m.family.get(key)?.products ?? [];
  let portrait = false;
  const addNode = (id: string, kind: string, r: number, extra: Partial<SNode> = {}) =>
    N.set(id, { id, kind, x: 0, y: 0, r, seed: seedOf(id), px: 0, py: 0, dx: 0, dy: 0, a: 1, ...extra });
  for (const c of m.company) addNode(c.id, "company", SKY.topR, { top: true });
  for (const p of m.products) addNode(p.id, "product", p.family ? (famProducts(p.family).length > 1 ? SKY.prodR2 : SKY.prodR1) : SKY.topR, { top: !p.family });
  for (const p of m.posts) addNode(p.id, "post", SKY.postR);
  for (const p of m.people) addNode(p.id, "influencer", SKY.personR);
  for (const t of m.tags) addNode(t.id, "tag", 3);
  const place = () => {
    const P = portrait ? L.port : L.land;
    for (const n of N.values()) {
      const xy = P[n.id];
      if (xy) [n.x, n.y] = xy;
    }
  };

  // ---------- 상태
  const cam = new Camera();
  let W = 0;
  let H = 0;
  let dpr = 1;
  let st = ctx.getState();
  let hover: string | null = null;
  let setSel: Set<string> | null = null;
  let motion: Motion = ctx.motion;
  const t0 = performance.now();
  let entering = motion.firstEnter && !motion.reduced;
  let lastInput = performance.now();
  let now = t0;
  let tagLayoutKey = "";
  const imgs = new Map<string, HTMLCanvasElement>();
  const nodeOrder = [
    ...m.products.filter((p) => p.family).map((p) => p.id),
    ...m.families.flatMap((f) => f.posts),
    ...m.families.flatMap((f) => f.people).filter((id, i, a) => a.indexOf(id) === i),
    ...m.company.map((c) => c.id),
    ...m.products.filter((p) => !p.family).map((p) => p.id),
    ...m.tags.map((t) => t.id),
  ];

  const tagCols = () => st.topic && !narrowNow();
  const visible = (id: string) => {
    const n = N.get(id)!;
    if (n.kind === "tag") return tagCols();
    if (st.focus && (n.kind === "post" || n.kind === "influencer")) {
      if (n.kind === "post") return famOfPost.get(id) === st.focus;
      return (m.node.get(id) as InfluencerNode).families.includes(st.focus);
    }
    return true;
  };

  // ---------- 장부
  const renderLedger = () => {
    const nar = narrowNow();
    const pressed = (id: string) => String(st.node === id);
    const dot = (t: string | null) => `<span class="gsky__dot${t ? "" : " is-none"}" style="${t ? `background:${tone(t)}` : ""}"></span>`;
    const empty = m.products.filter((p) => !p.family);
    const bridges = m.people.filter((p) => p.bridge);
    let html = "";
    if (st.focus) {
      const fam = m.family.get(st.focus)!;
      html = `<div class="gsky__back"><button type="button" class="gsky__btn" data-out>전체 별자리로</button><p class="gsky__crumb"><b>${esc(familyName(m, st.focus))}</b> 게시물 ${fam.posts.length}건, ${fam.people.length}명</p></div>`;
    } else if (st.topic) {
      const tags = [...m.tags].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
      const fams = m.families;
      html = `${nar ? "" : `<h2 class="gsky__h">주제</h2><p class="gsky__lede">게시물 2건 이상에 붙은 주제 ${m.tags.length}개입니다. 주제를 고르면 그 주제가 붙은 게시물에 선이 이어집니다.</p>`}
        <div class="gsky__rows gsky__tags">${tags
          .map((t) => {
            const split = fams.map((f) => `<i style="width:${((t.by[f.key] ?? 0) / t.count) * 100}%;background:${tone((m.node.get(f.products[0]) as ProductNode).tone)}"></i>`).join("");
            return `<button type="button" class="gsky__trow" data-sel="${esc(t.id)}" aria-pressed="${pressed(t.id)}"><span class="gsky__tname">${esc(t.name)}${t.avoid ? '<span class="gsky__avoid">회사 피할 표현</span>' : ""}</span><span class="gsky__n">${t.count}</span>${nar ? "" : `<span class="gsky__split" aria-hidden="true">${split}</span>`}</button>`;
          })
          .join("")}</div>`;
    } else {
      const rows = [...m.families]
        .sort((a, b) => a.side - b.side)
        .flatMap((f) => f.products.map((id) => m.node.get(id) as ProductNode))
        .map((p) => {
          const fam = m.family.get(p.family!)!;
          const people = new Set(postsOf(m, p.id).map((x) => x.influencer)).size;
          const together = fam.products.length > 1 && fam.posts.every((id) => (m.node.get(id) as PostNode).products.length === fam.products.length);
          const sub = together && p.id === fam.products[0]
            ? `${people}명. ${fam.posts.length}건 모두 ${fam.products.slice(1).map((x) => productName(m.node.get(x) as ProductNode)).join("·")}도 함께 나옵니다`
            : `${people}명. 자주 붙은 주제는 ${topTags(m, p.family!, 3).map((t) => t.name).join(", ")}`;
          return `<button type="button" class="gsky__row" data-sel="${p.id}" aria-pressed="${pressed(p.id)}">${dot(p.tone)}<span class="gsky__name">${esc(productName(p))}</span><span class="gsky__n">${p.count}건</span>${nar ? "" : `<span class="gsky__sub">${esc(sub)}</span>`}</button>`;
        })
        .join("");
      const none = empty.length
        ? `<button type="button" class="gsky__row is-none" data-sel="${empty[0].id}" aria-pressed="${pressed(empty[0].id)}">${dot(null)}<span class="gsky__name">${nar ? "발사믹" : `${esc(empty[0].category || "")} ${empty.length}종`}</span><span class="gsky__n">0건</span>${nar ? "" : `<span class="gsky__sub">${esc([...new Set(empty.map((p) => p.brand))].join(", "))}. 아직 협찬 게시물이 없습니다</span>`}</button>`
        : "";
      html = `${nar ? "" : `<h2 class="gsky__h">제품별 인플루언서와 게시물</h2><p class="gsky__lede">협찬 게시물 ${m.posts.length}건을 제품별 별자리로 묶었습니다. 사진은 게시물, 작은 점은 인플루언서입니다.</p>`}
        <div class="gsky__rows">${rows}${none}</div>
        ${bridges.length && !nar ? `<p class="gsky__note">${bridges.length}명은 두 제품을 모두 다뤘습니다. <button type="button" class="gsky__link" data-bridge aria-pressed="${String(!!setSel)}">이 ${bridges.length}명 보기</button></p>` : ""}`;
    }
    ledger.innerHTML = html;
    ledger.classList.toggle("is-compact", !!st.focus);
    ledger.classList.toggle("is-topic", st.topic && !st.focus);
  };
  ledger.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const sel = t.closest<HTMLElement>("[data-sel]")?.dataset.sel;
    if (sel) return ctx.select(sel === st.node ? null : sel);
    if (t.closest("[data-out]")) return ctx.setState({ focus: null, node: null, panel: false });
    if (t.closest("[data-bridge]")) {
      setSel = setSel ? null : new Set(m.people.filter((p) => p.bridge).map((p) => p.id));
      renderLedger();
      lastInput = performance.now();
      loop.kick();
    }
  });

  // ---------- 주제 기둥(화면 맞춤 배율에 따라, 3.2)
  const famSize = new Map(m.families.map((f) => [f.key, f.posts.length]));
  const leftKey = m.families.find((f) => f.side < 0)?.key;
  const layoutTags = () => {
    const key = `${W}x${H}|${portrait}`;
    if (key === tagLayoutKey) return;
    tagLayoutKey = key;
    const b = skyBounds();
    const k = fitCam(b, 190, true).k;
    const lean = (t: TagNode) => Object.entries(t.by).reduce((s, [f, n]) => s + ((f === leftKey ? 1 : -1) * n) / (famSize.get(f) || 1), 0);
    const left: TagNode[] = [];
    const right: TagNode[] = [];
    [...m.tags].sort((a, b2) => lean(b2) - lean(a) || a.name.localeCompare(b2.name, "ko")).forEach((t) => (lean(t) > 0 ? left : right).push(t));
    while (left.length > right.length + 2) right.unshift(left.pop()!);
    while (right.length > left.length + 2) left.push(right.shift()!);
    const meanY = (t: TagNode) => {
      const ps = postsOf(m, t.id);
      return ps.reduce((s, p) => s + N.get(p.id)!.y, 0) / (ps.length || 1);
    };
    for (const [side, arr] of [[-1, left], [1, right]] as const) {
      arr.sort((a, c) => meanY(a) - meanY(c) || a.name.localeCompare(c.name, "ko"));
      const step = Math.min(24, (H - 120) / Math.max(1, arr.length)) / k;
      const half = (arr.length - 1) / 2;
      arr.forEach((t, j) => {
        const u = (j - half) / Math.max(half, 1);
        const bulge = ((1 - u * u) * 26) / k;
        const n = N.get(t.id)!;
        n.side = side;
        n.x = (side < 0 ? b.x0 : b.x1) + side * (34 / k + bulge);
        n.y = (b.y0 + b.y1) / 2 + 10 + (j - half) * step;
      });
    }
  };

  // ---------- 카메라
  const skyBounds = (): Bounds => {
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    for (const n of N.values()) {
      if (n.kind === "tag") continue;
      x0 = Math.min(x0, n.x - n.r);
      x1 = Math.max(x1, n.x + n.r);
      y0 = Math.min(y0, n.y - n.r);
      y1 = Math.max(y1, n.y + n.r);
    }
    return { x0: x0 - 10, y0: y0 - 10, x1: x1 + 10, y1: y1 + 34 };
  };
  const ledgerInset = () => {
    const nar = narrowNow();
    const sr = stage.getBoundingClientRect();
    const lr = ledger.getBoundingClientRect();
    if (nar) return { left: 0, top: lr.height ? lr.bottom - sr.top : 0 };
    if (st.focus) return { left: 0, top: lr.height ? lr.bottom - sr.top : 0 };
    return { left: lr.width ? lr.right - sr.left : 0, top: 0 };
  };
  const fitCam = (b: Bounds, sidePx = 0, noPanel = false) => {
    const pi = noPanel ? { left: 0, right: 0, top: 0, bottom: 0 } : ctx.insets();
    const li = ledgerInset();
    const pad = narrowNow() ? 14 : 28;
    const ins = { left: li.left + sidePx, right: pi.right + sidePx, top: li.top, bottom: pi.bottom + (narrowNow() ? (pi.bottom ? 8 : 52) : 40) }; // 좁은 화면에서 시트가 열리면 판 단추를 숨긴다(graph.css, 8-3 C6)
    return Camera.fit(b, W, H, ins, pad);
  };
  const homeCam = () => {
    if (st.focus) {
      const c = L.centers[st.focus];
      const [cx, cy] = portrait ? c.port : c.land;
      const r = c.rInf + 16;
      const lx = narrowNow() ? 20 : 92;
      return fitCam({ x0: cx - r - lx, x1: cx + r + lx, y0: cy - r - 8, y1: cy + r + 12 });
    }
    if (tagCols()) {
      layoutTags();
      const b = skyBounds();
      for (const t of m.tags) {
        const n = N.get(t.id)!;
        b.x0 = Math.min(b.x0, n.x);
        b.x1 = Math.max(b.x1, n.x);
      }
      return fitCam(b, 130);
    }
    return fitCam(skyBounds());
  };
  const moveCam = (dur: number) => {
    cam.set(homeCam(), motion.reduced ? 0 : dur, now);
    loop.kick();
  };

  // ---------- 그리기
  const disc = (im: HTMLImageElement, size: number, contain: boolean) => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const x = c.getContext("2d")!;
    x.beginPath();
    x.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    x.clip();
    const iw = im.naturalWidth;
    const ih = im.naturalHeight;
    if (contain) {
      // 제품: 병이 잘리지 않게 위쪽 중심 contain(13절)
      const s = Math.min(size / iw, size / ih) * 1.18;
      x.fillStyle = T["g-room-panel"];
      x.fillRect(0, 0, size, size);
      x.drawImage(im, (size - iw * s) / 2, Math.min(0, (size - ih * s) / 4), iw * s, ih * s);
    } else {
      const s = Math.max(size / iw, size / ih);
      x.drawImage(im, (size - iw * s) / 2, (size - ih * s) / 2, iw * s, ih * s);
    }
    return c;
  };
  const loadImages = () => {
    const want: Array<[string, string, boolean]> = [];
    for (const p of m.products) if (p.family && p.image) want.push([p.id, ctx.media(p.image.m, "480.webp"), true]);
    for (const p of m.posts) if (p.image?.disc) want.push([p.id, ctx.media(p.image.m, "d160.webp"), false]);
    for (const [id, src, contain] of want) {
      const im = new Image();
      im.decoding = "async";
      im.onload = () => {
        imgs.set(id, disc(im, contain ? 192 : 160, contain));
        loop.kick();
      };
      im.src = src;
    }
  };
  const halos = new Map<string, HTMLCanvasElement>();
  const halo = (col: string, lite: string) => {
    const key = col + lite;
    let c = halos.get(key);
    if (c) return c;
    c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, rgba(lite, 0.34));
    gr.addColorStop(0.24, rgba(col, 0.16));
    gr.addColorStop(0.55, rgba(col, 0.045));
    gr.addColorStop(1, rgba(col, 0));
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    halos.set(key, c);
    return c;
  };
  const sx = (x: number) => cam.sx(x);
  const sy = (y: number) => cam.sy(y);
  const pr = (n: SNode) => {
    const k = cam.c.k;
    if (n.kind === "post") return clamp(n.r * Math.sqrt(k) * Math.min(1, k * 1.25), 8, 40);
    if (n.kind === "product") return n.top ? Math.max(5, n.r * Math.sqrt(k)) : clamp(n.r * Math.sqrt(k), 15, 60);
    if (n.kind === "influencer") return clamp(n.r * Math.sqrt(k), 2.4, 5);
    return Math.max(4, n.r * Math.sqrt(k));
  };
  type P4 = [XY, XY, XY, XY];
  const bez = (p: P4, t: number): XY => {
    const u = 1 - t;
    return [u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]];
  };
  const lerp2 = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const split = (p: P4, t: number): P4 => {
    const q0 = lerp2(p[0], p[1], t);
    const q1 = lerp2(p[1], p[2], t);
    const q2 = lerp2(p[2], p[3], t);
    const r0 = lerp2(q0, q1, t);
    const r1 = lerp2(q1, q2, t);
    return [p[0], q0, r0, lerp2(r0, r1, t)];
  };
  const curve = (p: P4, style: string, w: number, t = 1, off = 0) => {
    let q = p.map(([x, y]) => [sx(x), sy(y)] as XY) as P4;
    if (off) {
      const vx = q[3][0] - q[0][0];
      const vy = q[3][1] - q[0][1];
      const l = Math.hypot(vx, vy) || 1;
      const nx = (-vy / l) * off;
      const ny = (vx / l) * off;
      q = [q[0], [q[1][0] + nx, q[1][1] + ny], [q[2][0] + nx, q[2][1] + ny], [q[3][0] + nx, q[3][1] + ny]];
    }
    if (t < 1) q = split(q, t);
    g.strokeStyle = style;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(q[0][0], q[0][1]);
    g.bezierCurveTo(q[1][0], q[1][1], q[2][0], q[2][1], q[3][0], q[3][1]);
    g.stroke();
  };
  const center = (key: string): XY => (portrait ? L.centers[key].port : L.centers[key].land);
  /** 제품 → 구간 지점 → 게시물 실의 조절점(세계 좌표) */
  const featPts = (p: SNode): P4 => {
    const key = famOfPost.get(p.id)!;
    const prods = famProducts(key);
    const c = center(key);
    const hub: XY = prods.length === 1 ? [N.get(prods[0])!.dx, N.get(prods[0])!.dy] : c;
    const s = sectorOf.get(p.id)!;
    const w: XY = [c[0] + Math.cos(s.mid) * L.centers[key].r1 * 0.46, c[1] + Math.sin(s.mid) * L.centers[key].r1 * 0.46];
    return [hub, w, [w[0] + (p.dx - w[0]) * 0.55, w[1] + (p.dy - w[1]) * 0.55], [p.dx, p.dy]];
  };
  const authPts = (p: SNode, i: SNode): P4 => {
    const mx = (p.dx + i.dx) / 2;
    const my = (p.dy + i.dy) / 2;
    const vx = i.dx - p.dx;
    const vy = i.dy - p.dy;
    const q: XY = [mx - vy * 0.2, my + vx * 0.2];
    return [[p.dx, p.dy], [p.dx + ((q[0] - p.dx) * 2) / 3, p.dy + ((q[1] - p.dy) * 2) / 3], [i.dx + ((q[0] - i.dx) * 2) / 3, i.dy + ((q[1] - i.dy) * 2) / 3], [i.dx, i.dy]];
  };
  const tagPts = (t: SNode, p: SNode): P4 => {
    const c = center(famOfPost.get(p.id)!);
    const ox = p.dx - c[0];
    const oy = p.dy - c[1];
    const ol = Math.hypot(ox, oy) || 1;
    return [[t.dx, t.dy], [t.dx - ((t.side ?? 1) * 150) / cam.c.k, t.dy], [p.dx + (ox / ol) * 90, p.dy + (oy / ol) * 90], [p.dx, p.dy]];
  };
  const postTone = (id: string) => (m.node.get(id) as PostNode).products.map((sl) => m.products.find((x) => x.slug === sl)?.tone ?? null).filter(Boolean) as string[];
  const tonesOf = new Map(m.posts.map((p) => [p.id, postTone(p.id)]));

  const entrance = (E: number) => ({
    dawn: 1 - easeOut(E / 900),
    star: easeOut((E - 150) / 650),
    top: easeOut((E - 350) / 700),
    post: (id: string) => clamp((E - 650 - (rank.get(id) ?? 0) * 900) / 520, 0, 1),
    inf: (n: SNode) => easeOut((E - 1500 - n.seed * 500) / 500),
    label: easeOut((E - 2050) / 500),
    tag: (n: SNode) => easeOut((E - 400 - n.seed * 500) / 600),
  });

  const active = () => (hover && m.node.get(hover)?.kind !== "company" ? hover : st.node);
  let relCache: { id: string | null; set: Set<string> | null } = { id: null, set: null };
  const relOf = (id: string | null): Set<string> | null => {
    if (setSel && !id) return setSel;
    if (!id) return null;
    if (relCache.id === id) return relCache.set;
    const n = m.node.get(id);
    let s: Set<string> | null = null;
    if (n && n.kind !== "company") {
      s = related(m, id);
      if (n.kind === "post" && st.topic) for (const t of m.tags) if (postsOf(m, t.id).some((p) => p.id === id)) s.add(t.id);
      if (n.kind === "product" && !n.family) for (const c of m.company) s.add(c.id);
    }
    relCache = { id, set: s };
    return s;
  };

  const draw = (): boolean => {
    let busy = false;
    const E = entering ? now - t0 : 1e9;
    if (entering && E > 2700) entering = false;
    if (entering) busy = true;
    const en = entrance(E);
    const k = cam.c.k;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (en.dawn > 0.001) {
      g.fillStyle = rgba(T["g-room-dawn"], en.dawn);
      g.fillRect(0, 0, W, H);
    }
    const act = active();
    const rel = relOf(act);
    const drift = !motion.still && now - lastInput < IDLE_MS;
    if (drift) busy = true;
    const pull = hover && rel && !motion.still ? N.get(hover) : null;
    for (const n of N.values()) {
      let dx = 0;
      let dy = 0;
      if (drift) {
        const A = n.kind === "post" ? 1.8 : n.kind === "influencer" ? 2.6 : n.kind === "tag" ? 0.6 : 0.7;
        dx = Math.sin(now * 0.00029 * (0.7 + n.seed) + n.seed * 40) * A;
        dy = Math.cos(now * 0.00023 * (0.8 + n.seed) + n.seed * 70) * A;
      }
      let tx = 0;
      let ty = 0;
      if (pull && rel!.has(n.id) && n !== pull && n.kind !== "product" && n.kind !== "tag") {
        const vx = pull.x - n.x;
        const vy = pull.y - n.y;
        const d = Math.hypot(vx, vy) || 1;
        const mm = Math.min(16 / k, d * 0.09);
        tx = (vx / d) * mm;
        ty = (vy / d) * mm;
      }
      const inst = motion.still;
      n.px += (tx - n.px) * (inst ? 1 : 0.12);
      n.py += (ty - n.py) * (inst ? 1 : 0.12);
      n.dx = n.x + dx + n.px;
      n.dy = n.y + dy + n.py;
      const target = !visible(n.id) ? 0 : !rel ? 1 : rel.has(n.id) ? 1 : n.kind === "tag" ? 0.32 : 0.13;
      n.a += (target - n.a) * (inst ? 1 : 0.16);
      if (Math.abs(target - n.a) > 0.005 || Math.abs(tx - n.px) > 0.05 || Math.abs(ty - n.py) > 0.05) busy = true;
    }
    const topic = st.topic;
    const cols = tagCols();

    // 궤도 안내선: 구간 틈은 비운다
    g.lineWidth = 1;
    for (const f of m.families) {
      const c = center(f.key);
      const C = L.centers[f.key];
      const fo = st.focus === f.key;
      for (const s of L.sectors[f.key] ?? []) {
        g.strokeStyle = rgba(T["g-room-ink"], (fo ? 0.08 : 0.045) * en.top);
        for (const r of [C.r1, C.r2]) {
          g.beginPath();
          g.arc(sx(c[0]), sy(c[1]), r * k, s.a0 + 0.02, s.a1 - 0.02);
          g.stroke();
        }
      }
    }
    // 회사 → 제품
    for (const c of m.company) {
      const a = N.get(c.id)!;
      for (const p of m.products) {
        const b = N.get(p.id)!;
        const on = rel && rel.has(a.id) && rel.has(b.id);
        const al = 0.1 * en.top * (rel ? (on ? 2.2 : 0.35) : 1);
        const mx = (a.dx + b.dx) / 2;
        const my = Math.min(a.dy, b.dy) - (b.top ? 26 : 0);
        curve([[a.dx, a.dy], [mx, my], [mx, my], [b.dx, b.dy]], rgba(tone(p.tone), al), 1);
      }
    }
    // 제품 → 게시물(구간마다 한 다발)
    for (const p of m.posts) {
      const n = N.get(p.id)!;
      const prog = en.post(p.id);
      if (prog <= 0 || n.a < 0.01) continue;
      const on = rel ? rel.has(p.id) && (rel.has(p.id) && (act === p.id || m.node.get(act!)?.kind !== "post")) : false;
      const al = (topic ? 0.1 : 0.3) * (rel ? (on ? 2.4 : 0.2) : 1) * Math.min(1, n.a * 1.5);
      const pts = featPts(n);
      const tn = tonesOf.get(p.id)!;
      if (tn.length <= 1) curve(pts, rgba(tone(tn[0] ?? null), al), on ? 1.4 : 1, prog);
      else tn.forEach((t, i) => curve(pts, rgba(tone(t), al), on ? 1.4 : 1, prog, (i - (tn.length - 1) / 2) * 2.2));
    }
    // 게시물 → 사람
    for (const p of m.posts) {
      const n = N.get(p.id)!;
      const i = N.get(p.influencer);
      if (!i) continue;
      const pi = en.inf(i);
      if (pi <= 0 || Math.min(n.a, i.a) < 0.01) continue;
      const on = rel && rel.has(p.id) && rel.has(i.id);
      const al = (topic ? 0.06 : 0.17) * pi * (rel ? (on ? 3.2 : 0.25) : 1);
      curve(authPts(n, i), rgba(T["g-room-ink"], al), on ? 1.2 : 1, Math.max(Math.min(en.post(p.id), 1), pi));
    }
    // 주제 → 게시물
    if (cols) {
      for (const t of m.tags) {
        const tn = N.get(t.id)!;
        const tv = en.tag(tn);
        for (const p of postsOf(m, t.id)) {
          const pn = N.get(p.id)!;
          const on = !!act && ((act === t.id && rel!.has(p.id)) || (act === p.id && rel!.has(t.id)));
          const al = (on ? 0.5 : rel ? 0.015 : 0.05) * tv;
          if (al < 0.004) continue;
          const col = famOfPost.get(p.id) === leftKey ? tone(tonesOf.get(p.id)![0] ?? null) : T["g-room-ink"];
          curve(tagPts(tn, pn), rgba(col, al), on ? 1.3 : 1);
        }
      }
    }

    // 빛 무리: 같은 색 표식 위에만, 조용히
    g.globalCompositeOperation = "lighter";
    for (const p of m.products) {
      if (!p.family) continue;
      const n = N.get(p.id)!;
      const s = en.star;
      const r = pr(n) * (0.7 + 0.3 * s);
      const gr = r * (3.4 + 0.25 * Math.sin(now * 0.0011 + n.seed * 9) * (drift ? 1 : 0));
      g.globalAlpha = s * n.a * 0.85;
      g.drawImage(halo(tone(p.tone), glow(p.tone)), sx(n.dx) - gr, sy(n.dy) - gr, gr * 2, gr * 2);
    }
    g.globalAlpha = 1;
    // 흐르는 빛
    if (act && rel && drift && m.node.get(act)?.kind !== "company") {
      pulses(act, rel);
      busy = true;
    }
    g.globalCompositeOperation = "source-over";

    // 노드: 회사·빈 제품
    for (const c of m.company) {
      const n = N.get(c.id)!;
      g.globalAlpha = en.top * Math.max(n.a, 0.3);
      ring(sx(n.dx), sy(n.dy), 6, T["g-room-ink-2"], 1.2);
      ring(sx(n.dx), sy(n.dy), 2, T["g-room-ink-2"], 2);
    }
    for (const p of m.products) {
      if (p.family) continue;
      const n = N.get(p.id)!;
      g.globalAlpha = en.top * Math.max(n.a, 0.25);
      g.setLineDash([2, 3]);
      ring(sx(n.dx), sy(n.dy), pr(n), T["g-room-none"], 1.2);
      g.setLineDash([]);
    }
    // 게시물 사진 원
    for (const p of m.posts) {
      const n = N.get(p.id)!;
      const v = en.post(p.id);
      if (v <= 0.55 || n.a < 0.01) continue;
      const a = Math.min(1, (v - 0.55) / 0.45);
      const r = pr(n) * (0.6 + 0.4 * a);
      const X = sx(n.dx);
      const Y = sy(n.dy);
      if (X < -60 || Y < -60 || X > W + 60 || Y > H + 60) continue;
      g.globalAlpha = a * n.a;
      const im = imgs.get(p.id);
      if (im) g.drawImage(im, X - r, Y - r, r * 2, r * 2);
      else {
        g.fillStyle = T["g-room-panel"];
        g.beginPath();
        g.arc(X, Y, r, 0, Math.PI * 2);
        g.fill();
      }
      const lw = r > 20 ? 2 : 1.5;
      const tn = tonesOf.get(p.id)!;
      if (tn.length <= 1) ring(X, Y, r + lw / 2, tone(tn[0] ?? null), lw);
      else tn.forEach((t, i) => arc(X, Y, r + lw / 2, Math.PI / 2 + (i * 2 * Math.PI) / tn.length, Math.PI / 2 + ((i + 1) * 2 * Math.PI) / tn.length, tone(t), lw));
      if (r >= 18) formatMark(p, X, Y, r);
    }
    // 제품 별
    for (const p of m.products) {
      if (!p.family) continue;
      const n = N.get(p.id)!;
      const s = en.star;
      if (s <= 0) continue;
      const r = pr(n) * (0.7 + 0.3 * s);
      const X = sx(n.dx);
      const Y = sy(n.dy);
      g.globalAlpha = s * Math.max(n.a, 0.3);
      const im = imgs.get(p.id);
      if (im) g.drawImage(im, X - r, Y - r, r * 2, r * 2);
      else {
        g.fillStyle = T["g-room-panel"];
        g.beginPath();
        g.arc(X, Y, r, 0, Math.PI * 2);
        g.fill();
      }
      ring(X, Y, r + 1.5, tone(p.tone), 3);
    }
    // 사람
    for (const p of m.people) {
      const n = N.get(p.id)!;
      const v = en.inf(n);
      if (v <= 0 || n.a < 0.01) continue;
      g.globalAlpha = v * Math.max(n.a, 0.18);
      g.fillStyle = T["g-room-ink"];
      g.beginPath();
      g.arc(sx(n.dx), sy(n.dy), pr(n) * (rel && rel.has(n.id) ? 1.3 : 1), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    drawLabels(en.label, rel, act, cols, en.star, en.top);
    // 고른 고리
    if (st.node && N.has(st.node) && visible(st.node)) {
      const n = N.get(st.node)!;
      if (n.kind !== "tag" || cols) ring(sx(n.dx), sy(n.dy), (n.kind === "tag" ? 4 : pr(n)) + 4, T["g-room-ink"], 1.5);
    }
    // 키보드 초점 고리
    const f = buttons.focusedId;
    if (f && N.has(f)) {
      const n = N.get(f)!;
      if (n.kind === "tag" && hits.has(f)) {
        const h = hits.get(f)!;
        g.strokeStyle = T["g-room-focus"];
        g.lineWidth = 2;
        g.strokeRect(h.x - 2, h.y - 2, h.w + 4, h.h + 4);
      } else ring(sx(n.dx), sy(n.dy), (n.kind === "company" ? 8 : pr(n)) + 6, T["g-room-focus"], 2);
    }
    if (cam.step(now)) busy = true;
    return busy;
  };
  const ring = (x: number, y: number, r: number, col: string, w: number) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  };
  const arc = (x: number, y: number, r: number, a0: number, a1: number, col: string, w: number) => {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.arc(x, y, r, a0, a1);
    g.stroke();
  };
  const formatMark = (p: PostNode, X: number, Y: number, r: number) => {
    if (p.format === "blog-post") return;
    const cx = X + r * 0.72;
    const cy = Y + r * 0.72;
    const s = Math.max(6, r * 0.26);
    g.fillStyle = rgba(T["g-room"], 0.88);
    g.beginPath();
    g.arc(cx, cy, s + 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = T["g-room-ink"];
    g.strokeStyle = T["g-room-ink"];
    g.lineWidth = 1.2;
    if (p.format === "reel") {
      g.beginPath();
      g.moveTo(cx - s * 0.4, cy - s * 0.55);
      g.lineTo(cx + s * 0.6, cy);
      g.lineTo(cx - s * 0.4, cy + s * 0.55);
      g.closePath();
      g.fill();
    } else {
      g.strokeRect(cx - s * 0.55, cy - s * 0.55, s * 0.8, s * 0.8);
      g.strokeRect(cx - s * 0.25, cy - s * 0.25, s * 0.8, s * 0.8);
    }
  };
  const pulses = (act: string, rel: Set<string>) => {
    const kind = m.node.get(act)!.kind;
    const list: Array<{ pts: P4; out: boolean; col: string; seed: number }> = [];
    for (const p of m.posts) {
      if (!rel.has(p.id)) continue;
      const n = N.get(p.id)!;
      if (kind !== "tag" || !st.topic) {
        if (kind === "post" && act !== p.id && !rel.has(p.influencer)) continue;
        const tn = tonesOf.get(p.id)!;
        list.push({ pts: featPts(n), out: kind !== "influencer", col: glow(tn[Math.floor(n.seed * tn.length)] ?? null), seed: n.seed });
      }
      const i = N.get(p.influencer);
      if (i && rel.has(i.id) && (kind !== "post" || act === p.id)) list.push({ pts: authPts(n, i), out: kind !== "influencer", col: T["g-room-ink"], seed: seedOf(`${p.id}a`) });
    }
    if (st.topic && tagCols() && (kind === "tag" || kind === "post")) {
      for (const t of m.tags) {
        if (!rel.has(t.id) || (kind === "tag" && act !== t.id)) continue;
        for (const p of postsOf(m, t.id)) if (kind === "tag" || p.id === act) list.push({ pts: tagPts(N.get(t.id)!, N.get(p.id)!), out: kind === "tag", col: T["g-room-ink"], seed: seedOf(t.id + p.id) });
      }
    }
    if (list.length > 160) list.length = 160;
    g.lineWidth = 2;
    g.lineCap = "round";
    const len = 0.16;
    for (const e of list) {
      const pts = e.pts.map(([x, y]) => [sx(x), sy(y)] as XY) as P4;
      const s = (now / 1700 + e.seed) % 1;
      let prev: XY | null = null;
      for (let j = 0; j <= 8; j++) {
        const u = s + len * (j / 8);
        if (u > 1) break;
        const pt = bez(pts, e.out ? u : 1 - u);
        if (prev) {
          const fade = Math.sin((Math.PI * j) / 8) * Math.sin(Math.PI * Math.min(1, s / (1 - len)));
          g.strokeStyle = rgba(e.col, 0.5 * fade);
          g.beginPath();
          g.moveTo(prev[0], prev[1]);
          g.lineTo(pt[0], pt[1]);
          g.stroke();
        }
        prev = pt;
      }
    }
    g.lineCap = "butt";
  };

  // 이름표(5절): 노드 원을 먼저 막고, 우선순위 순으로 자리를 찾는다
  const hits = new Map<string, { x: number; y: number; w: number; h: number }>();
  const drawLabels = (la: number, rel: Set<string> | null, act: string | null, cols: boolean, star: number, top: number) => {
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    // 판 안쪽 여백 24px(8-3 C6): 판 가장자리에 붙거나 잘리는 이름표를 막는다
    const EDGE = 24;
    const free = (x: number, y: number, w: number, h: number) => {
      for (const r of placed) if (x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) return false;
      return x >= EDGE && y >= 4 && x + w <= W - EDGE && y + h <= H - 4;
    };
    // 판 위 HTML(장부·머리 띠, 판 단추)이 덮는 자리도 막는다(8-3 C6 겹침)
    const sr = stage.getBoundingClientRect();
    for (const el of [ledger, ...document.querySelectorAll<HTMLElement>(".gctl")]) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) placed.push({ x: r.left - sr.left - 4, y: r.top - sr.top - 4, w: r.width + 8, h: r.height + 8 });
    }
    const lab = (text: string, x: number, y: number, font: string, col: string, align: CanvasTextAlign = "center", alpha = 1, force = false, mid = false) => {
      const w = textW(text, font);
      const h = parseInt(/(\d+(?:\.\d+)?)px/.exec(font)![1], 10) + 4;
      // 강제로 다는 이름표도 판 밖으로 잘리지 않게 안쪽으로 민다
      const xa = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
      const shift = xa < EDGE ? EDGE - xa : xa + w > W - EDGE ? W - EDGE - (xa + w) : 0;
      if (force && shift && x >= 0 && x <= W && w < W - EDGE * 2) x += shift;
      const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
      const y0 = mid ? y - h / 2 : y;
      if (!force && !free(x0 - 3, y0 - 1, w + 6, h + 2)) return null;
      placed.push({ x: x0 - 3, y: y0 - 1, w: w + 6, h: h + 2 });
      if (alpha < 0.02) return { x0, y0, w, h };
      g.globalAlpha = alpha;
      g.font = font;
      g.textAlign = align;
      g.textBaseline = mid ? "middle" : "top";
      g.lineJoin = "round";
      g.lineWidth = 4;
      g.strokeStyle = rgba(T["g-room"], 0.9);
      g.strokeText(text, x, y);
      g.fillStyle = col;
      g.fillText(text, x, y);
      return { x0, y0, w, h };
    };
    for (const p of m.posts) {
      const n = N.get(p.id)!;
      if (n.a < 0.05) continue;
      const r = pr(n);
      placed.push({ x: sx(n.dx) - r, y: sy(n.dy) - r, w: r * 2, h: r * 2 });
    }
    for (const p of m.products) {
      if (!p.family) continue;
      const n = N.get(p.id)!;
      const r = pr(n);
      placed.push({ x: sx(n.dx) - r, y: sy(n.dy) - r, w: r * 2, h: r * 2 });
    }
    const k = cam.c.k;
    const nar = narrowNow();
    const INK = T["g-room-ink"];
    const INK2 = T["g-room-ink-2"];
    const MUTED = T["g-room-muted"];
    // 고른 것·가리킨 것·키보드 초점
    for (const id of [st.node, hover, buttons.focusedId]) {
      const n = id ? N.get(id) : null;
      if (!n || n.kind === "tag" || n.kind === "product" || n.kind === "company" || !visible(n.id)) continue;
      const node = m.node.get(n.id)!;
      if (n.kind === "post") lab(clip(node.name, 22), sx(n.dx), sy(n.dy) + pr(n) + 6, `600 13px ${SANS}`, INK, "center", 1, true);
      else lab(clip(node.name, nar ? 8 : 12), sx(n.dx), sy(n.dy) + 8, `600 13px ${SANS}`, INK, "center", 1, true);
    }
    // 제품 이름·건수
    const size = Math.round(clamp(20 * Math.sqrt(k), 17, 26));
    for (const f of m.families) {
      // 다른 별자리 안에 들어가 있으면 이 별자리는 흐린 배경이라 이름을 달지 않는다(8-3 C6)
      if (st.focus && st.focus !== f.key) continue;
      const prods = f.products.map((id) => m.node.get(id) as ProductNode);
      prods.forEach((p, i) => {
        const n = N.get(p.id)!;
        const r = pr(n);
        const X = sx(n.dx);
        const Y = sy(n.dy);
        const a = star * Math.max(n.a, 0.35);
        if (prods.length === 1) {
          lab(productName(p), X, Y + r + 8, `500 ${size}px ${SERIF}`, INK, "center", a, true);
          if (k >= 0.55) lab(`게시물 ${p.count}건`, X, Y + r + 10 + size, `400 12px ${SANS}`, MUTED, "center", a, true);
        } else {
          const left = i < prods.length / 2;
          lab(productName(p), X + (left ? -4 : 4), Y + r + 8, `500 ${size}px ${SERIF}`, INK, left ? "right" : "left", a, true);
          if (i === 0 && k >= 0.55) {
            const together = f.posts.every((id) => (m.node.get(id) as PostNode).products.length === f.products.length);
            const x2 = sx(N.get(prods[prods.length - 1].id)!.dx);
            lab(together ? `${f.posts.length}건 모두 함께 나옴` : `게시물 ${f.posts.length}건`, (X + x2) / 2, Y + r + 10 + size, `400 12px ${SANS}`, MUTED, "center", a, true);
          }
        }
      });
    }
    // 위쪽 줄(회사·게시물 없는 제품): 별자리 안에 들어가면 흐린 노드라 이름표를 달지 않는다(8-3 C6)
    if (!st.focus)
      for (const c of m.company) {
        const n = N.get(c.id)!;
        lab(c.name, sx(n.dx), sy(n.dy) + 11, `500 12px ${SANS}`, INK2, "center", top * Math.max(n.a, 0.4), true);
      }
    if (k > 0.62 && !st.focus)
      for (const p of m.products) {
        if (p.family) continue;
        const n = N.get(p.id)!;
        const a = top * Math.max(n.a, 0.5);
        lab(p.name, sx(n.dx), sy(n.dy) + pr(n) + 5, `400 11px ${SANS}`, MUTED, "center", a, true);
        lab("게시물 없음", sx(n.dx), sy(n.dy) + pr(n) + 20, `400 11px ${SANS}`, MUTED, "center", a, true);
      }
    // 구간 이름: 별자리 안으로 들어갔거나 가까이
    if (st.focus || k > 1.25) {
      for (const f of m.families) {
        if (st.focus && st.focus !== f.key) continue;
        const c = center(f.key);
        const C = L.centers[f.key];
        for (const s of L.sectors[f.key] ?? []) {
          const a = s.a0 - (SKY.gapDeg / 2) * (Math.PI / 180);
          const gx = sx(c[0] + Math.cos(a) * (C.r2 + 34));
          const gy = sy(c[1] + Math.sin(a) * (C.r2 + 34));
          const r0 = lab(`${s.period}구간`, gx, gy - 8, `600 12px ${SANS}`, INK2, "center", la, false, true);
          if (r0) lab(`${periodLabel(m, s.period).replace(/^\d+구간 /, "")}, ${s.n}건`, gx, gy + 8, `400 11px ${SANS}`, MUTED, "center", la, true, true);
        }
      }
    }
    // 게시물 이름
    const showAll = !!st.focus || k > 1.5;
    const relPosts = rel ? m.posts.filter((p) => rel.has(p.id)) : [];
    const postSet = showAll ? m.posts.filter((p) => !st.focus || famOfPost.get(p.id) === st.focus) : relPosts.length <= 14 ? relPosts : [];
    for (const p of postSet) {
      if (p.id === st.node || p.id === hover) continue;
      const n = N.get(p.id)!;
      const a = la * (rel ? (rel.has(p.id) ? 1 : 0.2) : 0.92);
      if (a < 0.05) continue;
      lab(clip(p.name, 16), sx(n.dx), sy(n.dy) + pr(n) + 5, `500 12px ${SANS}`, INK, "center", a);
    }
    // 사람 이름
    const showInf = !!st.focus || k > 1.5 || (rel && act && m.node.get(act)?.kind !== "product");
    if (showInf)
      for (const p of m.people) {
        if (p.id === st.node || p.id === hover) continue;
        const n = N.get(p.id)!;
        if (!visible(p.id) || (rel && !rel.has(p.id))) continue;
        const key = p.families[0];
        const c = !p.bridge && key ? center(key) : null;
        const right = c ? Math.cos(Math.atan2(n.dy - c[1], n.dx - c[0])) >= 0 : true;
        lab(clip(p.name, nar ? 8 : 12), sx(n.dx) + (c ? (right ? 8 : -8) : 0), sy(n.dy) + (c ? 0 : 12), `400 12px ${SANS}`, INK2, c ? (right ? "left" : "right") : "center", la * 0.95, false, !!c);
      }
    // 주제 기둥
    hits.clear();
    if (cols) {
      const co = act && m.node.get(act)?.kind === "tag" ? new Set(coTags(m, act, 99).map((x) => x.tag.id)) : null;
      for (const t of m.tags) {
        const n = N.get(t.id)!;
        const v = entering ? easeOut((now - t0 - 400 - n.seed * 500) / 600) : 1;
        const hit = rel ? rel.has(t.id) || !!co?.has(t.id) : true;
        const fs = t.count >= 10 ? 15 : t.count >= 4 ? 13 : 12;
        const font = `${t.count >= 10 ? 600 : 400} ${fs}px ${SANS}`;
        const side = n.side ?? 1;
        const X = sx(n.dx) + (side < 0 ? -8 : 8);
        const Y = sy(n.dy);
        const col = hit ? (t.count >= 4 ? INK : INK2) : MUTED;
        const r = lab(t.name, X, Y, font, col, side < 0 ? "right" : "left", v * (hit ? 1 : 0.55), true, true)!;
        const cnt = lab(String(t.count), side < 0 ? X - r.w - 6 : X + r.w + 6, Y, `400 11px ${SANS}`, MUTED, side < 0 ? "right" : "left", v * (hit ? 1 : 0.4), true, true)!; // 건수 글자는 방 글자 기준 6.9 이상(04 19절, 8-5: 0.9배로 5.8이던 것)
        let ex = 0;
        if (t.avoid) {
          const ax = side < 0 ? X - r.w - cnt.w - 14 : X + r.w + cnt.w + 14;
          const ar = lab("회사 피할 표현", ax, Y, `400 11px ${SANS}`, T["g-room-danger"], side < 0 ? "right" : "left", v, true, true)!;
          ex = ar.w + 8;
        }
        const w = r.w + cnt.w + ex + 26;
        hits.set(t.id, { x: side < 0 ? X - w + 8 : X - 14, y: Y - 11, w, h: 22 });
        g.globalAlpha = v * (hit ? 1 : 0.5);
        if (t.avoid) {
          g.save();
          g.translate(sx(n.dx), sy(n.dy));
          g.rotate(Math.PI / 4);
          g.strokeStyle = T["g-room-danger"];
          g.lineWidth = 1.5;
          g.strokeRect(-3.5, -3.5, 7, 7);
          g.restore();
        } else {
          g.fillStyle = hit ? INK : MUTED;
          g.beginPath();
          g.arc(sx(n.dx), sy(n.dy), t.id === act ? 3.5 : 2, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.globalAlpha = 1;
  };

  // ---------- 맞힘
  const hitTest = (X: number, Y: number): string | null => {
    for (const [id, h] of hits) if (X >= h.x && X <= h.x + h.w && Y >= h.y && Y <= h.y + h.h) return id;
    let best: string | null = null;
    let bd = Infinity;
    for (const n of N.values()) {
      if (n.kind === "tag" || !visible(n.id) || n.a < 0.05) continue;
      const r = Math.max(12, pr(n) + 2);
      const d = Math.hypot(sx(n.dx) - X, sy(n.dy) - Y);
      if (d <= r && d - r < bd) {
        bd = d - r;
        best = n.id;
      }
    }
    return best;
  };

  // ---------- 단추·입력
  const buttons = new NodeButtons(stage, m, {
    screen: (id) => {
      const n = N.get(id);
      return n && visible(id) ? { id, x: sx(n.dx), y: sy(n.dy) } : null;
    },
    select: (id) => ctx.select(id === st.node && !st.focus ? null : id),
    focus: (id) => {
      if (id) ensureVisible(id);
      loop.kick();
    },
  });
  const syncButtons = () => {
    buttons.sync(nodeOrder, visible);
    buttons.setPressed(st.node);
  };
  const ensureVisible = (id: string) => {
    const n = N.get(id);
    if (!n) return;
    const ins = ctx.insets();
    const li = ledgerInset();
    const X = sx(n.x);
    const Y = sy(n.y);
    const x0 = li.left + 24;
    const x1 = W - ins.right - 24;
    const y0 = li.top + 24;
    const y1 = H - ins.bottom - 24;
    if (X >= x0 && X <= x1 && Y >= y0 && Y <= y1) return;
    const c = { ...cam.c };
    c.ox += X < x0 ? x0 - X + 40 : X > x1 ? x1 - X - 40 : 0;
    c.oy += Y < y0 ? y0 - Y + 40 : Y > y1 ? y1 - Y - 40 : 0;
    cam.set(c, motion.reduced ? 0 : 420, now);
    loop.kick();
  };
  const unbind = bindPointer(cv, cam, {
    change: () => loop.kick(),
    input: () => {
      lastInput = performance.now();
      loop.kick();
    },
    tap: (x, y) => {
      const id = hitTest(x, y);
      if (setSel) {
        setSel = null;
        renderLedger();
      }
      ctx.select(id && id === st.node && !st.focus ? null : id);
    },
    hover: (x, y) => {
      const id = hitTest(x, y);
      lastInput = performance.now();
      cv.style.cursor = id ? "pointer" : "";
      if (id !== hover) {
        hover = id;
        loop.kick();
      } else if (motion.still) return;
      loop.kick();
    },
    leave: () => {
      if (hover) {
        hover = null;
        loop.kick();
      }
    },
  });

  const loop = frameLoop((t) => {
    now = t;
    return draw();
  });
  const resize = () => {
    const r = stage.getBoundingClientRect();
    W = r.width;
    H = r.height;
    dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = `${W}px`;
    cv.style.height = `${H}px`;
    const por = narrowNow() && H > W * 1.15;
    if (por !== portrait) {
      portrait = por;
      place();
    }
    tagLayoutKey = "";
    if (tagCols()) layoutTags();
    cam.set(homeCam());
    loop.kick();
  };

  // ---------- 시작
  place();
  renderLedger();
  resize();
  syncButtons();
  requestAnimationFrame(() => loadImages());
  ctx.onMotion((mo) => {
    motion = mo;
    if (mo.reduced) entering = false;
    loop.kick();
  });
  loop.kick();

  return {
    update(state, prev) {
      st = state;
      relCache = { id: null, set: null };
      if (state.node !== prev.node && setSel) setSel = null;
      renderLedger();
      syncButtons();
      if (state.focus !== prev.focus) moveCam(700);
      else if (state.topic !== prev.topic) {
        tagLayoutKey = "";
        moveCam(800);
      } else if (state.panel !== prev.panel && state.node) {
        requestAnimationFrame(() => state.node && ensureVisible(state.node));
      }
      lastInput = performance.now();
      loop.kick();
    },
    focusNode(id) {
      if (N.has(id)) buttons.focus(id);
    },
    zoom(f) {
      cam.set(cam.zoomAt(f, W / 2, H / 2), motion.reduced ? 0 : 420, now);
      loop.kick();
    },
    fit() {
      moveCam(420);
    },
    resize,
    destroy() {
      loop.stop();
      unbind();
    },
    settle() {
      entering = false;
      cam.finish();
      for (const n of N.values()) {
        n.px = 0;
        n.py = 0;
        n.a = !visible(n.id) ? 0 : 1;
      }
      const keepStill = motion;
      motion = { ...keepStill, still: true };
      draw();
      motion = keepStill;
    },
  };
};
