// /_data/ 아래 데이터 파일 (03 6절). 페이지 src/pages/[dir]/[file].ts가 이 바이트를 그대로 내보낸다.
// 순서: JSON(UTF-8) → gzip(level 9, 머리 mtime 0·OS 바이트 고정, 05 4절) → posts.vpe, board.vpe, search.vpe(7-10), graph.vpe(7-11).
// versions.json은 평문이고 {"posts": "<파일 SHA-256 앞 8자>", …}. 브라우저는 이것을 no-cache로 먼저 읽고 {이름}.vpe?v={해시}로 받는다.
// 암호화(VPE1 봉투)는 여기가 아니라 빌드 8단계 encrypt.mjs가 dist의 이 파일을 감싸고 versions.json을 다시 쓴다(06 3절, 7-12).
// 그래서 astro build·check --post(7단계)·개발 서버는 비밀번호 없이 평문 gzip을 다룬다.
import { createHash } from "node:crypto";
import { gzipStable } from "./vpe-build.ts";
import { loadSiteIndex } from "./wiki-index.ts";
import { siteData } from "./site-data.ts";
import { siteBasis } from "./basis.ts";
import { renderInline, renderWiki } from "./render.ts";
import { defaultMediaResolver } from "./media.ts";
import { buildBoardItems, buildPostsData } from "./list-data.ts";
import type { BoardData, PostsData } from "./list-logic.ts";
import { buildSearchData } from "./search-data.ts";
import type { SearchData } from "./search-core.ts";
import { buildGraph } from "./graph/build.ts";
import type { GraphData } from "./graph/types.ts";

export const DATA_NAMES = ["posts", "board", "search", "graph"] as const;
export type DataName = (typeof DATA_NAMES)[number];

/** 데이터 JSON → 싣는 바이트(gzip). 논리 경로 /_data/{name}.vpe는 encrypt.mjs가 봉투 AAD로 쓴다 */
export function encode(json: unknown, _logicalPath: string): Uint8Array {
  return gzipStable(new TextEncoder().encode(JSON.stringify(json)));
}

export const sha8 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex").slice(0, 8);

export interface DataBundle {
  json: { posts: PostsData; board: BoardData; search: SearchData; graph: GraphData };
  files: Map<string, Uint8Array>;
}

const cache = new Map<string, Promise<DataBundle>>();

/** 빌드당 한 번 만든다(페이지 여럿이 불러도 같은 값) */
export function dataBundle(base: string): Promise<DataBundle> {
  let p = cache.get(base);
  if (!p) {
    p = make(base);
    cache.set(base, p);
  }
  return p;
}

async function make(base: string): Promise<DataBundle> {
  const index = loadSiteIndex();
  const sd = siteData(base);
  const media = defaultMediaResolver(index.root);
  const posts = await buildPostsData(sd, siteBasis(index), (md, file) => renderInline(base, md, file));
  const items = buildBoardItems(index.root, sd, media);
  const board: BoardData = { v: 1, count: items.length, items };
  const search = await buildSearchData(sd, (md, file) => renderWiki(base, md, file));
  const { graph, warnings } = buildGraph(sd);
  for (const w of warnings) console.warn(`WARN 그래프: ${w}`);
  const files = new Map<string, Uint8Array>();
  const versions: Record<string, string> = {};
  for (const [name, json] of [["posts", posts], ["board", board], ["search", search], ["graph", graph]] as const) {
    const bytes = encode(json, `/_data/${name}.vpe`);
    files.set(`${name}.vpe`, bytes);
    versions[name] = sha8(bytes);
  }
  files.set("versions.json", new TextEncoder().encode(JSON.stringify(versions)));
  return { json: { posts, board, search, graph }, files };
}
