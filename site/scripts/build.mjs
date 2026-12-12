#!/usr/bin/env node
// npm run build (06 3절 빌드 순서). CI와 로컬이 같은 순서로 돈다.
// 아직 없는 단계(뒤 작업에서 만드는 스크립트)는 건너뛰고 알린다. 파일을 만들면 그대로 끼워진다.
//   1 lint_wiki.py → 2 check --pre → 3 media(7-7) → 4 fonts(7-7) → 5 graph-layout --check(7-11)
//   → 6 astro build (+ 6b 쓰인 파생본을 dist/m/로 복사) → 7 check --post
//   → 8 encrypt(7-12, 평문 dist를 그 자리에서 암호화) → 9 audit-dist(7-12, 금지 목록·복호화 왕복)
// 배포 묶음(tar)은 CI의 actions/upload-pages-artifact가 만든다(06 5.4, W16 변경 7-13). 이전 설계의 10단계 bundle.mjs는 없앴다.
// 6b는 평문 HTML·데이터에서 쓰인 미디어 id를 모으므로 8단계보다 앞에 둔다(06 구현 메모 7-12).
// 환경 변수: VP_SKIP_LINT=1 이면 1단계를 건너뛴다(uv가 없는 환경 확인용. CI에서는 쓰지 않는다).
//           VP_BASE·VP_SITE: 기준 경로·주소(기본 /contents-wiki, https://sguys99.github.io. src/lib/site-base.ts).
//           VP_SITE_PASSWORD(없으면 site/.env): 8·9단계가 쓴다. 없으면 8단계가 실패한다.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ENV_NAME, readPassword } from "../src/lib/vpe-build.ts";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(site, "..");
const node = process.execPath;
const astroBin = path.join(site, "node_modules", "astro", "bin", "astro.mjs");
// uv.lock의 pyyaml과 같은 버전
const PYYAML = "pyyaml==6.0.4";
// lint의 인용 대조가 fetch_blog.MARKER_RE를 import해 requests·bs4도 필요하다(uv.lock 버전, 7-13 CI에서 확인)
const LINT_DEPS = ["--with", PYYAML, "--with", "beautifulsoup4==4.15.0", "--with", "requests==2.34.2"];

const steps = [
  // lint는 pyyaml만 쓴다. 프로젝트 환경(mlx-whisper·ocrmac 등 macOS 전용 수집 도구)을 맞추지 않도록 --no-project로 띄운다(CI ubuntu, 06 5.2)
  { n: 1, name: "위키 lint", cmd: "uv", args: ["run", "--no-project", ...LINT_DEPS, "python", "scripts/lint_wiki.py"], cwd: root, skip: process.env.VP_SKIP_LINT === "1" && "VP_SKIP_LINT=1" },
  { n: 2, name: "빌드 전 점검", script: "scripts/check.mjs", args: ["--pre"] },
  { n: 3, name: "미디어 파생본", script: "scripts/media.mjs", task: "7-7" },
  { n: 4, name: "글꼴 서브셋", script: "scripts/fonts.mjs", task: "7-7" },
  { n: 5, name: "그래프 배치", script: "scripts/graph-layout.mjs", args: ["--check"], task: "7-11" },
  // --force: 컨텐츠 캐시를 비운다. 링크 글자(다른 파일의 short_title)와 pathSalt가 바뀌어도 모든 본문을 다시 변환하기 위해서다
  { n: 6, name: "astro build", cmd: node, args: [astroBin, "build", "--force"] },
  // 6b: 페이지가 가리키는 파생본만 dist/m/로(06 4.3). 평문을 읽어야 하므로 암호화(8) 앞
  { n: "6b", name: "미디어 복사", script: "scripts/media.mjs", args: ["--publish"] },
  { n: 7, name: "빌드 후 점검", script: "scripts/check.mjs", args: ["--post"] },
  { n: 8, name: "암호화", script: "scripts/encrypt.mjs", task: "7-12" },
  { n: 9, name: "배포물 검사", script: "scripts/audit-dist.mjs", task: "7-12" },
];

// 비밀번호가 없으면 긴 빌드를 돌린 뒤 8단계에서 실패하므로 처음에 멈춘다(05 3절: CI는 Actions secret, 로컬은 site/.env)
if (!readPassword(site)) {
  console.error(`빌드 중단: ${ENV_NAME}가 없습니다. CI는 Actions secret으로, 로컬은 site/.env에 ${ENV_NAME}=… 한 줄로 주세요(.env는 gitignore 대상).`);
  process.exit(1);
}

const t0 = Date.now();
for (const s of steps) {
  const label = `[${s.n}/9] ${s.name}`;
  if (s.skip) {
    console.log(`${label}: 건너뜀 (${s.skip})`);
    continue;
  }
  if (s.script && !existsSync(path.join(site, s.script))) {
    console.log(`${label}: 아직 없음 (${s.task})`);
    continue;
  }
  const cmd = s.cmd ?? node;
  const args = s.script ? [path.join(site, s.script), ...(s.args ?? [])] : s.args;
  console.log(`${label}`);
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd: s.cwd ?? site, stdio: "inherit", env: process.env });
  if (r.error) {
    console.error(`${label} 실행 실패: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) {
    console.error(`${label} 실패 (종료 코드 ${r.status})`);
    process.exit(r.status ?? 1);
  }
  console.log(`${label} 끝 (${((Date.now() - t) / 1000).toFixed(1)}초)`);
}
console.log(`빌드 끝: ${((Date.now() - t0) / 1000).toFixed(1)}초`);
