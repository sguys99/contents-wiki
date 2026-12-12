// 페이지 복호화 (05 6절 4, 7-12). 보호 페이지의 <main>에는 #vp-payload(VPE1 봉투 base64)만 있다.
// 저장된 K_enc로 풀어 <main>에 넣고 document.title을 바꾼 뒤 vp:ready를 쏜다. 본문을 다루는 스크립트는
//   import { ready } from "./unlock.ts"; await ready;
// 로 시작한다(그 모듈만 기다리고, 머리글 동작 chrome.ts는 기다리지 않아 실패 화면에서도 테마·로그아웃이 된다).
// 실패하면 ready는 끝나지 않는다: 본문 스크립트가 빈 <main>을 건드리지 않는다.
// - 키 없음·만료·kid 불일치: 부트 스크립트가 먼저 로그인으로 보낸다. 뒤로 가기 캐시로 돌아온 경우 등은 여기서 한 번 더 본다
// - 복호화 실패(kid 같음): "이 페이지를 열 수 없습니다." 키는 지우지 않는다(배포 도중 일부 파일만 바뀐 경우), 콘솔에 경로·kid
// - 봉투가 없는 페이지(개발 서버, 암호화 전 빌드): 그대로 끝
// - 다른 탭에서 로그아웃(localStorage 키 삭제): <main>을 비우고 /login/?reason=logout&next={이 주소}
import { browserStores, loginUrl, readKey } from "../lib/keystore.ts";
import { VpeError, b64decode, importDecryptKey, logicalPathOf, openEnvelope, parseHead, utf8 } from "../lib/vpe.ts";
import { showDecryptFail } from "./states.ts";

const base = () => (document.body.dataset.base ?? "/").replace(/\/?$/, "/");
const here = () => location.pathname + location.search + location.hash;

function toLogin(reason: string | null) {
  document.documentElement.style.visibility = "hidden";
  location.replace(loginUrl(base(), here(), reason));
}

/** 측정값(7-12 성능 기록, 점검 도구가 읽는다) */
const perf = { start: performance.now(), decryptMs: 0, readyAt: 0, bytes: 0 };
(window as unknown as { __vpUnlock: typeof perf }).__vpUnlock = perf;
/** 봉투가 있던 페이지의 kid(없으면 평문 페이지라 잠그지 않는다) */
let pageKid: string | null = null;

async function unlock(): Promise<boolean> {
  const el = document.getElementById("vp-payload");
  const main = document.getElementById("main");
  if (!el || !main) return true;
  const path = logicalPathOf(location.pathname, base());
  let bytes: Uint8Array;
  let kid: string;
  try {
    bytes = b64decode(el.textContent ?? "");
    kid = parseHead(bytes).kid;
    pageKid = kid;
  } catch (e) {
    console.warn(`복호화 실패 ${path}: ${(e as Error).message}`);
    showDecryptFail();
    return false;
  }
  if (!globalThis.crypto?.subtle) {
    toLogin(null);
    return false;
  }
  const st = readKey(browserStores(), kid, Date.now());
  if (st.status !== "ok") {
    toLogin(st.status);
    return false;
  }
  try {
    const t = performance.now();
    const key = await importDecryptKey(b64decode(st.rec.k));
    const page = JSON.parse(utf8(await openEnvelope(key, bytes, path, kid))) as { title: string; main: string };
    perf.decryptMs = performance.now() - t;
    perf.bytes = bytes.length;
    main.innerHTML = page.main;
    document.title = page.title;
    main.removeAttribute("aria-busy");
  } catch (e) {
    if (e instanceof VpeError && e.code === "kid") {
      toLogin("rotated");
      return false;
    }
    console.warn(`복호화 실패 ${path} kid ${kid}: ${(e as Error).message}`);
    showDecryptFail();
    return false;
  }
  // 처음 그릴 때 해시 대상이 없어 브라우저가 옮기지 못했다. 본문을 넣은 뒤 한 번 맞춘다(게시물 칸 상태·그래프 해시는 각 스크립트가 다시 읽는다)
  const id = decodeURIComponent(location.hash.slice(1));
  if (id && !id.includes("=")) document.getElementById(id)?.scrollIntoView();
  perf.readyAt = performance.now();
  document.dispatchEvent(new CustomEvent("vp:ready"));
  return true;
}

export const ready: Promise<void> = unlock().then(
  (ok) => (ok ? undefined : new Promise<void>(() => {})),
  (e) => {
    console.warn(e);
    showDecryptFail();
    return new Promise<void>(() => {});
  },
);

// 다른 탭의 로그아웃. sessionStorage로 로그인한 탭은 자기 키가 남아 있으면 그대로 둔다
addEventListener("storage", (e) => {
  if (!pageKid || e.storageArea !== localStorage || (e.key !== null && e.key !== "vp-key") || e.newValue) return;
  if (browserStores().session?.getItem("vp-key")) return;
  document.getElementById("main")?.replaceChildren();
  toLogin("logout");
});

// 로그아웃 뒤 "뒤로"로 돌아오면 브라우저가 풀린 화면을 캐시에서 되살린다(bfcache). 키가 없으면 다시 잠근다
addEventListener("pageshow", (e) => {
  if (!e.persisted || !pageKid) return;
  const st = readKey(browserStores(), pageKid, Date.now());
  if (st.status !== "ok") {
    document.getElementById("main")?.replaceChildren();
    toLogin(st.status);
  }
});
