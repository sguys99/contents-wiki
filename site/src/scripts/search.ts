// 검색 대화상자 자리 (01 6.1, 02 3·4절). 7-10에서 이 파일을 실제 검색(search.vpe, 2-gram 색인)으로 바꾼다.
// 지금은 대화상자 틀과 여닫기·초점 복귀만 있고, 결과 대신 준비 중 문장을 보인다.
let dlg: HTMLDialogElement | null = null;
let returnTo: HTMLElement | null = null;

function build(): HTMLDialogElement {
  const d = document.createElement("dialog");
  d.className = "search";
  d.setAttribute("aria-label", "검색");
  d.innerHTML = `<div class="search-top"><span class="ic i-search" aria-hidden="true"></span><label class="sr" for="q-global">검색어</label>
    <input class="input" id="q-global" type="search" autocomplete="off" placeholder="게시물, 인플루언서, 제품, stem" aria-describedby="q-hint">
    <button class="tool" type="button" data-close aria-label="검색 닫기"><span class="ic i-x" aria-hidden="true"></span></button></div>
    <div class="search-body"><p class="hint" id="q-hint">검색은 아직 준비 중입니다. 메뉴의 목록에서 찾아 주세요.</p></div>`;
  document.body.append(d);
  d.querySelector("[data-close]")!.addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => {
    if (e.target === d) d.close();
  });
  d.addEventListener("keydown", (e) => {
    // type="search"는 첫 Esc에 글자만 지운다. 한 번에 닫는다(02 3.3)
    if (e.key === "Escape" && !e.isComposing) {
      e.preventDefault();
      d.close();
    }
  });
  d.addEventListener("close", () => {
    const t = returnTo;
    returnTo = null;
    if (t && t.isConnected) t.focus({ preventScroll: true });
  });
  return d;
}

/** 연 요소(또는 단축키를 누를 때 초점이 있던 요소)로 닫은 뒤 초점을 돌린다 */
export function openSearch(opener: HTMLElement | null) {
  dlg ??= build();
  if (dlg.open) return;
  returnTo = opener;
  dlg.showModal();
  const input = dlg.querySelector<HTMLInputElement>("input")!;
  input.focus();
  input.select();
}
