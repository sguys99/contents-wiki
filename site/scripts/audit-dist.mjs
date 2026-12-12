#!/usr/bin/env node
// 빌드 9단계: 배포물 검사 (05 9.3, 7-12 작성, 8-2 실행). encrypt.mjs 뒤의 dist를 본다. 하나라도 걸리면 종료 코드 1.
//   A1 확장자          html css js woff2 avif webp mp4 svg png vpe txt + _data/versions.json 하나. 점으로 시작하는 파일 0
//   A2 평문 문자열      references/·.pdf·IR_Deck·meta.json·…·@gmail·/Users/·sourceMappingURL·VP_SITE_PASSWORD 패턴과 비밀번호 문자열이 dist 평문(텍스트 파일 전부)에 0
//   A3 복호화 후        모든 봉투(페이지·데이터·검증값)를 풀어 A등급 패턴, %PDF 0. 예외 없음(05 구현 메모 7-8 결정).
//                      다만 9.2 B등급(암호문 안 허용)인 notion_url(notion.so|com)과 자료명 표기 "VANAPLACE_IR_Deck p.N"은 A3 패턴에서 뺀다.
//                      비밀번호 문자열: 평문 로그인 화면에 이미 보이는 낱말(브랜드명)이면 구별할 수 없어 경고로만 센다(05 12절)
//   A4 경로 소금        pathSalt 16진 문자열이 dist 전체 바이트와 복호화한 내용에 0
//   B1 평문 누출        위키 민감 낱말(stem, 핸들, display_name, title, short_title, 협찬 경로, 초안 폴더)이 봉투 밖 바이트에 0
//                      + 인용 원문 표본이 dist 어디에도(평문으로) 없고 복호화한 내용에는 있음
//   B2 경로 누출        같은 낱말과 제품·인플루언서·종합 slug가 dist 파일·폴더 경로에 0, 페이지 폴더는 고정 11개와 p/{12자 16진}뿐
//   C1 미디어 메타데이터  표본 이미지에 exif·xmp·iptc 없음, 표본 영상(ffprobe가 있으면) format 태그에 title·comment 없음
//   C2 색인·지도        sitemap*.xml 0, 모든 HTML에 noindex, robots.txt 있음
//   R  복호화 왕복       보호 페이지마다 봉투가 하나이고 맞는 비밀번호로 풀리며(제목·본문 있음), 틀린 비밀번호·틀린 아이디·
//                      다른 경로·바이트 변조는 실패. versions.json 해시 = 파일 바이트. 모든 HTML에 CSP와 인라인 스크립트 해시
// 로그: CI(환경 변수 CI)에서는 걸린 낱말을 가리고 건수만 쓴다(06 5.4: public Actions 로그).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { repoRoot } from "../src/lib/repo.ts";
import { FIXED_PAGES, loadPathSalt } from "../src/lib/routes.ts";
import { listSources, readEntry } from "../src/lib/wiki-index.ts";
import { b64decode, isEnvelope, openEnvelope, parseHead, utf8, VERIFIER_PATH, FLAG_PAGE } from "../src/lib/vpe.ts";
import { buildKeys, readKdf, readPassword } from "../src/lib/vpe-build.ts";
import { DATA_NAMES, cspFor, decodeEntities, inlineScriptHashes, logicalOf } from "./encrypt.mjs";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = repoRoot();
const dist = path.join(site, process.env.VP_DIST ?? "dist");
const CI = !!process.env.CI;
const errors = [];
const notes = [];
const err = (rule, msg) => errors.push(`ERROR ${rule} ${msg}`);
const show = (w) => (CI ? `«${w.length}자»` : `"${w}"`);

// A2: 05 9.3 그대로. A3: A등급만(B등급 notion_url·자료명 표기 제외)
// 8-2 추가: 로컬 절대경로(/Users/), 소스맵 주석(sourceMappingURL), 비밀값 변수 이름(VP_SITE_PASSWORD). 평문 비밀번호 문자열은 아래 A2 끝에서 따로 센다
const A2 = /references\/|\.pdf\b|IR_Deck|meta\.json|ocr\.json|scenes\.json|pstatic|cdninstagram|fbcdn|cookies|Chrome\/|sessionid|notion\.(so|com)|ntn_|secret_|ghp_|github_pat_|@gmail|\/Users\/|sourceMappingURL|VP_SITE_PASSWORD/g;
const A3 = /references\/|\.pdf\b|IR_Deck(?! p\.\d)|meta\.json|ocr\.json|scenes\.json|pstatic|cdninstagram|fbcdn|cookies|Chrome\/|sessionid|ntn_|secret_|ghp_|github_pat_|@gmail|%PDF|\/Users\/|VP_SITE_PASSWORD/g;
const ALLOWED_EXT = new Set(["html", "css", "js", "woff2", "avif", "webp", "mp4", "svg", "png", "vpe", "txt"]);
const TEXT_EXT = new Set(["html", "css", "js", "svg", "txt", "json"]);

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    out.push({ f, dir: e.isDirectory() });
    if (e.isDirectory()) walk(f, out);
  }
  return out;
}
const rel = (f) => path.relative(dist, f).split(path.sep).join("/");
const ext = (f) => (/\.([^./]+)$/.exec(f)?.[1] ?? "").toLowerCase();
const count = (text, re) => {
  const hits = new Map();
  for (const m of text.matchAll(re)) hits.set(m[0], (hits.get(m[0]) ?? 0) + 1);
  return hits;
};

async function main() {
  if (!existsSync(dist)) {
    console.error("ERROR audit: dist가 없습니다");
    process.exit(1);
  }
  const password = readPassword(site);
  if (!password) {
    console.error("ERROR audit: VP_SITE_PASSWORD가 없어 복호화 검사를 할 수 없습니다");
    process.exit(1);
  }
  const kdf = readKdf(site);
  const keys = await buildKeys(password, kdf);
  const salt = loadPathSalt(root);
  const all = walk(dist);
  const files = all.filter((x) => !x.dir).map((x) => x.f);

  // ---------- A1 ----------
  const exts = new Map();
  for (const f of files) {
    const r = rel(f);
    const e = ext(f);
    exts.set(e, (exts.get(e) ?? 0) + 1);
    if (path.basename(f).startsWith(".")) err("A1", `점으로 시작하는 파일: ${r}`);
    if (e === "json" ? r !== "_data/versions.json" : !ALLOWED_EXT.has(e)) err("A1", `허용하지 않는 파일 형식 .${e}: ${r}`);
  }
  for (const x of all) if (x.dir && path.basename(x.f).startsWith(".")) err("A1", `점으로 시작하는 폴더: ${rel(x.f)}`);
  notes.push(`A1 확장자: ${[...exts].sort((a, b) => b[1] - a[1]).map(([e, n]) => `${e} ${n}`).join(", ")}`);

  // ---------- 평문 읽기 ----------
  const texts = new Map(); // 상대 경로 → 글자(봉투·검증값 자리는 비운 것)
  const envelopes = []; // {path, bytes, kind}
  let htmlCount = 0;
  for (const f of files) {
    const e = ext(f);
    if (!TEXT_EXT.has(e)) continue;
    let s = readFileSync(f, "utf8");
    const r = rel(f);
    if (e === "html") {
      htmlCount++;
      const pay = [...s.matchAll(/<script type="application\/vnd\.vp-envelope" id="vp-payload">([^<]*)<\/script>/g)];
      if (r !== "login/index.html" && r !== "404.html") {
        if (pay.length !== 1) err("R", `${logicalOf(r)}: 봉투 ${pay.length}개(1개여야 함)`);
        else envelopes.push({ path: logicalOf(r), bytes: b64decode(pay[0][1]), kind: "page" });
        // <main> 안에는 봉투만
        const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(s)?.[1] ?? "";
        if (main.replace(/<script type="application\/vnd\.vp-envelope"[^>]*>[^<]*<\/script>/, "").trim()) err("R", `${logicalOf(r)}: <main> 안에 봉투 말고 다른 것이 있습니다`);
        if (!/<main\b[^>]*aria-busy="true"/.test(s)) err("R", `${logicalOf(r)}: <main aria-busy="true">가 아닙니다`);
        if (!/<title>VANAPLACE 위키<\/title>/.test(s)) err("R", `${logicalOf(r)}: <title>이 일반 문구가 아닙니다`);
      } else if (pay.length) err("R", `${r}: 평문 페이지에 봉투가 있습니다`);
      const kdfJson = /<script type="application\/json" id="vp-kdf">([^<]*)<\/script>/.exec(s);
      if (r === "login/index.html") {
        if (!kdfJson) err("R", "로그인 페이지에 #vp-kdf가 없습니다");
        else {
          const k = JSON.parse(kdfJson[1]);
          if (k.kid !== kdf.kid || k.salt !== kdf.salt || k.iter !== kdf.iter || !k.verifier) err("R", "#vp-kdf 값이 kdf.json과 다르거나 검증값이 없습니다");
          else envelopes.push({ path: VERIFIER_PATH, bytes: b64decode(k.verifier), kind: "verifier" });
        }
      }
      // C2 noindex, CSP
      if (!/<meta name="robots" content="noindex, nofollow, noarchive">/.test(s)) err("C2", `${r}: noindex 메타가 없습니다`);
      const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(s);
      if (!csp) err("R", `${r}: CSP 메타가 없습니다`);
      else if (csp[1] !== cspFor(inlineScriptHashes(s))) err("R", `${r}: CSP의 스크립트 해시가 인라인 스크립트와 다릅니다`);
      else if (s.indexOf(csp[0]) > s.search(/<script\b/)) err("R", `${r}: CSP 메타가 첫 스크립트보다 뒤에 있습니다`);
      s = s.replace(/(<script type="application\/vnd\.vp-envelope" id="vp-payload">)[^<]*/g, "$1").replace(/(id="vp-kdf">)[^<]*/, "$1");
    }
    texts.set(r, s);
  }
  for (const name of DATA_NAMES) {
    const f = path.join(dist, "_data", `${name}.vpe`);
    if (!existsSync(f)) {
      err("R", `/_data/${name}.vpe가 없습니다`);
      continue;
    }
    const bytes = new Uint8Array(readFileSync(f));
    if (!isEnvelope(bytes)) err("R", `/_data/${name}.vpe가 봉투가 아닙니다(평문 gzip?)`);
    else envelopes.push({ path: `/_data/${name}.vpe`, bytes, kind: "data" });
  }
  // versions.json
  try {
    const v = JSON.parse(readFileSync(path.join(dist, "_data", "versions.json"), "utf8"));
    for (const name of DATA_NAMES) {
      const f = path.join(dist, "_data", `${name}.vpe`);
      if (existsSync(f) && v[name] !== createHash("sha256").update(readFileSync(f)).digest("hex").slice(0, 8)) err("R", `versions.json ${name} 해시가 파일과 다릅니다`);
    }
  } catch (e) {
    err("R", `versions.json: ${e.message}`);
  }

  // ---------- A2 ----------
  let a2 = 0;
  for (const [r, s] of texts) {
    for (const [w, n] of count(s, A2)) {
      a2 += n;
      err("A2", `${r.startsWith("p/") ? "/p/…" : r}: "${w}" ${n}건`);
    }
  }
  // 비밀번호 문자열이 평문(봉투 밖)에 있는지(8-2). 공개 낱말(브랜드명)이면 구별할 수 없어 A3처럼 경고만
  let pwPlain = 0;
  for (const [, s] of texts) pwPlain += s.split(password).length - 1;

  const loginPlain = texts.get("login/index.html") ?? "";
  // 평문 로그인 화면에 보이는 글자(본문·alt·aria-label). 여기 있는 낱말은 공개값이라 누출로 셀 수 없다
  const loginBody = loginPlain.replace(/<head>[\s\S]*<\/head>/, "").replace(/<script\b[\s\S]*?<\/script>/g, "");
  const publicText = decodeEntities(
    [loginBody.replace(/<[^>]+>/g, " "), ...[...loginBody.matchAll(/\b(?:alt|aria-label)="([^"]*)"/g)].map((m) => m[1])].join(" "),
  ).toLowerCase();
  const isPublic = (w) => publicText.includes(w.toLowerCase());

  // ---------- 복호화 ----------
  const plain = new Map(); // 논리 경로 → 글자
  const tR = Date.now();
  let pagesOk = 0;
  for (const env of envelopes) {
    try {
      const head = parseHead(env.bytes);
      if (head.kid !== kdf.kid) throw new Error(`kid ${head.kid} ≠ ${kdf.kid}`);
      if (env.kind === "page" && !(head.flags & FLAG_PAGE)) throw new Error("페이지 플래그가 없습니다");
      const text = utf8(await openEnvelope(keys.enc, env.bytes, env.path, kdf.kid));
      if (env.kind === "page") {
        const p = JSON.parse(text);
        if (!p.title?.trim() || !p.main?.trim()) throw new Error("제목이나 본문이 비었습니다");
        if (/<script\b(?![^>]*type="application\/json")/i.test(p.main)) throw new Error("봉투 안에 실행 스크립트가 있습니다");
        plain.set(env.path, `${p.title}\n${p.main}`);
        pagesOk++;
      } else if (env.kind === "verifier") {
        const v = JSON.parse(text);
        if (v.site !== "contents-wiki" || v.kid !== kdf.kid) throw new Error("검증값 내용이 다릅니다");
      } else {
        JSON.parse(text);
        plain.set(env.path, text);
      }
    } catch (e) {
      err("R", `${env.path}: 맞는 비밀번호로 풀리지 않습니다(${e.message})`);
    }
  }
  const pageEnvs = envelopes.filter((e) => e.kind === "page");
  notes.push(`R 복호화: 페이지 ${pagesOk}/${pageEnvs.length}쪽, 데이터 ${envelopes.filter((e) => e.kind === "data").length}개, 검증값 ${envelopes.filter((e) => e.kind === "verifier").length}개, ${((Date.now() - tR) / 1000).toFixed(2)}초`);

  // 틀린 비밀번호·아이디, 다른 경로, 변조는 실패해야 한다
  const mustFail = async (label, fn) => {
    try {
      await fn();
      err("R", `${label}: 풀리면 안 되는데 풀렸습니다`);
      return 0;
    } catch {
      return 1;
    }
  };
  const ver = envelopes.find((e) => e.kind === "verifier");
  const sample = pageEnvs.filter((_, i) => i % 11 === 0);
  let negative = 0;
  const wrongPw = await buildKeys(`${password}x`, kdf);
  const wrongId = await buildKeys(password, kdf, "Admin");
  for (const k of [wrongPw, wrongId]) {
    if (ver) negative += await mustFail("틀린 키 검증값", () => openEnvelope(k.enc, ver.bytes, VERIFIER_PATH));
    for (const env of sample) negative += await mustFail(`틀린 키 ${env.path}`, () => openEnvelope(k.enc, env.bytes, env.path));
    for (const env of envelopes.filter((e) => e.kind === "data")) negative += await mustFail(`틀린 키 ${env.path}`, () => openEnvelope(k.enc, env.bytes, env.path));
  }
  for (let i = 0; i + 1 < sample.length; i++) negative += await mustFail(`다른 경로 ${sample[i].path}`, () => openEnvelope(keys.enc, sample[i].bytes, sample[i + 1].path));
  for (const env of sample) {
    for (const at of [3, 5, 12, env.bytes.length - 1, Math.floor(env.bytes.length / 2)]) {
      const t = env.bytes.slice();
      t[at] ^= 0x01;
      negative += await mustFail(`변조(${at}) ${env.path}`, () => openEnvelope(keys.enc, t, env.path, kdf.kid));
    }
  }
  notes.push(`R 실패해야 하는 경우: ${negative}건 모두 실패(틀린 비밀번호·틀린 아이디·다른 경로·1비트 변조)`);

  // ---------- A3 ----------
  let a3 = 0;
  let pwHits = 0;
  for (const [p, s] of plain) {
    for (const [w, n] of count(s, A3)) {
      a3 += n;
      err("A3", `${p.startsWith("/p/") ? "/p/…" : p}: "${w}" ${n}건`);
    }
    pwHits += s.split(password).length - 1;
  }
  if (pwPlain) {
    if (isPublic(password)) notes.push(`WARN A2 비밀번호 문자열이 평문에 ${pwPlain}번 있습니다. 공개 낱말이라 구별할 수 없습니다(05 12절, 7절로 바꾼 뒤 다시 확인)`);
    else (a2 += pwPlain, err("A2", `비밀번호 문자열이 평문에 ${pwPlain}번 있습니다`));
  }
  if (pwHits) {
    const brand = isPublic(password);
    if (brand) notes.push(`WARN A3 비밀번호 문자열이 복호화한 내용에 ${pwHits}번 있습니다. 평문 로그인 화면에도 보이는 낱말이라 구별할 수 없습니다(05 12절, 7절로 바꾼 뒤 다시 확인)`);
    else err("A3", `비밀번호 문자열이 복호화한 내용에 ${pwHits}번 있습니다`);
  }

  // ---------- A4 ----------
  let a4 = 0;
  for (const f of files) if (readFileSync(f).includes(salt)) (a4++, err("A4", `pathSalt가 파일에 있습니다: ${rel(f).startsWith("p/") ? "/p/…" : rel(f)}`));
  for (const [p, s] of plain) if (s.includes(salt)) (a4++, err("A4", `pathSalt가 복호화한 내용에 있습니다: ${p}`));

  // ---------- B 낱말 ----------
  const words = new Set();
  const slugs = new Set();
  for (const src of listSources(root)) {
    const { data } = readEntry(src, root);
    const add = (v) => {
      if (typeof v === "string" && v.trim().length >= 2) words.add(v.trim().normalize("NFC"));
    };
    if (src.collection === "posts") {
      add(src.id);
      add(data.title);
      add(data.short_title);
      add(data.route);
      add(data.notion_url);
    } else if (src.collection === "influencers") {
      add(src.id);
      add(data.display_name);
      for (const h of Object.values(data.handles ?? {})) add(h);
    } else if (src.collection === "drafts") add(src.id);
    else slugs.add(src.id);
  }
  // 긴 제목은 첫 줄만 들어 있어도 누출이므로 앞 24자도 넣는다(인스타 캡션 제목)
  for (const w of [...words]) if (w.length > 24) words.add(w.slice(0, 24));
  // 평문 로그인 화면에 이미 보이는 낱말(제목이 "협찬" 한 낱말인 게시물, 회사 slug = 브랜드명)은 누출로 셀 수 없다(9.2 C 공개값)
  const skipped = [...words, ...slugs].filter(isPublic);
  for (const w of skipped) {
    words.delete(w);
    slugs.delete(w);
  }
  if (skipped.length) notes.push(`B1·B2 공개 낱말이라 뺀 것 ${skipped.length}개: ${skipped.map(show).join(", ")}`);
  const outside = [...texts.values()].map((s) => [s, decodeEntities(s)]);
  let b1 = 0;
  for (const w of words) {
    const n = outside.reduce((a, [raw, dec]) => a + (raw.includes(w) || dec.includes(w) ? 1 : 0), 0);
    if (n) {
      b1++;
      err("B1", `민감 낱말 ${show(w)}이 봉투 밖 파일 ${n}개에 있습니다`);
    }
  }
  notes.push(`B1 낱말 ${words.size}개(stem·핸들·이름·제목·짧은 제목·경로·초안), 봉투 밖 텍스트 파일 ${texts.size}개`);

  // 인용 표본: 위키 인용 원문 조각이 평문으로는 어디에도 없고, 복호화한 내용에는 있다
  const quotes = [];
  for (const src of listSources(root)) {
    const text = readFileSync(path.join(root, src.file), "utf8");
    for (const m of text.matchAll(/^\s*> "([^"\n]{12,})/gm)) {
      const frag = m[1].slice(0, 20);
      if (!/[&<>'"\\\[\]*_`]/.test(frag)) quotes.push(frag);
    }
  }
  const sampleQ = quotes.filter((_, i) => i % Math.max(1, Math.floor(quotes.length / 300)) === 0);
  // 미디어 파생본(이미지·영상·글꼴 이진)은 C1이 메타데이터를 따로 본다. 여기서는 텍스트 파일과 .vpe 바이트 전부
  const allPlainBytes = files.filter((f) => TEXT_EXT.has(ext(f)) || ext(f) === "vpe").map((f) => readFileSync(f));
  const decAll = [...plain.values()].map((s) => [s, decodeEntities(s)]);
  let qLeak = 0, qFound = 0;
  for (const q of sampleQ) {
    const b = Buffer.from(q);
    if (allPlainBytes.some((x) => x.includes(b))) (qLeak++, err("B1", `인용 원문 ${show(q)}이 dist에 평문으로 있습니다`));
    if (decAll.some(([raw, dec]) => raw.includes(q) || dec.includes(q))) qFound++;
  }
  if (qFound < sampleQ.length * 0.95) err("B1", `인용 표본 ${sampleQ.length}개 중 복호화한 내용에서 찾은 것이 ${qFound}개뿐입니다(표본이 맞는지 확인)`);
  notes.push(`B1 인용 표본 ${sampleQ.length}개: 평문 ${qLeak}건, 복호화한 내용에서 ${qFound}개 확인`);

  // ---------- B2 ----------
  let b2 = 0;
  const fixedDirs = new Set(FIXED_PAGES.filter((p) => p.endsWith("/")).map((p) => p.slice(0, -1)));
  const pathWords = [...words, ...slugs].filter((w) => !/^https?:/.test(w));
  for (const x of all) {
    const r = rel(x.f);
    const lower = r.toLowerCase();
    for (const w of pathWords) if (lower.includes(w.toLowerCase())) (b2++, err("B2", `경로에 낱말 ${show(w)}: ${CI ? "…" : r}`));
    if (x.f.endsWith("index.html")) {
      const d = path.posix.dirname(r);
      if (!(d === "." || fixedDirs.has(d) || /^p\/[0-9a-f]{12}$/.test(d))) (b2++, err("B2", `고정 11개와 /p/{h}/ 밖의 페이지 폴더: ${d}`));
    }
  }

  // ---------- C1 ----------
  const media = files.filter((f) => rel(f).startsWith("m/"));
  const imgs = media.filter((f) => /\.(webp|avif)$/.test(f));
  const vids = media.filter((f) => f.endsWith(".mp4"));
  const pick = (arr, n) => arr.filter((_, i) => i % Math.max(1, Math.floor(arr.length / n)) === 0).slice(0, n);
  const sharp = (await import("sharp")).default;
  let c1 = 0;
  for (const f of pick(imgs, 40)) {
    const m = await sharp(f).metadata();
    if (m.exif || m.xmp || m.iptc) (c1++, err("C1", `이미지 메타데이터(exif·xmp·iptc): ${path.basename(f)}`));
  }
  let probed = 0;
  try {
    execFileSync("ffprobe", ["-version"], { stdio: "ignore" });
    for (const f of pick(vids, 10)) {
      const j = JSON.parse(execFileSync("ffprobe", ["-v", "quiet", "-show_format", "-of", "json", f], { encoding: "utf8" }));
      const tags = Object.keys(j.format?.tags ?? {}).map((t) => t.toLowerCase());
      if (tags.some((t) => ["title", "comment", "description", "artist", "location"].includes(t))) (c1++, err("C1", `영상 메타데이터 ${tags.join(",")}: ${path.basename(f)}`));
      probed++;
    }
  } catch {
    notes.push("WARN C1 ffprobe가 없어 영상 메타데이터를 보지 않았습니다");
  }
  notes.push(`C1 표본 이미지 ${Math.min(40, imgs.length)}장, 영상 ${probed}개`);

  // ---------- C2 ----------
  const maps = files.filter((f) => /sitemap[^/]*\.xml$/i.test(f));
  if (maps.length) err("C2", `sitemap ${maps.length}개`);
  if (!existsSync(path.join(dist, "robots.txt")) || !/Disallow: \/\s*$/.test(readFileSync(path.join(dist, "robots.txt"), "utf8"))) err("C2", "robots.txt(Disallow: /)가 없습니다");

  // 지문: 같은 입력이면 같은 값(결정적 IV, 06 5.4·5.5). 파일 이름은 쓰지 않는다
  const fp = createHash("sha256");
  for (const f of files.map(rel).sort()) fp.update(f).update("\0").update(createHash("sha256").update(readFileSync(path.join(dist, f))).digest());
  const bytes = files.reduce((a, f) => a + statSync(f).size, 0);
  notes.push(`지문 ${fp.digest("hex").slice(0, 16)} (파일 ${files.length}개, ${(bytes / 1048576).toFixed(1)}MB, HTML ${htmlCount}쪽)`);
  notes.push(`요약: A2 ${a2}, A3 ${a3}, A4 ${a4}, B1 ${b1 + qLeak}, B2 ${b2}, C1 ${c1}, C2 ${maps.length}`);

  for (const n of notes) console.log(n);
  for (const e of errors) console.error(e);
  console.log(errors.length ? `배포물 검사: 오류 ${errors.length}건` : "배포물 검사: 통과");
  process.exit(errors.length ? 1 : 0);
}

await main();
