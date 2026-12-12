// 키 보관과 로그인 실패 대기 (05 5·6절, W14). 저장소를 인자로 받는 순수 함수라 vitest가 같은 코드를 시험한다.
// - vp-key: {"v":1,"kid","k":base64url(K_enc),"iat","exp"}. 기억(기본)은 localStorage, "기억하지 않기"는 sessionStorage
// - exp = iat + 7일, 쓸 때마다 늘리지 않는다
// - vp-login-fails: {"n","until"}. 5번 틀리면 30초 잠금. 화면에서만 걸리는 장치(05 10절)
// head의 부트 스크립트(boot.ts)는 같은 규칙을 인라인으로 한 번 더 쓴다(첫 그리기 전 이동). 규칙을 바꾸면 둘 다 고친다.

export const KEY_NAME = "vp-key";
export const FAILS_NAME = "vp-login-fails";
export const PICKS_NAME = "vp-board-picks";
export const REMEMBER_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_FAILS = 5;
export const LOCK_MS = 30_000;

export interface KeyRecord {
  v: 1;
  kid: string;
  /** base64url K_enc 원시 32바이트 */
  k: string;
  iat: number;
  exp: number;
}

export interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}
export interface Stores {
  local: Store | null;
  session: Store | null;
}

export type KeyState =
  | { status: "ok"; rec: KeyRecord; where: "local" | "session" }
  | { status: "none" | "expired" | "rotated" };

/** 브라우저 저장소. 막힌 브라우저(사생활 보호 모드 일부)에서는 null */
export function browserStores(): Stores {
  const pick = (f: () => Storage): Store | null => {
    try {
      const s = f();
      s.getItem(KEY_NAME);
      return s;
    } catch {
      return null;
    }
  };
  return { local: pick(() => localStorage), session: pick(() => sessionStorage) };
}

const get = (s: Store | null, k: string) => {
  try {
    return s?.getItem(k) ?? null;
  } catch {
    return null;
  }
};
const del = (s: Store | null, k: string) => {
  try {
    s?.removeItem(k);
  } catch {
    /* 막힌 저장소 */
  }
};

export function makeRecord(k: string, kid: string, now: number): KeyRecord {
  return { v: 1, kid, k, iat: now, exp: now + REMEMBER_MS };
}

function valid(x: unknown): x is KeyRecord {
  const r = x as KeyRecord;
  return !!r && r.v === 1 && typeof r.kid === "string" && typeof r.k === "string" && r.k.length >= 40 && Number.isFinite(r.iat) && Number.isFinite(r.exp);
}

/**
 * 저장된 키 읽기. sessionStorage(이 탭만)를 먼저 본다. 만료·kid 불일치·깨진 값은 지우고 그 이유를 돌려준다.
 * kid가 null이면 kid를 비교하지 않는다
 */
export function readKey(stores: Stores, kid: string | null, now: number): KeyState {
  for (const where of ["session", "local"] as const) {
    const raw = get(stores[where], KEY_NAME);
    if (!raw) continue;
    let rec: unknown = null;
    try {
      rec = JSON.parse(raw);
    } catch {
      /* 깨진 값 */
    }
    let status: KeyState["status"] = "ok";
    if (!valid(rec)) status = "none";
    else if (!(rec.exp > now)) status = "expired";
    else if (kid && rec.kid !== kid) status = "rotated";
    if (status === "ok") return { status, rec: rec as KeyRecord, where };
    clearKey(stores);
    return { status };
  }
  return { status: "none" };
}

/** 로그인 성공: 고른 저장소에만 쓰고 다른 쪽은 지운다 */
export function saveKey(stores: Stores, rec: KeyRecord, remember: boolean): void {
  const [to, other] = remember ? [stores.local, stores.session] : [stores.session, stores.local];
  del(other, KEY_NAME);
  if (!to) throw new Error("이 브라우저는 저장소를 막아 두어 로그인을 기억할 수 없습니다");
  to.setItem(KEY_NAME, JSON.stringify(rec));
}

export function clearKey(stores: Stores): void {
  del(stores.local, KEY_NAME);
  del(stores.session, KEY_NAME);
}

/** 로그아웃: 키 둘과 소재 보드 담기 목록(raw 경로가 들어 있음)을 지운다. 테마(vp-theme)는 남긴다 */
export function logoutClear(stores: Stores): void {
  clearKey(stores);
  del(stores.local, PICKS_NAME);
}

// ---------- 실패 대기 ----------
export interface Fails {
  n: number;
  until: number;
}

/** 지금 실패 기록. 잠금이 끝났으면 0부터 다시 센다 */
export function readFails(s: Store | null, now: number): Fails {
  let f: Fails = { n: 0, until: 0 };
  try {
    const x = JSON.parse(get(s, FAILS_NAME) ?? "null") as Fails | null;
    if (x && Number.isFinite(x.n) && Number.isFinite(x.until)) f = { n: Math.max(0, Math.floor(x.n)), until: x.until };
  } catch {
    /* 깨진 값 */
  }
  if (f.until && f.until <= now) {
    del(s, FAILS_NAME);
    return { n: 0, until: 0 };
  }
  return f;
}

/** 실패 하나를 더한다. 다섯 번째면 30초 잠금. left = 잠금까지 남은 시도 */
export function addFail(s: Store | null, now: number): { fails: Fails; left: number; lockMs: number } {
  const cur = readFails(s, now);
  const n = cur.n + 1;
  const fails: Fails = n >= MAX_FAILS ? { n, until: now + LOCK_MS } : { n, until: 0 };
  try {
    s?.setItem(FAILS_NAME, JSON.stringify(fails));
  } catch {
    /* 기록하지 못하면 이 화면에서만 센다 */
  }
  return { fails, left: Math.max(0, MAX_FAILS - n), lockMs: fails.until ? fails.until - now : 0 };
}

export const clearFails = (s: Store | null) => del(s, FAILS_NAME);

/** 잠금 남은 밀리초(없으면 0) */
export const lockLeft = (f: Fails, now: number) => (f.until > now ? f.until - now : 0);

// ---------- 주소 ----------
const slash = (b: string) => (b.endsWith("/") ? b : `${b}/`);

/**
 * 로그인 뒤 돌아갈 곳(05 6절 6). base로 시작하는 같은 사이트 경로만, "//"·"\"·공백·스킴은 거부, 로그인 화면 자신도 거부. 아니면 홈
 */
export function safeNext(next: string | null, base: string): string {
  const b = slash(base);
  if (!next || !next.startsWith(b) || next.startsWith("//") || /[\\\s]/.test(next) || /^[a-z][\w+.-]*:/i.test(next)) return b;
  // 경로 부분(검색·해시 앞)에 "//"가 있으면 거부: "/base//evil" 같은 주소
  if (next.startsWith(`${b}login/`) || next.slice(b.length - 1).split(/[?#]/)[0].includes("//")) return b;
  return next;
}

export function loginUrl(base: string, next: string | null, reason: string | null): string {
  const q = new URLSearchParams();
  if (next) q.set("next", next);
  if (reason) q.set("reason", reason);
  const s = q.toString();
  return `${slash(base)}login/${s ? `?${s}` : ""}`;
}
