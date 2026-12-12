// 바닥글·안내 화면의 기준일 (01 2.2, 03 6.1 basis).
// 같은 소스 커밋이면 HTML이 바이트 단위로 같아야 하므로(06 5.5) "마지막 빌드"는 실행 시각이 아니라
// SOURCE_DATE_EPOCH(재현 가능한 빌드 관례) → 소스 커밋 시각 순으로 정한다. 7-9 이후 posts.vpe의 basis로 옮길 수 있다.
import { execFileSync } from "node:child_process";
import type { SiteIndex } from "./wiki-index.ts";

export interface Basis {
  /** "YYYY-MM-DD HH:MM" (한국 시간) */
  built_at: string;
  latest_published_at: string | null;
  latest_collected_at: string | null;
  source_commit: string | null;
}

const kst = (d: Date) => {
  const t = new Date(d.getTime() + 9 * 3600 * 1000).toISOString();
  return `${t.slice(0, 10)} ${t.slice(11, 16)}`;
};

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null;
  } catch {
    return null;
  }
}

let cached: Basis | null = null;

export function siteBasis(index: SiteIndex): Basis {
  if (cached) return cached;
  const posts = index.entries.filter((e) => e.collection === "posts");
  const max = (k: string) =>
    posts.map((p) => p.data[k]).filter((v): v is string => typeof v === "string").sort().pop() ?? null;
  const epoch = process.env.SOURCE_DATE_EPOCH;
  const commitIso = git(index.root, ["log", "-1", "--format=%cI"]);
  const when = epoch ? new Date(Number(epoch) * 1000) : commitIso ? new Date(commitIso) : new Date();
  cached = {
    built_at: kst(when),
    latest_published_at: max("published_at"),
    latest_collected_at: max("collected_at"),
    source_commit: git(index.root, ["rev-parse", "--short=7", "HEAD"]),
  };
  return cached;
}
