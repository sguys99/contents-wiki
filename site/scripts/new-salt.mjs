#!/usr/bin/env node
// KDF salt·kid 새로 만들기 (05 3절, 7절 비밀번호 변경 2단계). site/crypto/kdf.json을 다시 쓴다. 비밀번호는 이 파일에 없다.
// 바꾸면 kid가 바뀌어 모든 브라우저의 기억된 키가 다음 접속 때 "비밀번호가 바뀌었습니다"로 로그인 화면에 간다.
// 사용: node site/scripts/new-salt.mjs --yes
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { b64encode, kidOf } from "../src/lib/vpe.ts";

const ITER = 600_000; // OWASP PBKDF2-HMAC-SHA256 (05 3절)

if (!process.argv.includes("--yes")) {
  console.error("모든 기억된 로그인이 풀립니다(비밀번호 변경 절차 05 7절). 계속하려면 --yes를 붙이세요.");
  process.exit(2);
}
const salt = new Uint8Array(randomBytes(16));
const kid = await kidOf(salt);
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "crypto", "kdf.json");
writeFileSync(file, `${JSON.stringify({ v: 1, kdf: "PBKDF2-SHA256", iter: ITER, salt: b64encode(salt), kid }, null, 2)}\n`);
console.log(`새 salt와 kid ${kid}를 ${path.relative(process.cwd(), file)}에 썼습니다. 커밋하고 VP_SITE_PASSWORD(Actions secret, site/.env)를 바꾼 뒤 다시 빌드하세요.`);
