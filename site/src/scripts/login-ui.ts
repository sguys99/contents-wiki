// 로그인 화면 상태 (01 5.1·6.2, 시안 pageLogin). 7-12가 loginUi.onSubmit에 실제 확인(키 유도·복호화)을 붙인다.
// - reason 안내 줄: expired / rotated / logout
// - 빈 칸: 그 칸에 aria-invalid + 안내, 초점
// - 확인 중: 단추 aria-busy + "확인 중"
// - 틀림: "아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 N번." 비밀번호 칸 선택
// - 잠금: 5번 틀리면 30초, 초마다 남은 시간
// - WebCrypto 없음: 폼 대신 안내 문장
import { setTheme, syncThemeButtons, watchTheme, type ThemeChoice } from "./theme.ts";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const form = $<HTMLFormElement>("#login-form");
const id = $<HTMLInputElement>("#login-id");
const pw = $<HTMLInputElement>("#login-pw");
const remember = $<HTMLInputElement>("#login-remember");
const alertEl = $("#login-alert");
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

let lockTimer = 0;
export const loginUi = {
  /** 같은 사이트 안의 돌아갈 곳. 바깥 주소·이상한 값은 홈 */
  next(): string {
    const n = params.get("next");
    return n && n.startsWith(base) && !n.startsWith("//") && !/[\\\s]/.test(n) ? n : base;
  },
  setBusy(on: boolean) {
    if (on) btn.setAttribute("aria-busy", "true");
    else btn.removeAttribute("aria-busy");
    btn.textContent = on ? "확인 중" : "로그인";
  },
  wrong(left: number) {
    alertEl.textContent = `아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 ${left}번.`;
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
        alertEl.textContent = `5번 틀려서 잠시 잠갔습니다. ${left}초 뒤에 다시 시도할 수 있습니다.`;
        lockTimer = window.setTimeout(tick, 1000);
      } else {
        alertEl.textContent = "다시 시도할 수 있습니다.";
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
  /** 7-12가 바꾼다: 확인에 성공하면 true */
  onSubmit: async (_user: string, _pass: string, _remember: boolean): Promise<boolean> => true,
};
(window as unknown as { loginUi: typeof loginUi }).loginUi = loginUi;

if (!globalThis.crypto?.subtle) loginUi.noCrypto();

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (btn.disabled) return;
  if (!id.value.trim() || !pw.value) {
    const f = !id.value.trim() ? id : pw;
    alertEl.textContent = f === id ? "아이디를 입력해 주세요." : "비밀번호를 입력해 주세요.";
    f.setAttribute("aria-invalid", "true");
    f.focus();
    return;
  }
  alertEl.textContent = "";
  loginUi.setBusy(true);
  const ok = await loginUi.onSubmit(id.value.trim(), pw.value, remember.checked);
  loginUi.setBusy(false);
  if (ok) location.href = loginUi.next();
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
themeBtn.closest(".theme")!.addEventListener("focusout", (e) => {
  const next = (e as FocusEvent).relatedTarget as Node | null;
  if (!pop.hidden && !(e.currentTarget as Element).contains(next)) closePop(false);
});
syncThemeButtons();
watchTheme();
