// 브라우저 그래프 모형 (04 2·7·10절). graph.vpe 하나로 세 보기·패널·목록·찾기가 같은 값을 쓴다. node 모듈 없음.
// 이름 함수(productName 등)는 여기 하나만 둔다(15절 결함 2: 세 보기·미니 그래프·목록·링크가 같은 이름).
import type {
  EdgeKind,
  Family,
  GraphData,
  GraphNode,
  InfluencerNode,
  NodeKind,
  OverviewNode,
  PostNode,
  ProductNode,
  TagNode,
  CompanyNode,
} from "./types.ts";

export const FORMAT_SHORT: Record<string, string> = { "blog-post": "블로그 글", carousel: "캐러셀", reel: "릴스", "single-image": "사진" };
export const PLATFORM: Record<string, string> = { blog: "블로그", insta: "인스타" };
export const TYPE: Record<string, string> = { recipe: "레시피", review: "후기", promo: "홍보", lifestyle: "일상", gift: "선물", info: "정보" };
export const KIND_NAME: Record<NodeKind, string> = { company: "회사", product: "제품", overview: "종합", influencer: "인플루언서", post: "게시물", tag: "태그" };
/** 연결 목록·찾기 결과의 종류 순서(04 7절) */
export const KIND_ORDER: NodeKind[] = ["product", "influencer", "post", "tag", "overview", "company"];

export interface GraphModel {
  data: GraphData;
  node: Map<string, GraphNode>;
  company: CompanyNode[];
  products: ProductNode[];
  overviews: OverviewNode[];
  people: InfluencerNode[];
  posts: PostNode[];
  tags: TagNode[];
  families: Family[];
  family: Map<string, Family>;
  /** 이웃(양방향): id → [이웃 id, 엣지 종류][] */
  adj: Map<string, Array<[string, EdgeKind]>>;
}

export function buildModel(data: GraphData): GraphModel {
  const node = new Map(data.nodes.map((n) => [n.id, n]));
  const of = <K extends NodeKind>(k: K) => data.nodes.filter((n) => n.kind === k) as Extract<GraphNode, { kind: K }>[];
  const adj = new Map<string, Array<[string, EdgeKind]>>();
  const push = (a: string, b: string, k: EdgeKind) => {
    let l = adj.get(a);
    if (!l) adj.set(a, (l = []));
    l.push([b, k]);
  };
  for (const [s, t, k] of data.edges) {
    push(s, t, k);
    push(t, s, k);
  }
  return {
    data,
    node,
    company: of("company"),
    products: of("product"),
    overviews: of("overview"),
    people: of("influencer"),
    posts: of("post"),
    tags: of("tag"),
    families: data.families,
    family: new Map(data.families.map((f) => [f.key, f])),
    adj,
  };
}

/** 이웃 id. kinds를 주면 그 엣지 종류만 */
export function neighbors(m: GraphModel, id: string, kinds?: EdgeKind[]): string[] {
  const l = m.adj.get(id) ?? [];
  return [...new Set(l.filter(([, k]) => !kinds || kinds.includes(k)).map(([x]) => x))];
}

const byDateAsc = (a: PostNode, b: PostNode) => a.date.localeCompare(b.date);

/** 노드에 딸린 게시물(제품·사람·태그·종합·갈래), 게시일 오래된 것부터. 갈래 키("T")도 받는다 */
export function postsOf(m: GraphModel, id: string): PostNode[] {
  const fam = m.family.get(id);
  if (fam) return fam.posts.map((p) => m.node.get(p) as PostNode);
  const n = m.node.get(id);
  if (!n) return [];
  if (n.kind === "post") return [n];
  const kind: Partial<Record<NodeKind, EdgeKind>> = { product: "features", influencer: "authored", tag: "tagged", overview: "source" };
  const k = kind[n.kind];
  if (!k) return [];
  return neighbors(m, id, [k])
    .map((x) => m.node.get(x))
    .filter((x): x is PostNode => x?.kind === "post")
    .sort(byDateAsc);
}

export const tagsOfPost = (m: GraphModel, id: string) =>
  neighbors(m, id, ["tagged"]).map((x) => m.node.get(x) as TagNode).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
export const pairOf = (m: GraphModel, id: string) => neighbors(m, id, ["pair"]).map((x) => m.node.get(x) as PostNode);
export const sourcesOf = (m: GraphModel, id: string) => neighbors(m, id, ["source"]).map((x) => m.node.get(x) as OverviewNode);
export const productsOfPost = (m: GraphModel, p: PostNode) => m.products.filter((x) => p.products.includes(x.slug));
export const personOf = (m: GraphModel, p: PostNode) => m.node.get(p.influencer) as InfluencerNode | undefined;

/** 제품 표시 이름(04 2.1). 패널 제목·이름표·목록·링크가 모두 이것을 쓴다(15절 결함 2) */
export const productName = (p: ProductNode) => p.name;
/** 갈래 이름: "4DROPS", "EG200, MG200" */
export const familyName = (m: GraphModel, key: string) =>
  (m.family.get(key)?.products ?? []).map((id) => productName(m.node.get(id) as ProductNode)).join("·"); // 쉼표 나열과 섞이지 않게 가운뎃점(8-4)
/** 제품 색 CSS 변수(지도·도구: --data-*, 별자리: --g-room-*) */
export const toneVar = (tone: string | null, room = false) => (tone ? `var(--${room ? "g-room" : "data"}-${tone})` : `var(--${room ? "g-room-none" : "rule-strong"})`);
/** 게시물의 제품 색 토큰들(EG200·MG200 반반) */
export const postTones = (m: GraphModel, p: PostNode) => productsOfPost(m, p).map((x) => x.tone).filter((t): t is string => !!t);

/** 게시일 "2026-06-28"(04 7절) */
export const dateText = (d: string) => d.slice(0, 10);
/** 구간 이름 "1구간 2025.10~11" */
export function periodLabel(m: GraphModel, n: number): string {
  const pe = m.data.periods.find((p) => p.n === n);
  if (!pe) return `${n}구간`;
  const a = pe.from.slice(0, 7).replace("-", ".");
  const b = pe.to.slice(0, 7).replace("-", ".");
  return `${n}구간 ${a === b ? a : a.slice(0, 4) === b.slice(0, 4) ? `${a}~${b.slice(5)}` : `${a}~${b}`}`;
}

/** 좋아요를 같은 포맷 최대로 나눈 값(0~1). 없으면 0 */
export const likeShare = (m: GraphModel, p: PostNode) => (p.likes == null ? 0 : p.likes / (m.data.format_max[p.format] || 1));

/** 화면 읽기 노드 이름(04 10절) */
export function ariaLabel(m: GraphModel, n: GraphNode): string {
  switch (n.kind) {
    case "post": {
      const who = personOf(m, n)?.name ?? "";
      const prods = productsOfPost(m, n).map(productName).join(", ");
      const likes = n.likes == null ? "좋아요 기록 없음" : `좋아요 ${n.likes}`;
      const fmt = FORMAT_SHORT[n.format] ?? n.format;
      const pf = PLATFORM[n.platform] ?? n.platform;
      // "블로그 글"처럼 포맷 이름이 플랫폼으로 시작하면 플랫폼을 다시 붙이지 않는다(8-4 "블로그 블로그 글")
      return `게시물 ${n.name}, ${who}, ${fmt.startsWith(pf) ? fmt : `${pf} ${fmt}`}, ${dateText(n.date)}, ${prods}, 구간 ${n.period}, ${likes}`;
    }
    case "tag":
      return `태그 ${n.name}, 게시물 ${n.count}건${n.avoid ? ", 회사 피할 표현" : ""}`;
    case "product":
      return n.count ? `제품 ${productName(n)}, 게시물 ${n.count}건` : `제품 ${productName(n)}, 게시물 없음`;
    case "influencer":
      return `인플루언서 ${n.name}, 게시물 ${n.count}건${n.bridge ? ", 두 제품을 모두 다룸" : ""}`;
    case "overview":
      return `종합 ${n.name}, 근거 게시물 ${n.count}건`;
    case "company":
      return `회사 ${n.name}`;
  }
}

/** 연결 목록(04 7절): 보기에 그리는 엣지 + 짝. 종류 순 → 게시일 최근 순 → 이름 순 */
export function connections(m: GraphModel, id: string): GraphNode[] {
  const n = m.node.get(id);
  if (!n) return [];
  const kinds: EdgeKind[] = n.kind === "overview" ? ["source"] : n.kind === "company" ? ["carries"] : ["features", "authored", "pair", "carries", "tagged"];
  const out = neighbors(m, id, kinds).map((x) => m.node.get(x)!).filter(Boolean);
  const rank = (x: GraphNode) => KIND_ORDER.indexOf(x.kind);
  return out.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (b.kind === "post" && a.kind === "post" ? b.date.localeCompare(a.date) : 0) ||
      a.name.localeCompare(b.name, "ko"),
  );
}

/** 함께 붙은 태그 상위(04 7절 태그 패널): 그 태그 게시물에 같이 붙은 태그, 건수 순 */
export function coTags(m: GraphModel, tagId: string, limit = 10): Array<{ tag: TagNode; n: number }> {
  const cnt = new Map<string, number>();
  for (const p of postsOf(m, tagId)) for (const t of neighbors(m, p.id, ["tagged"])) if (t !== tagId) cnt.set(t, (cnt.get(t) ?? 0) + 1);
  return [...cnt]
    .map(([t, n]) => ({ tag: m.node.get(t) as TagNode, n }))
    .sort((a, b) => b.n - a.n || b.tag.count - a.tag.count || a.tag.name.localeCompare(b.tag.name, "ko"))
    .slice(0, limit);
}

/** 갈래 안 자주 나온 주제(장부·칸 요약) */
export function topTags(m: GraphModel, key: string, limit = 3): TagNode[] {
  return [...m.tags]
    .filter((t) => (t.by[key] ?? 0) > 0)
    .sort((a, b) => (b.by[key] ?? 0) - (a.by[key] ?? 0) || b.count - a.count || a.name.localeCompare(b.name, "ko"))
    .slice(0, limit);
}

/** 이웃 강조 묶음(가리킴·고름): 노드와 그 보기에 그리는 엣지로 닿는 노드 */
export function related(m: GraphModel, id: string): Set<string> {
  const s = new Set<string>([id]);
  const n = m.node.get(id);
  if (!n) return s;
  if (n.kind === "product") {
    for (const p of postsOf(m, id)) {
      s.add(p.id);
      s.add(p.influencer);
    }
  } else if (n.kind === "influencer") {
    for (const p of postsOf(m, id)) {
      s.add(p.id);
      for (const x of productsOfPost(m, p)) s.add(x.id);
    }
  } else if (n.kind === "post") {
    s.add(n.influencer);
    for (const x of productsOfPost(m, n)) s.add(x.id);
    for (const x of pairOf(m, id)) s.add(x.id);
  } else if (n.kind === "tag") {
    for (const p of postsOf(m, id)) {
      s.add(p.id);
      s.add(p.influencer);
    }
  } else if (n.kind === "overview") {
    for (const p of postsOf(m, id)) s.add(p.id);
  } else if (n.kind === "company") {
    for (const x of neighbors(m, id, ["carries"])) s.add(x);
  }
  return s;
}

/** 제품 모드로 들어갈 갈래(게시물 있는 제품만). 없으면 null(패널만 연다, 04 6.1) */
export const familyOfProduct = (m: GraphModel, id: string) => {
  const n = m.node.get(id);
  return n?.kind === "product" && n.count > 0 ? n.family : null;
};

/** 키보드 첫 노드(04 10절): 게시물 많은 제품, 주제 모드는 건수 많은 태그 */
export function firstNode(m: GraphModel, topic: boolean): string | null {
  if (topic) return m.tags[0]?.id ?? null;
  return [...m.products].sort((a, b) => b.count - a.count)[0]?.id ?? null;
}
