// 게시물 목록 /posts/ (01 5.3, 02 3.2·4·6·10·12절, 시안 pagePosts). 데이터는 posts.vpe.
// 필터 칸은 한 번 그리고 건수·선택·비활성만 고친다(초점이 그대로 남는다). 결과(사진 판·표 판)와 칩만 다시 그린다.
// 960px 이하: 필터는 전체 화면 시트(role=dialog, 바깥 inert, Tab 순환, Esc·"결과 N건 보기"로 닫고 "필터" 단추로 초점).
import { loadData, withData } from "./data.ts";
import { announce } from "./live.ts";
import {
  FORMAT,
  FORMAT_SHORT,
  TYPE,
  ariaSortOf,
  clearPostFilters,
  coverOf,
  distinctTitles,
  esc,
  matchPost,
  nextPostSort,
  nf,
  parsePostQuery,
  pictureMarkup,
  postChips,
  postCtx,
  postQueryString,
  sortPosts,
  tagCounts,
  unsetChip,
  type PostFacet,
  type PostRow,
  type PostState,
  type PostsData,
} from "../lib/list-logic.ts";
import { ready } from "./unlock.ts";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

const root = document.getElementById("posts-app");
const ic = (n: string) => `<span class="ic i-${n}" aria-hidden="true"></span>`;
const base = (document.body.dataset.base ?? "/").replace(/\/?$/, "/");
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];

if (root) void withData(root, "게시물", () => loadData("posts"), (d) => start(root, d));

function start(root: HTMLElement, data: PostsData) {
  let st: PostState = parsePostQuery(location.search, data);
  const P = data.posts;
  const ctx = postCtx(data);
  const titles = distinctTitles(P);
  const inf = new Map(data.influencers.map((i) => [i.slug, i]));
  const prodShort = new Map(data.products.map((p) => [p.slug, p.short_name]));
  const avoid = new Set(data.avoid_tags);
  const tags = tagCounts(P);
  const topTags = tags.slice(0, 10);
  const restTags = tags.slice(10);
  const infs = [...data.influencers].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const products = [...data.products].sort((a, b) => b.posts.length - a.posts.length || a.full_name.localeCompare(b.full_name));
  const formats = Object.keys(FORMAT).filter((f) => P.some((p) => p.format === f));
  const dates = P.map((p) => p.published_at).sort();
  const count = (skip: PostFacet, fn: (p: PostRow) => boolean) => P.filter((p) => matchPost(p, st, ctx, skip) && fn(p)).length;
  const checks = (name: string, opts: Array<[string, string]>) =>
    opts.map(([v, l]) => `<label class="check"><input type="checkbox" name="${name}" value="${esc(v)}"><span>${esc(l)}</span><span class="n"></span></label>`).join("");
  const avoidMark = (t: string) => (avoid.has(t) ? `<span class="avoid"><span class="sr">, </span>회사 피할 표현</span>` : "");

  root.innerHTML = `<div class="posts-layout">
    <aside class="filters" id="filters" data-open="false" aria-label="필터">
      <form id="filter-form" novalidate>
        <div class="field filter-q"><label class="label" for="f-q">제목·요약에서 찾기</label><input class="input" id="f-q" name="q" type="search" autocomplete="off" spellcheck="false"></div>
        <fieldset><legend>제품</legend><div class="checks">${checks("product", products.map((p) => [p.slug, p.full_name]))}</div></fieldset>
        <fieldset><legend>플랫폼·포맷</legend><div class="checks">${checks("fmt", formats.map((f) => [f, FORMAT[f]]))}</div></fieldset>
        <fieldset><legend>유형</legend><div class="checks">${checks("type", Object.entries(TYPE))}</div></fieldset>
        <fieldset><legend>인플루언서</legend><div class="select-wrap"><label class="sr" for="f-inf">인플루언서</label><select class="select" id="f-inf" name="inf">
          <option value="">전체 ${infs.length}명</option>${infs.map((i) => `<option value="${i.h}">${esc(i.name)}</option>`).join("")}</select>${ic("down")}</div></fieldset>
        <fieldset><legend>태그</legend><div class="tags">${topTags.map(([t]) => `<span class="tag-item"><button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="false">${esc(t)}<span class="n"></span></button>${avoidMark(t)}</span>`).join("")}</div>
          ${restTags.length ? `<div class="select-wrap tag-more"><label class="sr" for="f-tag">다른 태그</label><select class="select" id="f-tag" name="tag"><option value="">다른 태그 ${restTags.length}개</option>${restTags.map(([t]) => `<option value="${esc(t)}">${esc(t)}</option>`).join("")}</select>${ic("down")}</div>` : ""}</fieldset>
        <fieldset><legend>협찬 표기</legend><div class="checks">${[["", "전체"], ["yes", "표기 있음"], ["no", "표기 없음"]].map(([v, l]) => `<label class="check"><input type="radio" name="disc" value="${v}"><span>${l}</span><span class="n"></span></label>`).join("")}</div></fieldset>
        <fieldset><legend>게시일</legend><div class="checks"><label class="check"><input type="radio" name="period" value=""><span>전체 기간</span><span class="n"></span></label>${data.periods.map((pr) => `<label class="check"><input type="radio" name="period" value="${pr.n}"><span>구간 ${pr.n} <span class="muted num">${pr.from}~${pr.to.slice(5)}</span></span><span class="n"></span></label>`).join("")}</div>
          <div class="dates"><div class="field"><label class="label" for="f-from">부터</label><input class="input" type="date" id="f-from" name="from" min="${dates[0]}" max="${dates.at(-1)}"></div>
          <div class="field"><label class="label" for="f-to">까지</label><input class="input" type="date" id="f-to" name="to" min="${dates[0]}" max="${dates.at(-1)}"></div></div></fieldset>
        <div class="filters-end"><button class="tbtn" type="button" data-clear>필터 지우기</button><button class="btn filters-done" type="button" data-filters-done>결과 보기</button></div>
      </form>
    </aside>
    <section class="results" aria-labelledby="h-results"><h2 class="sr" id="h-results">결과</h2>
      <div class="bar">
        <p class="count" id="count" tabindex="-1" aria-live="polite"></p>
        <button class="tool filters-toggle" type="button" aria-expanded="false" aria-controls="filters" data-filters-toggle>${ic("filter")}<span>필터</span></button>
        <div class="field"><label class="label" for="f-sort">정렬</label><div class="select-wrap"><select class="select" id="f-sort">
          <option value="date">게시일 최근 순</option><option value="date-asc">게시일 오래된 순</option><option value="likes">좋아요 많은 순</option><option value="likes-asc">좋아요 적은 순</option></select>${ic("down")}</div></div>
        <div class="seg" role="group" aria-label="보기"><button type="button" data-view="grid" aria-pressed="true">사진</button><button type="button" data-view="table" aria-pressed="false">표</button></div>
      </div>
      <div class="active-filters" id="active" role="group" aria-label="적용한 필터"></div>
      <div id="out"></div>
    </section></div>`;

  const form = $<HTMLFormElement>("#filter-form", root)!;
  const q = $<HTMLInputElement>("#f-q", root)!;
  const from = $<HTMLInputElement>("#f-from", root)!;
  const to = $<HTMLInputElement>("#f-to", root)!;
  form.addEventListener("submit", (e) => e.preventDefault());

  /** 필터 칸의 선택·건수·비활성만 고친다 */
  const syncFilters = () => {
    const field = { product: (p: PostRow, v: string) => p.products.includes(v), fmt: (p: PostRow, v: string) => p.format === v, type: (p: PostRow, v: string) => p.content_type === v } as const;
    for (const g of ["product", "fmt", "type"] as const) {
      for (const input of $$<HTMLInputElement>(`input[name="${g}"]`, form)) {
        const n = count(g, (p) => field[g](p, input.value));
        input.checked = st[g].includes(input.value);
        input.disabled = !n && !input.checked;
        input.closest("label")!.querySelector(".n")!.textContent = nf(n);
      }
    }
    for (const b of $$<HTMLButtonElement>("[data-tag]", form)) {
      const t = b.dataset.tag!;
      const n = count("tag", (p) => p.tags.includes(t));
      b.setAttribute("aria-pressed", String(st.tag === t));
      b.disabled = !n && st.tag !== t;
      b.querySelector(".n")!.textContent = nf(n);
    }
    const tagSel = $<HTMLSelectElement>("#f-tag", form);
    if (tagSel) {
      for (const o of [...tagSel.options].slice(1)) {
        const n = count("tag", (p) => p.tags.includes(o.value));
        o.textContent = `${o.value} (${n})${avoid.has(o.value) ? ", 회사 피할 표현" : ""}`;
        o.disabled = !n && st.tag !== o.value;
      }
      tagSel.value = restTags.some(([t]) => t === st.tag) ? st.tag : "";
    }
    const infSel = $<HTMLSelectElement>("#f-inf", form)!;
    for (const o of [...infSel.options].slice(1)) {
      const n = count("inf", (p) => ctx.infH.get(p.influencer) === o.value);
      o.textContent = `${infs.find((i) => i.h === o.value)!.name} (${n})`;
      o.disabled = !n && st.inf !== o.value;
    }
    infSel.value = st.inf;
    for (const input of $$<HTMLInputElement>('input[name="disc"]', form)) {
      const v = input.value;
      input.checked = st.disc === v;
      input.closest("label")!.querySelector(".n")!.textContent = nf(count("disc", (p) => !v || p.disclosure === (v === "yes")));
    }
    for (const input of $$<HTMLInputElement>('input[name="period"]', form)) {
      if (!input.value) {
        input.checked = !st.from && !st.to;
        input.closest("label")!.querySelector(".n")!.textContent = nf(count("date", () => true));
        continue;
      }
      const pr = data.periods[Number(input.value) - 1];
      const n = count("date", (p) => p.published_at >= pr.from && p.published_at <= pr.to);
      input.checked = st.from === pr.from && st.to === pr.to;
      input.disabled = !n && !input.checked;
      input.closest("label")!.querySelector(".n")!.textContent = nf(n);
    }
    if (document.activeElement !== q) q.value = st.q;
    from.value = st.from;
    to.value = st.to;
  };

  const card = (p: PostRow) => {
    const c = coverOf(p);
    const who = inf.get(p.influencer)?.name ?? p.influencer;
    return `<li class="card"><a class="card-link" href="${base}p/${p.h}/"><span class="frame r45">${c ? pictureMarkup(base, c, "", { sizes: "(min-width: 80rem) 14rem, (min-width: 40rem) 30vw, 45vw", cover: 1.25 }) : ""}</span><h3 class="card-title">${esc(titles.get(p.stem))}</h3></a>
      <div class="card-meta"><p class="who">${esc(who)}</p>
        <dl class="facts"><div class="bare"><dt>게시일</dt><dd>${p.published_at}</dd></div><div class="bare"><dt>형식</dt><dd>${FORMAT_SHORT[p.format] ?? p.format}</dd></div></dl>
        <dl class="facts"><div class="bare"><dt>제품</dt><dd>${esc(p.products.map((s) => prodShort.get(s) ?? s).join(", "))}</dd></div><div><dt>좋아요</dt><dd>${nf(p.metrics.likes)}</dd></div></dl></div></li>`;
  };
  const sortHead = (col: "date" | "likes", label: string, cls = "") =>
    `<th scope="col" class="${cls}" aria-sort="${ariaSortOf(st.sort, col)}"><button class="sortbtn" type="button" data-sort="${col}">${label}${ic("down")}</button></th>`;
  const table = (res: PostRow[]) => `<div class="table-wrap" tabindex="0" role="region" aria-label="게시물 표"><table class="dtable list-table posts-table">
      <caption class="sr">게시물 ${res.length}건</caption>
      <thead><tr><th scope="col" class="thumb hide-s"><span class="sr">사진</span></th>${sortHead("date", "게시일", "num hide-s")}<th scope="col" class="first">제목</th><th scope="col">인플루언서</th><th scope="col">형식</th><th scope="col">제품</th><th scope="col">유형</th>${sortHead("likes", "좋아요", "num")}<th scope="col">협찬 표기</th></tr></thead>
      <tbody>${res
        .map((p) => {
          const c = coverOf(p);
          return `<tr><td class="thumb hide-s"><span class="frame">${c ? pictureMarkup(base, c, "", { sizes: "48px", cover: 1.25 }) : ""}</span></td>
          <td class="num nowrap hide-s">${p.published_at}</td><td class="t first"><a href="${base}p/${p.h}/">${esc(titles.get(p.stem))}</a><span class="row-sub show-s">${p.published_at}</span></td>
          <td>${esc(inf.get(p.influencer)?.name ?? p.influencer)}</td><td class="nowrap">${FORMAT[p.format] ?? p.format}</td>
          <td class="nowrap">${esc(p.products.map((s) => prodShort.get(s) ?? s).join(", "))}</td><td class="nowrap">${TYPE[p.content_type] ?? p.content_type}</td>
          <td class="num">${nf(p.metrics.likes)}</td><td class="nowrap">${p.disclosure == null ? "확인 불가" : p.disclosure ? "있음" : "없음"}</td></tr>`;
        })
        .join("")}</tbody></table></div>
      <p class="status table-note">좋아요는 ${esc(data.basis.latest_collected_at ?? "")}까지 수집한 시점의 값입니다. 포맷이 다르면 나란히 비교하지 않습니다.</p>`;

  let lastCount = -1;
  const draw = (opts: { results?: boolean } = {}) => {
    const res = sortPosts(P.filter((p) => matchPost(p, st, ctx)), st.sort);
    const chips = postChips(st, data);
    const filtered = chips.length > 0;
    const countEl = $("#count", root)!;
    countEl.innerHTML = `${nf(res.length)}건${filtered ? `<span>전체 ${nf(P.length)}건</span>` : ""}`;
    if (sheetOpen() && res.length !== lastCount) announce(`${res.length}건`);
    lastCount = res.length;
    $<HTMLSelectElement>("#f-sort", root)!.value = st.sort;
    for (const b of $$("[data-view]", root)) b.setAttribute("aria-pressed", String(b.dataset.view === st.view));
    $("#active", root)!.innerHTML = chips.map((c) => `<button class="chip" type="button" data-unset="${c.key}" data-v="${esc(c.value)}" aria-label="${esc(c.label)} 필터 해제">${esc(c.label)}${ic("x")}</button>`).join("");
    const tg = $("[data-filters-toggle]", root)!;
    tg.querySelector("span:last-child")!.textContent = filtered ? `필터 ${chips.length}` : "필터";
    tg.setAttribute("aria-label", filtered ? `필터, ${chips.length}개 적용` : "필터");
    $("[data-filters-done]", root)!.textContent = `결과 ${nf(res.length)}건 보기`;
    if (opts.results !== false) {
      const out = $("#out", root)!;
      if (!res.length) out.innerHTML = `<div class="empty"><p>조건에 맞는 게시물이 없습니다.</p><button class="tbtn" type="button" data-clear>필터 지우기</button></div>`;
      else if (st.view === "table") out.innerHTML = table(res);
      else out.innerHTML = `<ul class="post-grid">${res.map(card).join("")}</ul>`;
    }
    syncFilters();
    const qs = postQueryString(st);
    history.replaceState(history.state, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`);
  };

  const set = (next: PostState, focus?: () => Element | null | undefined) => {
    st = next;
    draw();
    (focus?.() as HTMLElement | null | undefined)?.focus({ preventScroll: true });
  };

  root.addEventListener("change", (e) => {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    const next: PostState = { ...st, product: [...st.product], fmt: [...st.fmt], type: [...st.type] };
    if (t.name === "product" || t.name === "fmt" || t.name === "type") next[t.name] = $$<HTMLInputElement>(`input[name="${t.name}"]:checked`, form).map((x) => x.value);
    else if (t.name === "disc") next.disc = t.value as PostState["disc"];
    else if (t.name === "period") {
      const pr = t.value ? data.periods[Number(t.value) - 1] : null;
      next.from = pr?.from ?? "";
      next.to = pr?.to ?? "";
    } else if (t.id === "f-inf") next.inf = t.value;
    else if (t.id === "f-tag") next.tag = t.value;
    else if (t.id === "f-from") next.from = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : "";
    else if (t.id === "f-to") next.to = /^\d{4}-\d{2}-\d{2}$/.test(t.value) ? t.value : "";
    else if (t.id === "f-sort") next.sort = t.value as PostState["sort"];
    else return;
    set(next, () => t);
  });
  let qt = 0;
  q.addEventListener("input", () => {
    clearTimeout(qt);
    qt = window.setTimeout(() => {
      const v = q.value.normalize("NFC").trim();
      if (v !== st.q) set({ ...st, q: v });
    }, 200);
  });
  root.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b || !root.contains(b)) return;
    if (b.dataset.view) set({ ...st, view: b.dataset.view as PostState["view"] }, () => $(`[data-view="${b.dataset.view}"]`, root));
    else if (b.dataset.tag != null) {
      const t = b.dataset.tag;
      set({ ...st, tag: st.tag === t ? "" : t }, () => $(`[data-tag="${CSS.escape(t)}"]`, root));
    } else if (b.dataset.sort) {
      const col = b.dataset.sort as "date" | "likes";
      set({ ...st, sort: nextPostSort(st.sort, col) }, () => $(`[data-sort="${col}"]`, root));
      announce(`${col === "date" ? "게시일" : "좋아요"} ${st.sort.endsWith("-asc") ? "오름차순" : "내림차순"}으로 정렬했습니다`);
    } else if (b.dataset.unset) {
      const at = $$("#active .chip", root).indexOf(b);
      set(unsetChip(st, { key: b.dataset.unset as never, value: b.dataset.v ?? "" }), () => $$("#active .chip", root)[at] ?? $$("#active .chip", root).at(-1) ?? $("#count", root));
    } else if (b.hasAttribute("data-clear")) {
      const inSheet = !!b.closest("#filters");
      set(clearPostFilters(st), () => (inSheet ? b : $("#count", root)));
    } else if (b.hasAttribute("data-filters-done")) closeSheet(true);
    else if (b.hasAttribute("data-filters-toggle")) openSheet();
  });

  // ---- 960px 이하 필터 시트 ----
  const sheet = $("#filters", root)!;
  const toggle = $<HTMLButtonElement>("[data-filters-toggle]", root)!;
  const wide = window.matchMedia("(min-width: 60.0625rem)");
  function sheetOpen() {
    return sheet.dataset.open === "true";
  }
  /** 시트 바깥: 시트의 조상마다 형제들. 알림 줄(#vp-live)은 남긴다 */
  const outside = () => {
    const out: HTMLElement[] = [];
    for (let el: HTMLElement | null = sheet; el && el !== document.body; el = el.parentElement)
      for (const sib of el.parentElement?.children ?? []) if (sib !== el && !["SCRIPT", "TEMPLATE", "DIALOG"].includes(sib.tagName) && sib.id !== "vp-live") out.push(sib as HTMLElement);
    return out;
  };
  function openSheet() {
    sheet.dataset.open = "true";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    toggle.setAttribute("aria-expanded", "true");
    document.body.classList.add("has-sheet");
    for (const el of outside()) el.inert = true;
    sheet.scrollTop = 0;
    q.focus({ preventScroll: true });
  }
  function closeSheet(focus: boolean) {
    if (!sheetOpen()) return;
    sheet.dataset.open = "false";
    sheet.removeAttribute("role");
    sheet.removeAttribute("aria-modal");
    toggle.setAttribute("aria-expanded", "false");
    document.body.classList.remove("has-sheet");
    for (const el of outside()) el.inert = false;
    if (focus) toggle.focus({ preventScroll: true });
  }
  sheet.addEventListener("keydown", (e) => {
    if (!sheetOpen() || e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeSheet(true);
      return;
    }
    if (e.key !== "Tab") return;
    const items = $$<HTMLElement>("input, select, button, a[href]", sheet).filter((el) => !(el as HTMLButtonElement).disabled && el.offsetParent !== null);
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
    if (e.matches) closeSheet(false);
  });

  draw();
}
