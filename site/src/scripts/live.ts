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
