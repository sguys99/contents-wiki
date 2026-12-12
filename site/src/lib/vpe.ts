// 암호문 봉투 VPE1과 키 유도 (05 3·4절). 브라우저와 Node(빌드·시험)가 같은 코드를 쓴다: 표준 WebCrypto(globalThis.crypto.subtle)만 쓴다.
// 빌드 전용(봉투 만들기, K_iv, gzip)은 vpe-build.ts.
//
// 키:   K = PBKDF2-HMAC-SHA256(UTF-8(NFC(id) + "\n" + NFC(pw)), salt, 600,000회, 256비트)
//       K_enc = HKDF-SHA256(K, salt, info "vp-wiki/enc/v1", 256비트)   ← 브라우저가 저장하는 유일한 값(05 5절)
//       K_iv  = HKDF-SHA256(K, salt, info "vp-wiki/iv/v1", 256비트)    ← 빌드에서만
//       kid   = SHA-256(salt ‖ "vp-kid") 앞 4바이트(16진 8자, 공개값)
// 봉투: "VPE1" | 버전 1 | 플래그(bit0 gzip, bit1 페이지) | kid 4 | IV 12 | 암호문‖태그 16
//       AAD = 머리 22바이트 ‖ UTF-8(논리 경로). 논리 경로는 base를 뺀 사이트 경로(/p/{h}/, /_data/board.vpe, /_verifier)

export const MAGIC = "VPE1";
export const VERSION = 1;
export const HEAD_LEN = 22;
export const FLAG_GZIP = 1;
export const FLAG_PAGE = 2;
export const INFO_ENC = "vp-wiki/enc/v1";
export const INFO_IV = "vp-wiki/iv/v1";
export const VERIFIER_PATH = "/_verifier";

const te = new TextEncoder();
const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new VpeError("nocrypto", "WebCrypto(crypto.subtle)를 쓸 수 없습니다");
  return s;
};

/** 봉투를 열지 못한 이유. kid는 비밀번호가 바뀐 것(rotated), decrypt는 키·내용이 맞지 않는 것(변조·다른 키) */
export class VpeError extends Error {
  override name = "VpeError";
  readonly code: "format" | "kid" | "decrypt" | "nocrypto";
  constructor(code: VpeError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

export interface KdfParams {
  v: 1;
  kdf: "PBKDF2-SHA256";
  iter: number;
  /** base64 16바이트 */
  salt: string;
  kid: string;
}

// ---------- 바이트 도우미 ----------
export function b64encode(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64decode(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export const b64url = (b: Uint8Array) => b64encode(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
/** WebCrypto에 넘길 때 SharedArrayBuffer 형식 경고를 피한다 */
const buf = (b: Uint8Array) => b as Uint8Array<ArrayBuffer>;

// ---------- 키 ----------
/** KDF 입력: UTF-8(NFC(id) + "\n" + NFC(pw)). id를 섞어 id만 틀려도 비밀번호가 틀린 것과 구별되지 않는다 */
export const kdfInput = (id: string, pw: string) => te.encode(`${id.normalize("NFC")}\n${pw.normalize("NFC")}`);

export async function kidOf(salt: Uint8Array): Promise<string> {
  const d = new Uint8Array(await subtle().digest("SHA-256", buf(concat(salt, te.encode("vp-kid")))));
  return hex(d.subarray(0, 4));
}

/** 마스터 K(256비트) */
export async function deriveMaster(id: string, pw: string, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  const k = await subtle().importKey("raw", buf(kdfInput(id, pw)), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: buf(salt), iterations: iter }, k, 256));
}

/** HKDF 하위 키(256비트 원시 바이트) */
export async function deriveSub(master: Uint8Array, salt: Uint8Array, info: string): Promise<Uint8Array> {
  const k = await subtle().importKey("raw", buf(master), "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: buf(salt), info: buf(te.encode(info)) }, k, 256));
}

/** 로그인: id·pw → K_enc 원시 바이트(저장할 값). K와 K_iv는 만들지 않거나 버린다 */
export async function deriveEncKey(id: string, pw: string, kdf: Pick<KdfParams, "salt" | "iter">): Promise<Uint8Array> {
  const salt = b64decode(kdf.salt);
  return deriveSub(await deriveMaster(id, pw, salt, kdf.iter), salt, INFO_ENC);
}

/** 저장된 K_enc → 복호화 전용 추출 불가 키 */
export function importDecryptKey(kEnc: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey("raw", buf(kEnc), "AES-GCM", false, ["decrypt"]);
}

// ---------- 봉투 ----------
export interface EnvelopeHead {
  flags: number;
  kid: string;
  iv: Uint8Array;
}

export function makeHead(flags: number, kid: string, iv: Uint8Array): Uint8Array {
  if (!/^[0-9a-f]{8}$/.test(kid)) throw new VpeError("format", `kid 형식: ${kid}`);
  if (iv.length !== 12) throw new VpeError("format", "IV는 12바이트");
  const h = new Uint8Array(HEAD_LEN);
  h.set(te.encode(MAGIC), 0);
  h[4] = VERSION;
  h[5] = flags;
  for (let i = 0; i < 4; i++) h[6 + i] = parseInt(kid.slice(i * 2, i * 2 + 2), 16);
  h.set(iv, 10);
  return h;
}

export function isEnvelope(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x56 && bytes[1] === 0x50 && bytes[2] === 0x45 && bytes[3] === 0x31;
}

export function parseHead(bytes: Uint8Array): EnvelopeHead {
  if (bytes.length < HEAD_LEN + 16 || !isEnvelope(bytes)) throw new VpeError("format", "VPE1 봉투가 아닙니다");
  if (bytes[4] !== VERSION) throw new VpeError("format", `알 수 없는 봉투 버전 ${bytes[4]}`);
  return { flags: bytes[5], kid: hex(bytes.subarray(6, 10)), iv: bytes.slice(10, 22) };
}

export const aadOf = (head: Uint8Array, logicalPath: string) => concat(head.subarray(0, HEAD_LEN), te.encode(logicalPath));

/**
 * 봉투 열기 → 평문 바이트(gzip 플래그면 푼 뒤). kid가 기대값과 다르면 VpeError("kid"), 태그가 맞지 않으면 VpeError("decrypt").
 * key는 importDecryptKey 결과
 */
export async function openEnvelope(key: CryptoKey, bytes: Uint8Array, logicalPath: string, expectKid?: string): Promise<Uint8Array> {
  const head = parseHead(bytes);
  if (expectKid && head.kid !== expectKid) throw new VpeError("kid", `kid ${head.kid} ≠ 키 ${expectKid}`);
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(
      await subtle().decrypt({ name: "AES-GCM", iv: buf(head.iv), additionalData: buf(aadOf(bytes, logicalPath)), tagLength: 128 }, key, buf(bytes.subarray(HEAD_LEN))),
    );
  } catch (e) {
    throw new VpeError("decrypt", `${logicalPath}: 복호화 실패(${(e as Error).name})`);
  }
  return head.flags & FLAG_GZIP ? gunzip(plain) : plain;
}

export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([buf(bytes)]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const utf8 = (b: Uint8Array) => new TextDecoder().decode(b);

/** 사이트 경로 → 논리 경로(base를 빼고 index.html을 떼고 끝은 /) */
export function logicalPathOf(pathname: string, base: string): string {
  const b = base.endsWith("/") ? base : `${base}/`;
  let p = pathname.startsWith(b) ? `/${pathname.slice(b.length)}` : pathname;
  p = p.replace(/index\.html$/, "");
  return p.endsWith("/") ? p : `${p}/`;
}
