#!/usr/bin/env node
// 미디어 파이프라인 (06 4절, 7-7). 빌드 3단계.
//   node scripts/media.mjs            원본 → 파생본(site/.cache/media/), site/src/data/media-manifest.json
//   node scripts/media.mjs --plan     필요한 id 목록(site/.cache/media-plan.txt), 캐시에 없는 raw 원본 경로(site/.cache/lfs-need.txt, 원형 썸네일 포함),
//                                     raw 원본 oid 목록(site/.cache/lfs-oids.txt, CI LFS 캐시 키)만 쓴다(LFS 내려받기 없이)
//   node scripts/media.mjs --publish  dist 안 페이지·데이터가 가리키는 id의 파생본을 dist/m/로 복사(7-12 encrypt.mjs 전까지 임시)
// 원본: 위키가 있는 stem의 raw 폴더(images, cover, keyframes, thumbnail, video.mp4, page-full.png),
//       제품 사진 축소본(site/src/data/product-photos.json), 사이트 사진(site/src/assets/photos/).
// id = sha256(oid + "\0" + 레시피 이름 + 레시피 버전) 앞 20자. oid는 LFS 포인터의 sha256(git lfs ls-files -l),
// LFS가 아니거나 작업 폴더에서 바뀐 파일은 내용 SHA-256. 파일명에 원래 경로·stem·핸들이 들어가지 않는다(05 9절 E8).
// 캐시: 캐시에 없는 id만 만들고, 끝나면 목록에 없는 파일을 지운다. 이미지는 동시 작업 = CPU 수, ffmpeg 작업은 2개씩.
// raw/·references/는 읽기만 한다(운영 규칙 1).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, copyFileSync, constants as fsc } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const CPUS = os.availableParallelism();
// sharp는 libuv 스레드 풀 크기만큼 동시에 처리한다. 프로세스 시작 전에 정해야 하므로 없으면 자기 자신을 다시 띄운다
if (!process.env.UV_THREADPOOL_SIZE) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, UV_THREADPOOL_SIZE: String(Math.max(4, CPUS)) },
  });
  process.exit(r.status ?? 1);
}

const { default: sharp } = await import("sharp");
const core = await import("../src/lib/media-core.ts");
const { RECIPES, AVIF_OPTIONS, WEBP_OPTIONS, PAGE_FULL, GIF_LOOP_MAX_WIDTH, X264_ARGS, DISC, DISC_TAG, mediaId, plannedWidths, videoTargetSize, orientedSize, sourceRecipe, parseLfsList, posterCandidates, fallbackVariant, pickCover, pairRanks } = core;
const { splitFrontmatter } = await import("../src/lib/wiki-index.ts");

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(site, "..");
const cacheDir = path.join(site, ".cache", "media");
const indexFile = path.join(cacheDir, "index.json");
const manifestFile = path.join(site, "src", "data", "media-manifest.json");
const productPhotosFile = path.join(site, "src", "data", "product-photos.json");
const sitePhotosDir = path.join(site, "src", "assets", "photos");
const dist = path.join(site, process.env.VP_DIST ?? "dist");

// 06 4.4 예산
const MB = 1024 * 1024;
export const BUDGET = { media: 500 * MB, file: 50 * MB, site: 600 * MB };
const IMAGE_JOBS = CPUS;
const FFMPEG_JOBS = 2;

const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const log = (...a) => console.log(...a);
const rel = (abs) => path.relative(root, abs).split(path.sep).join("/");

if (args.has("--publish")) {
  publish();
  process.exit(0);
}

// ---------------------------------------------------------------- 원본 목록
const sources = listSources();
const oids = sourceOids(sources.map((s) => s.path));
const needed = new Map(); // id → {recipe, oid, paths[]}
for (const s of sources) {
  const oid = oids.get(s.path);
  const id = mediaId(oid, RECIPES[s.recipe]);
  s.id = id;
  const n = needed.get(id);
  if (n) n.paths.push(s.path);
  else needed.set(id, { id, recipe: s.recipe, oid, paths: [s.path] });
}

mkdirSync(cacheDir, { recursive: true });
const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : {};
const isCached = (id) => {
  const e = index[id];
  return !!e && e.recipe === `${needed.get(id).recipe}@${RECIPES[needed.get(id).recipe].version}` && Object.keys(e.variants).length > 0 && Object.keys(e.variants).every((v) => existsSync(path.join(cacheDir, `${id}-${v}`)));
};
const missing = [...needed.values()].filter((n) => !isCached(n.id));

if (args.has("--plan")) {
  const ids = [...needed.keys()].sort();
  // 캐시 키(5.3)에는 원형 썸네일도 넣는다(8-7): 카드 사진만 바뀌면 id 목록이 같아 키가 맞고 저장을 건너뛰어, 실행마다 그 원본을 LFS로 받아 다시 만들었다
  const discLines = [...discSources().keys()].sort().map((id) => `${id}-${DISC.variant} ${DISC_TAG}`);
  writeFileSync(path.join(site, ".cache", "media-plan.txt"), [...ids, ...discLines].join("\n") + "\n");
  // CI 5.2: 캐시에 없는 id의 raw 원본만 git lfs pull --include로 받는다(커밋된 제품·사이트 사진은 LFS가 아님).
  // 원형 썸네일(d160)도 원본에서 만드므로, 그 변형이 캐시에 없는 카드 사진의 원본을 더한다
  const discMissing = [...discSources()].filter(([id]) => {
    const e = index[id];
    return !(e && e.disc === DISC_TAG && e.variants?.[DISC.variant] && existsSync(path.join(cacheDir, `${id}-${DISC.variant}`)));
  });
  const need = [...new Set([...missing.map((n) => n.paths[0]), ...discMissing.map(([, p]) => p)].filter((p) => p.startsWith("raw/")))].sort();
  writeFileSync(path.join(site, ".cache", "lfs-need.txt"), need.length ? need.join("\n") + "\n" : "");
  // LFS 객체 캐시 키(5.3): 사이트가 쓰는 raw 원본 전체의 oid(내용이 같은 파일은 한 번)
  const lfsOids = [...new Set(sources.filter((s) => s.path.startsWith("raw/")).map((s) => oids.get(s.path)))].sort();
  writeFileSync(path.join(site, ".cache", "lfs-oids.txt"), lfsOids.join("\n") + "\n");
  log(`필요 ${ids.length}개, 캐시에 없음 ${missing.length}개(원형 썸네일 ${discMissing.length}) → site/.cache/media-plan.txt, 받을 LFS 원본 ${need.length}개 → site/.cache/lfs-need.txt, raw oid ${lfsOids.length}개 → site/.cache/lfs-oids.txt`);
  for (const n of missing.sort((a, b) => a.id.localeCompare(b.id))) log(`${n.id}\t${n.paths[0]}`);
  process.exit(0);
}

// ---------------------------------------------------------------- 만들기
const ffmpegVersion = toolVersion("ffmpeg");
const tools = { sharp: sharp.versions.sharp, vips: sharp.versions.vips, ffmpeg: ffmpegVersion ?? "없음" };
log(`원본 ${sources.length}개(고유 ${needed.size}), 캐시 적중 ${needed.size - missing.length}, 새로 ${missing.length} · 이미지 ${IMAGE_JOBS}개·ffmpeg ${FFMPEG_JOBS}개씩 · sharp ${tools.sharp}, libvips ${tools.vips}, ffmpeg ${tools.ffmpeg}`);
if (missing.some((n) => n.recipe === "video" || n.recipe === "gif") && !ffmpegVersion) fail("ffmpeg가 없습니다(영상·GIF 파생본). macOS: brew install ffmpeg, Ubuntu: apt-get install ffmpeg");

// 이미지 작업이 동시에 CPU 수만큼 돌기 때문에 libvips 안쪽 스레드는 1개로 둔다(과다 구독 방지)
sharp.concurrency(1);
sharp.cache(false);

const failures = [];
let done = 0;
let sinceFlush = 0;
const tmpDir = path.join(cacheDir, ".tmp");
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });

const ffmpegKinds = new Set(["video", "gif"]);
await Promise.all([
  pool(missing.filter((n) => !ffmpegKinds.has(n.recipe)), IMAGE_JOBS, runJob),
  pool(missing.filter((n) => ffmpegKinds.has(n.recipe)), FFMPEG_JOBS, runJob),
]);
rmSync(tmpDir, { recursive: true, force: true });
flushIndex();
if (failures.length) {
  for (const f of failures) console.error(`ERROR 미디어 ${f.path}: ${f.message}`);
  fail(`파생본 실패 ${failures.length}건`);
}

// 160 원형 썸네일(04 13절, 7-11): 게시물 카드 사진의 같은 id에 d160.webp. 카드 사진이 바뀌면 옛 변형을 지운다
const discIds = discSources();
let discMade = 0;
for (const [id, src] of discIds) {
  const e = index[id];
  if (!e) continue;
  const file = path.join(cacheDir, `${id}-${DISC.variant}`);
  if (e.disc === DISC_TAG && e.variants[DISC.variant] && existsSync(file)) continue;
  const tmp = path.join(cacheDir, `.${id}-${DISC.variant}`);
  try {
    if (isLfsPointer(path.join(root, src))) throw new Error("LFS 객체가 없습니다(git lfs pull --include 필요)");
    const info = await sharp(path.join(root, src), { autoOrient: true, page: 0 }).resize(DISC.size, DISC.size, { fit: "cover", position: "centre" }).webp(DISC.webp).toFile(tmp);
    renameSync(tmp, file);
    e.variants[DISC.variant] = { w: info.width, h: info.height, bytes: statSync(file).size };
    e.disc = DISC_TAG;
    discMade++;
  } catch (err) {
    failures.push({ path: src, message: `원형 썸네일: ${err.message}` });
  }
}
for (const [id, e] of Object.entries(index)) {
  if (discIds.has(id) || !e.variants?.[DISC.variant]) continue;
  delete e.variants[DISC.variant];
  delete e.disc;
  rmSync(path.join(cacheDir, `${id}-${DISC.variant}`), { force: true });
}
flushIndex();
if (failures.length) {
  for (const f of failures) console.error(`ERROR 미디어 ${f.path}: ${f.message}`);
  fail(`파생본 실패 ${failures.length}건`);
}

// 정리: 목록에 없는 id의 파일과 색인 항목을 지운다
let pruned = 0;
for (const name of readdirSync(cacheDir)) {
  if (name === "index.json" || name.startsWith(".")) continue;
  const id = name.slice(0, 20);
  if (!needed.has(id)) {
    rmSync(path.join(cacheDir, name));
    pruned++;
  }
}
for (const id of Object.keys(index)) if (!needed.has(id)) delete index[id];
flushIndex();

// ---------------------------------------------------------------- 목록과 예산
const manifest = { version: 1, tools, sources: {}, media: {} };
const byPath = new Map(sources.map((s) => [s.path, s.id]));
for (const s of [...sources].sort((a, b) => a.path.localeCompare(b.path))) manifest.sources[s.path] = s.id;
const perRecipe = {};
let total = 0;
let largest = { bytes: 0, name: "" };
for (const id of [...needed.keys()].sort()) {
  const e = index[id];
  const n = needed.get(id);
  const v = Object.fromEntries(Object.entries(e.variants).map(([k, x]) => [k, [x.w, x.h]]));
  const item = { recipe: n.recipe, w: 0, h: 0, v };
  if (n.recipe === "video") {
    [item.w, item.h] = v["720.mp4"];
    item.duration = e.duration;
    item.poster = posterFor(n.paths[0]);
  } else if (n.recipe === "page-full") {
    [item.w, item.h] = [e.src.w, e.src.h];
    item.tiles = Object.keys(v).length;
  } else {
    if (n.recipe === "gif") item.animated = !!e.animated;
    const fb = fallbackVariant(item) ?? { w: e.src.w, h: e.src.h };
    [item.w, item.h] = [fb.w, fb.h];
  }
  manifest.media[id] = item;
  const r = (perRecipe[n.recipe] ??= { sources: 0, files: 0, bytes: 0 });
  r.sources++;
  for (const [k, x] of Object.entries(e.variants)) {
    r.files++;
    r.bytes += x.bytes;
    total += x.bytes;
    if (x.bytes > largest.bytes) largest = { bytes: x.bytes, name: `${id}-${k} (${n.paths[0]})` };
    if (x.bytes > BUDGET.file) failures.push({ path: n.paths[0], message: `${k} ${mb(x.bytes)}MB, 파일 하나 50MB 초과(06 4.4)` });
  }
}
mkdirSync(path.dirname(manifestFile), { recursive: true });
writeFileSync(manifestFile, JSON.stringify(manifest) + "\n");

for (const [k, r] of Object.entries(perRecipe).sort()) log(`  ${k.padEnd(9)} 원본 ${String(r.sources).padStart(4)} · 파일 ${String(r.files).padStart(5)} · ${mb(r.bytes).padStart(7)}MB`);
log(`미디어 합계 ${mb(total)}MB / 예산 500MB, 가장 큰 파일 ${mb(largest.bytes)}MB ${largest.name}`);
log(`원형 썸네일 ${discIds.size}장(새로 ${discMade}) · ${(Object.keys(index).filter((id) => index[id].variants?.[DISC.variant]).reduce((a, id) => a + index[id].variants[DISC.variant].bytes, 0) / 1024).toFixed(0)}KB`);
log(`새로 ${missing.length} · 정리 ${pruned}개 파일 · ${((Date.now() - t0) / 1000).toFixed(1)}초 → site/src/data/media-manifest.json`);
if (total > BUDGET.media) failures.push({ path: "(합계)", message: `미디어 ${mb(total)}MB, 예산 500MB 초과(06 4.4 줄이는 순서를 따른다)` });
if (failures.length) {
  for (const f of failures) console.error(`ERROR 예산 ${f.path}: ${f.message}`);
  process.exit(1);
}

// =================================================================== 함수
function posterFor(videoPath) {
  // videoPath: raw/{p}/{stem}/[dir/]video.mp4
  const m = /^(raw\/(?:blog|insta)\/[^/]+)\/(?:((?:video|slide)-\d+)\/)?video\.mp4$/.exec(videoPath);
  if (!m) return null;
  for (const c of posterCandidates(m[2] ?? ".")) {
    const id = byPath.get(`${m[1]}/${c}`);
    if (id) return id;
  }
  return null;
}

/**
 * 원형 썸네일을 만들 원본: 게시물마다 카드 사진 하나(04 13절). 위키 `## 대표 이미지` 임베드 중 파생본 목록에 있는 것,
 * 그중 OCR 글자가 없는 첫 컷, 블로그·인스타 짝의 둘째는 다음 후보(site-data.ts와 같은 pickCover·pairRanks, 8-3 C5).
 * 돌려주는 값: 사진 id → 원본 경로
 */
function discSources() {
  const out = new Map();
  const posts = [];
  const pathId = new Map(sources.map((s) => [s.path, s.id]));
  const postsDir = path.join(root, "wiki", "posts");
  for (const name of readdirSync(postsDir).filter((n) => n.endsWith(".md")).sort()) {
    const { data, body } = splitFrontmatter(readFileSync(path.join(postsDir, name), "utf8"));
    const rawDir = String(data.raw ?? "").replace(/\/$/, "");
    if (!rawDir) continue;
    const lines = body.split("\n");
    const i = lines.findIndex((l) => l.trim() === "## 대표 이미지");
    if (i < 0) continue;
    const sec = [];
    for (const l of lines.slice(i + 1)) {
      if (/^## /.test(l)) break;
      sec.push(l);
    }
    const ocrFile = path.join(root, rawDir, "ocr.json");
    const ocr = existsSync(ocrFile) ? (JSON.parse(readFileSync(ocrFile, "utf8")).items ?? {}) : {};
    const reps = [];
    for (const m of sec.join("\n").matchAll(/!\[\[(raw\/[^\]|]+)\]\]/g)) {
      const id = pathId.get(m[1]);
      const recipe = id && needed.get(id)?.recipe;
      if (!id || !(recipe === "photo" || recipe === "frame" || recipe === "gif")) continue;
      reps.push({ id, path: m[1], text: !!ocr[m[1].slice(rawDir.length + 1)]?.text?.trim() });
    }
    const id = name.slice(0, -3);
    const influencer = /\[\[wiki\/influencers\/([^\]|]+)\]\]/.exec(String(data.influencer ?? ""))?.[1] ?? "";
    const campaign = typeof data.campaign_no === "number" ? data.campaign_no : null; // site-data num()과 같게
    posts.push({ id, date: String(data.published_at), influencer, campaign, platform: String(data.platform), reps });
  }
  const ranks = pairRanks(posts);
  for (const p of posts) {
    const c = pickCover(p.reps, ranks.get(p.id) ?? 0);
    if (c) out.set(c.id, c.path);
  }
  return out;
}

function listSources() {
  const out = [];
  const postsDir = path.join(root, "wiki", "posts");
  const stems = readdirSync(postsDir).filter((n) => n.endsWith(".md")).map((n) => n.slice(0, -3)).sort();
  for (const stem of stems) {
    const platform = /^\d{8}-(blog|insta)-/.exec(stem)?.[1];
    if (!platform) fail(`게시물 파일명이 stem 형식이 아닙니다: ${stem}`);
    const dir = path.join(root, "raw", platform, stem);
    if (!existsSync(dir)) fail(`E2 raw 폴더가 없습니다: raw/${platform}/${stem}`);
    for (const f of walk(dir, dir)) {
      const recipe = sourceRecipe(f);
      if (recipe) out.push({ path: `raw/${platform}/${stem}/${f}`, recipe });
    }
  }
  // 제품 사진 축소본(W8): 커밋된 파일이 원본
  if (existsSync(productPhotosFile)) {
    const map = JSON.parse(readFileSync(productPhotosFile, "utf8"));
    for (const [ref, file] of Object.entries(map)) {
      if (!existsSync(path.join(root, file))) fail(`E2 제품 사진 축소본이 없습니다: ${file} (${ref})`);
      out.push({ path: file, recipe: "photo" });
    }
  }
  // 사이트 사진(로그인·홈 연출컷 후보, 7-8에서 씀). 파일명에 핸들이 있어도 공개 이름은 id
  if (existsSync(sitePhotosDir))
    for (const n of readdirSync(sitePhotosDir).sort()) if (/\.(jpe?g|png|webp)$/i.test(n)) out.push({ path: rel(path.join(sitePhotosDir, n)), recipe: "photo" });
  // 같은 파일이 두 번 나오지 않게
  const seen = new Set();
  return out.filter((s) => (seen.has(s.path) ? false : (seen.add(s.path), true)));
}

function walk(dir, base) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith(".") || name === "clips" || name === "source") continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, base));
    else out.push(path.relative(base, p).split(path.sep).join("/"));
  }
  return out;
}

/** 경로 → oid. LFS 포인터 oid를 쓰고, LFS가 아니거나 작업 폴더에서 바뀐 파일은 내용 SHA-256 */
function sourceOids(paths) {
  const lfs = new Map();
  const r = spawnSync("git", ["lfs", "ls-files", "-l"], { cwd: root, encoding: "utf8", maxBuffer: 64 * MB });
  if (r.status === 0) for (const [p, o] of parseLfsList(r.stdout)) lfs.set(p, o);
  const changed = new Set();
  const st = spawnSync("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "raw", "site/src"], { cwd: root, encoding: "utf8", maxBuffer: 64 * MB });
  if (st.status === 0) for (const e of st.stdout.split("\0")) if (e.length > 3) changed.add(e.slice(3));
  const out = new Map();
  let hashed = 0;
  for (const p of paths) {
    const o = !changed.has(p) && lfs.get(p);
    if (o) out.set(p, o);
    else {
      out.set(p, sha256File(path.join(root, p)));
      hashed++;
    }
  }
  if (!args.has("--plan") || hashed) log(`원본 해시: LFS oid ${paths.length - hashed}, 내용 SHA-256 ${hashed}`);
  return out;
}

function sha256File(file) {
  const buf = readFileSync(file);
  if (buf.length < 200 && buf.toString("utf8").startsWith("version https://git-lfs")) fail(`LFS 포인터만 있고 oid 목록에 없습니다: ${rel(file)}`);
  return createHash("sha256").update(buf).digest("hex");
}

async function pool(items, size, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]);
  });
  await Promise.all(workers);
}

async function runJob(n) {
  const src = path.join(root, n.paths[0]);
  const t = Date.now();
  try {
    if (isLfsPointer(src)) throw new Error("LFS 객체가 없습니다(git lfs pull --include 필요)");
    const entry = { kind: n.recipe, oid: n.oid, recipe: `${n.recipe}@${RECIPES[n.recipe].version}`, variants: {}, tools: {} };
    if (n.recipe === "photo" || n.recipe === "frame") await photoJob(n, src, entry, RECIPES[n.recipe]);
    else if (n.recipe === "gif") await gifJob(n, src, entry);
    else if (n.recipe === "video") await videoJob(n, src, entry);
    else if (n.recipe === "page-full") await pageFullJob(n, src, entry);
    index[n.id] = entry;
  } catch (e) {
    failures.push({ path: n.paths[0], message: e.message });
  }
  done++;
  if (++sinceFlush >= 50) {
    flushIndex();
    sinceFlush = 0;
  }
  if (n.recipe === "video" || done % 100 === 0 || done === missing.length)
    log(`  [${done}/${missing.length}] ${n.recipe} ${((Date.now() - t) / 1000).toFixed(1)}초${n.recipe === "video" ? ` ${n.id}` : ""}`);
}

function isLfsPointer(file) {
  if (statSync(file).size > 200) return false;
  return readFileSync(file, "utf8").startsWith("version https://git-lfs");
}

/** 만들어진 파일을 임시 폴더에서 캐시로 옮기고 크기를 기록 */
function commit(entry, id, variant, tmp, w, h) {
  const bytes = statSync(tmp).size;
  renameSync(tmp, path.join(cacheDir, `${id}-${variant}`));
  entry.variants[variant] = { w, h, bytes };
}

async function photoJob(n, src, entry, recipe, page = 0) {
  const meta = await sharp(src, { page }).metadata();
  const [sw, sh] = orientedSize(meta.width, meta.pageHeight && meta.pages > 1 ? meta.pageHeight : meta.height, meta.orientation);
  entry.src = { w: sw, h: sh };
  entry.tools.sharp = sharp.versions.sharp;
  for (const [fmt, steps, opts] of [["avif", recipe.avif, AVIF_OPTIONS], ["webp", recipe.webp, WEBP_OPTIONS]]) {
    for (const [step] of plannedWidths(sw, steps)) {
      const variant = `${step}.${fmt}`;
      const tmp = path.join(tmpDir, `${n.id}-${variant}`);
      const info = await sharp(src, { autoOrient: true, page })
        .resize({ width: step, withoutEnlargement: true })
        [fmt](opts)
        .toFile(tmp);
      commit(entry, n.id, variant, tmp, info.width, info.height);
    }
  }
}

async function gifJob(n, src, entry) {
  const meta = await sharp(src).metadata();
  const frames = meta.pages ?? 1;
  if (frames < 2) {
    // 프레임 1개 GIF는 사진으로 처리(06 4.2)
    entry.animated = false;
    return photoJob(n, src, entry, RECIPES.photo);
  }
  entry.animated = true;
  entry.frames = frames;
  await photoJob(n, src, entry, RECIPES.gif); // 첫 프레임 정지 화면
  const variant = `${GIF_LOOP_MAX_WIDTH}.mp4`;
  const tmp = path.join(tmpDir, `${n.id}-${variant}`);
  await ffmpeg(["-i", src, "-vf", `scale='2*trunc(min(${GIF_LOOP_MAX_WIDTH},iw)/2)':-2:flags=lanczos,format=yuv420p`, ...X264_ARGS, "-an", "-movflags", "+faststart", "-map_metadata", "-1", tmp]);
  const p = probe(tmp);
  entry.tools.ffmpeg = ffmpegVersion;
  commit(entry, n.id, variant, tmp, p.width, p.height);
}

async function videoJob(n, src, entry) {
  const p = probe(src);
  const [tw, th] = videoTargetSize(p.width, p.height);
  const variant = "720.mp4";
  const tmp = path.join(tmpDir, `${n.id}-${variant}`);
  const audio = p.audio ? ["-map", "0:a:0", "-c:a", "aac", "-b:a", "96k", "-ac", "2"] : ["-an"];
  // 회전 메타데이터는 ffmpeg 자동 회전(기본 켜짐)으로 펴서 저장한다
  await ffmpeg(["-i", src, "-map", "0:v:0", "-vf", `scale=${tw}:${th}:flags=lanczos,format=yuv420p`, ...X264_ARGS, ...audio, "-movflags", "+faststart", "-map_metadata", "-1", tmp]);
  const out = probe(tmp);
  entry.src = { w: p.width, h: p.height };
  entry.duration = Math.round(out.duration * 1000) / 1000;
  entry.audio = !!p.audio;
  entry.tools.ffmpeg = ffmpegVersion;
  commit(entry, n.id, variant, tmp, out.width, out.height);
}

async function pageFullJob(n, src, entry) {
  const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
  entry.src = { w: info.width, h: info.height };
  entry.tools.sharp = sharp.versions.sharp;
  const tiles = Math.ceil(info.height / PAGE_FULL.tileHeight);
  for (let i = 0; i < tiles; i++) {
    const top = i * PAGE_FULL.tileHeight;
    const height = Math.min(PAGE_FULL.tileHeight, info.height - top);
    const variant = `t${String(i + 1).padStart(2, "0")}.webp`;
    const tmp = path.join(tmpDir, `${n.id}-${variant}`);
    const out = await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .extract({ left: 0, top, width: info.width, height })
      .webp({ quality: PAGE_FULL.quality, effort: PAGE_FULL.effort })
      .toFile(tmp);
    commit(entry, n.id, variant, tmp, out.width, out.height);
  }
}

/** ffprobe: 표시 크기(회전 반영), 길이, 소리 유무 */
function probe(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8", maxBuffer: 16 * MB });
  if (r.status !== 0) throw new Error(`ffprobe 실패: ${r.stderr.trim().split("\n").pop()}`);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === "video");
  if (!v) throw new Error("영상 스트림이 없습니다");
  const rot = Math.abs(Number(v.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)) % 180;
  const [width, height] = rot === 90 ? [v.height, v.width] : [v.width, v.height];
  return { width, height, duration: Number(j.format?.duration ?? v.duration ?? 0), audio: j.streams.some((s) => s.codec_type === "audio") };
}

function ffmpeg(a) {
  return new Promise((resolve, reject) => {
    const p = spawn("ffmpeg", ["-nostdin", "-hide_banner", "-v", "error", "-y", ...a], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg 종료 코드 ${code}: ${err.trim().split("\n").slice(-2).join(" / ")}`))));
  });
}

function toolVersion(cmd) {
  const r = spawnSync(cmd, ["-version"], { encoding: "utf8" });
  if (r.status !== 0) return null;
  return /version (\S+)/.exec(r.stdout)?.[1] ?? "?";
}

function flushIndex() {
  const tmp = `${indexFile}.part`;
  writeFileSync(tmp, JSON.stringify(index));
  renameSync(tmp, indexFile);
}

function mb(bytes) {
  return (bytes / MB).toFixed(1);
}

function fail(msg) {
  console.error(`ERROR 미디어: ${msg}`);
  process.exit(1);
}

/** dist 안 HTML·데이터가 가리키는 미디어 id의 파생본을 dist/m/로 복사. 7-12에서 encrypt.mjs가 이 일을 맡는다 */
function publish() {
  if (!existsSync(manifestFile)) fail("media-manifest.json이 없습니다(media.mjs 먼저)");
  if (!existsSync(dist)) fail("dist가 없습니다(astro build 먼저)");
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  const used = new Set();
  const textFiles = [];
  const walkDist = (d) => {
    for (const name of readdirSync(d)) {
      const p = path.join(d, name);
      if (statSync(p).isDirectory()) {
        if (p !== path.join(dist, "m")) walkDist(p);
      } else if (/\.(html|json|js|vpe)$/.test(name)) textFiles.push(p);
    }
  };
  walkDist(dist);
  // 데이터 파일(/_data/*.vpe)은 gzip(JSON)이다(7-9). 7-12에서 암호화되면 encrypt.mjs가 평문 단계에서 이 일을 맡는다
  const textOf = (f) => {
    const b = readFileSync(f);
    return (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString("utf8");
  };
  for (const f of textFiles) for (const m of textOf(f).matchAll(/[0-9a-f]{20}/g)) if (manifest.media[m[0]]) used.add(m[0]);
  // 영상이 쓰이면 그 포스터도 쓰인다
  for (const id of [...used]) if (manifest.media[id].poster) used.add(manifest.media[id].poster);
  const out = path.join(dist, "m");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  let files = 0;
  let bytes = 0;
  let largest = 0;
  for (const id of [...used].sort()) {
    for (const v of Object.keys(manifest.media[id].v)) {
      const name = `${id}-${v}`;
      const from = path.join(cacheDir, name);
      if (!existsSync(from)) fail(`E2 캐시에 파생본이 없습니다: ${name}(media.mjs 다시 실행)`);
      copyFileSync(from, path.join(out, name), fsc.COPYFILE_FICLONE);
      const b = statSync(from).size;
      files++;
      bytes += b;
      largest = Math.max(largest, b);
    }
  }
  log(`dist/m: id ${used.size}개(목록 ${Object.keys(manifest.media).length}개 중), 파일 ${files}개, ${mb(bytes)}MB, 가장 큰 파일 ${mb(largest)}MB`);
  if (bytes > BUDGET.media) fail(`dist/m ${mb(bytes)}MB, 미디어 예산 500MB 초과`);
  if (largest > BUDGET.file) fail(`파일 하나 ${mb(largest)}MB, 50MB 초과`);
}
