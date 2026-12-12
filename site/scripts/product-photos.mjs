#!/usr/bin/env node
// 제품·회사 사진 축소본 (W8, 06 4.2). references/가 있는 PC에서만 실행한다(로컬 전용 자료, git 미추적).
//   node scripts/product-photos.mjs          위키·초안이 임베드한 ![[references/...이미지]]마다 축소본을 만든다
//   node scripts/product-photos.mjs --check  references 없이 대응 표와 커밋된 파일만 확인(CI·빌드 점검용)
// 결과: site/src/assets/products/{폴더}-{경로 해시 10자}.webp (긴 변 기준 폭 ≤ 1600, WebP quality 90, 메타데이터 없음)
//       site/src/data/product-photos.json  {"references/img/...": "site/src/assets/products/....webp"}
// 축소본은 일반 git으로 커밋한다(LFS 아님, 06 3절). media.mjs가 이 파일을 원본으로 써서 AVIF·WebP 변형을 만든다.
// 원본 파일명(한글·업로더 이름)은 축소본 이름에 넣지 않는다. 공개 파일명은 어차피 media.mjs의 내용 해시 id다.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(site, "..");
const outDir = path.join(site, "src", "assets", "products");
const mapFile = path.join(site, "src", "data", "product-photos.json");
const MAX_WIDTH = 1600;
const QUALITY = 90;

const embeds = new Set();
for (const dir of ["wiki", "outputs"]) {
  for (const f of walk(path.join(root, dir))) {
    if (!f.endsWith(".md")) continue;
    for (const m of readFileSync(f, "utf8").matchAll(/!\[\[(references\/[^\]|#\n]+?\.(?:jpe?g|png|webp))(?:[|#][^\]]*)?\]\]/gi)) embeds.add(m[1].normalize("NFC"));
  }
}
const refs = [...embeds].sort();

if (process.argv.includes("--check")) {
  const map = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, "utf8")) : {};
  const bad = refs.filter((r) => !map[r] || !existsSync(path.join(root, map[r])));
  for (const r of bad) console.error(`ERROR E2 ${r}: 축소본 대응이 없습니다(node scripts/product-photos.mjs를 references가 있는 PC에서 실행)`);
  console.log(`제품 사진 임베드 ${refs.length}개, 대응 없음 ${bad.length}`);
  process.exit(bad.length ? 1 : 0);
}

if (!existsSync(path.join(root, "references"))) {
  console.error("references/가 없습니다. 축소본은 references가 있는 PC에서 만들어 커밋합니다(W8).");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const map = {};
const keep = new Set();
let bytes = 0;
for (const ref of refs) {
  const src = path.join(root, ref);
  if (!existsSync(src)) {
    console.error(`ERROR E2 ${ref}: 원본이 없습니다`);
    process.exitCode = 1;
    continue;
  }
  const folder = ref.startsWith("references/img/") ? ref.split("/")[2] : "company";
  const slug = folder.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "photo";
  const name = `${slug}-${createHash("sha256").update(ref).digest("hex").slice(0, 10)}.webp`;
  const out = path.join(outDir, name);
  const info = await sharp(src, { autoOrient: true }).resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality: QUALITY, effort: 6 }).toFile(out);
  map[ref] = path.relative(root, out).split(path.sep).join("/");
  keep.add(name);
  bytes += info.size;
  console.log(`${ref} → ${name} ${info.width}x${info.height} ${(info.size / 1024).toFixed(0)}KB`);
}
for (const n of readdirSync(outDir)) if (!keep.has(n)) rmSync(path.join(outDir, n));
mkdirSync(path.dirname(mapFile), { recursive: true });
writeFileSync(mapFile, JSON.stringify(map, null, 2) + "\n");
console.log(`축소본 ${keep.size}개, ${(bytes / 1024 / 1024).toFixed(2)}MB → site/src/data/product-photos.json`);

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
