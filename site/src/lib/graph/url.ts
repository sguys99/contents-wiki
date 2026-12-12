// 그래프 주소 상태 (04 8절, 02 6절). 해시에 view·node·mode·list·fmt·period만 둔다. 기본값은 쓰지 않고 모르는 값은 버린다.
// 제품 모드(어느 갈래로 들어갔나)와 패널 열림은 주소에 없다: node가 게시물 있는 제품이면 그 갈래로 들어간다(6.2).
// node 모듈 없음(브라우저·vitest 공용).

export type ViewName = "sky" | "map" | "tool";
export const VIEWS: ViewName[] = ["sky", "map", "tool"];
export const VIEW_NAME: Record<ViewName, string> = { sky: "별자리", map: "지도", tool: "도구" };
export const FILTER_FORMATS = ["blog-post", "carousel", "reel"] as const;

export interface GraphState {
  view: ViewName;
  /** 고른 노드 h 또는 "tag:{태그}" */
  node: string | null;
  /** 제품 모드 갈래 키(주소에 없음) */
  focus: string | null;
  /** 주제 모드 mode=topic */
  topic: boolean;
  /** 목록 판 list=1 */
  list: boolean;
  /** 도구 형식 필터(fmt=) */
  fmt: string[];
  /** 도구 구간 필터(period=) */
  period: number | null;
  /** 상세 패널 열림(주소에 없음) */
  panel: boolean;
}

export const DEFAULT_STATE: GraphState = { view: "sky", node: null, focus: null, topic: false, list: false, fmt: [], period: null, panel: false };

export interface UrlKnown {
  /** 있는 노드 id인가 */
  hasNode(id: string): boolean;
  /** 있는 구간 번호들 */
  periods: number[];
}

/** 해시 → 상태 조각. 모르는 키·값은 빠진다. view가 없으면 결과에 view가 없다(저장값 → sky 순서는 부르는 쪽) */
export function parseHash(hash: string, known: UrlKnown): Partial<GraphState> {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const out: Partial<GraphState> = {};
  const v = q.get("view");
  if (v && (VIEWS as string[]).includes(v)) out.view = v as ViewName;
  const node = q.get("node")?.normalize("NFC");
  if (node && known.hasNode(node)) out.node = node;
  if (q.get("mode") === "topic") out.topic = true;
  if (q.get("list") === "1") out.list = true;
  const fmt = (q.get("fmt") ?? "").split(",").filter((f) => (FILTER_FORMATS as readonly string[]).includes(f));
  if (fmt.length) out.fmt = FILTER_FORMATS.filter((f) => fmt.includes(f));
  const per = Number(q.get("period"));
  if (Number.isInteger(per) && known.periods.includes(per)) out.period = per;
  return out;
}

const enc = (s: string) => encodeURIComponent(s).replace(/%3A/gi, ":").replace(/%2C/gi, ",");

/** 상태 → 해시("" 또는 "#view=map&node=…"). 키 순서 고정 view node mode list fmt period */
export function stateHash(s: GraphState): string {
  const parts: string[] = [];
  if (s.view !== "sky") parts.push(`view=${s.view}`);
  if (s.node) parts.push(`node=${enc(s.node)}`);
  if (s.topic) parts.push("mode=topic");
  if (s.list) parts.push("list=1");
  if (s.fmt.length) parts.push(`fmt=${s.fmt.join(",")}`);
  if (s.period != null) parts.push(`period=${s.period}`);
  return parts.length ? `#${parts.join("&")}` : "";
}

/** 마지막 본 보기(04 6.2): 주소 view= → 저장값 → sky */
export function initialView(fromHash: ViewName | undefined, stored: string | null): ViewName {
  if (fromHash) return fromHash;
  if (stored && (VIEWS as string[]).includes(stored)) return stored as ViewName;
  return "sky";
}
