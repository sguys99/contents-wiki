// 미디어 해석기와 파생본 목록 시험 (06 4절, 03 4절 임베드·E2, 03 6.5 상세 데이터)
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ManifestMediaResolver, SourceOnlyMediaResolver, defaultMediaResolver, mediaUrl } from "./media.ts";
import type { MediaManifest } from "./media-core.ts";
import { createVpRenderer } from "./markdown.ts";
import { postMediaData, sceneOcr, jsonIsland } from "./post-media.ts";
import { type IndexEntry, indexFromEntries } from "./wiki-index.ts";

const BASE = "/contents-wiki/";
const STEM = "20260306-insta-lalajipbop-DVi-5NAEtK2";
const BLOG = "20251026-blog-flysteady_0127-224054431966";
const RAW = `raw/insta/${STEM}`;
const BRAW = `raw/blog/${BLOG}`;
const ID = (n: number) => n.toString(16).padStart(20, "0");

const manifest: MediaManifest = {
  version: 1,
  tools: { sharp: "0.35.6" },
  sources: {
    [`${RAW}/cover.jpg`]: ID(1),
    [`${RAW}/video.mp4`]: ID(2),
    [`${RAW}/keyframes/scene-01.jpg`]: ID(3),
    [`${BRAW}/images/001.jpg`]: ID(4),
    [`${BRAW}/images/013.gif`]: ID(5),
    [`${BRAW}/page-full.png`]: ID(6),
    "site/src/assets/products/vassilakis-0000000000.webp": ID(7),
  },
  media: {
    [ID(1)]: { recipe: "photo", w: 720, h: 1280, v: { "480.avif": [480, 853], "960.avif": [720, 1280], "480.webp": [480, 853], "960.webp": [720, 1280] } },
    [ID(2)]: { recipe: "video", w: 720, h: 1280, v: { "720.mp4": [720, 1280] }, poster: ID(1), duration: 36.5 },
    [ID(3)]: { recipe: "frame", w: 480, h: 853, v: { "480.avif": [480, 853], "960.avif": [720, 1280], "480.webp": [480, 853] } },
    [ID(4)]: { recipe: "photo", w: 900, h: 1200, v: { "480.avif": [480, 640], "960.avif": [900, 1200], "480.webp": [480, 640], "960.webp": [900, 1200] } },
    [ID(5)]: { recipe: "gif", w: 480, h: 360, animated: true, v: { "480.avif": [480, 360], "480.webp": [480, 360], "960.mp4": [640, 480] } },
    [ID(6)]: { recipe: "page-full", w: 390, h: 5000, tiles: 3, v: { "t01.webp": [390, 2048], "t02.webp": [390, 2048], "t03.webp": [390, 904] } },
    [ID(7)]: { recipe: "photo", w: 960, h: 1440, v: { "480.avif": [480, 720], "960.avif": [960, 1440], "1600.avif": [1600, 2400], "480.webp": [480, 720], "960.webp": [960, 1440] } },
  },
};
const photos = { "references/img/Vassilakis/EG200.jpg": "site/src/assets/products/vassilakis-0000000000.webp" };

let root: string;
let resolver: ManifestMediaResolver;

const entry = (collection: IndexEntry["collection"], id: string, data: Record<string, unknown>): IndexEntry => ({
  collection,
  id,
  file: `wiki/${collection}/${id}.md`,
  data,
  body: "",
});

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "vp-media-"));
  const put = (rel: string, content = "x") => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), content);
  };
  put(`${RAW}/cover.jpg`);
  put(`${RAW}/video.mp4`);
  put(`${RAW}/keyframes/scene-01.jpg`);
  put(`${RAW}/scenes.json`, JSON.stringify([{ id: 1, start: 0, end: 3.4, keyframe: "keyframes/scene-01.jpg", keyframe_time: 1.7, clip: "clips/scene-01.mp4", text_frames: [{ time: 2, path: "keyframes/scene-01-t02.00.jpg" }] }]));
  put(`${RAW}/ocr.json`, JSON.stringify({ engine: "x", items: { "keyframes/scene-01.jpg": { text: "EG200\n올리브", lines: [{ bbox: [0] }] }, "keyframes/scene-01-t02.00.jpg": { text: "올리브\n토마토" } } }));
  put(`${RAW}/meta.json`, JSON.stringify({ stem: STEM, platform: "insta", format: "reel", media: [{ dir: ".", duration: 36.53, width: 1080, height: 1920 }], source_url: "https://example.invalid/x" }));
  put(`${BRAW}/images/001.jpg`);
  put(`${BRAW}/images/013.gif`);
  put(`${BRAW}/images/002.jpg`); // 목록에 없는 원본(파생본 없음)
  put(`${BRAW}/page-full.png`);
  put(`${BRAW}/ocr.json`, JSON.stringify({ items: { "images/001.jpg": { text: "글자" } } }));
  put(`${BRAW}/meta.json`, JSON.stringify({ stem: BLOG, platform: "blog", images: [{ file: "images/001.jpg", src: "https://mblogthumb-phinf.pstatic.net/x.jpg" }, { file: "images/013.gif" }] }));
  put("site/src/assets/products/vassilakis-0000000000.webp");
  resolver = new ManifestMediaResolver(root, manifest, photos);
});

describe("ManifestMediaResolver", () => {
  it("raw 원본 → id·기본 크기·변형 단계", () => {
    const r = resolver.resolveRaw(`${BRAW}/images/001.jpg`)!;
    expect(r.id).toBe(ID(4));
    expect([r.width, r.height]).toEqual([900, 1200]);
    expect(r.variants).toEqual(["480", "960"]);
    expect(r.kind).toBe("image");
  });

  it("목록에 없는 원본은 null(E2): 원본 파일이 있어도 파생본이 없으면", () => {
    expect(resolver.resolveRaw(`${BRAW}/images/002.jpg`)).toBeNull();
    expect(resolver.resolveRaw(`${BRAW}/images/999.jpg`)).toBeNull();
  });

  it("미디어가 아닌 경로는 null", () => {
    expect(resolver.resolveRaw(`${RAW}/scenes.json`)).toBeNull();
  });

  it("제품 사진: references 경로 → 커밋된 축소본 → id. 원래 경로는 source로만", () => {
    const r = resolver.resolveProductPhoto("references/img/Vassilakis/EG200.jpg")!;
    expect(r.id).toBe(ID(7));
    expect(r.kind).toBe("product-photo");
    expect(r.source).toBe("references/img/Vassilakis/EG200.jpg");
    expect(resolver.resolveProductPhoto("references/img/Vassilakis/없음.jpg")).toBeNull();
  });

  it("byId로 포스터를 따라간다", () => {
    expect(resolver.byId(ID(2))?.poster).toBe(ID(1));
    expect(resolver.byId("f".repeat(20))).toBeNull();
  });
});

describe("기본 해석기", () => {
  it("파생본 목록이 없으면 원본 확인만, 생기면 목록 해석기", () => {
    const r2 = mkdtempSync(path.join(tmpdir(), "vp-media-d-"));
    expect(defaultMediaResolver(r2)).toBeInstanceOf(SourceOnlyMediaResolver);
    mkdirSync(path.join(r2, "site", "src", "data"), { recursive: true });
    writeFileSync(path.join(r2, "site", "src", "data", "media-manifest.json"), JSON.stringify(manifest));
    expect(defaultMediaResolver(r2)).toBeInstanceOf(ManifestMediaResolver);
  });

  it("SourceOnly: 대응 표가 있으면 축소본 파일까지 있어야 한다", () => {
    const r3 = mkdtempSync(path.join(tmpdir(), "vp-media-s-"));
    mkdirSync(path.join(r3, "site", "src", "data"), { recursive: true });
    writeFileSync(path.join(r3, "site", "src", "data", "product-photos.json"), JSON.stringify(photos));
    expect(new SourceOnlyMediaResolver(r3).resolveProductPhoto("references/img/Vassilakis/EG200.jpg")).toBeNull();
    mkdirSync(path.join(r3, "site", "src", "assets", "products"), { recursive: true });
    writeFileSync(path.join(r3, photos["references/img/Vassilakis/EG200.jpg"]), "x");
    expect(new SourceOnlyMediaResolver(r3).resolveProductPhoto("references/img/Vassilakis/EG200.jpg")).not.toBeNull();
  });
});

describe("변환기 출력 (파생본 목록 해석기)", () => {
  async function render(md: string) {
    const index = indexFromEntries(
      [
        entry("posts", STEM, { short_title: "토마토 샐러드", raw: `${RAW}/`, platform: "insta" }),
        entry("posts", BLOG, { short_title: "브런치", raw: `${BRAW}/`, platform: "blog" }),
        entry("products", "vassilakis-eg200", { slug: "vassilakis-eg200", brand: "Vassilakis", name: "EG200", category: "엑스트라버진 올리브오일" }),
      ],
      "00112233445566778899aabbccddeeff",
      root,
    );
    const issues: string[] = [];
    const r = await createVpRenderer({ base: BASE, index, media: resolver, onIssue: (i) => issues.push(`${i.rule} ${i.message}`) });
    return { html: (await r.render(md)).code, issues };
  }

  it("<picture>: srcset 폭은 파생본 실제 폭(900px 원본의 960 변형 = 900w), img 크기는 WebP 960 실제 크기", async () => {
    const { html, issues } = await render(`![[${BRAW}/images/001.jpg]]`);
    expect(issues).toEqual([]);
    expect(html).toContain(`srcset="${BASE}m/${ID(4)}-480.avif 480w, ${BASE}m/${ID(4)}-960.avif 900w"`);
    expect(html).toContain(`src="${BASE}m/${ID(4)}-960.webp"`);
    expect(html).toContain('width="900" height="1200"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
    expect(html).toContain(`data-media="${ID(4)}"`);
    expect(html).toContain('alt="이미지 001, 브런치"');
    expect(html).not.toContain("raw/");
  });

  it("움직이는 GIF: <video> 루프(소리 없음, preload none, 포스터 = 정지 화면), autoplay 대신 data-gif", async () => {
    const { html, issues } = await render(`![[${BRAW}/images/013.gif]]`);
    expect(issues).toEqual([]);
    expect(html).toMatch(/<video class="frame gif" muted loop playsinline preload="none" poster="[^"]+-480\.webp" width="640" height="480" style="--vw:640px" aria-label="이미지 013, 브런치" data-gif="" data-media="[0-9a-f]{20}">/);
    expect(html).toContain(`<source src="${BASE}m/${ID(5)}-960.mp4" type="video/mp4">`);
    expect(html).not.toContain("autoplay");
  });

  it("파생본 목록에 없는 임베드는 E2", async () => {
    const { issues } = await render(`![[${BRAW}/images/002.jpg]]`);
    expect(issues.map((i) => i.slice(0, 2))).toEqual(["E2"]);
  });

  it("미디어 칸 버튼·클립·원문 캡처 버튼은 data-media=id(원본 경로 없음)", async () => {
    const { html } = await render(`[[${RAW}/cover.jpg]] [[${RAW}/clips/scene-01.mp4|클립 1]] [[${BRAW}/page-full.png]]`);
    expect(html).toContain(`data-media="${ID(1)}">표지</button>`);
    expect(html).toContain(`data-media="${ID(2)}" data-t="0">클립 1</button>`);
    expect(html).toContain(`data-media="${ID(6)}">원문 전체 캡처</button>`);
    expect(html).not.toContain("data-media-src");
  });

  it("제품 사진 임베드: 1600 AVIF까지, 대체 텍스트 '{제품} 제품 사진'", async () => {
    const r = await createVpRenderer({
      base: BASE,
      index: indexFromEntries([entry("products", "vassilakis-eg200", { slug: "vassilakis-eg200", brand: "Vassilakis", name: "EG200" })], "00112233445566778899aabbccddeeff", root),
      media: resolver,
      file: "wiki/products/vassilakis-eg200.md",
      onIssue: () => {},
    });
    const html = (await r.render("![[references/img/Vassilakis/EG200.jpg]]")).code;
    expect(html).toContain(`${ID(7)}-1600.avif 1600w`);
    expect(html).toContain('alt="EG200 제품 사진"');
    expect(html).not.toContain("references/");
  });
});

describe("게시물 상세 데이터 (03 6.5)", () => {
  it("릴스: 표지·영상·포스터·장면(키프레임 id, OCR 줄 중복 제거)", () => {
    const d = postMediaData(root, RAW, resolver);
    expect(d.stem).toBe(STEM);
    expect(d.cover).toEqual({ m: ID(1), w: 720, h: 1280 });
    expect(d.videos).toHaveLength(1);
    const v = d.videos[0];
    expect(v).toMatchObject({ dir: ".", label: "영상", m: ID(2), poster: ID(1), w: 720, h: 1280, duration: 36.5 });
    expect(v.scenes[0]).toEqual({ id: 1, start: 0, end: 3.4, kf: ID(3), ocr: "EG200\n올리브\n토마토" });
  });

  it("블로그: 이미지 순서·번호·OCR 유무, 원문 캡처 타일 수, 파생본 없는 원본은 뺀다", () => {
    const d = postMediaData(root, BRAW, resolver);
    expect(d.images).toEqual([
      { n: "001", m: ID(4), w: 900, h: 1200, ocr: true },
      { n: "013", m: ID(5), w: 480, h: 360, ocr: false },
    ]);
    expect(d.page_full).toEqual({ m: ID(6), tiles: 3 });
  });

  it("데이터에 원본 경로·원본 URL·OCR 좌표가 없다(03 5절, 11절 raw 필드 제한)", () => {
    const s = JSON.stringify([postMediaData(root, RAW, resolver), postMediaData(root, BRAW, resolver)]);
    expect(s).not.toMatch(/raw\/|pstatic|bbox|confidence|source_url|"vid"|\.jpg|\.mp4/);
  });

  it("JSON 섬 문자열은 </script>를 끊는다", () => {
    expect(jsonIsland({ a: "</script><!--" })).toBe('{"a":"\\u003c/script>\\u003c!--"}');
  });

  it("sceneOcr: 빈 값은 null", () => {
    expect(sceneOcr([undefined, " ", ""])).toBeNull();
  });
});

describe("주소", () => {
  it("/m/{id}-{변형}.{확장자}, base 끝 / 유무와 관계없이", () => {
    expect(mediaUrl("/contents-wiki", ID(1), "960", "avif")).toBe(`/contents-wiki/m/${ID(1)}-960.avif`);
    expect(mediaUrl(BASE, ID(1), "t01", "webp")).toBe(`${BASE}m/${ID(1)}-t01.webp`);
  });
});
