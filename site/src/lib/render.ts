// 페이지가 위키 본문을 HTML로 바꾸는 곳 (7-8). Astro render() 대신 같은 처리기(markdown.ts)를 직접 부른다.
// 이유: 게시물 요약 첫 문장을 머리로 옮기는 등 본문을 조금 고친 뒤 렌더해야 하고, 허브의 auto 구역은 렌더하지 않는다(01 5.6).
// 인용 복사 글자는 렌더에 넘긴 마크다운 글자의 위치에서 만든다(remark-vp-blocks.ts).
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createVpRenderer } from "./markdown.ts";
import { loadSiteIndex } from "./wiki-index.ts";
import { plainInlineCode } from "./page-text.ts";

export interface Heading {
  depth: number;
  slug: string;
  text: string;
}

type Renderer = Awaited<ReturnType<typeof createVpRenderer>>;
const renderers = new Map<string, Promise<Renderer>>();

function rendererFor(base: string) {
  let r = renderers.get(base);
  if (!r) {
    r = createVpRenderer({ base, index: loadSiteIndex(), dropAutoZone: true });
    renderers.set(base, r);
  }
  return r;
}

/** 위키 마크다운 → HTML. file은 레포 기준 경로(자기 자신이 어떤 컬렉션인지 정한다) */
export async function renderWiki(base: string, md: string, file: string): Promise<{ html: string; headings: Heading[] }> {
  const r = await rendererFor(base);
  const out = await r.render(md, { fileURL: pathToFileURL(path.join(loadSiteIndex().root, file)) });
  return { html: out.code, headings: (out.metadata.headings ?? []) as Heading[] };
}

/**
 * 한 줄 마크다운 → 문단 태그 없는 HTML. 머리 요약·빈칸 목록처럼 페이지 일부만 렌더하므로 어느 컬렉션 파일도 아닌 것으로 다룬다
 * (허브 auto 마커 검사, 게시물 위치 참조 단추를 붙이지 않는다). file은 오류 메시지용.
 * 인라인 코드는 보통 글자로 둔다(머리·요약 자리에 고정폭 상자를 두지 않는다, 7-8b)
 */
export async function renderInline(base: string, md: string, file: string): Promise<string> {
  const { html } = await renderWiki(base, md, `site/inline/${file.replace(/\//g, "__")}`);
  return plainInlineCode(html.trim().replace(/^<p>/, "").replace(/<\/p>$/, ""));
}
