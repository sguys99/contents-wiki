// 미디어 참조의 경계. 위키 변환기와 페이지는 raw·references 경로를 이 인터페이스에만 묻는다.
// - SourceOnlyMediaResolver: 원본이 있는지만 본다. 빌드 전 점검(check.mjs --pre, 미디어 단계 앞)과 미디어를 만들기 전의 dev 서버용
// - ManifestMediaResolver(7-7): media.mjs가 만든 site/src/data/media-manifest.json과 product-photos.json을 읽는다.
//   목록에 없는 원본은 null → 변환기가 E2(파생본 없음)로 막는다
// 공개 파일은 /m/{id}-{변형}.{확장자}(06 4.1). 원본 경로는 빌드 안에서만 쓰고 결과물에 싣지 않는다(05 9절).
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { repoRoot } from "./repo.ts";
import type { ManifestMedia, MediaManifest, RecipeName } from "./media-core.ts";

export type MediaKind = "image" | "gif" | "video" | "page-full" | "product-photo";

export interface ResolvedMedia {
  kind: MediaKind;
  /** 레포 루트 기준 원본 경로. 공개 결과물에는 쓰지 않고 암호화 영역 안에서만 쓴다 */
  source: string;
  /** 미디어 id(20자 16진). null = 파생본 없음(SourceOnly), 자리표시로 그린다 */
  id: string | null;
  /** 기본 파생본 크기(CLS 방지). 모르면 null */
  width: number | null;
  height: number | null;
  /** 만들어진 변형의 폭 단계 이름. 사진 ["480","960","1600"], 영상 ["720"] */
  variants: string[];
  /** 파생본 목록 항목(변형별 실제 크기, 포스터 id 등). SourceOnly는 없음 */
  media?: ManifestMedia;
}

export interface MediaResolver {
  /** raw 파일 → 미디어. 원본 또는 파생본이 없으면 null(E2) */
  resolveRaw(repoPath: string): ResolvedMedia | null;
  /** references 사진 → 커밋된 축소본(W8)의 미디어. 대응이 없으면 null(E2) */
  resolveProductPhoto(repoPath: string): ResolvedMedia | null;
  /** 미디어 id → 목록 항목(포스터 등 다른 id를 따라갈 때). 모르면 null */
  byId?(id: string): ManifestMedia | null;
  /** 사이트 자산 사진 → 미디어(7-8). 파생본 목록이 없으면 없음 */
  resolveAsset?(repoPath: string): ResolvedMedia | null;
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;

export function rawKind(repoPath: string): MediaKind | null {
  if (/\/page-full\.png$/.test(repoPath)) return "page-full";
  if (/\.gif$/i.test(repoPath)) return "gif";
  if (IMAGE_EXT.test(repoPath)) return "image";
  if (/\.mp4$/i.test(repoPath)) return "video";
  return null;
}

const isFile = (p: string) => existsSync(p) && statSync(p).isFile();

export const manifestPath = (root = repoRoot()) => path.join(root, "site", "src", "data", "media-manifest.json");
export const productPhotosPath = (root = repoRoot()) => path.join(root, "site", "src", "data", "product-photos.json");

function readProductPhotos(root: string): Record<string, string> | null {
  const f = productPhotosPath(root);
  return isFile(f) ? (JSON.parse(readFileSync(f, "utf8")) as Record<string, string>) : null;
}

/**
 * 원본 파일이 있는지만 확인한다. 제품 사진은 대응 표(product-photos.json)가 있으면 대응과 커밋된 축소본이 있어야 한다.
 */
export class SourceOnlyMediaResolver implements MediaResolver {
  readonly root: string;
  private photos: Record<string, string> | null | undefined;

  constructor(root = repoRoot()) {
    this.root = root;
  }

  resolveRaw(repoPath: string): ResolvedMedia | null {
    const kind = rawKind(repoPath);
    if (!kind || !isFile(path.join(this.root, repoPath))) return null;
    return { kind, source: repoPath, id: null, width: null, height: null, variants: [] };
  }

  resolveProductPhoto(repoPath: string): ResolvedMedia | null {
    if (this.photos === undefined) this.photos = readProductPhotos(this.root);
    if (this.photos) {
      const file = this.photos[repoPath.normalize("NFC")];
      if (!file || !isFile(path.join(this.root, file))) return null;
    }
    return { kind: "product-photo", source: repoPath, id: null, width: null, height: null, variants: [] };
  }
}

const stepOf = (variant: string) => variant.replace(/\.\w+$/, "");
const KIND_OF: Record<RecipeName, MediaKind> = { photo: "image", frame: "image", gif: "gif", video: "video", "page-full": "page-full" };

/** media.mjs가 만든 파생본 목록을 읽는 해석기(7-7) */
export class ManifestMediaResolver implements MediaResolver {
  readonly root: string;
  readonly manifest: MediaManifest;
  private photos: Record<string, string> | null;

  constructor(root = repoRoot(), manifest?: MediaManifest, photos?: Record<string, string> | null) {
    this.root = root;
    this.manifest = manifest ?? (JSON.parse(readFileSync(manifestPath(root), "utf8")) as MediaManifest);
    this.photos = photos === undefined ? readProductPhotos(root) : photos;
  }

  byId(id: string): ManifestMedia | null {
    return this.manifest.media[id] ?? null;
  }

  private resolveSource(sourcePath: string, displayPath: string, kind?: MediaKind): ResolvedMedia | null {
    const id = this.manifest.sources[sourcePath];
    const m = id ? this.manifest.media[id] : undefined;
    if (!id || !m) return null;
    const variants = [...new Set(Object.keys(m.v).map(stepOf))];
    return { kind: kind ?? KIND_OF[m.recipe], source: displayPath, id, width: m.w, height: m.h, variants, media: m };
  }

  resolveRaw(repoPath: string): ResolvedMedia | null {
    if (!rawKind(repoPath)) return null;
    return this.resolveSource(repoPath, repoPath);
  }

  /** 사이트 자산 사진(site/src/assets/photos, 홈 첫 화면 등). 목록에 없으면 null */
  resolveAsset(repoPath: string): ResolvedMedia | null {
    return this.resolveSource(repoPath, repoPath, "image");
  }

  resolveProductPhoto(repoPath: string): ResolvedMedia | null {
    const file = this.photos?.[repoPath.normalize("NFC")];
    if (!file) return null;
    return this.resolveSource(file, repoPath, "product-photo");
  }
}

const resolverCache = new Map<string, { mtime: number; resolver: MediaResolver }>();

/**
 * 빌드 기본 해석기: 파생본 목록이 있으면 그것(없는 원본은 E2), 없으면 원본 확인만(dev 서버, 미디어를 만들기 전).
 * 빌드 후 점검(check.mjs --post)이 자리표시가 남았는지 E2로 다시 본다.
 */
export function defaultMediaResolver(root = repoRoot()): MediaResolver {
  const f = manifestPath(root);
  const mtime = isFile(f) ? statSync(f).mtimeMs : -1;
  const hit = resolverCache.get(root);
  if (hit && hit.mtime === mtime) return hit.resolver;
  const resolver = mtime >= 0 ? new ManifestMediaResolver(root) : new SourceOnlyMediaResolver(root);
  resolverCache.set(root, { mtime, resolver });
  return resolver;
}

/** 06 4.2 변형 폭(목록 항목이 없을 때의 이름 규칙) */
export const PHOTO_WIDTHS = { avif: ["480", "960", "1600"], webp: ["480", "960"] } as const;

/** 파생본 주소 /m/{id}-{변형}.{확장자} */
export const mediaUrl = (base: string, id: string, variant: string, ext: string) =>
  `${base.endsWith("/") ? base : `${base}/`}m/${id}-${variant}.${ext}`;
