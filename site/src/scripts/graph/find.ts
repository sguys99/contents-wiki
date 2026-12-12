// 그래프 찾기 칸 (04 8절, 02 3.2). 막대의 콤보 상자, 결과 8개(listbox), ↓↑·Enter. `/`는 공통부가 이 칸으로 보낸다.
// ⌘K는 전역 검색 대화상자(7-10)를 연다(02 3.1). 고르면 그 노드를 고르고 화면에 들어오게 민다. 태그는 주제 모드로.
import { findFields, findNodes, type FindHit } from "../../lib/graph/find.ts";
import type { GraphModel } from "../../lib/graph/model.ts";
import type { PostsData } from "../../lib/list-logic.ts";
import { esc } from "../../lib/list-logic.ts";

export function bindFind(m: GraphModel, o: { getExtra(): PostsData | null; choose(id: string): void }) {
  const input = document.getElementById("gfind") as HTMLInputElement;
  const listEl = document.getElementById("gfind-list") as HTMLUListElement;
  let fields = findFields(m);
  let hits: FindHit[] = [];
  let active = -1;

  const refresh = () => {
    const p = o.getExtra();
    if (!p) return;
    const extra = new Map<string, string[]>();
    for (const i of p.influencers) extra.set(i.h, [i.handles.blog ?? "", i.handles.insta ?? "", i.slug]);
    for (const r of p.posts) extra.set(r.h, [r.title ?? "", r.dish ?? ""]);
    fields = findFields(m, extra);
    if (!listEl.hidden) run();
  };

  const open = (on: boolean) => {
    listEl.hidden = !on;
    input.setAttribute("aria-expanded", String(on));
    if (!on) {
      active = -1;
      input.removeAttribute("aria-activedescendant");
    }
  };

  const paint = () => {
    for (const [i, li] of [...listEl.children].entries()) li.setAttribute("aria-selected", String(i === active));
    if (active >= 0) {
      input.setAttribute("aria-activedescendant", `gfind-o${active}`);
      listEl.children[active]?.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  };

  function run() {
    const q = input.value;
    hits = findNodes(m, q, fields);
    active = hits.length ? 0 : -1;
    if (!q.trim()) {
      open(false);
      listEl.replaceChildren();
      return;
    }
    listEl.innerHTML = hits.length
      ? hits
          .map(
            (h, i) =>
              `<li id="gfind-o${i}" role="option" aria-selected="false" data-id="${esc(h.node.id)}"><span class="gfind__n">${esc(h.node.name)}${h.via ? `<span class="gfind__via">${esc(h.via)}</span>` : ""}</span><span class="gfind__k">${h.kind}</span></li>`,
          )
          .join("")
      : `<li class="gfind__empty" role="option" aria-disabled="true" aria-selected="false">"${esc(q.trim())}"에 맞는 항목이 없습니다.</li>`;
    open(true);
    paint();
  }

  const choose = (i: number) => {
    const h = hits[i];
    if (!h) return;
    open(false);
    input.blur();
    o.choose(h.node.id);
  };

  input.addEventListener("input", run);
  input.addEventListener("focus", () => input.value.trim() && run());
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (listEl.hidden) run();
      if (!hits.length) return;
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
      paint();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0) choose(active);
    }
  });
  listEl.addEventListener("mousedown", (e) => e.preventDefault());
  listEl.addEventListener("click", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLLIElement>("li[data-id]");
    if (li) choose([...listEl.children].indexOf(li));
  });
  input.addEventListener("blur", () => window.setTimeout(() => open(false), 120));

  return {
    focus: () => {
      input.focus();
      input.select();
    },
    /** 결과 목록이 열려 있으면 닫고 true(Esc 순서 1) */
    close: () => {
      if (listEl.hidden) return false;
      open(false);
      return true;
    },
    refresh,
  };
}
