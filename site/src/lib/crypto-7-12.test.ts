// 7-12 로그인과 암호화: 봉투(VPE1)·키 유도·결정성·변조·키 보관·실패 대기·부트 스크립트·encrypt.mjs 변환·복사 표기
import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import {
  FLAG_GZIP,
  FLAG_PAGE,
  HEAD_LEN,
  VERIFIER_PATH,
  VpeError,
  b64decode,
  b64encode,
  b64url,
  deriveEncKey,
  importDecryptKey,
  isEnvelope,
  kidOf,
  logicalPathOf,
  openEnvelope,
  parseHead,
  utf8,
  type KdfParams,
} from "./vpe.ts";
import { ENV_NAME, buildKeys, gzipStable, makeVerifier, readPassword, seal, sealData, sealPage } from "./vpe-build.ts";
import {
  FAILS_NAME,
  KEY_NAME,
  LOCK_MS,
  PICKS_NAME,
  REMEMBER_MS,
  addFail,
  clearKey,
  lockLeft,
  loginUrl,
  logoutClear,
  makeRecord,
  readFails,
  readKey,
  safeNext,
  saveKey,
  type Store,
  type Stores,
} from "./keystore.ts";
import { gateScript } from "./boot.ts";
import { plainRefs, quoteCopyText, rowCopyText } from "./remark-vp-blocks.ts";
import { maskInternal } from "./remark-vp-wiki.ts";
import { cspFor, inlineScriptHashes, logicalOf, protectPage, protectLogin, decodeEntities } from "../../scripts/encrypt.mjs";

// 시험은 반복 횟수를 줄여 빠르게 돈다(형식·흐름은 같다). 600,000회는 audit-dist가 실제 빌드에서 확인한다
const SALT = b64encode(new Uint8Array(16).map((_, i) => i * 7 + 1));
const KDF: KdfParams = { v: 1, kdf: "PBKDF2-SHA256", iter: 1000, salt: SALT, kid: "" };
const te = new TextEncoder();

async function keys(pw = "pw-test", id = "admin") {
  const kdf = { ...KDF, kid: await kidOf(b64decode(SALT)) };
  return { kdf, k: await buildKeys(pw, kdf, id) };
}

describe("바이트 도우미", () => {
  it("base64·base64url 왕복", () => {
    const b = new Uint8Array(300).map((_, i) => (i * 37) & 255);
    expect(b64decode(b64encode(b))).toEqual(b);
    expect(b64decode(b64url(b))).toEqual(b);
    expect(b64url(b)).not.toMatch(/[+/=]/);
  });
  it("kid는 salt에서 정해지는 16진 8자", async () => {
    const k = await kidOf(b64decode(SALT));
    expect(k).toMatch(/^[0-9a-f]{8}$/);
    expect(await kidOf(b64decode(SALT))).toBe(k);
    expect(await kidOf(new Uint8Array(16))).not.toBe(k);
  });
  it("논리 경로", () => {
    expect(logicalPathOf("/contents-wiki-site/p/abc123abc123/", "/contents-wiki-site/")).toBe("/p/abc123abc123/");
    expect(logicalPathOf("/contents-wiki-site/posts", "/contents-wiki-site")).toBe("/posts/");
    expect(logicalPathOf("/contents-wiki-site/", "/contents-wiki-site/")).toBe("/");
    expect(logicalPathOf("/contents-wiki-site/guide/index.html", "/contents-wiki-site/")).toBe("/guide/");
    expect(logicalOf("index.html")).toBe("/");
    expect(logicalOf(path.join("p", "0123456789ab", "index.html"))).toBe("/p/0123456789ab/");
  });
});

describe("봉투 VPE1", () => {
  it("머리 22바이트: 매직·버전·플래그·kid·IV", async () => {
    const { k } = await keys();
    const env = await seal(k, te.encode("hello"), "/_data/x.vpe", FLAG_GZIP);
    expect(isEnvelope(env)).toBe(true);
    expect(utf8(env.subarray(0, 4))).toBe("VPE1");
    expect(env[4]).toBe(1);
    const h = parseHead(env);
    expect(h.flags).toBe(FLAG_GZIP);
    expect(h.kid).toBe(k.kid);
    expect(h.iv.length).toBe(12);
    expect(env.length).toBe(HEAD_LEN + 5 + 16);
  });

  it("왕복: 데이터(gzip)와 페이지", async () => {
    const { k } = await keys();
    const json = { posts: [1, 2, 3], t: "올리브오일" };
    const gz = gzipStable(te.encode(JSON.stringify(json)));
    const d = await sealData(k, gz, "/_data/posts.vpe");
    const key = await importDecryptKey(k.encRaw);
    expect(JSON.parse(utf8(await openEnvelope(key, d, "/_data/posts.vpe", k.kid)))).toEqual(json);
    const p = await sealPage(k, { title: "제목, VANAPLACE 위키", main: "<h1>본문</h1>" }, "/p/0123456789ab/");
    expect(parseHead(p).flags).toBe(FLAG_GZIP | FLAG_PAGE);
    expect(JSON.parse(utf8(await openEnvelope(key, p, "/p/0123456789ab/")))).toEqual({ title: "제목, VANAPLACE 위키", main: "<h1>본문</h1>" });
  });

  it("결정성: 같은 경로·평문이면 같은 바이트, 한 글자만 바뀌면 IV부터 다름", async () => {
    const { k } = await keys();
    const { k: k2 } = await keys(); // 키를 새로 유도해도 같다
    const a = await sealPage(k, { title: "t", main: "<p>같은 글</p>" }, "/p/aaaaaaaaaaaa/");
    const b = await sealPage(k2, { title: "t", main: "<p>같은 글</p>" }, "/p/aaaaaaaaaaaa/");
    expect(b).toEqual(a);
    const c = await sealPage(k, { title: "t", main: "<p>같은 글.</p>" }, "/p/aaaaaaaaaaaa/");
    expect(parseHead(c).iv).not.toEqual(parseHead(a).iv);
    const d = await sealPage(k, { title: "t", main: "<p>같은 글</p>" }, "/p/bbbbbbbbbbbb/");
    expect(parseHead(d).iv).not.toEqual(parseHead(a).iv);
  });

  it("gzip 머리 고정(mtime 0, OS 3)", () => {
    const g = gzipStable(te.encode("x".repeat(100)));
    expect([...g.subarray(4, 10)]).toEqual([0, 0, 0, 0, 2, 3]);
    expect(gzipStable(te.encode("x".repeat(100)))).toEqual(g);
    expect(gunzipSync(g).toString()).toBe("x".repeat(100));
  });

  it("틀린 비밀번호·아이디는 열리지 않는다(decrypt)", async () => {
    const { k, kdf } = await keys("right");
    const env = await sealData(k, gzipStable(te.encode("{}")), "/_data/board.vpe");
    for (const wrong of [await buildKeys("wrong", kdf), await buildKeys("right", kdf, "Admin")]) {
      await expect(openEnvelope(await importDecryptKey(wrong.encRaw), env, "/_data/board.vpe")).rejects.toMatchObject({ code: "decrypt" });
    }
  });

  it("변조·다른 경로는 열리지 않는다", async () => {
    const { k } = await keys();
    const key = await importDecryptKey(k.encRaw);
    const env = await sealPage(k, { title: "t", main: "본문 ".repeat(50) }, "/p/aaaaaaaaaaaa/");
    for (const at of [4, 5, 6, 10, 21, 22, 40, env.length - 1]) {
      const t = env.slice();
      t[at] ^= 1;
      await expect(openEnvelope(key, t, "/p/aaaaaaaaaaaa/")).rejects.toBeInstanceOf(VpeError);
    }
    await expect(openEnvelope(key, env, "/p/bbbbbbbbbbbb/")).rejects.toMatchObject({ code: "decrypt" });
    await expect(openEnvelope(key, env.subarray(0, 30), "/p/aaaaaaaaaaaa/")).rejects.toMatchObject({ code: "format" });
  });

  it("kid가 다르면 VpeError kid(비밀번호 변경)", async () => {
    const { k } = await keys();
    const env = await sealData(k, gzipStable(te.encode("{}")), "/_data/graph.vpe");
    await expect(openEnvelope(await importDecryptKey(k.encRaw), env, "/_data/graph.vpe", "00000000")).rejects.toMatchObject({ code: "kid" });
  });

  it("로그인 쪽 유도(deriveEncKey)와 빌드 쪽 K_enc가 같고, 검증값이 풀린다", async () => {
    const { k, kdf } = await keys("vp-pass");
    const login = await deriveEncKey("admin", "vp-pass", kdf);
    expect(login).toEqual(k.encRaw);
    // NFC: 조합형으로 친 같은 글자도 같은 키
    const nfd = "가".normalize("NFD");
    expect(await deriveEncKey("admin", nfd, kdf)).toEqual((await buildKeys("가", kdf)).encRaw);
    const v = JSON.parse(utf8(await openEnvelope(await importDecryptKey(login), b64decode(await makeVerifier(k)), VERIFIER_PATH, kdf.kid)));
    expect(v).toEqual({ site: "contents-wiki", kid: kdf.kid, v: 1 });
  });

  it("kdf.json의 kid가 salt와 다르면 빌드가 멈춘다", async () => {
    await expect(buildKeys("x", { ...KDF, kid: "deadbeef" })).rejects.toThrow(/kid/);
  });
});

describe("비밀번호 읽기", () => {
  it("환경 변수가 먼저, 없으면 .env, 둘 다 없으면 null", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vp-env-"));
    expect(readPassword(dir, {})).toBeNull();
    // 05 12절 레포 검사(비밀번호 변수 대입 글자 0건)에 걸리지 않게 이름을 이어 붙인다
    writeFileSync(path.join(dir, ".env"), `# 주석\nOTHER=1\n${ENV_NAME}="from file"\n`);
    expect(readPassword(dir, {})).toBe("from file");
    expect(readPassword(dir, { [ENV_NAME]: "from env" })).toBe("from env");
    writeFileSync(path.join(dir, ".env"), `${ENV_NAME}=\n`);
    expect(readPassword(dir, {})).toBeNull();
  });
});

// ---------- 키 보관 ----------
class Mem implements Store {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}
const stores = (): Stores & { local: Mem; session: Mem } => ({ local: new Mem(), session: new Mem() });
const K43 = "A".repeat(43);

describe("키 보관(W14)", () => {
  it("기억: localStorage, exp = iat + 7일", () => {
    const s = stores();
    const rec = makeRecord(K43, "a1b2c3d4", 1000);
    expect(rec.exp - rec.iat).toBe(REMEMBER_MS);
    expect(REMEMBER_MS).toBe(604800000);
    saveKey(s, rec, true);
    expect(s.local.getItem(KEY_NAME)).toBeTruthy();
    expect(s.session.getItem(KEY_NAME)).toBeNull();
    expect(readKey(s, "a1b2c3d4", 2000)).toMatchObject({ status: "ok", where: "local" });
  });
  it("기억하지 않기: sessionStorage만, 다른 쪽은 지움", () => {
    const s = stores();
    saveKey(s, makeRecord(K43, "a1b2c3d4", 0), true);
    saveKey(s, makeRecord(K43, "a1b2c3d4", 0), false);
    expect(s.local.getItem(KEY_NAME)).toBeNull();
    expect(readKey(s, "a1b2c3d4", 1)).toMatchObject({ status: "ok", where: "session" });
  });
  it("만료는 정확히 exp에서, 지우고 expired", () => {
    const s = stores();
    saveKey(s, makeRecord(K43, "a1b2c3d4", 0), true);
    expect(readKey(s, "a1b2c3d4", REMEMBER_MS - 1).status).toBe("ok");
    expect(readKey(s, "a1b2c3d4", REMEMBER_MS).status).toBe("expired");
    expect(s.local.getItem(KEY_NAME)).toBeNull();
  });
  it("kid가 다르면 rotated, 깨진 값은 none, 둘 다 지운다", () => {
    const s = stores();
    saveKey(s, makeRecord(K43, "a1b2c3d4", 0), true);
    expect(readKey(s, "ffffffff", 1).status).toBe("rotated");
    expect(s.local.getItem(KEY_NAME)).toBeNull();
    s.local.setItem(KEY_NAME, "{oops");
    expect(readKey(s, "a1b2c3d4", 1).status).toBe("none");
    expect(s.local.getItem(KEY_NAME)).toBeNull();
    s.local.setItem(KEY_NAME, JSON.stringify({ v: 1, kid: "a1b2c3d4", k: "short", iat: 0, exp: 9e15 }));
    expect(readKey(s, "a1b2c3d4", 1).status).toBe("none");
    expect(readKey(stores(), "a1b2c3d4", 1).status).toBe("none");
  });
  it("로그아웃: 키 둘과 담기 목록을 지우고 테마는 남긴다", () => {
    const s = stores();
    saveKey(s, makeRecord(K43, "a1b2c3d4", 0), true);
    s.session.setItem(KEY_NAME, "x");
    s.local.setItem(PICKS_NAME, "{}");
    s.local.setItem("vp-theme", "dark");
    logoutClear(s);
    expect([...s.local.m.keys()]).toEqual(["vp-theme"]);
    expect(s.session.m.size).toBe(0);
    clearKey(s);
  });
  it("저장소가 막혔으면 저장에서 알린다", () => {
    expect(() => saveKey({ local: null, session: null }, makeRecord(K43, "a1b2c3d4", 0), true)).toThrow();
  });
});

describe("실패 대기", () => {
  it("다섯 번째에 30초 잠금, 남은 시도 4·3·2·1", () => {
    const s = new Mem();
    const left = [1, 2, 3, 4].map((i) => addFail(s, i).left);
    expect(left).toEqual([4, 3, 2, 1]);
    const f = addFail(s, 100);
    expect(f.left).toBe(0);
    expect(f.lockMs).toBe(LOCK_MS);
    expect(lockLeft(readFails(s, 200), 200)).toBe(LOCK_MS - 100);
  });
  it("잠금이 끝나면 0부터, 깨진 값은 무시", () => {
    const s = new Mem();
    for (let i = 0; i < 5; i++) addFail(s, 0);
    expect(readFails(s, LOCK_MS)).toEqual({ n: 0, until: 0 });
    expect(s.getItem(FAILS_NAME)).toBeNull();
    s.setItem(FAILS_NAME, "nope");
    expect(readFails(s, 0)).toEqual({ n: 0, until: 0 });
  });
});

describe("next 검사와 로그인 주소", () => {
  const B = "/contents-wiki-site/";
  it.each([
    ["/contents-wiki-site/p/0123456789ab/#img-3", "/contents-wiki-site/p/0123456789ab/#img-3"],
    ["/contents-wiki-site/posts/?product=x", "/contents-wiki-site/posts/?product=x"],
    [null, B],
    ["https://evil.example/", B],
    ["//evil.example/", B],
    ["/contents-wiki-site/\\evil", B],
    ["/other/", B],
    ["/contents-wiki-site/login/?next=x", B],
    ["/contents-wiki-site//evil.example", B],
    ["javascript:alert(1)", B],
  ])("%s → %s", (n, want) => expect(safeNext(n, B)).toBe(want));
  it("loginUrl", () => {
    expect(loginUrl(B, "/contents-wiki-site/graph/#node=a", "expired")).toBe("/contents-wiki-site/login/?next=%2Fcontents-wiki-site%2Fgraph%2F%23node%3Da&reason=expired");
    expect(loginUrl("/contents-wiki-site", null, "logout")).toBe("/contents-wiki-site/login/?reason=logout");
  });
});

// ---------- 부트 스크립트 ----------
function runGate(mode: "page" | "login", opts: { local?: string | null; session?: string | null; search?: string; crypto?: boolean; now?: number }) {
  const s = stores();
  if (opts.local) s.local.setItem(KEY_NAME, opts.local);
  if (opts.session) s.session.setItem(KEY_NAME, opts.session);
  const replaced: string[] = [];
  const style: Record<string, string> = {};
  const location = { pathname: "/contents-wiki-site/p/0123456789ab/", search: opts.search ?? "", hash: "#img-2", replace: (u: string) => replaced.push(u) };
  const win = { crypto: opts.crypto === false ? {} : { subtle: {} } };
  const src = gateScript("/contents-wiki-site/", "a1b2c3d4", mode);
  const DateNow = { now: () => opts.now ?? 1000 };
  new Function("location", "localStorage", "sessionStorage", "window", "crypto", "document", "Date", src)(
    location,
    s.local,
    s.session,
    win,
    win.crypto,
    { documentElement: { style } },
    DateNow,
  );
  return { replaced, hidden: style.visibility === "hidden", s };
}
const rec = (o: Partial<{ kid: string; exp: number; k: string }> = {}) => JSON.stringify({ v: 1, kid: "a1b2c3d4", k: K43, iat: 0, exp: 5000, ...o });

describe("부트 스크립트(boot.ts)", () => {
  it("유효한 키면 아무것도 하지 않는다", () => {
    expect(runGate("page", { local: rec() })).toMatchObject({ replaced: [], hidden: false });
    expect(runGate("page", { session: rec() }).replaced).toEqual([]);
  });
  it.each([
    [{}, "none"],
    [{ local: rec({ exp: 1000 }) }, "expired"],
    [{ local: rec({ kid: "ffffffff" }) }, "rotated"],
    [{ local: "{bad" }, "none"],
  ])("%j → reason=%s, next = 경로+검색+해시, 화면 가림", (o, reason) => {
    const r = runGate("page", { ...o, search: "?a=1" });
    expect(r.hidden).toBe(true);
    expect(r.replaced).toEqual([`/contents-wiki-site/login/?next=${encodeURIComponent("/contents-wiki-site/p/0123456789ab/?a=1#img-2")}&reason=${reason}`]);
    expect(r.s.local.getItem(KEY_NAME)).toBeNull();
  });
  it("WebCrypto가 없으면 reason 없이 로그인으로(로그인 화면이 안내)", () => {
    expect(runGate("page", { local: rec(), crypto: false }).replaced[0]).toMatch(/login\/\?next=[^&]+$/);
  });
  it("readKey와 같은 판정", () => {
    const cases = [rec(), rec({ exp: 999 }), rec({ exp: 1000 }), rec({ kid: "00000000" }), rec({ k: "x" }), "null", "{"];
    for (const c of cases) {
      const s = stores();
      s.local.setItem(KEY_NAME, c);
      const want = readKey(s, "a1b2c3d4", 1000).status;
      const got = runGate("page", { local: c }).replaced[0];
      expect(got ? /reason=(\w+)/.exec(got)![1] : "ok").toBe(want);
    }
  });
  it("로그인 화면: 이미 로그인이면 next로, reason이 있거나 next가 바깥이면 그대로·홈", () => {
    expect(runGate("login", { local: rec(), search: `?next=${encodeURIComponent("/contents-wiki-site/graph/#node=a")}` }).replaced).toEqual(["/contents-wiki-site/graph/#node=a"]);
    expect(runGate("login", { local: rec(), search: "?next=%2F%2Fevil.example" }).replaced).toEqual(["/contents-wiki-site/"]);
    expect(runGate("login", { local: rec(), search: "?next=https%3A%2F%2Fevil.example" }).replaced).toEqual(["/contents-wiki-site/"]);
    expect(runGate("login", { local: rec(), search: "?next=%2Fcontents-wiki-site%2F%2Fevil.example" }).replaced).toEqual(["/contents-wiki-site/"]);
    expect(runGate("login", { local: rec(), search: "?reason=logout" }).replaced).toEqual([]);
    expect(runGate("login", { search: "?next=%2Fcontents-wiki-site%2F" }).replaced).toEqual([]);
  });
  it("모든 보호 페이지에서 같은 글자(CSP 해시 하나)", () => {
    expect(gateScript("/contents-wiki-site", "a1b2c3d4", "page")).toBe(gateScript("/contents-wiki-site/", "a1b2c3d4", "page"));
    expect(gateScript("/x/", "a1b2c3d4", "page")).not.toContain("\n");
  });
});

// ---------- encrypt.mjs 변환 ----------
const PAGE = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><script>theme()</script><meta name="description" content="설명"><title>파스타 &amp; 샐러드, VANAPLACE 위키</title></head><body data-base="/contents-wiki-site/"><header>머리</header><main id="main" tabindex="-1"><h1>파스타 샐러드</h1><script type="module">import "./toc.js";</script><script type="application/json" id="vp-ui">{"stem":"x"}</script><p>본문</p><script type="module" src="/contents-wiki-site/_astro/Post.js"></script></main><footer>바닥</footer></body></html>`;

describe("encrypt.mjs", () => {
  it("<main>을 봉투로, 실행 스크립트는 밖으로, JSON 섬은 안에, 제목은 일반 문구", async () => {
    const { k, kdf } = await keys();
    const { html } = await protectPage(PAGE, "/p/0123456789ab/", k, kdf.kid);
    expect(html).toContain('<title>VANAPLACE 위키</title>');
    expect(html).not.toContain("파스타");
    expect(html).not.toContain("설명");
    expect(html).toMatch(/<main id="main" tabindex="-1" aria-busy="true"><script type="application\/vnd\.vp-envelope" id="vp-payload">[A-Za-z0-9+/=]+<\/script><\/main><script type="module">import "\.\/toc\.js";<\/script><script type="module" src="[^"]+Post\.js"><\/script><footer>/);
    expect(html.indexOf("vp-gate") < 0).toBe(true);
    expect(html.indexOf('<meta charset="utf-8"><script>(function(B,K,M)')).toBeGreaterThan(0);
    const b64 = /id="vp-payload">([^<]+)</.exec(html)![1];
    const page = JSON.parse(utf8(await openEnvelope(await importDecryptKey(k.encRaw), b64decode(b64), "/p/0123456789ab/", kdf.kid)));
    expect(page.title).toBe("파스타 & 샐러드, VANAPLACE 위키");
    expect(page.main).toBe('<h1>파스타 샐러드</h1><script type="application/json" id="vp-ui">{"stem":"x"}</script><p>본문</p>');
    await expect(protectPage(html, "/p/0123456789ab/", k, kdf.kid)).rejects.toThrow(/이미/);
  });
  it("로그인 페이지: #vp-kdf에 검증값", async () => {
    const { k, kdf } = await keys();
    const html = await protectLogin('<html><head><meta charset="utf-8"></head><body><main><script type="application/json" id="vp-kdf">{}</script></main></body></html>', k, kdf);
    const j = JSON.parse(/id="vp-kdf">([^<]+)</.exec(html)![1]);
    expect(j).toMatchObject({ v: 1, kdf: "PBKDF2-SHA256", iter: 1000, salt: SALT, kid: kdf.kid });
    expect(j.verifier).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(html).toContain('"login");</script>');
  });
  it("CSP: 인라인 실행 스크립트 해시만, JSON·봉투·src는 뺀다", () => {
    const h = inlineScriptHashes('<script>a()</script><script type="module">b()</script><script type="application/json">{}</script><script src="x.js"></script><script>a()</script>');
    expect(h.length).toBe(2);
    expect(cspFor(h)).toMatch(/^default-src 'self'; script-src 'self' 'sha256-[^']+' 'sha256-[^']+'; style-src 'self' 'unsafe-inline'; .*form-action 'none'$/);
    expect(decodeEntities("&#x22;a&#34; &amp; &lt;")).toBe('"a" & <');
  });
});

describe("복사 표기와 내부 이름(A3 예외 없음)", () => {
  it("회사 자료 링크 → {자료} p.N, 제품 사진 → 파일 이름", () => {
    expect(plainRefs('"상상을 채운 공간" ([[references/VANAPLACE Introduction.pdf#page=16]])')).toBe('"상상을 채운 공간" (VANAPLACE Introduction p.16)');
    expect(plainRefs("([[references/img/Valeri/2026.10.21. 다크 상세페이지/detail_08.jpg]])")).toBe("(detail_08.jpg)");
    expect(plainRefs("[[references/VANAPLACE_IR_Deck.pdf#page=15\\|IR]] [[references/x.pdf]]")).toBe("VANAPLACE_IR_Deck p.15 x");
    expect(plainRefs("[[wiki/posts/a]]")).toBe("[[wiki/posts/a]]");
    expect(quoteCopyText('"a" ([[references/바실라키스 소개서.pdf#page=21]])', null)).toBe('"a" (바실라키스 소개서 p.21)');
    expect(quoteCopyText('"a" ([[references/바실라키스 소개서.pdf#page=21]])', "20250101-blog-x-1")).toBe('"a" (바실라키스 소개서 p.21)');
    expect(rowCopyText('"b"', "[[references/a.pdf#page=2]]", "[[wiki/posts/s1]]")).toBe('"b" (a p.2, [[wiki/posts/s1]])');
  });
  it("서술 속 내부 파일 이름은 일반 이름으로, 위키링크 경로는 그대로", () => {
    expect(maskInternal("동영상은 meta.json에 음성 있음으로 나오지만")).toBe("동영상은 수집 메타데이터에 음성 있음으로 나오지만");
    expect(maskInternal("references/")).toBe("회사 자료 폴더");
    expect(maskInternal("[[references/a.pdf#page=1]]")).toBe("[[references/a.pdf#page=1]]");
  });
});
