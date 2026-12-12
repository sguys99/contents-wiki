// 소재 보드 /board/ (01 5.14, 02 3.2·3.3·4·6·7·8·10·12절, 시안 pageBoard). 데이터는 board.vpe + posts.vpe.
// - 필터 띠는 한 번 그리고 건수·선택만 고친다. 타일은 120장씩, 화면 끝 1,200px 전에 다음 묶음(단추로도)
// - 담기: localStorage["vp-board-picks"] {v:1, paths, at}. 다른 탭은 storage 이벤트로 따라간다. 저장이 막히면 이 탭에서만
// - 화면 아래 띠: 담은 N장, 목록 보기(펼침, Esc로 접음), 비우기(8초 되돌리기), 목록 복사(마크다운 표, S8)
import { loadData, withData } from "./data.ts";
import { copyText } from "./copy.ts";
import { openViewer } from "./viewer.ts";
import { filterSheet } from "./sheet.ts";
import {
  PICKS_KEY,
  boardQueryString,
  copyListText,
  emptyBoardState,
  esc,
  matchItem,
  nf,
  parseBoardQuery,
  pictureMarkup,
  readPicks,
  whereOf,
  writePicks,
  type BoardData,
  type BoardFacet,
  type BoardItem,
  type BoardState,
  type Orient,
  type PostsData,
} from "../lib/list-logic.ts";
import { ready } from "./unlock.ts";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

const root = document.getElementById("board-app");
const ic = (n: string) => `<span class="ic i-${n}" aria-hidden="true"></span>`;
const base = (document.body.dataset.base ?? "/").replace(/\/?$/, "/");
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];
const CHUNK = 120;
const UNDO_MS = 8000;

if (root) void withData(root, "소재 보드", () => Promise.all([loadData("posts"), loadData("board")]), ([p, b]) => start(root, p, b));

function start(root: HTMLElement, data: PostsData, board: BoardData) {
  let st: BoardState = parseBoardQuery(location.search, data);
  const items = board.items;
  const post = new Map(data.posts.map((p) => [p.stem, p]));
  const infBySlug = new Map(data.influencers.map((i) => [i.slug, i]));
  const infH = new Map(data.influencers.map((i) => [i.slug, i.h]));
  const byPath = new Map(items.map((it) => [it.path, it]));
  const known = new Set(byPath.keys());
  const titleOf = (it: BoardItem) => post.get(it.stem)?.short_title ?? it.stem;
  const infOf = (it: BoardItem) => {
    const p = post.get(it.stem);
    return p ? (infBySlug.get(p.influencer)?.name ?? p.influencer) : "";
  };
  const count = (skip: BoardFacet, fn: (it: BoardItem) => boolean) => items.filter((it) => matchItem(it, post.get(it.stem), st, infH, skip) && fn(it)).length;
  const products = [...data.products].filter((p) => p.posts.length).sort((a, b) => b.posts.length - a.posts.length || a.full_name.localeCompare(b.full_name));
  const infs = [...data.influencers].filter((i) => i.posts.length).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const ORIENT: Array<["" | Orient, string]> = [["", "전체"], ["landscape", "가로"], ["portrait", "세로"], ["square", "정사각"]];

  // ---- 틀 ----
  root.innerHTML = `<div class="board-sheet" id="b-sheet" data-open="false" role="group" aria-label="소재 필터">
    <div class="sheet-head"><h2 id="b-sheet-h">필터</h2><button class="tool" type="button" data-sheet-close aria-label="필터 닫기">${ic("x")}</button></div>
    <form class="board-filters" id="b-form" novalidate aria-label="소재 필터">
      <div class="field"><label class="label" for="b-product">제품</label><div class="select-wrap"><select class="select" id="b-product"><option value=""></option>${products.map((p) => `<option value="${p.slug}"></option>`).join("")}</select>${ic("down")}</div></div>
      <div class="field"><label class="label" for="b-platform">플랫폼</label><div class="select-wrap"><select class="select" id="b-platform"><option value=""></option><option value="blog"></option><option value="insta"></option></select>${ic("down")}</div></div>
      <div class="field b-inf"><label class="label" for="b-inf">인플루언서</label><div class="select-wrap"><select class="select" id="b-inf"><option value="">전체 ${infs.length}명</option>${infs.map((i) => `<option value="${i.h}"></option>`).join("")}</select>${ic("down")}</div></div>
      <fieldset class="b-orient"><legend>방향</legend><div class="seg" role="group" aria-label="방향">${ORIENT.map(([v, l]) => `<button type="button" data-orient="${v}" aria-pressed="false">${l} <span class="num"></span></button>`).join("")}</div></fieldset>
      <fieldset class="b-pick"><legend>골라 보기</legend><div class="checks">
        <label class="check"><input type="checkbox" id="b-notext"><span>글자 없는 컷</span><span class="n"></span></label>
        <label class="check"><input type="checkbox" id="b-rep"><span>위키 대표 이미지</span><span class="n"></span></label></div></fieldset>
      <button class="tbtn b-clear" type="button" data-b-clear>필터 지우기</button>
    </form>
    <div class="filters-end b-end"><button class="tbtn" type="button" data-b-clear>필터 지우기</button><button class="btn filters-done" type="button" data-b-done>결과 보기</button></div></div>
    <div class="board-count"><p id="b-count" tabindex="-1" aria-live="polite"></p>
      <button class="tool filters-toggle" type="button" aria-expanded="false" aria-controls="b-sheet" data-b-toggle>${ic("filter")}<span>필터</span></button></div>
    <ul class="tiles" id="tiles"></ul>
    <div class="more" id="more"></div>
    <div class="more-sentinel" id="more-sentinel" aria-hidden="true"></div>`;
  const form = $<HTMLFormElement>("#b-form", root)!;
  const sheet = filterSheet($("#b-sheet", root)!, $<HTMLButtonElement>("[data-b-toggle]", root)!);
  form.addEventListener("submit", (e) => e.preventDefault());
  const selProduct = $<HTMLSelectElement>("#b-product", root)!;
  const selPlatform = $<HTMLSelectElement>("#b-platform", root)!;
  const selInf = $<HTMLSelectElement>("#b-inf", root)!;
  const cbNotext = $<HTMLInputElement>("#b-notext", root)!;
  const cbRep = $<HTMLInputElement>("#b-rep", root)!;

  const syncFilters = () => {
    const all = count("product", () => true);
    selProduct.options[0].textContent = `전체 (${nf(all)})`;
    for (const o of [...selProduct.options].slice(1)) {
      const p = products.find((x) => x.slug === o.value)!;
      const n = count("product", (it) => post.get(it.stem)!.products.includes(o.value));
      o.textContent = `${p.full_name} (${nf(n)})`;
      o.disabled = !n && st.product !== o.value;
    }
    selProduct.value = st.product;
    const pn = (v: string) => count("platform", (it) => !v || post.get(it.stem)!.platform === v);
    selPlatform.options[0].textContent = `전체 (${nf(pn(""))})`;
    selPlatform.options[1].textContent = `블로그 (${nf(pn("blog"))})`;
    selPlatform.options[2].textContent = `인스타 (${nf(pn("insta"))})`;
    selPlatform.value = st.platform;
    for (const o of [...selInf.options].slice(1)) {
      const i = infs.find((x) => x.h === o.value)!;
      const n = count("inf", (it) => infH.get(post.get(it.stem)!.influencer) === o.value);
      o.textContent = `${i.name} (${nf(n)})`;
      o.disabled = !n && st.inf !== o.value;
    }
    selInf.value = st.inf;
    for (const b of $$<HTMLButtonElement>("[data-orient]", form)) {
      const v = b.dataset.orient as "" | Orient;
      b.setAttribute("aria-pressed", String(st.orient === v));
      b.querySelector(".num")!.textContent = nf(count("orient", (it) => !v || it.o === ({ landscape: "l", portrait: "p", square: "s" } as const)[v]));
    }
    cbNotext.checked = st.notext;
    cbNotext.closest("label")!.querySelector(".n")!.textContent = nf(count("notext", (it) => !it.ocr));
    cbRep.checked = st.rep;
    cbRep.closest("label")!.querySelector(".n")!.textContent = nf(count("rep", (it) => it.rep));
  };

  // ---- 담기 저장 ----
  let storageOk = true;
  const load = () => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(PICKS_KEY);
    } catch {
      storageOk = false;
    }
    const r = readPicks(raw, known);
    if (r.reset) {
      try {
        localStorage.removeItem(PICKS_KEY);
      } catch {
        storageOk = false;
      }
    }
    return r;
  };
  const first = load();
  let picks: string[] = first.paths;
  let note = first.dropped ? `사이트가 갱신되어 ${nf(first.dropped)}장이 목록에서 빠졌습니다.` : "";
  const save = () => {
    if (!storageOk) return;
    try {
      if (picks.length) localStorage.setItem(PICKS_KEY, writePicks(picks, Date.now()));
      else localStorage.removeItem(PICKS_KEY);
    } catch {
      storageOk = false;
    }
  };
  if (first.dropped) save();

  // ---- 타일 ----
  let res: BoardItem[] = [];
  let shown = 0;
  const tile = (it: BoardItem, i: number) => {
    const on = picks.includes(it.path);
    const where = whereOf(it);
    const t = titleOf(it);
    return `<li class="tile${on ? " is-picked" : ""}">
      <button class="open" type="button" data-i="${i}" aria-label="${esc(`${where}, ${t}, 크게 보기`)}"><span class="frame">${pictureMarkup(base, it, "", { sizes: "(min-width: 40rem) 11rem, 50vw" })}</span></button>
      <div class="tile-cap"><span class="l" id="bt${i}-l">${esc(where)}</span><span class="s" id="bt${i}-s">${esc(t)}</span>
        ${/* 이름은 보이는 글자("담기"/"담김")로 시작하고 위치·제목을 잇는다(2.5.3 이름 속 보이는 글자, 8-5). 눌림은 aria-pressed */ ""}
        <button class="pick" type="button" data-pick="${i}" aria-pressed="${on}" aria-labelledby="bt${i}-v bt${i}-l bt${i}-s">${ic("check")}<span id="bt${i}-v">${on ? "담김" : "담기"}</span></button></div></li>`;
  };
  const more = () => {
    const next = res.slice(shown, shown + CHUNK);
    $("#tiles", root)!.insertAdjacentHTML("beforeend", next.map((it, k) => tile(it, shown + k)).join(""));
    shown += next.length;
    const left = res.length - shown;
    $("#more", root)!.innerHTML = left > 0 ? `<button class="btn-line" type="button" data-more>다음 ${nf(Math.min(CHUNK, left))}장 (${nf(shown)} / ${nf(res.length)})</button>` : "";
  };
  const draw = () => {
    res = items.filter((it) => matchItem(it, post.get(it.stem), st, infH));
    shown = 0;
    $("#tiles", root)!.innerHTML = "";
    const filtered = boardQueryString(st) !== "";
    $("#b-count", root)!.innerHTML = `${nf(res.length)}장${filtered ? `<span>전체 ${nf(items.length)}장</span>` : ""}`;
    const nOn = [st.product, st.platform, st.inf, st.orient, st.notext, st.rep].filter(Boolean).length;
    const tg = $("[data-b-toggle]", root)!;
    tg.querySelector("span:last-child")!.textContent = nOn ? `필터 ${nOn}` : "필터";
    tg.setAttribute("aria-label", nOn ? `필터, ${nOn}개 적용` : "필터");
    $("[data-b-done]", root)!.textContent = `결과 ${nf(res.length)}장 보기`;
    syncFilters();
    if (!res.length) $("#more", root)!.innerHTML = `<div class="empty"><p>조건에 맞는 소재가 없습니다.</p><button class="tbtn" type="button" data-b-clear>필터 지우기</button></div>`;
    else more();
    const qs = boardQueryString(st);
    history.replaceState(history.state, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`);
  };
  const set = (next: BoardState, focus?: () => Element | null | undefined) => {
    st = next;
    draw();
    (focus?.() as HTMLElement | null | undefined)?.focus({ preventScroll: true });
  };

  // 화면 끝 1,200px 전에 다음 묶음
  const sentinel = $("#more-sentinel", root)!;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting) && shown < res.length) more();
      },
      { rootMargin: "0px 0px 1200px 0px" },
    ).observe(sentinel);
  }

  // ---- 띠 ----
  const tray = document.createElement("div");
  tray.className = "tray";
  tray.hidden = true;
  tray.setAttribute("role", "region");
  tray.setAttribute("aria-label", "담은 소재");
  tray.innerHTML = `<div class="tray-list" id="tray-list" hidden><div class="wrap"><ul></ul></div></div>
    <div class="wrap tray-in"><p class="n" aria-live="polite"></p><p class="tray-note" hidden></p>
      <button class="tbtn" type="button" data-t-list aria-expanded="false" aria-controls="tray-list">목록 보기</button>
      <button class="tbtn" type="button" data-t-clear>비우기</button>
      <button class="btn" type="button" data-t-copy>${ic("copy")}<span class="lbl">목록 복사</span></button></div>`;
  document.body.append(tray);
  const listBtn = $<HTMLButtonElement>("[data-t-list]", tray)!;
  const trayList = $("#tray-list", tray)!;
  let undo: string[] | null = null;
  let undoTimer = 0;
  const setList = (open: boolean) => {
    trayList.hidden = !open;
    listBtn.setAttribute("aria-expanded", String(open));
    listBtn.textContent = open ? "목록 접기" : "목록 보기";
  };
  const drawTray = () => {
    const n = picks.length;
    tray.hidden = n === 0 && !undo && !note;
    document.body.classList.toggle("has-tray", !tray.hidden);
    $(".n", tray)!.innerHTML = undo && !n ? "목록을 비웠습니다" : `담은 소재 ${nf(n)}장<span>Obsidian에 붙일 표로 복사</span>`;
    const noteEl = $(".tray-note", tray)!;
    noteEl.hidden = !note;
    noteEl.textContent = note;
    $("[data-t-clear]", tray)!.textContent = undo && !n ? "되돌리기" : "비우기";
    $<HTMLButtonElement>("[data-t-clear]", tray)!.hidden = n === 0 && !undo;
    $<HTMLButtonElement>("[data-t-copy]", tray)!.disabled = n === 0;
    listBtn.disabled = n === 0;
    if (n === 0) setList(false);
    $("ul", trayList)!.innerHTML = picks
      .map((p) => byPath.get(p)!)
      .map(
        (it) => `<li><span class="frame">${pictureMarkup(base, it, "", { sizes: "40px" })}</span><div><div>${esc(whereOf(it))}, ${esc(titleOf(it))}, ${esc(infOf(it))}</div><div class="p">${esc(it.path)}</div></div>
        <button class="tbtn" type="button" data-unpick="${esc(it.path)}" aria-label="${esc(`${whereOf(it)}, ${titleOf(it)} 빼기`)}">빼기</button></li>`,
      )
      .join("");
  };
  /** 타일·사진 보기의 담기 표시를 picks에 맞춘다 */
  const syncTiles = () => {
    for (const btn of $$<HTMLButtonElement>("#tiles .pick", root)) {
      const on = picks.includes(res[Number(btn.dataset.pick)].path);
      btn.setAttribute("aria-pressed", String(on));
      btn.querySelector("span:last-child")!.textContent = on ? "담김" : "담기";
      btn.closest(".tile")!.classList.toggle("is-picked", on);
    }
    const vp = document.querySelector<HTMLButtonElement>("dialog[open] [data-v-pick]");
    if (vp) {
      const on = picks.includes(vp.dataset.path ?? "");
      vp.setAttribute("aria-pressed", String(on));
      vp.querySelector("span:last-child")!.textContent = on ? "담김" : "담기";
    }
  };
  const toggle = (path: string) => {
    picks = picks.includes(path) ? picks.filter((x) => x !== path) : [...picks, path];
    undo = null;
    note = "";
    save();
    drawTray();
    syncTiles();
  };

  // ---- 조작 ----
  root.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const next = { ...st };
    if (t === selProduct) next.product = selProduct.value;
    else if (t === selPlatform) next.platform = selPlatform.value as BoardState["platform"];
    else if (t === selInf) next.inf = selInf.value;
    else if (t === cbNotext) next.notext = cbNotext.checked;
    else if (t === cbRep) next.rep = cbRep.checked;
    else return;
    set(next, () => t);
  });
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !root.contains(b)) return;
    if (b.dataset.orient != null) set({ ...st, orient: b.dataset.orient as BoardState["orient"] }, () => $(`[data-orient="${b.dataset.orient}"]`, root));
    else if (b.hasAttribute("data-b-clear")) {
      // 필터 띠·시트 바닥 줄의 지우기는 그 단추에 초점을 남긴다(시트 바닥은 게시물 목록 시트와 같은 꼴, 8-3 N8)
      const inForm = !!b.closest("#b-form, .b-end");
      set(emptyBoardState(), () => (inForm ? b : $("#b-count", root)));
    } else if (b.hasAttribute("data-b-toggle")) sheet.open();
    else if (b.hasAttribute("data-b-done")) sheet.close(true);
    else if (b.hasAttribute("data-more")) {
      const at = shown;
      more();
      $<HTMLButtonElement>(`#tiles > li:nth-child(${at + 1}) .open`, root)?.focus();
    } else if (b.dataset.pick != null) toggle(res[Number(b.dataset.pick)].path);
    else if (b.dataset.i != null) openAt(Number(b.dataset.i));
  });
  const openAt = (index: number) => {
    const list = res;
    openViewer(
      list.map((it) => ({
        label: whereOf(it),
        source: () => {
          const tpl = document.createElement("template");
          tpl.innerHTML = pictureMarkup(base, it, "", { sizes: "(min-width: 60rem) 52rem, 100vw" });
          return tpl.content.firstElementChild;
        },
        path: it.path,
        rows: [
          ["게시물", titleOf(it)],
          ["인플루언서", infOf(it)],
          ["게시일", post.get(it.stem)?.published_at ?? ""],
        ] as Array<[string, string]>,
      })),
      index,
      {
        extra: (i) => {
          const on = picks.includes(list[i].path);
          return `<button class="pick" type="button" data-v-pick data-path="${esc(list[i].path)}" aria-pressed="${on}">${ic("check")}<span>${on ? "담김" : "담기"}</span></button>`;
        },
        onDraw: (dlg, i) => $("[data-v-pick]", dlg)?.addEventListener("click", () => toggle(list[i].path)),
      },
    );
  };

  tray.addEventListener("click", (e) => {
    const t = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!t) return;
    if (t.hasAttribute("data-t-copy")) {
      void copyText(
        copyListText(
          picks.map((p) => byPath.get(p)!),
          post,
          infBySlug,
          data.basis.built_at,
        ),
        t,
      );
    } else if (t.hasAttribute("data-t-list")) setList(trayList.hidden !== false);
    else if (t.hasAttribute("data-t-clear")) {
      clearTimeout(undoTimer);
      if (undo && !picks.length) {
        picks = undo;
        undo = null;
        save();
        drawTray();
        syncTiles();
        $<HTMLButtonElement>("[data-t-clear]", tray)!.focus();
        return;
      }
      undo = picks;
      picks = [];
      note = "";
      save();
      drawTray();
      syncTiles();
      $<HTMLButtonElement>("[data-t-clear]", tray)!.focus();
      undoTimer = window.setTimeout(() => {
        if (!undo) return;
        const hadFocus = tray.contains(document.activeElement);
        undo = null;
        drawTray();
        if (hadFocus) $<HTMLButtonElement>("#tiles .pick", root)?.focus();
      }, UNDO_MS);
    } else if (t.dataset.unpick) {
      // 빼기 뒤 초점: 같은 자리 다음 "빼기" → "목록 보기" → 목록이 비면 첫 담기 단추(02 3.2)
      const at = $$("[data-unpick]", tray).indexOf(t);
      toggle(t.dataset.unpick);
      const rest = $$<HTMLButtonElement>("[data-unpick]", tray);
      (rest[at] ?? (picks.length ? listBtn : $<HTMLButtonElement>("#tiles .pick", root)))?.focus();
    }
  });

  // Esc 4순위: 담은 목록 펼침을 접고 "목록 보기"로(02 3.3). 모달·시트·메뉴·테마 팝오버가 먼저
  document.addEventListener("keydown", (e) => {
    // 머리글(chrome.ts)이 메뉴·테마 팝오버를 먼저 닫으며 preventDefault한 키는 받지 않는다(같은 키로 두 층이 닫히던 것, 8-5)
    if (e.key !== "Escape" || e.isComposing || e.defaultPrevented || trayList.hidden) return;
    if (document.querySelector("dialog[open]") || document.body.classList.contains("has-menu") || document.body.classList.contains("has-sheet")) return;
    e.preventDefault();
    setList(false);
    listBtn.focus();
  });

  // 다른 탭에서 담거나 뺀 것
  window.addEventListener("storage", (e) => {
    if (e.key !== PICKS_KEY && e.key !== null) return;
    const r = load();
    picks = r.paths;
    undo = null;
    drawTray();
    syncTiles();
  });

  draw();
  drawTray();
}
