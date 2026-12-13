// 위키 문법 → HTML (03 4절). Astro의 unified() 처리기에 remark 플러그인으로 붙는다(astro.config.mjs).
// 규칙 요약
// - [[wiki/{컬렉션}/{id}]] → <a href="{base}p/{h}/">, 글자는 별칭 또는 이름 규칙(names.ts). 경로 표에 없으면 E1
// - 표 안 [[경로\|별칭]]: GFM 표 파서가 \| 를 칸 구분자로 쓰지 않고 | 글자로 넘기므로 여기서 별칭 구분자로 읽는다
// - ![[raw/...이미지]] → <figure>+<picture>(움직이는 GIF는 <video> 루프), [[raw/...이미지]] → 미디어 칸 버튼(data-media=id)
// - [[raw/.../clips/scene-NN.mp4|…]] → 장면 시작 초로 가는 버튼(scenes.json), [[raw/.../page-full.png]] → 원문 전체 캡처 버튼
// - [[raw/...json|srt|txt|md|m4a]] → 링크 없는 고정폭 경로, 그 밖 raw 확장자는 E1
// - [[references/{자료}.pdf#page=N]] → <cite class="ref">{자료} p.N</cite>, 링크 없음, 별칭 무시(W9)
//   같은 자료의 쪽이 ", "로 이어지면 한 cite로 합쳐 보인다("{자료} p.1, 3, 10", 7-8b). 자료 출처만 든 괄호는 <span class="srcs">로 감싼다.
//   표시만 바꾼다. 인용 복사 글자는 마크다운 원문 위치에서 만든다(remark-vp-blocks.ts)
// - ![[references/img/...]] → 제품 사진 축소본(W8), [[references/img/...]] → 축소본이 있으면 버튼, 없으면 파일명
// - <!-- auto:start --> ~ <!-- auto:end --> → 마커만 지우고 사이 내용은 <div class="auto-zone">으로 렌더
// - > "원문" (위치) → 글자는 그대로, 끝 괄호를 <span class="loc">로 감싼다. 곧은따옴표는 smartypants: false로 보존
// - Markdown 내부 링크 [..](path) → E1. http(s)·mailto만 새 창 링크
// - 제품·인플루언서 허브: ", "로만 이어진 게시물 링크가 6개를 넘으면 문단 밖 <details>"게시물 N건"으로 접는다(8-3 A1, 표시만).
//   인플루언서 허브는 게시물 링크만 든 출처 괄호도 span.srcs(작고 옅은 출처 글자)로 감싼다
// 코드(펜스·인라인) 안의 [[...]]는 텍스트 노드가 아니므로 건드리지 않는다(L4·L5와 같은 규칙).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import GithubSlugger from "github-slugger";
import type { Root, RootContent, PhrasingContent, Paragraph, Text, Blockquote, Parent, Table } from "mdast";
import type { ElementContent, Properties } from "hast";
import { visit, SKIP } from "unist-util-visit";
import type { VFile } from "vfile";
import { COLLECTIONS, type Collection, pageHref, routeKey } from "./routes.ts";
import { type SiteIndex, type IndexEntry, loadSiteIndex } from "./wiki-index.ts";
import { type MediaResolver, type ResolvedMedia, defaultMediaResolver, rawKind, mediaUrl, PHOTO_WIDTHS } from "./media.ts";
import { photoVariants, fallbackVariant } from "./media-core.ts";
import { linkLabel, productShortName } from "./names.ts";
import { TYPE } from "./list-logic.ts";
import { repoRoot, toRepoPath } from "./repo.ts";
import { postMediaData, type PostMedia } from "./post-media.ts";
import { quoteFigures, checkNotes, wrapPostLocations, refIds, overviewTables, clock, sceneTimeLabel, glueLocPunct } from "./remark-vp-blocks.ts";

export type IssueRule = "E1" | "E2" | "E3";

export interface WikiIssue {
  rule: IssueRule;
  /** 레포 루트 기준 원본 파일 */
  file: string;
  message: string;
}

export type LinkKind =
  | "wiki"
  | "raw-image-embed"
  | "raw-image-ref"
  | "clip"
  | "page-full"
  | "raw-file"
  | "reference-pdf"
  | "reference-file"
  | "product-photo-embed"
  | "product-photo-ref"
  | "external";

export interface LinkRecord {
  kind: LinkKind;
  target: string;
  /** 해석된 페이지 주소(h) 또는 미디어 원본 */
  resolved: string | null;
}

export interface VpWikiOptions {
  /** 사이트 기준 경로(import.meta.env.BASE_URL과 같은 값) */
  base?: string;
  /** 위키 색인. 없으면 디스크에서 읽는다(빌드당 한 번) */
  index?: SiteIndex;
  /** 미디어 해석기. 없으면 파생본 목록(media-manifest.json)이 있을 때 그것, 없으면 원본 확인만(media.ts defaultMediaResolver) */
  media?: MediaResolver;
  /** 문제 보고. 없으면 첫 오류에서 파일 처리를 멈춘다(빌드 실패) */
  onIssue?: (issue: WikiIssue) => void;
  /** 렌더하는 파일의 레포 경로. 없으면 vfile.path에서 계산 */
  file?: string;
  /** 허브(인플루언서·제품)의 auto 구역을 렌더하지 않는다. 페이지가 같은 정보를 데이터로 그린다(01 5.6·5.8) */
  dropAutoZone?: boolean;
}

declare module "vfile" {
  interface DataMap {
    vpLinks: LinkRecord[];
  }
}

const WIKILINK = /(!?)\[\[([^[\]\n]+?)\]\]/g;
const RAW_TEXT_EXT = /\.(json|srt|txt|md|m4a)$/i;
/** 표 숫자 칸(8-3 C7): table-tools.ts NUM_RE와 같은 꼴 */
const NUM_CELL = /^-?[\d,]+(\.\d+)?(%|건|개|원|초|장|단계|일)?$/;
const AUTO_START = "<!-- auto:start -->";
const AUTO_END = "<!-- auto:end -->";

// mdast에 없는 노드는 data.hName/hProperties/hChildren으로 hast 요소가 된다(mdast-util-to-hast 기본 처리)
type HBlock = { type: "vpBlock"; data: { hName: string; hProperties?: Properties }; children: RootContent[] };

const h = (tag: string, props: Properties = {}, children: (ElementContent | string)[] = []): ElementContent => ({
  type: "element",
  tagName: tag,
  properties: props,
  children: children.map((c) => (typeof c === "string" ? { type: "text", value: c } : c)),
});
const inline = (el: ElementContent): PhrasingContent => {
  if (el.type !== "element") return { type: "text", value: el.type === "text" ? el.value : "" };
  return { type: "vpEl", data: { hName: el.tagName, hProperties: el.properties, hChildren: el.children } } as unknown as PhrasingContent;
};

/** raw 경로의 위치 이름 (03 4절 대체 텍스트, figcaption) */
export function locationName(rawPath: string): string {
  const rel = rawPath.replace(/^raw\/(blog|insta)\/[^/]+\//, "");
  const platform = rawPath.split("/")[1];
  let m: RegExpExecArray | null;
  if (rel === "page-full.png") return "원문 전체 캡처";
  if (rel === "cover.jpg" || rel === "cover.webp") return "표지";
  if ((m = /^images\/(\d+)\.\w+$/.exec(rel))) return platform === "blog" ? `이미지 ${m[1].padStart(3, "0")}` : `슬라이드 ${Number(m[1])}`;
  const prefix = (dir: string | undefined) => {
    if (!dir) return "";
    const v = /^video-(\d+)$/.exec(dir);
    if (v) return `동영상 ${v[1]} `;
    const s = /^slide-(\d+)$/.exec(dir);
    if (s) return `슬라이드 ${Number(s[1])} `;
    return "";
  };
  // 자막 프레임(scene-09-t36.85.jpg)의 시각은 "장면 9, 00:36"(보드 위치 표기와 같은 형식, 8-3 B7)
  if ((m = /^(?:([a-z]+-\d+)\/)?keyframes\/scene-(\d+)(?:-t([\d.]+))?\.\w+$/.exec(rel)))
    return `${prefix(m[1])}장면 ${Number(m[2])}${m[3] ? `, ${clock(Number(m[3]))}` : ""}`;
  if ((m = /^(?:([a-z]+-\d+)\/)?clips\/scene-(\d+)\.mp4$/.exec(rel))) return `${prefix(m[1])}클립 ${Number(m[2])}`;
  if ((m = /^([a-z]+-\d+)\/thumbnail\.jpg$/.exec(rel))) return `${prefix(m[1]).trim()} 표지`;
  return rel.split("/").pop() ?? rel;
}

/** 표 안 \| 와 일반 | 모두 별칭 구분자. #뒤는 헤딩·페이지 */
export function splitTarget(inner: string): { target: string; anchor: string | null; alias: string | null } {
  const i = inner.search(/\\?\|/);
  const pathPart = (i < 0 ? inner : inner.slice(0, i)).trim();
  const alias = i < 0 ? null : inner.slice(i).replace(/^\\?\|/, "").trim() || null;
  const hash = pathPart.indexOf("#");
  return { target: hash < 0 ? pathPart : pathPart.slice(0, hash), anchor: hash < 0 ? null : pathPart.slice(hash + 1), alias };
}

const headingSlugs = new Map<string, Set<string>>();
function slugsOf(entry: IndexEntry): Set<string> {
  const key = `${entry.collection}/${entry.id}`;
  let set = headingSlugs.get(key);
  if (!set) {
    const slugger = new GithubSlugger();
    set = new Set<string>();
    let inFence = false;
    for (const line of entry.body.split("\n")) {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      const m = !inFence && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
      if (m) set.add(slugger.slug(m[1]));
    }
    headingSlugs.set(key, set);
  }
  return set;
}

const sceneCache = new Map<string, Array<{ id: number; start: number }> | null>();
function scenesOf(root: string, dir: string) {
  if (!sceneCache.has(dir)) {
    const f = path.join(root, dir, "scenes.json");
    sceneCache.set(dir, existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Array<{ id: number; start: number }>) : null);
  }
  return sceneCache.get(dir)!;
}

/**
 * 배포물 금지 목록 A3(05 9.3, 예외 없음)에 걸리는 내부 파일 이름. 위키 서술(인용 밖)이 수집 파일·자료 폴더를 이름으로 말하는 곳만
 * 화면 글자를 바꾼다. 위키 원문은 그대로다. 인용(blockquote) 안은 원문 보존(운영 규칙 11)이라 건드리지 않고, 남으면 audit-dist A3가 알린다
 */
export const INTERNAL_NAMES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bmeta\.json\b/g, "수집 메타데이터"],
  [/(?<!\[\[)\breferences\/(?![\w가-힣])/g, "회사 자료 폴더"],
];

export function maskInternal(text: string): string {
  let out = text;
  for (const [re, to] of INTERNAL_NAMES) out = out.replace(re, to);
  return out;
}

export function maskInternalNames(tree: Root) {
  const walk = (n: { type: string; value?: unknown; children?: unknown[] }) => {
    if (n.type === "blockquote") return;
    if ((n.type === "text" || n.type === "inlineCode") && typeof n.value === "string") {
      const v = maskInternal(n.value);
      if (v !== n.value) {
        // 코드 글자 안에서 바뀌었으면 보통 글자로(이름이 아니라 설명이 되므로)
        if (n.type === "inlineCode" && v !== n.value) n.type = "text";
        n.value = v;
      }
    }
    for (const c of n.children ?? []) walk(c as typeof n);
  };
  walk(tree as unknown as { type: string; children?: unknown[] });
}

export function remarkVpWiki(options: VpWikiOptions = {}) {
  return function transformer(tree: Root, file: VFile) {
    const root = options.index?.root ?? repoRoot();
    const index = options.index ?? loadSiteIndex({ root });
    const media = options.media ?? defaultMediaResolver(root);
    const base = options.base ?? "/";
    const srcFile = options.file ?? (file.path ? toRepoPath(path.resolve(file.path), root) : "(unknown)");
    const self = selfEntry(index, srcFile);
    const links: LinkRecord[] = [];
    file.data.vpLinks = links;
    const report = (rule: IssueRule, message: string) => {
      const issue = { rule, file: srcFile, message };
      if (options.onIssue) options.onIssue(issue);
      else file.fail(`${rule} ${srcFile}: ${message}`);
    };

    // 0. 서술이 내부 파일 이름(meta.json, references/)을 말하는 곳은 일반 이름으로(05 9.3 A3, 7-12). 인용 안은 그대로
    maskInternalNames(tree);

    // 1. auto 구역: 최상위 html 노드의 마커 두 줄을 지우고 사이를 div로 묶는다
    autoZones(tree, report, self?.collection ?? null, !!options.dropAutoZone);

    // 1b. 제품 페이지 "제품 이미지": 축소본이 있는 행은 사진 격자로, 표에는 축소본 없는 행만 남긴다(01 5.8 6번, W8)
    if (self?.collection === "products") productImageGrid(tree, self);

    // 2. 위키링크 (텍스트 노드 안에서만 = 코드 밖)
    visit(tree, "text", (node: Text, idx, parent: Parent | undefined) => {
      if (!parent || idx === undefined || !node.value.includes("[[")) return;
      const parts = convertText(node.value);
      if (!parts) return;
      parent.children.splice(idx, 1, ...(parts as RootContent[]));
      return [SKIP, idx + parts.length];
    });

    // 2a. 제품 "인플루언서가 강조한 포인트": 포인트마다 한 행(주장 + 건수), 게시물 링크·인용은 행을 펼칠 때(첫 행만 열림, 8-3 AI 티 1)
    if (self?.collection === "products") pointRows(tree);

    // 2b. 허브의 게시물 링크 더미(8-3 A1): ", "로만 이어진 게시물 링크가 6개를 넘으면 문단 밖 <details>로 접는다.
    //     한 목록 안에서 한 항목이라도 접히면 그 목록의 다른 항목도 같은 꼴로 접는다(8-3 N4)
    if (self?.collection === "products" || self?.collection === "influencers") foldPostRuns(tree);

    // 3. 임베드만 있는 문단 → 사진 격자
    visit(tree, "paragraph", (node: Paragraph, idx, parent: Parent | undefined) => {
      if (!parent || idx === undefined) return;
      const embeds = node.children.filter((c) => (c as unknown as { vpEmbed?: boolean }).vpEmbed);
      const rest = node.children.filter((c) => !(c as unknown as { vpEmbed?: boolean }).vpEmbed && !(c.type === "text" && !c.value.trim()));
      if (!embeds.length) return;
      if (rest.length) {
        report("E1", "임베드 ![[...]]는 한 줄에 하나씩, 다른 글자 없이 둡니다");
        return;
      }
      const list: HBlock = {
        type: "vpBlock",
        data: { hName: "ul", hProperties: { className: ["embeds"] } },
        children: embeds.map((e) => ({
          type: "vpBlock",
          data: { hName: "li" },
          children: [e as unknown as RootContent],
        })) as unknown as RootContent[],
      };
      parent.children.splice(idx, 1, list as unknown as RootContent);
      return [SKIP, idx + 1];
    });

    // 4. 남은 [[ 는 문법이 갈라져 해석하지 못한 것(강조·링크가 섞임)
    visit(tree, "text", (node: Text) => {
      const m = /!?\[\[[^\]\n]*\]?\]?/.exec(node.value);
      if (m) report("E1", `위키링크를 해석하지 못했습니다: ${m[0]}`);
    });

    // 5. Markdown 링크·이미지
    visit(tree, (node) => {
      if (node.type === "link") {
        const url = (node as { url: string }).url;
        if (!/^(https?:|mailto:)/i.test(url)) {
          report("E1", `Markdown 내부 링크는 쓰지 않습니다: ${url}`);
          return;
        }
        links.push({ kind: "external", target: url, resolved: url });
        const data = ((node as { data?: Record<string, unknown> }).data ??= {});
        data.hProperties = { className: ["ext"], target: "_blank", rel: ["noopener", "noreferrer"] };
        (node as Parent).children.push(
          inline(h("span", { className: ["ic", "i-ext"], ariaHidden: "true" })),
          inline(h("span", { className: ["sr"] }, ["새 창"])),
        );
      } else if (node.type === "image" || node.type === "imageReference" || node.type === "definition") {
        report("E1", `Markdown 이미지·참조 정의는 쓰지 않습니다(${node.type})`);
      }
    });

    // 6. 표: 가로 스크롤 영역으로 감싼다(시안 renderTable). 4열 이상은 최소 폭을 둔다
    // 영역 이름: 열이 3개까지면 열 이름, 더 많으면 바로 위 절 제목(열 이름 10개 나열을 피함, 8-4). 절 제목이 없으면 앞 두 열 + 열 수
    const tableName = (node: Table, idx: number, parent: Parent) => {
      const cols = node.children[0]?.children.map((c) => mdText(c).trim()) ?? [];
      if (cols.length <= 3) return cols.join(", ");
      const prev = parent.children.slice(0, idx).reverse().find((c) => c.type === "heading");
      const title = prev ? mdText(prev).trim().replace(/\s*표$/, "") : "";
      return title || `${cols.slice(0, 2).join(", ")} 등 ${cols.length}열`;
    };
    // 같은 이름의 영역이 한 쪽에 둘 이상이면(레시피마다 "재료, 분량, 비고" 표) 바로 위 절 제목을 앞에 붙여 가르고, 그래도 겹치면 순번(8-5 랜드마크 이름 중복)
    const baseCount = new Map<string, number>();
    visit(tree, "table", (node: Table, idx, parent: Parent | undefined) => {
      if (parent && idx !== undefined) baseCount.set(tableName(node, idx, parent), (baseCount.get(tableName(node, idx, parent)) ?? 0) + 1);
    });
    const usedNames = new Map<string, number>();
    visit(tree, "table", (node: Table, idx, parent: Parent | undefined) => {
      if (!parent || idx === undefined || (parent as unknown as HBlock).data?.hName === "div") return;
      let head = tableName(node, idx, parent);
      if ((baseCount.get(head) ?? 0) > 1) {
        const prev = parent.children.slice(0, idx).reverse().find((c) => c.type === "heading");
        const title = prev ? mdText(prev).trim() : "";
        if (title && title !== head) head = `${title}, ${head}`;
      }
      const used = (usedNames.get(head) ?? 0) + 1;
      usedNames.set(head, used);
      const label = `${head} 표${used > 1 ? ` ${used}` : ""}`;
      // "유형" 열의 content_type 값(review·promo·recipe…)은 화면에서 한글 유형 이름으로(8-3 AI 티 2, 7-12처럼 웹에서만. 위키 원문은 그대로)
      const ti = node.children[0]?.children.findIndex((c) => mdText(c).trim() === "유형") ?? -1;
      if (ti >= 0) {
        for (const r of node.children.slice(1)) {
          const c = r.children[ti];
          const v = c ? mdText(c).trim() : "";
          if (c && Object.hasOwn(TYPE, v) && c.children.every((k) => k.type === "text")) c.children = [{ type: "text", value: TYPE[v] }];
        }
      }
      // 숫자 열: 값이 모두 숫자(빈칸·"-" 빼고)면 머리·칸에 num(오른쪽 정렬·고정폭, 8-3 C7, DESIGN.md "표 숫자")
      const ncol = node.children[0]?.children.length ?? 0;
      for (let ci = 0; ci < ncol; ci++) {
        const vals = node.children.slice(1).map((r) => mdText(r.children[ci] ?? { type: "text", value: "" }).trim()).filter((v) => v && v !== "-");
        if (!vals.length || !vals.every((v) => NUM_CELL.test(v))) continue;
        for (const r of node.children) {
          const c = r.children[ci];
          if (!c) continue;
          const d = ((c as { data?: Record<string, unknown> }).data ??= {});
          d.hProperties = { ...((d.hProperties as object) ?? {}), className: ["num"] };
        }
      }
      const wrap: HBlock = {
        type: "vpBlock",
        data: {
          hName: "div",
          hProperties: { className: node.children[0]?.children.length >= 4 ? ["table-wrap", "t-wide"] : ["table-wrap"], tabIndex: 0, role: "region", ariaLabel: label },
        },
        children: [node],
      };
      parent.children.splice(idx, 1, wrap as unknown as RootContent);
      return [SKIP, idx + 1];
    });

    // 7. 인용: 끝 괄호 위치 표기를 span.loc으로
    visit(tree, "blockquote", (node: Blockquote) => {
      const last = node.children[node.children.length - 1];
      if (last?.type === "paragraph") wrapLocation(last);
      // 인용 안 외부 링크: 화면 읽기 글자 "새 창"이 인용 낭독에 섞이지 않게 글자를 빼고 공용 설명(Base.astro #vp-newtab)으로 잇는다(8-5)
      visit(node, "link", (l) => {
        const data = (l as { data?: { hProperties?: Properties } }).data;
        const cls = data?.hProperties?.className;
        if (!data?.hProperties || !Array.isArray(cls) || !cls.includes("ext")) return;
        l.children = l.children.filter((c) => !((c as { data?: { hProperties?: Properties } }).data?.hProperties?.className as string[] | undefined)?.includes("sr"));
        data.hProperties.ariaDescribedBy = ["vp-newtab"];
      });
    });

    // 8. 인용 → figure.quote + 복사, "확인 필요:" 메모, 종합 표 행 복사·표 도구 (7-8)
    const stem = self?.collection === "posts" ? self.id : null;
    quoteFigures(tree, file, stem);
    checkNotes(tree);
    if (self?.collection === "overviews") overviewTables(tree, file);

    // 9. 게시물: 본문의 위치 표기를 미디어 칸 단추로, 이미지·슬라이드 참조에 앵커 id (03 4절, 02 6.2)
    if (self?.collection === "posts") {
      const pm = postMediaOf(root, self, media);
      if (pm) {
        wrapPostLocations(tree, { media: pm });
        refIds(tree, pm);
      }
    }

    // 10. 회사 자료 출처만 든 괄호 "([[references/...]], ...)"를 작은 출처 글자(span.srcs)로. 인용 위치(span.loc) 안은 그대로
    wrapSourceParens(tree, self?.collection === "influencers");

    // 10b. 제품 페이지: 출처 괄호 안의 회사 사진 파일 이름(문장마다 "(05_상세페이지_….jpg)")을 "사진 N"으로, 파일 이름은 쪽 끝 "출처 사진" 목록에(8-3 B10)
    if (self?.collection === "products") numberPhotoSources(tree);

    // 11. 위치 단추 뒤 ")." 같은 부호가 혼자 다음 줄로 떨어지지 않게(8-3 B8)
    glueLocPunct(tree);

    // ---- 내부 함수 ----
    function productImageGrid(t: Root, me: IndexEntry) {
      const kids = t.children;
      const start = kids.findIndex((n) => n.type === "heading" && n.depth === 2 && mdText(n) === "제품 이미지");
      if (start < 0) return;
      let end = kids.findIndex((n, i) => i > start && n.type === "heading" && n.depth === 2);
      if (end < 0) end = kids.length;
      const name = productShortName(me.data);
      for (let i = start + 1; i < end; i++) {
        const n = kids[i];
        // 표 아래 임베드 줄은 격자와 겹치므로 뺀다
        if (n.type === "paragraph" && n.children.every((c) => c.type === "text" && /^(\s*!\[\[references\/[^\]]+\]\]\s*)+$/.test(c.value))) {
          kids.splice(i, 1);
          i--;
          end--;
          continue;
        }
        if (n.type !== "table") continue;
        const [head, ...rows] = n.children;
        const photoRows: typeof rows = [];
        const rest: typeof rows = [];
        for (const r of rows) {
          const first = r.children[0];
          const raw = first ? mdText(first) : "";
          // 한 칸에 같은 컷의 파일이 여럿이면 축소본이 있는 첫 파일
          let target: string | undefined;
          let m: ResolvedMedia | null = null;
          for (const x of raw.matchAll(/\[\[(references\/[^\]|\\]+)/g)) {
            const got = media.resolveProductPhoto(x[1]);
            if (got?.id) {
              target = x[1];
              m = got;
              break;
            }
          }
          if (target && m?.id) {
            (r as unknown as { vpTarget: string; vpMedia: ResolvedMedia }).vpTarget = target;
            (r as unknown as { vpMedia: ResolvedMedia }).vpMedia = m;
            photoRows.push(r);
          } else rest.push(r);
        }
        if (!photoRows.length) continue;
        const items = photoRows.map((r) => {
          const target = (r as unknown as { vpTarget: string }).vpTarget;
          const m = (r as unknown as { vpMedia: ResolvedMedia }).vpMedia;
          const file = target.split("/").pop() ?? target;
          links.push({ kind: "product-photo-ref", target, resolved: m.source });
          const open = h("button", { type: "button", className: ["pimg-open"], dataMedia: m.id!, dataPath: file, dataLabel: file, ariaLabel: `${file} 크게 보기` }, [
            picture(base, m, `${name} 제품 사진`, { sizes: "(min-width: 48rem) 10rem, 45vw" }),
          ]);
          const cell = (k: number) => (r.children[k]?.children ?? []) as unknown as RootContent[];
          return {
            type: "vpBlock",
            data: { hName: "li", hProperties: { className: ["pimg"] } },
            children: [
              { type: "paragraph", children: [inline(open)] },
              // 파일 이름은 캡션에 쓰지 않는다: 사진을 누르면 보기 창의 "경로 복사"가 같은 이름을 복사한다(8-3 AI 티 2)
              { type: "vpBlock", data: { hName: "p", hProperties: { className: ["pimg-what"] } }, children: cell(1) },
              { type: "vpBlock", data: { hName: "p", hProperties: { className: ["pimg-use"] } }, children: cell(2) },
            ],
          };
        });
        const grid = { type: "vpBlock", data: { hName: "ul", hProperties: { className: ["pgrid"] } }, children: items } as unknown as RootContent;
        const add: RootContent[] = [grid];
        if (rest.length) {
          n.children = [head, ...rest];
          add.push({ type: "paragraph", children: [{ type: "text", value: `축소본이 없는 자료 ${rest.length}개는 파일 이름만 적습니다.` }] } as RootContent, n);
        }
        kids.splice(i, 1, ...add);
        i += add.length - 1;
        end += add.length - 1;
      }
    }

    function convertText(value: string): PhrasingContent[] | null {
      const out: PhrasingContent[] = [];
      let last = 0;
      let found = false;
      for (const m of value.matchAll(WIKILINK)) {
        found = true;
        if (m.index > last) out.push({ type: "text", value: value.slice(last, m.index) });
        out.push(convertLink(m[1] === "!", m[2]));
        last = m.index + m[0].length;
      }
      if (!found) return null;
      if (last < value.length) out.push({ type: "text", value: value.slice(last) });
      return mergeRefPages(out);
    }

    function convertLink(embed: boolean, inner: string): PhrasingContent {
      const { target, anchor, alias } = splitTarget(inner);
      const raw = `${embed ? "!" : ""}[[${inner}]]`;
      const fail = (rule: IssueRule, why: string): PhrasingContent => {
        report(rule, `${raw} ${why}`);
        return { type: "text", value: alias ?? target };
      };

      // 위키 페이지
      const wm = /^wiki\/([a-z]+)\/([^/]+)$/.exec(target);
      if (wm || target.startsWith("wiki/")) {
        if (embed) return fail("E1", "위키 페이지는 임베드하지 않습니다");
        const collection = wm?.[1] as Collection | undefined;
        if (!wm || !collection || !COLLECTIONS.includes(collection) || collection === "drafts") return fail("E1", "해석 실패: 알 수 없는 위키 경로");
        const key = routeKey(collection, wm[2].normalize("NFC"));
        const entry = index.byKey.get(key);
        const hh = index.routes.byKey.get(key);
        if (!entry || !hh) return fail("E1", "해석 실패: 대상 페이지가 없습니다");
        let href = pageHref(base, hh);
        if (anchor) {
          const slug = new GithubSlugger().slug(anchor);
          if (!slugsOf(entry).has(slug)) return fail("E1", `해석 실패: 대상에 헤딩 "${anchor}"이 없습니다`);
          href += `#${slug}`;
        }
        links.push({ kind: "wiki", target, resolved: hh });
        // 별칭이 stem 조각("251025 ccma243", 표의 게시물 열)이면 사람이 읽는 short_title로(8-3 AI 티 2, 표시만)
        const label = alias && !(collection === "posts" && STEM_ALIAS.test(alias)) ? alias : linkLabel(collection, entry.data, entry.id);
        const a = inline(h("a", { href }, [label]));
        return collection === "posts" && !anchor ? postNode(a) : a;
      }

      // raw
      if (target.startsWith("raw/")) {
        if (!/^raw\/(blog|insta)\/[^/]+\/./.test(target)) return fail("E1", "해석 실패: raw 경로 형식");
        const clip = /^(raw\/(?:blog|insta)\/[^/]+(?:\/[a-z]+-\d+)?)\/clips\/scene-(\d+)\.mp4$/.exec(target);
        if (clip) {
          if (embed) return fail("E1", "클립은 임베드하지 않습니다");
          const scenes = scenesOf(root, clip[1]);
          const sc = scenes?.find((s) => s.id === Number(clip[2]));
          const video = media.resolveRaw(`${clip[1]}/video.mp4`);
          if (!scenes || !sc) return fail("E2", "장면 시각을 찾지 못했습니다(scenes.json)");
          if (!video) return fail("E2", "원본 영상 또는 파생본이 없습니다(media.mjs)");
          links.push({ kind: "clip", target, resolved: video.source });
          return inline(h("button", { type: "button", className: ["seek"], ...mediaAttr(video), dataT: String(sc.start) }, [alias ? sceneTimeLabel(alias) : locationName(target)]));
        }
        const kind = rawKind(target);
        if (kind === "page-full") {
          if (embed) return fail("E1", "원문 전체 캡처는 임베드하지 않습니다");
          const m = media.resolveRaw(target);
          if (!m) return fail("E2", "원본 또는 파생본이 없습니다(media.mjs)");
          links.push({ kind: "page-full", target, resolved: m.source });
          return inline(h("button", { type: "button", className: ["imgref", "page-full"], ...mediaAttr(m) }, ["원문 전체 캡처"]));
        }
        if (kind === "image" || kind === "gif") {
          const m = media.resolveRaw(target);
          if (!m) return fail("E2", "원본 또는 파생본이 없습니다(media.mjs)");
          const loc = locationName(target);
          if (embed) {
            links.push({ kind: "raw-image-embed", target, resolved: m.source });
            const post = index.postByRawDir.get(target.split("/").slice(0, 3).join("/"));
            const alt = post ? `${loc}, ${String(post.data.short_title)}` : loc;
            return embedFigure(m, alt, loc);
          }
          links.push({ kind: "raw-image-ref", target, resolved: m.source });
          return inline(h("button", { type: "button", className: ["imgref"], ...mediaAttr(m) }, [alias ? sceneTimeLabel(alias) : loc]));
        }
        if (RAW_TEXT_EXT.test(target) && !embed) {
          links.push({ kind: "raw-file", target, resolved: null });
          if (!existsSync(path.join(root, target))) return fail("E2", "원본 또는 파생본이 없습니다(media.mjs)");
          return inline(h("code", { className: ["path"] }, [target]));
        }
        return fail("E1", "해석 실패: 사이트에서 다루지 않는 raw 파일");
      }

      // references
      if (target.startsWith("references/")) {
        // references/img/ 제품 사진과 references/ 바로 아래 회사 사진(로고·포스터, 회사 페이지)은 같은 축소본 대응을 쓴다
        if (target.startsWith("references/img/") || /^references\/[^/]+\.(jpe?g|png|webp)$/i.test(target)) {
          const m = media.resolveProductPhoto(target);
          const fileName = target.split("/").pop() ?? target;
          if (embed) {
            if (!m) return fail("E2", "사진 축소본 대응이 없습니다(product-photos.json)");
            links.push({ kind: "product-photo-embed", target, resolved: m.source });
            const alt = target.startsWith("references/img/")
              ? `${self?.collection === "products" ? productShortName(self.data) : target.split("/")[2]} 제품 사진`
              : fileName.replace(/\.\w+$/, "");
            return embedFigure(m, alt, fileName);
          }
          links.push({ kind: "product-photo-ref", target, resolved: m?.source ?? null });
          // 별칭 없는 사진 출처는 표시(photo)를 달아 둔다: 제품 페이지에서 출처 괄호 안이면 "사진 N"으로 번호를 매긴다(numberPhotoSources)
          const info = alias ? {} : { photo: fileName };
          if (m?.id) return refNode(inline(h("button", { type: "button", className: ["imgref"], ...mediaAttr(m) }, [alias ?? fileName])), info);
          return refNode({ type: "text", value: alias ?? fileName }, info);
        }
        if (embed) return fail("E1", "자료 파일은 임베드하지 않습니다");
        const pdf = /^references\/(?:.*\/)?([^/]+)\.pdf$/i.exec(target);
        if (pdf) {
          const page = anchor ? /^page=(\d+)$/.exec(anchor)?.[1] : null;
          if (anchor && !page) return fail("E1", "해석 실패: #page=N 형식");
          links.push({ kind: "reference-pdf", target, resolved: null });
          return refNode(inline(h("cite", { className: ["ref"] }, [page ? `${pdf[1]} p.${page}` : pdf[1]])), { doc: pdf[1], page });
        }
        links.push({ kind: "reference-file", target, resolved: null });
        return refNode(inline(h("cite", { className: ["ref"] }, [target.split("/").pop() ?? target])));
      }

      return fail("E1", "해석 실패: wiki/·raw/·references/로 시작하는 전체 경로가 아닙니다");
    }

    function mediaAttr(m: ResolvedMedia): Properties {
      // 파생본이 없으면(SourceOnly: 미디어를 만들기 전 dev 서버) 원본 경로를 임시로 단다. 빌드 결과에 남으면 check --post가 E2
      return m.id ? { dataMedia: m.id } : { dataMediaSrc: m.source };
    }

    function embedFigure(m: ResolvedMedia, alt: string, caption: string): PhrasingContent {
      let body: ElementContent;
      if (!m.id) body = h("span", { className: ["frame", "r45", "is-pending"], role: "img", ariaLabel: alt, ...mediaAttr(m) });
      else if (m.media?.recipe === "gif" && m.media.animated) body = gifLoop(base, m, alt);
      else body = picture(base, m, alt);
      // 게시물 대표 이미지: 누르면 미디어 칸에 띄운다(960px 이하는 크게 보기, 01 5.4)
      if (m.id && self?.collection === "posts") body = h("button", { type: "button", className: ["emb"], dataMedia: m.id, ariaLabel: `${caption} 보기` }, [body]);
      const node = inline(h("figure", { className: ["embed"] }, [body, h("figcaption", {}, [caption])]));
      (node as unknown as { vpEmbed: boolean }).vpEmbed = true;
      return node;
    }
  };
}

/**
 * 06 4.2 <picture>: AVIF 480·960·1600 + WebP 480·960, 만들어진 변형만. 목록 항목이 있으면 srcset 폭은 파생본 실제 폭
 * (900px 원본의 "960" 변형은 900w). width·height는 <img> 대체 변형(WebP 960)의 실제 크기(CLS 방지).
 * opts.eager: 첫 화면 사진(홈 첫 사진, 게시물 대표 이미지 1장)만 loading="eager" fetchpriority="high"
 * opts.loading: 우선순위 없이 로딩 방식만 정할 때(미디어 칸 띠의 현재 ±4장, 7-8b)
 */
export function picture(base: string, m: ResolvedMedia, alt: string, opts: { eager?: boolean; loading?: "eager" | "lazy"; sizes?: string; className?: string[] } = {}): ElementContent {
  const id = m.id!;
  let avif: string[];
  let webp: string[];
  let fallback: string;
  let width = m.width ?? undefined;
  let height = m.height ?? undefined;
  if (m.media) {
    avif = photoVariants(m.media, "avif").map((x) => `${mediaUrl(base, id, x.name.replace(/\.avif$/, ""), "avif")} ${x.w}w`);
    webp = photoVariants(m.media, "webp").map((x) => `${mediaUrl(base, id, x.name.replace(/\.webp$/, ""), "webp")} ${x.w}w`);
    const fb = fallbackVariant(m.media);
    fallback = fb ? fb.name.replace(/\.webp$/, "") : "480";
    if (fb) [width, height] = [fb.w, fb.h];
  } else {
    const has = (v: string) => m.variants.includes(v);
    avif = PHOTO_WIDTHS.avif.filter(has).map((w) => `${mediaUrl(base, id, w, "avif")} ${w}w`);
    webp = PHOTO_WIDTHS.webp.filter(has).map((w) => `${mediaUrl(base, id, w, "webp")} ${w}w`);
    fallback = has("960") ? "960" : (PHOTO_WIDTHS.webp.filter(has).pop() ?? "480");
  }
  // 본문 임베드는 .embeds 격자 칸(8rem 이상, 본문 폭 42rem 안)에 들어간다. 큰 보기는 7-8 미디어 칸이 sizes를 따로 준다
  const sizes = opts.sizes ?? "(min-width: 48rem) 14rem, 45vw";
  const img = h("img", {
    src: mediaUrl(base, id, fallback, "webp"),
    srcSet: webp.length > 1 ? webp.join(", ") : undefined,
    sizes: webp.length > 1 ? sizes : undefined,
    alt,
    width,
    height,
    loading: opts.eager ? "eager" : (opts.loading ?? "lazy"),
    fetchPriority: opts.eager ? "high" : undefined,
    decoding: "async",
  });
  const source = avif.length ? [h("source", { type: "image/avif", srcSet: avif.join(", "), sizes: avif.length > 1 ? sizes : undefined })] : [];
  return h("picture", { className: opts.className ?? ["frame"], dataMedia: id }, [...source, img]);
}

/**
 * 06 4.2 움직이는 GIF: MP4 루프(소리 없음) + 첫 프레임 정지 화면을 포스터로. autoplay 속성 대신 data-gif를 달고
 * 스크립트(src/scripts/media.ts)가 움직임 줄이기 설정이 아닐 때만 화면에 들어오면 재생한다.
 */
export function gifLoop(base: string, m: ResolvedMedia, alt: string): ElementContent {
  const id = m.id!;
  const v = m.media!.v;
  const loop = Object.keys(v).find((k) => k.endsWith(".mp4"))!;
  const poster = v["480.webp"] ? mediaUrl(base, id, "480", "webp") : undefined;
  const [w, h2] = v[loop];
  return h(
    "video",
    // 대체 텍스트가 빈 곳(카드 썸네일처럼 옆에 제목이 있는 장식)은 이름 없는 영상 대신 낭독에서 뺀다(8-5)
    // --vw: 미디어 칸(.pp-frame)이 포스터를 받기 전부터 같은 폭으로 자리를 잡게 한다(8-7 CLS)
    { className: ["frame", "gif"], muted: true, loop: true, playsInline: true, preload: "none", poster, width: w, height: h2, style: `--vw:${w}px`, ...(alt ? { ariaLabel: alt } : { ariaHidden: "true" }), dataGif: "", dataMedia: id },
    [h("source", { src: mediaUrl(base, id, loop.replace(/\.mp4$/, ""), "mp4"), type: "video/mp4" })],
  );
}

/** 게시물 링크 별칭 가운데 stem 조각(YYMMDD + 핸들): 화면에서는 short_title로 바꾼다 */
export const STEM_ALIAS = /^\d{6} [\w.-]+$/;

type PostMarked = PhrasingContent & { vpPost?: true };
const postNode = (n: PhrasingContent): PhrasingContent => Object.assign(n, { vpPost: true as const });
const isPost = (n: unknown) => !!(n as PostMarked | undefined)?.vpPost;
const SEP = /^\s*,\s*$/;
/** 접는 기준: 게시물 링크가 이보다 많이 이어지면 접는다 */
export const FOLD_OVER = 6;

/**
 * 문단 안에서 ", "로만 떨어져 이어진 게시물 링크가 FOLD_OVER개를 넘으면 그 줄을 빼서 문단 바로 뒤 <details class="more-posts">로 옮긴다.
 * 링크를 감싼 "(…)" 괄호와 링크 앞 ": "는 같이 뺀다. 링크와 순서는 그대로(표시만, 위키 원문은 그대로)
 */
/**
 * 제품 "인플루언서가 강조한 포인트" 목록(8-3 AI 티 1): 항목 "**주장** (N건, …): 게시물 링크…" + 인용 + (메모 목록)을
 * <details class="pt-row">로 바꾼다. 요약 줄 = 주장 + 건수(괄호 안 글자 그대로), 펼치면 대표 인용과 게시물 링크.
 * 첫 행만 열어 대표 인용 하나가 보인다. 메모 목록(건강 효능 표현 등)은 접지 않고 행 아래에 둔다. 위키 원문·인용 글자는 그대로
 */
export function pointRows(tree: Root) {
  const kids = tree.children;
  const start = kids.findIndex((n) => n.type === "heading" && n.depth === 2 && mdText(n) === "인플루언서가 강조한 포인트");
  if (start < 0) return;
  let first = true;
  for (let i = start + 1; i < kids.length; i++) {
    const n = kids[i];
    if (n.type === "heading") break;
    if (n.type !== "list") continue;
    let rows = 0;
    for (const li of n.children) {
      const [para, ...rest] = li.children;
      if (para?.type !== "paragraph" || para.children[0]?.type !== "strong") continue;
      const after = para.children[1];
      const m = after?.type === "text" ? /^\s*\(([^)]*)\)\s*:?\s*/.exec(after.value) : null;
      if (!m || after?.type !== "text") continue;
      const links = [...para.children.slice(2)];
      const tailText = after.value.slice(m[0].length);
      if (tailText) links.unshift({ type: "text", value: tailText });
      const notes = rest.filter((c) => c.type === "list");
      const body = rest.filter((c) => c.type !== "list");
      const postsP = { type: "paragraph", children: links, vpNoFold: true, data: { hProperties: { className: ["pt-posts"] } } } as unknown as RootContent;
      const summary = {
        type: "vpBlock",
        data: { hName: "summary" },
        children: [
          { type: "vpBlock", data: { hName: "span", hProperties: { className: ["pt-claim"] } }, children: [para.children[0]] },
          { type: "vpBlock", data: { hName: "span", hProperties: { className: ["pt-n"] } }, children: [{ type: "text", value: m[1] }] },
          inline(h("span", { className: ["ic", "i-down"], ariaHidden: "true" })),
        ],
      };
      const row = {
        type: "vpBlock",
        data: { hName: "details", hProperties: { className: ["pt-row"], open: first || undefined } },
        children: [summary, { type: "vpBlock", data: { hName: "div", hProperties: { className: ["pt-body"] } }, children: [...body, ...(links.length ? [postsP] : [])] }],
      } as unknown as RootContent;
      first = false;
      li.children = [row, ...notes] as typeof li.children;
      rows++;
    }
    if (rows) {
      const d = ((n as { data?: Record<string, unknown> }).data ??= {});
      d.hProperties = { className: ["pt-list"] };
    }
  }
}

/** 문단 안 ", "로 이어진 게시물 링크 줄들의 [시작, 끝, 개수] */
function postRuns(kids: PhrasingContent[]): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < kids.length; i++) {
    if (!isPost(kids[i])) continue;
    let j = i;
    let n = 1;
    while (j + 2 < kids.length && kids[j + 1].type === "text" && SEP.test((kids[j + 1] as Text).value) && isPost(kids[j + 2])) {
      j += 2;
      n++;
    }
    out.push([i, j, n]);
    i = j;
  }
  return out;
}

export function foldPostRuns(tree: Root) {
  // 접힘 문턱 통일(8-3 N4): 바로 아래 항목 문단 가운데 하나라도 FOLD_OVER개를 넘는 목록은, 그 목록의 모든 항목에서
  // "주장 (N건): 링크…"·"(링크…)" 꼴의 게시물 링크 줄을 개수와 상관없이 접는다(한 목록 안에 펼친 링크와 접힌 링크가 섞이지 않게)
  const foldAll = new Set<Parent>();
  visit(tree, "list", (list: Parent) => {
    const items = list.children as Parent[];
    const big = items.some((li) => li.children.some((c) => c.type === "paragraph" && postRuns((c as Paragraph).children).some(([, , n]) => n > FOLD_OVER)));
    if (big) for (const li of items) foldAll.add(li);
  });
  visit(tree, "paragraph", (node: Paragraph, idx, parent: Parent | undefined) => {
    if (!parent || idx === undefined || (node as { vpNoFold?: boolean }).vpNoFold) return;
    const kids = node.children;
    const folds: PhrasingContent[][] = [];
    const all = foldAll.has(parent);
    for (let i = 0; i < kids.length; i++) {
      if (!isPost(kids[i])) continue;
      const [, j, n] = postRuns(kids.slice(i))[0];
      const jj = i + j;
      const prev = kids[i - 1];
      const next = kids[jj + 1];
      // 목록 통일로 접는 짧은 줄은 출처 꼴(앞이 ":" 또는 "(" … ")")일 때만. 문장 속 링크는 그대로
      const listLike = prev?.type === "text" && (/:\s*$/.test(prev.value) || (/\(\s*$/.test(prev.value) && next?.type === "text" && /^\s*\)/.test(next.value)));
      if (n <= FOLD_OVER && !(all && listLike)) {
        i = jj;
        continue;
      }
      const run = kids.slice(i, jj + 1);
      let from = i;
      let to = jj;
      if (prev?.type === "text" && next?.type === "text" && /\(\s*$/.test(prev.value) && /^\s*\)/.test(next.value)) {
        prev.value = prev.value.replace(/\(\s*$/, "");
        next.value = next.value.replace(/^\s*\)/, "");
      } else if (prev?.type === "text" && next?.type === "text" && /→\s*$/.test(prev.value) && /^\s*→/.test(next.value)) {
        // "주장 → 7건 → [[…]], … → 회사 자료": 화살표가 겹치지 않게 앞 화살표를 뺀다
        prev.value = prev.value.replace(/\s*→\s*$/, "");
      } else if (prev?.type === "text") prev.value = prev.value.replace(/\s*:\s*$/, "");
      const empty = (k: PhrasingContent | undefined) => k?.type === "text" && !k.value;
      if (empty(prev)) from--;
      if (empty(next)) to++;
      kids.splice(from, to - from + 1);
      folds.push(run);
      i = from - 1;
    }
    if (!folds.length) return;
    const blocks = folds.map(
      (run) =>
        ({
          type: "vpBlock",
          data: { hName: "details", hProperties: { className: ["more-posts"] } },
          children: [
            { type: "vpBlock", data: { hName: "summary" }, children: [{ type: "text", value: `게시물 ${(run.length + 1) / 2}건` }, inline(h("span", { className: ["ic", "i-down"], ariaHidden: "true" }))] },
            { type: "paragraph", children: run },
          ],
        }) as unknown as RootContent,
    );
    parent.children.splice(idx + 1, 0, ...blocks);
    if (!kids.some((k) => k.type !== "text" || k.value.trim())) {
      parent.children.splice(idx, 1);
      return [SKIP, idx + blocks.length];
    }
    return [SKIP, idx + 1 + blocks.length];
  });
}

type RefInfo = { doc?: string; page?: string | null; photo?: string };
type RefMarked = PhrasingContent & { vpRef?: RefInfo };
const refNode = (n: PhrasingContent, info: RefInfo = {}): PhrasingContent => Object.assign(n, { vpRef: info });
const refOf = (n: unknown): RefInfo | undefined => (n as RefMarked | undefined)?.vpRef;

/**
 * 같은 자료 PDF 쪽 출처가 ", "로만 떨어져 이어지면 한 cite로 합친다: "자료 p.1", ", ", "자료 p.3" → "자료 p.1, 3".
 * 다른 자료가 끼면 거기서 끊는다(자료 순서는 원문 그대로)
 */
export function mergeRefPages(parts: PhrasingContent[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  for (let i = 0; i < parts.length; i++) {
    const cur = refOf(parts[i]);
    if (!cur?.doc || !cur.page) {
      out.push(parts[i]);
      continue;
    }
    const pages = [cur.page];
    let j = i;
    while (j + 2 < parts.length) {
      const sep = parts[j + 1];
      const next = refOf(parts[j + 2]);
      if (sep.type !== "text" || !/^,\s*$/.test(sep.value) || next?.doc !== cur.doc || !next.page) break;
      pages.push(next.page);
      j += 2;
    }
    out.push(pages.length > 1 ? refNode(inline(h("cite", { className: ["ref"] }, [`${cur.doc} p.${pages.join(", ")}`])), { doc: cur.doc, page: pages.join(", ") }) : parts[i]);
    i = j;
  }
  return out;
}

/**
 * "(" + 자료 출처들(쉼표·쌍반점으로만 떨어짐) + ")"를 span.srcs로 감싼다. 괄호 글자는 그대로 둔다.
 * posts: 게시물 링크도 출처로 센다(인플루언서 허브의 출처 괄호, 8-3 A1).
 * 인용 위치(span.loc)는 이미 작은 글자이고 위치 단추가 있으므로 건드리지 않는다
 */
export function wrapSourceParens(tree: Root, posts = false) {
  visit(tree, (node) => {
    const p = node as Parent & { data?: { hProperties?: Properties } };
    const type = node.type as string;
    if (type === "vpSpan") return SKIP;
    if (!Array.isArray(p.children)) return;
    const kids = p.children as PhrasingContent[];
    for (let i = 0; i < kids.length; i++) {
      const open = kids[i];
      if (open.type !== "text" || !/\(\s*$/.test(open.value)) continue;
      let j = i + 1;
      let refs = 0;
      while (j < kids.length) {
        const k = kids[j];
        if (refOf(k) || (posts && isPost(k))) refs++;
        else if (!(k.type === "text" && /^[,;]\s*$/.test(k.value))) break;
        j++;
      }
      const close = kids[j];
      if (!refs || !close || close.type !== "text" || !/^\s*\)/.test(close.value)) continue;
      const at = open.value.lastIndexOf("(");
      const end = close.value.indexOf(")") + 1;
      const span = {
        type: "vpSpan",
        data: { hName: "span", hProperties: { className: ["srcs"] } },
        children: [{ type: "text", value: open.value.slice(at) }, ...kids.slice(i + 1, j), { type: "text", value: close.value.slice(0, end) }],
      } as unknown as PhrasingContent;
      const before: PhrasingContent[] = at > 0 ? [{ type: "text", value: open.value.slice(0, at) }] : [];
      const after: PhrasingContent[] = end < close.value.length ? [{ type: "text", value: close.value.slice(end) }] : [];
      kids.splice(i, j - i + 1, ...before, span, ...after);
      i += before.length;
    }
  });
}

/**
 * 출처 괄호(span.srcs)와 인용 위치(span.loc) 안의 회사 사진 출처를 처음 나온 순서로 "사진 N" 링크(#src-photo-N)로 바꾸고,
 * 문서 끝(각주 앞)에 "출처 사진" 번호 목록으로 파일 이름을 모은다. 위키 원문·표 안 파일 이름은 그대로(8-3 B10)
 */
export function numberPhotoSources(tree: Root) {
  const nums = new Map<string, number>();
  visit(tree, (node) => {
    const p = node as Parent & { data?: { hProperties?: Properties } };
    const cls = p.data?.hProperties?.className;
    // 출처 괄호(srcs)와 인용 위치 괄호(loc, 8-4 N5) 둘 다. 인용 복사 글자는 마크다운 원문에서 만들어 그대로다
    if ((node.type as string) !== "vpSpan" || !Array.isArray(cls) || !(cls.includes("srcs") || cls.includes("loc"))) return;
    const kids = p.children as PhrasingContent[];
    for (let i = 0; i < kids.length; i++) {
      const photo = refOf(kids[i])?.photo;
      if (!photo) continue;
      let n = nums.get(photo);
      if (!n) nums.set(photo, (n = nums.size + 1));
      kids[i] = inline(h("a", { href: `#src-photo-${n}`, className: ["srcn"], title: photo }, [`사진 ${n}`]));
    }
    return SKIP;
  });
  if (!nums.size) return;
  const items = [...nums.keys()].map(
    (f, i) => ({ type: "listItem", data: { hProperties: { id: `src-photo-${i + 1}` } }, children: [{ type: "paragraph", children: [{ type: "text", value: f }] }] }) as unknown as RootContent,
  );
  const section: HBlock = {
    type: "vpBlock",
    data: { hName: "section", hProperties: { className: ["src-photos"] } },
    children: [
      { type: "heading", depth: 2, children: [{ type: "text", value: "출처 사진" }] } as unknown as RootContent,
      { type: "list", ordered: true, spread: false, children: items } as unknown as RootContent,
    ],
  };
  tree.children.push(section as unknown as RootContent);
}

/** 표 머리 칸의 글자(링크는 글자만) */
function mdText(node: unknown): string {
  const n = node as { type: string; value?: string; children?: unknown[]; data?: { hChildren?: Array<{ type: string; value?: string }> } };
  if (n.type === "text" || n.type === "inlineCode") return n.value ?? "";
  if (n.data?.hChildren) return n.data.hChildren.map((c) => (c.type === "text" ? c.value : "")).join("");
  return (n.children ?? []).map(mdText).join("");
}

function selfEntry(index: SiteIndex, file: string): IndexEntry | undefined {
  return index.entries.find((e) => e.file === file);
}

const postMediaCache = new Map<string, PostMedia | null>();
function postMediaOf(root: string, self: IndexEntry, media: MediaResolver): PostMedia | null {
  const raw = typeof self.data.raw === "string" ? self.data.raw.replace(/\/$/, "") : null;
  if (!raw) return null;
  const key = `${root}\0${raw}`;
  if (!postMediaCache.has(key)) {
    let pm: PostMedia | null = null;
    try {
      pm = postMediaData(root, raw, media);
    } catch {
      pm = null;
    }
    postMediaCache.set(key, pm);
  }
  return postMediaCache.get(key)!;
}

function autoZones(tree: Root, report: (rule: IssueRule, msg: string) => void, collection: Collection | null, drop = false) {
  const kids = tree.children;
  const marks: Array<{ i: number; v: string }> = [];
  kids.forEach((n, i) => {
    if (n.type === "html" && (n.value.trim() === AUTO_START || n.value.trim() === AUTO_END)) marks.push({ i, v: n.value.trim() });
  });
  visit(tree, "html", (n, _i, parent) => {
    const v = n.value.trim();
    if ((v === AUTO_START || v === AUTO_END) && parent !== tree) report("E3", "auto 마커가 최상위 줄이 아닙니다");
  });
  const hub = collection === "influencers" || collection === "products";
  const pairOk = marks.length === 2 && marks[0].v === AUTO_START && marks[1].v === AUTO_END;
  if (hub && !pairOk) report("E3", `auto 마커가 정확히 1쌍이어야 합니다(지금 ${marks.length}줄)`);
  if (!hub && marks.length) report("E3", "허브가 아닌 페이지에 auto 마커가 있습니다");
  if (!pairOk) return;
  const [a, b] = marks;
  const inner = kids.slice(a.i + 1, b.i);
  if (drop) {
    kids.splice(a.i, b.i - a.i + 1);
    return;
  }
  const zone: HBlock = { type: "vpBlock", data: { hName: "div", hProperties: { className: ["auto-zone"], dataAuto: "" } }, children: inner };
  kids.splice(a.i, b.i - a.i + 1, zone as unknown as RootContent);
}

/** 인용 끝의 "(위치)"를 span.loc으로 감싼다. 글자는 바꾸지 않는다 */
function wrapLocation(p: Paragraph) {
  const kids = p.children;
  const lastText = kids[kids.length - 1];
  if (!lastText || lastText.type !== "text" || !/\)\s*$/.test(lastText.value)) return;
  // 뒤에서부터 괄호 짝을 세어 여는 괄호가 있는 텍스트 노드를 찾는다
  let depth = 0;
  for (let k = kids.length - 1; k >= 0; k--) {
    const n = kids[k];
    if (n.type !== "text") continue;
    for (let j = n.value.length - 1; j >= 0; j--) {
      const c = n.value[j];
      if (c === ")") depth++;
      else if (c === "(") {
        depth--;
        if (depth === 0) {
          const before = n.value.slice(0, j);
          // 위치 괄호는 닫는 따옴표 뒤에 온다: "..." (본문 3문단)
          if (!/["”]\s*$/.test(before)) return;
          const head: PhrasingContent[] = before ? [{ type: "text", value: before }] : [];
          const locKids: PhrasingContent[] = [{ type: "text", value: n.value.slice(j) }, ...kids.slice(k + 1)];
          const span = {
            type: "vpSpan",
            data: { hName: "span", hProperties: { className: ["loc"] } },
            children: locKids,
          } as unknown as PhrasingContent;
          p.children = [...kids.slice(0, k), ...head, span];
          return;
        }
      }
    }
  }
}

export default remarkVpWiki;
