// 목록·보드 데이터 파일 (03 6.1 posts.vpe, 6.2 board.vpe, 7-9). 빌드에서 한 번 만들고 /_data/{이름}.vpe로 싣는다.
// 지금(7-9)은 JSON → gzip까지다. 7-12가 gzip 다음에 AES-GCM 봉투(05 4절)를 씌운다(data-files.ts의 encode 한 곳).
// raw에서는 03 5절 표의 필드만 읽는다: meta.json(images[].file, media[].dir, video_slides), scenes.json(id, start,
// keyframe, keyframe_time, text_frames[].path·time), ocr.json items[경로].text의 유무. 원본 URL·OCR 좌표는 싣지 않는다.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PostInfo, SiteData } from "./site-data.ts";
import { routeKey } from "./routes.ts";
import { liftLede } from "./page-text.ts";
import { photoVariants } from "./media-core.ts";
import type { MediaResolver, ResolvedMedia } from "./media.ts";
import type { Basis } from "./basis.ts";
import type { IndexEntry } from "./wiki-index.ts";
import type { BoardItem, PhotoRef, PostsData } from "./list-logic.ts";
import avoidJson from "../data/avoid-tags.json" with { type: "json" };

/**
 * 회사 피할 표현(wiki/company/vanaplace.md "피할 표현", 건강 효능 주장)에 닿는 위키 태그(G5). 숨기지 않고 표시만 붙인다.
 * 목록은 site/src/data/avoid-tags.json(태그 → 이유, 04 2.1). 공복·다이어트식단은 먹는 때·장면이라 넣지 않는다(final-review 5절)
 */
export const AVOID_REASONS: Record<string, string> = avoidJson;
export const AVOID_TAGS = Object.keys(AVOID_REASONS);

/** 사진 파생본 → 목록·보드용 짧은 참조. w·h는 가장 큰 변형의 크기(변형 폭 = min(단계, w)) */
export function photoRef(r: ResolvedMedia | null | undefined): PhotoRef | null {
  if (!r?.id || !r.media) return null;
  const all = [...photoVariants(r.media, "avif"), ...photoVariants(r.media, "webp")];
  if (!all.length) return null;
  const big = all.reduce((a, b) => (b.w > a.w ? b : a));
  return { m: r.id, w: big.w, h: big.h, v: all.map((x) => x.name) };
}

/** 가로·세로·정사각 (시안 build-data와 같은 경계: 1.05, 0.95) */
export const orientOf = (w: number, h: number): "l" | "p" | "s" => {
  const r = w / h;
  return r > 1.05 ? "l" : r < 0.95 ? "p" : "s";
};

/** G2 협찬 구간: 게시일을 정렬해 앞 날짜와 14일 넘게 벌어지면 새 구간(04 1절). 1부터 */
export function periodsOf(dates: string[]): Array<{ n: number; from: string; to: string; count: number }> {
  const days = [...new Set(dates)].sort();
  const out: Array<{ n: number; from: string; to: string; count: number }> = [];
  for (const d of days) {
    const cur = out.at(-1);
    if (cur && (Date.parse(d) - Date.parse(cur.to)) / 864e5 <= 14) cur.to = d;
    else out.push({ n: out.length + 1, from: d, to: d, count: 0 });
  }
  for (const p of out) p.count = dates.filter((d) => d >= p.from && d <= p.to).length;
  return out;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : null);
const handleOf = (stem: string) => /^\d{8}-(?:blog|insta)-(.+)-[^-]+$/.exec(stem)?.[1] ?? null;

/**
 * 03 6.1 posts.vpe. summary1은 `## 요약` 첫 문장을 4절 규칙으로 바꾼 HTML(renderInline을 넘겨받는다).
 * 시안과 다른 점: rep에 변형 목록 v와 글자 유무 ocr, 맨 위에 periods(구간 표)와 avoid_tags(G5)를 더했다.
 */
export async function buildPostsData(
  sd: SiteData,
  basis: Basis,
  inline: (md: string, file: string) => Promise<string>,
): Promise<PostsData> {
  const periods = periodsOf(sd.posts.map((p) => p.date));
  const periodOf = (d: string) => periods.find((p) => d >= p.from && d <= p.to)?.n ?? null;
  const entryOf = new Map(sd.index.entries.map((e) => [`${e.collection}/${e.id}`, e]));
  const posts = [];
  for (const p of [...sd.posts].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))) {
    const e = entryOf.get(`posts/${p.id}`)!;
    const d = p.data;
    const lede = liftLede(e.body, "요약").lede;
    const metrics = (d.metrics ?? {}) as Record<string, unknown>;
    const rep = p.reps.map((r) => ({ ...photoRef(r.media)!, ocr: r.text })).filter((r) => r.m);
    posts.push({
      h: p.h,
      stem: p.id,
      short_title: p.title,
      title: str(d.title),
      alias: `${p.id.slice(2, 8)} ${handleOf(p.id) ?? ""}`.trim(),
      platform: p.platform,
      format: p.format,
      published_at: p.date,
      date_source: str(d.date_source),
      influencer: p.influencer,
      products: p.products,
      content_type: String(d.content_type ?? ""),
      tags: Array.isArray(d.tags) ? (d.tags as unknown[]).map(String) : [],
      dish: str(d.dish),
      disclosure: p.disclosure,
      metrics: { likes: num(metrics.likes), comments: num(metrics.comments), views: num(metrics.views) },
      summary1: lede ? await inline(lede, e.file) : null,
      rep,
      ci: p.cover ? rep.findIndex((r) => r.m === p.cover!.media.id) : -1,
      pair: p.pair,
      period: periodOf(p.date),
      internal: {
        campaign_no: p.campaign,
        route: p.route,
        sponsored_qty: num(d.sponsored_qty),
        notion_url: str(d.notion_url),
        product_tags: p.products.map((s) => String(sd.product.get(s)?.data.notion_tag ?? "")).filter(Boolean),
      },
      check_needed: p.checkNeeded,
      url: str(d.url),
    });
  }
  const products = [];
  for (const pr of sd.products) {
    const items = pr.gaps ? await Promise.all(pr.gaps.map((g) => inline(g, `wiki/products/${pr.id}.md`))) : null;
    products.push({
      h: pr.h,
      slug: pr.id,
      brand: String(pr.data.brand ?? ""),
      name: String(pr.data.name ?? ""),
      full_name: pr.fullName,
      short_name: pr.shortName,
      category: pr.category,
      posts: pr.posts.map((x) => x.id),
      gaps: items ? { count: items.length, html: items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>` : "" } : null,
    });
  }
  const of = (c: IndexEntry["collection"]) => sd.index.entries.filter((e) => e.collection === c);
  const hOf = (c: IndexEntry["collection"], id: string) => sd.index.routes.byKey.get(routeKey(c, id))!;
  return {
    v: 1,
    build: basis.source_commit,
    basis,
    periods,
    avoid_tags: AVOID_TAGS,
    posts,
    influencers: sd.influencers.map((i) => ({ h: i.h, slug: i.id, display_name: str(i.data.display_name), name: i.name, handles: i.handles, posts: i.posts.map((x) => x.id) })),
    products,
    overviews: of("overviews").map((e) => ({ h: hOf("overviews", e.id), slug: e.id, title: String(e.data.title ?? e.id), updated_at: str(e.data.updated_at), sources: Array.isArray(e.data.sources) ? e.data.sources.length : 0 })),
    drafts: of("drafts").map((e) => ({
      h: hOf("drafts", e.id),
      folder: e.id,
      output: str(e.data.output),
      products: Array.isArray(e.data.products) ? (e.data.products as unknown[]).map(String) : [],
      topic: str(e.data.topic),
      created_at: str(e.data.created_at),
    })),
  };
}

interface Meta {
  platform: "blog" | "insta";
  format?: string;
  images?: Array<{ file: string }>;
  video_slides?: number[];
  media?: Array<{ dir: string }>;
}
interface Scene { id: number; start: number; keyframe?: string; keyframe_time?: number; text_frames?: Array<{ path: string; time?: number }> }
const readJson = <T>(f: string): T | null => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : null);

/** 영상 폴더 → 장면 이름 앞부분: 릴스 "", 블로그 "동영상 01 ", 캐러셀 영상 슬라이드 "슬라이드 18 " */
export function scenePrefix(dir: string): string {
  if (dir === "." || dir === "") return "";
  const v = /^video-(\d+)$/.exec(dir);
  if (v) return `동영상 ${v[1]} `;
  const s = /^slide-(\d+)$/.exec(dir);
  if (s) return `슬라이드 ${Number(s[1])} `;
  return `${dir} `;
}

/**
 * 03 6.2 board.vpe 항목. 게시물 순서는 게시일 내림차순(목록 기본 정렬과 같음), 게시물 안에서는
 * 블로그 사진 → 슬라이드 → 표지 → 영상 장면(키프레임, 자막 프레임) 순. 파생본이 없는 원본은 넣지 않는다.
 * 영상, 원문 전체 캡처(page-full), 블로그 영상 썸네일(thumbnail.jpg)은 보드에 없다(7-8 boardCount와 같은 규칙).
 */
export function buildBoardItems(root: string, sd: SiteData, media: MediaResolver): BoardItem[] {
  const out: BoardItem[] = [];
  const order = [...sd.posts].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  for (const p of order) out.push(...postBoardItems(root, p, media));
  return out;
}

export function postBoardItems(root: string, p: PostInfo, media: MediaResolver): BoardItem[] {
  const rawDir = String(p.data.raw ?? "").replace(/\/$/, "");
  if (!rawDir) return [];
  const abs = path.join(root, rawDir);
  const meta = readJson<Meta>(path.join(abs, "meta.json"));
  if (!meta) return [];
  const ocrItems = readJson<{ items?: Record<string, { text?: string }> }>(path.join(abs, "ocr.json"))?.items ?? {};
  const reps = new Set(p.reps.map((r) => r.path));
  const out: BoardItem[] = [];
  const push = (rel: string, kind: BoardItem["kind"], label: string, extra: Partial<BoardItem> = {}) => {
    const repoPath = `${rawDir}/${rel}`;
    const ref = photoRef(media.resolveRaw(repoPath));
    if (!ref) return;
    out.push({
      ...ref,
      o: orientOf(ref.w, ref.h),
      kind,
      label,
      path: repoPath,
      stem: p.id,
      ocr: !!ocrItems[rel]?.text?.trim(),
      rep: reps.has(repoPath),
      scene: null,
      t: null,
      video: null,
      ...extra,
    });
  };

  if (meta.platform === "blog") {
    for (const img of meta.images ?? []) push(img.file, "blog-image", `이미지 ${(/(\d+)\.\w+$/.exec(img.file)?.[1] ?? img.file).padStart(3, "0")}`);
  } else {
    const videoSlides = new Set(meta.video_slides ?? []);
    const dir = path.join(abs, "images");
    const files = existsSync(dir) ? readdirSync(dir).filter((n) => !n.startsWith(".")).sort() : [];
    for (const f of files) {
      const n = Number(/^(\d+)\./.exec(f)?.[1]);
      if (!Number.isFinite(n)) continue;
      push(`images/${f}`, videoSlides.has(n) ? "slide-video-poster" : "slide", `슬라이드 ${n}`);
    }
    for (const c of ["cover.jpg", "cover.webp"]) {
      const before = out.length;
      push(c, "cover", "표지");
      if (out.length > before) break;
    }
  }
  for (const v of meta.media ?? []) {
    const dir = v.dir || ".";
    const pre = dir === "." ? "" : `${dir}/`;
    const video = media.resolveRaw(`${rawDir}/${pre}video.mp4`)?.id ?? null;
    const scenes = readJson<Scene[]>(path.join(abs, pre, "scenes.json")) ?? [];
    const prefix = scenePrefix(dir);
    for (const s of scenes) {
      const label = `${prefix}장면 ${s.id}`;
      if (s.keyframe) push(`${pre}${s.keyframe}`, "keyframe", label, { scene: s.id, t: s.keyframe_time ?? s.start, video });
      for (const tf of s.text_frames ?? []) push(`${pre}${tf.path}`, "text-frame", label, { scene: s.id, t: tf.time ?? s.start, video });
    }
  }
  return out;
}

/** 보드 항목 종류별 수(03 6.2 표와 대조) */
export const tally = (items: BoardItem[]) => items.reduce<Record<string, number>>((a, it) => ((a[it.kind] = (a[it.kind] ?? 0) + 1), a), {});
