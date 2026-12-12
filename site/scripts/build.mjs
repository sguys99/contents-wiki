#!/usr/bin/env node
// npm run build (06 3절 빌드 순서). CI와 로컬이 같은 순서로 돈다.
// 아직 없는 단계(뒤 작업에서 만드는 스크립트)는 건너뛰고 알린다. 파일을 만들면 그대로 끼워진다.
//   1 lint_wiki.py → 2 check --pre → 3 media(7-7) → 4 fonts(7-7) → 5 graph-layout --check(7-11)
//   → 6 astro build (+ 6b 쓰인 파생본을 dist/m/로 복사, 7-12에서 encrypt.mjs가 맡음) → 7 check --post
//   → 8 encrypt(7-12) → 9 audit-dist(7-12) → 10 bundle(7-13)
// 환경 변수: VP_SKIP_LINT=1 이면 1단계를 건너뛴다(uv가 없는 환경 확인용. CI에서는 쓰지 않는다).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(site, "..");
const node = process.execPath;
const astroBin = path.join(site, "node_modules", "astro", "bin", "astro.mjs");

const steps = [
  { n: 1, name: "위키 lint", cmd: "uv", args: ["run", "python", "scripts/lint_wiki.py"], cwd: root, skip: process.env.VP_SKIP_LINT === "1" && "VP_SKIP_LINT=1" },
  { n: 2, name: "빌드 전 점검", script: "scripts/check.mjs", args: ["--pre"] },
  { n: 3, name: "미디어 파생본", script: "scripts/media.mjs", task: "7-7" },
  { n: 4, name: "글꼴 서브셋", script: "scripts/fonts.mjs", task: "7-7" },
  { n: 5, name: "그래프 배치", script: "scripts/graph-layout.mjs", args: ["--check"], task: "7-11" },
  // --force: 컨텐츠 캐시를 비운다. 링크 글자(다른 파일의 short_title)와 pathSalt가 바뀌어도 모든 본문을 다시 변환하기 위해서다
  { n: 6, name: "astro build", cmd: node, args: [astroBin, "build", "--force"] },
  // 6b: 페이지가 가리키는 파생본만 dist/m/로(06 4.3). 7-12 encrypt.mjs가 같은 일을 맡으면 이 줄을 지운다
  { n: "6b", name: "미디어 복사", script: "scripts/media.mjs", args: ["--publish"] },
  { n: 7, name: "빌드 후 점검", script: "scripts/check.mjs", args: ["--post"] },
  { n: 8, name: "암호화", script: "scripts/encrypt.mjs", task: "7-12" },
  { n: 9, name: "배포물 검사", script: "scripts/audit-dist.mjs", task: "7-12" },
  { n: 10, name: "번들", script: "scripts/bundle.mjs", task: "7-13" },
];

const t0 = Date.now();
for (const s of steps) {
  const label = `[${s.n}/10] ${s.name}`;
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
