// 게시물 상세의 미디어 데이터 (03 6.5 "페이지 안 JSON 섬"). 7-8 미디어 칸·사진 보기가 이 값을 읽는다.
// raw에서는 03 5절 표의 필드만 읽는다: meta.json(images[].file 순서, media[], video_slides, videos[].index·dir·title),
// scenes.json(id, start, end, keyframe, text_frames[].path), ocr.json items[경로].text.
// 원본 경로는 데이터에 넣지 않고 미디어 id만 넣는다(stem은 03 6.5 형식대로 남고 <main> 암호화 영역 안에 있다, 7-12).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { MediaResolver } from "./media.ts";

export interface PostImage { n: string; m: string; w: number; h: number; ocr: boolean }
export interface PostSlide { n: number; m: string; w: number; h: number; video: string | null }
export interface PostScene { id: number; start: number; end: number; kf: string | null; ocr: string | null }
export interface PostVideo { dir: string; label: string; m: string; poster: string | null; w: number; h: number; duration: number | null; scenes: PostScene[] }
export interface PostMedia {
  stem: string;
  images: PostImage[];
  slides: PostSlide[];
  cover: { m: string; w: number; h: number } | null;
  videos: PostVideo[];
  page_full: { m: string; tiles: number } | null;
}

interface Meta {
  stem: string;
  platform: "blog" | "insta";
  format?: string;
  images?: Array<{ file: string }>;
  video_slides?: number[];
  media?: Array<{ dir: string; duration?: number }>;
  videos?: Array<{ index: number; dir: string; status?: string; title?: string }>;
}
interface Scene { id: number; start: number; end: number; keyframe?: string; text_frames?: Array<{ path: string }> }

const readJson = <T>(f: string): T | null => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : null);

/** 줄 단위로 중복을 없앤 OCR 원문. 글자가 없으면 null(S11) */
export function sceneOcr(texts: Array<string | undefined>): string | null {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const t of texts)
    for (const line of (t ?? "").split("\n").map((x) => x.trim()))
      if (line && !seen.has(line)) {
        seen.add(line);
        lines.push(line);
      }
  return lines.length ? lines.join("\n") : null;
}

export function videoLabel(dir: string): string {
  if (dir === "." || dir === "") return "영상";
  const v = /^video-(\d+)$/.exec(dir);
  if (v) return `동영상 ${v[1]}`;
  const s = /^slide-(\d+)$/.exec(dir);
  if (s) return `슬라이드 ${Number(s[1])} 영상`;
  return dir;
}

/**
 * 게시물 raw 폴더 → 03 6.5 데이터. 해석기가 모르는 파일(파생본 없음)은 넣지 않는다(본문 임베드는 변환기가 E2로 따로 막는다).
 * @param rawDir 레포 기준 "raw/{platform}/{stem}" (끝 / 없이)
 */
export function postMediaData(root: string, rawDir: string, media: MediaResolver): PostMedia {
  const abs = path.join(root, rawDir);
  const meta = readJson<Meta>(path.join(abs, "meta.json"));
  if (!meta) throw new Error(`E2 ${rawDir}/meta.json이 없습니다`);
  const ocrItems = readJson<{ items?: Record<string, { text?: string }> }>(path.join(abs, "ocr.json"))?.items ?? {};
  const hasText = (rel: string) => !!ocrItems[rel]?.text?.trim();
  const res = (rel: string) => media.resolveRaw(`${rawDir}/${rel}`);
  const out: PostMedia = { stem: meta.stem, images: [], slides: [], cover: null, videos: [], page_full: null };

  if (meta.platform === "blog") {
    for (const img of meta.images ?? []) {
      const r = res(img.file);
      if (!r?.id) continue;
      out.images.push({ n: (/(\d+)\.\w+$/.exec(img.file)?.[1] ?? img.file).padStart(3, "0"), m: r.id, w: r.width ?? 0, h: r.height ?? 0, ocr: hasText(img.file) });
    }
  } else {
    const videoSlides = new Set(meta.video_slides ?? []);
    const files = existsSync(path.join(abs, "images")) ? readdirSorted(path.join(abs, "images")) : [];
    for (const f of files) {
      const n = Number(/^(\d+)\./.exec(f)?.[1]);
      const r = Number.isFinite(n) ? res(`images/${f}`) : null;
      if (!r?.id) continue;
      out.slides.push({ n, m: r.id, w: r.width ?? 0, h: r.height ?? 0, video: videoSlides.has(n) ? `slide-${String(n).padStart(2, "0")}` : null });
    }
    for (const c of ["cover.jpg", "cover.webp"]) {
      const r = res(c);
      if (r?.id) {
        out.cover = { m: r.id, w: r.width ?? 0, h: r.height ?? 0 };
        break;
      }
    }
  }

  for (const v of meta.media ?? []) {
    const dir = v.dir || ".";
    const pre = dir === "." ? "" : `${dir}/`;
    const r = res(`${pre}video.mp4`);
    if (!r?.id) continue;
    const scenes = readJson<Scene[]>(path.join(abs, pre, "scenes.json")) ?? [];
    out.videos.push({
      dir,
      label: videoLabel(dir),
      m: r.id,
      poster: r.media?.poster ?? null,
      w: r.width ?? 0,
      h: r.height ?? 0,
      duration: r.media?.duration ?? v.duration ?? null,
      scenes: scenes.map((s) => ({
        id: s.id,
        start: s.start,
        end: s.end,
        kf: s.keyframe ? (res(`${pre}${s.keyframe}`)?.id ?? null) : null,
        ocr: sceneOcr([s.keyframe ? ocrItems[`${pre}${s.keyframe}`]?.text : undefined, ...(s.text_frames ?? []).map((t) => ocrItems[`${pre}${t.path}`]?.text)]),
      })),
    });
  }

  const pf = res("page-full.png");
  if (pf?.id) out.page_full = { m: pf.id, tiles: pf.media?.tiles ?? 0 };
  return out;
}

/** 숫자 이름(01.jpg …)이라 문자열 정렬로 충분 */
function readdirSorted(dir: string): string[] {
  return readdirSync(dir).filter((n) => !n.startsWith(".")).sort();
}

/** <script type="application/json"> 안에 넣을 문자열. </script>와 <!-- 를 끊는다 */
export const jsonIsland = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
