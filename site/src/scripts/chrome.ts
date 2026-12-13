// 머리글 동작: 테마 팝오버, 모바일 메뉴(초점 가두기), 전역 키(/ ⌘K Esc), 로그아웃.
// 기준: 02 3·4·9절, 시안 app.js initChrome. 시안과 다른 점: 모바일 메뉴는 전체 화면이므로 바깥을 inert로 막고 Tab이 안에서 돈다.
import { setTheme, syncThemeButtons, watchTheme, type ThemeChoice } from "./theme.ts";
import { openSearch } from "./search.ts";
import { logout } from "./auth.ts";

const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// ---- 테마 팝오버 ----
const pop = $("#theme-pop");
const themeBtn = $("[data-theme-btn]");
const popOpen = () => !!pop && !pop.hidden;
function closePop(focusBtn: boolean) {
  if (!pop || !themeBtn) return;
  pop.hidden = true;
  themeBtn.setAttribute("aria-expanded", "false");
  if (focusBtn) themeBtn.focus();
}
if (pop && themeBtn) {
  themeBtn.addEventListener("click", () => {
    const open = themeBtn.getAttribute("aria-expanded") !== "true";
    themeBtn.setAttribute("aria-expanded", String(open));
    pop.hidden = !open;
    if (open) ($('[aria-pressed="true"]', pop) ?? $("[data-set-theme]", pop))?.focus();
  });
  document.addEventListener("click", (e) => {
    if (popOpen() && !(e.target as Element).closest(".theme")) closePop(false);
  });
  pop.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-set-theme]")) closePop(true);
  });
  // Tab으로 팝오버 밖으로 나가면 닫는다(초점은 옮겨 간 곳에 둔다). 옮겨 간 곳이 없으면(relatedTarget null) 닫지 않는다:
  // Safari는 단추를 눌러도 초점을 주지 않아 선택지를 누르는 순간 focusout(null)이 먼저 와서 클릭 전에 닫혔다(8-6). 바깥 클릭은 위 click이 닫는다
  themeBtn.closest(".theme")!.addEventListener("focusout", (e) => {
    const next = (e as FocusEvent).relatedTarget as Node | null;
    if (popOpen() && next && !(e.currentTarget as Element).contains(next)) closePop(false);
  });
}

// ---- 모바일 메뉴 (1024px 이하) ----
const menuBtn = $("[data-menu]");
const mm = $("#mobile-menu");
const menuOpen = () => !!mm && !mm.hidden;
const outside = () =>
  [$("#main"), $(".foot"), $(".skip"), $(".head .brand"), ...$$(".head .tools > *:not(.menu-btn):not([data-open-search])")].filter(Boolean) as HTMLElement[];
function setMenu(open: boolean, focus: "first" | "button" | "none") {
  if (!menuBtn || !mm) return;
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
  $(".ic", menuBtn)!.className = `ic i-${open ? "x" : "menu"}`;
  mm.hidden = !open;
  document.body.classList.toggle("has-menu", open);
  for (const el of outside()) el.inert = open;
  if (focus === "first") focusKeep($<HTMLElement>("a[href]", mm));
  if (focus === "button") focusKeep(menuBtn);
}
/**
 * 초점을 옮기되, 요소가 화면에 조금이라도 보이면 스크롤하지 않는다(7-9). 머리글이 고정이 아니어서 조금 내린 상태로
 * 메뉴를 닫으면 메뉴 단추가 위로 반쯤 걸쳐 있고, 그냥 focus()하면 브라우저가 맨 위로 끌어올려 읽던 자리를 잃었다
 */
function focusKeep(el: HTMLElement | null | undefined) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.focus({ preventScroll: r.bottom > 0 && r.top < window.innerHeight });
}
if (menuBtn && mm) {
  menuBtn.addEventListener("click", () => setMenu(!menuOpen(), menuOpen() ? "button" : "first"));
  // 테마를 고르면 메뉴를 닫고 메뉴 단추로 초점을 돌린다
  mm.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-set-theme]")) setTimeout(() => setMenu(false, "button"), 0);
  });
  // Tab 순환: 메뉴 단추 ↔ 메뉴 안
  document.addEventListener("keydown", (e) => {
    if (!menuOpen() || e.key !== "Tab") return;
    // 머리글의 검색 단추는 메뉴가 열려 있어도 쓸 수 있다(02 4절: 모바일 메뉴에서 검색 열기)
    const ring = [$<HTMLElement>(".head [data-open-search]"), menuBtn, ...$$<HTMLElement>(FOCUSABLE, mm)].filter(
      (el): el is HTMLElement => !!el && el.offsetParent !== null,
    );
    const i = ring.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      ring[ring.length - 1].focus();
    } else if (!e.shiftKey && i === ring.length - 1) {
      e.preventDefault();
      ring[0].focus();
    }
  });
  // 폭이 1024px을 넘으면 초점을 옮기지 않고 닫는다
  matchMedia("(min-width: 64.0625rem)").addEventListener("change", (e) => {
    if (e.matches && menuOpen()) setMenu(false, "none");
  });
}

// ---- 전역 키 (02 3.1, 3.3) ----
const typing = () => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
};
document.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  const modalOpen = !!document.querySelector("dialog[open]");
  if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    if (menuOpen()) setMenu(false, "none");
    openSearch(document.activeElement as HTMLElement | null);
    return;
  }
  if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing() && !modalOpen && document.body.dataset.page !== "graph") {
    e.preventDefault();
    if (menuOpen()) setMenu(false, "none");
    openSearch(document.activeElement as HTMLElement | null);
    return;
  }
  if (e.key === "Escape") {
    if (modalOpen) return; // 1. 모달 대화상자는 브라우저가 닫는다
    if (menuOpen()) {
      e.preventDefault();
      setMenu(false, "button"); // 2. 전체 화면 층
      return;
    }
    if (popOpen()) {
      e.preventDefault();
      closePop(true); // 3. 테마 팝오버
    }
  }
});

// ---- 건너뛰기 링크 ----
// 주소의 해시를 바꾸지 않고 본문으로 초점만 옮긴다. 그래프는 해시가 상태(view·node)라 "#main"이 들어가면 보기와 고름이 풀렸다(8-5)
document.querySelector<HTMLAnchorElement>(".skip")?.addEventListener("click", (e) => {
  const main = document.getElementById("main");
  if (!main) return;
  e.preventDefault();
  main.focus({ preventScroll: true });
  main.scrollIntoView({ block: "start" });
});

// ---- 단추 ----
document.addEventListener("click", (e) => {
  const t = e.target as Element;
  const theme = t.closest<HTMLElement>("[data-set-theme]");
  if (theme) setTheme(theme.dataset.setTheme as ThemeChoice);
  const search = t.closest<HTMLElement>("[data-open-search]");
  if (search) {
    if (menuOpen()) setMenu(false, "none");
    openSearch(search);
  }
  if (t.closest("[data-logout]")) logout();
});

syncThemeButtons();
watchTheme();
