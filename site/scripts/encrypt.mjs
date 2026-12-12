#!/usr/bin/env node
// 빌드 8단계: 암호화 후처리 (05 2·4·6·8절, 06 3절). astro build·check --post 뒤의 평문 dist를 그 자리에서 바꾼다.
//   보호 페이지(로그인·404를 뺀 모든 HTML)
//     - <main> 안 HTML과 <title> → VPE1 봉투(gzip JSON {"title","main"}, 논리 경로 /p/{h}/ 등) → base64를
//       <main aria-busy="true"><script type="application/vnd.vp-envelope" id="vp-payload">…</script></main>
//     - <main> 안의 실행 스크립트(type 없음·module)는 봉투에 넣지 않고 </main> 바로 뒤로 옮긴다(innerHTML로 넣은 스크립트는 실행되지 않으므로).
//       JSON 섬(#vp-ui, #vp-post)은 봉투 안에 남는다
//     - <title>은 "VANAPLACE 위키", <meta name="description"> 삭제, <head>에 부트 스크립트(boot.ts, page)
//   로그인 페이지: 부트 스크립트(login)와 #vp-kdf(salt·kid·반복 횟수·검증 암호문)
//   데이터: dist/_data/{posts,board,search,graph}.vpe(gzip JSON) → VPE1 봉투, versions.json 해시를 새 바이트로
//   모든 HTML: <meta http-equiv="Content-Security-Policy">(인라인 스크립트 해시, 05 8절)
// 비밀번호는 환경 변수 VP_SITE_PASSWORD, 없으면 site/.env. 없으면 실패한다(로그에 비밀번호·파일 이름을 쓰지 않는다, 06 5.4).
// 같은 입력이면 같은 바이트(결정적 IV, gzip 머리 고정, 05 4절).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gateScript } from "../src/lib/boot.ts";
import { SITE_NAME } from "../src/lib/names.ts";
import { b64encode } from "../src/lib/vpe.ts";
import { ENV_NAME, buildKeys, makeVerifier, readKdf, readPassword, sealData, sealPage } from "../src/lib/vpe-build.ts";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(site, process.env.VP_DIST ?? "dist");
const base = (process.env.VP_BASE ?? "/contents-wiki-site").replace(/\/?$/, "/");
export const DATA_NAMES = ["posts", "board", "search", "graph"];

/** 05 8절 CSP. script-src에 인라인 스크립트 해시를 더한다 */
export function cspFor(hashes) {
  const script = ["'self'", ...hashes.map((h) => `'sha256-${h}'`)].join(" ");
  return [
    "default-src 'self'",
    `script-src ${script}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "media-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

const EXEC_TYPES = new Set(["", "module", "text/javascript", "application/javascript"]);
const scriptType = (attrs) => (/\btype\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? "").toLowerCase();

/** 실행되는 인라인 스크립트(src 없음) 본문의 SHA-256 base64 */
export function inlineScriptHashes(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/.test(m[1]) || !EXEC_TYPES.has(scriptType(m[1]))) continue;
    out.push(createHash("sha256").update(m[2], "utf8").digest("base64"));
  }
  return [...new Set(out)];
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const decodeEntities = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e.toLowerCase()] ?? all;
  });

/** dist 상대 경로 → 논리 경로(05 4절): index.html → /, p/abc/index.html → /p/abc/ */
export const logicalOf = (rel) => `/${rel.split(path.sep).join("/").replace(/index\.html$/, "")}`;

const CHARSET = /<meta charset="utf-8">/i;

/** <head>의 charset 바로 뒤에 넣는다(CSP 메타는 그 뒤 모든 스크립트에 걸려야 한다) */
const afterCharset = (html, add) => {
  if (!CHARSET.test(html)) throw new Error('<meta charset="utf-8">이 없습니다');
  return html.replace(CHARSET, (m) => m + add);
};

/** 보호 페이지 한 장 변환. 돌려주는 값은 새 HTML과 평문 크기 */
export async function protectPage(html, logicalPath, keys, kid) {
  if (html.includes('id="vp-payload"')) throw new Error("이미 암호화된 페이지입니다(astro build부터 다시)");
  const opens = html.match(/<main\b/g)?.length ?? 0;
  if (opens !== 1) throw new Error(`<main>이 ${opens}개입니다`);
  const m = /<main\b([^>]*)>([\s\S]*)<\/main>/.exec(html);
  if (!m) throw new Error("</main>이 없습니다");
  const moved = [];
  const inner = m[2].replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (all, attrs) => {
    if (!EXEC_TYPES.has(scriptType(attrs))) return all;
    moved.push(all);
    return "";
  });
  const t = /<title>([\s\S]*?)<\/title>/.exec(html);
  if (!t) throw new Error("<title>이 없습니다");
  const title = decodeEntities(t[1]);
  const env = await sealPage(keys, { title, main: inner }, logicalPath);
  const attrs = m[1].replace(/\saria-busy="[^"]*"/, "");
  const main = `<main${attrs} aria-busy="true"><script type="application/vnd.vp-envelope" id="vp-payload">${b64encode(env)}</script></main>${moved.join("")}`;
  let out = html.slice(0, m.index) + main + html.slice(m.index + m[0].length);
  out = out.replace(t[0], `<title>${SITE_NAME}</title>`);
  out = out.replace(/<meta name="description" content="[^"]*">/g, "");
  out = afterCharset(out, `<script>${gateScript(base, kid, "page")}</script>`);
  return { html: out, plain: Buffer.byteLength(inner), sealed: env.length };
}

export async function protectLogin(html, keys, kdf) {
  const holder = /<script type="application\/json" id="vp-kdf">[\s\S]*?<\/script>/;
  if (!holder.test(html)) throw new Error("로그인 페이지에 #vp-kdf 자리가 없습니다");
  const json = JSON.stringify({ v: 1, kdf: kdf.kdf, iter: kdf.iter, salt: kdf.salt, kid: kdf.kid, verifier: await makeVerifier(keys) });
  let out = html.replace(holder, `<script type="application/json" id="vp-kdf">${json}</script>`);
  out = afterCharset(out, `<script>${gateScript(base, kdf.kid, "login")}</script>`);
  return out;
}

export const withCsp = (html) => afterCharset(html, `<meta http-equiv="Content-Security-Policy" content="${cspFor(inlineScriptHashes(html))}">`);

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out);
    else out.push(f);
  }
  return out;
}

const sha8 = (b) => createHash("sha256").update(b).digest("hex").slice(0, 8);

async function main() {
  const t0 = Date.now();
  const password = readPassword(site);
  if (!password) {
    console.error(
      `ERROR 암호화: 비밀번호가 없습니다. ${ENV_NAME}를 환경 변수로 주거나(CI: Actions secret) site/.env에 ${ENV_NAME}=… 한 줄을 두세요(.env는 gitignore 대상, 05 3절).`,
    );
    process.exit(1);
  }
  if (!existsSync(dist)) {
    console.error("ERROR 암호화: dist가 없습니다. astro build부터 돌리세요.");
    process.exit(1);
  }
  const kdf = readKdf(site);
  const keys = await buildKeys(password, kdf);
  const html = walk(dist).filter((f) => f.endsWith(".html"));
  let pages = 0, plain = 0, sealed = 0;
  for (const f of html) {
    const rel = path.relative(dist, f);
    let s = readFileSync(f, "utf8");
    if (rel === path.join("login", "index.html")) s = await protectLogin(s, keys, kdf);
    else if (rel !== "404.html") {
      try {
        const r = await protectPage(s, logicalOf(rel), keys, kdf.kid);
        s = r.html;
        plain += r.plain;
        sealed += r.sealed;
        pages++;
      } catch (e) {
        // 파일 이름은 해시 주소라 로그에 써도 내용이 드러나지 않는다(W17)
        console.error(`ERROR 암호화 ${logicalOf(rel)}: ${e.message}`);
        process.exit(1);
      }
    }
    writeFileSync(f, withCsp(s));
  }
  const dataDir = path.join(dist, "_data");
  const versions = {};
  let dataBytes = 0;
  for (const name of DATA_NAMES) {
    const f = path.join(dataDir, `${name}.vpe`);
    if (!existsSync(f)) {
      console.error(`ERROR 암호화: /_data/${name}.vpe가 없습니다`);
      process.exit(1);
    }
    const env = await sealData(keys, new Uint8Array(readFileSync(f)), `/_data/${name}.vpe`);
    writeFileSync(f, env);
    versions[name] = sha8(env);
    dataBytes += env.length;
  }
  writeFileSync(path.join(dataDir, "versions.json"), JSON.stringify(versions));
  const kb = (n) => `${(n / 1024).toFixed(1)}KB`;
  console.log(
    `암호화: 페이지 ${pages}쪽(본문 평문 ${kb(plain)} → 봉투 ${kb(sealed)}), 데이터 ${DATA_NAMES.length}개 ${kb(dataBytes)}, 로그인 검증값 1, CSP ${html.length}쪽, kid ${kdf.kid}, ${((Date.now() - t0) / 1000).toFixed(1)}초`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
