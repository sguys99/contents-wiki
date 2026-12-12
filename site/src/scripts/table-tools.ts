// 8행 이상 표의 도구 (01 5.10): 숫자·날짜 열과 제품·분류·유형 열 정렬. 15행을 넘는 표만 표 위 "표에서 찾기"(행 글자 부분 일치) + 행 수 알림(8-3)
// 정렬은 시안 .dtable 규칙: 처음 누르면 내림차순, 다시 누르면 오름차순. 빈 값은 늘 아래
import { announce } from "./live.ts";

const NAME_COLS = new Set(["제품", "분류", "유형", "포맷", "플랫폼"]);
const NUM_RE = /^-?[\d,]+(\.\d+)?(%|건|개|원|초|장|단계|일)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}/;
const cellText = (td: Element | undefined) => (td?.textContent ?? "").replace(/\s+/g, " ").trim();
const numOf = (s: string) => Number(s.replace(/[^\d.-]/g, ""));

let seq = 0;
/** 찾기 칸을 붙이는 행 수 문턱(이 수를 넘는 표만) */
export const FIND_OVER = 15;
export function tableTools(table: HTMLTableElement) {
  const tbody = table.tBodies[0];
  if (!tbody) return;
  const rows = [...tbody.rows];
  const wrap = table.closest(".table-wrap") ?? table;
  const label = wrap.getAttribute("aria-label")?.replace(/ 표$/, "") ?? "표";
  // "표에서 찾기"와 행 수는 한눈에 훑기 어려운 긴 표(FIND_OVER행 초과)에만. 짧은 표는 정렬만(8-3 AI 티 4)
  if (rows.length > FIND_OVER) findBar(wrap, rows, label, ++seq);
  sortHeads(table, tbody, rows);
}

function findBar(wrap: Element, rows: HTMLTableRowElement[], label: string, n: number) {
  const bar = document.createElement("div");
  bar.className = "ttools";
  bar.innerHTML = `<label class="field"><span class="label">표에서 찾기</span><input class="input" type="search" id="tt-${n}" autocomplete="off" spellcheck="false" aria-describedby="tt-${n}-n"></label>
    <p class="status num" id="tt-${n}-n" aria-live="polite">${rows.length}행</p>`;
  wrap.before(bar);
  const input = bar.querySelector("input")!;
  const count = bar.querySelector("p")!;
  input.setAttribute("aria-controls", wrap.id || (wrap.id = `tt-${n}-t`));
  input.setAttribute("aria-label", `${label} 표에서 찾기`);
  let t = 0;
  input.addEventListener("input", () => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const r of rows) {
        const on = !q || (r.textContent ?? "").toLowerCase().includes(q);
        r.hidden = !on;
        if (on) shown++;
      }
      count.textContent = q ? `${rows.length}행 가운데 ${shown}행` : `${rows.length}행`;
    }, 150);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && input.value) {
      e.stopPropagation();
      input.value = "";
      input.dispatchEvent(new Event("input"));
    }
  });
}

function sortHeads(table: HTMLTableElement, tbody: HTMLTableSectionElement, rows: HTMLTableRowElement[]) {
  // 정렬할 열
  const heads = [...(table.tHead?.rows[0]?.cells ?? [])];
  heads.forEach((th, ci) => {
    const name = cellText(th);
    if (!name) return;
    const vals = rows.map((r) => cellText(r.cells[ci])).filter((v) => v && v !== "-");
    const kind = vals.length && vals.every((v) => DATE_RE.test(v)) ? "date" : vals.length && vals.every((v) => NUM_RE.test(v)) ? "num" : NAME_COLS.has(name) ? "text" : null;
    if (!kind) return;
    th.setAttribute("aria-sort", "none");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "sortbtn";
    b.innerHTML = `${th.innerHTML}<span class="ic i-down" aria-hidden="true"></span>`;
    th.replaceChildren(b);
    b.addEventListener("click", () => {
      const desc = th.getAttribute("aria-sort") !== "descending";
      heads.forEach((h) => h.hasAttribute("aria-sort") && h.setAttribute("aria-sort", "none"));
      th.setAttribute("aria-sort", desc ? "descending" : "ascending");
      const key = (r: HTMLTableRowElement) => cellText(r.cells[ci]);
      const sorted = [...rows].sort((a, z) => {
        const x = key(a);
        const y = key(z);
        if (!x || x === "-") return 1;
        if (!y || y === "-") return -1;
        const c = kind === "num" ? numOf(x) - numOf(y) : x.localeCompare(y, "ko");
        return desc ? -c : c;
      });
      tbody.append(...sorted);
      announce(`${name} ${desc ? "내림차순" : "오름차순"}으로 정렬했습니다`);
    });
  });
}

for (const t of document.querySelectorAll<HTMLTableElement>("table[data-tools]")) tableTools(t);
