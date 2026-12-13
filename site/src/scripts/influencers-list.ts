// 인플루언서 목록 /influencers/ (01 5.5, 02 6.2·10·12절). 데이터는 posts.vpe.
// 찾기 칸(200ms), 제품 선택(그 제품 게시물만 세고, 없는 사람은 뺌), 열 머리 정렬(aria-sort). 상태는 주소 쿼리 product q sort.
import { loadData, withData } from "./data.ts";
import { announce } from "./live.ts";
import {
  INF_FORMATS,
  ariaSortOf,
  esc,
  infQueryString,
  influencerRows,
  matchInf,
  nextInfSort,
  nf,
  parseInfQuery,
  sortInfluencers,
  type InfRow,
  type InfSortKey,
  type InfState,
  type PostsData,
} from "../lib/list-logic.ts";
import { ready } from "./unlock.ts";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

const root = document.getElementById("influencers-app");
const ic = (n: string) => `<span class="ic i-${n}" aria-hidden="true"></span>`;
const base = (document.body.dataset.base ?? "/").replace(/\/?$/, "/");
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);

if (root) void withData(root, "인플루언서", () => loadData("posts"), (d) => start(root, d));

const COLS: Array<[InfSortKey, string]> = [["blog", "블로그"], ["carousel", "캐러셀"], ["reel", "릴스"]];
const SORT_LABEL: Record<InfSortKey, string> = { name: "이름", posts: "게시물", blog: "블로그 평균 좋아요", carousel: "캐러셀 평균 좋아요", reel: "릴스 평균 좋아요", recent: "최근 게시일" };

function start(root: HTMLElement, data: PostsData) {
  let st: InfState = parseInfQuery(location.search, data);
  const total = data.influencers.length;
  const products = [...data.products].sort((a, b) => b.posts.length - a.posts.length || a.full_name.localeCompare(b.full_name));

  root.innerHTML = `<div class="ltools" role="search" aria-label="인플루언서 찾기">
      <div class="field"><label class="label" for="i-q">이름·핸들에서 찾기</label><input class="input" id="i-q" type="search" autocomplete="off" spellcheck="false"></div>
      <div class="field"><label class="label" for="i-product">제품</label><div class="select-wrap"><select class="select" id="i-product">
        <option value="">전체</option>${products.map((p) => `<option value="${p.slug}"${p.posts.length ? "" : " disabled"}>${esc(p.full_name)} (${p.posts.length ? `${influencerRows(data, p.slug).length}명` : "협찬 전"})</option>`).join("")}</select>${ic("down")}</div></div>
      <p class="count" id="i-count" tabindex="-1" aria-live="polite"></p>
    </div>
    <div id="i-out"></div>`;
  const q = $<HTMLInputElement>("#i-q", root)!;
  const sel = $<HTMLSelectElement>("#i-product", root)!;

  const head = (col: InfSortKey, label: string, cls = "") =>
    `<th scope="col" class="${cls}" aria-sort="${ariaSortOf(st.sort, col)}"><button class="sortbtn" type="button" data-sort="${col}">${label}${ic("down")}</button></th>`;
  const fcell = (r: InfRow, f: string) => {
    const x = r.formats[f];
    if (!x?.n) return `<td class="num fcell"><span class="none">-</span></td>`;
    return `<td class="num fcell"><span class="n">${nf(x.n)}건</span><span class="sub">평균 좋아요 ${nf(x.avg)}</span></td>`;
  };
  const handles = (r: InfRow) =>
    [r.handles.blog ? `<span>블로그 ${esc(r.handles.blog)}</span>` : "", r.handles.insta ? `<span>인스타 ${esc(r.handles.insta)}</span>` : ""].filter(Boolean).join("");

  const draw = () => {
    const all = influencerRows(data, st.product);
    const rows = sortInfluencers(all.filter((r) => matchInf(r, st.q)), st.sort);
    const filtered = !!(st.product || st.q);
    $("#i-count", root)!.innerHTML = `${nf(rows.length)}명${filtered ? `<span>전체 ${nf(total)}명</span>` : ""}`;
    sel.value = st.product;
    if (document.activeElement !== q) q.value = st.q;
    const out = $("#i-out", root)!;
    if (!rows.length) {
      out.innerHTML = `<div class="empty"><p>조건에 맞는 인플루언서 없음</p><button class="tbtn" type="button" data-clear>필터 지우기</button></div>`;
    } else {
      out.innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="인플루언서 표"><table class="dtable list-table inf-table">
        <caption class="sr">인플루언서 ${rows.length}명${st.product ? `, ${esc(products.find((p) => p.slug === st.product)?.full_name)} 게시물만 셈` : ""}</caption>
        <thead><tr>${head("name", "이름", "first")}<th scope="col" class="handles">핸들</th>${head("posts", "게시물", "num")}${COLS.map(([k, l]) => head(k, l, "num")).join("")}${head("recent", "최근 게시일", "num")}</tr></thead>
        <tbody>${rows
          .map(
            (r) => `<tr><th scope="row" class="first t"><a href="${base}p/${r.h}/">${esc(r.name)}</a></th>
            <td class="handles">${handles(r)}</td><td class="num">${nf(r.count)}건</td>${INF_FORMATS.map((f) => fcell(r, f)).join("")}
            <td class="num nowrap">${r.recent ?? '<span class="none">-</span>'}</td></tr>`,
          )
          .join("")}</tbody></table></div>
        <p class="status table-note">수집 시점의 좋아요 수로 포맷별 평균 계산${data.basis.latest_collected_at ? ` (최종 수집 ${esc(data.basis.latest_collected_at)})` : ""}</p>`;
    }
    const qs = infQueryString(st);
    history.replaceState(history.state, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`);
  };
  const set = (next: InfState, focus?: () => Element | null | undefined) => {
    st = next;
    draw();
    (focus?.() as HTMLElement | null | undefined)?.focus({ preventScroll: true });
  };

  sel.addEventListener("change", () => set({ ...st, product: sel.value }, () => sel));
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
    if (!b) return;
    if (b.dataset.sort) {
      const col = b.dataset.sort as InfSortKey;
      set({ ...st, sort: nextInfSort(st.sort, col) }, () => $(`[data-sort="${col}"]`, root));
      const asc = st.sort.endsWith("-asc");
      announce(`${SORT_LABEL[col]} ${col === "name" ? (asc ? "가나다 순" : "가나다 역순") : asc ? "오름차순" : "내림차순"} 정렬`);
    } else if (b.hasAttribute("data-clear")) set({ ...st, product: "", q: "" }, () => q);
  });
  draw();
}
