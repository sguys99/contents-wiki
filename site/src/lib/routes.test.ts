// 경로 표 시험 (03 11절 "해시 계산", 01 9절 "h 재현")
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RouteError, buildRouteTable, loadPathSalt, pageHref, pathHash, withBase } from "./routes.ts";
import { loadSiteIndex } from "./wiki-index.ts";

const SALT = "00112233445566778899aabbccddeeff";
const REEL = "20260306-insta-lalajipbop-DVi-5NAEtK2";

describe("pathHash", () => {
  it("고정 벡터: Python hashlib로 따로 계산한 값과 같다", () => {
    // python3: hashlib.sha256(("vp-path-v1\0" + salt + "\0" + key).encode()).hexdigest()[:12]
    expect(pathHash(SALT, "posts", REEL)).toBe("3dbcf10cd361");
    expect(pathHash(SALT, "influencers", "byobyoblog")).toBe("fb7fe493f338");
  });

  it("브라우저 WebCrypto(crypto.subtle)로 계산해도 같다", async () => {
    const bytes = new TextEncoder().encode(`vp-path-v1\0${SALT}\0posts/${REEL}`);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const hex = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 12);
    expect(hex).toBe(pathHash(SALT, "posts", REEL));
  });

  it("인스타 shortcode 대소문자를 지킨다: 대소문자만 다른 id는 다른 h", () => {
    expect(pathHash(SALT, "posts", REEL.toLowerCase())).toBe("20e64cb863c2");
    expect(pathHash(SALT, "posts", REEL)).not.toBe(pathHash(SALT, "posts", REEL.toLowerCase()));
  });

  it("컬렉션이 다르면 같은 id라도 다른 h", () => {
    expect(pathHash(SALT, "influencers", "x")).not.toBe(pathHash(SALT, "products", "x"));
  });

  it("소금이 바뀌면 h가 바뀐다", () => {
    expect(pathHash("ffeeddccbbaa99887766554433221100", "posts", REEL)).not.toBe(pathHash(SALT, "posts", REEL));
  });

  it("12자 소문자 16진", () => {
    expect(pathHash(SALT, "drafts", "20261211-carousel-vassilakis-eg200-mg200")).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe("buildRouteTable", () => {
  const items = [
    { collection: "posts" as const, id: REEL },
    { collection: "influencers" as const, id: "lalajipbop" },
    { collection: "company" as const, id: "vanaplace" },
  ];

  it("정방향·역방향 표가 맞물린다", () => {
    const t = buildRouteTable(items, SALT);
    expect(t.byKey.size).toBe(3);
    for (const [key, h] of t.byKey) {
      const back = t.byHash.get(h)!;
      expect(`${back.collection}/${back.id}`).toBe(key);
    }
    expect(t.byKey.get(`posts/${REEL}`)).toBe("3dbcf10cd361");
  });

  it("같은 h가 두 항목에 나오면 E8", () => {
    const constant = () => "aaaaaaaaaaaa";
    expect(() => buildRouteTable(items.slice(0, 2), SALT, constant)).toThrow(/aaaaaaaaaaaa/);
    try {
      buildRouteTable(items.slice(0, 2), SALT, constant);
    } catch (e) {
      expect((e as RouteError).rule).toBe("E8");
    }
  });

  it("같은 컬렉션에서 대소문자만 다른 id는 E4", () => {
    try {
      buildRouteTable([{ collection: "posts", id: REEL }, { collection: "posts", id: REEL.toLowerCase() }], SALT);
      expect.unreachable();
    } catch (e) {
      expect((e as RouteError).rule).toBe("E4");
    }
  });

  it("형식이 틀린 소금은 E8", () => {
    expect(() => buildRouteTable(items, "not-a-salt")).toThrow(RouteError);
  });
});

describe("loadPathSalt", () => {
  const fixture = (content: string | null) => {
    const root = mkdtempSync(path.join(tmpdir(), "vp-salt-"));
    mkdirSync(path.join(root, "site", "crypto"), { recursive: true });
    if (content !== null) writeFileSync(path.join(root, "site", "crypto", "paths.json"), content);
    return root;
  };
  it("정상 파일", () => expect(loadPathSalt(fixture(JSON.stringify({ v: 1, pathSalt: SALT })))).toBe(SALT));
  it("파일 없음 → E8", () => expect(() => loadPathSalt(fixture(null))).toThrow(/paths\.json/));
  it("짧은 소금 → E8", () => expect(() => loadPathSalt(fixture(JSON.stringify({ v: 1, pathSalt: "abc" })))).toThrow(RouteError));
  it("대문자 16진 → E8", () => expect(() => loadPathSalt(fixture(JSON.stringify({ v: 1, pathSalt: SALT.toUpperCase() })))).toThrow(RouteError));
  it("레포의 실제 paths.json은 형식이 맞다", () => expect(loadPathSalt()).toMatch(/^[0-9a-f]{32}$/));
});

describe("실제 위키 경로 표", () => {
  it("101개 모두 다른 h, id는 파일명 원형", () => {
    const index = loadSiteIndex({ fresh: true });
    expect(index.routes.byHash.size).toBe(index.entries.length);
    const reel = index.entries.find((e) => e.id === REEL);
    expect(reel?.collection).toBe("posts");
    expect(index.entries.some((e) => /[A-Z]/.test(e.id))).toBe(true);
  });
});

describe("주소 잇기", () => {
  it("base 끝 슬래시 유무와 관계없이 같다", () => {
    expect(withBase("/contents-wiki-site", "posts/")).toBe("/contents-wiki-site/posts/");
    expect(withBase("/contents-wiki-site/", "/posts/")).toBe("/contents-wiki-site/posts/");
    expect(pageHref("/b/", "3dbcf10cd361")).toBe("/b/p/3dbcf10cd361/");
  });
});
