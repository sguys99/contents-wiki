// graph.vpe 형식 (04 2.3, 03 6.3 v2). 빌드(graph/build.ts)와 브라우저(scripts/graph/)가 같은 형식을 쓴다.
// node 모듈을 가져오지 않는다(브라우저 묶음에 들어간다).

export type NodeKind = "company" | "product" | "overview" | "influencer" | "post" | "tag";
export type EdgeKind = "features" | "authored" | "pair" | "carries" | "source" | "tagged";
/** 갈래 키. 지금 T(4DROPS), V(EG200·MG200). 자리 표는 graph/families.ts */
export type FamilyKey = string;

export interface ImageRef {
  /** 미디어 id(20자) */
  m: string;
  /** 480 변형의 크기(패널 사진 자리) */
  w: number;
  h: number;
  /** 160 원형 썸네일 /m/{m}-d160.webp 가 있음(04 13절) */
  disc?: boolean;
  /** 출처 위치(패널 사진 캡션): "이미지 007", "슬라이드 3", "표지", "장면 2" */
  loc?: string;
}

interface NodeBase {
  /** 페이지 해시 h(12자), 태그는 "tag:{태그}" */
  id: string;
  kind: NodeKind;
  /** 표시 이름(04 2.1) */
  name: string;
}

export interface CompanyNode extends NodeBase {
  kind: "company";
  href: string;
}

export interface ProductNode extends NodeBase {
  kind: "product";
  href: string;
  /** 공개 식별자(03 2절). /posts/?product= 링크 */
  slug: string;
  brand: string;
  category: string;
  /** 게시물 수 */
  count: number;
  /** 게시물이 있으면 갈래 키 */
  family: FamilyKey | null;
  /** 색 토큰 이름(trofico·eg200·mg200). 게시물 없는 제품은 null */
  tone: string | null;
  image: ImageRef | null;
}

export interface OverviewNode extends NodeBase {
  kind: "overview";
  href: string;
  /** 근거 게시물 수 */
  count: number;
}

export interface InfluencerNode extends NodeBase {
  kind: "influencer";
  href: string;
  /** 게시물 수 */
  count: number;
  /** 이 사람이 속한 갈래(공통 순서) */
  families: FamilyKey[];
  /** 두 갈래에 걸침 */
  bridge?: true;
}

export interface PostNode extends NodeBase {
  kind: "post";
  href: string;
  platform: "blog" | "insta";
  format: string;
  content_type: string;
  /** 제품 slug */
  products: string[];
  family: FamilyKey;
  date: string;
  period: number;
  likes: number | null;
  /** 인플루언서 노드 id */
  influencer: string;
  image: ImageRef | null;
}

export interface TagNode extends NodeBase {
  kind: "tag";
  count: number;
  /** 갈래별 게시물 수 { T: 2, V: 0 } (04 2.3의 nT·nV를 갈래 키 표로) */
  by: Record<FamilyKey, number>;
  avoid?: true;
  /** 10건 이상 */
  common?: true;
}

export type GraphNode = CompanyNode | ProductNode | OverviewNode | InfluencerNode | PostNode | TagNode;

export type GraphEdge = [source: string, target: string, kind: EdgeKind];

export interface Period {
  n: number;
  from: string;
  to: string;
  count: number;
}

export interface Family {
  key: FamilyKey;
  /** 지도 좌우(-1 왼쪽, +1 오른쪽) */
  side: number;
  /** 제품 노드 id(자리 표 순서) */
  products: string[];
  /** 인플루언서 id, 공통 순서(04 3.2) */
  people: string[];
  /** 게시물 id, 고리 순서(게시일 → 내부 키) */
  posts: string[];
}

export type XY = [number, number];

export interface SkySector {
  period: number;
  a0: number;
  a1: number;
  n: number;
}

export interface SkyLayout {
  /** 가로판 좌표(노드 id → [x, y]) */
  land: Record<string, XY>;
  /** 세로판(375) 좌표 */
  port: Record<string, XY>;
  /** 갈래별 구간 부채꼴(라디안, 12시 = -π/2, 시계 방향으로 증가) */
  sectors: Record<FamilyKey, SkySector[]>;
  /** 갈래별 별자리 중심과 반지름(가로판·세로판) */
  centers: Record<FamilyKey, { land: XY; port: XY; r1: number; r2: number; rInf: number }>;
}

export interface MapLayout {
  /** 관계 지도 좌표: 제품·사람 가지점(“{사람 id}|{갈래}”)·게시물 잎 */
  pos: Record<string, XY>;
  /** 갈래 펼침 좌표 */
  focus: Record<FamilyKey, Record<string, XY>>;
  /** 주제 낱말 좌표(태그 id → [x, y]) */
  topic: Record<string, XY>;
  /** 묶음 곡선 조절점 등 보기 고유 값 */
  [k: string]: unknown;
}

export interface ToolLayout {
  /** 고리 위 칸 위치(0~1 비율): 게시물·사람·갈래 허브 */
  slot: Record<string, number>;
  /** 사람 칸 범위 */
  span: Record<string, [number, number]>;
  /** 태그 평균 방향 단위 벡터 */
  tagDir: Record<string, XY>;
  [k: string]: unknown;
}

export interface GraphLayout {
  /** 배치 입력 지문(SHA-256 앞 12자, 04 3.3) */
  input: string;
  sky: SkyLayout;
  map: MapLayout;
  tool: ToolLayout;
}

export interface GraphData {
  v: 2;
  basis: { latest_published_at: string | null; latest_collected_at: string | null };
  legend_note: string;
  periods: Period[];
  families: Family[];
  /** 포맷별 최대 좋아요(크기 정규화, 같은 포맷 안에서만 비교) */
  format_max: Record<string, number>;
  /** 피할 표현 태그 → 이유(G5, site/src/data/avoid-tags.json) */
  avoid: Record<string, string>;
  nodes: GraphNode[];
  edges: GraphEdge[];
  layout: GraphLayout;
}

export const LEGEND_NOTE = "좋아요는 수집 시점(collected_at)의 값이고 게시물마다 지난 날수가 달라 같은 포맷 안에서만 비교합니다. 조회수는 수집되지 않았습니다.";
