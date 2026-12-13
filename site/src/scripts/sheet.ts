// 960px(60rem) 이하 필터 시트(02 3.3, 8-3 C3·C4): 게시물 목록과 소재 보드가 같이 쓴다.
// 열면 전체 화면 대화상자(role=dialog, aria-modal), 시트 밖은 inert, 첫 초점은 머리의 닫기, Tab 가둠, Esc·닫기·"결과 보기"로 닫고 초점은 여는 단추로.
// 넓어지면 저절로 닫는다(넓은 화면에서는 같은 요소가 왼쪽 칸 또는 필터 띠)

export interface Sheet {
  open(): void;
  close(focus: boolean): void;
  isOpen(): boolean;
}

export function filterSheet(sheet: HTMLElement, toggle: HTMLButtonElement): Sheet {
  const wide = window.matchMedia("(min-width: 60.0625rem)");
  const isOpen = () => sheet.dataset.open === "true";
  /** 시트 바깥: 시트의 조상마다 형제들. 알림 줄(#vp-live)은 남긴다 */
  const outside = () => {
    const out: HTMLElement[] = [];
    for (let el: HTMLElement | null = sheet; el && el !== document.body; el = el.parentElement)
      for (const sib of el.parentElement?.children ?? []) if (sib !== el && !["SCRIPT", "TEMPLATE", "DIALOG"].includes(sib.tagName) && sib.id !== "vp-live") out.push(sib as HTMLElement);
    return out;
  };
  const head = sheet.querySelector<HTMLElement>(".sheet-head h2");
  const label = sheet.getAttribute("aria-label");
  const role0 = sheet.getAttribute("role"); // 닫힌 동안의 역할(보드는 group: 이름 붙은 div가 역할 없이 남지 않게, 8-5)
  function open() {
    sheet.dataset.open = "true";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    if (head?.id) {
      sheet.removeAttribute("aria-label");
      sheet.setAttribute("aria-labelledby", head.id);
    }
    toggle.setAttribute("aria-expanded", "true");
    document.body.classList.add("has-sheet");
    for (const el of outside()) el.inert = true;
    sheet.scrollTop = 0;
    sheet.querySelector<HTMLButtonElement>("[data-sheet-close]")?.focus({ preventScroll: true });
  }
  function close(focus: boolean) {
    if (!isOpen()) return;
    sheet.dataset.open = "false";
    if (role0) sheet.setAttribute("role", role0);
    else sheet.removeAttribute("role");
    sheet.removeAttribute("aria-modal");
    sheet.removeAttribute("aria-labelledby");
    if (label) sheet.setAttribute("aria-label", label);
    toggle.setAttribute("aria-expanded", "false");
    document.body.classList.remove("has-sheet");
    for (const el of outside()) el.inert = false;
    if (focus) toggle.focus({ preventScroll: true });
  }
  sheet.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-sheet-close]")) close(true);
  });
  // Safari는 시트 안 단추·체크 상자를 눌러도 초점을 주지 않아 초점이 body로 빠진다. 그때도 Esc로 닫히게 문서에서 받는다(8-6)
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isOpen() || e.isComposing || e.defaultPrevented || sheet.contains(document.activeElement)) return;
    if (document.querySelector("dialog[open]")) return;
    e.preventDefault();
    close(true);
  });
  sheet.addEventListener("keydown", (e) => {
    if (!isOpen() || e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key !== "Tab") return;
    const items = [...sheet.querySelectorAll<HTMLElement>("input, select, button, a[href]")].filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null);
    const first = items[0];
    const last = items.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  });
  wide.addEventListener("change", (e) => {
    if (e.matches) close(false);
  });
  return { open, close, isOpen };
}
