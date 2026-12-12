// 위키 본문 블록의 화면 변환 (7-8). remark-vp-wiki.ts가 위키링크를 바꾼 뒤 부른다.
// - 인용 블록 → figure.quote: 위치 괄호를 figcaption으로 옮기고 "인용 복사" 단추(data-copy, 02 7.2 S8)를 붙인다.
//   복사 글자는 렌더된 글자가 아니라 마크다운 원문(vfile 위치)에서 만든다(02 7.1)
// - 게시물 본문의 위치 표기(이미지 007, 슬라이드 3, 장면 6, 00:25~00:31, 동영상 01 장면 4, 장면 6 t08.50) → 미디어 칸 단추(03 4절)
// - 이미지·슬라이드 참조 단추에 본문 앵커 id ref-{번호}-{n}(02 6.2)
// - "확인 필요:"로 시작하는 문단 → 메모 스타일(templates.md 1.2)
// - 종합 페이지 표: 원문(카피)·위치·게시물 열이 있으면 행 복사 단추, 8행 이상이면 표 도구 표시(01 5.10)
import type { Root, RootContent, PhrasingContent, Paragraph, Text, Blockquote, Parent, Table, TableCell, TableRow } from "mdast";
import type { ElementContent, Properties } from "hast";
import { visit, SKIP } from "unist-util-visit";
import { visitParents } from "unist-util-visit-parents";
import type { PostMedia, PostVideo } from "./post-media.ts";

const h = (tag: string, props: Properties = {}, children: (ElementContent | string)[] = []): ElementContent => ({
  type: "element",
  tagName: tag,
  properties: props,
  children: children.map((c) => (typeof c === "string" ? { type: "text", value: c } : c)),
});
const inline = (el: ElementContent): PhrasingContent =>
  ({ type: "vpEl", data: { hName: (el as { tagName: string }).tagName, hProperties: (el as { properties: Properties }).properties, hChildren: (el as { children: ElementContent[] }).children } }) as unknown as PhrasingContent;

const block = (tag: string, props: Properties, children: RootContent[]): RootContent =>
  ({ type: "vpBlock", data: { hName: tag, hProperties: props }, children }) as unknown as RootContent;

const COPY_ICON = () => h("span", { className: ["ic", "i-copy"], ariaHidden: "true" });

/** 인용 원문(마크다운)을 본문과 위치로 나눈다. 시안 renderQuote와 같은 규칙 */
export function splitQuote(text: string): { body: string; loc: string } {
  const m = /^([\s\S]*?["”])\s*\(([^()]*(?:\([^()]*\))?[^()]*)\)\s*$/.exec(text);
  return m ? { body: m[1], loc: m[2] } : { body: text, loc: "" };
}

/** 인용 블록의 원문: 각 줄의 "> "(목록 안이면 앞 공백 포함)를 떼고 줄바꿈으로 잇는다 */
export function quoteSource(src: string): string {
  return src
    .split("\n")
    .map((l) => l.replace(/^\s*>\s?/, ""))
    .join("\n")
    .trim();
}

/**
 * 복사 글자의 회사 자료 링크를 화면 표기로 바꾼다(05 구현 메모 7-8 결정, A3 예외 없음): 배포물에 references/ 경로를 남기지 않는다.
 * [[references/{자료}.pdf#page=N]] → "{자료} p.N", [[references/img/…/{파일}]] → "{파일}"(폴더 없이). 별칭(|…, 표 안 \|…)은 버린다(W9)
 */
export function plainRefs(text: string): string {
  return text.replace(/\[\[references\/([^\]|#\\]+)(?:#page=(\d+))?(?:\\?\|[^\]]*)?\]\]/g, (_, p: string, page?: string) => {
    const file = p.split("/").pop() ?? p;
    const pdf = /^(.*)\.pdf$/i.exec(file);
    if (pdf) return page ? `${pdf[1]} p.${page}` : pdf[1];
    return file;
  });
}

/** 02 7.2 인용 복사 글자. 게시물 페이지는 그 게시물 링크를 붙이고, 그 밖은 원문 그대로(회사 자료 링크만 화면 표기로) */
export function quoteCopyText(text: string, stem: string | null): string {
  if (!stem) return plainRefs(text);
  const { body, loc } = splitQuote(text);
  if (loc && /\[\[/.test(loc)) return plainRefs(text);
  return `${body.trim()} (${loc ? `${loc}, ` : ""}[[wiki/posts/${stem}]])`;
}

/** 종합 표의 행 복사 글자 */
export function rowCopyText(orig: string, loc: string, postCell: string): string | null {
  const stem = /\[\[wiki\/posts\/([^\]|\\#]+)/.exec(postCell)?.[1];
  if (!stem || !orig || orig === "-") return null;
  return plainRefs(`${orig} (${loc ? `${loc}, ` : ""}[[wiki/posts/${stem}]])`);
}

function sourceOf(file: { value?: unknown }, node: { position?: { start: { offset?: number }; end: { offset?: number } } }): string | null {
  const v = typeof file.value === "string" ? file.value : file.value != null ? String(file.value) : null;
  const s = node.position?.start.offset;
  const e = node.position?.end.offset;
  return v != null && s != null && e != null ? v.slice(s, e) : null;
}

/** 인용 블록 → figure.quote + figcaption(위치 + 복사). 따옴표로 시작하는 인용만(원문 인용 규칙 11) */
export function quoteFigures(tree: Root, file: { value?: unknown }, stem: string | null) {
  visit(tree, "blockquote", (node: Blockquote, idx, parent: Parent | undefined) => {
    if (!parent || idx === undefined) return;
    const src = sourceOf(file, node);
    if (src == null) return;
    const text = quoteSource(src);
    if (!/^["“]/.test(text)) return;
    // 마지막 문단 끝의 span.loc(wrapLocation이 만든 것)을 figcaption으로 옮긴다
    const last = node.children[node.children.length - 1];
    let locNode: PhrasingContent | null = null;
    if (last?.type === "paragraph") {
      const tail = last.children[last.children.length - 1] as unknown as { type: string; data?: { hProperties?: Properties } };
      if (tail?.type === "vpSpan") {
        locNode = last.children.pop()!;
        const before = last.children[last.children.length - 1];
        if (before?.type === "text") before.value = before.value.replace(/\s+$/, "");
      }
    }
    const copy = quoteCopyText(text, stem);
    // 아이콘 없이 흐린 글자(8-3 B4). 인용을 가리키거나 단추에 초점이 오면 링크 색
    const btn = inline(h("button", { type: "button", className: ["tbtn", "copy", "qcopy"], dataCopy: copy }, ["인용 복사"]));
    const cap = block("figcaption", {}, [...(locNode ? [locNode as unknown as RootContent] : []), btn as unknown as RootContent]);
    const fig = block("figure", { className: ["quote"] }, [node as unknown as RootContent, cap]);
    parent.children.splice(idx, 1, fig);
    return [SKIP, idx + 1];
  });
}

/** "확인 필요:"로 시작하는 문단에 메모 스타일 */
export function checkNotes(tree: Root) {
  visit(tree, "paragraph", (node: Paragraph) => {
    const first = node.children[0];
    if (first?.type === "text" && /^확인 필요[:：]/.test(first.value)) {
      const data = ((node as { data?: Record<string, unknown> }).data ??= {});
      data.hProperties = { className: ["check-note"] };
    }
  });
}

// ---- 게시물 위치 표기 ----

/** 초 → "mm:ss"(버림). post-view mmss와 같은 값 */
export const clock = (t: number) => {
  const x = Math.floor(t || 0);
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};

/** 위키 별칭·문장의 "장면 9 t36.85"(파일명 조각) → "장면 9, 00:36". 시각 범위가 이미 붙은 표기는 t만 뺀다(8-3 B7) */
export const sceneTimeLabel = (s: string) =>
  s.replace(/(장면 \d+) t(\d+(?:\.\d+)?)(,\s\d\d:\d\d)?/g, (_, sc: string, t: string, range?: string) => (range ? `${sc}${range}` : `${sc}, ${clock(Number(t))}`));

interface LocCtx {
  media: PostMedia;
}

const mmss = (a: string, b: string) => Number(a) * 60 + Number(b);
const SCENE_RE = String.raw`(?:(동영상 (\d+)|슬라이드 (\d+)) )?장면 (\d+)(?: t(\d+(?:\.\d+)?))?(?:, (\d\d):(\d\d)(?:\.\d+)?~(\d\d):(\d\d)(?:\.\d+)?)?`;
const TIME_RE = String.raw`(\d\d):(\d\d)~(\d\d):(\d\d)`;
const IMG_RE = String.raw`이미지 (\d{3})((?:\s?[~·,]\s?\d{3})*)`;
const SLIDE_RE = String.raw`슬라이드 (\d+)((?:\s?[~·,]\s?\d+)*)`;
const LOC_RE = new RegExp(`(?<![\\d:])(?:(${SCENE_RE})|(${TIME_RE})|(${IMG_RE})|(${SLIDE_RE}))`, "g");

/** 장면 표기가 가리키는 영상. 접두사가 없으면 게시물 본 영상(".") 또는 하나뿐인 영상 */
export function pickVideo(media: PostMedia, video: string | undefined, slide: string | undefined): PostVideo | null {
  if (video) return media.videos.find((v) => v.dir === `video-${video.padStart(2, "0")}`) ?? null;
  if (slide) return media.videos.find((v) => v.dir === `slide-${slide.padStart(2, "0")}`) ?? null;
  return media.videos.find((v) => v.dir === ".") ?? (media.videos.length === 1 ? media.videos[0] : null);
}

export interface LocPart {
  kind: "text" | "scene" | "image" | "slide";
  text: string;
  m?: string;
  t?: number;
  scene?: number;
  n?: string;
}

/** 글자 하나를 위치 표기 단추와 글자 조각으로 나눈다(순수 함수, 시험 대상) */
export function splitLocations(value: string, media: PostMedia): LocPart[] | null {
  const out: LocPart[] = [];
  let last = 0;
  let found = false;
  const push = (p: LocPart) => {
    out.push(p);
    found = found || p.kind !== "text";
  };
  for (const m of value.matchAll(LOC_RE)) {
    const at = m.index!;
    const parts: LocPart[] = [];
    if (m[1]) {
      // 장면
      const v = pickVideo(media, m[3], m[4]);
      const id = Number(m[5]);
      const sc = v?.scenes.find((s) => s.id === id);
      if (v && sc) {
        const t = m[6] ? Number(m[6]) : sc.start;
        // 화면 글자는 "장면 7, 00:09"(위키의 "장면 7 t09.60" 파일명 조각을 렌더에서만 바꿈, 8-3 B7)
        parts.push({ kind: "scene", text: sceneTimeLabel(m[1]), m: v.m, t, scene: id });
      }
    } else if (m[11]) {
      // 시각만
      const v = pickVideo(media, undefined, undefined);
      if (v) {
        const a = mmss(m[12], m[13]);
        const sc = v.scenes.find((s) => Math.floor(s.start) === a) ?? v.scenes.find((s) => a + 0.05 >= s.start && a + 0.05 < s.end);
        parts.push({ kind: "scene", text: m[11], m: v.m, t: sc && Math.floor(sc.start) === a ? sc.start : a, scene: sc?.id });
      }
    } else if (m[16]) {
      // 이미지 007~009
      const img = (n: string) => media.images.find((x) => x.n === n);
      const first = img(m[17]);
      if (first) {
        parts.push({ kind: "image", text: `이미지 ${m[17]}`, m: first.m, n: m[17] });
        for (const r of (m[18] ?? "").matchAll(/(\s?[~·,]\s?)(\d{3})/g)) {
          parts.push({ kind: "text", text: r[1] });
          const it = img(r[2]);
          parts.push(it ? { kind: "image", text: r[2], m: it.m, n: r[2] } : { kind: "text", text: r[2] });
        }
      }
    } else if (m[19]) {
      const sl = (n: string) => media.slides.find((x) => x.n === Number(n));
      const first = sl(m[20]);
      if (first) {
        parts.push({ kind: "slide", text: `슬라이드 ${m[20]}`, m: first.m, n: m[20] });
        for (const r of (m[21] ?? "").matchAll(/(\s?[~·,]\s?)(\d+)/g)) {
          parts.push({ kind: "text", text: r[1] });
          const it = sl(r[2]);
          parts.push(it ? { kind: "slide", text: r[2], m: it.m, n: r[2] } : { kind: "text", text: r[2] });
        }
      }
    }
    if (!parts.length) continue;
    if (at > last) push({ kind: "text", text: value.slice(last, at) });
    for (const p of parts) push(p);
    last = at + m[0].length;
  }
  if (!found) return null;
  if (last < value.length) out.push({ kind: "text", text: value.slice(last) });
  return out;
}

function partNode(p: LocPart): PhrasingContent {
  if (p.kind === "text") return { type: "text", value: p.text };
  if (p.kind === "scene") {
    const props: Properties = { type: "button", className: ["seek"], dataMedia: p.m, dataT: String(p.t) };
    if (p.scene != null) props.dataScene = String(p.scene);
    return inline(h("button", props, [p.text]));
  }
  const label = p.kind === "image" ? `이미지 ${p.n}` : `슬라이드 ${p.n}`;
  const props: Properties = { type: "button", className: ["imgref"], dataMedia: p.m };
  if (p.text !== label) props.ariaLabel = label;
  return inline(h("button", props, [p.text]));
}

/** 게시물 본문: 위치 표기를 미디어 칸 단추로 감싼다. 인용 본문·링크·제목 안은 건드리지 않는다 */
export function wrapPostLocations(tree: Root, ctx: LocCtx) {
  visitParents(tree, "text", (node: Text, ancestors) => {
    if (ancestors.some((a) => a.type === "link" || a.type === "heading" || a.type === "blockquote")) return;
    const parent = ancestors[ancestors.length - 1] as Parent;
    const parts = splitLocations(node.value, ctx.media);
    if (!parts) return;
    const idx = parent.children.indexOf(node as RootContent);
    const nodes = parts.map(partNode);
    parent.children.splice(idx, 1, ...(nodes as RootContent[]));
    return [SKIP, idx + nodes.length];
  });
}

/**
 * 위치 단추(button.seek·imgref) 바로 뒤의 닫는 괄호·문장부호를 단추와 함께 span.nb(줄바꿈 없음)로 묶는다.
 * 단추는 원자 인라인이라 뒤에 줄바꿈 기회가 생겨 ")."만 다음 줄로 떨어졌다(8-3 B8). 글자는 그대로다
 */
export function glueLocPunct(tree: Root) {
  const isLoc = (n: unknown) => {
    const d = (n as { type?: string; data?: { hName?: string; hProperties?: { className?: unknown } } }).data;
    const cls = d?.hProperties?.className;
    return (n as { type?: string }).type === "vpEl" && d?.hName === "button" && Array.isArray(cls) && (cls.includes("seek") || cls.includes("imgref"));
  };
  visit(tree, (node) => {
    const cls = (node as { data?: { hProperties?: { className?: unknown } } }).data?.hProperties?.className;
    if ((node.type as string) === "vpSpan" && Array.isArray(cls) && cls.includes("nb")) return SKIP;
    const kids = (node as Parent).children as PhrasingContent[] | undefined;
    if (!Array.isArray(kids)) return;
    for (let i = 0; i < kids.length; i++) {
      if (!isLoc(kids[i])) continue;
      const next = kids[i + 1];
      const m = next?.type === "text" ? /^[)\]」』〉》,.;:!?]+/.exec(next.value) : null;
      if (!m || next?.type !== "text") continue;
      const span = {
        type: "vpSpan",
        data: { hName: "span", hProperties: { className: ["nb"] } },
        children: [kids[i], { type: "text", value: m[0] }],
      } as unknown as PhrasingContent;
      next.value = next.value.slice(m[0].length);
      kids.splice(i, next.value ? 1 : 2, span);
    }
  });
}

/** 이미지·슬라이드 참조 단추에 본문 앵커 id(ref-{번호}-{n}). 칸의 "본문 {절}" 링크가 이 id로 온다 */
export function refIds(tree: Root, media: PostMedia) {
  const byId = new Map<string, string>();
  for (const im of media.images) byId.set(im.m, im.n);
  for (const s of media.slides) byId.set(s.m, String(s.n));
  const count = new Map<string, number>();
  visit(tree, (node) => {
    const d = (node as { type: string; data?: { hName?: string; hProperties?: Properties } }).data;
    if ((node as { type: string }).type !== "vpEl" || d?.hName !== "button") return;
    const cls = d.hProperties?.className as string[] | undefined;
    const m = d.hProperties?.dataMedia as string | undefined;
    if (!cls?.includes("imgref") || !m || !byId.has(m)) return;
    const n = byId.get(m)!;
    const k = (count.get(n) ?? 0) + 1;
    count.set(n, k);
    d.hProperties!.id = `ref-${n}-${k}`;
  });
}

// ---- 종합 표 ----

function cellText(c: TableCell): string {
  return c.children.map((x) => ("value" in x ? String(x.value) : "")).join("");
}

/** 종합 표: 행 복사 열(원문·카피 + 위치 + 게시물)과 표 도구 표시(8행 이상) */
export function overviewTables(tree: Root, file: { value?: unknown }) {
  visit(tree, "table", (node: Table) => {
    const [head, ...rows] = node.children as TableRow[];
    if (!head) return;
    const names = head.children.map((c) => cellText(c).trim());
    const oi = names.findIndex((n) => n === "원문" || n === "카피");
    const li = names.indexOf("위치");
    const pi = names.indexOf("게시물");
    const data = ((node as { data?: Record<string, unknown> }).data ??= {});
    const props: Properties = {};
    if (rows.length >= 8) props.dataTools = "";
    if (oi >= 0 && li >= 0 && pi >= 0) {
      props.dataRowcopy = "";
      head.children.push({ type: "tableCell", children: [inline(h("span", { className: ["sr"] }, ["복사"]))] } as TableCell);
      for (const r of rows) {
        const src = (i: number) => (r.children[i] ? (sourceOf(file, r.children[i]) ?? "").replace(/^\s*\|/, "").replace(/\|\s*$/, "").trim() : "");
        const copy = rowCopyText(src(oi), src(li), src(pi));
        const cell: TableCell = { type: "tableCell", children: [] };
        if (copy) cell.children.push(inline(h("button", { type: "button", className: ["rowcopy", "copy"], dataCopy: copy, ariaLabel: `${cellText(r.children[oi] as TableCell).slice(0, 24)} 행 복사` }, [COPY_ICON(), h("span", { className: ["lbl"] }, ["복사"])])));
        r.children.push(cell);
      }
      if (node.align) node.align.push(null);
    }
    if (Object.keys(props).length) data.hProperties = props;
  });
}
