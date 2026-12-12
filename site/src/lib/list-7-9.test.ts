// 7-9 목록·보드 로직 단위 시험: 필터·정렬, 주소 상태 왕복(02 6절), 목록 복사 글자(02 7.2, S8), 담기 저장(02 8절),
// 게시일 구간(G2), 그리고 실제 데이터 묶음(posts.vpe·board.vpe 건수, 03 6.1·6.2)
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  coverSizes,
  ariaSortOf,
  boardQueryString,
  clearPostFilters,
  copyListText,
  emptyBoardState,
  emptyPostState,
  influencerRows,
  matchInf,
  matchItem,
  matchPost,
  nextInfSort,
  nextPostSort,
  parseBoardQuery,
  parseInfQuery,
  parsePostQuery,
  pictureMarkup,
  postChips,
  postCtx,
  postQueryString,
  infQueryString,
  readPicks,
  sortInfluencers,
  sortPosts,
  tagCounts,
  unsetChip,
  whereOf,
  writePicks,
  PICKS_KEY,
  type BoardItem,
  type PostRow,
  type PostsData,
} from "./list-logic.ts";
import { orientOf, periodsOf, scenePrefix, tally } from "./list-data.ts";

const post = (o: Partial<PostRow> & Pick<PostRow, "stem">): PostRow => ({
  h: `h-${o.stem}`,
  short_title: o.stem,
  title: null,
  alias: "",
  platform: "blog",
  format: "blog-post",
  published_at: "2026-01-01",
  date_source: null,
  influencer: "a",
  products: ["eg"],
  content_type: "review",
  tags: [],
  dish: null,
  disclosure: true,
  metrics: { likes: null, comments: null, views: null },
  summary1: null,
  rep: [],
  ci: -1,
  pair: [],
  period: null,
  internal: { campaign_no: null, route: null, sponsored_qty: null, notion_url: null, product_tags: [] },
  check_needed: 0,
  url: null,
  ...o,
});

const DATA: PostsData = {
  v: 1,
  build: "abc1234",
  basis: { built_at: "2026-12-12 21:00", latest_published_at: "2026-06-28", latest_collected_at: "2026-12-11", source_commit: "abc1234" },
  periods: [
    { n: 1, from: "2025-10-25", to: "2025-11-08", count: 2 },
    { n: 2, from: "2026-06-20", to: "2026-06-28", count: 3 },
  ],
  avoid_tags: ["천연위고비"],
  posts: [
    post({ stem: "20251025-blog-a-1", published_at: "2025-10-25", influencer: "a", products: ["eg", "mg"], tags: ["샐러드", "천연위고비"], metrics: { likes: 10, comments: null, views: null }, short_title: "샐러드 한 접시" }),
    post({ stem: "20251108-insta-a-X", platform: "insta", format: "carousel", published_at: "2025-11-08", influencer: "a", products: ["eg"], tags: ["샐러드"], metrics: { likes: 40, comments: null, views: null }, disclosure: false }),
    post({ stem: "20260620-blog-b-2", published_at: "2026-06-20", influencer: "b", products: ["trofico"], content_type: "recipe", tags: ["파스타"], metrics: { likes: 10, comments: null, views: null } }),
    post({ stem: "20260625-insta-b-Y", platform: "insta", format: "reel", published_at: "2026-06-25", influencer: "b", products: ["trofico"], metrics: { likes: null, comments: null, views: 900 }, disclosure: null }),
    post({ stem: "20260628-blog-c-3", published_at: "2026-06-28", influencer: "c", products: ["mg"], content_type: "recipe", metrics: { likes: 3, comments: null, views: null }, summary1: "<b>올리브</b>를 곁들인 요거트" }),
  ],
  influencers: [
    { h: "aaaaaaaaaaaa", slug: "a", display_name: "가나", name: "가나", handles: { blog: "a", insta: "a.insta" }, posts: [] },
    { h: "bbbbbbbbbbbb", slug: "b", display_name: null, name: "b", handles: { blog: "b", insta: "b_ig" }, posts: [] },
    { h: "cccccccccccc", slug: "c", display_name: "다라", name: "다라", handles: { blog: "c", insta: null }, posts: [] },
  ],
  products: [
    { h: "p1", slug: "eg", brand: "V", name: "EG200", full_name: "Vassilakis EG200", short_name: "EG200", category: "올리브오일", posts: [], gaps: null },
    { h: "p2", slug: "mg", brand: "V", name: "MG200", full_name: "Vassilakis MG200", short_name: "MG200", category: "올리브오일", posts: [], gaps: null },
    { h: "p3", slug: "trofico", brand: "T", name: "4DROPS", full_name: "Trofico 4DROPS", short_name: "4DROPS", category: "올리브오일", posts: [], gaps: null },
    { h: "p4", slug: "valeri", brand: "Valeri", name: "Dark", full_name: "Valeri Dark", short_name: "Dark", category: "발사믹", posts: [], gaps: null },
  ],
  overviews: [],
  drafts: [],
};
const ctx = postCtx(DATA);
const stems = (rows: PostRow[]) => rows.map((p) => p.stem);

describe("게시물 필터(01 5.3)", () => {
  it("같은 묶음은 또는, 다른 묶음은 그리고", () => {
    const st = { ...emptyPostState(), product: ["mg", "trofico"], fmt: ["blog-post"] };
    expect(stems(DATA.posts.filter((p) => matchPost(p, st, ctx)))).toEqual(["20251025-blog-a-1", "20260620-blog-b-2", "20260628-blog-c-3"]);
  });
  it("인플루언서는 h로 거른다(W17, 주소에 slug 없음)", () => {
    const st = { ...emptyPostState(), inf: "bbbbbbbbbbbb" };
    expect(DATA.posts.filter((p) => matchPost(p, st, ctx)).length).toBe(2);
  });
  it("협찬 표기 없음은 확인 불가(null)를 넣지 않는다", () => {
    const st = { ...emptyPostState(), disc: "no" as const };
    expect(stems(DATA.posts.filter((p) => matchPost(p, st, ctx)))).toEqual(["20251108-insta-a-X"]);
  });
  it("게시일 범위는 양끝 포함", () => {
    const st = { ...emptyPostState(), from: "2025-11-08", to: "2026-06-20" };
    expect(DATA.posts.filter((p) => matchPost(p, st, ctx)).length).toBe(2);
  });
  it("찾기는 요약의 태그를 뺀 글자, 표시 이름, 핸들까지 본다", () => {
    for (const q of ["올리브를", "가나", "B_IG", "파스타"]) expect(DATA.posts.some((p) => matchPost(p, { ...emptyPostState(), q }, ctx)), q).toBe(true);
    expect(DATA.posts.some((p) => matchPost(p, { ...emptyPostState(), q: "<b>" }, ctx))).toBe(false);
  });
  it("필터 옆 건수는 자기 묶음을 빼고 센다(skip)", () => {
    const st = { ...emptyPostState(), product: ["eg"] };
    expect(DATA.posts.filter((p) => matchPost(p, st, ctx, "product") && p.products.includes("trofico")).length).toBe(2);
  });
  it("태그 건수: 많은 순, 같으면 가나다", () => {
    expect(tagCounts(DATA.posts)).toEqual([["샐러드", 2], ["천연위고비", 1], ["파스타", 1]]);
  });
});

describe("게시물 정렬", () => {
  it("좋아요: 값 없는 게시물은 방향과 상관없이 끝, 같으면 최근 게시일", () => {
    expect(stems(sortPosts(DATA.posts, "likes"))).toEqual(["20251108-insta-a-X", "20260620-blog-b-2", "20251025-blog-a-1", "20260628-blog-c-3", "20260625-insta-b-Y"]);
    expect(stems(sortPosts(DATA.posts, "likes-asc")).at(-1)).toBe("20260625-insta-b-Y");
    expect(stems(sortPosts(DATA.posts, "likes-asc"))[0]).toBe("20260628-blog-c-3");
  });
  it("게시일", () => {
    expect(sortPosts(DATA.posts, "date")[0].stem).toBe("20260628-blog-c-3");
    expect(sortPosts(DATA.posts, "date-asc")[0].stem).toBe("20251025-blog-a-1");
  });
  it("표 머리 단추: 처음 내림차순, 다시 누르면 반전(02 3.2)", () => {
    expect(nextPostSort("date", "likes")).toBe("likes");
    expect(nextPostSort("likes", "likes")).toBe("likes-asc");
    expect(nextPostSort("likes-asc", "likes")).toBe("likes");
    expect(ariaSortOf("likes-asc", "likes")).toBe("ascending");
    expect(ariaSortOf("likes", "likes")).toBe("descending");
    expect(ariaSortOf("likes", "date")).toBe("none");
  });
});

describe("게시물 주소 상태(02 6.2)", () => {
  it("기본값은 쓰지 않는다", () => {
    expect(postQueryString(emptyPostState())).toBe("");
  });
  it("왕복: 쓰고 읽으면 같은 상태, 키 순서 고정", () => {
    const st = { ...emptyPostState(), product: ["eg", "mg"], fmt: ["reel"], type: ["recipe"], inf: "aaaaaaaaaaaa", tag: "샐러드", disc: "yes" as const, from: "2025-10-25", to: "2025-11-08", q: "요거트 볼", sort: "likes-asc" as const, view: "table" as const };
    const qs = postQueryString(st);
    expect(qs.split("&").map((x) => x.split("=")[0])).toEqual(["product", "fmt", "type", "inf", "tag", "disc", "from", "to", "q", "sort", "view"]);
    expect(parsePostQuery(`?${qs}`, DATA)).toEqual(st);
    expect(qs.startsWith("product=eg,mg&fmt=reel&")).toBe(true);
  });
  it("모르는 값은 버린다(slug 인플루언서, 없는 제품·태그, 잘못된 날짜·정렬)", () => {
    const st = parsePostQuery("?inf=a&product=eg,nope&tag=없는태그&from=2025-1-1&sort=views&view=list&fmt=reel,story", DATA);
    expect(st).toEqual({ ...emptyPostState(), product: ["eg"], fmt: ["reel"] });
  });
  it("칩: 구간과 같은 날짜는 구간 칩 하나, 해제하면 두 날짜 모두 빈다", () => {
    const st = { ...emptyPostState(), from: "2026-06-20", to: "2026-06-28", product: ["eg"] };
    const chips = postChips(st, DATA);
    expect(chips.map((c) => c.label)).toEqual(["Vassilakis EG200", "구간 2"]);
    const next = unsetChip(st, chips[1]);
    expect([next.from, next.to, next.product]).toEqual(["", "", ["eg"]]);
  });
  it("필터 지우기는 정렬·보기를 남긴다", () => {
    const st = { ...emptyPostState(), product: ["eg"], sort: "likes" as const, view: "table" as const };
    expect(clearPostFilters(st)).toEqual({ ...emptyPostState(), sort: "likes", view: "table" });
  });
});

describe("인플루언서 목록(01 5.5)", () => {
  it("포맷별 건수와 평균 좋아요(값 있는 게시물만)", () => {
    const b = influencerRows(DATA).find((r) => r.slug === "b")!;
    expect(b.formats["blog-post"]).toEqual({ n: 1, avg: 10 });
    expect(b.formats.reel).toEqual({ n: 1, avg: null });
    expect(b.formats.carousel).toEqual({ n: 0, avg: null });
    expect(b.recent).toBe("2026-06-25");
  });
  it("제품을 고르면 그 제품 게시물만 세고 없는 사람은 뺀다", () => {
    const rows = influencerRows(DATA, "mg");
    expect(rows.map((r) => [r.slug, r.count])).toEqual([["a", 1], ["c", 1]]);
  });
  it("정렬: 값 없는 사람은 끝, 이름 열은 처음이 가나다 순", () => {
    const rows = influencerRows(DATA);
    // 캐러셀이 없는 b·c는 끝, 그 둘은 이름 순(ko 정렬은 한글이 라틴보다 앞)
    expect(sortInfluencers(rows, "carousel").map((r) => r.slug)).toEqual(["a", "c", "b"]);
    expect(sortInfluencers(rows, "carousel-asc").map((r) => r.slug)).toEqual(["a", "c", "b"]);
    expect(sortInfluencers(rows, "recent").map((r) => r.slug)).toEqual(["c", "b", "a"]);
    expect(nextInfSort("recent", "name")).toBe("name-asc");
    expect(nextInfSort("name-asc", "name")).toBe("name");
    expect(nextInfSort("recent", "posts")).toBe("posts");
    expect(nextInfSort("posts", "posts")).toBe("posts-asc");
    expect(sortInfluencers(rows, "name-asc").map((r) => r.name)).toEqual(["가나", "다라", "b"]);
  });
  it("찾기: 이름·핸들", () => {
    const rows = influencerRows(DATA);
    expect(rows.filter((r) => matchInf(r, "INSTA")).map((r) => r.slug)).toEqual(["a"]);
  });
  it("주소 왕복", () => {
    const st = { product: "eg", q: "가나", sort: "name-asc" as const };
    expect(parseInfQuery(`?${infQueryString(st)}`, DATA)).toEqual(st);
    expect(infQueryString({ product: "", q: "", sort: "recent" })).toBe("");
    expect(parseInfQuery("?sort=height&product=x", DATA)).toEqual({ product: "", q: "", sort: "recent" });
  });
});

const item = (o: Partial<BoardItem> & Pick<BoardItem, "path" | "stem">): BoardItem => ({
  m: "0123456789abcdef0123",
  w: 960,
  h: 1200,
  v: ["480.avif", "960.avif", "480.webp", "960.webp"],
  o: "p",
  kind: "blog-image",
  label: "이미지 001",
  ocr: false,
  rep: false,
  scene: null,
  t: null,
  video: null,
  ...o,
});

describe("소재 보드(01 5.14)", () => {
  const posts = new Map(DATA.posts.map((p) => [p.stem, p]));
  const infH = new Map(DATA.influencers.map((i) => [i.slug, i.h]));
  const items = [
    item({ path: "raw/blog/20251025-blog-a-1/images/001.jpg", stem: "20251025-blog-a-1", rep: true }),
    item({ path: "raw/insta/20251108-insta-a-X/images/01.jpg", stem: "20251108-insta-a-X", kind: "slide", label: "슬라이드 1", o: "s", ocr: true }),
    item({ path: "raw/insta/20260625-insta-b-Y/keyframes/scene-03.jpg", stem: "20260625-insta-b-Y", kind: "keyframe", label: "장면 3", o: "l", t: 12.4, scene: 3 }),
  ];
  const pick = (st: ReturnType<typeof emptyBoardState>) => items.filter((it) => matchItem(it, posts.get(it.stem), st, infH)).map((it) => it.path);
  it("필터: 제품·플랫폼·인플루언서(h)·방향·글자 없는 컷·대표 이미지", () => {
    expect(pick({ ...emptyBoardState(), product: "eg" })).toHaveLength(2);
    expect(pick({ ...emptyBoardState(), platform: "insta" })).toHaveLength(2);
    expect(pick({ ...emptyBoardState(), inf: "bbbbbbbbbbbb" })).toEqual([items[2].path]);
    expect(pick({ ...emptyBoardState(), orient: "square" })).toEqual([items[1].path]);
    expect(pick({ ...emptyBoardState(), notext: true })).toHaveLength(2);
    expect(pick({ ...emptyBoardState(), rep: true })).toEqual([items[0].path]);
  });
  it("주소 왕복과 모르는 값", () => {
    const st = { product: "trofico", platform: "insta" as const, inf: "bbbbbbbbbbbb", orient: "landscape" as const, notext: true, rep: true };
    const qs = boardQueryString(st);
    expect(qs).toBe("product=trofico&platform=insta&inf=bbbbbbbbbbbb&orient=landscape&notext=1&rep=1");
    expect(parseBoardQuery(`?${qs}`, DATA)).toEqual(st);
    expect(parseBoardQuery("?inf=b&orient=wide&notext=yes&platform=tiktok", DATA)).toEqual(emptyBoardState());
    expect(boardQueryString(emptyBoardState())).toBe("");
  });
  it("위치: 시각이 있는 장면은 mm:ss를 붙인다", () => {
    expect(whereOf(items[2])).toBe("장면 3, 00:12");
    expect(whereOf(items[1])).toBe("슬라이드 1");
  });
  it("목록 복사(S8): 머리 줄, 표, 칸 안 | 이스케이프, LF, 끝 줄바꿈 없음", () => {
    const tricky = new Map(posts);
    tricky.set("20251025-blog-a-1", { ...posts.get("20251025-blog-a-1")!, short_title: "샐러드 | 한 접시" });
    const infs = new Map(DATA.influencers.map((i) => [i.slug, i]));
    const text = copyListText([items[2], items[0]], tricky, infs, DATA.basis.built_at);
    expect(text).toBe(
      [
        "소재 보드에서 고른 사진 2장 (위키 기준일 2026-12-12)",
        "",
        "| 파일 | 위치 | 게시물 | 인플루언서 | 게시일 | 협찬 표기 |",
        "|---|---|---|---|---|---|",
        "| [[raw/insta/20260625-insta-b-Y/keyframes/scene-03.jpg]] | 장면 3, 00:12 | [[wiki/posts/20260625-insta-b-Y\\|20260625-insta-b-Y]] | [[wiki/influencers/b\\|b]] | 2026-06-25 | 확인 불가 |",
        "| [[raw/blog/20251025-blog-a-1/images/001.jpg]] | 이미지 001 | [[wiki/posts/20251025-blog-a-1\\|샐러드 \\| 한 접시]] | [[wiki/influencers/a\\|가나]] | 2025-10-25 | 있음 |",
      ].join("\n"),
    );
    expect(text).not.toMatch(/\r|\n$/);
  });
});

describe("담기 저장(02 8절)", () => {
  const known = new Set(["raw/a.jpg", "raw/b.jpg"]);
  it("키와 판", () => {
    expect(PICKS_KEY).toBe("vp-board-picks");
    expect(JSON.parse(writePicks(["raw/a.jpg"], 5))).toEqual({ v: 1, paths: ["raw/a.jpg"], at: 5 });
  });
  it("없는 경로는 버리고 수를 알린다, 순서·중복", () => {
    expect(readPicks(writePicks(["raw/b.jpg", "raw/gone.jpg", "raw/a.jpg", "raw/b.jpg"], 1), known)).toEqual({ paths: ["raw/b.jpg", "raw/a.jpg"], dropped: 1, reset: false });
  });
  it("비었거나 깨졌거나 판이 다르면", () => {
    expect(readPicks(null, known)).toEqual({ paths: [], dropped: 0, reset: false });
    expect(readPicks("{", known).reset).toBe(true);
    expect(readPicks(JSON.stringify({ v: 2, paths: ["raw/a.jpg"] }), known).reset).toBe(true);
    expect(readPicks(JSON.stringify({ v: 1, paths: "raw/a.jpg" }), known).reset).toBe(true);
  });
});

describe("데이터 만들기 도움 함수", () => {
  it("게시일 구간(G2): 14일 넘게 비면 새 구간", () => {
    // 11-09 → 11-23은 14일(같은 구간), 11-23 → 12-08은 15일(새 구간). 같은 날 두 건은 둘 다 센다
    expect(periodsOf(["2025-10-25", "2025-11-08", "2025-11-23", "2025-11-09", "2025-12-08", "2025-12-08"])).toEqual([
      { n: 1, from: "2025-10-25", to: "2025-11-23", count: 4 },
      { n: 2, from: "2025-12-08", to: "2025-12-08", count: 2 },
    ]);
  });
  it("방향 문턱 1.05·0.95(경계값은 정사각)", () => {
    expect([orientOf(1051, 1000), orientOf(1050, 1000), orientOf(950, 1000), orientOf(949, 1000)]).toEqual(["l", "s", "s", "p"]);
  });
  it("장면 앞머리", () => {
    expect(scenePrefix(".")).toBe("");
    expect(scenePrefix("video-01")).toBe("동영상 01 ");
    expect(scenePrefix("slide-18")).toBe("슬라이드 18 ");
  });
  it("사진 마크업: 있는 변형만 srcset, 대체는 960.webp", () => {
    const html = pictureMarkup("/b/", { m: "0123456789abcdef0123", w: 960, h: 1200, v: ["480.avif", "960.avif", "480.webp", "960.webp"] }, "");
    expect(html).toContain('srcset="/b/m/0123456789abcdef0123-480.avif 480w, /b/m/0123456789abcdef0123-960.avif 960w"');
    expect(html).toContain('src="/b/m/0123456789abcdef0123-960.webp"');
    expect(html).toContain('width="960" height="1200"');
  });
});

describe("실제 데이터 묶음(03 6.1·6.2)", async () => {
  const { dataBundle } = await import("./data-files.ts");
  const { siteData, boardCount } = await import("./site-data.ts");
  const { defaultMediaResolver, ManifestMediaResolver } = await import("./media.ts");
  const { loadSiteIndex } = await import("./wiki-index.ts");
  const b = await dataBundle("/contents-wiki/");
  it("게시물 57건, 인플루언서 32명, 제품 7개, 기간 4개", () => {
    const p = b.json.posts;
    expect([p.posts.length, p.influencers.length, p.products.length, p.periods.length]).toEqual([57, 32, 7, 4]);
    expect(p.periods.reduce((a, x) => a + x.count, 0)).toBe(57);
    expect(p.posts.every((x) => /^[0-9a-f]{12}$/.test(x.h))).toBe(true);
  });
  it("보드 1,351장 = 홈 소재 수(manifest 기준 boardCount)와 같다", () => {
    const board = b.json.board;
    expect(board.count).toBe(board.items.length);
    expect(tally(board.items)).toEqual({ "blog-image": 721, keyframe: 384, "text-frame": 120, slide: 106, "slide-video-poster": 12, cover: 8 });
    const index = loadSiteIndex();
    const r = defaultMediaResolver(index.root);
    if (r instanceof ManifestMediaResolver) expect(boardCount(r.manifest.sources, (id) => r.manifest.media[id]?.recipe)).toBe(board.count);
    expect(siteData("/contents-wiki/").posts.length).toBe(57);
  });
  it("파일: gzip을 풀면 같은 JSON, versions는 sha256 앞 8자", () => {
    const posts = b.files.get("posts.vpe")!;
    expect([posts[0], posts[1]]).toEqual([0x1f, 0x8b]);
    expect(JSON.parse(gunzipSync(posts).toString("utf8")).posts.length).toBe(57);
    const v = JSON.parse(new TextDecoder().decode(b.files.get("versions.json")!));
    expect(Object.keys(v).sort()).toEqual(["board", "graph", "posts", "search"]);
    expect(v.posts).toMatch(/^[0-9a-f]{8}$/);
  });
  it("보드 경로는 모두 같은 데이터의 게시물에 속한다", () => {
    const stems = new Set(b.json.posts.posts.map((p) => p.stem));
    expect(b.json.board.items.every((it) => stems.has(it.stem) && it.path.startsWith(`raw/`))).toBe(true);
    expect(new Set(b.json.board.items.map((it) => it.path)).size).toBe(b.json.board.count);
  });
});

describe("cover 틀 sizes(8-3 A5)", () => {
  it("4:5 틀의 3:2 사진은 1.875배, 세로 사진·크기 모름은 그대로, 조건 안 길이는 그대로", () => {
    expect(coverSizes("(min-width: 80rem) 13rem, (min-width: 40rem) 30vw, 45vw", 1.25, 1500, 1000)).toBe("(min-width: 80rem) 24.4rem, (min-width: 40rem) 56.3vw, 84.4vw");
    expect(coverSizes("13rem", 1.25, 800, 1000)).toBe("13rem");
    expect(coverSizes("48px", 1.25, null, null)).toBe("48px");
    expect(coverSizes("48px", 1, 1600, 900)).toBe("85.3px");
  });
});
