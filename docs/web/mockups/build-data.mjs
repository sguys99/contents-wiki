#!/usr/bin/env node
/**
 * 시안용 데이터 스냅샷 (Phase 7 작업 7-1, 시안 7-2·7-3 입력)
 *
 * 사용법 (레포 어디서든):
 *   node docs/web/mockups/build-data.mjs            # JSON만 만든다
 *   node docs/web/mockups/build-data.mjs --thumbs   # + 긴 변 800px WebP 썸네일 (바뀐 원본만 다시 만듦)
 *
 * 의존성 없음 (Node 24 내장 모듈만). --thumbs는 /opt/homebrew/bin의 cwebp·ffmpeg를 쓴다
 * (이 PC의 ffmpeg에는 WebP 인코더가 없어 GIF 첫 프레임만 ffmpeg로 PNG를 뽑은 뒤 cwebp로 바꾼다).
 *
 * 읽기 전용 원천 (운영 규칙 1: raw/·wiki/는 읽기만 한다)
 *   wiki/posts|influencers|products|overviews|company/*.md  frontmatter + 본문 절
 *   raw/{blog|insta}/{stem}/meta.json, ocr.json, scenes.json(+ video-NN/, slide-NN/), 이미지 파일 헤더(가로·세로)
 *   index.md "게시물" 표의 "요리/주제" 칸 (build_index.py가 만든 표시용 제목)
 *   outputs/{폴더}/draft.md frontmatter, 파일 목록
 *   references/ 는 제품 허브가 임베드한 이미지의 존재·크기만 확인 (로컬 전용, git 미추적)
 *
 * 출력 (docs/web/mockups/data/, 덮어씀)
 *   site.json      기준일, 게시물 57·인플루언서·제품·종합·회사·outputs
 *   graph.json     노드·엣지 (태그 노드·엣지는 layer: "tag", 게시물 2건 이상이 공유한 태그만)
 *   board.json     소재 보드: 이미지·슬라이드·표지·키프레임 전부
 *   detail/{stem}.json  게시물 상세 시안용 위키 본문 원문 + 링크 해석 목록 (DETAIL_STEMS 2건)
 *   썸네일은 docs/web/mockups/.cache/thumbs/ (gitignore)
 *
 * 경로 규칙
 *   path  = 레포 루트 기준 (`raw/insta/.../images/01.jpg`). 위키 링크·create-content 요청에 그대로 붙여 넣는 값
 *   src   = 시안 HTML(docs/web/mockups/*.html) 기준 상대 경로 = "../../../" + path
 *   thumb = 시안 HTML 기준 상대 경로 (".cache/thumbs/" + path + ".webp"). --thumbs로 만든 파일이 있을 때만 값, 없으면 null
 *   그래서 시안 HTML은 docs/web/mockups/ 바로 아래에 두고, file:// 대신 레포 루트에서 정적 서버로 연다
 *   (예: 레포 루트에서 `python3 -m http.server` → http://localhost:8000/docs/web/mockups/x.html). fetch('data/site.json')이 file://에서 막히기 때문
 *
 * 필드 출처 (값이 없으면 null, 지어내지 않는다)
 *   게시물: frontmatter 전부(schema.md 2.1) / topic = index.md "요리/주제" / summary = "## 요약" 첫 문단 /
 *           rep_images = "## 대표 이미지"의 ![[...]] 순서 / check_needed = 본문의 "확인 필요" 등장 수 /
 *           display_name·handles = 인플루언서 허브 / internal = campaign_no·route·sponsored_qty·notion_url + meta.notion.product_tags (W10) /
 *           pair_stems = 같은 인플루언서 + 같은 campaign_no + 다른 플랫폼 게시물 /
 *           media = raw meta.json(images, videos, media, slide_count, video_slides) + 폴더의 실제 파일 + scenes.json + ocr.json
 *   이미지: w·h = 파일 헤더(JPEG는 EXIF 방향 5~8이면 가로·세로를 바꿈, 브라우저 표시 기준) /
 *           orient = w/h > 1.05 landscape, < 0.95 portrait, 그 사이 square /
 *           ocr = ocr.json에 항목이 있으면 {has_text, chars}, 항목이 없으면 null (OCR 대상이 아니었음)
 *   장면: scenes.json의 id·start·end·keyframe·text_frames + 그 프레임들의 ocr.json 글자(줄 단위 중복 제거)
 *   인플루언서: frontmatter + "## 소개" 첫 문단 + 게시물 frontmatter influencer로 모은 stem
 *   제품: frontmatter + "## 특징·셀링포인트" 항목 + "## 인플루언서가 강조한 포인트" 항목(요지·건수 문구·게시물·대표 인용) +
 *         하위 ### 절 원문 + "### 회사 자료와 비교" 항목. gaps = 그 비교 절에서 요지가
 *         "드물게|거의 말하지 않은|빈칸|빈자리"를 담은 항목 원문(위키가 이미 쓴 빈칸 서술). 없으면 null이고 판정하지 않는다
 *   references 링크: [[references/X.pdf#page=N]] → "X p.N" 텍스트 (W9). 제품·회사 텍스트(text 필드)에 적용, md 필드는 원문
 */

import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FORMAT_SHORT = { "blog-post": "블로그 글", carousel: "캐러셀", reel: "릴스" };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const MOCK_DIR = path.join(ROOT, "docs/web/mockups");
const OUT_DIR = path.join(MOCK_DIR, "data");
const THUMB_DIR = path.join(MOCK_DIR, ".cache/thumbs");
const MEDIA_BASE = "../../../"; // 시안 HTML(docs/web/mockups/*.html) → 레포 루트
const THUMB_EDGE = 800;
const DETAIL_STEMS = [
  // 릴스: 릴스 중 좋아요 1위(57), 장면 12개 전부 자막 프레임·OCR, 짝 블로그가 있음
  "20260306-insta-lalajipbop-DVi-5NAEtK2",
  // 블로그: 위 릴스의 짝(같은 인플루언서·캠페인 22), recipe(레시피 2개), 이미지 45장 + 영상 1개, 위키 문법 종류가 다양
  "20260306-blog-jh99716-224206775746",
];
const ARGS = new Set(process.argv.slice(2));
const MAKE_THUMBS = ARGS.has("--thumbs");
const IMG_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
const GAP_LABEL = /드물게|거의 말하지 않은|빈칸|빈자리/;

const missing = []; // {path, from}
const warnings = [];
const rel = (abs) => path.relative(ROOT, abs).split(path.sep).join("/");
const abs = (p) => path.join(ROOT, p);
const exists = (p) => fs.existsSync(abs(p));
const readJson = (p) => (exists(p) ? JSON.parse(fs.readFileSync(abs(p), "utf8")) : null);
const src = (p) => MEDIA_BASE + p;
const thumbRel = (p) => ".cache/thumbs/" + p + ".webp";

// ---------------------------------------------------------------- frontmatter (schema.md의 한 줄 YAML 부분집합)

function splitTop(s) {
  const out = [];
  let depth = 0, q = null, cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      cur += c;
      if (c === "\\" && q === '"') { cur += s[++i] ?? ""; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === "[" || c === "{") depth++;
    if (c === "]" || c === "}") depth--;
    if (c === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim() !== "") out.push(cur);
  return out.map((x) => x.trim());
}

function parseValue(raw) {
  const s = raw.trim();
  if (s === "" || s === "null" || s === "~") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/\\(["\\])/g, "$1");
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (s.startsWith("[") && s.endsWith("]")) return splitTop(s.slice(1, -1)).map(parseValue);
  if (s.startsWith("{") && s.endsWith("}")) {
    const o = {};
    for (const part of splitTop(s.slice(1, -1))) {
      const i = part.indexOf(":");
      o[part.slice(0, i).trim()] = parseValue(part.slice(i + 1));
    }
    return o;
  }
  return s; // 날짜(YYYY-MM-DD), URL, slug 등은 문자열 그대로
}

function readPage(p) {
  const text = fs.readFileSync(abs(p), "utf8");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) throw new Error(`frontmatter 없음: ${p}`);
  const fm = {};
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const i = line.indexOf(":");
    fm[line.slice(0, i).trim()] = parseValue(line.slice(i + 1));
  }
  return { path: p, fm, body: text.slice(m[0].length) };
}

// ---------------------------------------------------------------- 본문 절

/** "## 제목" 절 본문 (다음 같은 수준 이하 제목 전까지). level 2 기본 */
function section(body, title, level = 2) {
  const lines = body.split("\n");
  const head = "#".repeat(level) + " ";
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const hm = l.match(/^(#{1,6}) /);
    if (start === -1) {
      if (l.startsWith(head) && l.slice(head.length).trim() === title) start = i + 1;
    } else if (hm && hm[1].length <= level) {
      return lines.slice(start, i).join("\n").trim();
    }
  }
  return start === -1 ? null : lines.slice(start).join("\n").trim();
}

/** 절 본문을 ### 하위 절 앞부분과 하위 절들로 나눈다 */
function subsections(md) {
  const parts = md.split(/^### /m);
  return {
    lead: parts[0].trim(),
    subs: parts.slice(1).map((p) => {
      const nl = p.indexOf("\n");
      return { title: (nl === -1 ? p : p.slice(0, nl)).trim(), md: (nl === -1 ? "" : p.slice(nl + 1)).trim() };
    }),
  };
}

const firstParagraph = (md) => (md ? md.split(/\n\s*\n/).map((x) => x.trim()).find((x) => x) ?? null : null);
const firstSentence = (t) => (t ? (t.match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0] ?? t).trim() : null);

/** 최상위 목록 항목("- " 로 시작, 들여쓴 하위 줄 포함) 원문 블록들 */
function topBullets(md) {
  if (!md) return [];
  const items = [];
  let cur = null;
  for (const line of md.split("\n")) {
    if (line.startsWith("- ")) { if (cur) items.push(cur); cur = [line]; }
    else if (cur && (line.startsWith(" ") || line.startsWith("\t") || line.trim() === "")) cur.push(line);
    else if (cur) { items.push(cur); cur = null; }
  }
  if (cur) items.push(cur);
  return items.map((ls) => ls.join("\n").trimEnd());
}

/** "- **요지**: 설명" / "- **요지** (N건): 링크" → {label, after} */
function bulletLabel(item) {
  const m = item.match(/^- \*\*(.+?)\*\*\s*([\s\S]*)$/);
  return m ? { label: m[1], after: m[2] } : { label: null, after: item.slice(2) };
}

// ---------------------------------------------------------------- 링크

const WIKILINK = /(!?)\[\[([^\]]+?)\]\]/g;

function splitLink(inner) {
  const i = inner.search(/\\?\|/);
  if (i === -1) return { target: inner, alias: null };
  const sep = inner[i] === "\\" ? 2 : 1;
  return { target: inner.slice(0, i), alias: inner.slice(i + sep) };
}

const refName = (target) => {
  const [file, frag] = target.replace(/^references\//, "").split("#");
  const name = path.basename(file).replace(/\.pdf$/i, "");
  const page = frag?.match(/^page=(\d+)$/)?.[1];
  return page ? `${name} p.${page}` : path.basename(file);
};

/** W9: references 링크를 텍스트로. 나머지 wikilink는 그대로 둔다 */
const w9 = (md) =>
  md?.replace(WIKILINK, (all, bang, inner) => {
    const { target } = splitLink(inner);
    return target.startsWith("references/") ? refName(target) : all;
  }) ?? null;

/** 사람이 읽는 평문: wikilink → 별칭 또는 마지막 경로, 굵게·인용 기호 제거 */
const plain = (md) =>
  md
    ?.replace(WIKILINK, (all, bang, inner) => {
      const { target, alias } = splitLink(inner);
      if (target.startsWith("references/")) return refName(target);
      return alias ?? target.split("/").pop();
    })
    .replace(/\*\*/g, "")
    .replace(/^\s*> ?/gm, "")
    .replace(/\\([|#*_])/g, "$1")
    .trim()
    .replace(/^_\((.*)\)_$/s, "($1)") ?? null;

const stemsIn = (md) => [...new Set([...(md ?? "").matchAll(/\[\[wiki\/posts\/([^\]|\\#]+)/g)].map((m) => m[1]))];

const sceneCache = new Map();
function scenesOf(dirPath) {
  if (!sceneCache.has(dirPath)) sceneCache.set(dirPath, readJson(`${dirPath}/scenes.json`));
  return sceneCache.get(dirPath);
}

/** light: 존재 확인만 (전 페이지 링크 검사용, 이미지 정보·썸네일 대상에 넣지 않음) */
function resolveLink(target, light = false) {
  const [p, frag] = target.split("#");
  let m;
  if ((m = p.match(/^wiki\/(posts|influencers|products|overviews|company)\/(.+)$/))) {
    const kind = { posts: "post", influencers: "influencer", products: "product", overviews: "overview", company: "company" }[m[1]];
    return { kind, id: m[2], exists: exists(`${p}.md`) };
  }
  if ((m = p.match(/^(raw\/.+)\/clips\/scene-(\d+)\.mp4$/))) {
    // 클립은 git 미추적(.gitignore) → 원본 영상의 해당 구간으로 (design.md 7.3)
    const dir = m[1];
    const id = Number(m[2]);
    const sc = scenesOf(dir)?.find((s) => s.id === id) ?? null;
    return {
      kind: "clip",
      scene: id,
      video: `${dir}/video.mp4`,
      video_src: src(`${dir}/video.mp4`),
      video_exists: exists(`${dir}/video.mp4`),
      start: sc?.start ?? null,
      end: sc?.end ?? null,
      clip_exists_locally: exists(p),
    };
  }
  if (p.startsWith("raw/")) {
    const isImg = IMG_EXT.has(path.extname(p).toLowerCase());
    if (light) return { kind: isImg ? "raw-image" : "raw-file", path: p, exists: exists(p) };
    return isImg ? { kind: "raw-image", ...imageInfo(p, "wiki-link") } : { kind: "raw-file", path: p, src: src(p), exists: exists(p) };
  }
  if (p.startsWith("references/")) {
    const isPdf = /\.pdf$/i.test(p);
    return { kind: isPdf ? "reference-pdf" : "reference-file", text: refName(target), path: p, exists: exists(p) };
  }
  return { kind: "unknown", exists: false };
}

function linksOf(md, light = false) {
  const seen = new Map();
  for (const m of md.matchAll(WIKILINK)) {
    const { target, alias } = splitLink(m[2]);
    const key = (m[1] ? "!" : "") + target + "|" + (alias ?? "");
    if (seen.has(key)) { seen.get(key).count++; continue; }
    seen.set(key, { raw: m[0], embed: !!m[1], target, alias, count: 1, resolved: resolveLink(target, light) });
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------- 이미지 헤더

function jpegOrientation(buf, start, len) {
  // APP1 "Exif\0\0" + TIFF
  if (buf.toString("latin1", start, start + 6) !== "Exif\0\0") return null;
  const t = start + 6;
  const le = buf.toString("latin1", t, t + 2) === "II";
  const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const ifd = t + u32(t + 4);
  if (ifd + 2 > start + len) return null;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > buf.length) break;
    if (u16(e) === 0x0112) return u16(e + 8);
  }
  return null;
}

function imageSize(p) {
  const fd = fs.openSync(abs(p), "r");
  try {
    const size = fs.fstatSync(fd).size;
    let buf = Buffer.alloc(Math.min(size, 512 * 1024));
    fs.readSync(fd, buf, 0, buf.length, 0);
    const sig = buf.toString("latin1", 0, 12);
    if (buf[0] === 0x89 && sig.slice(1, 4) === "PNG") return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), type: "png", orientation: null };
    if (sig.startsWith("GIF8")) return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8), type: "gif", orientation: null };
    if (sig.startsWith("RIFF") && sig.slice(8, 12) === "WEBP") {
      const chunk = buf.toString("latin1", 12, 16);
      if (chunk === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, type: "webp", orientation: null };
      if (chunk === "VP8L") {
        const b = buf.readUInt32LE(21);
        return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, type: "webp", orientation: null };
      }
      if (chunk === "VP8X") return { w: buf.readUIntLE(24, 3) + 1, h: buf.readUIntLE(27, 3) + 1, type: "webp", orientation: null, animated: !!(buf[20] & 0x02) };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      if (buf.length < size) { buf = fs.readFileSync(abs(p)); }
      let o = 2, orientation = null;
      while (o + 4 <= buf.length) {
        if (buf[o] !== 0xff) { o++; continue; }
        const marker = buf[o + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { o += 2; continue; }
        const len = buf.readUInt16BE(o + 2);
        if (marker === 0xe1 && orientation === null) orientation = jpegOrientation(buf, o + 4, len - 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          let h = buf.readUInt16BE(o + 5), w = buf.readUInt16BE(o + 7);
          if (orientation >= 5 && orientation <= 8) [w, h] = [h, w];
          return { w, h, type: "jpeg", orientation };
        }
        o += 2 + len;
      }
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

const infoCache = new Map();
const thumbJobs = new Map(); // path → {orientation, type}

function imageInfo(p, from) {
  if (infoCache.has(p)) return infoCache.get(p);
  let info;
  if (!exists(p)) {
    missing.push({ path: p, from });
    info = { path: p, src: src(p), thumb: null, exists: false, w: null, h: null, orient: null };
  } else {
    const sz = imageSize(p);
    if (!sz) warnings.push(`크기를 읽지 못함: ${p}`);
    const w = sz?.w ?? null, h = sz?.h ?? null;
    const r = w && h ? w / h : null;
    const orient = r === null ? null : r > 1.05 ? "landscape" : r < 0.95 ? "portrait" : "square";
    if (sz) thumbJobs.set(p, sz);
    const t = thumbRel(p);
    info = { path: p, src: src(p), thumb: fs.existsSync(path.join(MOCK_DIR, t)) ? t : null, exists: true, w, h, orient };
    if (sz?.animated || sz?.type === "gif") info.animated_or_gif = true;
  }
  infoCache.set(p, info);
  return info;
}

// ---------------------------------------------------------------- OCR

function ocrLookup(base) {
  const o = readJson(`${base}/ocr.json`);
  const items = o?.items ?? {};
  return (relPath) => {
    const it = items[relPath];
    if (!it) return null;
    const text = (it.text ?? "").trim();
    return { has_text: text.length > 0, chars: text.replace(/\s/g, "").length, text };
  };
}

const ocrBrief = (o) => (o ? { has_text: o.has_text, chars: o.chars } : null);

// ---------------------------------------------------------------- 미디어 (게시물별)

function videoBlock(base, dir, mediaMeta, ocr, labelPrefix) {
  const dirPath = dir === "." ? base : `${base}/${dir}`;
  const vid = `${dirPath}/video.mp4`;
  if (!exists(vid)) missing.push({ path: vid, from: "video" });
  const scenes = (scenesOf(dirPath) ?? []).map((s) => {
    const kfRel = dir === "." ? s.keyframe : `${dir}/${s.keyframe}`;
    const frames = [{ rel: kfRel, time: s.keyframe_time ?? null, text_frame: false }].concat(
      (s.text_frames ?? []).map((f) => ({ rel: dir === "." ? f.path : `${dir}/${f.path}`, time: f.time, text_frame: true })),
    );
    const lines = [];
    const fr = frames.map((f) => {
      const o = ocr(f.rel);
      for (const l of (o?.text ?? "").split("\n").map((x) => x.trim()).filter(Boolean)) if (!lines.includes(l)) lines.push(l);
      const tsuffix = f.text_frame ? ` t${f.rel.match(/-t([\d.]+)\.\w+$/)?.[1] ?? f.time}` : "";
      return {
        ...imageInfo(`${base}/${f.rel}`, "scenes.json"),
        time: f.time,
        text_frame: f.text_frame,
        label: `${labelPrefix}장면 ${s.id}${tsuffix}`,
        ocr: ocrBrief(o),
      };
    });
    return { id: s.id, start: s.start, end: s.end, frames: fr, ocr_text: lines.length ? lines.join("\n") : null };
  });
  const thumbP = `${dirPath}/thumbnail.jpg`;
  return {
    dir,
    video: vid,
    video_src: src(vid),
    poster: exists(thumbP) ? thumbP : null, // 블로그 영상만 있음
    duration: mediaMeta?.duration ?? null,
    w: mediaMeta?.width ?? null,
    h: mediaMeta?.height ?? null,
    has_audio: mediaMeta?.has_audio ?? null,
    speech: mediaMeta?.speech ?? null,
    scenes,
  };
}

function postMedia(meta, base) {
  const ocr = ocrLookup(base);
  const mediaByDir = new Map((meta.media ?? []).map((m) => [m.dir, m]));
  const out = { images: [], slides: [], cover: null, videos: [] };
  if (meta.platform === "blog") {
    const files = meta.images?.length ? meta.images.map((i) => i.file) : listImages(`${base}/images`).map((f) => `images/${f}`);
    out.images = files.map((f) => {
      const n = path.basename(f).replace(/\.\w+$/, "");
      return { n, label: `이미지 ${n}`, ...imageInfo(`${base}/${f}`, "meta.images"), ocr: ocrBrief(ocr(f)) };
    });
    out.videos = (meta.videos ?? []).map((v) => ({
      index: v.index,
      title: v.title ?? null,
      status: v.status ?? null,
      ...(v.status === "downloaded" || exists(`${base}/${v.dir}/video.mp4`)
        ? videoBlock(base, v.dir, mediaByDir.get(v.dir), ocr, `동영상 ${String(v.index).padStart(2, "0")} `)
        : { dir: v.dir, video: null }),
    }));
  } else {
    const files = listImages(`${base}/images`);
    const vs = new Set(meta.video_slides ?? []);
    out.slides = files.map((f) => {
      const n = Number(f.replace(/\.\w+$/, ""));
      const slide = { n, label: `슬라이드 ${n}`, ...imageInfo(`${base}/images/${f}`, "images/"), ocr: ocrBrief(ocr(`images/${f}`)), video: null };
      const dir = `slide-${String(n).padStart(2, "0")}`;
      if (vs.has(n) && exists(`${base}/${dir}`)) slide.video = videoBlock(base, dir, mediaByDir.get(dir), ocr, `슬라이드 ${n} `);
      return slide;
    });
    if (meta.format === "reel") {
      out.cover = exists(`${base}/cover.jpg`) ? { label: "표지", ...imageInfo(`${base}/cover.jpg`, "reel cover"), ocr: ocrBrief(ocr("cover.jpg")) } : null;
      out.videos = [videoBlock(base, ".", mediaByDir.get("."), ocr, "")];
    }
    if (meta.slide_count != null && meta.format === "carousel" && meta.slide_count !== out.slides.length)
      warnings.push(`${meta.stem}: slide_count ${meta.slide_count} ≠ images/ ${out.slides.length}`);
  }
  return out;
}

function listImages(dirRel) {
  if (!exists(dirRel)) return [];
  return fs.readdirSync(abs(dirRel)).filter((f) => IMG_EXT.has(path.extname(f).toLowerCase())).sort();
}

// ---------------------------------------------------------------- index.md "요리/주제"

function indexTopics() {
  const lines = fs.readFileSync(abs("index.md"), "utf8").split("\n");
  const map = new Map();
  let inTable = false;
  for (const l of lines) {
    if (l.startsWith("| 게시일 | 플랫폼/포맷 | 인플루언서 | 제품 | 유형 | 요리/주제 |")) { inTable = true; continue; }
    if (inTable && !l.startsWith("|")) inTable = false;
    if (!inTable || l.startsWith("|---")) continue;
    const cells = l.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim());
    const stem = cells[6]?.match(/wiki\/posts\/([^\\|\]]+)/)?.[1];
    if (stem) map.set(stem, cells[5] === "-" ? null : cells[5].replace(/\\([#|])/g, "$1"));
  }
  return map;
}

// ---------------------------------------------------------------- 메인

const listMd = (dir) => fs.readdirSync(abs(dir)).filter((f) => f.endsWith(".md")).sort().map((f) => `${dir}/${f}`);

function build() {
  const pages = {
    posts: listMd("wiki/posts").map(readPage),
    influencers: listMd("wiki/influencers").map(readPage),
    products: listMd("wiki/products").map(readPage),
    overviews: listMd("wiki/overviews").map(readPage),
    company: listMd("wiki/company").map(readPage),
  };
  const topics = indexTopics();
  const infBySlug = new Map(pages.influencers.map((p) => [p.fm.slug, p]));
  const productName = new Map(pages.products.map((p) => [p.fm.slug, p.fm.name]));

  // ---- 게시물
  const posts = pages.posts.map(({ fm, body, path: p }) => {
    const stem = fm.stem;
    const base = fm.raw.replace(/\/$/, "");
    const meta = readJson(`${base}/meta.json`);
    if (!meta) missing.push({ path: `${base}/meta.json`, from: p });
    const infSlug = fm.influencer?.match(/wiki\/influencers\/([^\]]+)/)?.[1] ?? null;
    const hub = infBySlug.get(infSlug);
    const summary = firstParagraph(section(body, "요약"));
    const repSec = section(body, "대표 이미지") ?? "";
    const rep = [...repSec.matchAll(WIKILINK)].filter((m) => m[1]).map((m) => splitLink(m[2]).target);
    const handle = meta?.handle ?? null;
    return {
      stem,
      title: fm.title,
      topic: topics.get(stem) ?? null,
      alias: `${stem.slice(2, 8)} ${handle ?? ""}`.trim(), // templates.md 0절 표 안 짧은 이름
      platform: fm.platform,
      format: fm.format,
      published_at: fm.published_at,
      date_source: fm.date_source,
      collected_at: fm.collected_at,
      handle,
      influencer: infSlug,
      influencer_display_name: hub?.fm.display_name ?? null,
      products: fm.products,
      content_type: fm.content_type,
      tags: fm.tags,
      dish: fm.dish,
      // G6(7-4): 짧은 제목. frontmatter short_title이 없으면 dish, 그것도 없으면 "핸들 + 포맷"
      short_title: fm.short_title ?? fm.dish ?? `${handle ?? infSlug ?? ""} ${FORMAT_SHORT[fm.format] ?? fm.format}`.trim(),
      short_title_source: fm.short_title ? "short_title" : fm.dish ? "dish" : "handle-format",
      disclosure: fm.disclosure,
      metrics: fm.metrics,
      url: fm.url,
      wiki: p,
      raw: fm.raw,
      summary,
      summary_first_sentence: firstSentence(summary),
      has_recipe: section(body, "레시피") !== null,
      sections: [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()),
      check_needed: (body.match(/확인 필요/g) ?? []).length,
      rep_images: rep.map((t) => imageInfo(t, `${p} 대표 이미지`)).map(({ path: pp, src: s, thumb, w, h, orient, exists: e }) => ({ path: pp, src: s, thumb, w, h, orient, exists: e })),
      internal: {
        campaign_no: fm.campaign_no,
        route: fm.route,
        sponsored_qty: fm.sponsored_qty,
        notion_url: fm.notion_url,
        notion_product_tags: meta?.notion?.product_tags ?? null,
      },
      pair_stems: [],
      duration: meta?.duration ?? null,
      media: meta ? postMedia(meta, base) : null,
    };
  });

  // 짝: 같은 인플루언서 + 같은 캠페인 번호 + 다른 플랫폼
  for (const a of posts) {
    if (a.internal.campaign_no == null) continue;
    a.pair_stems = posts
      .filter((b) => b !== a && b.influencer === a.influencer && b.internal.campaign_no === a.internal.campaign_no && b.platform !== a.platform)
      .map((b) => b.stem);
  }
  posts.sort((a, b) => (b.published_at > a.published_at ? 1 : b.published_at < a.published_at ? -1 : a.stem < b.stem ? -1 : 1));

  // ---- 인플루언서
  const influencers = pages.influencers.map(({ fm, body, path: p }) => ({
    slug: fm.slug,
    display_name: fm.display_name,
    handles: fm.handles,
    wiki: p,
    intro: firstParagraph(section(body, "소개")), // 위키 문법 원문 (wikilink 포함)
    intro_text: plain(firstParagraph(section(body, "소개"))), // 링크를 별칭·마지막 경로로 바꾼 평문
    posts: posts.filter((x) => x.influencer === fm.slug).map((x) => x.stem),
  }));

  // ---- 제품
  const products = pages.products.map(({ fm, body, path: p }) => {
    const sp = topBullets(section(body, "특징·셀링포인트")).map((it) => {
      const { label, after } = bulletLabel(it);
      return { label, text: plain(w9(after.replace(/^:\s*/, ""))), md: it };
    });
    const ipSec = section(body, "인플루언서가 강조한 포인트") ?? "";
    const { lead, subs } = subsections(ipSec);
    const leadParas = lead.split(/\n\s*\n/);
    const points = topBullets(lead).map((it) => {
      const { label, after } = bulletLabel(it);
      if (!label && /^- 그 밖에/.test(it)) {
        // "- 그 밖에 (1건씩): 포인트 ([[게시물]]), ..." 묶음 (templates.md 3절)
        return { label: "그 밖에 (1건씩)", count_text: "1건씩", count: 1, posts: stemsIn(it), quote: null, md: it };
      }
      const countText = after.match(/^\(([^)]*건[^)]*)\)/)?.[1] ?? null;
      const q = it.match(/^\s+> "(.+)" \(([^,]+), \[\[wiki\/posts\/([^\]]+)\]\]\)\s*$/m);
      return {
        label: label ?? plain(after.split("\n")[0]),
        count_text: countText,
        count: countText ? Number(countText.match(/\d+/)[0]) : null,
        posts: stemsIn(it.split("\n")[0]),
        quote: q ? { text: q[1], loc: q[2], stem: q[3] } : null,
        md: it,
      };
    });
    const cmp = subs.find((s) => s.title === "회사 자료와 비교");
    const cmpItems = cmp ? topBullets(cmp.md).map((it) => ({ label: bulletLabel(it).label, md: it, text: plain(w9(it.replace(/^- /, ""))) })) : [];
    const gap = cmpItems.find((c) => c.label && GAP_LABEL.test(c.label)) ?? null;
    const imgSec = section(body, "제품 이미지") ?? "";
    const images = [...imgSec.matchAll(WIKILINK)]
      .filter((m) => m[1])
      .map((m) => splitLink(m[2]).target)
      .map((t) => {
        if (!exists(t)) { warnings.push(`제품 이미지 없음(references는 로컬 전용): ${t}`); return { path: t, src: src(t), thumb: null, exists: false }; }
        return imageInfo(t, `${p} 제품 이미지`);
      });
    return {
      slug: fm.slug,
      brand: fm.brand,
      name: fm.name,
      category: fm.category,
      sizes: fm.sizes,
      prices: fm.prices,
      aliases: fm.aliases,
      notion_tag: fm.notion_tag,
      wiki: p,
      selling_points: sp,
      influencer_points_note: leadParas.find((x) => x.trim() && !x.trim().startsWith("- ")) ? plain(w9(leadParas.find((x) => x.trim() && !x.trim().startsWith("- ")))) : null,
      influencer_points: points,
      influencer_subsections: subs.filter((s) => s.title !== "회사 자료와 비교").map((s) => ({ title: s.title, md: w9(s.md) })),
      company_comparison: cmpItems,
      gaps: gap ? { source: "wiki", label: gap.label, md: w9(gap.md), text: gap.text } : null,
      images,
      posts: posts.filter((x) => x.products.includes(fm.slug)).map((x) => x.stem),
    };
  });

  // ---- 종합·회사·outputs
  const overviews = pages.overviews.map(({ fm, body, path: p }) => ({
    slug: path.basename(p, ".md"),
    title: fm.title,
    updated_at: fm.updated_at,
    sources: fm.sources,
    wiki: p,
    sections: [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()),
  }));
  const company = pages.company.map(({ fm, body, path: p }) => ({
    slug: fm.slug,
    name: fm.name,
    updated_at: fm.updated_at,
    sources: fm.sources.map((s) => path.basename(s)), // W9: 파일명만
    wiki: p,
    sections: [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()),
    products: [...new Set(stemsInKind(body, "products"))],
  }));
  const outputs = exists("outputs")
    ? fs.readdirSync(abs("outputs"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => {
        const dir = `outputs/${d.name}`;
        const files = fs.readdirSync(abs(dir)).filter((f) => fs.statSync(abs(`${dir}/${f}`)).isFile()).sort();
        const draft = files.includes("draft.md") ? readPage(`${dir}/draft.md`).fm : null;
        return {
          folder: d.name,
          files,
          output: draft?.output ?? null,
          products: draft?.products ?? [],
          topic: draft?.topic ?? null,
          created_at: draft?.created_at ?? null,
          status: draft?.status ?? null,
        };
      })
    : [];

  // ---- 검사: 모든 위키 페이지 링크 해석
  const unresolved = [];
  for (const group of Object.values(pages))
    for (const pg of group)
      for (const l of linksOf(pg.body, true)) {
        const r = l.resolved;
        const ok = r.kind === "clip" ? r.video_exists : r.kind.startsWith("reference") ? true : r.exists;
        if (!ok) unresolved.push(`${pg.path}: ${l.raw}`);
      }

  // ---- 상세 시안용 본문
  const details = DETAIL_STEMS.map((stem) => {
    const pg = pages.posts.find((x) => x.fm.stem === stem);
    return { stem, wiki: pg.path, frontmatter: pg.fm, body_md: pg.body, links: linksOf(pg.body) };
  });

  // ---- 소재 보드
  const board = [];
  const repSet = new Map(posts.map((x) => [x.stem, new Set(x.rep_images.map((r) => r.path))]));
  for (const x of posts) {
    const base = { stem: x.stem, platform: x.platform, format: x.format, influencer: x.influencer, products: x.products, published_at: x.published_at, content_type: x.content_type };
    const push = (kind, img, extra = {}) =>
      board.push({
        path: img.path, src: img.src, thumb: img.thumb, label: img.label, kind, ...base,
        w: img.w, h: img.h, orient: img.orient,
        ocr_has_text: img.ocr ? img.ocr.has_text : null,
        is_rep: repSet.get(x.stem).has(img.path),
        exists: img.exists, ...extra,
      });
    const m = x.media;
    if (!m) continue;
    for (const im of m.images) push("blog-image", im);
    for (const s of m.slides) push(s.video ? "slide-video-poster" : "slide", s);
    if (m.cover) push("cover", m.cover);
    const vids = [...m.videos, ...m.slides.filter((s) => s.video).map((s) => s.video)];
    for (const v of vids)
      for (const sc of v.scenes ?? [])
        for (const f of sc.frames) push(f.text_frame ? "text-frame" : "keyframe", f, { scene: sc.id, time: f.time, video: v.video });
  }

  // ---- 그래프
  const nodes = [], edges = [];
  const tagCount = new Map();
  for (const x of posts) for (const t of x.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const sharedTags = [...tagCount].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  nodes.push({ id: "company:vanaplace", kind: "company", label: company[0]?.name ?? "vanaplace", wiki: company[0]?.wiki ?? null });
  for (const pr of products)
    nodes.push({ id: `product:${pr.slug}`, kind: "product", label: pr.name, brand: pr.brand, category: pr.category, post_count: pr.posts.length, image: pr.images.find((i) => i.exists) ? pick(pr.images.find((i) => i.exists)) : null, wiki: pr.wiki });
  for (const ov of overviews) nodes.push({ id: `overview:${ov.slug}`, kind: "overview", label: ov.title, source_count: ov.sources.length, wiki: ov.wiki });
  for (const inf of influencers)
    nodes.push({ id: `influencer:${inf.slug}`, kind: "influencer", label: inf.slug, display_name: inf.display_name, handles: inf.handles, post_count: inf.posts.length, wiki: inf.wiki });
  for (const x of posts)
    nodes.push({
      id: `post:${x.stem}`, kind: "post", label: x.alias, short_title: x.short_title, title: x.topic ?? x.title, platform: x.platform, format: x.format,
      content_type: x.content_type, tags: x.tags, disclosure: x.disclosure, products: x.products, influencer: x.influencer, date: x.published_at,
      likes: x.metrics?.likes ?? null, comments: x.metrics?.comments ?? null,
      image: x.rep_images[0] ? pick(x.rep_images[0]) : null, summary_first_sentence: x.summary_first_sentence, wiki: x.wiki,
    });
  for (const [t, n] of sharedTags) nodes.push({ id: `tag:${t}`, kind: "tag", layer: "tag", label: t, post_count: n });
  for (const c of company) for (const s of c.products) edges.push({ source: "company:vanaplace", target: `product:${s}`, kind: "carries" });
  for (const x of posts) {
    if (x.influencer) edges.push({ source: `post:${x.stem}`, target: `influencer:${x.influencer}`, kind: "authored" });
    for (const s of x.products) edges.push({ source: `post:${x.stem}`, target: `product:${s}`, kind: "features" });
  }
  for (const x of posts) for (const y of x.pair_stems) if (x.stem < y) edges.push({ source: `post:${x.stem}`, target: `post:${y}`, kind: "pair", campaign_no: x.internal.campaign_no });
  for (const ov of overviews) for (const s of ov.sources) edges.push({ source: `overview:${ov.slug}`, target: `post:${s}`, kind: "source" });
  const shared = new Set(sharedTags.map(([t]) => t));
  for (const x of posts) for (const t of x.tags) if (shared.has(t)) edges.push({ source: `post:${x.stem}`, target: `tag:${t}`, kind: "tagged", layer: "tag" });
  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const e of edges) if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) warnings.push(`그래프 엣지 끝점 없음: ${e.source} → ${e.target}`);

  // ---- 기준일
  const latest = posts.map((x) => x.published_at).sort().at(-1);
  const basis = {
    generated_at: kstNow(),
    latest_published_at: latest,
    latest_collected_at: posts.map((x) => x.collected_at).sort().at(-1),
    source_commit: gitHead(),
    media_base: MEDIA_BASE,
    path_rules: "path=레포 루트 기준, src=시안 HTML(docs/web/mockups/) 기준, thumb=시안 HTML 기준(.cache/thumbs, --thumbs 실행 시에만)",
  };
  const counts = {
    posts: posts.length, influencers: influencers.length, products: products.length, overviews: overviews.length, company: company.length,
    outputs: outputs.length, board_items: board.length, graph_nodes: nodes.length, graph_edges: edges.length,
  };

  return { basis, counts, posts, influencers, products, overviews, company, outputs, details, board, nodes, edges, sharedTags, unresolved, productName };
}

function kstNow() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().replace(/\.\d+Z$/, "+09:00");
}

const pick = (i) => ({ path: i.path, src: i.src, thumb: i.thumb, w: i.w, h: i.h });

function stemsInKind(md, kind) {
  return [...md.matchAll(new RegExp(`\\[\\[wiki\\/${kind}\\/([^\\]|\\\\#]+)`, "g"))].map((m) => m[1]);
}

function gitHead() {
  try {
    const head = fs.readFileSync(abs(".git/HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head;
    const ref = head.slice(5);
    if (exists(`.git/${ref}`)) return fs.readFileSync(abs(`.git/${ref}`), "utf8").trim();
    const packed = fs.readFileSync(abs(".git/packed-refs"), "utf8").split("\n").find((l) => l.endsWith(" " + ref));
    return packed?.split(" ")[0] ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 썸네일

function run(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => resolve({ code, err }));
    p.on("error", (e) => resolve({ code: -1, err: String(e) }));
  });
}

const TRANSPOSE = { 2: "hflip", 3: "hflip,vflip", 4: "vflip", 5: "transpose=0", 6: "transpose=1", 7: "transpose=3", 8: "transpose=2" };

async function makeThumb(p, sz) {
  const out = path.join(THUMB_DIR, p + ".webp");
  const inAbs = abs(p);
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(inAbs).mtimeMs) return "skip";
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // 표시 기준 크기(sz.w, sz.h)로 긴 변 800px
  const scale = Math.min(1, THUMB_EDGE / Math.max(sz.w, sz.h));
  const tw = Math.max(1, Math.round(sz.w * scale)), th = Math.max(1, Math.round(sz.h * scale));
  const rotated = sz.type === "jpeg" && sz.orientation && sz.orientation !== 1;
  if (sz.type === "gif" || rotated || sz.animated) {
    // ffmpeg로 첫 프레임을 PNG로(방향 보정은 ffmpeg 자동 회전을 끄고 직접), 그 PNG를 cwebp로
    const tmp = path.join(os.tmpdir(), `thumb-${createHash("sha1").update(p).digest("hex").slice(0, 12)}.png`);
    const vf = [rotated ? TRANSPOSE[sz.orientation] : null, `scale=${tw}:${th}:flags=lanczos`].filter(Boolean).join(",");
    const a = await run("ffmpeg", ["-v", "error", "-y", "-noautorotate", "-i", inAbs, "-frames:v", "1", "-vf", vf, tmp]);
    if (a.code !== 0) return `ffmpeg 실패: ${a.err.trim().split("\n").pop()}`;
    const b = await run("cwebp", ["-quiet", "-q", "78", tmp, "-o", out]);
    fs.rmSync(tmp, { force: true });
    return b.code === 0 ? "ok" : `cwebp 실패: ${b.err.trim()}`;
  }
  const args = ["-quiet", "-q", "78", "-metadata", "none"];
  if (scale < 1) args.push("-resize", String(tw), String(th));
  const r = await run("cwebp", [...args, inAbs, "-o", out]);
  return r.code === 0 ? "ok" : `cwebp 실패: ${r.err.trim()}`;
}

async function makeThumbs() {
  const jobs = [...thumbJobs];
  const stats = { ok: 0, skip: 0, fail: [] };
  let i = 0;
  const worker = async () => {
    while (i < jobs.length) {
      const [p, sz] = jobs[i++];
      const r = await makeThumb(p, sz);
      if (r === "ok") stats.ok++;
      else if (r === "skip") stats.skip++;
      else stats.fail.push(`${p}: ${r}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, os.cpus().length - 2) }, worker));
  // thumb 필드 갱신
  for (const info of infoCache.values()) {
    const t = thumbRel(info.path);
    info.thumb = fs.existsSync(path.join(MOCK_DIR, t)) ? t : null;
  }
  return stats;
}

// ---------------------------------------------------------------- 쓰기

function write(name, data) {
  const file = path.join(OUT_DIR, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 1) + "\n");
  return { name: rel(file), bytes: fs.statSync(file).size };
}

/** imageInfo 객체를 여러 곳에서 공유하므로 썸네일 생성 뒤 thumb 값을 다시 퍼뜨린다 */
function refreshThumbs(obj) {
  if (Array.isArray(obj)) return obj.forEach(refreshThumbs);
  if (obj && typeof obj === "object") {
    if (typeof obj.path === "string" && "thumb" in obj && infoCache.has(obj.path)) obj.thumb = infoCache.get(obj.path).thumb;
    for (const v of Object.values(obj)) refreshThumbs(v);
  }
}

async function main() {
  const d = build();
  let thumbStats = null;
  if (MAKE_THUMBS) {
    thumbStats = await makeThumbs();
    refreshThumbs([d.posts, d.products, d.board, d.nodes, d.details]);
  }
  const files = [];
  files.push(write("site.json", {
    basis: d.basis, counts: d.counts,
    posts: d.posts, influencers: d.influencers, products: d.products, overviews: d.overviews, company: d.company, outputs: d.outputs,
  }));
  files.push(write("graph.json", {
    basis: d.basis,
    counts: {
      nodes: d.nodes.length,
      nodes_without_tags: d.nodes.filter((n) => n.layer !== "tag").length,
      edges: d.edges.length,
      edges_without_tags: d.edges.filter((e) => e.layer !== "tag").length,
      by_node_kind: tally(d.nodes, "kind"),
      by_edge_kind: tally(d.edges, "kind"),
    },
    legend_note: "좋아요는 collected_at 시점 스냅샷이고 게시물마다 경과일이 달라 같은 포맷 안에서만 비교한다 (wiki/overviews/performance.md 기준과 한계)",
    nodes: d.nodes, edges: d.edges,
  }));
  files.push(write("board.json", { basis: d.basis, count: d.board.length, by_kind: tally(d.board, "kind"), items: d.board }));
  for (const det of d.details) files.push(write(`detail/${det.stem}.json`, det));

  // ---- 보고
  const c = d.counts;
  const expect = { posts: 57, influencers: 32, products: 7, overviews: 3, company: 1 };
  console.log("건수:", Object.entries(expect).map(([k, v]) => `${k} ${c[k]}${c[k] === v ? "" : ` (기대 ${v}!)`}`).join(", "));
  console.log(`소재 보드 ${c.board_items}장`, JSON.stringify(tally(d.board, "kind")));
  console.log(`그래프 노드 ${d.nodes.length} (태그 제외 ${d.nodes.filter((n) => n.layer !== "tag").length}), 엣지 ${d.edges.length} (태그 제외 ${d.edges.filter((e) => e.layer !== "tag").length})`, JSON.stringify(tally(d.edges, "kind")));
  const likesNull = d.posts.filter((x) => x.metrics?.likes == null).length;
  const commentsNull = d.posts.filter((x) => x.metrics?.comments == null).length;
  const viewsNull = d.posts.filter((x) => x.metrics?.views == null).length;
  console.log(`지표 null: likes ${likesNull}/${c.posts}, comments ${commentsNull}/${c.posts}, views ${viewsNull}/${c.posts}`);
  console.log(`짝 게시물: ${d.posts.filter((x) => x.pair_stems.length).length}건이 짝 보유 (엣지 ${d.edges.filter((e) => e.kind === "pair").length})`);
  console.log(`공유 태그(2건 이상): ${d.sharedTags.length}`);
  for (const f of files) console.log(`쓰기 ${f.name} ${(f.bytes / 1024).toFixed(0)}KB`);
  if (thumbStats) console.log(`썸네일: 새로 ${thumbStats.ok}, 그대로 ${thumbStats.skip}, 실패 ${thumbStats.fail.length}`, thumbStats.fail.slice(0, 10));
  const dedupMissing = [...new Map(missing.map((m) => [m.path, m])).values()];
  console.log(`미디어 누락: ${dedupMissing.length}`);
  for (const m of dedupMissing) console.log(`  없음 ${m.path} (${m.from})`);
  console.log(`위키 링크 해석 실패: ${d.unresolved.length}`);
  for (const u of d.unresolved.slice(0, 30)) console.log(`  ${u}`);
  if (warnings.length) { console.log(`경고 ${warnings.length}`); for (const w of [...new Set(warnings)].slice(0, 30)) console.log(`  ${w}`); }
  const bad = Object.entries(expect).some(([k, v]) => c[k] !== v) || dedupMissing.length > 0;
  process.exitCode = bad ? 1 : 0;
}

function tally(arr, key) {
  const o = {};
  for (const x of arr) o[x[key]] = (o[x[key]] ?? 0) + 1;
  return o;
}

main();
