// 7-10 검색 단위 시험: 정규화(03 6.4), 2-gram 토큰, AND 후보와 거짓 일치 지우기, 한 글자 질의, 점수·묶음 순서, 발췌·강조,
// 빌드 쪽 글자 뽑기(htmlToText, stripLocations), 실제 데이터(문서 101건, 03 11절 검색 정확성, 크기)
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  announce,
  buildIndex,
  candidates,
  fold,
  grams,
  groupHits,
  hitSnippet,
  markHtml,
  queryWords,
  ranges,
  search,
  snippet,
  tokens,
  type SearchDoc,
} from "./search-core.ts";
import { htmlToText, stripLocations } from "./search-data.ts";

const doc = (p: Partial<SearchDoc> & Pick<SearchDoc, "k" | "t">): SearchDoc => ({ id: p.t, h: "000000000000", s: "", n: "", h2: "", x: "", m: "", d: "", ...p });

describe("정규화(fold)", () => {
  it("라틴 소문자, 글자·숫자가 아닌 것은 공백, 길이는 그대로", () => {
    const s = "EG200·MG200 (Vassilakis)!";
    expect(fold(s)).toBe("eg200 mg200  vassilakis  ");
    expect(fold(s).length).toBe(s.length);
  });
  it("전각 영숫자·공백 → 반각", () => {
    expect(fold("ＥＧ２００　샐러드")).toBe("eg200 샐러드");
  });
  it("대리 쌍(이모지)은 공백 두 개, 한글·한자는 그대로", () => {
    const s = "올리브🫒오일 無";
    expect(fold(s)).toBe("올리브  오일 無");
    expect(fold(s).length).toBe(s.length);
  });
  it("소문자로 길어지는 글자(İ)도 길이를 지킨다", () => {
    expect(fold("İstanbul").length).toBe("İstanbul".length);
  });
  it("질의는 NFC로 모은 뒤 접고 낱말 중복을 지운다", () => {
    const nfd = "샐러드".normalize("NFD");
    expect(queryWords(`${nfd}  EG200 eg200`)).toEqual(["샐러드", "eg200"]);
  });
});

describe("토큰(2-gram)", () => {
  it("겹치는 2-gram, 한 글자 낱말은 1-gram", () => {
    expect(grams("올리브")).toEqual(["올리", "리브"]);
    expect(grams("eg200")).toEqual(["eg", "g2", "20", "00"]);
    expect(grams("올")).toEqual(["올"]);
    expect([...tokens(fold("올리브 오일, 올"))]).toEqual(["올리", "리브", "오일", "올"]);
  });
});

describe("질의", () => {
  const docs = [
    doc({ k: "post", t: "토마토 마리네이드", x: "방울토마토에 EG200을 두른다", d: "2026-01-01" }),
    doc({ k: "post", t: "리브올리 샐러드", x: "올리 브 따로", d: "2026-02-01" }), // 올리·리브 2-gram은 있지만 "올리브"는 없다
    doc({ k: "product", t: "Vassilakis EG200", s: "EG200", n: "바실라키스 EG200, EG-200" }),
    doc({ k: "influencer", t: "라라의 맛있는 집밥", s: "lalajipbop", x: "올리브오일 레시피" }),
    doc({ k: "post", t: "올리브 빵", x: "샐러드 없음", d: "2025-12-01" }),
  ];
  const ix = buildIndex(docs);
  const titles = (q: string) => search(ix, q).map((h) => h.doc.t);

  it("모든 2-gram이 있는 문서만 후보(AND)", () => {
    const c = candidates(ix, queryWords("올리브"))!;
    expect(c.map((i) => docs[i].t)).toEqual(["리브올리 샐러드", "라라의 맛있는 집밥", "올리브 빵"]);
  });
  it("후보의 저장 글에서 실제로 찾아 2-gram 거짓 일치를 지운다", () => {
    expect(titles("올리브")).not.toContain("리브올리 샐러드");
    expect(titles("올리브").sort()).toEqual(["라라의 맛있는 집밥", "올리브 빵"].sort());
  });
  it("제목 > 이름 > 본문 순 점수, 같은 점수는 최근 게시일 먼저", () => {
    expect(titles("eg200")).toEqual(["Vassilakis EG200", "토마토 마리네이드"]);
    expect(titles("샐러드")).toEqual(["리브올리 샐러드", "올리브 빵"]);
  });
  it("전각·대문자 질의도 같은 결과", () => {
    expect(titles("ＥＧ２００")).toEqual(titles("eg200"));
  });
  it("여러 낱말은 모두 들어 있어야 한다", () => {
    expect(titles("토마토 eg200")).toEqual(["토마토 마리네이드"]);
    expect(titles("토마토 없는말")).toEqual([]);
  });
  it("한 글자 낱말은 제목·이름 칸에서만 찾는다", () => {
    expect(titles("빵")).toEqual(["올리브 빵"]);
    // 인플루언서 본문 "올리브오일"의 "브"는 보지 않는다
    expect(titles("브").sort()).toEqual(["리브올리 샐러드", "올리브 빵"].sort());
  });
  it("핸들은 두 번째 제목 칸(무게 5)", () => {
    expect(search(ix, "lalajipbop")[0].where).toEqual([["s"]]);
  });
  it("빈 질의와 기호만 있는 질의는 결과 없음", () => {
    expect(search(ix, "   ")).toEqual([]);
    expect(search(ix, "!!·")).toEqual([]);
  });
});

describe("묶음과 알림(01 6.1, 02 10절)", () => {
  const docs = [
    ...Array.from({ length: 10 }, (_, i) => doc({ k: "post", t: `게시물 ${i}`, x: "EG200 후기", d: `2026-01-${String(i + 10)}` })),
    doc({ k: "product", t: "Vassilakis EG200" }),
    doc({ k: "overview", t: "레시피 모음", x: "EG200" }),
    doc({ k: "company", t: "회사 기준", x: "EG200" }),
  ];
  const groups = groupHits(search(buildIndex(docs), "EG200"));
  it("맨 위 점수가 높은 묶음부터, 종합·회사는 한 묶음", () => {
    expect(groups.map((g) => g.key)).toEqual(["product", "post", "read"]);
    expect(groups.find((g) => g.key === "read")!.hits.length).toBe(2);
  });
  it("게시물은 8건만 먼저 보인다", () => {
    const p = groups.find((g) => g.key === "post")!;
    expect([p.hits.length, p.shown]).toEqual([10, 8]);
  });
  it("알림 문장", () => {
    expect(announce(groups)).toBe("제품 1건, 게시물 10건, 종합·회사 2건");
    expect(announce([])).toBe("검색 결과 없음");
  });
});

describe("발췌와 강조", () => {
  it("겹치는 일치는 합친다", () => {
    expect(ranges("올리브오일 올리브", ["올리브", "브오"])).toEqual([[0, 4], [6, 9]]);
  });
  it("첫 일치 앞뒤를 자르고 …, 강조 위치는 발췌 기준", () => {
    const text = "가나다 라마바 사아자 차카타 파하 올리브오일을 넉넉히 두른다 그리고 끝까지 남은 글이 아주 길게 이어진다";
    const s = snippet(text, fold(text), ["올리브"], 8, 30)!;
    expect(s.text.startsWith("…")).toBe(true);
    expect(s.text.endsWith("…")).toBe(true);
    const [a, b] = s.ranges[0];
    expect(s.text.slice(a, b)).toBe("올리브");
  });
  it("앞을 자르지 않으면 … 없음", () => {
    const s = snippet("EG200은 산뜻하다", fold("EG200은 산뜻하다"), ["eg200"])!;
    expect(s).toEqual({ text: "EG200은 산뜻하다", ranges: [[0, 5]] });
  });
  it("markHtml은 이스케이프하고 <mark>로 감싼다", () => {
    expect(markHtml("<b>EG200</b>", [[3, 8]])).toBe("&lt;b&gt;<mark>EG200</mark>&lt;/b&gt;");
  });
  it("낱말이 모두 제목에 있으면 발췌 없음, 본문에만 있으면 본문 발췌", () => {
    const ix = buildIndex([doc({ k: "post", t: "토마토 마리네이드", x: "방울토마토에 EG200을 두른다" })]);
    const words = queryWords("토마토");
    expect(hitSnippet(ix, search(ix, "토마토")[0], words)).toBeNull();
    const sn = hitSnippet(ix, search(ix, "eg200")[0], queryWords("eg200"))!;
    expect(sn.field).toBe("x");
    expect(sn.text.slice(...sn.ranges[0])).toBe("EG200");
  });
});

describe("빌드 쪽 글자 뽑기", () => {
  it("숨김 글자·복사 단추·각주 번호를 빼고 블록 사이는 공백, 인라인은 붙인다", () => {
    const html =
      '<h2 id="요약">요약</h2>\n<p><strong>EG200</strong>은 <a href="/p/x/">샐러드<span class="sr">새 창</span></a>에 쓴다<sup><a href="#fn-1" data-footnote-ref>1</a></sup>.</p>' +
      '<figure class="quote"><blockquote><p>"맛있다"</p></blockquote><figcaption><button type="button" class="tbtn copy" data-copy="x"><svg></svg>인용 복사</button></figcaption></figure>' +
      '<h2 class="sr" id="footnote-label">각주</h2><ol><li>주석 &amp; 설명 <a href="#x" data-footnote-backref>↩</a></li></ol>';
    expect(htmlToText(html)).toBe('요약 EG200은 샐러드에 쓴다. "맛있다" 주석 & 설명');
  });
  it("출처 위치만 든 괄호는 빼고, 다른 글이 있는 괄호는 남긴다", () => {
    expect(stripLocations('"좋아요" (본문 5문단) 그리고 (캡션 3~8줄, 장면 8~9, 00:28~00:34) 끝')).toBe('"좋아요" 그리고 끝');
    expect(stripLocations("(이미지 008에 코르크 마개를 빼는 손이 나온다)")).toBe("(이미지 008에 코르크 마개를 빼는 손이 나온다)");
    expect(stripLocations("(바실라키스 소개서 p.23)")).toBe("(바실라키스 소개서 p.23)");
  });
});

describe("실제 데이터(03 6.4, 11절 검색 정확성)", async () => {
  const { dataBundle } = await import("./data-files.ts");
  const { loadSiteIndex } = await import("./wiki-index.ts");
  const b = await dataBundle("/contents-wiki/");
  const data = b.json.search;
  const ix = buildIndex(data.docs);
  const index = loadSiteIndex();
  it("문서 = 페이지 101쪽, 페이지마다 한 건, 종류 수", () => {
    expect(data.docs.length).toBe(index.entries.length);
    expect(new Set(data.docs.map((d) => d.h))).toEqual(new Set(index.routes.byKey.values()));
    const n: Record<string, number> = {};
    for (const d of data.docs) n[d.k] = (n[d.k] ?? 0) + 1;
    expect(n).toEqual({ post: 57, influencer: 32, product: 7, overview: 3, company: 1, draft: 1 });
  });
  it("파일은 gzip JSON이고 300KB 이하(03 6.4 목표, 2026-12-13 사용자 결정으로 200→300)", () => {
    const f = b.files.get("search.vpe")!;
    expect([f[0], f[1]]).toEqual([0x1f, 0x8b]);
    expect(JSON.parse(gunzipSync(f).toString("utf8")).docs.length).toBe(data.docs.length);
    expect(f.length).toBeLessThanOrEqual(300 * 1024);
  });
  it('"토마토": 제목에 토마토가 있는 게시물이 먼저', () => {
    const hits = search(ix, "토마토");
    expect(hits[0].doc.k).toBe("post");
    expect(fold(hits[0].doc.t)).toContain("토마토");
  });
  it('"EG200": 제품 묶음이 먼저, 첫 결과는 Vassilakis EG200', () => {
    const g = groupHits(search(ix, "EG200"));
    expect(g[0].key).toBe("product");
    expect(g[0].hits[0].doc.id).toBe("vassilakis-eg200");
  });
  it('"lalajipbop": 인플루언서 허브가 먼저, 그 사람 게시물(블로그 jh99716 포함)도 나온다', () => {
    const g = groupHits(search(ix, "lalajipbop"));
    expect(g[0].key).toBe("influencer");
    expect(g[0].hits.map((h) => h.doc.id)).toEqual(["jh99716"]);
    const posts = g.find((x) => x.key === "post")!.hits.map((h) => h.doc.id);
    expect(posts.length).toBe(4);
    expect(posts.every((id) => /-(lalajipbop|jh99716)-/.test(id))).toBe(true);
  });
  it("2-gram 거짓 일치가 남지 않는다: 결과마다 질의 낱말이 실제로 들어 있다", () => {
    for (const q of ["올리브오일", "샐러드", "발사믹", "크레타", "레몬즙"]) {
      for (const h of search(ix, q)) {
        const f = ix.folded[h.i];
        expect([f.t, f.s, f.n, f.h2, f.x].some((v) => v.includes(fold(q)))).toBe(true);
      }
    }
  });
  it("평문에 위키 문법·임베드·HTML이 남지 않는다", () => {
    for (const d of data.docs) {
      expect(d.x).not.toMatch(/\[\[|!\[\[|<\/?[a-z][^>]*>/);
      expect(d.x).toBe(d.x.normalize("NFC"));
    }
  });
  it("한 글자 질의 '올'은 제목·이름에서만", () => {
    const hits = search(ix, "올");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.where[0].every((k) => ["t", "s", "n"].includes(k)))).toBe(true);
  });
});
