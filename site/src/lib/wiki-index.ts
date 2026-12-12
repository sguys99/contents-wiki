// 위키·초안 원본 목록과 frontmatter(읽기 전용). 변환기(링크 글자), 경로 표, 빌드 점검이 같은 목록을 쓴다.
// Astro 컬렉션(content.config.ts)과 같은 파일·같은 id 규칙이다: 파일명 원형(.md 제외), 초안은 폴더명.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { repoRoot } from "./repo.ts";
import { COLLECTIONS, type Collection, type RouteTable, buildRouteTable, loadPathSalt, routeKey } from "./routes.ts";

export interface SourceFile {
  collection: Collection;
  id: string;
  /** 레포 루트 기준 경로 */
  file: string;
}

export interface IndexEntry extends SourceFile {
  data: Record<string, unknown>;
  body: string;
}

export interface SiteIndex {
  root: string;
  entries: IndexEntry[];
  byKey: Map<string, IndexEntry>;
  routes: RouteTable;
  /** raw 폴더(`raw/insta/{stem}`) → 게시물 항목 */
  postByRawDir: Map<string, IndexEntry>;
}

/** 컬렉션별 원본 폴더(레포 루트 기준). content.config.ts의 glob base와 같다 */
export const SOURCE_DIRS: Record<Collection, string> = {
  posts: "wiki/posts",
  influencers: "wiki/influencers",
  products: "wiki/products",
  overviews: "wiki/overviews",
  company: "wiki/company",
  drafts: "outputs",
};

const isFile = (p: string) => existsSync(p) && statSync(p).isFile();

/** 컬렉션 원본 파일 목록. 이름순 */
export function listSources(root = repoRoot()): SourceFile[] {
  const out: SourceFile[] = [];
  for (const collection of COLLECTIONS) {
    const dir = path.join(root, SOURCE_DIRS[collection]);
    if (!existsSync(dir)) continue;
    const names = readdirSync(dir).filter((n) => !n.startsWith(".")).sort();
    for (const name of names) {
      if (collection === "drafts") {
        const f = path.join(dir, name, "draft.md");
        if (isFile(f)) out.push({ collection, id: name.normalize("NFC"), file: `${SOURCE_DIRS.drafts}/${name}/draft.md` });
      } else if (name.endsWith(".md") && isFile(path.join(dir, name))) {
        out.push({ collection, id: name.slice(0, -3).normalize("NFC"), file: `${SOURCE_DIRS[collection]}/${name}` });
      }
    }
  }
  return out;
}

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/** frontmatter와 본문을 나눈다. YAML 1.2 core 스키마라 날짜는 문자열로 남는다 */
export function splitFrontmatter(text: string): { data: Record<string, unknown>; body: string } {
  const m = FM_RE.exec(text);
  if (!m) return { data: {}, body: text };
  const data = parseYaml(m[1]) ?? {};
  if (typeof data !== "object" || Array.isArray(data)) throw new Error("frontmatter가 YAML 객체가 아닙니다");
  return { data: data as Record<string, unknown>, body: text.slice(m[0].length) };
}

export function readEntry(src: SourceFile, root = repoRoot()): IndexEntry {
  const text = readFileSync(path.join(root, src.file), "utf8");
  const { data, body } = splitFrontmatter(text);
  return { ...src, data, body };
}

const cache = new Map<string, SiteIndex>();

/** 전체 색인. 같은 프로세스에서는 한 번만 읽는다(빌드 시작 때 한 번, 03 2.1) */
export function loadSiteIndex(opts: { root?: string; salt?: string; fresh?: boolean } = {}): SiteIndex {
  const root = opts.root ?? repoRoot();
  const salt = opts.salt ?? loadPathSalt(root);
  const key = `${root}\0${salt}`;
  if (!opts.fresh && cache.has(key)) return cache.get(key)!;
  const entries = listSources(root).map((s) => readEntry(s, root));
  const index = indexFromEntries(entries, salt, root);
  cache.set(key, index);
  return index;
}

/** 테스트와 점검용: 이미 읽은 항목으로 색인을 만든다 */
export function indexFromEntries(entries: IndexEntry[], salt: string, root = repoRoot()): SiteIndex {
  const routes = buildRouteTable(entries, salt);
  const byKey = new Map(entries.map((e) => [routeKey(e.collection, e.id), e]));
  const postByRawDir = new Map<string, IndexEntry>();
  for (const e of entries) {
    if (e.collection !== "posts") continue;
    const raw = typeof e.data.raw === "string" ? e.data.raw.replace(/\/$/, "") : `raw/${String(e.data.platform)}/${e.id}`;
    postByRawDir.set(raw, e);
  }
  return { root, entries, byKey, routes, postByRawDir };
}

export function clearSiteIndexCache() {
  cache.clear();
}
