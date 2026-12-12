#!/usr/bin/env node
// pathSalt 새로 만들기 (03 2.1). 바꾸면 모든 /p/{h}/ 주소가 바뀌어 북마크와 ?next=가 깨진다. 유출이 의심될 때만 쓴다.
// 사용: node site/scripts/new-path-salt.mjs --yes
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (!process.argv.includes("--yes")) {
  console.error("모든 페이지 주소가 바뀝니다. 계속하려면 --yes를 붙이세요.");
  process.exit(2);
}
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "crypto", "paths.json");
writeFileSync(file, `${JSON.stringify({ v: 1, pathSalt: randomBytes(16).toString("hex") }, null, 2)}\n`);
console.log(`새 pathSalt를 ${path.relative(process.cwd(), file)}에 썼습니다. private 레포에 커밋하세요.`);
