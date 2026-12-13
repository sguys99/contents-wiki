#!/usr/bin/env node
// 글꼴 서브셋 (06 8절, 7-7). 빌드 4단계.
// 글자 집합 = wiki/**/*.md + outputs/**(md·txt) + site/src/**의 화면 문구(astro·ts·mjs·css) + ASCII 전체.
// 집합이 지난 빌드와 같고 결과 파일이 있으면 건너뛴다(site/.cache/fonts/chars.txt의 SHA-256 비교).
// 결과: site/src/assets/fonts/subset/VPSans-wght.woff2(Pretendard 서브셋, 이름 표 VP Sans), NotoSerifKR-wght-subset.woff2
//       (git 미추적, 빌드마다 만든다). tokens.css의 @font-face가 이 파일을 가리킨다. EB Garamond는 라틴 서브셋 그대로.
// 서브셋은 fonttools(pyftsubset와 같은 모듈)를 uv로 띄워 만든다. 버전은 아래에 고정.
// 입력 글꼴에 없는 글자는 경고로 낸다(시스템 글꼴로 대체됨). 새 글자는 다음 빌드에 자동으로 들어간다.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const FONTTOOLS = "fonttools==4.69.1";
export const BROTLI = "brotli==1.2.1";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(site, "..");
const cache = path.join(site, ".cache", "fonts");
const fontsDir = path.join(site, "src", "assets", "fonts");
const outDir = path.join(fontsDir, "subset");
const OUTPUTS = ["VPSans-wght.woff2", "NotoSerifKR-wght-subset.woff2"];

const t0 = Date.now();
const chars = new Set();
for (let c = 0x20; c < 0x7f; c++) chars.add(String.fromCharCode(c));
const add = (text) => {
  for (const ch of text.normalize("NFC")) if (ch.codePointAt(0) >= 0x20 && !/\s/u.test(ch)) chars.add(ch);
};
for (const f of walk(path.join(root, "wiki"))) if (f.endsWith(".md")) add(readFileSync(f, "utf8"));
for (const f of walk(path.join(root, "outputs"))) if (/\.(md|txt)$/.test(f)) add(readFileSync(f, "utf8"));
// 화면 문구만: 주석(/* */, //, <!-- -->)은 빼고 읽는다. 시험 파일도 뺀다
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
for (const f of walk(path.join(site, "src")))
  if (/\.(astro|ts|mjs|css)$/.test(f) && !/\.test\.ts$/.test(f) && !f.includes(`${path.sep}data${path.sep}`)) add(stripComments(readFileSync(f, "utf8")));
chars.add(" ");

const text = [...chars].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join("");
const hangul = [...text].filter((c) => c >= "가" && c <= "힣").length;
// Noto Serif KR은 @font-face unicode-range(tokens.css) 안의 글자만 쓰이므로 그 범위의 글자만 남긴다(8-7).
// 범위 밖 글자(라틴·숫자·기호·한자)는 EB Garamond·VP Sans·시스템 글꼴이 그려 서브셋에 있어도 받기만 하고 쓰이지 않았다
const tokensCss = readFileSync(path.join(site, "src", "styles", "tokens.css"), "utf8");
const notoRange = /@font-face\s*{[^}]*NotoSerifKR-wght-subset[^}]*unicode-range:\s*([^;]+);/.exec(tokensCss)?.[1].replace(/\s+/g, "") ?? "";
if (!notoRange) {
  console.error("ERROR 글꼴: tokens.css에서 Noto Serif KR의 unicode-range를 찾지 못했습니다");
  process.exit(1);
}
const hash = createHash("sha256").update(text).update("\0").update(notoRange).digest("hex");
mkdirSync(cache, { recursive: true });
const textFile = path.join(cache, "chars.txt");
const stampFile = path.join(cache, "stamp.json");
const stamp = existsSync(stampFile) ? JSON.parse(readFileSync(stampFile, "utf8")) : null;
const fresh = stamp?.hash === hash && stamp?.tool === FONTTOOLS && OUTPUTS.every((o) => existsSync(path.join(outDir, o)));

let result = stamp?.result;
if (!fresh) {
  writeFileSync(textFile, text);
  const r = spawnSync(
    "uv",
    ["run", "--no-project", "--with", FONTTOOLS, "--with", BROTLI, "python", path.join(site, "scripts", "subset_fonts.py"), "--text-file", textFile, "--fonts-dir", fontsDir, "--out", outDir, "--noto-range", notoRange],
    { cwd: root, encoding: "utf8" },
  );
  if (r.status !== 0) {
    console.error(r.stderr || r.error?.message);
    console.error("ERROR 글꼴: 서브셋 실패(uv와 네트워크가 필요합니다. 처음 한 번 fonttools·brotli를 받습니다)");
    process.exit(1);
  }
  result = JSON.parse(r.stdout.trim().split("\n").pop());
  writeFileSync(stampFile, JSON.stringify({ hash, tool: FONTTOOLS, result }, null, 2));
}

const ebg = statSync(path.join(fontsDir, "EBGaramond-wght-latin.woff2")).size;
let total = ebg;
for (const f of result) {
  total += f.bytes;
  console.log(`  ${f.file.padEnd(30)} ${(f.bytes / 1024).toFixed(0).padStart(4)}KB · 글리프 ${f.glyphs}`);
}
console.log(`  ${"EBGaramond-wght-latin.woff2".padEnd(30)} ${(ebg / 1024).toFixed(0).padStart(4)}KB · 라틴 서브셋 그대로`);
console.log(`글자 ${[...text].length}자(한글 ${hangul}) · 합계 ${(total / 1024).toFixed(0)}KB / 650KB${fresh ? " · 글자 집합 같음, 건너뜀" : ""} · ${((Date.now() - t0) / 1000).toFixed(1)}초`);
// 본문 글꼴(VP Sans)에 없는 글자만 경고한다. Noto Serif KR(KS X 1001 입력)에 없는 글자는 제목·인용에서만 대체되므로 따로 센다
const body = result.find((f) => f.file.startsWith("VPSans"));
const serif = result.find((f) => f.file.startsWith("NotoSerif"));
// 그림 문자(이모지·국기·피부색·이체 선택자)는 원래 시스템 이모지 글꼴이 그리므로 경고에서 뺀다
const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/u;
const bodyMissing = [...(body?.missing ?? "")].filter((c) => !EMOJI.test(c));
const emojiCount = [...(body?.missing ?? "")].length - bodyMissing.length;
if (emojiCount) console.log(`  그림 문자 ${emojiCount}자는 시스템 이모지 글꼴로 그림(경고 아님)`);
if (bodyMissing.length) console.warn(`WARN 글꼴: 본문 글꼴에 없는 글자 ${bodyMissing.length}자(시스템 글꼴로 대체): ${bodyMissing.join(" ")}`);
const serifHangul = [...(serif?.missing ?? "")].filter((c) => c >= "가" && c <= "힣");
if (serifHangul.length) console.warn(`WARN 글꼴: 제목 글꼴(Noto Serif KR KS X 1001)에 없는 한글 ${serifHangul.length}자: ${serifHangul.join("")}`);
if (total > 650 * 1024) console.warn(`WARN 글꼴: 합계 ${(total / 1024).toFixed(0)}KB가 650KB를 넘습니다(06 7절)`);

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
