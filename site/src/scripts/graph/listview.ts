// 목록 판 (04 9절). 그래프의 텍스트 대체. 제품 모드는 갈래별 게시물 표, 주제 모드는 태그 표(태그를 고르면 그 태그의 게시물 표).
// 정렬은 머리 단추 + aria-sort, 정렬 뒤 초점은 그 머리 단추(공통부가 옮김). 375에서 유형·구간·포맷 열을 숨긴다(.hide-s).
import { familyName, postsOf, type GraphModel } from "../../lib/graph/model.ts";
import { ariaSort, nextSort, postRows, sortRows, tagRows, type ListSort, type PostRowView, type TagRowView } from "../../lib/graph/list.ts";
import type { GraphState } from "../../lib/graph/url.ts";
import { esc } from "../../lib/list-logic.ts";

interface ListOpts {
  sort: Record<string, ListSort | null>;
  onSort(table: string, s: ListSort): void;
  select(id: string): void;
}

const nf = (v: number) => v.toLocaleString("ko-KR");

function head(table: string, cur: ListSort | null, cols: Array<{ key: string; label: string; num?: boolean; cls?: string }>) {
  return `<thead><tr>${cols
    .map(
      (c) =>
        `<th scope="col" class="${c.num ? "num " : ""}${c.cls ?? ""}" aria-sort="${ariaSort(cur, c.key)}"><button type="button" class="glist__sort" data-sort-table="${table}" data-sort="${c.key}" data-num="${c.num ? 1 : 0}">${c.label}</button></th>`,
    )
    .join("")}</tr></thead>`;
}

const POST_COLS = [
  { key: "person", label: "인플루언서" },
  { key: "title", label: "게시물" },
  { key: "format", label: "포맷", cls: "hide-s" },
  { key: "date", label: "게시일" },
  { key: "period", label: "구간", num: true, cls: "hide-s" },
  { key: "likes", label: "좋아요", num: true },
  { key: "type", label: "유형", cls: "hide-s" },
];

function postTable(table: string, caption: string, rows: PostRowView[], cur: ListSort | null) {
  const get = (r: PostRowView, k: string) => (k === "format" ? r.formatName : (r as unknown as Record<string, unknown>)[k]);
  const body = sortRows(rows, cur, get)
    .map(
      (r) => `<tr>
<td>${esc(r.person)}</td>
<td><button type="button" class="glist__node" data-sel="${esc(r.id)}">${esc(r.title)}</button></td>
<td class="hide-s">${esc(r.formatName)}</td>
<td class="glist__date">${esc(r.date)}</td>
<td class="num hide-s">${r.period}</td>
<td class="num">${r.likes == null ? "-" : nf(r.likes)}<span class="glist__max"> / ${nf(r.formatMax)}</span></td>
<td class="hide-s">${esc(r.type)}</td>
</tr>`,
    )
    .join("");
  return `<table class="glist__t"><caption>${caption}</caption>${head(table, cur, POST_COLS)}<tbody>${body}</tbody></table>`;
}

function tagTable(m: GraphModel, rows: TagRowView[], cur: ListSort | null) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const fams = m.families;
  const cols = [
    { key: "name", label: "태그" },
    { key: "count", label: "게시물", num: true },
    ...fams.map((f) => ({ key: `by:${f.key}`, label: esc(familyName(m, f.key)), num: true, cls: "hide-s" })),
    { key: "avoid", label: "피할 표현" },
  ];
  const get = (r: TagRowView, k: string) => (k.startsWith("by:") ? (r.by[k.slice(3)] ?? 0) : k === "avoid" ? (r.avoid ? 1 : 0) : (r as unknown as Record<string, unknown>)[k]);
  const body = sortRows(rows, cur, get)
    .map(
      (r) => `<tr>
<td><button type="button" class="glist__node" data-sel="${esc(r.id)}">${esc(r.name)}</button></td>
<td class="num"><span class="glist__bar" style="--w:${((r.count / max) * 100).toFixed(1)}%" aria-hidden="true"></span>${r.count}</td>
${fams.map((f) => `<td class="num hide-s">${r.by[f.key] ?? 0}</td>`).join("")}
<td>${r.avoid ? '<span class="glist__avoid">회사 피할 표현</span>' : ""}</td>
</tr>`,
    )
    .join("");
  return `<table class="glist__t"><caption>태그 ${rows.length}개, 게시물 2건 이상이 함께 쓴 것</caption>${head("tags", cur, cols)}<tbody>${body}</tbody></table>`;
}

export function renderList(el: HTMLElement, m: GraphModel, s: Readonly<GraphState>, o: ListOpts) {
  const filt = s.view === "tool" ? { fmt: s.fmt, period: s.period } : {};
  let html = "";
  const n = s.node ? m.node.get(s.node) : null;
  if (s.topic) {
    if (n?.kind === "tag") {
      const rows = postRows(m, { posts: postsOf(m, n.id) });
      html = `<p class="glist__lede"><button type="button" class="tbtn" data-sel-clear>모든 태그</button></p>${postTable("tag-posts", `태그 ${esc(n.name)}, 게시물 ${rows.length}건`, rows, o.sort["tag-posts"] ?? null)}`;
    } else html = tagTable(m, tagRows(m), o.sort.tags ?? null);
  } else {
    const fams = m.families.filter((f) => !s.focus || f.key === s.focus);
    for (const f of fams) {
      const all = postRows(m, { family: f.key, ...filt });
      const rows = all.filter((r) => r.pass);
      const people = new Set(all.map((r) => r.personId)).size;
      const cap = `${esc(familyName(m, f.key))}, 게시물 ${all.length === rows.length ? `${rows.length}건` : `${all.length}건 중 ${rows.length}건`}, 인플루언서 ${people}명`;
      html += postTable(`fam-${f.key}`, cap, rows, o.sort[`fam-${f.key}`] ?? null);
    }
    const empty = m.products.filter((p) => !p.count);
    if (empty.length && !s.focus) html += `<p class="glist__none">게시물이 없는 제품: ${empty.map((p) => esc(p.name)).join(", ")}</p>`;
  }
  el.innerHTML = `<div class="glist__in">${html}</div>`;
  for (const b of el.querySelectorAll<HTMLButtonElement>(".glist__sort"))
    b.addEventListener("click", () => o.onSort(b.dataset.sortTable!, nextSort(o.sort[b.dataset.sortTable!] ?? null, b.dataset.sort!, b.dataset.num === "1")));
  for (const b of el.querySelectorAll<HTMLButtonElement>("[data-sel]")) b.addEventListener("click", () => o.select(b.dataset.sel!));
  el.querySelector<HTMLButtonElement>("[data-sel-clear]")?.addEventListener("click", () => o.select(""));
}
