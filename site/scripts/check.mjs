#!/usr/bin/env node
// 빌드 점검 (03 9절). astro build 앞(--pre)과 뒤(--post)에서 돈다. 하나라도 걸리면 종료 코드 1.
//   --pre : E1 링크 해석, E2 임베드 원본, E3 스키마·본문 조건, E4 대소문자 충돌, E5 원본 수, E8 경로 표·pathSalt
//   --post: E5 생성 페이지 수, E6 인용 원문 보존, E8 출력 경로, 내부 링크(깨진 주소·base 밖 주소, srcset·poster 포함),
//           E2 파생본 없는 미디어 자리표시, E7 미디어 id가 모두 파생본 목록·dist/m에 있음, 미디어·사이트 예산(06 4.4), 글꼴 용량(06 8절)
//           E7 데이터 파일(/_data/posts.vpe·board.vpe의 사진 참조, versions.json 해시, 7-9)
//           S1 검색 색인(/_data/search.vpe: 문서 수 = 페이지 수, 페이지마다 한 건, 금지 문자열 없음, 7-10)
// E7 그래프(04 19절, 7-11): graph.vpe 노드 수가 원본 파일 수와 같고, 엣지 끝·노드 주소·사진 id가 모두 있으며, 금지 문자열(A2)이 없고,
//   gzip 60KB 이하. E9(배치 재현성)는 build.mjs 5단계 graph-layout.mjs --check.
// 메시지 형식: "ERROR E1 wiki/posts/x.md: ..." 한 줄씩, 끝에 요약.
// TypeScript 모듈은 Node 24의 타입 제거로 그대로 읽는다(src/lib는 지울 수 있는 문법만 쓴다).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { repoRoot } from "../src/lib/repo.ts";
import { siteBase } from "../src/lib/site-base.ts";
import { COLLECTIONS, FIXED_PAGES, HASH_RE, RouteError, loadPathSalt, routeKey } from "../src/lib/routes.ts";
import { listSources, readEntry, indexFromEntries, splitFrontmatter } from "../src/lib/wiki-index.ts";
import { SCHEMAS, STEM } from "../src/lib/schemas.ts";
import { createVpRenderer } from "../src/lib/markdown.ts";
import { SourceOnlyMediaResolver } from "../src/lib/media.ts";

const args = new Set(process.argv.slice(2));
const mode = args.has("--post") ? "post" : "pre";
const root = repoRoot();
const site = path.join(root, "site");
const dist = path.join(site, process.env.VP_DIST ?? "dist");
const base = siteBase();

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
const errors = [];
const notes = [];
const err = (rule, file, msg) => errors.push(`ERROR ${rule} ${file}: ${msg}`);

// ---------- 공통: 원본·색인 ----------
let salt = null;
try {
  salt = loadPathSalt(root);
} catch (e) {
  err("E8", "site/crypto/paths.json", e.message);
}

const sources = listSources(root);
const entries = [];
for (const s of sources) {
  try {
    entries.push(readEntry(s, root));
  } catch (e) {
    err("E3", s.file, `frontmatter를 읽지 못했습니다: ${e.message}`);
  }
}
let index = null;
if (salt) {
  try {
    index = indexFromEntries(entries, salt, root);
  } catch (e) {
    for (const x of e instanceof RouteError ? (e.all ?? [e]) : [e]) err(x.rule ?? "E8", "경로 표", x.message);
  }
}

const countBy = (list) => Object.fromEntries(COLLECTIONS.map((c) => [c, list.filter((x) => x.collection === c).length]));
const expected = countBy(sources);

if (mode === "pre") await pre();
else await post();

// ---------- 결과 ----------
for (const n of notes) console.log(n);
for (const e of errors) console.error(e);
console.log(`${mode === "pre" ? "빌드 전" : "빌드 후"} 점검: 오류 ${errors.length}`);
process.exit(errors.length ? 1 : 0);

// =====================================================================
async function pre() {
  // E5: 원본 수 (폴더를 따로 세어 목록 함수와 비교)
  const direct = {
    posts: mdCount("wiki/posts"),
    influencers: mdCount("wiki/influencers"),
    products: mdCount("wiki/products"),
    overviews: mdCount("wiki/overviews"),
    company: mdCount("wiki/company"),
    drafts: existsSync(path.join(root, "outputs"))
      ? readdirSync(path.join(root, "outputs")).filter((d) => existsSync(path.join(root, "outputs", d, "draft.md"))).length
      : 0,
  };
  for (const c of COLLECTIONS) if (direct[c] !== expected[c]) err("E5", c, `원본 ${direct[c]}개, 목록 ${expected[c]}개`);
  notes.push(`원본 수: ${COLLECTIONS.map((c) => `${c} ${expected[c]}`).join(", ")} = ${sources.length}`);

  // E4: raw 폴더 대소문자 충돌
  for (const p of ["blog", "insta"]) {
    const dir = path.join(root, "raw", p);
    if (!existsSync(dir)) continue;
    const seen = new Map();
    for (const name of readdirSync(dir)) {
      const low = name.toLowerCase();
      if (seen.has(low)) err("E4", `raw/${p}/${name}`, `raw/${p}/${seen.get(low)}와 대소문자만 다릅니다`);
      seen.set(low, name);
    }
  }

  const byKey = new Map(entries.map((e) => [routeKey(e.collection, e.id), e]));
  for (const e of entries) {
    // E3: zod 스키마
    const r = SCHEMAS[e.collection].safeParse(e.data);
    if (!r.success) for (const i of r.error.issues) err("E3", e.file, `${i.path.join(".") || "(전체)"}: ${i.message}`);
    // E3: id == frontmatter stem/slug
    if (e.collection === "posts" && e.data.stem !== e.id) err("E3", e.file, `stem(${e.data.stem})이 파일명과 다릅니다`);
    if (["influencers", "products", "company"].includes(e.collection) && e.data.slug !== e.id)
      err("E3", e.file, `slug(${e.data.slug})가 파일명과 다릅니다`);
    // E4: 해시 입력 id가 원형인지(파일명 그대로)
    if (e.id !== path.basename(e.collection === "drafts" ? path.dirname(e.file) : e.file, ".md").normalize("NFC"))
      err("E4", e.file, "id가 파일명 원형과 다릅니다");
    if (e.collection === "posts") postChecks(e, byKey);
    if (e.collection === "overviews")
      for (const s of Array.isArray(e.data.sources) ? e.data.sources : [])
        if (!byKey.has(`posts/${s}`)) err("E1", e.file, `sources의 ${s} 게시물이 없습니다`);
  }

  // E1·E2·E3: 변환기를 모든 본문에 돌린다(Astro와 같은 처리기, 오류를 모두 모음)
  if (index) {
    const issues = [];
    const media = new SourceOnlyMediaResolver(root);
    const renderer = await createVpRenderer({ base, index, media, onIssue: (i) => issues.push(i) });
    const docs = entries.map((e) => ({ file: e.file, body: e.body, data: e.data }));
    for (const e of entries.filter((x) => x.collection === "drafts")) {
      const f = path.join(root, path.dirname(e.file), "sources.md");
      if (existsSync(f)) docs.push({ file: path.relative(root, f).split(path.sep).join("/"), ...splitFrontmatter(readFileSync(f, "utf8")) });
    }
    let links = 0;
    for (const d of docs) {
      await renderer.render(d.body, { fileURL: pathToFileURL(path.join(root, d.file)), frontmatter: d.data });
      links += (d.body.match(/!?\[\[/g) ?? []).length;
    }
    for (const i of issues) err(i.rule, i.file, i.message);
    notes.push(`변환: 문서 ${docs.length}개, 위키링크 ${links}개, 문제 ${issues.length}`);
    notes.push(`경로 표: ${index.routes.byKey.size}개, 충돌 0`);
  }
}

function postChecks(e, byKey) {
  const d = e.data;
  const body = e.body;
  // E1: influencer·products 대상, C7
  const inf = typeof d.influencer === "string" ? /^\[\[wiki\/influencers\/([^\]|#]+)\]\]$/.exec(d.influencer)?.[1] : null;
  const hub = inf ? byKey.get(`influencers/${inf}`) : null;
  if (!hub) err("E1", e.file, `influencer ${d.influencer} 허브가 없습니다`);
  for (const p of Array.isArray(d.products) ? d.products : []) if (!byKey.has(`products/${p}`)) err("E1", e.file, `제품 ${p}이 없습니다`);
  const m = typeof d.stem === "string" ? STEM.exec(d.stem) : null;
  if (hub && m) {
    const handle = d.stem.replace(/^\d{8}-(blog|insta)-/, "").replace(d.platform === "blog" ? /-\d+$/ : /-[A-Za-z0-9_-]+$/, "");
    const hh = hub.data.handles?.[d.platform];
    // 인스타 shortcode에 -가 들어갈 수 있어 계정명 뒤를 정확히 자르려면 허브 값과 접두 비교를 쓴다
    const ok = d.platform === "insta" ? typeof hh === "string" && d.stem.startsWith(`${m[1]}-insta-${hh}-`) : hh === handle;
    if (!ok) err("E1", e.file, `C7: 허브 handles.${d.platform}(${hh})가 stem의 계정과 다릅니다`);
  }
  // E3: C1 본문 조건, 필수 절(L22), auto 마커 없음
  const has = (h) => new RegExp(`^## ${h}\\s*$`, "m").test(body);
  if (has("레시피") && d.dish === null) err("E3", e.file, "C1: ## 레시피가 있으면 dish가 필요합니다");
  const need = ["요약", "구성 분석", "재활용 포인트", "대표 이미지"];
  if (d.content_type === "recipe") need.push("레시피");
  if (Array.isArray(d.products) && d.products.length) need.push("제품 언급과 셀링포인트");
  for (const h of need) if (!has(h)) err("E3", e.file, `L22: ## ${h} 절이 없습니다`);
}

function mdCount(rel) {
  const dir = path.join(root, rel);
  return existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".md") && !n.startsWith(".")).length : 0;
}

// =====================================================================
async function post() {
  if (!existsSync(dist)) {
    err("E5", "dist", "빌드 결과가 없습니다(astro build 먼저)");
    return;
  }
  if (!index) return;
  const files = walk(dist).map((f) => path.relative(dist, f).split(path.sep).join("/"));
  const html = files.filter((f) => f.endsWith(".html"));

  // E5: 생성 페이지 수
  const pageDirs = existsSync(path.join(dist, "p")) ? readdirSync(path.join(dist, "p")) : [];
  const got = Object.fromEntries(COLLECTIONS.map((c) => [c, 0]));
  for (const h of pageDirs) {
    const r = index.routes.byHash.get(h);
    if (!HASH_RE.test(h)) err("E8", `dist/p/${h}`, "페이지 폴더 이름이 12자 16진이 아닙니다");
    else if (!r) err("E8", `dist/p/${h}`, "경로 표에 없는 주소입니다");
    else if (!existsSync(path.join(dist, "p", h, "index.html"))) err("E5", `dist/p/${h}`, "index.html이 없습니다");
    else got[r.collection]++;
  }
  for (const c of COLLECTIONS) if (got[c] !== expected[c]) err("E5", c, `생성 ${got[c]}쪽, 원본 ${expected[c]}개`);
  for (const [key, h] of index.routes.byKey) if (!existsSync(path.join(dist, "p", h, "index.html"))) err("E5", key, `/p/${h}/ 페이지가 없습니다`);
  const fixed = FIXED_PAGES.map((p) => (p.endsWith(".html") ? p : `${p}index.html`));
  for (const f of fixed) if (!existsSync(path.join(dist, f))) err("E5", f, "고정 페이지가 없습니다");
  const total = sources.length + FIXED_PAGES.length;
  if (html.length !== total) err("E5", "dist", `HTML ${html.length}개, 기대 ${total}개(내용 ${sources.length} + 고정 ${FIXED_PAGES.length})`);
  notes.push(`페이지: ${COLLECTIONS.map((c) => `${c} ${got[c]}`).join(", ")}, 고정 ${fixed.filter((f) => existsSync(path.join(dist, f))).length}, HTML 합계 ${html.length}`);

  // E8: 출력 경로. HTML은 고정 주소 또는 p/{h}/index.html만
  const allowedHtml = new Set(fixed);
  for (const f of html) if (!allowedHtml.has(f) && !/^p\/[0-9a-f]{12}\/index\.html$/.test(f)) err("E8", `dist/${f}`, "고정 주소도 p/{h}/도 아닌 페이지");
  // 출력 경로에 stem·인플루언서 slug·핸들이 없어야 한다(05 9절 B2)
  const secrets = new Set();
  for (const e of entries) {
    if (e.collection === "posts") secrets.add(e.id.toLowerCase());
    if (e.collection === "influencers") {
      secrets.add(e.id.toLowerCase());
      for (const v of Object.values(e.data.handles ?? {})) if (typeof v === "string") secrets.add(v.toLowerCase());
    }
  }
  for (const f of files) {
    const low = f.toLowerCase();
    for (const s of secrets) if (low.includes(s)) err("E8", `dist/${f}`, `출력 경로에 식별자 "${s}"가 있습니다`);
  }
  // pathSalt가 결과물에 들어가면 안 된다(05 9.3 A4)
  for (const f of files) {
    if (!/\.(html|js|css|json|txt|xml|svg)$/.test(f)) continue;
    if (readFileSync(path.join(dist, f), "utf8").includes(salt)) err("E8", `dist/${f}`, "pathSalt가 들어 있습니다");
  }

  // 내부 주소: 모두 base로 시작하고 실제 파일로 이어져야 한다(06 11절, 8-1 깨진 링크 0)
  let internal = 0;
  for (const f of html) {
    const text = readFileSync(path.join(dist, f), "utf8");
    const urls = [];
    for (const m of text.matchAll(/\s(href|src|srcset|poster)="([^"]+)"/g)) {
      if (m[1] === "srcset") for (const part of m[2].split(",")) urls.push(part.trim().split(/\s+/)[0]);
      else urls.push(m[2]);
    }
    for (const url of urls) {
      if (/^(https?:|mailto:|#|data:)/.test(url)) continue;
      if (!url.startsWith(base)) {
        err("E1", `dist/${f}`, `base(${base}) 밖 주소: ${url}`);
        continue;
      }
      internal++;
      const rel = decodeURI(url.slice(base.length).split(/[?#]/)[0]);
      const target = rel === "" || rel.endsWith("/") ? `${rel}index.html` : rel;
      if (!existsSync(path.join(dist, target))) err("E1", `dist/${f}`, `깨진 내부 주소: ${url}`);
    }
  }
  notes.push(`내부 주소 ${internal}개 확인`);

  // E6: 인용 원문 보존. 원본의 > "..." 글자열이 렌더 HTML 본문 글자에 그대로 있어야 한다
  let quotes = 0;
  let skipped = 0;
  for (const e of entries) {
    const h = index.routes.byKey.get(routeKey(e.collection, e.id));
    const page = path.join(dist, "p", h, "index.html");
    if (!existsSync(page)) continue;
    const text = mainText(readFileSync(page, "utf8"));
    for (const q of blockQuotes(e.body)) {
      if (/\[\[|`|\*\*|\\|<|(^|\s)[*_]\S/.test(q)) {
        skipped++;
        continue;
      }
      quotes++;
      if (!text.includes(norm(q))) err("E6", e.file, `인용이 렌더 결과와 다릅니다: ${q.slice(0, 60)}`);
    }
  }
  notes.push(`인용 ${quotes}개 대조(마크업이 섞인 ${skipped}개 제외)`);
  mediaChecks(files, html);
  dataChecks();
}

/**
 * E7 데이터 파일(03 6.1·6.2, 7-9): /_data/versions.json이 파일 해시와 맞고, posts.vpe·board.vpe의 미디어 id와 변형이
 * 파생본 목록·dist/m에 있고, 보드 항목이 모두 posts.vpe 게시물에 속하는지. 7-12에서 암호화되면(VPE1) 평문 단계에서 본다
 */
function dataChecks() {
  const dir = path.join(dist, "_data");
  const vf = path.join(dir, "versions.json");
  if (!existsSync(vf)) return err("E7", "dist/_data/versions.json", "데이터 버전 파일이 없습니다");
  const versions = JSON.parse(readFileSync(vf, "utf8"));
  const manifestFile = path.join(site, "src", "data", "media-manifest.json");
  const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : null;
  const json = {};
  const sizes = [];
  // 크기 목표(03 6절, gzip·평문 단계 기준 KB). 넘으면 경고만 한다(8-7: search가 98%라 넘는 때를 빌드 로그에서 보이게)
  const DATA_KB = { posts: 40, board: 40, search: 300, graph: 60 };
  for (const name of ["posts", "board", "search", "graph"]) {
    const f = path.join(dir, `${name}.vpe`);
    if (!existsSync(f)) {
      err("E7", `dist/_data/${name}.vpe`, "데이터 파일이 없습니다");
      continue;
    }
    const bytes = readFileSync(f);
    sizes.push(`${name} ${(bytes.length / 1024).toFixed(1)}KB`);
    if (bytes.length > DATA_KB[name] * 1024) notes.push(`WARN E7 dist/_data/${name}.vpe: ${(bytes.length / 1024).toFixed(1)}KB가 목표 ${DATA_KB[name]}KB를 넘습니다(03 6절)`);
    if (versions[name] !== createHash("sha256").update(bytes).digest("hex").slice(0, 8)) err("E7", `dist/_data/${name}.vpe`, "versions.json의 해시와 다릅니다");
    if (bytes.subarray(0, 4).toString("latin1") === "VPE1") {
      notes.push(`E7 데이터: ${name}.vpe는 암호화되어 있어 내용 점검은 암호화 단계에서 합니다`);
      continue;
    }
    json[name] = JSON.parse(gunzipSync(bytes).toString("utf8"));
  }
  const refs = [];
  if (json.posts) for (const p of json.posts.posts) for (const r of p.rep) refs.push([`posts.vpe ${p.h}`, r]);
  if (json.board) {
    if (json.board.count !== json.board.items.length) err("E7", "dist/_data/board.vpe", `count ${json.board.count}와 항목 수 ${json.board.items.length}가 다릅니다`);
    const stems = new Set((json.posts?.posts ?? []).map((p) => p.stem));
    for (const it of json.board.items) {
      refs.push([`board.vpe ${it.path}`, it]);
      if (json.posts && !stems.has(it.stem)) err("E7", "dist/_data/board.vpe", `posts.vpe에 없는 게시물의 항목: ${it.path}`);
    }
  }
  let n = 0;
  for (const [where, r] of refs) {
    n++;
    if (!/^[0-9a-f]{20}$/.test(r.m)) err("E7", where, `미디어 id 형식 오류: ${r.m}`);
    else if (manifest && !manifest.media[r.m]) err("E7", where, `파생본 목록에 없는 미디어 id: ${r.m}`);
    else for (const v of r.v) if (!existsSync(path.join(dist, "m", `${r.m}-${v}`))) err("E7", where, `dist/m에 없는 파생본: ${r.m}-${v}`);
  }
  notes.push(`E7 데이터: ${sizes.join(", ")}, 사진 참조 ${n}개 확인${json.board ? `, 보드 ${json.board.count}장` : ""}`);
  if (json.search) searchChecks(json.search);
  if (json.graph) graphChecks(json.graph, manifest, readFileSync(path.join(dir, "graph.vpe")).length);
}

/**
 * S1 검색 색인(03 6.4, 7-10): 문서가 페이지(/p/{h}/)마다 정확히 한 건이고 종류가 맞는지, 글자가 비지 않았는지,
 * 05 9.2 A등급 문자열(A2 패턴, pathSalt)이 없는지. 자료명 "VANAPLACE_IR_Deck p.22"는 W9 표시 글자라 IR_Deck만 예외(A3와 같음)
 */
function searchChecks(data) {
  const KIND = { posts: "post", influencers: "influencer", products: "product", overviews: "overview", company: "company", drafts: "draft" };
  const docs = Array.isArray(data.docs) ? data.docs : [];
  const seen = new Map();
  for (const d of docs) {
    const r = index.routes.byHash.get(d.h);
    if (!r) err("S1", "dist/_data/search.vpe", `경로 표에 없는 문서 주소: ${d.h} (${d.t})`);
    else if (KIND[r.collection] !== d.k) err("S1", "dist/_data/search.vpe", `${d.h}의 종류 ${d.k}가 페이지 종류 ${r.collection}와 다릅니다`);
    else if (r.id !== d.id) err("S1", "dist/_data/search.vpe", `${d.h}의 id ${d.id}가 경로 표 id ${r.id}와 다릅니다`);
    if (seen.has(d.h)) err("S1", "dist/_data/search.vpe", `같은 페이지 문서가 둘: ${d.h}`);
    seen.set(d.h, d);
    if (!d.t?.trim()) err("S1", "dist/_data/search.vpe", `${d.h} 제목이 비었습니다`);
    if (r && r.collection !== "drafts" && !d.x?.trim()) err("S1", "dist/_data/search.vpe", `${d.h} 본문 글자가 비었습니다`);
  }
  for (const [key, h] of index.routes.byKey) if (!seen.has(h)) err("S1", "dist/_data/search.vpe", `${key} 페이지가 색인에 없습니다`);
  if (docs.length !== sources.length) err("S1", "dist/_data/search.vpe", `문서 ${docs.length}건, 페이지 ${sources.length}쪽`);
  // 위키 본문이 파일 이름을 낱말로 말하는 곳("meta.json에 음성 있음으로", "references/는 git에 올리지 않는")은 페이지 본문에도
  // 같은 글자로 있어 색인만 지울 수 없다. 이 넷은 경고로 세고(8-2 A3에서 페이지와 함께 판단), 나머지 A2 패턴은 오류다
  const text = JSON.stringify(data);
  const MENTION = new Set(["references/", "meta.json", "ocr.json", "scenes.json"]);
  const A2 = /references\/|\.pdf\b|meta\.json|ocr\.json|scenes\.json|pstatic|cdninstagram|fbcdn|cookies|Chrome\/|sessionid|notion\.(so|com)|ntn_|secret_|ghp_|github_pat_|@gmail/g;
  const hits = new Map();
  for (const m of text.matchAll(A2)) hits.set(m[0], (hits.get(m[0]) ?? 0) + 1);
  for (const [w, c] of hits) {
    if (MENTION.has(w)) notes.push(`WARN S1 dist/_data/search.vpe: 본문이 파일 이름 "${w}"을 말하는 곳 ${c}건(페이지 본문과 같음, 8-2 A3에서 판단)`);
    else err("S1", "dist/_data/search.vpe", `금지 문자열 "${w}" ${c}건(05 9.2 A2)`);
  }
  if (salt && text.includes(salt)) err("S1", "dist/_data/search.vpe", "pathSalt가 들어 있습니다");
  const chars = docs.reduce((a, d) => a + d.t.length + d.s.length + d.n.length + d.h2.length + d.x.length, 0);
  notes.push(`S1 검색: 문서 ${docs.length}건 = 페이지 ${sources.length}쪽, 글자 ${chars.toLocaleString("en-US")}자, A2 오류 ${[...hits.keys()].filter((w) => !MENTION.has(w)).length}`);
}

/**
 * E7 그래프(04 2·13·19절, 7-11): 종류별 노드 수 = 원본 수(회사·제품·종합·인플루언서·게시물), 태그는 2건 이상 붙은 태그 수,
 * 엣지 끝이 모두 노드, 노드 주소(href)가 경로 표의 페이지, 사진 id·변형이 dist/m에 있음, 갈래·구간 합, A2 금지 문자열 없음, gzip 60KB 이하
 */
function graphChecks(g, manifest, bytes) {
  const F = "dist/_data/graph.vpe";
  const KIND = { company: "company", product: "products", overview: "overviews", influencer: "influencers", post: "posts" };
  const by = {};
  for (const n of g.nodes) by[n.kind] = (by[n.kind] ?? 0) + 1;
  for (const [k, c] of Object.entries(KIND)) if ((by[k] ?? 0) !== expected[c]) err("E7", F, `${k} 노드 ${by[k] ?? 0}개, 원본 ${expected[c]}개`);
  const ids = new Set(g.nodes.map((n) => n.id));
  if (ids.size !== g.nodes.length) err("E7", F, "같은 id 노드가 있습니다");
  let bad = 0;
  for (const [s, t, k] of g.edges) if (!ids.has(s) || !ids.has(t)) (bad++, bad < 5 && err("E7", F, `끝이 없는 엣지 ${k}: ${s} → ${t}`));
  for (const n of g.nodes) {
    if (n.kind === "tag") {
      if (!/^tag:/.test(n.id)) err("E7", F, `태그 id 형식: ${n.id}`);
      continue;
    }
    if (!HASH_RE.test(n.id)) err("E7", F, `노드 id가 12자 16진이 아닙니다: ${n.id}`);
    const r = index.routes.byHash.get(n.id);
    if (!r) err("E7", F, `경로 표에 없는 노드: ${n.id} (${n.name})`);
    if (n.href !== `${base}p/${n.id}/`) err("E7", F, `노드 주소가 페이지와 다릅니다: ${n.href}`);
    else if (!existsSync(path.join(dist, "p", n.id, "index.html"))) err("E7", F, `노드 페이지가 없습니다: ${n.href}`);
    const im = n.image;
    if (im) {
      const vs = ["480.webp", ...(im.disc ? ["d160.webp"] : [])];
      if (manifest && !manifest.media[im.m]) err("E7", F, `파생본 목록에 없는 미디어 id: ${im.m}`);
      for (const v of vs) if (!existsSync(path.join(dist, "m", `${im.m}-${v}`))) err("E7", F, `dist/m에 없는 파생본: ${im.m}-${v}`);
    }
  }
  const tags = g.nodes.filter((n) => n.kind === "tag");
  const famPosts = g.families.reduce((a, f) => a + f.posts.length, 0);
  if (famPosts !== (by.post ?? 0)) err("E7", F, `갈래 게시물 합 ${famPosts}, 게시물 ${by.post}`);
  const perPosts = g.periods.reduce((a, p) => a + p.count, 0);
  if (perPosts !== (by.post ?? 0)) err("E7", F, `구간 게시물 합 ${perPosts}, 게시물 ${by.post}`);
  for (const t of tags) if (t.count < 2) err("E7", F, `1건 태그가 들어 있습니다: ${t.name}`);
  const text = JSON.stringify(g);
  const A2 = /references\/|\.pdf\b|meta\.json|ocr\.json|scenes\.json|pstatic|cdninstagram|fbcdn|cookies|Chrome\/|sessionid|notion\.(so|com)|ntn_|secret_|ghp_|github_pat_|@gmail|\b\d{8}-(blog|insta)-/g;
  const hits = [...new Set([...text.matchAll(A2)].map((x) => x[0]))];
  if (hits.length) err("E7", F, `금지 문자열(05 9.2 A2, stem): ${hits.join(", ")}`);
  if (salt && text.includes(salt)) err("E7", F, "pathSalt가 들어 있습니다");
  if (bytes > 60 * 1024) err("E7", F, `gzip ${(bytes / 1024).toFixed(1)}KB가 60KB를 넘습니다(04 13절)`);
  const ek = {};
  for (const e of g.edges) ek[e[2]] = (ek[e[2]] ?? 0) + 1;
  notes.push(`E7 그래프: 노드 ${g.nodes.length}(태그 ${tags.length}) 엣지 ${g.edges.length} ${JSON.stringify(ek)}, 갈래 ${g.families.map((f) => `${f.key} ${f.posts.length}`).join("·")}, 구간 ${g.periods.map((p) => p.count).join("·")}, ${(bytes / 1024).toFixed(1)}KB, 지문 ${g.layout.input}`);
}

/** E2·E7 미디어와 예산(06 4.4·7·8절) */
function mediaChecks(files, html) {
  const MB = 1024 * 1024;
  const manifestFile = path.join(site, "src", "data", "media-manifest.json");
  const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : null;
  if (!manifest) err("E2", "site/src/data/media-manifest.json", "파생본 목록이 없습니다(media.mjs 먼저)");
  let ids = 0;
  for (const f of html) {
    const text = readFileSync(path.join(dist, f), "utf8");
    // 파생본 없이 그린 자리표시(SourceOnly 해석기)가 남으면 안 된다
    if (/data-media-src=|class="[^"]*\bis-pending\b/.test(text)) err("E2", `dist/${f}`, "파생본 없는 미디어 자리표시가 남았습니다(media.mjs → astro build 순서)");
    const found = new Set();
    for (const m of text.matchAll(/data-media="([^"]*)"/g)) found.add(m[1]);
    const island = /<script type="application\/json" id="vp-post">([\s\S]*?)<\/script>/.exec(text);
    if (island) {
      const walkIds = (v, key) => {
        if (Array.isArray(v)) v.forEach((x) => walkIds(x, key));
        else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walkIds(x, k);
        else if (["m", "poster", "kf"].includes(key) && v !== null) found.add(String(v));
      };
      walkIds(JSON.parse(island[1]), "");
    }
    for (const id of found) {
      ids++;
      if (!/^[0-9a-f]{20}$/.test(id)) err("E7", `dist/${f}`, `미디어 id 형식 오류: ${id}`);
      else if (manifest && !manifest.media[id]) err("E7", `dist/${f}`, `파생본 목록에 없는 미디어 id: ${id}`);
      else if (manifest) for (const v of Object.keys(manifest.media[id].v)) if (!existsSync(path.join(dist, "m", `${id}-${v}`))) err("E7", `dist/${f}`, `dist/m에 없는 파생본: ${id}-${v}`);
    }
  }
  // 예산: 미디어 500MB, 파일 하나 50MB, 사이트 600MB(06 4.4). 글꼴 650KB(06 8절)
  let mediaBytes = 0;
  let siteBytes = 0;
  let mediaFiles = 0;
  let fontBytes = 0;
  const fonts = [];
  for (const f of files) {
    const b = statSync(path.join(dist, f)).size;
    siteBytes += b;
    if (f.startsWith("m/")) {
      mediaBytes += b;
      mediaFiles++;
    }
    if (b > 50 * MB) err("BUDGET", `dist/${f}`, `파일 하나 ${(b / MB).toFixed(1)}MB, 50MB 초과(06 4.4)`);
    if (f.endsWith(".woff2")) {
      fontBytes += b;
      fonts.push(f.split("/").pop());
    }
    if (/suite/i.test(f)) err("BUDGET", `dist/${f}`, "쓰지 않는 SUITE 글꼴이 들어 있습니다");
  }
  if (mediaBytes > 500 * MB) err("BUDGET", "dist/m", `미디어 ${(mediaBytes / MB).toFixed(1)}MB, 예산 500MB 초과`);
  if (siteBytes > 600 * MB) err("BUDGET", "dist", `사이트 ${(siteBytes / MB).toFixed(1)}MB, 상한 600MB 초과`);
  notes.push(`미디어 id ${ids}개 참조 확인, dist/m 파일 ${mediaFiles}개 ${(mediaBytes / MB).toFixed(1)}MB / 500MB, 사이트 ${(siteBytes / MB).toFixed(1)}MB / 600MB`);
  notes.push(`글꼴 ${fonts.length}개 ${(fontBytes / 1024).toFixed(0)}KB / 650KB${fontBytes > 650 * 1024 ? " (경고: 넘음)" : ""}`);
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

/** 원본 본문의 > "..." 인용에서 따옴표로 감싼 원문 부분(여러 줄이면 줄바꿈 포함) */
// 목록 안에 들여쓴 인용(- 훅: … 다음 줄 "  > \"…\"")도 본다(8-1). Markdown 이스케이프(\-, \* 등)는 화면에 글자만 남으므로 풀어서 대조한다
function blockQuotes(body) {
  const out = [];
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const ind = /^(\s*)> ?"/.exec(lines[i])?.[1];
    if (ind === undefined) continue;
    const block = [];
    while (i < lines.length && lines[i].startsWith(`${ind}>`)) block.push(lines[i++].slice(ind.length).replace(/^> ?/, ""));
    i--;
    const text = block.join("\n");
    const m = /^("[\s\S]*["”])/.exec(text.replace(/\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/, ""));
    if (m) out.push(m[1].replace(/\\([\\`*_{}\[\]()#+\-.!|~<>])/g, "$1"));
  }
  return out;
}

function mainText(htmlText) {
  const m = /<main[^>]*>([\s\S]*)<\/main>/.exec(htmlText);
  const s = (m ? m[1] : htmlText)
    .replace(/<script[\s\S]*?<\/script>/g, "")
    // 화면 읽기 전용 글자(외부 링크 뒤 "새 창")는 보이는 글자가 아니다. 인용 안 주소 자동 링크에 붙는다(8-1)
    .replace(/<span class="sr">[^<]*<\/span>/g, "")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, g) =>
      g[0] === "#" ? String.fromCodePoint(g[1].toLowerCase() === "x" ? parseInt(g.slice(2), 16) : Number(g.slice(1))) : (ENT[g.toLowerCase()] ?? all),
    );
  return norm(s);
}
/** 줄바꿈·연속 공백만 하나의 공백으로 맞춘다(글자는 그대로) */
function norm(s) {
  return s.replace(/\s+/g, " ").trim();
}
