// 전역 알림 줄 #vp-live (02 10절). 같은 글자를 연달아 알릴 때는 비웠다가 다시 쓴다
export function announce(text: string) {
  const el = document.getElementById("vp-live");
  if (!el) return;
  el.textContent = "";
  window.setTimeout(() => (el.textContent = text), 30);
}

export const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** 960px 이하: 미디어 칸 대신 제자리 대화상자(02 5절) */
export const narrow = () => window.matchMedia("(max-width: 60rem)").matches;
export const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);
export const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];
export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const mmss = (t: number) => {
  const s = Math.floor(t || 0);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
/**
 * 원생 모달 <dialog> 안에서 Tab·Shift+Tab을 돌린다(02 4절, 8-6). showModal만으로는 마지막 요소 다음 Tab이
 * 브라우저 주소 칸으로 빠진다. 보이는 초점 대상만 센다(접힌 details 안 제외). 영상 기본 조작 단추(그림자 DOM) 안에서는
 * 초점이 고리 밖이라 브라우저에 맡긴다.
 */
export function trapTab(dlg: HTMLElement) {
  dlg.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.isComposing) return;
    const ring = [...dlg.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [tabindex]")].filter(
      (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0 && !el.closest("[hidden], [inert]"),
    );
    if (!ring.length) return;
    const k = ring.indexOf(document.activeElement as HTMLElement);
    if (k < 0 && document.activeElement !== dlg) return;
    if (e.shiftKey && k <= 0) {
      e.preventDefault();
      ring.at(-1)!.focus();
    } else if (!e.shiftKey && (k === ring.length - 1 || k < 0)) {
      e.preventDefault();
      ring[0].focus();
    }
  });
}
