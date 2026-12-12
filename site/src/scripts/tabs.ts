// 초안 탭 (01 5.13, 02 4절 탭 규칙). 넓은 화면: 본문은 늘 보이고 옆 칸에서 "캡션" / "출처"를 고른다.
// 960px 이하: 한 열에 "초안" / "캡션" / "출처" 셋. 화살표·Home·End로 옮기면 바로 바뀐다(자동 활성)
import { ready } from "./unlock.ts";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

const root = document.querySelector<HTMLElement>("[data-tabs]");
if (root) {
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panels = [...root.querySelectorAll<HTMLElement>("[data-panel]")];
  const draft = panels.find((p) => p.dataset.panel === "draft")!;
  const mq = window.matchMedia("(max-width: 60rem)");
  const firstSide = tabs.find((t) => t.dataset.tab !== "draft")?.dataset.tab ?? "draft";
  let sel = mq.matches ? "draft" : firstSide;
  let side = firstSide;
  const visible = () => tabs.filter((t) => mq.matches || t.dataset.tab !== "draft");
  const apply = (focus = false) => {
    const narrow = mq.matches;
    if (!narrow && sel === "draft") sel = side;
    for (const t of tabs) {
      const on = t.dataset.tab === sel;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    }
    for (const p of panels) p.hidden = p === draft ? narrow && sel !== "draft" : p.dataset.panel !== sel;
    // 넓은 화면에서 본문은 탭 패널이 아니다(탭이 숨는다)
    if (narrow) {
      draft.setAttribute("role", "tabpanel");
      draft.setAttribute("aria-labelledby", "tab-draft");
    } else {
      draft.removeAttribute("role");
      draft.removeAttribute("aria-labelledby");
    }
  };
  const pick = (key: string, focus = false) => {
    sel = key;
    if (key !== "draft") side = key;
    apply(focus);
  };
  root.addEventListener("click", (e) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[role="tab"]');
    if (t) pick(t.dataset.tab!);
  });
  root.addEventListener("keydown", (e) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('[role="tab"]');
    if (!t || e.isComposing) return;
    const vs = visible();
    const i = vs.indexOf(t);
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % vs.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + vs.length) % vs.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = vs.length - 1;
    if (n < 0) return;
    e.preventDefault();
    pick(vs[n].dataset.tab!, true);
  });
  mq.addEventListener("change", () => {
    if (mq.matches) sel = "draft";
    apply();
  });
  apply();
}
