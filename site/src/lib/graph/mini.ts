// 미니 그래프(04 12절, 지도 V1 양식). 빌드에서 정적 SVG 글자로 만들어 페이지 <main> 안에 넣는다(움직임 없음, graph.vpe 안 받음).
// 색은 CSS 변수(--data-*)라 두 테마에서 같은 SVG가 맞는다. 노드는 <a>, aria-label에 이름과 날짜.
//  - 게시물·인플루언서: 왼쪽 제품(사진 + 3px 색 줄) → 묶음 곡선 → 가지점(사람) → 오른쪽 게시물 열(짧은 제목 + 날짜 두 줄)
//  - 제품: 그 갈래 펼침 축소판(제품 → 사람 가지점(이름) → 잎 점, 행 14px)
//  - 빈칸 고리(홈·제품 빈칸 절): 제품 하나의 갈래를 글자 없이 줄인 잔가지, 그래프 링크 하나
import { siteData } from "../site-data.ts";
import { buildGraph } from "./build.ts";
import { MAP } from "./consts.ts";
import { basisSample, bundleControl, offsetPolyline, polylinePath } from "./curves.ts";
import { FORMAT_SHORT, buildModel, likeShare, pairOf, type GraphModel } from "./model.ts";
import { clip } from "./nav.ts";
import type { GraphData, InfluencerNode, PostNode, ProductNode, XY } from "./types.ts";

const cache = new Map<string, GraphModel>();
/** 빌드당 한 번(페이지 여럿이 불러도 같은 값). graph.vpe와 같은 buildGraph 결과 */
export function graphModel(base: string): GraphModel {
  let m = cache.get(base);
  if (!m) cache.set(base, (m = buildModel(buildGraph(siteData(base)).graph)));
  return m;
}
export const modelOf = (g: GraphData) => buildModel(g);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n1 = (v: number) => (Math.round(v * 10) / 10).toString();
const nodeByHref = (m: GraphModel, href: string) => [...m.node.values()].find((n) => "href" in n && n.href === href);
const strand = (pts: XY[], off: number, tone: string, cls = "s") => {
  const s = basisSample(bundleControl(pts, MAP.beta), 8);
  return `<path class="${cls}" style="stroke:var(--data-${tone})" d="${polylinePath(off ? taper(s, off) : s)}"/>`;
};
/** 두 색 띠: 양 끝은 한 점으로 모이게 줄인 법선 옮김(지도와 같은 모양) */
function taper(pts: XY[], off: number): XY[] {
  const full = offsetPolyline(pts, off);
  return pts.map((p, i) => {
    const w = Math.min(1, i / 6, (pts.length - 1 - i) / 4);
    return [p[0] + (full[i][0] - p[0]) * w, p[1] + (full[i][1] - p[1]) * w];
  });
}
/** 잎 표식: 블로그 채운 점, 캐러셀 고리, 릴스 고리 + 가운데 점. 제품 둘이면 반반 */
function leaf(p: PostNode, tones: string[], r: number): string {
  const filled = p.format === "blog-post";
  const rr = filled ? r : r - 0.75;
  const cls = filled ? "lf" : "lh";
  let out = "";
  if (tones.length <= 1) out = `<circle class="${cls}" r="${n1(rr)}" style="--c:var(--data-${tones[0] ?? "topic"})"/>`;
  else
    out = tones
      .slice(0, 2)
      .map((t, i) => `<path class="${cls}" style="--c:var(--data-${t})" d="M0,${n1(-rr)}A${n1(rr)},${n1(rr)} 0 0 ${i} 0,${n1(rr)}${filled ? "Z" : ""}"/>`)
      .join("");
  if (p.format === "reel") out += `<circle class="pip" r="1.5"/>`;
  return out;
}
const tonesOf = (m: GraphModel, p: PostNode) => m.products.filter((x) => p.products.includes(x.slug) && x.tone).map((x) => x.tone!);
const fmtName = (f: string) => FORMAT_SHORT[f] ?? f;

export interface MiniResult {
  svg: string;
  /** 다른 게시물을 줄였으면 남은 수(외 N건) */
  more: number;
  /** 그래프에서 보기 주소 */
  graphHref: string;
  /** 외 N건 링크(인플루언서 페이지) */
  moreHref: string | null;
}

const W = 720;
const ROW = 48;
const X_PROD = 52;
const X_JOINT = 330;
const X_LEAF = 420;

/**
 * 게시물·인플루언서 미니(04 12절 표 1·2행). focus가 게시물이면 그 사람의 게시물을 게시일 순 최대 6건(이 게시물 포함, 가까운 날 순),
 * 인플루언서면 최대 12건. 갈래별로 묶어 갈래 순서(게시물 많은 순) → 고리 순서로 행을 놓는다
 */
export function miniPerson(m: GraphModel, base: string, href: string): MiniResult | null {
  const me = nodeByHref(m, href);
  if (!me || (me.kind !== "post" && me.kind !== "influencer")) return null;
  const person = (me.kind === "post" ? m.node.get(me.influencer) : me) as InfluencerNode;
  const famIdx = new Map(m.families.map((f, i) => [f.key, i]));
  const ringIdx = new Map<string, number>();
  for (const f of m.families) f.posts.forEach((p, i) => ringIdx.set(p, i));
  const all = m.posts.filter((p) => p.influencer === person.id);
  const byDate = [...all].sort((a, b) => a.date.localeCompare(b.date) || ringIdx.get(a.id)! - ringIdx.get(b.id)!);
  const cap = me.kind === "post" ? 6 : 12;
  let shown = byDate;
  if (byDate.length > cap) {
    if (me.kind === "post") {
      const i = byDate.findIndex((p) => p.id === me.id);
      const s = Math.max(0, Math.min(byDate.length - cap, i - Math.floor(cap / 2)));
      shown = byDate.slice(s, s + cap);
    } else shown = byDate.slice(-cap);
  }
  const rows = [...shown].sort((a, b) => famIdx.get(a.family)! - famIdx.get(b.family)! || ringIdx.get(a.id)! - ringIdx.get(b.id)!);
  const PH = 84;
  const famsShown = [...new Set(rows.map((p) => p.family))];
  const prodH = famsShown.reduce((a, fk) => a + m.family.get(fk)!.products.length * PH, 0) + 8 * (famsShown.length - 1) + 12;
  const H = Math.max(200, rows.length * ROW + 40, prodH);
  const y0 = (H - rows.length * ROW) / 2 + ROW / 2;
  const rowY = new Map(rows.map((p, i) => [p.id, y0 + i * ROW]));
  const fams = [...new Set(rows.map((p) => p.family))];
  // 같은 제목이면 (포맷), 이 게시물과 짝이면 ", 짝"
  const nameCount = new Map<string, number>();
  for (const p of rows) nameCount.set(p.name, (nameCount.get(p.name) ?? 0) + 1);
  const pairs = new Set(me.kind === "post" ? pairOf(m, me.id).map((x) => x.id) : []);
  // 제품: 갈래별로 그 갈래 게시물 행의 가운데에 세로로 쌓는다(사진 40×50 + 색 줄 + 이름)
  const prodAt = new Map<string, XY>();
  const joints = new Map<string, XY>();
  const slots: Array<{ fam: string; c: number; prods: ProductNode[] }> = [];
  for (const fk of fams) {
    const ys = rows.filter((p) => p.family === fk).map((p) => rowY.get(p.id)!);
    const c = (Math.min(...ys) + Math.max(...ys)) / 2;
    joints.set(fk, [X_JOINT, c]);
    slots.push({ fam: fk, c, prods: m.family.get(fk)!.products.map((id) => m.node.get(id) as ProductNode) });
  }
  // 갈래가 둘이면 제품 묶음이 겹치지 않게 가운데를 벌린다
  const blocks = slots.map((s) => ({ ...s, h: s.prods.length * PH }));
  let prevEnd = -Infinity;
  for (const b of blocks) {
    let top = Math.max(b.c - b.h / 2, prevEnd + 8, 6);
    if (top + b.h > H - 6) top = H - 6 - b.h;
    b.prods.forEach((p, i) => prodAt.set(p.id, [X_PROD, top + i * PH + PH / 2 - 8]));
    prevEnd = top + b.h;
  }
  let edges = "";
  let nodes = "";
  // 묶음 곡선: 제품 → (줄기) → 가지점 → 잎. 갈래 제품이 둘이면 두 색 띠
  for (const p of rows) {
    const yy = rowY.get(p.id)!;
    const [jx, jy] = joints.get(p.family)!;
    const fp = m.family.get(p.family)!.products.map((id) => m.node.get(id) as ProductNode);
    fp.forEach((pr, i) => {
      if (!pr.tone || !p.products.includes(pr.slug)) return;
      const [px, py] = prodAt.get(pr.id)!;
      const sx = px + 34;
      const pts: XY[] = [
        [sx, py],
        [sx + 70, py],
        [jx - 90, jy],
        [jx, jy],
        [jx + 46, yy],
        [X_LEAF - 8, yy],
      ];
      edges += strand(pts, fp.length > 1 ? (i ? 1.15 : -1.15) : 0, pr.tone);
    });
  }
  // 두 갈래 사람: 가지점 둘을 잇는 점선(줄기가 들어오는 쪽으로 휘어 곡선과 만나지 않음)
  if (fams.length > 1) {
    const [a, b] = fams.map((k) => joints.get(k)!);
    const bow = Math.min(60, Math.abs(b[1] - a[1]) * 0.35 + 16);
    edges += `<path class="ferry" d="M${a[0]},${n1(a[1])}C${a[0] - bow},${n1(a[1] + 10)} ${b[0] - bow},${n1(b[1] - 10)} ${b[0]},${n1(b[1])}"/>`;
  }
  for (const pr of m.products) {
    const at = prodAt.get(pr.id);
    if (!at) continue;
    const [x, y] = at;
    const img = pr.image ? `<image href="${base}m/${pr.image.m}-480.webp" x="${x - 20}" y="${n1(y - 34)}" width="40" height="50" preserveAspectRatio="xMidYMid meet"/>` : "";
    nodes += `<a href="${esc(pr.href)}" aria-label="${esc(`제품 ${pr.name}, 게시물 ${pr.count}건`)}"><g class="prod">${img}<rect class="tone" x="${x - 20}" y="${n1(y + 19)}" width="40" height="3" style="fill:var(--data-${pr.tone})"/><text class="lab pn" x="${x}" y="${n1(y + 38)}" text-anchor="middle">${esc(pr.name)}</text><rect class="hl" x="${x - 34}" y="${n1(y - 38)}" width="68" height="${84}" rx="2"/></g></a>`;
  }
  const famLabelDone = new Set<string>();
  for (const fk of fams) {
    const [x, y] = joints.get(fk)!;
    const label = famLabelDone.size ? "" : `<text class="lab who" x="${x}" y="${n1(y - 12)}" text-anchor="middle">${esc(person.name)}</text>`;
    famLabelDone.add(fk);
    const inner = `<circle class="jt" r="3.2" cx="${x}" cy="${n1(y)}"/>${label}<circle class="hl" r="9" cx="${x}" cy="${n1(y)}"/>`;
    nodes += me.kind === "influencer" ? `<g class="jtg">${inner}</g>` : `<a href="${esc(person.href)}" aria-label="${esc(`인플루언서 ${person.name}, 게시물 ${person.count}건`)}">${inner}</a>`;
  }
  for (const p of rows) {
    const y = rowY.get(p.id)!;
    const cur = me.kind === "post" && p.id === me.id;
    const r = 3.4 + 3.4 * Math.sqrt(likeShare(m, p));
    const title = clip(p.name, 22) + (nameCount.get(p.name)! > 1 ? ` (${fmtName(p.format)})` : "") + (pairs.has(p.id) ? ", 짝" : "");
    const meta = `${p.date.slice(0, 10)}, ${fmtName(p.format)}${p.likes != null ? `, 좋아요 ${p.likes}` : ""}`;
    const g = `<g class="leaf${cur ? " cur" : ""}" transform="translate(${X_LEAF} ${n1(y)})">${cur ? `<circle class="ring" r="${n1(r + 4)}"/>` : ""}${leaf(p, tonesOf(m, p), r)}<text class="lab pt" x="14" y="-3">${esc(title)}</text><text class="lab sub" x="14" y="13">${esc(meta)}</text><rect class="hl" x="-10" y="-14" width="${W - X_LEAF + 6}" height="32" rx="2"/></g>`;
    nodes += cur ? `<g aria-current="page" role="img" aria-label="${esc(`이 게시물: ${p.name}, ${p.date.slice(0, 10)}`)}">${g}</g>` : `<a href="${esc(p.href)}" aria-label="${esc(`${p.name}, ${p.date.slice(0, 10)}, ${fmtName(p.format)}`)}">${g}</a>`;
  }
  const svg = `<svg class="mini-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="${esc(`${person.name}의 제품과 게시물 관계`)}"><g class="edges" aria-hidden="true">${edges}</g>${nodes}</svg>`;
  const more = all.length - rows.length;
  return { svg, more, graphHref: `${base}graph/#node=${me.id}`, moreHref: more > 0 && me.kind === "post" ? person.href : null };
}

const PROW = 14;
/** 제품 미니(04 12절 표 3행): 그 갈래 펼침 축소판. 게시물 0건 제품은 null(안내만) */
export function miniProduct(m: GraphModel, base: string, href: string): MiniResult | null {
  const pr = nodeByHref(m, href);
  if (!pr || pr.kind !== "product" || !pr.family || !pr.tone) return null;
  const f = m.family.get(pr.family)!;
  const posts = f.posts.map((id) => m.node.get(id) as PostNode);
  const people = f.people.map((id) => m.node.get(id) as InfluencerNode);
  // 사람 순서대로 그 사람의 게시물을 행으로(지도 펼침과 같은 순서)
  const rows: PostNode[] = [];
  const jy = new Map<string, number>();
  const top = 36;
  for (const who of people) {
    const mine = posts.filter((p) => p.influencer === who.id);
    const s = rows.length;
    rows.push(...mine);
    jy.set(who.id, top + ((s + rows.length - 1) / 2) * PROW);
  }
  const H = Math.max(200, rows.length * PROW + 60);
  const XP = 60;
  const XJ = 400;
  const XL = 560;
  const py = top + ((rows.length - 1) / 2) * PROW;
  let edges = "";
  let nodes = "";
  rows.forEach((p, i) => {
    const y = top + i * PROW;
    const j = jy.get(p.influencer)!;
    const pts: XY[] = [
      [XP + 30, py],
      [XP + 110, py],
      [XJ - 130, j],
      [XJ, j],
      [XJ + 50, y],
      [XL - 6, y],
    ];
    edges += strand(pts, 0, pr.tone!);
  });
  const img = pr.image ? `<image href="${base}m/${pr.image.m}-480.webp" x="${XP - 22}" y="${n1(py - 40)}" width="44" height="56" preserveAspectRatio="xMidYMid meet"/>` : "";
  nodes += `<g class="prod" aria-hidden="true">${img}<rect class="tone" x="${XP - 22}" y="${n1(py + 20)}" width="44" height="3" style="fill:var(--data-${pr.tone})"/><text class="lab pn" x="${XP}" y="${n1(py + 40)}" text-anchor="middle">${esc(pr.name)}</text></g>`;
  for (const who of people) {
    const y = jy.get(who.id)!;
    nodes += `<a href="${esc(who.href)}" aria-label="${esc(`인플루언서 ${who.name}, 이 갈래 게시물 ${posts.filter((p) => p.influencer === who.id).length}건`)}"><g><circle class="jt" r="2.6" cx="${XJ}" cy="${n1(y)}"/><text class="lab who sm" x="${XJ - 10}" y="${n1(y + 4)}" text-anchor="end">${esc(clip(who.name, 16))}</text><rect class="hl" x="${XJ - 150}" y="${n1(y - 9)}" width="158" height="18" rx="2"/></g></a>`;
  }
  rows.forEach((p, i) => {
    const y = top + i * PROW;
    const r = 2 + 3 * Math.sqrt(likeShare(m, p));
    nodes += `<a href="${esc(p.href)}" aria-label="${esc(`${p.name}, ${p.date.slice(0, 10)}, ${fmtName(p.format)}`)}"><g class="leaf" transform="translate(${XL} ${n1(y)})">${leaf(p, tonesOf(m, p), r)}<circle class="hl" r="7"/></g></a>`;
  });
  // 오른쪽 끝 범례 한 줄: 잎 크기와 표식(글자는 페이지 글꼴)
  const lx = XL + 30;
  const legend = `<g class="key" aria-hidden="true"><g transform="translate(${lx} ${top})"><circle class="lf" r="3" style="--c:var(--ink-2)"/><text class="lab sub" x="10" y="4">블로그 글</text></g><g transform="translate(${lx} ${top + 18})"><circle class="lh" r="2.4" style="--c:var(--ink-2)"/><text class="lab sub" x="10" y="4">캐러셀</text></g><g transform="translate(${lx} ${top + 36})"><circle class="lh" r="2.4" style="--c:var(--ink-2)"/><circle class="pip" r="1.2"/><text class="lab sub" x="10" y="4">릴스</text></g><text class="lab sub" x="${lx - 3}" y="${top + 62}">점 크기는 좋아요</text></g>`;
  const svg = `<svg class="mini-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="${esc(`${pr.name}의 인플루언서 ${people.length}명과 게시물 ${posts.length}건 관계`)}"><g class="edges" aria-hidden="true">${edges}</g>${nodes}${legend}</svg>`;
  return { svg, more: 0, graphHref: `${base}graph/#node=${pr.id}`, moreHref: null };
}

/**
 * 빈칸 고리(홈 "제품별 빈칸" 행, 9rem 칸): 제품 하나의 갈래를 글자 없이 줄인 잔가지. 전체가 그래프 링크 하나.
 * 폭 144, 행 = 게시물 수에 맞춰 4~6px
 */
export function sprig(m: GraphModel, base: string, href: string): string | null {
  const pr = nodeByHref(m, href);
  if (!pr || pr.kind !== "product" || !pr.family || !pr.tone) return null;
  const f = m.family.get(pr.family)!;
  const people = f.people;
  const rows: PostNode[] = [];
  const jy = new Map<string, number>();
  const row = f.posts.length > 28 ? 4 : 5;
  const top = 8;
  for (const who of people) {
    const s = rows.length;
    rows.push(...f.posts.map((id) => m.node.get(id) as PostNode).filter((p) => p.influencer === who));
    jy.set(who, top + ((s + rows.length - 1) / 2) * row);
  }
  const SW = 144;
  const H = Math.round(top * 2 + (rows.length - 1) * row);
  const py = top + ((rows.length - 1) / 2) * row;
  let d = "";
  let dots = "";
  rows.forEach((p, i) => {
    const y = top + i * row;
    const j = jy.get(p.influencer)!;
    const pts: XY[] = [
      [10, py],
      [34, py],
      [70, j],
      [92, j],
      [108, y],
      [124, y],
    ];
    d += polylinePath(basisSample(bundleControl(pts, MAP.beta), 6));
    const r = 0.9 + 1.4 * Math.sqrt(likeShare(m, p));
    dots += p.format === "blog-post" ? `<circle class="lf" cx="128" cy="${n1(y)}" r="${n1(r + 0.3)}"/>` : `<circle class="lh" cx="128" cy="${n1(y)}" r="${n1(r)}"/>`;
  });
  const joints = people.map((who) => `<circle class="jt" cx="92" cy="${n1(jy.get(who)!)}" r="1.3"/>`).join("");
  const label = `그래프에서 ${pr.name} 갈래 보기: 인플루언서 ${people.length}명, 게시물 ${f.posts.length}건`;
  return `<a class="sprig" href="${base}graph/#node=${pr.id}" aria-label="${esc(label)}"><svg viewBox="0 0 ${SW} ${H}" width="${SW}" height="${H}" aria-hidden="true" style="--c:var(--data-${pr.tone})"><rect class="tone" x="2" y="${n1(py - 7)}" width="3" height="14"/><path class="s" d="${d}"/>${joints}${dots}</svg></a>`;
}

/** 미니 그림 아래 줄(그래프에서 보기, 외 N건) */
export function miniFoot(r: MiniResult): string {
  const more = r.more > 0 ? (r.moreHref ? `<a href="${esc(r.moreHref)}">이 사람의 다른 게시물 외 ${r.more}건</a>` : `<span>외 ${r.more}건</span>`) : "";
  return `<p class="mini-foot">${more}<a href="${esc(r.graphHref)}">그래프에서 보기</a></p>`;
}
