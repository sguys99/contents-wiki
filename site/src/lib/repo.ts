// 레포 루트 찾기와 원본 폴더 위치. 사이트 빌드는 wiki/·outputs/·raw/를 읽기만 한다(운영 규칙 1).
// Astro 빌드는 서버 코드를 묶어서 실행하므로 import.meta.url 대신 작업 폴더에서 위로 올라가며 찾는다.
import { existsSync } from "node:fs";
import path from "node:path";

let cached: string | null = null;

/** `wiki/`와 `site/astro.config.mjs`가 함께 있는 폴더. 환경 변수 VP_REPO_ROOT가 있으면 그것을 쓴다. */
export function repoRoot(): string {
  if (cached) return cached;
  const fromEnv = process.env.VP_REPO_ROOT;
  if (fromEnv) return (cached = path.resolve(fromEnv));
  let dir = process.cwd();
  for (;;) {
    if (existsSync(path.join(dir, "wiki")) && existsSync(path.join(dir, "site", "astro.config.mjs"))) return (cached = dir);
    const up = path.dirname(dir);
    if (up === dir) throw new Error(`레포 루트를 찾지 못했습니다(시작: ${process.cwd()}). VP_REPO_ROOT를 지정하세요.`);
    dir = up;
  }
}

/** 레포 루트 기준 경로(`wiki/posts/x.md`) → 절대 경로 */
export const fromRoot = (rel: string, root = repoRoot()) => path.join(root, rel);

/** 절대 경로 → 레포 루트 기준 경로(구분자 `/`) */
export const toRepoPath = (abs: string, root = repoRoot()) => path.relative(root, abs).split(path.sep).join("/");
