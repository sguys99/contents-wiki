// 게시물 상세 화면의 미디어 칸·갤러리·사진 보기 데이터 (7-8). 03 6.5 JSON 섬(#vp-post)은 그대로 두고,
// 화면이 더 필요한 값(원본 경로 = 경로 복사, 영상 주소, 장면 정리본)은 #vp-ui 섬에 따로 싣는다.
// 둘 다 <main> 안이라 7-12에서 함께 암호화된다(05 9.2 B: raw 경로는 암호문 안에만).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { postMediaData, type PostMedia } from "./post-media.ts";
import { mediaUrl, type MediaResolver, type ResolvedMedia, ManifestMediaResolver } from "./media.ts";
import { fallbackVariant } from "./media-core.ts";
import { locationName } from "./remark-vp-wiki.ts";
import { sceneNotes, type SceneNote } from "./page-text.ts";

export interface ViewItem {
  /** 0부터 */
  k: number;
  label: string;
  /** 칸 번호 띠·갤러리 캡션 번호 ("007", "3") */
  n: string;
  path: string;
  media: ResolvedMedia;
  text: boolean | null;
  gif: boolean;
  /** 캐러셀 영상 슬라이드의 영상 폴더 */
  video: string | null;
}

export interface ViewVideo {
  dir: string;
  label: string;
  m: string;
  src: string;
  poster: string | null;
  w: number;
  h: number;
  duration: number | null;
  speech: boolean | null;
  scenes: Array<{ id: number; start: number; end: number; ocr: string | null }>;
}

export interface PostView {
  media: PostMedia;
  kind: "blog" | "carousel" | "reel" | "single";
  items: ViewItem[];
  videos: ViewVideo[];
  cover: ViewItem | null;
  notes: Record<number, SceneNote>;
  /** 미디어 id → 레포 경로(이 게시물 폴더 안의 모든 파생본) */
  paths: Record<string, string>;
  /** 첫 화면에 띄울 사진 순번 */
  start: number;
  pageFull: { m: string; tiles: number } | null;
}

interface MetaVideo { dir: string; speech?: boolean }

const kindOf = (format: string): PostView["kind"] => (format === "reel" ? "reel" : format === "carousel" ? "carousel" : format === "blog-post" ? "blog" : "single");

export function postView(root: string, rawDir: string, format: string, body: string, resolver: MediaResolver, base: string, repPaths: string[]): PostView {
  const media = postMediaData(root, rawDir, resolver);
  const meta = JSON.parse(readFileSync(path.join(root, rawDir, "meta.json"), "utf8")) as { media?: MetaVideo[] };
  const speech = new Map((meta.media ?? []).map((v) => [v.dir || ".", typeof v.speech === "boolean" ? v.speech : null]));
  // 미디어 id → 원본 경로: 파생본 목록의 원본 표에서 이 게시물 폴더만
  const paths: Record<string, string> = {};
  if (resolver instanceof ManifestMediaResolver) {
    for (const [p, id] of Object.entries(resolver.manifest.sources)) if (p.startsWith(`${rawDir}/`)) paths[id] = p;
  }
  const res = (id: string) => (paths[id] ? resolver.resolveRaw(paths[id]) : null);
  const items: ViewItem[] = [];
  if (media.images.length) {
    media.images.forEach((im) => {
      const r = res(im.m);
      if (!r) return;
      items.push({ k: items.length, label: `이미지 ${im.n}`, n: im.n, path: paths[im.m], media: r, text: im.ocr, gif: /\.gif$/i.test(paths[im.m]), video: null });
    });
  } else {
    media.slides.forEach((s) => {
      const r = res(s.m);
      if (!r) return;
      items.push({ k: items.length, label: `슬라이드 ${s.n}`, n: String(s.n), path: paths[s.m], media: r, text: null, gif: false, video: s.video });
    });
  }
  const coverR = media.cover ? res(media.cover.m) : null;
  const cover = coverR && media.cover ? { k: -1, label: "표지", n: "표지", path: paths[media.cover.m], media: coverR, text: null, gif: false, video: null } : null;
  const posterUrl = (id: string | null) => {
    const m = id ? resolver.byId?.(id) : null;
    const fb = m ? fallbackVariant(m) : null;
    return id && fb ? mediaUrl(base, id, fb.name.replace(/\.webp$/, ""), "webp") : null;
  };
  const videos: ViewVideo[] = media.videos.map((v) => ({
    dir: v.dir,
    label: v.label,
    m: v.m,
    src: mediaUrl(base, v.m, "720", "mp4"),
    poster: posterUrl(v.poster),
    w: v.w,
    h: v.h,
    duration: v.duration,
    speech: speech.get(v.dir) ?? null,
    scenes: v.scenes.map((s) => ({ id: s.id, start: s.start, end: s.end, ocr: s.ocr })),
  }));
  const kind = kindOf(format);
  // 블로그만 위키 대표 이미지 첫 장에서 연다. 캐러셀은 슬라이드 1(01 구현 메모 7-8, 8-3 B11)
  const startPath = kindOf(format) === "blog" ? repPaths.find((p) => items.some((it) => it.path === p)) : undefined;
  const start = Math.max(0, startPath ? items.findIndex((it) => it.path === startPath) : 0);
  return { media, kind, items, videos, cover, notes: format === "reel" ? sceneNotes(body) : {}, paths, start, pageFull: media.page_full };
}

/** 사진 보기 대화상자가 쓰는 한 장 정보(위치 이름, 크기, 글자 유무, 경로) */
export const viewLabel = (p: string) => locationName(p);

export const mmss = (t: number) => {
  const s = Math.floor(t || 0);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export function exists(root: string, rel: string) {
  return existsSync(path.join(root, rel));
}
