// 테마 (W12, 02 9절). localStorage["vp-theme"] = light | dark, 시스템 설정이면 키를 지운다. 로그아웃해도 남긴다.
export type ThemeChoice = "light" | "dark" | "system";
const KEY = "vp-theme";

export function currentTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(v: ThemeChoice) {
  const r = document.documentElement;
  if (v === "light" || v === "dark") r.setAttribute("data-theme", v);
  else r.removeAttribute("data-theme");
}

export function setTheme(v: ThemeChoice) {
  try {
    if (v === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, v);
  } catch {
    /* 저장할 수 없는 브라우저: 이 탭에서만 바꾼다 */
  }
  applyTheme(v);
  syncThemeButtons(v);
  document.dispatchEvent(new CustomEvent("vp-theme", { detail: v }));
}

export function syncThemeButtons(v: ThemeChoice = currentTheme()) {
  document.querySelectorAll<HTMLElement>("[data-set-theme]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.setTheme === v)));
}

/** 다른 탭에서 바꾸면 따라간다. 시스템 설정 변화는 CSS(prefers-color-scheme)가 바로 따르고, 그래프 등은 이 이벤트로 다시 칠한다 */
export function watchTheme() {
  addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== null) return;
    const v = currentTheme();
    applyTheme(v);
    syncThemeButtons(v);
    document.dispatchEvent(new CustomEvent("vp-theme", { detail: v }));
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (currentTheme() === "system") document.dispatchEvent(new CustomEvent("vp-theme", { detail: "system" }));
  });
}
