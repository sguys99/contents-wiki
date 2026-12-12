// zod 스키마 시험 (03 11절 "스키마가 schema.md와 같음": 키마다 좋은 값·나쁜 값, 현재 위키 전체 통과)
import { describe, expect, it } from "vitest";
import { SCHEMAS, company, draft, influencer, overview, post, product } from "./schemas.ts";
import { loadSiteIndex } from "./wiki-index.ts";

const goodPost = () => ({
  type: "post",
  title: "올리브오일 한 스푼으로 완성하는 토마토 샐러드",
  short_title: "토마토 샐러드",
  stem: "20251020-blog-spspxm123-224054896987",
  platform: "blog",
  format: "blog-post",
  url: "https://m.blog.naver.com/PostView.naver?blogId=spspxm123&logNo=224054896987",
  published_at: new Date("2025-10-20T00:00:00Z"), // Astro YAML은 따옴표 없는 날짜를 Date로 읽는다
  collected_at: "2026-12-10",
  date_source: "published",
  influencer: "[[wiki/influencers/spspxm123]]",
  products: ["trofico-4drops"],
  content_type: "recipe",
  tags: ["샐러드", "드레싱"],
  dish: "올리브오일 토마토 샐러드",
  campaign_no: 1,
  route: "네이버 카페",
  sponsored_qty: 2,
  notion_url: "https://app.notion.com/p/0123456789abcdef0123456789abcdef",
  disclosure: true,
  metrics: { likes: 120, comments: 15, views: null },
  raw: "raw/blog/20251020-blog-spspxm123-224054896987/",
});
const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => expect(s.safeParse(v).success).toBe(true);
const bad = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => expect(s.safeParse(v).success).toBe(false);
const with_ = (patch: Record<string, unknown>) => ({ ...goodPost(), ...patch });

describe("게시물", () => {
  it("schema.md 예시는 통과, 날짜는 YYYY-MM-DD 문자열로", () => {
    const r = post.safeParse(goodPost());
    expect(r.success).toBe(true);
    expect(r.success && r.data.published_at).toBe("2025-10-20");
  });
  it("short_title 없음·null·25자·따옴표·느낌표·이모지·앞뒤 공백은 실패(L30)", () => {
    const { short_title: _omit, ...rest } = goodPost();
    bad(post, rest);
    bad(post, with_({ short_title: null }));
    bad(post, with_({ short_title: "가".repeat(25) }));
    ok(post, with_({ short_title: "가".repeat(24) }));
    bad(post, with_({ short_title: '"토마토"' }));
    bad(post, with_({ short_title: "토마토!" }));
    bad(post, with_({ short_title: "토마토 🍅" }));
    bad(post, with_({ short_title: " 토마토" }));
  });
  it("정의되지 않은 키는 실패(L2), null 허용 키도 키는 있어야 한다", () => {
    bad(post, with_({ extra: 1 }));
    const { route: _r, ...noRoute } = goodPost();
    bad(post, noRoute);
  });
  it("허용값", () => {
    bad(post, with_({ platform: "youtube" }));
    bad(post, with_({ content_type: "ad" }));
    bad(post, with_({ tags: ["#샐러드"] }));
    bad(post, with_({ tags: ["a", "a"] }));
    bad(post, with_({ influencer: "[[wiki/influencers/x|별칭]]" }));
    bad(post, with_({ metrics: { likes: 1, comments: 1 } }));
    bad(post, with_({ campaign_no: 0 }));
    bad(post, with_({ disclosure: 1 }));
    bad(post, with_({ stem: "20251020-blog-SPSPXM123-224054896987" }));
  });
  it("조건부 규칙 C1~C6, C8", () => {
    bad(post, with_({ dish: null })); // C1 recipe
    ok(post, with_({ dish: null, content_type: "review" }));
    bad(post, with_({ format: "reel" })); // C2
    bad(post, with_({ date_source: "collected" })); // C4: published_at != collected_at
    bad(post, with_({ published_at: "2025-10-21" })); // C5
    bad(post, with_({ raw: "raw/blog/other/" })); // C6
    bad(post, with_({ notion_url: null })); // C8
    ok(post, with_({ notion_url: null, campaign_no: null, route: null, sponsored_qty: null }));
  });
  it("인스타 shortcode 대소문자·하이픈", () => {
    ok(
      post,
      with_({
        stem: "20260306-insta-lalajipbop-DVi-5NAEtK2",
        platform: "insta",
        format: "reel",
        published_at: "2026-03-06",
        raw: "raw/insta/20260306-insta-lalajipbop-DVi-5NAEtK2/",
        url: "https://www.instagram.com/reel/DVi-5NAEtK2/",
      }),
    );
  });
});

describe("허브·종합·회사·초안", () => {
  it("인플루언서: handles 둘 다 null이면 실패(L14)", () => {
    ok(influencer, { type: "influencer", slug: "kim-hyunhak", display_name: null, handles: { blog: "kim-hyunhak", insta: null } });
    bad(influencer, { type: "influencer", slug: "x", display_name: null, handles: { blog: null, insta: null } });
    bad(influencer, { type: "influencer", slug: "X", display_name: null, handles: { blog: "X", insta: null } });
  });
  it("제품: prices 키 == sizes(L16), category 2값", () => {
    const p = { type: "product", slug: "trofico-4drops", brand: "Trofico (4Drops)", name: "4DROPS", category: "엑스트라버진 올리브오일", sizes: ["100ml", "500ml"], prices: { "100ml": 24500, "500ml": 87500 }, aliases: ["트로피코"], notion_tag: "트로피코" };
    ok(product, p);
    bad(product, { ...p, prices: { "100ml": 24500 } });
    bad(product, { ...p, category: "식초" });
    bad(product, { ...p, aliases: [] });
  });
  it("종합: sources는 stem 1개 이상, 중복 없음", () => {
    const o = { type: "overview", title: "레시피 모음", updated_at: "2026-12-11", sources: ["20251020-blog-spspxm123-224054896987"] };
    ok(overview, o);
    bad(overview, { ...o, sources: [] });
    bad(overview, { ...o, sources: ["x"] });
  });
  it("회사: sources는 references/로 시작", () => {
    const c = { type: "company", slug: "vanaplace", name: "VANAPLACE", updated_at: "2026-12-09", sources: ["references/a.pdf"] };
    ok(company, c);
    bad(company, { ...c, sources: ["wiki/a.md"] });
  });
  it("초안: status draft, output 허용값", () => {
    const d = { type: "draft", output: "carousel", products: [], topic: "t", created_at: "2026-12-11", status: "draft", handoff: "h" };
    ok(draft, d);
    bad(draft, { ...d, status: "done" });
    bad(draft, { ...d, output: "video" });
  });
});

describe("현재 위키 전체", () => {
  it("101개 원본이 모두 스키마를 통과한다", () => {
    const index = loadSiteIndex({ fresh: true });
    expect(index.entries.length).toBe(101);
    const failures = index.entries.flatMap((e) => {
      const r = SCHEMAS[e.collection].safeParse(e.data);
      return r.success ? [] : [`${e.file}: ${r.error.issues.map((i) => i.message).join(", ")}`];
    });
    expect(failures).toEqual([]);
  });
});
