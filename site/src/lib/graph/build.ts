// graph.vpe 평문 만들기 (04 2절, 03 6.3 v2). 빌드에서만 돈다(node 모듈 사용).
// 순서: 위키 색인·SiteData → 노드·엣지·갈래·구간 → 공통 순서(04 3.2) → 보기별 배치(graph/layout.ts) → GraphData.
// 결정성(04 3.3): 정렬·동점은 모두 내부 키(post:{stem} 같은 빌드 키)로 한다. h(경로 소금에 따라 바뀜)로 정렬하지 않는다.
import { createHash } from "node:crypto";
import type { SiteData, PostInfo } from "../site-data.ts";
import { periodsOf, AVOID_REASONS } from "../list-data.ts";
import { photoVariants } from "../media-core.ts";
import type { ResolvedMedia } from "../media.ts";
import { routeKey } from "../routes.ts";
import { familiesOf, FAMILY_SLOTS, PRODUCT_TONE } from "./families.ts";
import { computeLayout } from "./layout.ts";
import {
  LEGEND_NOTE,
  type Family,
  type GraphData,
  type GraphEdge,
  type GraphNode,
  type ImageRef,
  type InfluencerNode,
  type PostNode,
  type ProductNode,
  type TagNode,
} from "./types.ts";

/** 배치 함수가 받는 빌드 그래프. data의 노드 id는 h, keyOf는 id → 내부 키(동점 처리용) */
export interface BuildGraph {
  data: Omit<GraphData, "layout">;
  node: Map<string, GraphNode>;
  keyOf: Map<string, string>;
}

/** 새 태그 이름에 이 낱말이 있으면 빌드 경고(04 2.1, 피할 표현 후보) */
export const AVOID_HINTS = ["위고비", "다이어트 효과", "치료", "혈당", "항산화", "항염", "사망"];

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/** 게시물 이미지 참조: 480 변형 크기(패널 사진), 160 원형 썸네일 유무 */
export function imageRef(r: ResolvedMedia | null | undefined): ImageRef | null {
  if (!r?.id || !r.media) return null;
  const v = [...photoVariants(r.media, "webp"), ...photoVariants(r.media, "avif")];
  if (!v.length) return null;
  const small = v.find((x) => x.name.startsWith("480.")) ?? v.reduce((a, b) => (b.w < a.w ? b : a));
  const out: ImageRef = { m: r.id, w: small.w, h: small.h };
  if (r.media.v["d160.webp"]) out.disc = true;
  return out;
}

/** 사진 원본 경로 → 출처 위치 이름(보드와 같은 이름, 7-9) */
export function locOf(repoPath: string, platform: "blog" | "insta"): string | undefined {
  const rel = repoPath.replace(/^raw\/(?:blog|insta)\/[^/]+\//, "");
  let m = /^images\/(\d+)\.\w+$/.exec(rel);
  if (m) return platform === "blog" ? `이미지 ${m[1].padStart(3, "0")}` : `슬라이드 ${Number(m[1])}`;
  if (/^cover\.\w+$/.test(rel)) return "표지";
  m = /keyframes\/scene-(\d+)/.exec(rel);
  if (m) return `장면 ${Number(m[1])}`;
  return undefined;
}

export interface GraphBuildResult {
  graph: GraphData;
  build: BuildGraph;
  warnings: string[];
}

export function buildGraph(sd: SiteData): GraphBuildResult {
  const warnings: string[] = [];
  const index = sd.index;
  const hOf = (collection: Parameters<typeof routeKey>[0], id: string) => index.routes.byKey.get(routeKey(collection, id))!;
  const keyOf = new Map<string, string>();
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const add = <N extends GraphNode>(n: N, key: string): N => {
    nodes.push(n);
    keyOf.set(n.id, key);
    return n;
  };

  // ---- 갈래, 구간
  const posts = [...sd.posts].sort((a, b) => a.id.localeCompare(b.id));
  const fam = familiesOf(posts.map((p) => p.products));
  warnings.push(...fam.warnings);
  const familyOfPost = (p: PostInfo) => fam.of.get(p.products[0])!;
  const periods = periodsOf(posts.map((p) => p.date));
  const periodOf = (d: string) => periods.find((p) => d >= p.from && d <= p.to)!.n;
  const formatMax: Record<string, number> = {};
  for (const p of posts) if (p.likes != null) formatMax[p.format] = Math.max(formatMax[p.format] ?? 0, p.likes);

  // ---- 회사
  const company = index.entries.filter((e) => e.collection === "company").sort((a, b) => a.id.localeCompare(b.id));
  for (const c of company) add({ id: hOf("company", c.id), kind: "company", name: "바나플레이스", href: sd.hrefOf("company", c.id) }, `company:${c.id}`);

  // ---- 제품(위키 파일 순서 = slug 순)
  const products = [...sd.products].sort((a, b) => a.id.localeCompare(b.id));
  for (const pr of products) {
    add<ProductNode>(
      {
        id: pr.h,
        kind: "product",
        name: pr.shortName,
        href: pr.href,
        slug: pr.id,
        brand: str(pr.data.brand) ?? "",
        category: pr.category,
        count: pr.posts.length,
        family: fam.of.get(pr.id) ?? null,
        tone: pr.posts.length ? (PRODUCT_TONE[pr.id] ?? null) : null,
        image: imageRef(pr.photo),
      },
      `product:${pr.id}`,
    );
  }

  // ---- 종합
  const overviews = index.entries.filter((e) => e.collection === "overviews").sort((a, b) => a.id.localeCompare(b.id));
  for (const o of overviews) {
    const src = Array.isArray(o.data.sources) ? (o.data.sources as unknown[]).map(String) : [];
    add({ id: hOf("overviews", o.id), kind: "overview", name: str(o.data.title) ?? o.id, href: sd.hrefOf("overviews", o.id), count: src.length }, `overview:${o.id}`);
  }

  // ---- 인플루언서
  const famsOfInf = new Map<string, Set<string>>();
  for (const p of posts) {
    const s = famsOfInf.get(p.influencer) ?? new Set<string>();
    s.add(familyOfPost(p));
    famsOfInf.set(p.influencer, s);
  }
  const slotOrder = (k: string) => FAMILY_SLOTS.findIndex((s) => s.key === k);
  const infs = [...sd.influencers].sort((a, b) => a.id.localeCompare(b.id));
  for (const inf of infs) {
    const fs = [...(famsOfInf.get(inf.id) ?? [])].sort((a, b) => slotOrder(a) - slotOrder(b));
    const n: InfluencerNode = { id: inf.h, kind: "influencer", name: inf.name, href: inf.href, count: inf.posts.length, families: fs };
    if (fs.length > 1) n.bridge = true;
    add(n, `influencer:${inf.id}`);
  }

  // ---- 게시물
  const infH = new Map(sd.influencers.map((i) => [i.id, i.h]));
  for (const p of posts) {
    add<PostNode>(
      {
        id: p.h,
        kind: "post",
        name: p.title,
        href: p.href,
        platform: p.platform,
        format: p.format,
        content_type: String(p.data.content_type ?? ""),
        products: [...p.products].sort((a, b) => a.localeCompare(b)),
        family: familyOfPost(p),
        date: p.date,
        period: periodOf(p.date),
        likes: p.likes,
        influencer: infH.get(p.influencer) ?? "",
        image: (() => {
          const r = imageRef(p.cover?.media);
          const loc = p.cover ? locOf(p.cover.path, p.platform) : undefined;
          return r && loc ? { ...r, loc } : r;
        })(),
      },
      `post:${p.id}`,
    );
  }

  // ---- 태그(2건 이상 공유), 건수 내림차순 → 이름
  const tagsOf = (p: PostInfo) => (Array.isArray(p.data.tags) ? (p.data.tags as unknown[]).map((t) => String(t).normalize("NFC")) : []);
  const tagPosts = new Map<string, PostInfo[]>();
  for (const p of posts) for (const t of new Set(tagsOf(p))) tagPosts.set(t, [...(tagPosts.get(t) ?? []), p]);
  const shared = [...tagPosts].filter(([, ps]) => ps.length >= 2).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  for (const [t, ps] of shared) {
    const by: Record<string, number> = {};
    for (const s of FAMILY_SLOTS) by[s.key] = 0;
    for (const p of ps) by[familyOfPost(p)] = (by[familyOfPost(p)] ?? 0) + 1;
    const n: TagNode = { id: `tag:${t}`, kind: "tag", name: t, count: ps.length, by };
    if (AVOID_REASONS[t]) n.avoid = true;
    else if (AVOID_HINTS.some((w) => t.includes(w))) warnings.push(`피할 표현 후보 태그: ${t} (site/src/data/avoid-tags.json에 넣을지 확인, 04 2.1)`);
    if (ps.length >= 10) n.common = true;
    add(n, `tag:${t}`);
  }
  for (const t of Object.keys(AVOID_REASONS)) if (!tagPosts.has(t)) warnings.push(`avoid-tags.json의 태그가 위키에 없습니다: ${t}`);

  // ---- 엣지 (시안 graph.json 순서: carries, authored, features, pair, source, tagged)
  const productH = new Map(sd.products.map((p) => [p.id, p.h]));
  for (const c of company) {
    const linked = [...new Set([...c.body.matchAll(/\[\[wiki\/products\/([^\]|#]+)/g)].map((m) => m[1]))].filter((s) => productH.has(s)).sort();
    for (const s of linked) edges.push([hOf("company", c.id), productH.get(s)!, "carries"]);
  }
  for (const p of posts) if (infH.has(p.influencer)) edges.push([p.h, infH.get(p.influencer)!, "authored"]);
  for (const p of posts) for (const s of [...p.products].sort()) if (productH.has(s)) edges.push([p.h, productH.get(s)!, "features"]);
  const postH = new Map(sd.posts.map((p) => [p.id, p.h]));
  for (const p of posts) for (const q of [...p.pair].sort()) if (p.id < q && postH.has(q)) edges.push([p.h, postH.get(q)!, "pair"]);
  for (const o of overviews) {
    const src = Array.isArray(o.data.sources) ? (o.data.sources as unknown[]).map(String) : [];
    for (const s of src) if (postH.has(s)) edges.push([hOf("overviews", o.id), postH.get(s)!, "source"]);
  }
  const sharedSet = new Set(shared.map(([t]) => t));
  for (const p of posts) for (const t of new Set(tagsOf(p))) if (sharedSet.has(t)) edges.push([p.h, `tag:${t}`, "tagged"]);

  // ---- 갈래와 공통 순서(04 3.2)
  const node = new Map(nodes.map((n) => [n.id, n]));
  const k = (id: string) => keyOf.get(id)!;
  const byKey = (a: string, b: string) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0);
  const famPosts = new Map<string, PostNode[]>();
  for (const n of nodes) if (n.kind === "post") famPosts.set(n.family, [...(famPosts.get(n.family) ?? []), n]);
  const firstDate = (ps: PostNode[]) => ps.map((p) => p.date).sort()[0] ?? "";
  const families: Family[] = [...famPosts.keys()]
    .sort((a, b) => famPosts.get(b)!.length - famPosts.get(a)!.length || firstDate(famPosts.get(a)!).localeCompare(firstDate(famPosts.get(b)!)) || (a < b ? -1 : 1))
    .map((key) => {
      const ps = famPosts.get(key)!;
      const slot = FAMILY_SLOTS.find((s) => s.key === key)!;
      const ring = [...ps].sort((a, b) => a.date.localeCompare(b.date) || byKey(a.id, b.id));
      const people = [...new Set(ps.map((p) => p.influencer))];
      const pFirst = (id: string) => firstDate(ps.filter((p) => p.influencer === id));
      people.sort((a, b) => {
        const ba = (node.get(a) as InfluencerNode).bridge ? 1 : 0;
        const bb = (node.get(b) as InfluencerNode).bridge ? 1 : 0;
        return ba - bb || pFirst(a).localeCompare(pFirst(b)) || byKey(a, b);
      });
      return {
        key,
        side: slot.side,
        products: slot.products.map((s) => productH.get(s)!).filter((h) => (node.get(h) as ProductNode | undefined)?.count),
        people,
        posts: ring.map((p) => p.id),
      };
    });

  const latest = (f: string) => posts.map((p) => str(p.data[f])).filter((v): v is string => !!v).sort().at(-1) ?? null;
  const data: Omit<GraphData, "layout"> = {
    v: 2,
    basis: { latest_published_at: latest("published_at"), latest_collected_at: latest("collected_at") },
    legend_note: LEGEND_NOTE,
    periods,
    families,
    format_max: formatMax,
    avoid: AVOID_REASONS,
    nodes,
    edges,
  };
  const build: BuildGraph = { data, node, keyOf };
  const layout = computeLayout(build);
  layout.input = layoutFingerprint(build);
  return { graph: { ...data, layout }, build, warnings };
}

/**
 * 같은 사람의 게시물 순서(04 3.2 "사람 안 게시물"): 게시일 → 블로그 먼저 → 내부 키.
 * 배치·패널·목록이 같은 순서를 쓴다
 */
export function personPostOrder(g: BuildGraph, ids: string[]): string[] {
  const k = (id: string) => g.keyOf.get(id)!;
  return [...ids].sort((a, b) => {
    const pa = g.node.get(a) as PostNode;
    const pb = g.node.get(b) as PostNode;
    return pa.date.localeCompare(pb.date) || (pa.platform === "blog" ? 0 : 1) - (pb.platform === "blog" ? 0 : 1) || (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0);
  });
}

/** 배치 입력 지문(04 3.3): 배치에 쓰는 값만 내부 키로 정해진 순서로 직렬화한 SHA-256 앞 12자. 짧은 제목·h가 바뀌어도 같다 */
export function layoutFingerprint(g: BuildGraph): string {
  const k = (id: string) => g.keyOf.get(id) ?? id;
  const rows: string[] = [];
  for (const n of [...g.data.nodes].sort((a, b) => (k(a.id) < k(b.id) ? -1 : 1))) {
    const r: unknown[] = [k(n.id), n.kind];
    if (n.kind === "post") r.push(n.format, n.platform, n.date, n.likes, n.products, n.family, k(n.influencer));
    if (n.kind === "tag") r.push(n.count, n.by);
    if (n.kind === "product") r.push(n.count, n.family);
    rows.push(JSON.stringify(r));
  }
  for (const e of g.data.edges.map(([s, t, kind]) => JSON.stringify([k(s), k(t), kind])).sort()) rows.push(e);
  return createHash("sha256").update(rows.join("\n")).digest("hex").slice(0, 12);
}

/**
 * 배치를 내부 키로 바꾼 정렬된 JSON(04 3.3 결정성 검사). 객체 키·문자열 값 속 노드 id(h, 12자 16진)를 내부 키로 바꾼다.
 * 경로 소금을 바꿔 만든 두 그래프의 배치가 같은지 이 글자로 비교한다
 */
export function keyedLayoutJson(g: BuildGraph, layout: unknown): string {
  const swap = (s: string) => s.replace(/\b[0-9a-f]{12}\b/g, (h) => g.keyOf.get(h) ?? h);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v as object).map((k) => [swap(k), k] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1))) o[k[0]] = walk((v as Record<string, unknown>)[k[1]]);
      return o;
    }
    return typeof v === "string" ? swap(v) : v;
  };
  return JSON.stringify(walk(layout));
}
