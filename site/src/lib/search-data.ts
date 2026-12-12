// 검색 데이터 파일 (03 6.4 search.vpe, W15, 7-10). 빌드에서 한 번 만들고 data-files.ts가 /_data/search.vpe로 싣는다.
// 페이지 하나(/p/{h}/) = 문서 하나. 본문은 페이지와 같은 렌더러(render.ts, auto 구역 빼기)로 HTML을 만든 뒤 글자만 남긴다.
// 그래서 위키링크는 링크 글자로, references는 "자료명 p.N"으로, 임베드는 빠진 채 색인된다(03 4절 변환 규칙 그대로).
// 2-gram 게시 목록은 파일에 넣지 않고 브라우저가 문서 표에서 만든다(search-core.ts buildIndex, 7-10 구현 메모).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { SiteData } from "./site-data.ts";
import { FORMAT_SHORT, OUTPUT } from "./site-data.ts";
import { pageTitle } from "./names.ts";
import { routeKey } from "./routes.ts";
import { draftFiles } from "./page-text.ts";
import { splitFrontmatter, type IndexEntry } from "./wiki-index.ts";
import type { SearchData, SearchDoc } from "./search-core.ts";

type Render = (md: string, file: string) => Promise<{ html: string; headings: Array<{ depth: number; text: string }> }>;

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const BLOCK = /^(p|div|li|ul|ol|h[1-6]|tr|td|th|table|thead|tbody|blockquote|figure|figcaption|section|br|hr|dt|dd|dl|pre|aside|header|footer)$/i;

/**
 * 렌더한 HTML → 화면에 보이는 글자. 숨김 글자(.sr), 복사 단추, 각주 번호·되돌아가기, 그림·아이콘은 뺀다.
 * 블록 경계는 공백 하나, 인라인 태그는 글자를 붙인다("<strong>EG200</strong>은" → "EG200은")
 */
export function htmlToText(html: string): string {
  const s = html
    .replace(/<(script|style|svg|picture|video)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<button\b[^>]*class="[^"]*\bcopy\b[^"]*"[^>]*>[\s\S]*?<\/button>/gi, " ")
    .replace(/<span\b[^>]*class="sr"[^>]*>[\s\S]*?<\/span>/gi, "")
    .replace(/<h2\b[^>]*class="sr"[^>]*>[\s\S]*?<\/h2>/gi, " ")
    .replace(/<sup\b[^>]*>\s*<a\b[^>]*data-footnote-ref[^>]*>[\s\S]*?<\/a>\s*<\/sup>/gi, "")
    .replace(/<a\b[^>]*data-footnote-backref[^>]*>[\s\S]*?<\/a>/gi, "")
    .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (_, tag: string) => (BLOCK.test(tag) ? " " : ""))
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, g: string) =>
      g[0] === "#" ? String.fromCodePoint(g[1].toLowerCase() === "x" ? parseInt(g.slice(2), 16) : Number(g.slice(1))) : (ENT[g.toLowerCase()] ?? all),
    );
  return s.replace(/\s+/g, " ").trim().normalize("NFC");
}

/**
 * 출처 위치만 든 괄호("(본문 5문단)", "(캡션 3~8줄, 장면 8~9, 00:28~00:34)")를 뺀다. 찾을 말이 아니고 본문 평문의 약 3%(gzip 5KB)다.
 * 괄호 안에 위치 말·숫자 말고 다른 글이 있으면("(이미지 008에 코르크 마개를 빼는 손이 나온다)") 남긴다
 */
export const stripLocations = (s: string) =>
  s.replace(/\s?\((?=본문|캡션|장면|슬라이드|이미지|영상|자막)(?:본문|캡션|장면|슬라이드|이미지|영상|자막|문단|줄|[\d~,·:\s-])+\)/g, "");

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const join = (xs: Array<string | null | undefined>, sep = ", ") => [...new Set(xs.filter((x): x is string => !!x && !!x.trim()))].join(sep).normalize("NFC");
const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/** 페이지 101쪽 → 문서 표. 순서는 경로 표 순서(컬렉션 → id) */
export async function buildSearchData(sd: SiteData, render: Render): Promise<SearchData> {
  const { index } = sd;
  const docs: SearchDoc[] = [];
  const h = (e: IndexEntry) => index.routes.byKey.get(routeKey(e.collection, e.id))!;
  for (const e of index.entries) {
    const d = e.data;
    const { html, headings } = await render(e.body, e.file);
    let x = stripLocations(htmlToText(html));
    const h2 = join(
      headings.filter((x) => x.depth === 2 || x.depth === 3).map((x) => x.text),
      " / ",
    );
    const base = { id: e.id, h: h(e), h2, d: "" };
    switch (e.collection) {
      case "posts": {
        const p = sd.post.get(e.id)!;
        const who = sd.influencer.get(p.influencer);
        const prods = p.products.map((s) => sd.product.get(s)?.shortName ?? s);
        docs.push({
          ...base,
          k: "post",
          t: p.title,
          s: str(d.title) ?? "",
          n: join([str(d.dish), ...arr(d.tags), who?.name, who?.handles.blog, who?.handles.insta, ...prods, e.id]),
          x,
          m: join([who?.name, p.date, FORMAT_SHORT[p.format] ?? p.format]),
          d: p.date,
        });
        break;
      }
      case "influencers": {
        const inf = sd.influencer.get(e.id)!;
        const hd = [inf.handles.blog && `블로그 ${inf.handles.blog}`, inf.handles.insta && `인스타 ${inf.handles.insta}`];
        docs.push({
          ...base,
          k: "influencer",
          t: inf.name,
          // 핸들은 이름과 같은 무게(5)로: "lalajipbop"을 찾으면 그 사람 허브가 게시물(stem 일치 3)보다 앞선다
          s: join([inf.handles.blog, inf.handles.insta], " "),
          n: e.id,
          x,
          m: join([`게시물 ${inf.posts.length}건`, ...hd]),
          d: inf.posts[0]?.date ?? "",
        });
        break;
      }
      case "products": {
        const p = sd.product.get(e.id)!;
        docs.push({
          ...base,
          k: "product",
          t: p.fullName,
          s: p.shortName === p.fullName ? "" : p.shortName,
          n: join([...arr(d.aliases), str(d.brand), e.id, p.category, str(d.notion_tag)]),
          x,
          m: join([p.category, p.posts.length ? `게시물 ${p.posts.length}건` : "협찬 전"]),
        });
        break;
      }
      case "overviews":
        docs.push({
          ...base,
          k: "overview",
          t: pageTitle("overviews", d, e.id),
          s: "",
          n: e.id,
          x,
          m: join(["종합", Array.isArray(d.sources) ? `근거 게시물 ${d.sources.length}건` : null, str(d.updated_at) && `${d.updated_at} 갱신`]),
          d: String(d.updated_at ?? ""),
        });
        break;
      case "company":
        docs.push({
          ...base,
          k: "company",
          t: pageTitle("company", d, e.id),
          s: str(d.name) ?? "",
          n: e.id,
          x,
          m: join(["회사", str(d.updated_at) && `${d.updated_at} 갱신`]),
          d: String(d.updated_at ?? ""),
        });
        break;
      case "drafts": {
        // 초안 페이지의 캡션·출처 칸도 같은 페이지 글이다(01 5.13)
        const files = draftFiles(path.join(index.root, "outputs", e.id), (f) => (existsSync(f) ? readFileSync(f, "utf8") : null));
        if (files.sources != null) x += " " + stripLocations(htmlToText((await render(splitFrontmatter(files.sources).body, `outputs/${e.id}/sources.md`)).html));
        if (files.caption != null) x += " " + files.caption.replace(/\s+/g, " ").trim().normalize("NFC");
        const prods = arr(d.products).map((s) => sd.product.get(s)?.shortName ?? s);
        docs.push({
          ...base,
          k: "draft",
          t: pageTitle("drafts", d, e.id),
          s: "",
          n: join([OUTPUT[String(d.output)] ?? String(d.output), ...prods, e.id]),
          x,
          m: join(["초안", OUTPUT[String(d.output)] ?? String(d.output), String(d.created_at ?? "")]),
          d: String(d.created_at ?? ""),
        });
        break;
      }
    }
  }
  return { v: 1, norm: "nfc-fold-2gram", fields: ["t", "s", "n", "h2", "x"], docs };
}
