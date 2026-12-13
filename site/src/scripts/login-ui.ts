// 로그인 화면 (01 5.1·6.2, 02 13절, 05 3·5·6절, 시안 pageLogin).
// 확인(7-12): 입력 잠금 → PBKDF2(600,000회) → HKDF → #vp-kdf의 검증 암호문(/_verifier)을 K_enc로 풀어 맞으면 키 기록을 저장하고
//   next(같은 사이트 경로만, keystore.safeNext) 또는 홈으로 location.replace. 틀리면 실패를 세고 5번째에 30초 잠금(vp-login-fails).
//   비밀번호·마스터 키는 저장하지 않는다. 검증값이 없는 빌드(개발 서버, 암호화 전)는 확인 없이 next로 보낸다.
// - 이미 로그인한 상태로 오면 <head> 부트 스크립트(boot.ts login)가 폼을 그리기 전에 next로 보낸다
// - reason 안내 줄: expired / rotated / logout
// - 빈 칸: 그 칸에 aria-invalid + 안내, 초점
// - 확인 중: 단추 aria-busy + "확인 중"
// - 틀림: "아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 N번." 비밀번호 칸 선택
// - 잠금: 5번 틀리면 30초, 초마다 남은 시간
// - WebCrypto 없음: 폼 대신 안내 문장
import { setTheme, syncThemeButtons, watchTheme, type ThemeChoice } from "./theme.ts";
import { addFail, browserStores, clearFails, lockLeft, makeRecord, readFails, safeNext, saveKey } from "../lib/keystore.ts";
import { VERIFIER_PATH, b64decode, b64url, deriveEncKey, importDecryptKey, openEnvelope, utf8, type KdfParams } from "../lib/vpe.ts";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const form = $<HTMLFormElement>("#login-form");
const id = $<HTMLInputElement>("#login-id");
const pw = $<HTMLInputElement>("#login-pw");
const remember = $<HTMLInputElement>("#login-remember");
const alertEl = $("#login-msg");
const leftEl = $("#login-left");
/** 알림 문장(role=alert). 남은 초 줄은 비운다 */
const say = (t: string) => {
  alertEl.textContent = t;
  leftEl.textContent = "";
};
const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const base = document.body.dataset.base ?? "/";
const params = new URLSearchParams(location.search);

const REASONS: Record<string, string> = {
  expired: "로그인 기간 7일이 지났습니다. 다시 로그인하면 보던 페이지로 돌아갑니다.",
  rotated: "비밀번호가 바뀌었습니다. 새 비밀번호로 로그인해 주세요.",
  logout: "로그아웃했습니다.",
};
const reason = REASONS[params.get("reason") ?? ""];
if (reason) {
  const r = $("#login-reason");
  r.textContent = reason;
  r.hidden = false;
}

const stores = browserStores();
const kdf = (() => {
  try {
    return JSON.parse(document.getElementById("vp-kdf")?.textContent || "{}") as Partial<KdfParams> & { verifier?: string };
  } catch {
    return {};
  }
})();
/** 측정값(7-12 성능 기록): 키 유도 시간 */
const perf = { kdfMs: 0 };
(window as unknown as { __vpLogin: typeof perf }).__vpLogin = perf;

let lockTimer = 0;
const LOCKED = "5번 틀려서 잠시 잠갔습니다.";
export const loginUi = {
  /** 같은 사이트 안의 돌아갈 곳. 바깥 주소·로그인 화면·이상한 값은 홈 */
  next(): string {
    return safeNext(params.get("next"), base);
  },
  setBusy(on: boolean) {
    if (on) btn.setAttribute("aria-busy", "true");
    else btn.removeAttribute("aria-busy");
    for (const el of [id, pw, remember, btn]) el.disabled = on;
    btn.textContent = on ? "확인 중" : "로그인";
  },
  wrong(left: number) {
    say(`아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 ${left}번.`);
    pw.setAttribute("aria-invalid", "true");
    pw.select();
    pw.focus();
  },
  lock(seconds: number) {
    const until = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.ceil((until - Date.now()) / 1000);
      const locked = left > 0;
      for (const el of [id, pw, remember, btn]) el.disabled = locked;
      if (locked) {
        if (alertEl.textContent !== LOCKED) say(LOCKED);
        leftEl.textContent = ` ${left}초 뒤에 다시 시도해 주세요.`;
        lockTimer = window.setTimeout(tick, 1000);
      } else {
        say("잠금이 풀렸습니다. 다시 로그인해 주세요.");
        id.focus();
      }
    };
    clearTimeout(lockTimer);
    tick();
  },
  noCrypto() {
    const p = document.createElement("p");
    p.className = "login-alert";
    p.setAttribute("role", "alert");
    p.textContent = "이 브라우저에서는 열 수 없습니다. 최신 Chrome, Safari, Firefox로 열어 주세요.";
    form.replaceWith(p);
  },
  /** 확인: 맞으면 키를 저장하고 true. 틀리면 false(실패 세기·잠금은 부르는 쪽) */
  async onSubmit(user: string, pass: string, keep: boolean): Promise<boolean> {
    if (!kdf.verifier || !kdf.salt || !kdf.kid || !kdf.iter) return true; // 검증값 없는 빌드(개발 서버)
    const t = performance.now();
    const kEnc = await deriveEncKey(user, pass, { salt: kdf.salt, iter: kdf.iter });
    perf.kdfMs = performance.now() - t;
    try {
      const v = JSON.parse(utf8(await openEnvelope(await importDecryptKey(kEnc), b64decode(kdf.verifier), VERIFIER_PATH, kdf.kid))) as { site?: string; kid?: string };
      if (v.site !== "contents-wiki" || v.kid !== kdf.kid) return false;
    } catch {
      return false;
    }
    saveKey(stores, makeRecord(b64url(kEnc), kdf.kid, Date.now()), keep);
    kEnc.fill(0);
    return true;
  },
};
(window as unknown as { loginUi: typeof loginUi }).loginUi = loginUi;

if (!globalThis.crypto?.subtle) loginUi.noCrypto();
else {
  // 잠금 중에 다시 열었으면 남은 시간을 이어서 보인다(02 13절)
  const left = lockLeft(readFails(stores.local, Date.now()), Date.now());
  if (left) loginUi.lock(Math.ceil(left / 1000));
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (btn.disabled) return;
  if (!id.value.trim() || !pw.value) {
    const f = !id.value.trim() ? id : pw;
    say(f === id ? "아이디를 입력해 주세요." : "비밀번호를 입력해 주세요.");
    f.setAttribute("aria-invalid", "true");
    f.focus();
    return;
  }
  say("");
  loginUi.setBusy(true);
  let ok = false;
  try {
    ok = await loginUi.onSubmit(id.value.trim(), pw.value, remember.checked);
  } catch (err) {
    // 저장소가 막힌 경우 등. 틀린 비밀번호와 구별해 알린다
    console.warn(err);
    loginUi.setBusy(false);
    say("브라우저 저장소를 쓸 수 없어 로그인하지 못했습니다. 사생활 보호 설정을 확인해 주세요.");
    return;
  }
  if (ok) {
    clearFails(stores.local);
    pw.value = "";
    location.replace(loginUi.next());
    return;
  }
  loginUi.setBusy(false);
  const f = addFail(stores.local, Date.now());
  if (f.lockMs) loginUi.lock(Math.ceil(f.lockMs / 1000));
  else loginUi.wrong(f.left);
});
for (const el of [id, pw]) el.addEventListener("input", () => el.removeAttribute("aria-invalid"));
addEventListener("pagehide", () => clearTimeout(lockTimer));

// 테마 팝오버(머리글이 없는 화면)
const pop = $("#theme-pop");
const themeBtn = $("[data-theme-btn]");
const closePop = (focus: boolean) => {
  pop.hidden = true;
  themeBtn.setAttribute("aria-expanded", "false");
  if (focus) themeBtn.focus();
};
themeBtn.addEventListener("click", () => {
  const open = pop.hidden;
  pop.hidden = !open;
  themeBtn.setAttribute("aria-expanded", String(open));
  if (open) (pop.querySelector<HTMLElement>('[aria-pressed="true"]') ?? pop.querySelector<HTMLElement>("[data-set-theme]"))?.focus();
});
pop.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("[data-set-theme]");
  if (!b) return;
  setTheme(b.dataset.setTheme as ThemeChoice);
  closePop(true);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !pop.hidden) {
    e.preventDefault();
    closePop(true);
  }
});
document.addEventListener("click", (e) => {
  if (!pop.hidden && !(e.target as Element).closest(".theme")) closePop(false);
});
// 옮겨 간 곳이 없는 focusout(Safari의 단추 클릭)은 닫지 않는다(chrome.ts와 같음, 8-6)
themeBtn.closest(".theme")!.addEventListener("focusout", (e) => {
  const next = (e as FocusEvent).relatedTarget as Node | null;
  if (!pop.hidden && next && !(e.currentTarget as Element).contains(next)) closePop(false);
});
syncThemeButtons();
watchTheme();
