// 상태 화면 (01 6.3). 틀은 Base.astro의 <template>에 있고, 여기서는 <main>이나 영역에 꽂기만 한다.
// 7-12(복호화)와 7-9~7-11(데이터 영역)이 이 함수를 부른다. 문장은 page-text.ts STATE_TEXT와 같다.
import { browserStores, clearKey } from "../lib/keystore.ts";
import { STATE_TEXT } from "../lib/page-text.ts";

const tpl = (id: string) => (document.getElementById(id) as HTMLTemplateElement | null)?.content.firstElementChild?.cloneNode(true) as HTMLElement | null;

function bindReload(el: ParentNode) {
  el.querySelectorAll("[data-state-reload]").forEach((b) => b.addEventListener("click", () => location.reload()));
}

/** 페이지 복호화 실패: <main>을 비우고 "이 페이지를 열 수 없습니다." + 새로 고침, 다시 로그인(돌아올 곳 next, 누르면 저장된 키를 지움) */
export function showDecryptFail() {
  const main = document.getElementById("main");
  const box = tpl("vp-state-decrypt");
  if (!main || !box) return;
  const login = box.querySelector<HTMLAnchorElement>("[data-state-login]");
  if (login) {
    login.href = `${login.getAttribute("href")}?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
    // 키는 자동으로 지우지 않지만(05 6절), "다시 로그인"을 고르면 지운다. 남겨 두면 로그인 화면이 곧바로 이 페이지로 되돌려 보낸다
    login.addEventListener("click", () => clearKey(browserStores()));
  }
  main.removeAttribute("aria-busy");
  main.replaceChildren(box);
  bindReload(box);
  main.focus({ preventScroll: true });
}

/** 불러오는 중: 400ms 안에 끝나면 아무것도 보이지 않는다. 돌려준 함수를 부르면 끝 */
export function showLoading(): () => void {
  const main = document.getElementById("main");
  if (!main) return () => {};
  main.setAttribute("aria-busy", "true");
  let shown: HTMLElement | null = null;
  const t = window.setTimeout(() => {
    shown = tpl("vp-state-loading");
    if (shown) main.prepend(shown);
  }, 400);
  return () => {
    clearTimeout(t);
    shown?.remove();
    main.removeAttribute("aria-busy");
  };
}

/** 데이터 영역 실패(시안 failBox): "{what}을 불러오지 못했습니다." + 다시 불러오기 */
export function failBox(el: Element, what: string) {
  const box = tpl("vp-state-fail");
  if (!box) return;
  box.querySelector("[data-state-what]")!.textContent = STATE_TEXT.dataFail(what);
  el.replaceChildren(box);
  bindReload(box);
}

// 점검과 7-12 연결용 손잡이(콘솔에서 상태 화면을 띄워 볼 수 있다)
(window as unknown as { vpStates: unknown }).vpStates = { showDecryptFail, showLoading, failBox };
