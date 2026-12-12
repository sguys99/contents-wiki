// 미디어 참조의 경계. 위키 변환기는 raw·references 경로를 이 인터페이스에만 묻는다.
// 7-6: 원본이 있는지만 본다(SourceOnlyMediaResolver). 미디어 id·변형·실제 크기는 비어 있고 칸은 자리표시로 그린다.
// 7-7: media.mjs가 만든 site/src/data/media-manifest.json과 product-photos.json을 읽는 해석기로 바꾼다
//      (06 4절: id = sha256(oid + "\0" + 레시피 이름 + 레시피 버전) 앞 20자, 공개 파일 /m/{id}-{변형}.{확장자}).
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { repoRoot } from "./repo.ts";

export type MediaKind = "image" | "gif" | "video" | "page-full" | "product-photo";

export interface ResolvedMedia {
  kind: MediaKind;
  /** 레포 루트 기준 원본 경로. 공개 결과물에는 쓰지 않고 암호화 영역 안에서만 쓴다 */
  source: string;
  /** 미디어 id(20자 16진). 7-7 전에는 null = 파생본 없음, 자리표시로 그린다 */
  id: string | null;
  /** 파생본 크기(CLS 방지). 모르면 null */
  width: number | null;
  height: number | null;
  /** 만들어진 변형 이름. 사진 ["480","960","1600"], 영상 ["720"] */
  variants: string[];
}

export interface MediaResolver {
  /** raw 파일 → 미디어. 원본이 없으면 null(E2) */
  resolveRaw(repoPath: string): ResolvedMedia | null;
  /** references/img 파일 → 커밋된 제품 사진 축소본(W8). 대응이 없으면 null(E2) */
  resolveProductPhoto(repoPath: string): ResolvedMedia | null;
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

/**
 * 7-6 해석기: 원본 파일이 있는지만 확인한다. 제품 사진은 대응 표(product-photos.json)가 생기기 전(7-7)까지
 * 자리표시로 두고, 표가 생기면 대응이 없는 경로를 E2로 막는다.
 */
export class SourceOnlyMediaResolver implements MediaResolver {
  readonly root: string;
  private photos: Record<string, unknown> | null | undefined;

  constructor(root = repoRoot()) {
    this.root = root;
  }

  resolveRaw(repoPath: string): ResolvedMedia | null {
    const kind = rawKind(repoPath);
    if (!kind || !isFile(path.join(this.root, repoPath))) return null;
    return { kind, source: repoPath, id: null, width: null, height: null, variants: [] };
  }

  resolveProductPhoto(repoPath: string): ResolvedMedia | null {
    if (this.photos === undefined) {
      const f = path.join(this.root, "site", "src", "data", "product-photos.json");
      this.photos = isFile(f) ? (JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>) : null;
    }
    if (this.photos && !(repoPath in this.photos)) return null;
    return { kind: "product-photo", source: repoPath, id: null, width: null, height: null, variants: [] };
  }
}

/** 06 4.2 변형 폭. 7-7 레시피와 같은 값 */
export const PHOTO_WIDTHS = { avif: ["480", "960", "1600"], webp: ["480", "960"] } as const;

/** 파생본 주소 /m/{id}-{변형}.{확장자} */
export const mediaUrl = (base: string, id: string, variant: string, ext: string) =>
  `${base.endsWith("/") ? base : `${base}/`}m/${id}-${variant}.${ext}`;
