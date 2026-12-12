// 미디어 파이프라인의 순수 규칙(06 4절). 파일을 읽거나 쓰지 않는다.
// site/scripts/media.mjs(파생본 만들기), media.ts(해석기), 단위 테스트가 같은 값을 쓴다.
// Node 24 타입 제거로 .mjs에서 그대로 읽으므로 지울 수 있는 TypeScript 문법만 쓴다.
import { createHash } from "node:crypto";

/** 레시피 종류. 원본 경로가 종류를 정한다(sourceRecipe) */
export type RecipeName = "photo" | "frame" | "gif" | "video" | "page-full";

export interface Recipe {
  name: RecipeName;
  /** 아래 설정 값을 바꾸면 올린다. id가 바뀌어 캐시와 브라우저 캐시가 함께 갈린다(4.1) */
  version: string;
  avif: number[];
  webp: number[];
}

// 06 4.2 표. AVIF quality 50 effort 4 4:2:0, WebP quality 75 effort 4
export const AVIF_OPTIONS = { quality: 50, effort: 4, chromaSubsampling: "4:2:0" } as const;
export const WEBP_OPTIONS = { quality: 75, effort: 4 } as const;
export const PAGE_FULL = { tileHeight: 2048, quality: 70, effort: 4 } as const;
export const GIF_LOOP_MAX_WIDTH = 960;
export const VIDEO_SHORT_SIDE = 720;
/** libx264 High, 06 4.2 */
export const X264_ARGS = ["-c:v", "libx264", "-profile:v", "high", "-preset", "slow", "-crf", "28", "-maxrate", "1200k", "-bufsize", "2400k", "-pix_fmt", "yuv420p"];

export const RECIPES: Record<RecipeName, Recipe> = {
  // 게시물 사진(블로그 이미지, 슬라이드, 릴스 표지, 영상 표지), 제품·사이트 사진
  photo: { name: "photo", version: "1", avif: [480, 960, 1600], webp: [480, 960] },
  // 키프레임·자막 프레임. 움직이는 GIF의 첫 프레임 정지 화면도 같은 변형
  frame: { name: "frame", version: "1", avif: [480, 960], webp: [480] },
  // 움직이는 GIF: MP4 루프(폭 ≤ 960) + 정지 화면(frame 변형). 프레임 1개면 photo 변형만
  gif: { name: "gif", version: "1", avif: [480, 960], webp: [480] },
  // 영상: {id}-720.mp4 하나. 포스터는 다른 사진의 파생본을 가리킨다
  video: { name: "video", version: "1", avif: [], webp: [] },
  // 원문 전체 캡처: 세로 2,048px 타일 WebP
  "page-full": { name: "page-full", version: "1", avif: [], webp: [] },
};

/**
 * 160 원형 썸네일(04 13절, 7-11): 별자리 게시물 사진. 가운데 정사각 자르기 160×160 WebP, 원은 그릴 때 캔버스 clip.
 * 사진 레시피의 같은 id에 변형 "d160.webp"로 붙는다(공개 이름 /m/{id}-d160.webp). 게시물 카드 사진(pickCover)에만 만든다.
 * 설정을 바꾸면 version을 올린다(캐시 색인의 disc 값이 달라져 다시 만든다). 사진 srcset에는 들어가지 않는다(photoVariants)
 */
export const DISC = { name: "disc", version: "1", size: 160, variant: "d160.webp", webp: { quality: 70, effort: 4 } } as const;
export const DISC_TAG = `${DISC.name}@${DISC.version}`;

/**
 * 게시물 카드 사진: 대표 이미지 중 글자 없는 첫 컷 → 첫 대표 이미지(7-8). site-data와 media.mjs가 같은 규칙을 쓴다.
 * rank: 블로그·인스타 짝 안의 순서(pairRanks). 짝의 둘째는 후보 순서(글자 없는 컷들 → 글자 있는 컷들)의 둘째 컷을 쓴다(8-3 C5).
 * 후보가 모자라면 첫 후보 그대로. 사진 내용은 비교하지 않는다(같은 요리의 다른 컷은 남을 수 있음)
 */
export function pickCover<T extends { text: boolean }>(reps: T[], rank = 0): T | null {
  const cands = [...reps.filter((r) => !r.text), ...reps.filter((r) => r.text)];
  return cands[rank] ?? cands[0] ?? null;
}

export interface PairRow {
  id: string;
  date: string;
  /** 인플루언서 slug */
  influencer: string;
  campaign: number | null;
  platform: string;
}

/**
 * 짝 순서(8-3 C5): 같은 인플루언서·같은 협찬 번호에 플랫폼이 둘 이상이면 게시일 → stem 순으로 0, 1, 2…
 * 짝이 없는 게시물은 목록에 없다(순서 0). 결정적: 위키 frontmatter만 본다
 */
export function pairRanks(rows: PairRow[]): Map<string, number> {
  const groups = new Map<string, PairRow[]>();
  for (const r of rows) {
    if (r.campaign == null || !r.influencer) continue;
    const k = `${r.influencer}\0${r.campaign}`;
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  const out = new Map<string, number>();
  for (const g of groups.values()) {
    if (new Set(g.map((r) => r.platform)).size < 2) continue;
    g.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    g.forEach((r, i) => out.set(r.id, i));
  }
  return out;
}

/** 미디어 id = sha256(oid + "\0" + 레시피 이름 + 레시피 버전)의 앞 20자(80비트), 06 4.1 */
export function mediaId(oid: string, recipe: Recipe): string {
  if (!/^[0-9a-f]{64}$/.test(oid)) throw new Error(`oid 형식 오류(sha256 64자 16진): ${oid}`);
  return createHash("sha256").update(`${oid}\0${recipe.name}${recipe.version}`).digest("hex").slice(0, 20);
}

export const MEDIA_ID_RE = /^[0-9a-f]{20}$/;

/** 변형 이름 "480.avif", "720.mp4", "t03.webp" → 공개 파일 이름 {id}-{변형}.{확장자} */
export const variantFile = (id: string, variant: string) => `${id}-${variant}`;

/**
 * 만들 폭 단계. 원본 폭이 앞 단계 이하이면 그 단계를 만들지 않는다(900px 원본 → 480, 900).
 * 돌려주는 값: [단계 이름, 실제 폭]
 */
export function plannedWidths(sourceWidth: number, steps: readonly number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  steps.forEach((step, i) => {
    if (i === 0 || sourceWidth > steps[i - 1]) out.push([step, Math.min(step, sourceWidth)]);
  });
  return out;
}

/** 짧은 변을 720 이하로(확대 안 함), 두 변 모두 짝수(yuv420p) */
export function videoTargetSize(width: number, height: number, shortSide = VIDEO_SHORT_SIDE): [number, number] {
  const short = Math.min(width, height);
  const scale = short > shortSide ? shortSide / short : 1;
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return [even(width), even(height)];
}

/** EXIF 방향 5~8은 가로·세로가 바뀐다(03 5절) */
export const orientedSize = (w: number, h: number, orientation?: number): [number, number] =>
  orientation && orientation >= 5 && orientation <= 8 ? [h, w] : [w, h];

/**
 * raw 폴더 안 상대 경로(stem 폴더 기준) → 레시피. 사이트에서 쓰지 않는 파일은 null
 * (contact-sheet.jpg, clips/, audio.m4a, source/, 텍스트 파일)
 */
export function sourceRecipe(rel: string): RecipeName | null {
  if (/^images\/[^/]+\.gif$/i.test(rel)) return "gif";
  if (/^images\/[^/]+\.(jpe?g|png|webp)$/i.test(rel)) return "photo";
  if (/^cover\.(jpe?g|webp)$/i.test(rel)) return "photo";
  if (/^video-\d+\/thumbnail\.jpe?g$/i.test(rel)) return "photo";
  if (/^(?:(?:video|slide)-\d+\/)?keyframes\/[^/]+\.(jpe?g|png|webp)$/i.test(rel)) return "frame";
  if (/^(?:(?:video|slide)-\d+\/)?video\.mp4$/i.test(rel)) return "video";
  if (rel === "page-full.png") return "page-full";
  return null;
}

/** `git lfs ls-files -l` 출력 → {경로: oid} */
export function parseLfsList(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split("\n")) {
    const m = /^([0-9a-f]{64}) [*-] (.+)$/.exec(line.trimEnd());
    if (m) out.set(m[2], m[1]);
  }
  return out;
}

/** 영상 포스터 후보(06 4.2): 블로그 thumbnail.jpg → 릴스 cover.jpg → 장면 1 키프레임. dir은 stem 폴더 기준("." 또는 "video-01") */
export function posterCandidates(dir: string): string[] {
  const pre = dir === "." || dir === "" ? "" : `${dir}/`;
  const out = [`${pre}thumbnail.jpg`];
  if (!pre) out.push("cover.jpg", "cover.webp");
  out.push(`${pre}keyframes/scene-01.jpg`);
  return out;
}

/** 파생본 목록 한 항목(site/src/data/media-manifest.json "media") */
export interface ManifestMedia {
  recipe: RecipeName;
  /** 화면에 그릴 기본 크기(사진: WebP 대체 변형, 영상: 인코딩 결과). CLS 방지용 width/height */
  w: number;
  h: number;
  /** 변형 → [폭, 높이]. "480.avif", "960.webp", "720.mp4", "t01.webp" */
  v: Record<string, [number, number]>;
  /** 영상: 포스터 사진의 미디어 id */
  poster?: string | null;
  /** GIF: 프레임이 2개 이상이면 true(MP4 루프가 있음) */
  animated?: boolean;
  /** 영상 길이(초) */
  duration?: number;
  /** page-full 타일 수 */
  tiles?: number;
}

export interface MediaManifest {
  version: 1;
  tools: Record<string, string>;
  /** 레포 기준 원본 경로 → 미디어 id. 빌드 안에서만 쓴다(공개 결과물에 경로를 싣지 않음) */
  sources: Record<string, string>;
  media: Record<string, ManifestMedia>;
}

/** 사진 변형 정렬: 형식별로 폭이 작은 것부터 */
export function photoVariants(m: Pick<ManifestMedia, "v">, ext: "avif" | "webp"): Array<{ name: string; w: number; h: number }> {
  return Object.entries(m.v)
    .filter(([k]) => k.endsWith(`.${ext}`) && !/^[td]/.test(k))
    .map(([k, [w, h]]) => ({ name: k, w, h }))
    .sort((a, b) => a.w - b.w);
}

/** <img>에 쓸 WebP 대체 변형: 960이 있으면 960, 없으면 가장 큰 것 */
export function fallbackVariant(m: Pick<ManifestMedia, "v">): { name: string; w: number; h: number } | null {
  const webp = photoVariants(m, "webp");
  return webp.find((x) => x.name === "960.webp") ?? webp[webp.length - 1] ?? null;
}
