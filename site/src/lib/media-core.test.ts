// 미디어 규칙 시험 (06 4.1 id·이름, 4.2 폭 단계·영상 크기, 4.3 원본 해시 목록)
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  RECIPES,
  MEDIA_ID_RE,
  mediaId,
  variantFile,
  plannedWidths,
  videoTargetSize,
  orientedSize,
  sourceRecipe,
  parseLfsList,
  posterCandidates,
  photoVariants,
  fallbackVariant,
  pickCover,
  pairRanks,
} from "./media-core.ts";

const OID = "88bbbb75156e2cdf150eb0ba64afd37b48a8cb6694f3138bbf30cb5a47ee6540";

describe("미디어 id (06 4.1)", () => {
  it("sha256(oid + \\0 + 레시피 이름 + 레시피 버전)의 앞 20자", () => {
    const expected = createHash("sha256").update(`${OID}\0photo1`).digest("hex").slice(0, 20);
    expect(mediaId(OID, RECIPES.photo)).toBe(expected);
    expect(mediaId(OID, RECIPES.photo)).toMatch(MEDIA_ID_RE);
  });

  it("같은 원본이라도 레시피·버전이 다르면 id가 다르다(캐시·브라우저 캐시가 갈림)", () => {
    const a = mediaId(OID, RECIPES.photo);
    expect(mediaId(OID, RECIPES.frame)).not.toBe(a);
    expect(mediaId(OID, { ...RECIPES.photo, version: "2" })).not.toBe(a);
  });

  it("결정적이다: 같은 입력은 같은 id", () => {
    expect(mediaId(OID, RECIPES.video)).toBe(mediaId(OID, RECIPES.video));
  });

  it("oid 형식이 아니면 던진다", () => {
    expect(() => mediaId("abc", RECIPES.photo)).toThrow();
    expect(() => mediaId(OID.toUpperCase(), RECIPES.photo)).toThrow();
  });

  it("공개 파일 이름 {id}-{변형}에는 원래 경로·stem이 없다", () => {
    const id = mediaId(OID, RECIPES.photo);
    expect(variantFile(id, "960.avif")).toBe(`${id}-960.avif`);
    expect(variantFile(id, "960.avif")).toMatch(/^[0-9a-f]{20}-960\.avif$/);
  });
});

describe("레시피 고르기 (06 4.1 원본 목록)", () => {
  it.each([
    ["images/001.jpg", "photo"],
    ["images/03.webp", "photo"],
    ["images/013.gif", "gif"],
    ["cover.jpg", "photo"],
    ["video-01/thumbnail.jpg", "photo"],
    ["keyframes/scene-01.jpg", "frame"],
    ["keyframes/scene-07-t07.61.jpg", "frame"],
    ["video-02/keyframes/scene-03.jpg", "frame"],
    ["slide-18/keyframes/scene-01.jpg", "frame"],
    ["video.mp4", "video"],
    ["video-03/video.mp4", "video"],
    ["slide-18/video.mp4", "video"],
    ["page-full.png", "page-full"],
  ])("%s → %s", (rel, recipe) => {
    expect(sourceRecipe(rel)).toBe(recipe);
  });

  it.each(["contact-sheet.jpg", "clips/scene-01.mp4", "video-01/clips/scene-02.mp4", "audio.m4a", "source/gallery-dl.json", "meta.json", "ocr.json", "transcript.srt"])(
    "쓰지 않는 파일: %s",
    (rel) => {
      expect(sourceRecipe(rel)).toBeNull();
    },
  );
});

describe("폭 단계 (06 4.2)", () => {
  it("원본 폭이 앞 단계 이하이면 그 단계를 만들지 않는다: 900px → 480, 900", () => {
    expect(plannedWidths(900, [480, 960, 1600])).toEqual([
      [480, 480],
      [960, 900],
    ]);
  });
  it("큰 원본은 세 단계 모두", () => {
    expect(plannedWidths(3024, [480, 960, 1600])).toEqual([
      [480, 480],
      [960, 960],
      [1600, 1600],
    ]);
  });
  it("작은 원본(390)도 첫 단계는 만들되 확대하지 않는다", () => {
    expect(plannedWidths(390, [480, 960])).toEqual([[480, 390]]);
  });
  it("경계: 원본 960이면 1600을 만들지 않는다", () => {
    expect(plannedWidths(960, [480, 960, 1600]).map((x) => x[0])).toEqual([480, 960]);
  });
  it("EXIF 방향 5~8은 가로·세로를 바꾼다", () => {
    expect(orientedSize(4032, 3024, 6)).toEqual([3024, 4032]);
    expect(orientedSize(4032, 3024, 1)).toEqual([4032, 3024]);
    expect(orientedSize(4032, 3024)).toEqual([4032, 3024]);
  });
});

describe("영상 크기 (06 4.2)", () => {
  it("짧은 변 ≤ 720, 비율 유지, 짝수", () => {
    expect(videoTargetSize(1080, 1920)).toEqual([720, 1280]);
    expect(videoTargetSize(1920, 1080)).toEqual([1280, 720]);
    expect(videoTargetSize(1080, 1350)).toEqual([720, 900]);
  });
  it("확대하지 않는다", () => {
    expect(videoTargetSize(720, 960)).toEqual([720, 960]);
    expect(videoTargetSize(480, 854)).toEqual([480, 854]);
  });
  it("홀수 크기는 짝수로 맞춘다", () => {
    const [w, h] = videoTargetSize(1081, 1921);
    expect(w % 2).toBe(0);
    expect(h % 2).toBe(0);
  });
});

describe("원본 해시 목록", () => {
  it("git lfs ls-files -l 출력에서 경로 → oid", () => {
    const text = `${OID} * raw/blog/x/images/001.jpg\n${"a".repeat(64)} - raw/insta/y z/cover.jpg\n잘못된 줄\n`;
    const m = parseLfsList(text);
    expect(m.get("raw/blog/x/images/001.jpg")).toBe(OID);
    expect(m.get("raw/insta/y z/cover.jpg")).toBe("a".repeat(64));
    expect(m.size).toBe(2);
  });
});

describe("포스터 후보 (06 4.2)", () => {
  it("블로그 영상: thumbnail.jpg → 장면 1 키프레임", () => {
    expect(posterCandidates("video-01")).toEqual(["video-01/thumbnail.jpg", "video-01/keyframes/scene-01.jpg"]);
  });
  it("릴스: cover.jpg가 장면 1보다 먼저", () => {
    expect(posterCandidates(".")).toEqual(["thumbnail.jpg", "cover.jpg", "cover.webp", "keyframes/scene-01.jpg"]);
  });
});

describe("변형 고르기", () => {
  const m = { v: { "480.avif": [480, 640], "960.avif": [900, 1200], "480.webp": [480, 640], "960.webp": [900, 1200] } as Record<string, [number, number]> };
  it("형식별로 폭 오름차순", () => {
    expect(photoVariants(m, "avif").map((x) => x.w)).toEqual([480, 900]);
  });
  it("대체 변형은 960 WebP, 없으면 가장 큰 WebP", () => {
    expect(fallbackVariant(m)?.name).toBe("960.webp");
    expect(fallbackVariant({ v: { "480.webp": [390, 520], "480.avif": [390, 520] } })?.name).toBe("480.webp");
    expect(fallbackVariant({ v: { "720.mp4": [720, 1280] } })).toBeNull();
  });
  it("page-full 타일은 사진 변형에 섞이지 않는다", () => {
    expect(photoVariants({ v: { "t01.webp": [390, 2048] } }, "webp")).toEqual([]);
  });
});

describe("카드 표지와 짝 (7-8, 8-3 C5)", () => {
  const reps = [{ p: "a", text: true }, { p: "b", text: false }, { p: "c", text: true }, { p: "d", text: false }];
  it("글자 없는 컷 먼저, 짝의 둘째는 다음 후보, 모자라면 첫 후보", () => {
    expect(pickCover(reps)?.p).toBe("b");
    expect(pickCover(reps, 1)?.p).toBe("d");
    expect(pickCover(reps, 2)?.p).toBe("a");
    expect(pickCover([{ p: "x", text: false }], 1)?.p).toBe("x");
    expect(pickCover([])).toBeNull();
  });
  it("짝 순서: 같은 사람·같은 협찬 번호에 플랫폼이 둘 이상일 때만, 게시일 → stem 순", () => {
    const r = pairRanks([
      { id: "20260628-insta-a-X", date: "2026-06-28", influencer: "a", campaign: 3, platform: "insta" },
      { id: "20260628-blog-a-1", date: "2026-06-28", influencer: "a", campaign: 3, platform: "blog" },
      { id: "20260101-blog-b-1", date: "2026-01-01", influencer: "b", campaign: 4, platform: "blog" },
      { id: "20260102-blog-b-2", date: "2026-01-02", influencer: "b", campaign: 4, platform: "blog" },
      { id: "20260103-insta-c-Y", date: "2026-01-03", influencer: "c", campaign: null, platform: "insta" },
    ]);
    expect([...r]).toEqual([["20260628-blog-a-1", 0], ["20260628-insta-a-X", 1]]);
  });
});
