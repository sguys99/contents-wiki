// 그래프 페이지 공통부 (04 6~11·17절). graph.vpe → 모형 → 상태(주소) → 보기 하나 + 상세 패널 + 목록 판 + 찾기.
// 보기 코드는 탭을 누를 때 동적 import()로 받는다(13절: 첫 로딩 = 공통 + 고른 보기 하나).
// 시험 훅: window.__vpGraph(상태 읽기, settle, 고르기). 시안의 ?still·?freeze 대신 쓴다(8절).
import { loadData, withData } from "../data.ts";
import { buildModel, familyName, firstNode } from "../../lib/graph/model.ts";
import { DEFAULT_STATE, VIEWS, VIEW_NAME, initialView, parseHash, stateHash, type GraphState, type ViewName } from "../../lib/graph/url.ts";
import type { GraphData } from "../../lib/graph/types.ts";
import type { PostsData } from "../../lib/list-logic.ts";
import type { Insets, Motion, MountView, ViewContext, ViewHandle } from "./view-api.ts";
import { renderPanel } from "./panel.ts";
import { renderList } from "./listview.ts";
import { bindFind } from "./find.ts";
import { ready } from "../unlock.ts";
import mapCss from "../../styles/graph-map.css?url";
import toolCss from "../../styles/graph-tool.css?url";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

// 지도·도구 CSS는 그 보기를 열 때 받는다(8-7: 보기 모듈에서 import하면 Astro가 페이지에 처음부터 걸어 첫 로딩 CSS가 27KB로 예산 25KB를 넘었다).
// 첫 보기 별자리 CSS는 sky.ts가 그대로 import한다. 스타일시트가 붙은 뒤 그려야 맨 글자가 한 번 보이지 않는다
const sheet = (href: string) =>
  new Promise<void>((res) => {
    const had = document.head.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${href}"]`);
    if (had) return void (had.sheet ? res() : had.addEventListener("load", () => res(), { once: true }));
    const l = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
    l.addEventListener("load", () => res(), { once: true });
    // 못 받아도 보기는 연다(모양만 빠짐). 보기 JS를 못 받은 경우는 아래 실패 상자가 맡는다
    l.addEventListener("error", () => res(), { once: true });
    document.head.append(l);
  });
const withSheet = <T>(mod: Promise<T>, href: string) => Promise.all([mod, sheet(href)]).then(([m]) => m);
const LOADERS: Record<ViewName, () => Promise<{ mount: MountView }>> = {
  sky: () => import("./views/sky.ts"),
  map: () => withSheet(import("./views/map.ts"), mapCss),
  tool: () => withSheet(import("./views/tool.ts"), toolCss),
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const app = $("gapp");
const view$ = $("gview");
const stage = $("gstage");
const well = $("gwell");
const panel = $("gpanel");
const list = $("glist");
const slot = $("gslot");
const listBtn = $<HTMLButtonElement>("glist-toggle");
const motionBtn = $<HTMLButtonElement>("gmotion");
const base = (document.body.dataset.base ?? "/").replace(/\/?$/, "/");
const live = (t: string) => {
  const el = document.getElementById("vp-live");
  if (!el) return;
  el.textContent = "";
  window.setTimeout(() => (el.textContent = t), 30);
};
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 저장소를 못 쓰면 이 탭에서만 */
    }
  },
};
const session = {
  has: (k: string) => {
    try {
      return sessionStorage.getItem(k) === "1";
    } catch {
      return true;
    }
  },
  set: (k: string) => {
    try {
      sessionStorage.setItem(k, "1");
    } catch {
      /* 없음 */
    }
  },
};
const narrow = () => matchMedia("(max-width: 45rem)").matches;
const reducedQ = matchMedia("(prefers-reduced-motion: reduce)");

if (app) void withData(view$, "그래프", () => loadData("graph"), (d) => start(d));

function start(data: GraphData) {
  const m = buildModel(data);
  const known = { hasNode: (id: string) => m.node.has(id), periods: data.periods.map((p) => p.n) };
  let posts: PostsData | null = null;
  const postsReady = loadData("posts")
    .then((p) => {
      posts = p;
      if (state.panel) drawPanel();
      return p;
    })
    .catch(() => null);

  // ---------- 상태
  const fromHash = parseHash(location.hash, known);
  let state: GraphState = normalize({ ...DEFAULT_STATE, ...fromHash, view: initialView(fromHash.view, store.get("vp-graph-view")) }, null);
  if (state.node) state.panel = true;
  let handle: ViewHandle | null = null;
  let mounting: ViewName | null = null;
  const motionCbs = new Set<(mo: Motion) => void>();
  let lastFocus: string | null = null;
  /** 사용자가 노드를 고른 직후 한 번: 패널을 그리면 제목으로 초점(02 4절) */
  let focusPanel = false;

  /** 상태 규칙(04 6.2): 게시물 있는 제품을 고르면 제품 모드, 태그면 주제 모드. 갈래 밖 노드를 고르면 제품 모드에서 나온다 */
  function normalize(s: GraphState, prev: GraphState | null): GraphState {
    const n = s.node ? m.node.get(s.node) : null;
    if (s.node && !n) s.node = null;
    if (n?.kind === "tag") {
      s.topic = true;
      s.focus = null;
    } else if (n?.kind === "product" && n.count > 0 && n.family && (!prev || prev.node !== s.node || prev.focus !== s.focus || s.focus == null)) {
      if (!prev || prev.node !== s.node) s.focus = n.family;
      if (s.focus) s.topic = false;
    } else if (n && s.focus) {
      const fams = n.kind === "post" ? [n.family] : n.kind === "influencer" ? n.families : null;
      if (fams && !fams.includes(s.focus)) s.focus = null;
    }
    if (s.topic && s.focus) {
      if (prev && !prev.topic) s.focus = null;
      else s.topic = false;
    }
    if (s.topic && n && n.kind !== "tag" && prev && !prev.topic) s.node = null;
    if (!s.topic && n?.kind === "tag") s.node = null;
    return s;
  }

  function setState(patch: Partial<GraphState>, opts: { announce?: boolean } = {}) {
    const prev = state;
    const next = normalize({ ...state, ...patch }, prev);
    if (patch.node !== undefined && patch.panel === undefined) next.panel = !!next.node;
    if (!next.node) next.panel = false;
    state = next;
    writeHash();
    syncChrome(prev);
    if (next.view !== prev.view) {
      void mountView(next.view, prev);
      return;
    }
    handle?.update(state, prev);
    if (opts.announce !== false) announceChange(prev);
  }

  function writeHash() {
    const h = stateHash(state);
    const url = `${location.pathname}${location.search}${h}`;
    if (url !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, "", url);
  }

  function announceChange(prev: GraphState) {
    const n = state.node ? m.node.get(state.node) : null;
    if (state.focus && state.focus !== prev.focus) {
      const fam = m.family.get(state.focus)!;
      live(`${VIEW_NAME[state.view]} 보기, ${familyName(m, state.focus)} 게시물 ${fam.posts.length}건을 게시일 순으로 펼침`);
    } else if (!state.focus && prev.focus) live(`${VIEW_NAME[state.view]} 보기, 전체`);
    else if (state.topic !== prev.topic) live(state.topic ? `주제 모드, 태그 ${m.tags.length}개` : "제품 모드");
    else if (n && state.node !== prev.node) live(`선택: ${n.name}`);
    else if (!n && prev.node) live("선택 해제");
  }

  // ---------- 막대·패널·목록 맞추기
  function syncChrome(prev: GraphState | null) {
    app.dataset.view = state.view;
    app.dataset.mode = state.topic ? "topic" : "product";
    app.toggleAttribute("data-focus", !!state.focus);
    for (const t of app.querySelectorAll<HTMLButtonElement>('[role="tab"]')) {
      const on = t.dataset.view === state.view;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) well.setAttribute("aria-labelledby", t.id);
    }
    for (const b of app.querySelectorAll<HTMLButtonElement>(".gseg [data-mode]")) b.setAttribute("aria-pressed", String((b.dataset.mode === "topic") === state.topic));
    listBtn.setAttribute("aria-pressed", String(state.list));
    listBtn.textContent = state.list ? "그래프로 보기" : "목록으로 보기";
    stage.hidden = state.list;
    list.hidden = !state.list;
    // 별자리는 테마와 관계없이 어두운 방. 목록 판은 "불을 켠" 사이트 색(04 9절)
    well.classList.toggle("is-room", state.view === "sky" && !state.list);
    if (state.list) drawList();
    if (!prev || prev.panel !== state.panel || prev.node !== state.node || prev.view !== state.view || prev.focus !== state.focus) drawPanel();
    if (prev && prev.list && !state.list) requestAnimationFrame(() => handle?.resize());
  }

  function drawPanel() {
    const n = state.node && state.panel ? m.node.get(state.node) : null;
    if (!n) focusPanel = false;
    const was = !panel.hidden;
    if (!n) {
      panel.hidden = true;
      panel.replaceChildren();
      document.body.classList.remove("has-gsheet");
      if (was) handle?.resize();
      return;
    }
    const room = state.view === "sky" && !state.list;
    panel.classList.toggle("is-room", room);
    if (room) panel.setAttribute("data-theme", "dark");
    else panel.removeAttribute("data-theme");
    panel.innerHTML = renderPanel(m, n, { state, posts, base, narrow: narrow() });
    panel.hidden = false;
    panel.scrollTop = 0;
    // 노드·연결 목록·목록 판에서 고르면 처음 초점은 패널 제목(02 4절, 8-5). 주소로 열 때와 찾기로 고를 때는 옮기지 않는다
    if (focusPanel) panel.querySelector<HTMLElement>("#panel-title")?.focus({ preventScroll: true });
    focusPanel = false;
    document.body.classList.toggle("has-gsheet", narrow());
    if (!was) handle?.resize();
  }

  let listSort: Record<string, { key: string; dir: "asc" | "desc" } | null> = {};
  function drawList() {
    renderList(list, m, state, {
      sort: listSort,
      onSort: (table, s) => {
        listSort = { ...listSort, [table]: s };
        drawList();
        list.querySelector<HTMLButtonElement>(`[data-sort-table="${table}"][data-sort="${s.key}"]`)?.focus();
      },
      select: (id) => {
        focusPanel = !!id;
        setState({ node: id || null });
        // "모든 태그"로 고름을 풀면 다시 그린 표의 첫 머리로(초점이 body로 빠지지 않게, 8-5)
        if (!id) list.querySelector<HTMLElement>("[data-sort], [data-sel]")?.focus({ preventScroll: true });
      },
    });
  }

  // ---------- 보기 올리기
  function motionNow(view: ViewName): Motion {
    const reduced = reducedQ.matches;
    return { reduced, still: reduced || store.get("vp-graph-still") === "1", firstEnter: !reduced && !session.has(`vp-graph-enter-${view}`) };
  }

  function ctxFor(view: ViewName): ViewContext {
    return {
      name: view,
      stage: view$,
      barSlot: slot,
      model: m,
      get motion() {
        return motionNow(view);
      },
      base,
      media: (id, variant) => `${base}m/${id}-${variant}`,
      getState: () => state,
      select: (id) => {
        focusPanel = !!id;
        setState({ node: id });
      },
      setState: (patch) => setState(patch),
      announce: live,
      insets: (): Insets => {
        if (panel.hidden) return { left: 0, right: 0, top: 0, bottom: 0 };
        const s = stage.getBoundingClientRect();
        const p = panel.getBoundingClientRect();
        if (narrow()) return { left: 0, right: 0, top: 0, bottom: Math.max(0, s.bottom - p.top) };
        return { left: 0, right: Math.max(0, s.right - p.left + 8), top: 0, bottom: 0 };
      },
      onMotion: (cb) => motionCbs.add(cb),
    };
  }

  async function mountView(view: ViewName, prev: GraphState | null) {
    mounting = view;
    handle?.destroy();
    handle = null;
    motionCbs.clear();
    view$.replaceChildren();
    slot.replaceChildren();
    slot.hidden = true;
    view$.setAttribute("aria-busy", "true");
    store.set("vp-graph-view", view);
    let mod: { mount: MountView };
    try {
      mod = await LOADERS[view]();
    } catch (e) {
      console.warn(e);
      if (mounting !== view) return;
      view$.removeAttribute("aria-busy");
      (window as unknown as { vpStates?: { failBox: (el: Element, what: string) => void } }).vpStates?.failBox(view$, "그래프 보기");
      return;
    }
    if (mounting !== view) return;
    view$.removeAttribute("aria-busy");
    handle = mod.mount(ctxFor(view));
    session.set(`vp-graph-enter-${view}`);
    slot.hidden = !slot.childElementCount;
    if (prev) {
      const n = state.node ? m.node.get(state.node) : null;
      live(`${VIEW_NAME[view]} 보기${state.focus ? `, ${familyName(m, state.focus)}` : ""}${n ? `, 선택: ${n.name}` : ""}`);
    }
  }

  // ---------- 막대
  for (const t of app.querySelectorAll<HTMLButtonElement>('[role="tab"]')) {
    t.addEventListener("click", () => setState({ view: t.dataset.view as ViewName }));
    t.addEventListener("keydown", (e) => {
      const i = VIEWS.indexOf(t.dataset.view as ViewName);
      const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? VIEWS.length - 1 : null;
      if (j == null) return;
      e.preventDefault();
      const v = VIEWS[(j + VIEWS.length) % VIEWS.length];
      app.querySelector<HTMLButtonElement>(`[role="tab"][data-view="${v}"]`)?.focus();
      setState({ view: v });
    });
  }
  for (const b of app.querySelectorAll<HTMLButtonElement>(".gseg [data-mode]"))
    b.addEventListener("click", () => {
      const topic = b.dataset.mode === "topic";
      if (topic === state.topic) return;
      setState(topic ? { topic: true, focus: null, node: state.node && m.node.get(state.node)?.kind === "product" ? null : state.node } : { topic: false, node: state.node?.startsWith("tag:") ? null : state.node });
    });
  listBtn.addEventListener("click", () => setState({ list: !state.list }));

  // ---------- 판 단추
  const syncMotionBtn = () => {
    const mo = motionNow(state.view);
    motionBtn.setAttribute("aria-pressed", String(mo.still));
    motionBtn.textContent = mo.still ? "움직임 켜기" : "움직임 멈추기";
    motionBtn.disabled = mo.reduced;
    motionBtn.title = mo.reduced ? "기기의 동작 줄이기 설정을 따릅니다" : "";
  };
  syncMotionBtn();
  motionBtn.addEventListener("click", () => {
    store.set("vp-graph-still", motionNow(state.view).still ? "0" : "1");
    syncMotionBtn();
    const mo = motionNow(state.view);
    motionCbs.forEach((cb) => cb(mo));
  });
  reducedQ.addEventListener("change", () => {
    syncMotionBtn();
    const mo = motionNow(state.view);
    motionCbs.forEach((cb) => cb(mo));
  });
  for (const b of stage.querySelectorAll<HTMLButtonElement>("[data-zoom]"))
    b.addEventListener("click", () => {
      const z = b.dataset.zoom;
      if (z === "in") handle?.zoom(1.4);
      else if (z === "out") handle?.zoom(1 / 1.4);
      else handle?.fit();
    });
  stage.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select")) return;
    if (e.key === "+" || e.key === "=") handle?.zoom(1.4);
    else if (e.key === "-") handle?.zoom(1 / 1.4);
    else if (e.key === "0" || e.key === "Home") handle?.fit();
    else return;
    e.preventDefault();
  });

  // ---------- 패널 동작
  panel.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-sel], [data-close], [data-out], [data-sheet]");
    if (!t) return;
    if (t.dataset.close != null) {
      closePanel(true);
    } else if (t.dataset.out != null) {
      setState({ focus: null, node: null });
    } else if (t.dataset.sheet != null) {
      panel.classList.toggle("is-tall");
      t.setAttribute("aria-expanded", String(panel.classList.contains("is-tall")));
      handle?.resize();
    } else if (t.dataset.sel) {
      focusPanel = true;
      setState({ node: t.dataset.sel });
    }
  });

  function closePanel(restore: boolean) {
    const id = state.node;
    const n = id ? m.node.get(id) : null;
    // 태그·제품 모드 제품은 고름을 남기고 패널만 닫는다(04 10절 Esc 순서: 패널 → 주제 태그 → 제품 모드)
    // 게시물 없는 제품은 갈래가 없어(focus·family 모두 비어 같다고 나옴) 고름을 남기던 것을 막는다(8-5)
    const keep = n?.kind === "tag" || (n?.kind === "product" && !!state.focus && state.focus === n.family);
    setState(keep ? { panel: false } : { node: null });
    if (restore && id) {
      lastFocus = id;
      handle?.focusNode(id);
    }
  }

  // ---------- 찾기
  const find = bindFind(m, {
    getExtra: () => posts,
    choose: (id) => {
      setState({ node: id, list: false });
      requestAnimationFrame(() => handle?.focusNode(id));
    },
  });
  void postsReady.then(() => find.refresh());

  // ---------- 키(Esc 순서, /)
  document.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const modal = !!document.querySelector("dialog[open]") || document.body.classList.contains("has-menu");
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !modal) {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      find.focus();
      return;
    }
    if (e.key !== "Escape" || modal || e.defaultPrevented) return;
    if (find.close()) {
      e.preventDefault();
      return;
    }
    if (state.panel) {
      e.preventDefault();
      closePanel(true);
    } else if (state.topic && state.node) {
      e.preventDefault();
      const id = state.node;
      setState({ node: null });
      handle?.focusNode(id);
    } else if (state.focus) {
      e.preventDefault();
      const fam = m.family.get(state.focus);
      setState({ focus: null, node: null });
      const back = lastFocus && m.node.has(lastFocus) ? lastFocus : (fam?.products[0] ?? firstNode(m, state.topic));
      if (back) handle?.focusNode(back);
    } else if (state.list) {
      return;
    }
  });

  window.addEventListener("hashchange", () => {
    const h = parseHash(location.hash, known);
    setState({ view: h.view ?? "sky", node: h.node ?? null, topic: !!h.topic, list: !!h.list, fmt: h.fmt ?? [], period: h.period ?? null });
  });

  // 판 크기
  let raf = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!panel.hidden) document.body.classList.toggle("has-gsheet", narrow());
      handle?.resize();
    });
  }).observe(stage);

  // 시험 훅(04 8절): 스크린샷·헤드리스 점검용
  (window as unknown as Record<string, unknown>).__vpGraph = {
    get state() {
      return { ...state };
    },
    get model() {
      return m;
    },
    select: (id: string | null) => setState({ node: id }),
    set: (patch: Partial<GraphState>) => setState(patch),
    settle: () => handle?.settle?.(),
    ready: () => !!handle,
    posts: () => postsReady,
  };

  syncChrome(null);
  void mountView(state.view, null);
  writeHash();
}
