// 위키 문법 → HTML (03 4절). Astro의 unified() 처리기에 remark 플러그인으로 붙는다(astro.config.mjs).
// 규칙 요약
// - [[wiki/{컬렉션}/{id}]] → <a href="{base}p/{h}/">, 글자는 별칭 또는 이름 규칙(names.ts). 경로 표에 없으면 E1
// - 표 안 [[경로\|별칭]]: GFM 표 파서가 \| 를 칸 구분자로 쓰지 않고 | 글자로 넘기므로 여기서 별칭 구분자로 읽는다
// - ![[raw/...이미지]] → <figure>(미디어 해석기, 7-7 전에는 자리표시), [[raw/...이미지]] → 미디어 칸 버튼
// - [[raw/.../clips/scene-NN.mp4|…]] → 장면 시작 초로 가는 버튼(scenes.json), [[raw/.../page-full.png]] → 원문 전체 캡처 버튼
// - [[raw/...json|srt|txt|md|m4a]] → 링크 없는 고정폭 경로, 그 밖 raw 확장자는 E1
// - [[references/{자료}.pdf#page=N]] → <cite class="ref">{자료} p.N</cite>, 링크 없음, 별칭 무시(W9)
// - ![[references/img/...]] → 제품 사진 축소본(W8), [[references/img/...]] → 축소본이 있으면 버튼, 없으면 파일명
// - <!-- auto:start --> ~ <!-- auto:end --> → 마커만 지우고 사이 내용은 <div class="auto-zone">으로 렌더
// - > "원문" (위치) → 글자는 그대로, 끝 괄호를 <span class="loc">로 감싼다. 곧은따옴표는 smartypants: false로 보존
// - Markdown 내부 링크 [..](path) → E1. http(s)·mailto만 새 창 링크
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
import { type MediaResolver, type ResolvedMedia, SourceOnlyMediaResolver, rawKind, mediaUrl, PHOTO_WIDTHS } from "./media.ts";
import { linkLabel, productShortName } from "./names.ts";
import { repoRoot, toRepoPath } from "./repo.ts";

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
  /** 미디어 해석기. 7-7에서 파생본 목록을 읽는 해석기로 바꾼다 */
  media?: MediaResolver;
  /** 문제 보고. 없으면 첫 오류에서 파일 처리를 멈춘다(빌드 실패) */
  onIssue?: (issue: WikiIssue) => void;
  /** 렌더하는 파일의 레포 경로. 없으면 vfile.path에서 계산 */
  file?: string;
}

declare module "vfile" {
  interface DataMap {
    vpLinks: LinkRecord[];
  }
}

const WIKILINK = /(!?)\[\[([^[\]\n]+?)\]\]/g;
const RAW_TEXT_EXT = /\.(json|srt|txt|md|m4a)$/i;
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
  if ((m = /^(?:([a-z]+-\d+)\/)?keyframes\/scene-(\d+)(?:-t([\d.]+))?\.\w+$/.exec(rel)))
    return `${prefix(m[1])}장면 ${Number(m[2])}${m[3] ? ` t${m[3]}` : ""}`;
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

export function remarkVpWiki(options: VpWikiOptions = {}) {
  return function transformer(tree: Root, file: VFile) {
    const root = options.index?.root ?? repoRoot();
    const index = options.index ?? loadSiteIndex({ root });
    const media = options.media ?? new SourceOnlyMediaResolver(root);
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

    // 1. auto 구역: 최상위 html 노드의 마커 두 줄을 지우고 사이를 div로 묶는다
    autoZones(tree, report, self?.collection ?? null);

    // 2. 위키링크 (텍스트 노드 안에서만 = 코드 밖)
    visit(tree, "text", (node: Text, idx, parent: Parent | undefined) => {
      if (!parent || idx === undefined || !node.value.includes("[[")) return;
      const parts = convertText(node.value);
      if (!parts) return;
      parent.children.splice(idx, 1, ...(parts as RootContent[]));
      return [SKIP, idx + parts.length];
    });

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
    visit(tree, "table", (node: Table, idx, parent: Parent | undefined) => {
      if (!parent || idx === undefined || (parent as unknown as HBlock).data?.hName === "div") return;
      const head = node.children[0]?.children.map((c) => mdText(c)).join(", ") ?? "";
      const wrap: HBlock = {
        type: "vpBlock",
        data: {
          hName: "div",
          hProperties: { className: node.children[0]?.children.length >= 4 ? ["table-wrap", "t-wide"] : ["table-wrap"], tabIndex: 0, role: "region", ariaLabel: `${head} 표` },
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
    });

    // ---- 내부 함수 ----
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
      return out;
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
        return inline(h("a", { href }, [alias ?? linkLabel(collection, entry.data, entry.id)]));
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
          if (!video) return fail("E2", "원본 영상이 없습니다");
          links.push({ kind: "clip", target, resolved: video.source });
          return inline(h("button", { type: "button", className: ["seek"], ...mediaAttr(video), dataT: String(sc.start) }, [alias ?? locationName(target)]));
        }
        const kind = rawKind(target);
        if (kind === "page-full") {
          if (embed) return fail("E1", "원문 전체 캡처는 임베드하지 않습니다");
          const m = media.resolveRaw(target);
          if (!m) return fail("E2", "원본이 없습니다");
          links.push({ kind: "page-full", target, resolved: m.source });
          return inline(h("button", { type: "button", className: ["imgref", "page-full"], ...mediaAttr(m) }, ["원문 전체 캡처"]));
        }
        if (kind === "image" || kind === "gif") {
          const m = media.resolveRaw(target);
          if (!m) return fail("E2", "원본이 없습니다");
          const loc = locationName(target);
          if (embed) {
            links.push({ kind: "raw-image-embed", target, resolved: m.source });
            const post = index.postByRawDir.get(target.split("/").slice(0, 3).join("/"));
            const alt = post ? `${loc}, ${String(post.data.short_title)}` : loc;
            return embedFigure(m, alt, loc);
          }
          links.push({ kind: "raw-image-ref", target, resolved: m.source });
          return inline(h("button", { type: "button", className: ["imgref"], ...mediaAttr(m) }, [alias ?? loc]));
        }
        if (RAW_TEXT_EXT.test(target) && !embed) {
          links.push({ kind: "raw-file", target, resolved: null });
          if (!existsSync(path.join(root, target))) return fail("E2", "원본이 없습니다");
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
          if (m?.id) return inline(h("button", { type: "button", className: ["imgref"], ...mediaAttr(m) }, [alias ?? fileName]));
          return { type: "text", value: alias ?? fileName };
        }
        if (embed) return fail("E1", "자료 파일은 임베드하지 않습니다");
        const pdf = /^references\/(?:.*\/)?([^/]+)\.pdf$/i.exec(target);
        if (pdf) {
          const page = anchor ? /^page=(\d+)$/.exec(anchor)?.[1] : null;
          if (anchor && !page) return fail("E1", "해석 실패: #page=N 형식");
          links.push({ kind: "reference-pdf", target, resolved: null });
          return inline(h("cite", { className: ["ref"] }, [page ? `${pdf[1]} p.${page}` : pdf[1]]));
        }
        links.push({ kind: "reference-file", target, resolved: null });
        return inline(h("cite", { className: ["ref"] }, [target.split("/").pop() ?? target]));
      }

      return fail("E1", "해석 실패: wiki/·raw/·references/로 시작하는 전체 경로가 아닙니다");
    }

    function mediaAttr(m: ResolvedMedia): Properties {
      // 7-7 전에는 미디어 id가 없어 원본 경로를 임시로 단다(<main> 암호화 영역 안, 7-7에서 id로 바뀜)
      return m.id ? { dataMedia: m.id } : { dataMediaSrc: m.source };
    }

    function embedFigure(m: ResolvedMedia, alt: string, caption: string): PhrasingContent {
      const pic = m.id ? picture(base, m, alt) : h("span", { className: ["frame", "r45", "is-pending"], role: "img", ariaLabel: alt, ...mediaAttr(m) });
      const node = inline(h("figure", { className: ["embed"] }, [pic, h("figcaption", {}, [caption])]));
      (node as unknown as { vpEmbed: boolean }).vpEmbed = true;
      return node;
    }
  };
}

/** 06 4.2 <picture>: AVIF 480·960·1600 + WebP 480·960, 만들어진 변형만 */
export function picture(base: string, m: ResolvedMedia, alt: string): ElementContent {
  const id = m.id!;
  const has = (v: string) => m.variants.includes(v);
  const avif = PHOTO_WIDTHS.avif.filter(has).map((w) => `${mediaUrl(base, id, w, "avif")} ${w}w`);
  const webp = PHOTO_WIDTHS.webp.filter(has).map((w) => `${mediaUrl(base, id, w, "webp")} ${w}w`);
  const fallback = has("960") ? "960" : (PHOTO_WIDTHS.webp.filter(has).pop() ?? "480");
  const img = h("img", {
    src: mediaUrl(base, id, fallback, "webp"),
    srcSet: webp.join(", ") || undefined,
    alt,
    width: m.width ?? undefined,
    height: m.height ?? undefined,
    loading: "lazy",
    decoding: "async",
  });
  return h("picture", { className: ["frame"] }, [...(avif.length ? [h("source", { type: "image/avif", srcSet: avif.join(", ") })] : []), img]);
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

function autoZones(tree: Root, report: (rule: IssueRule, msg: string) => void, collection: Collection | null) {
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
