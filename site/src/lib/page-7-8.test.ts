// 7-8 화면 로직 단위 시험: 인용·행 복사 글자, 위치 표기 감싸기, 제품별 빈칸, 요약 첫 문장, 장면 정리본, 초안 곁 파일
import { describe, expect, it } from "vitest";
import { splitQuote, quoteCopyText, rowCopyText, quoteSource, splitLocations } from "./remark-vp-blocks.ts";
import { parseGaps, parsePoints, splitGap, boldLead, distinctTitles, recentPosts, boardCount, countChecks, type PostInfo, type SiteData } from "./site-data.ts";
import { STATE_TEXT, firstSentence, liftLede, dropHeading, liftGaps, sceneNotes, draftFiles, overviewBlurb, instaTitle, plainInlineCode } from "./page-text.ts";
import type { PostMedia } from "./post-media.ts";

const STEM = "20260306-insta-lalajipbop-DVi-5NAEtK2";

it("데이터 영역 실패 문장(01 6.3)", () => {
  expect(STATE_TEXT.dataFail("그래프")).toBe("그래프 불러오기 실패");
  expect(STATE_TEXT.dataFail("게시물")).toBe("게시물 불러오기 실패");
});

describe("인용 복사 글자(02 7.2)", () => {
  it("위치 괄호를 떼고 게시물 링크를 붙인다", () => {
    const q = '"🫒EG200 올리브오일은 산도 0.23%\nMG200 올리브오일은 산도 0.29%" (캡션 26~27줄)';
    expect(splitQuote(q)).toEqual({ body: '"🫒EG200 올리브오일은 산도 0.23%\nMG200 올리브오일은 산도 0.29%"', loc: "캡션 26~27줄" });
    expect(quoteCopyText(q, STEM)).toBe(`"🫒EG200 올리브오일은 산도 0.23%\nMG200 올리브오일은 산도 0.29%" (캡션 26~27줄, [[wiki/posts/${STEM}]])`);
  });
  it("위치가 없으면 링크만", () => {
    expect(quoteCopyText('"한 스푼"', STEM)).toBe(`"한 스푼" ([[wiki/posts/${STEM}]])`);
  });
  it("위치에 위키링크가 있거나 게시물 페이지가 아니면 원문 그대로", () => {
    const q = '"아무래도 EG200이 나을 거 같고요" (본문 17문단, [[wiki/posts/x]])';
    expect(quoteCopyText(q, STEM)).toBe(q);
    expect(quoteCopyText('"a" (본문 1문단)', null)).toBe('"a" (본문 1문단)');
  });
  it("위치 괄호 안의 괄호 한 겹", () => {
    expect(splitQuote('"a" (장면 3, 00:07~00:15 (자막))').loc).toBe("장면 3, 00:07~00:15 (자막)");
  });
  it("인용 원문은 > 를 떼고 줄바꿈으로 잇는다", () => {
    expect(quoteSource('  > "첫 줄\n  > 둘째 줄" (본문 2문단)')).toBe('"첫 줄\n둘째 줄" (본문 2문단)');
  });
  it("행 복사: 게시물 칸 링크의 stem", () => {
    expect(rowCopyText('"공복 올리브오일"', "본문 1문단", "[[wiki/posts/20251227-blog-king940-224124172103\\|251227 king940]]")).toBe(
      '"공복 올리브오일" (본문 1문단, [[wiki/posts/20251227-blog-king940-224124172103]])',
    );
    expect(rowCopyText("-", "x", "[[wiki/posts/a]]")).toBeNull();
    expect(rowCopyText('"a"', "", "링크 없음")).toBeNull();
  });
});

const MEDIA: PostMedia = {
  stem: STEM,
  images: [
    { n: "007", m: "m007", w: 1, h: 1, ocr: false },
    { n: "008", m: "m008", w: 1, h: 1, ocr: true },
    { n: "009", m: "m009", w: 1, h: 1, ocr: false },
  ],
  slides: [],
  cover: null,
  videos: [
    { dir: ".", label: "영상", m: "vid", poster: null, w: 1, h: 1, duration: 30, scenes: [
      { id: 1, start: 0, end: 7.5, kf: null, ocr: null },
      { id: 2, start: 7.5, end: 15.2, kf: null, ocr: null },
      { id: 3, start: 15.2, end: 30, kf: null, ocr: null },
    ] },
  ],
  page_full: null,
} as unknown as PostMedia;

describe("위치 표기 감싸기(splitLocations)", () => {
  it("이미지 범위는 번호마다 단추, 없는 번호는 글자", () => {
    const parts = splitLocations("사진(이미지 007~009, 012)", MEDIA)!;
    const kinds = parts.map((p) => `${p.kind}:${p.text}`);
    expect(kinds).toEqual(["text:사진(", "image:이미지 007", "text:~", "image:009", "text:, ", "text:012", "text:)"]);
    expect(parts[1].m).toBe("m007");
  });
  it("장면은 그 장면 시작 시각, 영상 미디어 id", () => {
    const parts = splitLocations("장면 2 자막", MEDIA)!;
    expect(parts[0]).toMatchObject({ kind: "scene", m: "vid", t: 7.5, scene: 2 });
  });
  it("위치가 없거나 미디어가 없으면 null", () => {
    expect(splitLocations("그냥 문장", MEDIA)).toBeNull();
    expect(splitLocations("이미지 099", MEDIA)).toBeNull();
  });
});

const PRODUCT = `## 특징·셀링포인트
- **얼리 하베스트**: 초록 열매
- 그냥 항목

## 인플루언서가 강조한 포인트
- 점

### 회사 자료와 비교

- **맞는 포인트**: 여럿
- **인플루언서가 거의 말하지 않은 회사 셀링포인트** (채울 빈칸):
  - 정밀 여과: 2건
  - 3대 가족 기업: 1건
- **확인 필요로 표시된 주장**:
  - 유기농 → 8건

## 게시물과 레시피
`;

describe("제품별 빈칸·셀링포인트", () => {
  it("빈칸 목록: 항목 이름이 제품마다 달라도 찾는다", () => {
    expect(parseGaps(PRODUCT)).toEqual(["정밀 여과: 2건", "3대 가족 기업: 1건"]);
    expect(parseGaps(PRODUCT.replace("인플루언서가 거의 말하지 않은 회사 셀링포인트", "게시물에 드물게 나온 회사 포인트"))).toHaveLength(2);
  });
  it("비교 절이 없으면 null, 빈칸 항목이 없으면 빈 배열", () => {
    expect(parseGaps("## 제품 정보\n- a\n")).toBeNull();
    expect(parseGaps("### 회사 자료와 비교\n- **맞는 포인트**: a\n")).toEqual([]);
  });
  it("빈칸 한 줄을 포인트 / 건수와 게시물 두 칸으로(8-3 A1, 글자는 그대로)", () => {
    expect(splitGap("**테루아**: 석회암 2건([[wiki/posts/a]]), 역사 0건.")).toEqual({ label: "테루아", rest: "석회암 2건([[wiki/posts/a]]), 역사 0건." });
    expect(splitGap('단독 수상(Gold, 상장의 "A: B"): 0건.')).toEqual({ label: '단독 수상(Gold, 상장의 "A: B")', rest: "0건." });
    expect(splitGap("손수확 3건([[wiki/posts/a]]), 냉압착 4건")).toEqual({ label: "손수확", rest: "3건([[wiki/posts/a]]), 냉압착 4건" });
    expect(splitGap("설명 없음")).toEqual({ label: "설명 없음", rest: "" });
  });
  it("셀링포인트 요지", () => {
    expect(parsePoints(PRODUCT)).toEqual([
      { label: "얼리 하베스트", md: "**얼리 하베스트**: 초록 열매" },
      { label: null, md: "그냥 항목" },
    ]);
  });
  it("빈칸 요지 굵게", () => {
    expect(boldLead("정밀 여과: 2건")).toBe("**정밀 여과**: 2건");
    expect(boldLead("**이미**: 굵음")).toBe("**이미**: 굵음");
  });
  it("비교 절을 ## 인플루언서가 놓친 포인트로 올린다(8-9 용어)", () => {
    expect(liftGaps(PRODUCT)).toContain("\n## 인플루언서가 놓친 포인트\n");
    expect(liftGaps(PRODUCT)).not.toContain("### 회사 자료와 비교");
  });
});

describe("머리 요약(S10)", () => {
  it("첫 문장: 파일 이름의 마침표에서 끊지 않는다", () => {
    expect(firstSentence("운영하는 뵤뵤([[raw/x/page-full.png]] 상단). 둘째 문장.")).toBe("운영하는 뵤뵤([[raw/x/page-full.png]] 상단).");
  });
  it("첫 문장을 떼고 나머지를 절에 남긴다", () => {
    const r = liftLede("## 요약\n첫 문장. 둘째 문장.\n\n## 다음\n본문", "요약");
    expect(r.lede).toBe("첫 문장.");
    expect(r.body).toBe("## 요약\n둘째 문장.\n\n## 다음\n본문");
  });
  it("남는 글이 없으면 절째 뺀다", () => {
    const r = liftLede("## 요약\n한 문장뿐이다.\n\n## 다음\n본문", "요약");
    expect(r.body).toBe("## 다음\n본문");
  });
  it("절 첫 줄이 목록이면 떼지 않는다", () => {
    expect(liftLede("## 소개\n- 항목", "소개").lede).toBeNull();
  });
  it("머리 요약의 인라인 코드는 보통 글자로(7-8b)", () => {
    expect(plainInlineCode('계정 <code>easy_meal_</code>의 글, 경로 <code class="path">raw/a.json</code>')).toBe("계정 easy_meal_의 글, 경로 raw/a.json");
    expect(plainInlineCode("<p>코드 없음</p>")).toBe("<p>코드 없음</p>");
  });
  it("허브 auto 절 머리만 지운다", () => {
    expect(dropHeading("## 게시물\n<!-- auto:start -->\nx\n<!-- auto:end -->", "게시물")).toBe("<!-- auto:start -->\nx\n<!-- auto:end -->");
  });
});

describe("릴스 장면 정리본(S11)", () => {
  it("구성 분석 장면 표에서 장면별 화면·자막", () => {
    const body = "## 구성 분석\n| 장면 | 시각 | 화면 | 자막·음성 |\n|---|---|---|---|\n| 1 | 00:00~00:05 | 상자 속 두 병 | \"자막 \\| 하나\" |\n| 2 | 00:05~00:09 | 오일 | - |\n\n## 다음";
    const n = sceneNotes(body);
    expect(n[1]).toEqual({ time: "00:00~00:05", screen: "상자 속 두 병", sub: '"자막 | 하나"' });
    expect(Object.keys(n)).toEqual(["1", "2"]);
  });
  it("표가 없으면 빈 값", () => expect(sceneNotes("## 구성 분석\n문단")).toEqual({}));
});

describe("초안 곁 파일(W11)", () => {
  const files: Record<string, string> = { "d/caption.txt": "첫 줄\r\n둘째 줄\n", "d/sources.md": "## 출처\n" };
  it("캡션 줄바꿈은 LF, 끝 줄바꿈 하나는 뺀다", () => {
    expect(draftFiles("d", (f) => files[f] ?? null)).toEqual({ caption: "첫 줄\n둘째 줄", sources: "## 출처\n" });
  });
  it("없거나 빈 파일은 null(탭을 두지 않음)", () => {
    expect(draftFiles("d", (f) => (f.endsWith(".md") ? "  \n" : null))).toEqual({ caption: null, sources: null });
  });
});

describe("목록 글자", () => {
  it("종합 한 줄 설명: 기준 절 첫 항목의 첫 문장, 앞 라벨 제외", () => {
    expect(overviewBlurb("- 대상: 게시물 57건(블로그 35). 훅은 구성 분석에서.\n- 둘째")).toBe("게시물 57건(블로그 35).");
    expect(overviewBlurb("| 표 |")).toBeNull();
  });
  it("종합 한 줄 설명은 평문: 절 이름 코드, frontmatter 키, 괄호 안 식별자를 걷는다(8-3 C2)", () => {
    expect(overviewBlurb("- 대상: `## 레시피` 섹션이 있는 게시물(= `dish`가 있는 게시물) 19건. 한 게시물에")).toBe("레시피 섹션이 있는 게시물 19건.");
    expect(overviewBlurb("- 수치는 게시물 frontmatter `metrics`, 수집일(`collected_at`, 2026-12-09~11) 시점 스냅샷 한 번이다. 다시")).toBe("수치는 게시물 수집일(2026-12-09~11) 시점 스냅샷 한 번이다.");
    expect(overviewBlurb("- [[wiki/company/vanaplace|회사 기준]]의 **톤앤매너** 표현.")).toBe("회사 기준의 톤앤매너 표현.");
  });
  it("인스타 원문 제목은 해시태그를 뺀다", () => expect(instaTitle("오늘의 샐러드 #협찬 #올리브")).toBe("오늘의 샐러드"));
  it("확인 필요 메모 수", () => expect(countChecks("확인 필요: a\n확인 필요： b\n확인")).toBe(2));
  it("소재 보드 항목 수: 영상·전체 캡처·영상 썸네일 제외", () => {
    const src = { "raw/a/images/001.jpg": "1", "raw/a/video.mp4": "2", "raw/a/page-full.png": "3", "raw/a/video-01/thumbnail.jpg": "4", "raw/a/keyframes/scene-01.jpg": "5", "site/src/assets/x.webp": "6" };
    const rec: Record<string, string> = { "1": "photo", "2": "video", "3": "page-full", "4": "photo", "5": "frame", "6": "photo" };
    expect(boardCount(src, (id) => rec[id])).toBe(2);
  });
});

const post = (id: string, date: string, pair: string[] = [], title = id, format = "blog-post") => ({ id, date, pair, title, format }) as unknown as PostInfo;

describe("최근 게시물·같은 제목", () => {
  it("짝은 최근 것 한 건만, 게시일 내림차순", () => {
    const sd = { posts: [post("a", "2026-01-01", ["b"]), post("b", "2026-01-02", ["a"]), post("c", "2026-01-03"), post("d", "2025-12-01")] } as unknown as SiteData;
    expect(recentPosts(sd, 3).map((p) => p.id)).toEqual(["c", "b", "d"]);
  });
  it("같은 short_title은 뒤에 형식", () => {
    const t = distinctTitles([post("a", "", [], "샐러드"), post("b", "", [], "샐러드", "carousel"), post("c", "", [], "파스타")]);
    expect([...t.values()]).toEqual(["샐러드 (블로그)", "샐러드 (인스타 캐러셀)", "파스타"]);
  });
});
