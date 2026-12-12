// 목록·보드의 순수 로직 (7-9). 브라우저 스크립트와 단위 시험이 함께 쓴다. node 모듈을 가져오지 않는다.
// - 데이터 형식: 03 6.1 posts.vpe, 6.2 board.vpe
// - 주소 상태: 02 6절(기본값은 쓰지 않음, 모르는 값은 버림, 인플루언서는 h)
// - 복사 형식: 02 7.2 보드 목록 복사(S8)
// - 담기 저장: 02 8절 localStorage["vp-board-picks"]

export const FORMAT: Record<string, string> = { "blog-post": "블로그", carousel: "인스타 캐러셀", reel: "인스타 릴스", "single-image": "인스타 사진" };
export const FORMAT_SHORT: Record<string, string> = { "blog-post": "블로그 글", carousel: "캐러셀", reel: "릴스", "single-image": "사진" };
export const TYPE: Record<string, string> = { recipe: "레시피", review: "후기", promo: "홍보", lifestyle: "일상", gift: "선물", info: "정보" };
/** 인플루언서 표의 포맷 열(01 5.5) */
export const INF_FORMATS = ["blog-post", "carousel", "reel"] as const;

// ---------- 데이터 형식 ----------

/** 사진 파생본 참조. v는 만들어진 변형 이름("480.avif", "960.webp"), w·h는 가장 큰 변형의 크기 */
export interface PhotoRef {
  m: string;
  w: number;
  h: number;
  v: string[];
}

export interface PostRow {
  h: string;
  stem: string;
  short_title: string;
  title: string | null;
  alias: string;
  platform: "blog" | "insta";
  format: string;
  published_at: string;
  date_source: string | null;
  influencer: string;
  products: string[];
  content_type: string;
  tags: string[];
  dish: string | null;
  disclosure: boolean | null;
  metrics: { likes: number | null; comments: number | null; views: number | null };
  summary1: string | null;
  rep: Array<PhotoRef & { ocr: boolean }>;
  /** 카드 표지의 rep 번호(site-data pickCover·pairRanks, 8-3 C5). 없으면 -1 */
  ci: number;
  pair: string[];
  period: number | null;
  internal: { campaign_no: number | null; route: string | null; sponsored_qty: number | null; notion_url: string | null; product_tags: string[] };
  check_needed: number;
  url: string | null;
}

export interface InfluencerRef {
  h: string;
  slug: string;
  display_name: string | null;
  /** 표시 이름(display_name, 없으면 slug, S9) */
  name: string;
  handles: { blog: string | null; insta: string | null };
  posts: string[];
}

export interface ProductRef {
  h: string;
  slug: string;
  brand: string;
  name: string;
  full_name: string;
  short_name: string;
  category: string;
  posts: string[];
  gaps: { count: number; html: string } | null;
}

export interface PostsData {
  v: 1;
  build: string | null;
  basis: { built_at: string; latest_published_at: string | null; latest_collected_at: string | null; source_commit: string | null };
  periods: Array<{ n: number; from: string; to: string; count: number }>;
  avoid_tags: string[];
  posts: PostRow[];
  influencers: InfluencerRef[];
  products: ProductRef[];
  overviews: Array<{ h: string; slug: string; title: string; updated_at: string | null; sources: number }>;
  drafts: Array<{ h: string; folder: string; output: string | null; products: string[]; topic: string | null; created_at: string | null }>;
}

export interface BoardItem extends PhotoRef {
  /** 방향: 가로 l, 세로 p, 정사각 s */
  o: "l" | "p" | "s";
  kind: "blog-image" | "slide" | "slide-video-poster" | "cover" | "keyframe" | "text-frame";
  /** 위치 이름(이미지 001, 슬라이드 3, 표지, 장면 3, 동영상 01 장면 2) */
  label: string;
  /** 레포 기준 raw 경로(목록 복사에 그대로 들어감, 암호화 안에만) */
  path: string;
  stem: string;
  /** OCR로 읽힌 글자가 있음 */
  ocr: boolean;
  /** 위키 대표 이미지 */
  rep: boolean;
  scene: number | null;
  /** 초 */
  t: number | null;
  /** 영상 미디어 id */
  video: string | null;
}

export interface BoardData {
  v: 1;
  count: number;
  items: BoardItem[];
}

// ---------- 공통 ----------

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const nf = (v: number | null | undefined) => (v == null ? "-" : v.toLocaleString("ko-KR"));
export const mmss = (t: number) => {
  const s = Math.floor(t || 0);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
/** 찾기 칸 비교용: NFC, 소문자, 공백 하나로 */
export const norm = (s: unknown) => String(s ?? "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const stripTags = (html: string | null) => (html ?? "").replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e]!);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const list = (q: URLSearchParams, k: string) => (q.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const uniq = <T>(a: T[]) => [...new Set(a)];

/** 01 7절: 같은 목록에 같은 short_title이 둘 이상이면 뒤에 " ({형식})" */
export function distinctTitles(rows: Array<{ stem: string; short_title: string; format: string }>): Map<string, string> {
  const n = new Map<string, number>();
  for (const p of rows) n.set(p.short_title, (n.get(p.short_title) ?? 0) + 1);
  return new Map(rows.map((p) => [p.stem, (n.get(p.short_title) ?? 0) > 1 ? `${p.short_title} (${FORMAT[p.format] ?? p.format})` : p.short_title]));
}

/**
 * object-fit: cover 틀의 sizes(8-3 A5). 틀보다 넓은 사진은 잘리는 만큼 더 넓게 그려지므로 sizes의 각 길이에
 * max(1, 틀 높이/폭 × 사진 폭/높이)를 곱한다. 예: 4:5 틀(1.25)에 3:2 사진이면 1.875배. 크기를 모르면 그대로
 */
export function coverSizes(sizes: string, frameHW: number, w: number | null | undefined, h: number | null | undefined): string {
  if (!w || !h) return sizes;
  const k = Math.max(1, (frameHW * w) / h);
  if (k <= 1.001) return sizes;
  // 조건 "(min-width: …)" 안의 길이는 그대로 두고 각 항목 끝 길이만 키운다
  return sizes
    .split(",")
    .map((part) => part.replace(/(\d+(?:\.\d+)?)(rem|vw|px)\s*$/, (_, n: string, u: string) => `${Math.round(Number(n) * k * 10) / 10}${u}`))
    .join(",");
}

/** 사진 <picture>. 빌드의 picture()(remark-vp-wiki.ts)와 같은 마크업을 브라우저에서 만든다. cover: 틀 높이/폭(4:5 = 1.25), 주면 sizes를 잘리는 만큼 키운다 */
export function pictureMarkup(base: string, r: PhotoRef, alt: string, opts: { sizes?: string; eager?: boolean; cover?: number } = {}): string {
  const b = base.endsWith("/") ? base : `${base}/`;
  const url = (step: string, ext: string) => `${b}m/${r.m}-${step}.${ext}`;
  const dims = (step: string) => {
    const w = Math.min(Number(step), r.w);
    return [w, Math.round((r.h * w) / r.w)] as const;
  };
  const steps = (ext: string) => r.v.filter((x) => x.endsWith(`.${ext}`)).map((x) => x.split(".")[0]).sort((a, z) => Number(a) - Number(z));
  const avif = steps("avif");
  const webp = steps("webp");
  const fb = webp.includes("960") ? "960" : (webp.at(-1) ?? "480");
  const [fw, fh] = dims(fb);
  const sizes = opts.cover ? coverSizes(opts.sizes ?? "(min-width: 60rem) 14rem, 45vw", opts.cover, r.w, r.h) : (opts.sizes ?? "(min-width: 60rem) 14rem, 45vw");
  const set = (ext: string, s: string[]) => s.map((x) => `${url(x, ext)} ${dims(x)[0]}w`).join(", ");
  const source = avif.length ? `<source type="image/avif" srcset="${set("avif", avif)}"${avif.length > 1 ? ` sizes="${sizes}"` : ""}>` : "";
  const srcset = webp.length > 1 ? ` srcset="${set("webp", webp)}" sizes="${sizes}"` : "";
  const load = opts.eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"';
  return `<picture data-media="${r.m}">${source}<img src="${url(fb, "webp")}"${srcset} alt="${esc(alt)}" width="${fw}" height="${fh}"${load} decoding="async"></picture>`;
}

/** 카드 사진: 대표 이미지 중 글자 없는 첫 컷 → 첫 대표 이미지(01 5.3) */
/** 카드 표지: 빌드가 정한 번호(ci, 짝의 둘째는 다른 컷). 옛 데이터는 글자 없는 첫 컷 */
export const coverOf = (p: PostRow) => p.rep[p.ci ?? -1] ?? p.rep.find((r) => !r.ocr) ?? p.rep[0] ?? null;

// ---------- 게시물 목록 /posts/ (01 5.3, 02 6.2) ----------

export const POST_SORTS = ["date", "date-asc", "likes", "likes-asc"] as const;
export type PostSort = (typeof POST_SORTS)[number];

export interface PostState {
  product: string[];
  fmt: string[];
  type: string[];
  /** 인플루언서 h */
  inf: string;
  tag: string;
  disc: "" | "yes" | "no";
  from: string;
  to: string;
  q: string;
  sort: PostSort;
  view: "grid" | "table";
}

export const emptyPostState = (): PostState => ({ product: [], fmt: [], type: [], inf: "", tag: "", disc: "", from: "", to: "", q: "", sort: "date", view: "grid" });

/** 주소 → 상태. 데이터에 없는 값은 버린다 */
export function parsePostQuery(search: string, data: PostsData): PostState {
  const q = new URLSearchParams(search);
  const st = emptyPostState();
  const products = new Set(data.products.map((p) => p.slug));
  const tags = new Set(data.posts.flatMap((p) => p.tags));
  const infs = new Set(data.influencers.map((i) => i.h));
  st.product = uniq(list(q, "product").filter((x) => products.has(x)));
  st.fmt = uniq(list(q, "fmt").filter((x) => x in FORMAT));
  st.type = uniq(list(q, "type").filter((x) => x in TYPE));
  const inf = q.get("inf") ?? "";
  if (infs.has(inf)) st.inf = inf;
  const tag = (q.get("tag") ?? "").normalize("NFC");
  if (tags.has(tag)) st.tag = tag;
  const disc = q.get("disc");
  if (disc === "yes" || disc === "no") st.disc = disc;
  for (const k of ["from", "to"] as const) {
    const v = q.get(k) ?? "";
    if (DATE.test(v)) st[k] = v;
  }
  st.q = (q.get("q") ?? "").normalize("NFC").trim();
  const sort = q.get("sort") as PostSort;
  if (POST_SORTS.includes(sort)) st.sort = sort;
  if (q.get("view") === "table") st.view = "table";
  return st;
}

/** 상태 → 쿼리(앞의 "?" 없음). 기본값은 쓰지 않고 키 순서는 고정 */
export function postQueryString(st: PostState): string {
  const q = new URLSearchParams();
  for (const k of ["product", "fmt", "type"] as const) if (st[k].length) q.set(k, st[k].join(","));
  for (const k of ["inf", "tag", "disc", "from", "to", "q"] as const) if (st[k]) q.set(k, st[k]);
  if (st.sort !== "date") q.set("sort", st.sort);
  if (st.view !== "grid") q.set("view", st.view);
  return commas(q);
}

/** 여러 값 구분 쉼표는 그대로 둔다(02 6.2 `product=a,b`). 값 안의 쉼표도 같아지지만 slug·포맷·유형에는 쉼표가 없다 */
const commas = (q: URLSearchParams) => q.toString().replace(/%2C/gi, ",");

export type PostFacet = "product" | "fmt" | "type" | "inf" | "tag" | "disc" | "date";

export interface PostCtx {
  /** 인플루언서 slug → h */
  infH: Map<string, string>;
  /** stem → 찾기 대상 글자(norm) */
  hay: Map<string, string>;
}

export function postCtx(data: PostsData): PostCtx {
  const inf = new Map(data.influencers.map((i) => [i.slug, i]));
  return {
    infH: new Map(data.influencers.map((i) => [i.slug, i.h])),
    hay: new Map(
      data.posts.map((p) => {
        const who = inf.get(p.influencer);
        return [p.stem, norm([p.short_title, p.title, p.dish, stripTags(p.summary1), p.stem, who?.name, who?.handles.blog, who?.handles.insta, ...p.tags].filter(Boolean).join(" "))];
      }),
    ),
  };
}

/** 필터 통과 여부. skip은 그 묶음만 빼고 본다(필터 옆 건수, 02 12절) */
export function matchPost(p: PostRow, st: PostState, ctx: PostCtx, skip?: PostFacet): boolean {
  if (skip !== "product" && st.product.length && !st.product.some((x) => p.products.includes(x))) return false;
  if (skip !== "fmt" && st.fmt.length && !st.fmt.includes(p.format)) return false;
  if (skip !== "type" && st.type.length && !st.type.includes(p.content_type)) return false;
  if (skip !== "inf" && st.inf && ctx.infH.get(p.influencer) !== st.inf) return false;
  if (skip !== "tag" && st.tag && !p.tags.includes(st.tag)) return false;
  if (skip !== "disc" && st.disc && p.disclosure !== (st.disc === "yes")) return false;
  if (skip !== "date" && st.from && p.published_at < st.from) return false;
  if (skip !== "date" && st.to && p.published_at > st.to) return false;
  if (st.q && !(ctx.hay.get(p.stem) ?? "").includes(norm(st.q))) return false;
  return true;
}

/** 정렬. 좋아요 값이 없는 게시물은 방향과 상관없이 끝, 같으면 최근 게시일 */
export function sortPosts(rows: PostRow[], sort: PostSort): PostRow[] {
  const byDate = (a: PostRow, b: PostRow) => (b.published_at + b.stem).localeCompare(a.published_at + a.stem);
  const likes = (dir: 1 | -1) => (a: PostRow, b: PostRow) => {
    const x = a.metrics.likes;
    const y = b.metrics.likes;
    if (x == null || y == null) return x == null && y == null ? byDate(a, b) : x == null ? 1 : -1;
    return (x - y) * dir || byDate(a, b);
  };
  const cmp = { date: byDate, "date-asc": (a: PostRow, b: PostRow) => -byDate(a, b), likes: likes(-1), "likes-asc": likes(1) }[sort];
  return [...rows].sort(cmp);
}

/** 표 머리 정렬 단추: 처음은 내림차순, 같은 열을 다시 누르면 방향 반전(02 3.2) */
export const nextPostSort = (cur: PostSort, col: "date" | "likes"): PostSort => (cur === col ? `${col}-asc` : col) as PostSort;
export const ariaSortOf = (cur: string, col: string): "ascending" | "descending" | "none" =>
  cur === col ? "descending" : cur === `${col}-asc` ? "ascending" : "none";

export interface Chip {
  key: keyof PostState | "period";
  value: string;
  label: string;
}

/** 적용한 필터 칩(건수 띠 아래). 구간과 정확히 같은 from·to는 "구간 N" 칩 하나 */
export function postChips(st: PostState, data: PostsData): Chip[] {
  const prod = new Map(data.products.map((p) => [p.slug, p.full_name]));
  const inf = new Map(data.influencers.map((i) => [i.h, i.name]));
  const pr = data.periods.find((x) => x.from === st.from && x.to === st.to);
  return [
    ...st.product.map((v) => ({ key: "product" as const, value: v, label: prod.get(v) ?? v })),
    ...st.fmt.map((v) => ({ key: "fmt" as const, value: v, label: FORMAT[v] ?? v })),
    ...st.type.map((v) => ({ key: "type" as const, value: v, label: TYPE[v] ?? v })),
    ...(st.inf ? [{ key: "inf" as const, value: st.inf, label: inf.get(st.inf) ?? st.inf }] : []),
    ...(st.tag ? [{ key: "tag" as const, value: st.tag, label: `태그 ${st.tag}` }] : []),
    ...(st.disc ? [{ key: "disc" as const, value: st.disc, label: st.disc === "yes" ? "협찬 표기 있음" : "협찬 표기 없음" }] : []),
    ...(pr
      ? [{ key: "period" as const, value: String(pr.n), label: `구간 ${pr.n}` }]
      : [...(st.from ? [{ key: "from" as const, value: st.from, label: `${st.from}부터` }] : []), ...(st.to ? [{ key: "to" as const, value: st.to, label: `${st.to}까지` }] : [])]),
    ...(st.q ? [{ key: "q" as const, value: st.q, label: `"${st.q}"` }] : []),
  ];
}

/** 칩 하나 해제 */
export function unsetChip(st: PostState, c: Pick<Chip, "key" | "value">): PostState {
  const next = { ...st, product: [...st.product], fmt: [...st.fmt], type: [...st.type] };
  if (c.key === "period") {
    next.from = "";
    next.to = "";
  } else if (c.key === "product" || c.key === "fmt" || c.key === "type") next[c.key] = next[c.key].filter((x) => x !== c.value);
  else if (c.key === "inf" || c.key === "tag" || c.key === "from" || c.key === "to" || c.key === "q") next[c.key] = "";
  else if (c.key === "disc") next.disc = "";
  return next;
}

/** 필터만 지운다(정렬·보기는 남김) */
export const clearPostFilters = (st: PostState): PostState => ({ ...emptyPostState(), sort: st.sort, view: st.view });

/** 태그: 많이 쓴 순, 같으면 가나다 */
export function tagCounts(rows: PostRow[]): Array<[string, number]> {
  const n = new Map<string, number>();
  for (const p of rows) for (const t of p.tags) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
}

// ---------- 인플루언서 목록 /influencers/ (01 5.5) ----------

export const INF_SORT_KEYS = ["recent", "posts", "name", "blog", "carousel", "reel"] as const;
export type InfSortKey = (typeof INF_SORT_KEYS)[number];
export type InfSort = InfSortKey | `${InfSortKey}-asc`;
const SORT_FORMAT: Record<string, string> = { blog: "blog-post", carousel: "carousel", reel: "reel" };

export interface InfState {
  product: string;
  q: string;
  sort: InfSort;
}

export function parseInfQuery(search: string, data: PostsData): InfState {
  const q = new URLSearchParams(search);
  const st: InfState = { product: "", q: "", sort: "recent" };
  const p = q.get("product") ?? "";
  if (data.products.some((x) => x.slug === p)) st.product = p;
  st.q = (q.get("q") ?? "").normalize("NFC").trim();
  const s = q.get("sort") ?? "";
  if ((INF_SORT_KEYS as readonly string[]).includes(s.replace(/-asc$/, ""))) st.sort = s as InfSort;
  return st;
}

export function infQueryString(st: InfState): string {
  const q = new URLSearchParams();
  if (st.product) q.set("product", st.product);
  if (st.q) q.set("q", st.q);
  if (st.sort !== "recent") q.set("sort", st.sort);
  return q.toString();
}

export interface InfRow {
  h: string;
  slug: string;
  name: string;
  handles: { blog: string | null; insta: string | null };
  count: number;
  /** 포맷별 건수와 평균 좋아요(좋아요 값이 있는 게시물만 평균, 없으면 null) */
  formats: Record<string, { n: number; avg: number | null }>;
  recent: string | null;
}

/** 제품을 고르면 그 제품 게시물만 세고, 그 제품 게시물이 없는 사람은 뺀다 */
export function influencerRows(data: PostsData, product = ""): InfRow[] {
  const byInf = new Map<string, PostRow[]>();
  for (const p of data.posts) if (!product || p.products.includes(product)) byInf.set(p.influencer, [...(byInf.get(p.influencer) ?? []), p]);
  const rows: InfRow[] = [];
  for (const i of data.influencers) {
    const ps = byInf.get(i.slug) ?? [];
    if (product && !ps.length) continue;
    const formats: InfRow["formats"] = {};
    for (const f of INF_FORMATS) {
      const fp = ps.filter((p) => p.format === f);
      const likes = fp.map((p) => p.metrics.likes).filter((x): x is number => x != null);
      formats[f] = { n: fp.length, avg: likes.length ? Math.round(likes.reduce((a, b) => a + b, 0) / likes.length) : null };
    }
    rows.push({ h: i.h, slug: i.slug, name: i.name, handles: i.handles, count: ps.length, formats, recent: ps.map((p) => p.published_at).sort().at(-1) ?? null });
  }
  return rows;
}

export const matchInf = (r: InfRow, q: string) => !q || norm([r.name, r.slug, r.handles.blog, r.handles.insta].filter(Boolean).join(" ")).includes(norm(q));

/**
 * 정렬. 값이 없는 사람(그 포맷 게시물 없음, 최근 게시일 없음)은 방향과 상관없이 끝. 같으면 이름 순.
 * 이름 열만 처음 누를 때 가나다 순(name-asc)이다. 나머지 열은 처음이 내림차순
 */
export function sortInfluencers(rows: InfRow[], sort: InfSort): InfRow[] {
  const key = sort.replace(/-asc$/, "") as InfSortKey;
  const dir = sort.endsWith("-asc") ? 1 : -1;
  const byName = (a: InfRow, b: InfRow) => a.name.localeCompare(b.name, "ko");
  const val = (r: InfRow): number | string | null => {
    if (key === "recent") return r.recent;
    if (key === "posts") return r.count;
    if (key === "name") return r.name;
    const f = r.formats[SORT_FORMAT[key]];
    return f && f.n ? (f.avg ?? -1) : null;
  };
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    if (x == null || y == null) return x == null && y == null ? byName(a, b) : x == null ? 1 : -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "ko");
    return c * dir || byName(a, b);
  });
}

export const nextInfSort = (cur: InfSort, col: InfSortKey): InfSort => {
  if (col === "name") return cur === "name-asc" ? "name" : "name-asc";
  return cur === col ? `${col}-asc` : col;
};

// ---------- 소재 보드 /board/ (01 5.14) ----------

export const ORIENTS = { landscape: "l", portrait: "p", square: "s" } as const;
export type Orient = keyof typeof ORIENTS;

export interface BoardState {
  product: string;
  platform: "" | "blog" | "insta";
  /** 인플루언서 h */
  inf: string;
  orient: "" | Orient;
  notext: boolean;
  rep: boolean;
}

export const emptyBoardState = (): BoardState => ({ product: "", platform: "", inf: "", orient: "", notext: false, rep: false });

export function parseBoardQuery(search: string, data: PostsData): BoardState {
  const q = new URLSearchParams(search);
  const st = emptyBoardState();
  const p = q.get("product") ?? "";
  if (data.products.some((x) => x.slug === p)) st.product = p;
  const pl = q.get("platform");
  if (pl === "blog" || pl === "insta") st.platform = pl;
  const inf = q.get("inf") ?? "";
  if (data.influencers.some((i) => i.h === inf)) st.inf = inf;
  const o = q.get("orient") ?? "";
  if (o in ORIENTS) st.orient = o as Orient;
  st.notext = q.get("notext") === "1";
  st.rep = q.get("rep") === "1";
  return st;
}

export function boardQueryString(st: BoardState): string {
  const q = new URLSearchParams();
  for (const k of ["product", "platform", "inf", "orient"] as const) if (st[k]) q.set(k, st[k]);
  if (st.notext) q.set("notext", "1");
  if (st.rep) q.set("rep", "1");
  return q.toString();
}

export type BoardFacet = keyof BoardState;

/** post는 그 항목의 게시물(stem으로 찾은 posts.vpe 행), infH는 slug → h */
export function matchItem(it: BoardItem, post: PostRow | undefined, st: BoardState, infH: Map<string, string>, skip?: BoardFacet): boolean {
  if (!post) return false;
  if (skip !== "product" && st.product && !post.products.includes(st.product)) return false;
  if (skip !== "platform" && st.platform && post.platform !== st.platform) return false;
  if (skip !== "inf" && st.inf && infH.get(post.influencer) !== st.inf) return false;
  if (skip !== "orient" && st.orient && it.o !== ORIENTS[st.orient]) return false;
  if (skip !== "notext" && st.notext && it.ocr) return false;
  if (skip !== "rep" && st.rep && !it.rep) return false;
  return true;
}

/** 02 7.2 {위치}: 시각이 있는 항목(키프레임·자막 프레임)은 "장면 3, 00:12", 나머지는 위치 이름 */
export const whereOf = (it: Pick<BoardItem, "label" | "t" | "kind">) =>
  it.t != null && (it.kind === "keyframe" || it.kind === "text-frame") ? `${it.label}, ${mmss(it.t)}` : it.label;

/** 표 칸 글자 안의 | 를 \| 로(위키 표와 같은 규칙) */
const cell = (s: string) => s.replace(/\|/g, "\\|");

/**
 * 02 7.2 보드 목록 복사(S8, 시안 copyList). 행 순서는 담은 순서, 줄바꿈 LF, 끝 줄바꿈 없음.
 * builtAt은 basis.built_at("YYYY-MM-DD HH:MM" 또는 ISO), 앞 10자를 위키 기준일로 쓴다
 */
export function copyListText(items: BoardItem[], posts: Map<string, PostRow>, infs: Map<string, InfluencerRef>, builtAt: string): string {
  const rows = items.map((it) => {
    const p = posts.get(it.stem);
    const inf = p ? infs.get(p.influencer) : undefined;
    const disc = p?.disclosure == null ? "확인 불가" : p.disclosure ? "있음" : "없음";
    return `| [[${cell(it.path)}]] | ${cell(whereOf(it))} | [[wiki/posts/${it.stem}\\|${cell(p?.short_title ?? it.stem)}]] | [[wiki/influencers/${p?.influencer ?? ""}\\|${cell(inf?.name ?? p?.influencer ?? "")}]] | ${p?.published_at ?? ""} | ${disc} |`;
  });
  return [`소재 보드에서 고른 사진 ${items.length}장 (위키 기준일 ${builtAt.slice(0, 10)})`, "", "| 파일 | 위치 | 게시물 | 인플루언서 | 게시일 | 협찬 표기 |", "|---|---|---|---|---|---|", ...rows].join("\n");
}

// ---------- 담기 저장 (02 8절) ----------

export const PICKS_KEY = "vp-board-picks";
export const PICKS_VERSION = 1;

/**
 * 저장된 글자 → 담은 경로(담은 순서). JSON 오류나 판이 다르면 reset(지우고 빈 목록),
 * 지금 board.vpe에 없는 경로는 버리고 그 수를 dropped로 돌려준다
 */
export function readPicks(raw: string | null, known: Set<string>): { paths: string[]; dropped: number; reset: boolean } {
  if (raw == null) return { paths: [], dropped: 0, reset: false };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return { paths: [], dropped: 0, reset: true };
  }
  const o = v as { v?: unknown; paths?: unknown };
  if (!o || typeof o !== "object" || o.v !== PICKS_VERSION || !Array.isArray(o.paths)) return { paths: [], dropped: 0, reset: true };
  const all = uniq(o.paths.filter((x): x is string => typeof x === "string"));
  const paths = all.filter((x) => known.has(x));
  return { paths, dropped: all.length - paths.length, reset: false };
}

export const writePicks = (paths: string[], at: number) => JSON.stringify({ v: PICKS_VERSION, paths, at });
