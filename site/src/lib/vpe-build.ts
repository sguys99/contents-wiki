// 빌드 전용 암호화 (05 3·4절). encrypt.mjs·audit-dist.mjs·시험이 쓴다. 브라우저 묶음에 들어가지 않는다(node:zlib·node:fs).
// IV는 결정적 합성 IV: HMAC-SHA256(K_iv, 머리 앞 10바이트 ‖ UTF-8(논리 경로) ‖ 0x00 ‖ 암호화할 바이트)의 앞 12바이트.
// 머리 22바이트에는 IV 자신이 들어 있어 IV 계산에는 앞 10바이트(매직·버전·플래그·kid)만 넣는다(05 4절 구현 메모 7-12).
// 같은 경로·같은 평문이면 빌드마다 같은 바이트가 나오고, 평문이 다르면 IV도 달라 GCM IV 재사용이 생기지 않는다.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import {
  FLAG_GZIP,
  FLAG_PAGE,
  INFO_ENC,
  INFO_IV,
  VERIFIER_PATH,
  aadOf,
  b64decode,
  b64encode,
  concat,
  deriveMaster,
  deriveSub,
  kidOf,
  makeHead,
  type KdfParams,
} from "./vpe.ts";

/** W5 아이디. 비밀번호는 환경 변수로만 받는다 */
export const SITE_ID = "admin";
export const ENV_NAME = "VP_SITE_PASSWORD";

const te = new TextEncoder();
const subtle = globalThis.crypto.subtle;
const buf = (b: Uint8Array) => b as Uint8Array<ArrayBuffer>;

/**
 * gzip(level 9). 머리의 mtime은 Node가 0으로 쓰고, OS 바이트(9번)는 플랫폼마다 달라(macOS 19, Linux 3) 3으로 고정한다.
 * 그래야 CI와 로컬이 같은 입력에서 같은 바이트를 만든다(06 5.4·5.5)
 */
export function gzipStable(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(gzipSync(bytes, { level: 9 }));
  out[9] = 3;
  return out;
}

export interface BuildKeys {
  kid: string;
  salt: Uint8Array;
  iter: number;
  /** AES-GCM 키(암호화·복호화) */
  enc: CryptoKey;
  /** 검사용: 브라우저가 저장하는 값과 같은 K_enc 원시 바이트 */
  encRaw: Uint8Array;
  ivKey: CryptoKey;
}

export function readKdf(siteDir: string): KdfParams {
  const file = path.join(siteDir, "crypto", "kdf.json");
  const kdf = JSON.parse(readFileSync(file, "utf8")) as KdfParams;
  if (kdf.v !== 1 || kdf.kdf !== "PBKDF2-SHA256" || !Number.isInteger(kdf.iter) || b64decode(kdf.salt).length !== 16) {
    throw new Error(`site/crypto/kdf.json 형식이 맞지 않습니다(v 1, PBKDF2-SHA256, iter, salt 16바이트 base64)`);
  }
  return kdf;
}

/** 비밀번호: 환경 변수 VP_SITE_PASSWORD, 없으면 site/.env(gitignore)의 같은 이름 줄. 없으면 null */
export function readPassword(siteDir: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const v = env[ENV_NAME];
  if (v) return v;
  const file = path.join(siteDir, ".env");
  if (!existsSync(file)) return null;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?VP_SITE_PASSWORD\s*=\s*(.*)\s*$/.exec(line);
    if (m) {
      const raw = m[1].trim();
      const val = /^(["'])(.*)\1$/.exec(raw)?.[2] ?? raw;
      return val || null;
    }
  }
  return null;
}

export async function buildKeys(password: string, kdf: KdfParams, id = SITE_ID): Promise<BuildKeys> {
  const salt = b64decode(kdf.salt);
  const kid = await kidOf(salt);
  if (kid !== kdf.kid) throw new Error(`kdf.json의 kid ${kdf.kid}가 salt로 계산한 ${kid}와 다릅니다(new-salt.mjs로 다시 만드세요)`);
  const master = await deriveMaster(id, password, salt, kdf.iter);
  const encRaw = await deriveSub(master, salt, INFO_ENC);
  const ivRaw = await deriveSub(master, salt, INFO_IV);
  master.fill(0);
  const enc = await subtle.importKey("raw", buf(encRaw), "AES-GCM", false, ["encrypt", "decrypt"]);
  const ivKey = await subtle.importKey("raw", buf(ivRaw), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  ivRaw.fill(0);
  return { kid, salt, iter: kdf.iter, enc, encRaw, ivKey };
}

/** 봉투 만들기. data는 암호화할 바이트 그대로(gzip 플래그면 이미 gzip된 바이트) */
export async function seal(keys: Pick<BuildKeys, "kid" | "enc" | "ivKey">, data: Uint8Array, logicalPath: string, flags: number): Promise<Uint8Array> {
  const pre = makeHead(flags, keys.kid, new Uint8Array(12)).subarray(0, 10);
  const mac = new Uint8Array(await subtle.sign("HMAC", keys.ivKey, buf(concat(pre, te.encode(logicalPath), new Uint8Array([0]), data))));
  const iv = mac.slice(0, 12);
  const head = makeHead(flags, keys.kid, iv);
  const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: buf(iv), additionalData: buf(aadOf(head, logicalPath)), tagLength: 128 }, keys.enc, buf(data)));
  return concat(head, ct);
}

/** 페이지 봉투: gzip(UTF-8 JSON {"title","main"}) */
export function sealPage(keys: Pick<BuildKeys, "kid" | "enc" | "ivKey">, page: { title: string; main: string }, logicalPath: string) {
  return seal(keys, gzipStable(te.encode(JSON.stringify({ title: page.title, main: page.main }))), logicalPath, FLAG_GZIP | FLAG_PAGE);
}

/** 데이터 봉투: 이미 gzip된 JSON(data-files.ts encode 결과) */
export function sealData(keys: Pick<BuildKeys, "kid" | "enc" | "ivKey">, gz: Uint8Array, logicalPath: string) {
  if (gz[0] !== 0x1f || gz[1] !== 0x8b) throw new Error(`${logicalPath}: gzip 파일이 아닙니다(이미 암호화했거나 다른 형식)`);
  return seal(keys, gz, logicalPath, FLAG_GZIP);
}

/** 로그인 화면 검증용 암호문(05 4절): 경로 /_verifier, 평문 {"site":"contents-wiki","kid":"...","v":1}, 압축 없음 */
export async function makeVerifier(keys: Pick<BuildKeys, "kid" | "enc" | "ivKey">): Promise<string> {
  const plain = te.encode(JSON.stringify({ site: "contents-wiki", kid: keys.kid, v: 1 }));
  return b64encode(await seal(keys, plain, VERIFIER_PATH, 0));
}
