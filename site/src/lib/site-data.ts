// 페이지 사이에 걸친 파생 데이터 (7-8). 홈·게시물·허브·제품 페이지가 같은 값을 쓴다.
// 위키 frontmatter와 본문, raw의 ocr.json 글자 유무만 읽는다(03 5절). 빌드당 한 번 계산한다.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadSiteIndex, type IndexEntry, type SiteIndex } from "./wiki-index.ts";
import { pageHref, routeKey } from "./routes.ts";
import { influencerName, productFullName, productShortName } from "./names.ts";
import { defaultMediaResolver, type MediaResolver, type ResolvedMedia } from "./media.ts";
import { pairRanks, pickCover } from "./media-core.ts";

import { FORMAT, FORMAT_SHORT, TYPE } from "./list-logic.ts";
export { FORMAT, FORMAT_SHORT, TYPE };
export const OUTPUT: Record<string, string> = { blog: "블로그", carousel: "캐러셀", caption: "캡션", reel: "릴스 대본", detail: "상세페이지", ad: "광고" };

export interface Shot {
  /** 레포 기준 원본 경로(암호화 영역 안에서만, 사진 보기 경로 복사) */
  path: string;
  media: ResolvedMedia;
  /** OCR로 읽힌 글자가 있음 */
  text: boolean;
}

export interface PostInfo {
  id: string;
  h: string;
  href: string;
  data: Record<string, unknown>;
  title: string;
  platform: "blog" | "insta";
  format: string;
  date: string;
  influencer: string;
  products: string[];
  campaign: number | null;
  route: string | null;
  likes: number | null;
  comments: number | null;
  disclosure: boolean | null;
  checkNeeded: number;
  /** 위키 `## 대표 이미지` 임베드 */
  reps: Shot[];
  /** 카드 사진: 대표 이미지 중 글자 없는 첫 컷 → 첫 대표 이미지 */
  cover: Shot | null;
  /** 같은 인플루언서 + 같은 협찬 번호 + 다른 플랫폼 */
  pair: string[];
}

export interface InfluencerInfo {
  id: string;
  h: string;
  href: string;
  data: Record<string, unknown>;
  name: string;
  handles: { blog: string | null; insta: string | null };
  posts: PostInfo[];
}

export interface SellingPoint {
  label: string | null;
  md: string;
}

export interface ProductInfo {
  id: string;
  h: string;
  href: string;
  data: Record<string, unknown>;
  fullName: string;
  shortName: string;
  category: string;
  sizes: string[];
  prices: Record<string, number | null>;
  posts: PostInfo[];
  photo: ResolvedMedia | null;
  /** `### 회사 자료와 비교`의 "게시물에 드물게 나온 회사 포인트" 하위 목록(마크다운). 비교 절이 없으면 null */
  gaps: string[] | null;
  /** `## 특징·셀링포인트` 항목 */
  points: SellingPoint[];
}

export interface SiteData {
  index: SiteIndex;
  posts: PostInfo[];
  /** 게시일 오름차순(같은 날은 stem 순) */
  byDate: PostInfo[];
  post: Map<string, PostInfo>;
  influencers: InfluencerInfo[];
  influencer: Map<string, InfluencerInfo>;
  products: ProductInfo[];
  product: Map<string, ProductInfo>;
  hrefOf: (collection: IndexEntry["collection"], id: string) => string;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : null);

/** 마크다운 본문에서 `## {제목}` 절의 글자(다음 `## `까지) */
export function section(body: string, title: string): string | null {
  const lines = body.split("\n");
  const i = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (i < 0) return null;
  const out: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (/^## /.test(l)) break;
    out.push(l);
  }
  return out.join("\n");
}

/** `### {제목}` 하위 절 */
export function subsection(body: string, title: string): string | null {
  const lines = body.split("\n");
  const i = lines.findIndex((l) => l.trim() === `### ${title}`);
  if (i < 0) return null;
  const out: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (/^#{2,3} /.test(l)) break;
    out.push(l);
  }
  return out.join("\n");
}

/** 제품 빈칸: `### 회사 자료와 비교`의 "게시물에 드물게 나온 회사 포인트"(또는 "거의 말하지 않은 … 셀링포인트") 항목 아래 들여 쓴 목록 */
export function parseGaps(productBody: string): string[] | null {
  const sec = subsection(productBody, "회사 자료와 비교");
  if (sec == null) return null;
  const lines = sec.split("\n");
  // 항목 이름은 제품마다 조금씩 다르다: "게시물에 드물게 나온 회사 포인트", "인플루언서가 거의 말하지 않은 회사(자료) 셀링포인트"
  const i = lines.findIndex((l) => /^- \*\*[^*]*(드물게 나온|거의 말하지 않은)[^*]*\*\*/.test(l));
  if (i < 0) return [];
  const out: string[] = [];
  for (const l of lines.slice(i + 1)) {
    const m = /^\s{2,}- (.*)$/.exec(l);
    if (m) out.push(m[1]);
    else if (/^- /.test(l) || (l.trim() && !/^\s/.test(l))) break;
  }
  return out;
}

/** "테루아: 석회암…" → "**테루아**: 석회암…" (홈 빈칸 목록의 요지 굵게, 시안과 같음) */
export const boldLead = (md: string) => (/^\*\*/.test(md) ? md : md.replace(/^([^:：(\[]{2,40}):\s/, "**$1**: "));

/**
 * 빈칸 한 줄 → 표의 두 칸(홈 "제품별 빈칸" 표, 8-3 A1). 글자는 그대로 나눌 뿐이다.
 * 괄호·따옴표·위키링크 밖의 첫 ": " 앞이 포인트, 뒤가 건수와 게시물. 콜론이 없으면 첫 "N건" 앞을 포인트로("손수확 3건(…), …").
 * 둘 다 없으면 한 칸(rest 빈 문자열)
 */
export function splitGap(md: string): { label: string; rest: string } {
  const s = md.replace(/^\*\*([^*]+)\*\*/, "$1");
  let depth = 0;
  let quote = false;
  for (let i = 0; i < Math.min(s.length, 90); i++) {
    const c = s[i];
    if (c === '"') quote = !quote;
    else if (quote) continue;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
    else if ((c === ":" || c === "：") && depth === 0 && /\s/.test(s[i + 1] ?? "")) return { label: s.slice(0, i).trim(), rest: s.slice(i + 1).trim() };
  }
  const m = /^([^(,:：[\d]{2,40}?)\s+(\d+건[\s\S]*)$/.exec(s);
  if (m) return { label: m[1].trim(), rest: m[2].trim() };
  return { label: s.trim(), rest: "" };
}

/** `## 특징·셀링포인트` 최상위 목록 항목. "- **요지**: 설명"이면 요지를 label로 */
export function parsePoints(productBody: string): SellingPoint[] {
  const sec = section(productBody, "특징·셀링포인트") ?? "";
  const out: SellingPoint[] = [];
  for (const l of sec.split("\n")) {
    const m = /^- (.*)$/.exec(l);
    if (!m) continue;
    const lab = /^\*\*(.+?)\*\*/.exec(m[1]);
    out.push({ label: lab ? lab[1] : null, md: m[1] });
  }
  return out;
}

/** 게시물 본문의 "확인 필요" 메모 수 */
export const countChecks = (body: string) => (body.match(/확인 필요[:：]/g) ?? []).length;

const ocrCache = new Map<string, Record<string, { text?: string }>>();
function ocrItems(root: string, rawDir: string) {
  if (!ocrCache.has(rawDir)) {
    const f = path.join(root, rawDir, "ocr.json");
    ocrCache.set(rawDir, existsSync(f) ? ((JSON.parse(readFileSync(f, "utf8")) as { items?: Record<string, { text?: string }> }).items ?? {}) : {});
  }
  return ocrCache.get(rawDir)!;
}

function shotsOf(root: string, rawDir: string, body: string, media: MediaResolver): Shot[] {
  const sec = section(body, "대표 이미지") ?? "";
  const out: Shot[] = [];
  const ocr = ocrItems(root, rawDir);
  for (const m of sec.matchAll(/!\[\[(raw\/[^\]|]+)\]\]/g)) {
    const r = media.resolveRaw(m[1]);
    if (!r?.id) continue;
    const rel = m[1].slice(rawDir.length + 1);
    out.push({ path: m[1], media: r, text: !!ocr[rel]?.text?.trim() });
  }
  return out;
}

const cache = new Map<string, SiteData>();

export function siteData(base: string, opts: { index?: SiteIndex; media?: MediaResolver } = {}): SiteData {
  const index = opts.index ?? loadSiteIndex();
  const key = `${base}\0${index.root}`;
  if (!opts.index && cache.has(key)) return cache.get(key)!;
  const media = opts.media ?? defaultMediaResolver(index.root);
  const hrefOf = (collection: IndexEntry["collection"], id: string) => pageHref(base, index.routes.byKey.get(routeKey(collection, id))!);
  const of = (c: IndexEntry["collection"]) => index.entries.filter((e) => e.collection === c);

  const posts: PostInfo[] = of("posts").map((e) => {
    const d = e.data;
    const rawDir = String(d.raw ?? "").replace(/\/$/, "");
    const reps = rawDir ? shotsOf(index.root, rawDir, e.body, media) : [];
    const metrics = (d.metrics ?? {}) as Record<string, unknown>;
    return {
      id: e.id,
      h: index.routes.byKey.get(routeKey("posts", e.id))!,
      href: hrefOf("posts", e.id),
      data: d,
      title: str(d.short_title) ?? e.id,
      platform: d.platform as "blog" | "insta",
      format: String(d.format),
      date: String(d.published_at),
      influencer: /\[\[wiki\/influencers\/([^\]|]+)\]\]/.exec(String(d.influencer))?.[1] ?? "",
      products: Array.isArray(d.products) ? (d.products as string[]) : [],
      campaign: num(d.campaign_no),
      route: str(d.route),
      likes: num(metrics.likes),
      comments: num(metrics.comments),
      disclosure: typeof d.disclosure === "boolean" ? d.disclosure : null,
      checkNeeded: countChecks(e.body),
      reps,
      cover: null,
      pair: [],
    };
  });
  // 표지: 짝의 둘째는 다른 대표 이미지(8-3 C5, media.mjs 원형 썸네일과 같은 규칙)
  const ranks = pairRanks(posts.map((p) => ({ id: p.id, date: p.date, influencer: p.influencer, campaign: p.campaign, platform: p.platform })));
  for (const p of posts) p.cover = pickCover(p.reps, ranks.get(p.id) ?? 0);
  for (const p of posts) {
    p.pair = posts
      .filter((q) => q !== p && q.influencer === p.influencer && p.campaign != null && q.campaign === p.campaign && q.platform !== p.platform)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((q) => q.id);
  }
  const byDate = [...posts].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const desc = (a: PostInfo, b: PostInfo) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

  const influencers: InfluencerInfo[] = of("influencers").map((e) => {
    const hd = (e.data.handles ?? {}) as { blog?: string | null; insta?: string | null };
    return {
      id: e.id,
      h: index.routes.byKey.get(routeKey("influencers", e.id))!,
      href: hrefOf("influencers", e.id),
      data: e.data,
      name: influencerName(e.data, e.id),
      handles: { blog: hd.blog ?? null, insta: hd.insta ?? null },
      posts: posts.filter((p) => p.influencer === e.id).sort(desc),
    };
  });

  const products: ProductInfo[] = of("products").map((e) => {
    const imgSec = section(e.body, "제품 이미지") ?? "";
    // 임베드(![[…]]) 먼저, 그다음 표의 링크 순으로 축소본이 있는 첫 사진
    const cands = [...imgSec.matchAll(/!\[\[(references\/[^\]|]+)\]\]/g), ...imgSec.matchAll(/\[\[(references\/img\/[^\]|\\]+)/g)].map((m) => m[1]);
    let photo: ResolvedMedia | null = null;
    for (const c of cands) {
      const r = media.resolveProductPhoto(c);
      if (r?.id) {
        photo = r;
        break;
      }
    }
    return {
      id: e.id,
      h: index.routes.byKey.get(routeKey("products", e.id))!,
      href: hrefOf("products", e.id),
      data: e.data,
      fullName: productFullName(e.data),
      shortName: productShortName(e.data),
      category: String(e.data.category ?? ""),
      sizes: Array.isArray(e.data.sizes) ? (e.data.sizes as string[]) : [],
      prices: (e.data.prices ?? {}) as Record<string, number | null>,
      posts: posts.filter((p) => p.products.includes(e.id)).sort(desc),
      photo,
      gaps: parseGaps(e.body),
      points: parsePoints(e.body),
    };
  });

  const data: SiteData = {
    index,
    posts,
    byDate,
    post: new Map(posts.map((p) => [p.id, p])),
    influencers,
    influencer: new Map(influencers.map((i) => [i.id, i])),
    products,
    product: new Map(products.map((p) => [p.id, p])),
    hrefOf,
  };
  if (!opts.index) cache.set(key, data);
  return data;
}

/** 01 7절: 같은 목록에 같은 short_title이 둘 이상이면 뒤에 " ({형식})" */
export function distinctTitles(list: PostInfo[]): Map<string, string> {
  const n = new Map<string, number>();
  for (const p of list) n.set(p.title, (n.get(p.title) ?? 0) + 1);
  return new Map(list.map((p) => [p.id, (n.get(p.title) ?? 0) > 1 ? `${p.title} (${FORMAT[p.format] ?? p.format})` : p.title]));
}

/** 홈 최근 게시물: 게시일 내림차순, 같은 협찬 번호의 블로그·인스타 짝은 최근 것 한 건만 */
export function recentPosts(sd: SiteData, n: number): PostInfo[] {
  const taken = new Set<string>();
  const out: PostInfo[] = [];
  for (const p of [...sd.posts].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))) {
    if (taken.has(p.id)) continue;
    taken.add(p.id);
    p.pair.forEach((x) => taken.add(x));
    out.push(p);
    if (out.length === n) break;
  }
  return out;
}

/** 원화 "24,500원" */
export const won = (v: number | null | undefined) => (v == null ? "기록 없음" : `${v.toLocaleString("ko-KR")}원`);
export const nf = (v: number | null | undefined) => (v == null ? "-" : v.toLocaleString("ko-KR"));
/** 게시물 머리 게시일 "2026년 3월 6일"(D4) */
export const dLong = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
};

/**
 * 소재 보드 항목 수(03 6.2 board.vpe의 count와 같은 규칙): raw 사진·슬라이드·표지·키프레임·자막 프레임.
 * 영상, 원문 전체 캡처, 블로그 영상 썸네일(thumbnail.jpg)은 보드에 없다
 */
export function boardCount(sources: Record<string, string>, recipeOf: (id: string) => string | undefined): number {
  let n = 0;
  for (const [p, id] of Object.entries(sources)) {
    if (!p.startsWith("raw/") || /\/thumbnail\.jpg$/.test(p)) continue;
    const r = recipeOf(id);
    if (r && r !== "video" && r !== "page-full") n++;
  }
  return n;
}
