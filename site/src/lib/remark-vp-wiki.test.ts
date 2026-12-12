// 위키 문법 변환기 시험 (03 4절 표의 행마다, 11절 "변환기 표 각 행"). Astro와 같은 처리기(createVpRenderer)로 돌린다.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { createVpRenderer } from "./markdown.ts";
import { type ResolvedMedia, type MediaResolver, SourceOnlyMediaResolver } from "./media.ts";
import { type WikiIssue, locationName, splitTarget } from "./remark-vp-wiki.ts";
import { sceneTimeLabel } from "./remark-vp-blocks.ts";
import { pathHash } from "./routes.ts";
import { type IndexEntry, type SiteIndex, indexFromEntries } from "./wiki-index.ts";

const SALT = "00112233445566778899aabbccddeeff";
const BASE = "/contents-wiki/";
const REEL = "20260306-insta-lalajipbop-DVi-5NAEtK2";
const BLOG = "20251226-blog-byobyoblog-224122689518";
const H = (key: string) => {
  const [c, ...rest] = key.split("/");
  return pathHash(SALT, c as never, rest.join("/"));
};

let root: string;
let index: SiteIndex;

const entry = (collection: IndexEntry["collection"], id: string, data: Record<string, unknown>, body = ""): IndexEntry => ({
  collection,
  id,
  file: collection === "drafts" ? `outputs/${id}/draft.md` : `wiki/${collection}/${id}.md`,
  data,
  body,
});

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "vp-wiki-"));
  const put = (rel: string, content = "x") => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), content);
  };
  const reel = `raw/insta/${REEL}`;
  put(`${reel}/images/01.jpg`);
  put(`${reel}/cover.jpg`);
  put(`${reel}/keyframes/scene-06.jpg`);
  put(`${reel}/keyframes/scene-06-t08.50.jpg`);
  put(`${reel}/video.mp4`);
  put(`${reel}/source/gallery-dl.json`, "{}");
  put(`${reel}/scenes.json`, JSON.stringify([{ id: 8, start: 29.5, end: 34.2 }]));
  const blog = `raw/blog/${BLOG}`;
  put(`${blog}/images/007.jpg`);
  put(`${blog}/images/012.gif`);
  put(`${blog}/page-full.png`);
  put(`${blog}/video-01/video.mp4`);
  put(`${blog}/video-01/thumbnail.jpg`);
  put(`${blog}/video-01/scenes.json`, JSON.stringify([{ id: 15, start: 52.25, end: 57 }]));
  index = indexFromEntries(
    [
      entry("posts", REEL, { short_title: "토마토 샐러드", raw: `${reel}/`, platform: "insta" }, "## 요약\n\n본문"),
      entry("posts", BLOG, { short_title: "브루스케타와 해물 오일파스타", raw: `${blog}/`, platform: "blog" }, "## 요약\n\n## 레시피\n\n### 과카몰리 브루스케타\n"),
      entry("influencers", "lalajipbop", { display_name: "라라 집밥", slug: "lalajipbop" }),
      entry("influencers", "byobyoblog", { display_name: null, slug: "byobyoblog" }),
      entry("products", "vassilakis-eg200", { slug: "vassilakis-eg200", brand: "Vassilakis", name: "EG200", category: "엑스트라버진 올리브오일" }),
      entry("products", "trofico-4drops", { slug: "trofico-4drops", brand: "Trofico (4Drops)", name: "4DROPS", category: "엑스트라버진 올리브오일" }),
      entry("products", "castelli-iotti-dark", { slug: "castelli-iotti-dark", brand: "Castelli Iotti", name: "Dark", category: "발사믹 식초" }),
      entry("overviews", "recipes", { title: "레시피 모음" }),
      entry("company", "vanaplace", { name: "VANAPLACE (바나플레이스)", slug: "vanaplace" }),
      entry("drafts", "20261211-carousel-vassilakis-eg200-mg200", { topic: "샐러드엔 EG200" }),
    ],
    SALT,
    root,
  );
});

async function render(md: string, opts: { file?: string; media?: MediaResolver } = {}) {
  const issues: WikiIssue[] = [];
  const file = opts.file ?? "wiki/overviews/recipes.md";
  const r = await createVpRenderer({ base: BASE, index, media: opts.media ?? new SourceOnlyMediaResolver(root), onIssue: (i) => issues.push(i) });
  const out = await r.render(md, { fileURL: pathToFileURL(path.join(root, file)) });
  return { html: out.code, issues };
}
const rules = (issues: WikiIssue[]) => issues.map((i) => i.rule);

describe("위키 페이지 링크", () => {
  it("게시물: 별칭 없으면 short_title, 주소는 /p/{h}/", async () => {
    const { html, issues } = await render(`보기 [[wiki/posts/${REEL}]] 끝`);
    expect(issues).toEqual([]);
    expect(html).toContain(`<a href="${BASE}p/${H(`posts/${REEL}`)}/">토마토 샐러드</a>`);
    expect(html).not.toContain(REEL); // stem은 주소에 나오지 않는다
  });

  it("별칭이 있으면 별칭", async () => {
    const { html } = await render(`[[wiki/posts/${REEL}|릴스 한 편]]`);
    expect(html).toContain(`>릴스 한 편</a>`);
  });

  it("표 안 \\| 별칭: 칸을 가르지 않고 별칭으로 읽는다", async () => {
    const md = `| 게시물 | 제품 |\n|---|---|\n| [[wiki/posts/${REEL}\\|260306 lalajipbop]] | [[wiki/products/vassilakis-eg200\\|EG200]] |\n`;
    const { html, issues } = await render(md);
    expect(issues).toEqual([]);
    expect(html.match(/<td>/g)).toHaveLength(2);
    // 별칭이 stem 조각("260306 lalajipbop")이면 화면에는 short_title(8-3 AI 티 2)
    expect(html).toContain(`<a href="${BASE}p/${H(`posts/${REEL}`)}/">토마토 샐러드</a>`);
    expect(html).not.toContain("260306 lalajipbop");
    expect(html).toContain(`<a href="${BASE}p/${H("products/vassilakis-eg200")}/">EG200</a>`);
    // 표는 가로 스크롤 영역으로 감싼다(375에서 가로 스크롤 없음). 4열 미만이라 t-wide 아님
    expect(html).toMatch(/<div class="table-wrap" tabindex="0" role="region" aria-label="게시물, 제품 표"><table>/);
  });

  it("4열 이상 표의 영역 이름은 바로 위 절 제목, 절 제목이 없으면 앞 두 열 + 열 수(8-4)", async () => {
    const t = "| 요리 | 분류 | 제품 | 난이도 | 원문 |\n|---|---|---|---|---|\n| 가 | 나 | 다 | 라 | 마 |";
    const a = await render(`## 레시피 표\n\n${t}`);
    expect(a.html).toContain('aria-label="레시피 표"');
    const b = await render(`## 레시피 목록\n\n${t}`);
    expect(b.html).toContain('aria-label="레시피 목록 표"');
    const c = await render(t);
    expect(c.html).toContain('aria-label="요리, 분류 등 5열 표"');
  });

  it("같은 이름의 표 영역이 겹치면 바로 위 절 제목을 앞에 붙이고, 그래도 겹치면 순번(8-5)", async () => {
    const t = "| 재료 | 분량 | 비고 |\n|---|---|---|\n| 가 | 나 | 다 |";
    const { html } = await render(`### 샐러드\n\n${t}\n\n### 파스타\n\n${t}\n\n${t}`);
    const names = [...html.matchAll(/role="region" aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual(["샐러드, 재료, 분량, 비고 표", "파스타, 재료, 분량, 비고 표", "파스타, 재료, 분량, 비고 표 2"]);
    const one = await render(`### 샐러드\n\n${t}`);
    expect(one.html).toContain('aria-label="재료, 분량, 비고 표"');
  });

  it("인용 안 외부 링크: 화면 읽기 글자 '새 창' 대신 공용 설명 #vp-newtab(8-5)", async () => {
    const { html } = await render('> "원문 https://example.com 참고" (문단 3)\n\n[밖](https://example.org)');
    const quote = /<blockquote>[\s\S]*?<\/blockquote>/.exec(html)![0];
    expect(quote).toContain('aria-describedby="vp-newtab"');
    expect(quote).not.toContain("새 창");
    expect(html.replace(quote, "")).toContain('<span class="sr">새 창</span>');
  });

  it("표의 유형 열: content_type 값은 한글 유형 이름, 다른 열·다른 글자는 그대로(8-3)", async () => {
    const md = `| 게시물 | 유형 | 메모 |\n|---|---|---|\n| [[wiki/posts/${REEL}\\|짧은 별칭]] | review | review |\n| x | 기타 설명 | - |\n`;
    const { html, issues } = await render(md);
    expect(issues).toEqual([]);
    expect(html).toContain(">짧은 별칭</a>");
    expect(html).toContain("<td>후기</td>");
    expect(html).toContain("<td>review</td>");
    expect(html).toContain("<td>기타 설명</td>");
  });

  it("표 숫자 열: 값이 모두 숫자면 머리·칸에 num(8-3 C7)", async () => {
    const { html } = await render(`| 순위 | 이름 | 좋아요 |\n|---|---|---|\n| 1 | 가 | 38 |\n| 2 | 나 | - |\n| 3 | 다 | 1,204 |\n`);
    expect(html.match(/<t[hd] class="num">/g)).toHaveLength(8);
    expect(html).toContain("<td>가</td>");
  });

  it("인플루언서: display_name, null이면 slug", async () => {
    const { html } = await render("[[wiki/influencers/lalajipbop]] [[wiki/influencers/byobyoblog]]");
    expect(html).toContain(">라라 집밥</a>");
    expect(html).toContain(">byobyoblog</a>");
  });

  it("제품: 올리브오일은 name, 발사믹은 brand + name, 괄호 브랜드는 뺀다", async () => {
    const { html } = await render("[[wiki/products/vassilakis-eg200]] [[wiki/products/castelli-iotti-dark]] [[wiki/products/trofico-4drops]]");
    expect(html).toContain(">EG200</a>");
    expect(html).toContain(">Castelli Iotti Dark</a>");
    expect(html).toContain(">4DROPS</a>");
  });

  it("종합·회사: title·name", async () => {
    const { html } = await render("[[wiki/overviews/recipes]] [[wiki/company/vanaplace]]");
    expect(html).toContain(">레시피 모음</a>");
    expect(html).toContain(">VANAPLACE (바나플레이스)</a>");
  });

  it("#헤딩: 대상에 있으면 github-slugger 앵커", async () => {
    const { html, issues } = await render(`[[wiki/posts/${BLOG}#과카몰리 브루스케타|브루스케타 만들기]]`);
    expect(issues).toEqual([]);
    expect(html).toContain(`href="${BASE}p/${H(`posts/${BLOG}`)}/#과카몰리-브루스케타"`);
  });

  it("#헤딩이 대상에 없으면 E1", async () => {
    const { issues } = await render(`[[wiki/posts/${BLOG}#없는 절]]`);
    expect(rules(issues)).toEqual(["E1"]);
  });

  it("대상 페이지가 없으면 E1", async () => {
    const { html, issues } = await render("[[wiki/posts/20990101-blog-nobody-1]] [[wiki/products/nope|노프]]");
    expect(rules(issues)).toEqual(["E1", "E1"]);
    expect(html).not.toContain("<a");
  });

  it("onIssue가 없으면 첫 해석 실패에서 렌더가 실패한다(빌드 중단)", async () => {
    const r = await createVpRenderer({ base: BASE, index, media: new SourceOnlyMediaResolver(root) });
    await expect(r.render("[[wiki/posts/없음]]", { fileURL: pathToFileURL(path.join(root, "wiki/overviews/recipes.md")) })).rejects.toThrow(/E1/);
  });

  it("경로가 전체 경로가 아니면 E1", async () => {
    const { issues } = await render("[[recipes]] [[wiki/unknown/x]]");
    expect(rules(issues)).toEqual(["E1", "E1"]);
  });
});

describe("raw 미디어", () => {
  it("임베드: 사진 격자 figure, 캡션은 위치 이름, 대체 텍스트는 위치 + 게시물 short_title", async () => {
    const { html, issues } = await render(`![[raw/blog/${BLOG}/images/007.jpg]]\n![[raw/insta/${REEL}/keyframes/scene-06.jpg]]`);
    expect(issues).toEqual([]);
    expect(html).toContain('<ul class="embeds">');
    expect(html.match(/<figure class="embed">/g)).toHaveLength(2);
    expect(html).toContain("<figcaption>이미지 007</figcaption>");
    expect(html).toContain("<figcaption>장면 6</figcaption>");
    expect(html).toContain('aria-label="이미지 007, 브루스케타와 해물 오일파스타"');
  });

  it("임베드 원본이 없으면 E2", async () => {
    const { issues } = await render(`![[raw/blog/${BLOG}/images/099.jpg]]`);
    expect(rules(issues)).toEqual(["E2"]);
  });

  it("파생본이 있으면 <picture>: AVIF 480·960·1600 + WebP 480·960, 크기 속성", async () => {
    const media: MediaResolver = {
      resolveRaw: (p): ResolvedMedia => ({ kind: "image", source: p, id: "0123456789abcdef0123", width: 960, height: 1200, variants: ["480", "960", "1600"] }),
      resolveProductPhoto: () => null,
    };
    const { html } = await render(`![[raw/blog/${BLOG}/images/007.jpg]]`, { media });
    expect(html).toContain(`<source type="image/avif" srcset="${BASE}m/0123456789abcdef0123-480.avif 480w, ${BASE}m/0123456789abcdef0123-960.avif 960w, ${BASE}m/0123456789abcdef0123-1600.avif 1600w" sizes=`);
    expect(html).toContain(`src="${BASE}m/0123456789abcdef0123-960.webp"`);
    expect(html).toContain('width="960" height="1200" loading="lazy" decoding="async"');
    expect(html).not.toContain("raw/blog"); // 원본 경로는 나오지 않는다
  });

  it("링크(임베드 아님): 미디어 칸 버튼, 글자는 별칭 또는 위치 이름", async () => {
    const { html } = await render(`[[raw/blog/${BLOG}/images/007.jpg]], [[raw/insta/${REEL}/images/01.jpg\\|첫 장]], [[raw/insta/${REEL}/cover.jpg]]`);
    expect(html).toContain('class="imgref"');
    expect(html).toContain(">이미지 007</button>");
    expect(html).toContain(">첫 장</button>");
    expect(html).toContain(">표지</button>");
  });

  it("자막 프레임 별칭의 't36.85'는 화면에서 'mm:ss'(8-3 B7), 위치 단추 뒤 닫는 부호는 span.nb로 묶는다(8-3 B8)", async () => {
    const { html } = await render(`가([[raw/insta/${REEL}/keyframes/scene-06-t08.50.jpg\\|장면 6 t08.50]]). 나 [[raw/insta/${REEL}/keyframes/scene-06-t08.50.jpg]]`);
    expect(html).toContain('<span class="nb"><button type="button" class="imgref"');
    expect(html).toContain(">장면 6, 00:08</button>).</span>");
    expect(html).not.toContain("t08.50<");
  });

  it("클립: scenes.json 시작 초로 가는 버튼, 클립 파일은 싣지 않는다", async () => {
    const { html, issues } = await render(
      `[[raw/insta/${REEL}/clips/scene-08.mp4\\|클립 8]] [[raw/blog/${BLOG}/video-01/clips/scene-15.mp4\\|동영상 01 클립 15]]`,
    );
    expect(issues).toEqual([]);
    expect(html).toContain('class="seek" data-media-src="raw/insta/' + REEL + '/video.mp4" data-t="29.5">클립 8</button>');
    expect(html).toContain('data-t="52.25">동영상 01 클립 15</button>');
  });

  it("클립 장면이 scenes.json에 없으면 E2", async () => {
    const { issues } = await render(`[[raw/insta/${REEL}/clips/scene-99.mp4|클립 99]]`);
    expect(rules(issues)).toEqual(["E2"]);
  });

  it("원문 전체 캡처: 단추 글자 고정", async () => {
    const { html } = await render(`[[raw/blog/${BLOG}/page-full.png]] 상단`);
    expect(html).toContain(">원문 전체 캡처</button>");
  });

  it("미디어가 아닌 raw 파일: 링크 없는 고정폭 경로", async () => {
    const { html, issues } = await render(`[[raw/insta/${REEL}/source/gallery-dl.json]]`);
    expect(issues).toEqual([]);
    expect(html).toContain(`<code class="path">raw/insta/${REEL}/source/gallery-dl.json</code>`);
  });

  it("다루지 않는 raw 확장자는 E1", async () => {
    const { issues } = await render(`[[raw/insta/${REEL}/contact-sheet.pdf]]`);
    expect(rules(issues)).toEqual(["E1"]);
  });

  it("위치 이름 규칙", () => {
    expect(locationName(`raw/blog/${BLOG}/images/007.jpg`)).toBe("이미지 007");
    expect(locationName(`raw/insta/${REEL}/images/03.jpg`)).toBe("슬라이드 3");
    expect(locationName(`raw/insta/${REEL}/keyframes/scene-06-t08.50.jpg`)).toBe("장면 6, 00:08");
    expect(sceneTimeLabel("장면 7 t09.60에")).toBe("장면 7, 00:09에");
    expect(sceneTimeLabel("장면 16 t58.22")).toBe("장면 16, 00:58");
    expect(sceneTimeLabel("장면 3 t12.5, 00:12~00:15")).toBe("장면 3, 00:12~00:15");
    expect(locationName(`raw/blog/${BLOG}/video-01/keyframes/scene-04.jpg`)).toBe("동영상 01 장면 4");
    expect(locationName(`raw/insta/${REEL}/slide-18/keyframes/scene-01.jpg`)).toBe("슬라이드 18 장면 1");
    expect(locationName(`raw/blog/${BLOG}/video-01/thumbnail.jpg`)).toBe("동영상 01 표지");
  });
});

describe("references (W8, W9)", () => {
  it("PDF는 링크 없이 '자료명 p.N', 별칭은 쓰지 않는다", async () => {
    const { html, issues } = await render("근거 [[references/바실라키스 소개서.pdf#page=7|소개서 p7]], [[references/VANAPLACE Introduction.pdf]]");
    expect(issues).toEqual([]);
    expect(html).toContain('<cite class="ref">바실라키스 소개서 p.7</cite>');
    expect(html).toContain('<cite class="ref">VANAPLACE Introduction</cite>');
    expect(html).not.toMatch(/href="[^"]*references/);
    expect(html).not.toContain("소개서 p7");
  });

  it("같은 자료의 이어진 쪽은 한 cite로 합치고, 출처만 든 괄호는 span.srcs로 감싼다(7-8b, 표시만)", async () => {
    const md = "사업 ([[references/VANAPLACE Introduction.pdf#page=1]], [[references/VANAPLACE Introduction.pdf#page=3]], [[references/VANAPLACE Introduction.pdf#page=10]]) 끝";
    const { html, issues } = await render(md);
    expect(issues).toEqual([]);
    expect(html).toContain('사업 <span class="srcs">(<cite class="ref">VANAPLACE Introduction p.1, 3, 10</cite>)</span> 끝');
  });

  it("다른 자료가 끼면 거기서 끊고 원문 순서를 지킨다", async () => {
    const md = "([[references/A.pdf#page=5]], [[references/B.pdf#page=9]], [[references/B.pdf#page=7]], [[references/A.pdf#page=6]])";
    const { html } = await render(md);
    expect(html).toContain('<span class="srcs">(<cite class="ref">A p.5</cite>, <cite class="ref">B p.9, 7</cite>, <cite class="ref">A p.6</cite>)</span>');
  });

  it("출처 말고 다른 글이 섞인 괄호는 감싸지 않는다. 인용 위치 괄호(span.loc)도 그대로", async () => {
    const { html } = await render("가 ([[references/A.pdf#page=1]] 참고)");
    expect(html).not.toContain("srcs");
    const q = await render('> "원문" ([[references/A.pdf#page=1]], [[references/A.pdf#page=2]])');
    expect(q.html).toContain('<cite class="ref">A p.1, 2</cite>');
    expect(q.html).not.toContain("srcs");
  });

  it("허브의 게시물 링크가 6개를 넘게 이어지면 문단 뒤 <details>로 접는다(8-3 A1). 6개 이하·허브 밖은 그대로", async () => {
    const L = (n: number) => Array.from({ length: n }, (_, i) => `[[wiki/posts/${i % 2 ? REEL : BLOG}]]`).join(", ");
    const auto = "\n\n<!-- auto:start -->\n<!-- auto:end -->\n";
    const file = "wiki/products/trofico-4drops.md";
    const a = await render(`- **부드럽다** (7건): ${L(7)}\n  > "원문" (본문 1문단)${auto}`, { file });
    expect(a.issues).toEqual([]);
    expect(a.html).toMatch(/<strong>부드럽다<\/strong> \(7건\)\n?<details class="more-posts"><summary>게시물 7건<span class="ic i-down" aria-hidden="true"><\/span><\/summary><p><a /);
    expect(a.html.match(/<a href=/g)).toHaveLength(7);
    const b = await render(`- 여과 7건(${L(7)}). 질소 0건${auto}`, { file });
    expect(b.html).toContain("여과 7건. 질소 0건");
    expect(b.html).toContain("<summary>게시물 7건<span");
    const e = await render(`- 유기농 → 7건 → ${L(7)} → 자료에 없다${auto}`, { file });
    expect(e.html).toContain("유기농 → 7건 → 자료에 없다");
    const c = await render(`- 여과 6건(${L(6)})${auto}`, { file });
    expect(c.html).not.toContain("details");
    const d = await render(`- 여과 7건(${L(7)})`);
    expect(d.html).not.toContain("details");
  });

  it("한 목록에서 한 항목이라도 접히면 그 목록의 ':'·괄호 꼴 링크 줄은 모두 접는다(8-3 N4). 문장 속 링크는 그대로", async () => {
    const L = (n: number) => Array.from({ length: n }, (_, i) => `[[wiki/posts/${i % 2 ? REEL : BLOG}]]`).join(", ");
    const auto = "\n\n<!-- auto:start -->\n<!-- auto:end -->\n";
    const file = "wiki/products/trofico-4drops.md";
    const a = await render(`- **가** (7건): ${L(7)}\n- **나** (2건): ${L(2)}\n- 다는 [[wiki/posts/${BLOG}]]에서 본다${auto}`, { file });
    expect(a.issues).toEqual([]);
    expect(a.html.match(/<details class="more-posts">/g)).toHaveLength(2);
    expect(a.html).toContain("<summary>게시물 2건<span");
    expect(a.html).toMatch(/다는 <a [^>]+>브루스케타와 해물 오일파스타<\/a>에서 본다/);
    const b = await render(`- **가** (6건): ${L(6)}\n- **나** (2건): ${L(2)}${auto}`, { file });
    expect(b.html).not.toContain("details");
  });

  it("제품 '인플루언서가 강조한 포인트': 포인트마다 한 행(주장 + 건수), 펼치면 인용과 게시물 링크. 첫 행만 열림, 메모 목록은 행 밖(8-3 AI 티 1)", async () => {
    const L = (n: number) => Array.from({ length: n }, (_, i) => `[[wiki/posts/${i % 2 ? REEL : BLOG}]]`).join(", ");
    const auto = "\n\n<!-- auto:start -->\n<!-- auto:end -->\n";
    const md = `## 인플루언서가 강조한 포인트\n\n집계 기준.\n\n- **부드럽다** (7건, 그중 2건 세트 공통): ${L(7)}\n  > "원문 하나" (본문 1문단)\n  - 건강 효능 표현\n- **향** (2건): ${L(2)}\n  > "원문 둘" (본문 2문단)\n- 그 밖에 (1건씩): **맛** ([[wiki/posts/${BLOG}]])\n\n## 다음${auto}`;
    const { html, issues } = await render(md, { file: "wiki/products/trofico-4drops.md" });
    expect(issues).toEqual([]);
    expect(html).toContain('<ul class="pt-list">');
    expect(html.match(/<details class="pt-row"/g)).toHaveLength(2);
    expect(html.match(/<details class="pt-row" open>/g)).toHaveLength(1);
    expect(html).toContain('<span class="pt-claim"><strong>부드럽다</strong></span><span class="pt-n">7건, 그중 2건 세트 공통</span>');
    expect(html).not.toContain("more-posts");
    expect(html).toContain("원문 하나");
    expect(html).toContain("원문 둘");
    expect(html).toMatch(/<\/details>\s*<ul>\s*<li>건강 효능 표현<\/li>/);
    expect(html).toContain("그 밖에 (1건씩): <strong>맛</strong>");
    expect(html.match(/<a href=/g)).toHaveLength(7 + 2 + 1 + 0);
  });

  it("인플루언서 허브는 게시물 링크만 든 출처 괄호를 span.srcs로 감싼다(8-3 A1)", async () => {
    const auto = "\n\n<!-- auto:start -->\n<!-- auto:end -->\n";
    const { html } = await render(`- 강점: 탑뷰 ([[wiki/posts/${BLOG}]], [[wiki/posts/${REEL}]]). 끝${auto}`, { file: "wiki/influencers/lalajipbop.md" });
    expect(html).toMatch(/탑뷰 <span class="srcs">\(<a [^>]+>브루스케타와 해물 오일파스타<\/a>, <a [^>]+>토마토 샐러드<\/a>\)<\/span>\. 끝/);
    const o = await render(`가 ([[wiki/posts/${BLOG}]])`);
    expect(o.html).not.toContain("srcs");
  });

  it("#page 형식이 틀리면 E1", async () => {
    const { issues } = await render("[[references/자료.pdf#p7]]");
    expect(rules(issues)).toEqual(["E1"]);
  });

  it("제품 사진 링크(임베드 아님): 축소본이 없으면 파일명 글자", async () => {
    const { html } = await render("([[references/img/Castelli Iotti/detail_01.jpg]])");
    expect(html).toContain("(detail_01.jpg)");
    expect(html).not.toContain("<a");
  });

  it("제품 페이지: 출처 괄호 안 사진 파일 이름은 '사진 N' 번호 링크, 쪽 끝 '출처 사진' 목록(8-3 B10). 다른 쪽은 파일 이름 그대로", async () => {
    const md = "가 ([[references/img/Trofico/05_상세.jpg]]). 나 ([[references/img/Trofico/02_상세.jpg]], [[references/img/Trofico/05_상세.jpg]]). 다 [[references/img/Trofico/07_상세.jpg\\|상세 7]]\n\n<!-- auto:start -->\n<!-- auto:end -->";
    const { html, issues } = await render(md, { file: "wiki/products/trofico-4drops.md" });
    expect(issues).toEqual([]);
    expect(html).toContain('<a href="#src-photo-1" class="srcn" title="05_상세.jpg">사진 1</a>');
    expect(html).toContain('<a href="#src-photo-2" class="srcn" title="02_상세.jpg">사진 2</a>, <a href="#src-photo-1"');
    expect(html).toContain("상세 7");
    expect(html).toMatch(/<section class="src-photos"><h2[^>]*>출처 사진<\/h2>\s*<ol>\s*<li id="src-photo-1">(<p>)?05_상세.jpg/);
    const other = await render("가 ([[references/img/Trofico/05_상세.jpg]])");
    expect(other.html).toContain("(05_상세.jpg)");
  });

  it("제품 페이지: 인용 위치 괄호 안 사진 파일 이름도 '사진 N', 인용 복사 글자는 원문 파일 이름(8-4 N5)", async () => {
    const md = '가 ([[references/img/Trofico/05_상세.jpg]]).\n\n> "맛을 설계합니다." ([[references/img/Trofico/01_상세.jpg]])\n\n<!-- auto:start -->\n<!-- auto:end -->';
    const { html, issues } = await render(md, { file: "wiki/products/trofico-4drops.md" });
    expect(issues).toEqual([]);
    expect(html).toMatch(/<span class="loc">\(<a href="#src-photo-2" class="srcn" title="01_상세.jpg">사진 2<\/a>\)<\/span>/);
    expect(html).toContain('data-copy="&#x22;맛을 설계합니다.&#x22; (01_상세.jpg)"');
    expect(html).toContain('<li id="src-photo-2">01_상세.jpg</li>');
  });

  it("제품 사진 임베드: 대응 표가 생기기 전(7-7)에는 자리표시, 대체 텍스트는 제품 이름", async () => {
    const { html, issues } = await render("![[references/img/Vassilakis/EG200_항공샷.jpg]]\n\n<!-- auto:start -->\n<!-- auto:end -->", {
      file: "wiki/products/vassilakis-eg200.md",
    });
    expect(issues).toEqual([]);
    expect(html).toContain('aria-label="EG200 제품 사진"');
  });

  it("제품 사진 대응 표에 없으면 E2", async () => {
    const media: MediaResolver = { resolveRaw: () => null, resolveProductPhoto: () => null };
    const { issues } = await render("![[references/img/Vassilakis/없는.jpg]]", { media });
    expect(rules(issues)).toEqual(["E2"]);
  });
});

describe("본문 요소", () => {
  it("인용: 곧은따옴표·특수 문자를 글자 그대로, 굽은따옴표로 바꾸지 않는다(smartypants 꺼짐)", async () => {
    const q = `"곧은 '작은따옴표'와 "큰따옴표" -- 그리고... & <b>태그 아님</b>?! 2~3개월, 2~30%" (본문 3문단)`;
    const { html } = await render(`> ${q.replace("<b>", "&lt;b>").replace("</b>", "&lt;/b>")}`);
    expect(html).not.toMatch(/[“”‘’–—…]/);
    expect(html).not.toContain("<del>");
    const text = html.replace(/<[^>]+>/g, "").replace(/&#x26;|&amp;/g, "&").replace(/&#x3C;|&lt;/g, "<");
    expect(text).toContain(`"곧은 '작은따옴표'와 "큰따옴표" -- 그리고... & <b>태그 아님</b>?! 2~3개월, 2~30%"`);
    expect(html).toContain('<span class="loc">(본문 3문단)</span>');
  });

  it("여러 줄 인용과 위치 안 위키링크", async () => {
    const { html } = await render(`> "첫 줄\n> 둘째 줄" (캡션 3~4줄, [[wiki/posts/${REEL}]])`);
    expect(html).toContain("첫 줄\n둘째 줄");
    expect(html).toMatch(/<span class="loc">\(캡션 3~4줄, <a href="[^"]+">토마토 샐러드<\/a>\)<\/span>/);
  });

  it("여러 줄 인용은 화면에서도 줄을 바꾼다(8-1): 인용 문단에 white-space: pre-line", () => {
    // HTML은 줄바꿈 글자를 그대로 두고(위 시험), 화면 줄바꿈은 CSS가 맡는다. 빠지면 Obsidian과 달리 한 줄로 이어진다
    const css = readFileSync(path.join(import.meta.dirname, "../styles/site.css"), "utf8");
    expect(css).toMatch(/\.prose blockquote p\s*\{[^}]*white-space:\s*pre-line/);
  });

  it("물결 하나는 취소선이 아니다(범위 표기), 두 개는 취소선", async () => {
    const { html } = await render("장면 3, 00:07~00:15와 이미지 007~009\n\n~~지움~~");
    expect(html).toContain("00:07~00:15와 이미지 007~009");
    expect(html).toContain("<del>지움</del>");
  });

  it("각주: 한글 라벨과 되돌아가기", async () => {
    const { html } = await render("본문[^1]\n\n[^1]: 각주 내용");
    expect(html).toMatch(/<section data-footnotes="?"? class="footnotes">/);
    expect(html).toContain(">각주</h2>");
    expect(html).toContain('aria-label="본문 위치로 돌아가기 (각주 1)"');
    expect(html).toMatch(/<sup><a href="#user-content-fn-1"/);
  });

  it("auto 구역: 마커만 지우고 사이 내용은 div.auto-zone", async () => {
    const md = "## 게시물\n\n<!-- auto:start -->\n게시물 1건\n\n| 게시일 |\n|---|\n| 2026-01-01 |\n<!-- auto:end -->\n";
    const { html, issues } = await render(md, { file: "wiki/influencers/lalajipbop.md" });
    expect(issues).toEqual([]);
    expect(html).not.toContain("auto:start");
    expect(html).toMatch(/<div class="auto-zone" data-auto="">\s*<p>게시물 1건<\/p>\s*<table>/);
  });

  it("허브에 auto 마커가 1쌍이 아니면 E3, 허브가 아닌 곳의 마커도 E3", async () => {
    expect(rules((await render("본문", { file: "wiki/influencers/lalajipbop.md" })).issues)).toEqual(["E3"]);
    expect(rules((await render("<!-- auto:start -->\nx\n<!-- auto:end -->", { file: `wiki/posts/${REEL}.md` })).issues)).toEqual(["E3"]);
  });

  it("인라인 코드·펜스 코드 안의 [[...]]는 바꾸지 않는다", async () => {
    const { html, issues } = await render("`easy_meal_` `[[wiki/posts/없음]]`\n\n```\n[[wiki/posts/없음]]\n```");
    expect(issues).toEqual([]);
    expect(html).toContain("<code>easy_meal_</code>");
    expect(html).toContain("<code>[[wiki/posts/없음]]</code>");
  });

  it("Markdown 내부 링크는 E1, http(s)는 새 창 링크", async () => {
    const { issues } = await render("[파일](raw/x.md)");
    expect(rules(issues)).toEqual(["E1"]);
    const { html } = await render("[원문](https://blog.naver.com/x)");
    expect(html).toContain('href="https://blog.naver.com/x" class="ext" target="_blank" rel="noopener noreferrer"');
    expect(html).toContain('<span class="sr">새 창</span>');
  });

  it("인용·강조로 갈라진 위키링크는 E1로 알린다", async () => {
    const { issues } = await render("[[wiki/posts/*강조*]]");
    expect(issues.length).toBeGreaterThan(0);
  });
});

describe("splitTarget", () => {
  it("별칭·앵커 분리", () => {
    expect(splitTarget("wiki/posts/a\\|별칭")).toEqual({ target: "wiki/posts/a", anchor: null, alias: "별칭" });
    expect(splitTarget("references/x.pdf#page=3|소개서")).toEqual({ target: "references/x.pdf", anchor: "page=3", alias: "소개서" });
    expect(splitTarget("wiki/products/eg")).toEqual({ target: "wiki/products/eg", anchor: null, alias: null });
  });
});
