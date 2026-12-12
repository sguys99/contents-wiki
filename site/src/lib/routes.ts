// 페이지 주소 표 (W17, 03 2.1). 개별 컨텐츠 페이지는 모두 /p/{h}/ 이고 h는 여기서만 계산한다.
//   h = hex(SHA-256(UTF-8("vp-path-v1" + "\0" + pathSalt + "\0" + collection + "/" + id)))[0:12]
// id는 원형 그대로(인스타 shortcode 대소문자 유지, NFC). 손으로 주소를 조립하지 않는다.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { repoRoot } from "./repo.ts";

export const COLLECTIONS = ["posts", "influencers", "products", "overviews", "company", "drafts"] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const PATH_VERSION = "vp-path-v1";
export const SALT_RE = /^[0-9a-f]{32}$/;
export const HASH_RE = /^[0-9a-f]{12}$/;

/** 고정 페이지 11개(01 3.1). 사람이 읽는 이름이고 데이터가 없다 */
export const FIXED_PAGES = ["", "login/", "posts/", "influencers/", "products/", "overviews/", "drafts/", "board/", "graph/", "guide/", "404.html"] as const;

// Node 타입 제거(type stripping)로도 읽히도록 매개변수 속성 같은 TS 전용 문법은 쓰지 않는다
export class RouteError extends Error {
  readonly rule: "E4" | "E8";
  all?: RouteError[];
  constructor(rule: "E4" | "E8", message: string) {
    super(message);
    this.rule = rule;
  }
}

export function pathHash(salt: string, collection: Collection, id: string): string {
  const input = `${PATH_VERSION}\0${salt}\0${collection}/${id.normalize("NFC")}`;
  return createHash("sha256").update(input, "utf8").digest("hex").slice(0, 12);
}

/** site/crypto/paths.json의 pathSalt. 없거나 형식이 틀리면 E8 */
export function loadPathSalt(root = repoRoot()): string {
  const file = path.join(root, "site", "crypto", "paths.json");
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new RouteError("E8", `site/crypto/paths.json을 읽지 못했습니다: ${(err as Error).message}`);
  }
  const salt = (raw as { v?: unknown; pathSalt?: unknown })?.pathSalt;
  if ((raw as { v?: unknown })?.v !== 1 || typeof salt !== "string" || !SALT_RE.test(salt)) {
    throw new RouteError("E8", "site/crypto/paths.json: pathSalt는 16진 32자, v는 1이어야 합니다");
  }
  return salt;
}

export interface RouteEntry {
  collection: Collection;
  id: string;
  h: string;
}

export interface RouteTable {
  /** "{collection}/{id}" → h */
  byKey: Map<string, string>;
  /** h → 항목 */
  byHash: Map<string, RouteEntry>;
  /** 이 표를 만든 소금(검사용) */
  salt: string;
}

export const routeKey = (collection: Collection, id: string) => `${collection}/${id}`;

/**
 * 경로 표를 만든다. 같은 h가 둘 이상이면 E8, 같은 컬렉션 안에서 소문자로 바꿨을 때 겹치는 id가 있으면 E4.
 * 오류는 모두 모아 RouteError 하나로 던진다.
 */
export function buildRouteTable(
  items: Iterable<{ collection: Collection; id: string }>,
  salt: string,
  /** 테스트에서 충돌을 만들 때만 바꾼다 */
  hash: (salt: string, collection: Collection, id: string) => string = pathHash,
): RouteTable {
  if (!SALT_RE.test(salt)) throw new RouteError("E8", "pathSalt는 16진 32자여야 합니다");
  const byKey = new Map<string, string>();
  const byHash = new Map<string, RouteEntry>();
  const lower = new Map<string, string>();
  const errors: RouteError[] = [];
  for (const { collection, id } of items) {
    const key = routeKey(collection, id);
    if (byKey.has(key)) {
      errors.push(new RouteError("E4", `${key}: 같은 id가 두 번 나옵니다`));
      continue;
    }
    const low = key.toLowerCase();
    const prev = lower.get(low);
    if (prev) errors.push(new RouteError("E4", `${key}: ${prev}와 대소문자만 다릅니다`));
    lower.set(low, key);
    const h = hash(salt, collection, id);
    const clash = byHash.get(h);
    if (clash) errors.push(new RouteError("E8", `${key}: ${routeKey(clash.collection, clash.id)}와 주소 ${h}가 겹칩니다. pathSalt를 바꾸세요`));
    byKey.set(key, h);
    byHash.set(h, { collection, id, h });
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) {
    const e = new RouteError(errors[0].rule, errors.map((x) => `${x.rule} ${x.message}`).join("\n"));
    e.all = errors;
    throw e;
  }
  return { byKey, byHash, salt };
}

/** BASE_URL과 경로를 잇는다. base는 "/contents-wiki-site" 또는 "/contents-wiki-site/" 모두 받는다 */
export function withBase(base: string, rel: string): string {
  const b = base.endsWith("/") ? base : `${base}/`;
  return b + rel.replace(/^\//, "");
}

export const pageHref = (base: string, h: string) => withBase(base, `p/${h}/`);
