// Markdown 처리기 설정 한 곳. astro.config.mjs, 빌드 점검(check.mjs --pre), 단위 테스트가 같은 값을 쓴다.
// Astro 7 기본 처리기(Sätteri) 대신 unified()를 쓴다. remark 플러그인이 필요해서다(03 4절).
// smartypants: false는 필수. 켜면 곧은따옴표 "가 굽은따옴표로 바뀌어 인용이 원문과 달라진다(운영 규칙 11).
import { unified, type UnifiedProcessorOptions } from "@astrojs/markdown-remark";
import remarkGfm from "remark-gfm";
import { remarkVpWiki, type VpWikiOptions } from "./remark-vp-wiki.ts";

export function remarkRehypeOptions() {
  return {
    footnoteLabel: "각주",
    footnoteLabelTagName: "h2",
    footnoteLabelProperties: { className: ["sr"] },
    footnoteBackLabel: (referenceIndex: number, rereferenceIndex: number) =>
      // 같은 각주를 두 번 이상 부르면 보이는 글자가 "↩2"다. 이름에도 그 숫자를 앞쪽에 낱말로 둔다(2.5.3, 8-5)
      `본문 위치로 돌아가기${rereferenceIndex > 1 ? ` ${rereferenceIndex}` : ""} (각주 ${referenceIndex + 1})`,
  };
}

// GFM은 처리기 기본(gfm: true) 대신 플러그인으로 직접 붙인다. 기본값은 물결 하나(~)도 취소선으로 읽어
// "2~3개월 … 2~30%"처럼 범위 표기가 두 번 나오는 문단이 <del>로 바뀐다(빌드 점검 E6가 찾음, 2026-12-12).
// singleTilde: false면 ~~두 개~~만 취소선이다(Obsidian과 같음). micromark 확장은 붙는 순서와 관계없이 파싱 전에 등록된다.
export const GFM_OPTIONS = { singleTilde: false } as const;

export function processorOptions(wiki: VpWikiOptions = {}): UnifiedProcessorOptions {
  return {
    gfm: false,
    smartypants: false,
    remarkPlugins: [[remarkGfm, GFM_OPTIONS], [remarkVpWiki, wiki]],
    remarkRehype: remarkRehypeOptions(),
  };
}

/** astro.config.mjs의 markdown.processor */
export const vpMarkdownProcessor = (wiki: VpWikiOptions = {}) => unified(processorOptions(wiki));

/** Astro와 같은 파이프라인으로 렌더러를 만든다(점검·테스트용). 구문 강조는 위키에 코드가 거의 없어 끈다 */
export async function createVpRenderer(wiki: VpWikiOptions = {}) {
  return vpMarkdownProcessor(wiki).createRenderer({ syntaxHighlight: false });
}
