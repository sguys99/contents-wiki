// 검색 대화상자 (01 6.1, 02 3·4·10절, 03 6.4, W15, 7-10).
// 처음 열 때 /_data/search.vpe를 받아 브라우저에서 2-gram 색인을 만든다(search-core.ts). 그 뒤로는 글자를 칠 때마다 바로 찾는다.
// 키: ↓/↑ 입력 칸 ↔ 결과(첫 결과 위 ↑는 입력 칸), 입력 칸 Enter는 첫 결과, Esc는 글자가 있어도 한 번에 닫기(02 3.3).
// 결과에서 글자를 치면 입력 칸으로 돌아가 이어 친다. 초점은 닫을 때 연 곳으로 돌아간다(02 4절).
import { DataOpenError, loadData } from "./data.ts";
import { announce as speak } from "./live.ts";
import {
  announce,
  buildIndex,
  esc,
  fold,
  groupHits,
  hitSnippet,
  markHtml,
  queryWords,
  ranges,
  search,
  type Group,
  type SearchIndex,
} from "../lib/search-core.ts";

let dlg: HTMLDialogElement | null = null;
let input: HTMLInputElement;
let out: HTMLElement;
let returnTo: HTMLElement | null = null;
let index: SearchIndex | null = null;
let loading: Promise<void> | null = null;
let failed: "load" | "open" | null = null;
let expanded = new Set<string>();
let lastQ = "";
let speakTimer = 0;

const base = () => {
  const b = document.body.dataset.base ?? "/";
  return b.endsWith("/") ? b : `${b}/`;
};

const HINT_EMPTY = "한 글자는 제목과 이름에서, 두 글자부터는 본문까지 찾습니다.";

function build(): HTMLDialogElement {
  const d = document.createElement("dialog");
  d.className = "search";
  d.setAttribute("aria-label", "검색");
  d.innerHTML = `<div class="search-top"><span class="ic i-search" aria-hidden="true"></span><label class="sr" for="q-global">검색어</label>
    <input class="input" id="q-global" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="게시물, 인플루언서, 제품, stem" aria-describedby="q-status" aria-controls="q-results">
    <button class="tool" type="button" data-close aria-label="검색 닫기"><span class="ic i-x" aria-hidden="true"></span></button></div>
    <div class="search-body" id="q-results"><p class="hint" id="q-status">${HINT_EMPTY}</p></div>`;
  document.body.append(d);
  input = d.querySelector("input")!;
  out = d.querySelector("#q-results")!;
  d.querySelector("[data-close]")!.addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => {
    if (e.target === d) d.close();
  });
  d.addEventListener("keydown", onKey);
  input.addEventListener("input", () => run());
  out.addEventListener("click", (e) => {
    const more = (e.target as Element).closest<HTMLButtonElement>("[data-more]");
    if (more) showMore(more.dataset.more!);
  });
  d.addEventListener("close", () => {
    clearTimeout(speakTimer);
    const t = returnTo;
    returnTo = null;
    if (t && t.isConnected) t.focus({ preventScroll: true });
  });
  return d;
}

/** 연 요소(또는 단축키를 누를 때 초점이 있던 요소)로 닫은 뒤 초점을 돌린다 */
export function openSearch(opener: HTMLElement | null) {
  dlg ??= build();
  if (dlg.open) {
    input.focus();
    input.select();
    return;
  }
  returnTo = opener;
  dlg.showModal();
  input.focus();
  input.select();
  ensureIndex();
}

function ensureIndex(): Promise<void> {
  if (index) return Promise.resolve();
  if (!loading) {
    failed = null;
    out.setAttribute("aria-busy", "true");
    // 400ms 안에 끝나면 "불러오는 중"을 보이지 않는다(01 6.3). 글자를 이미 쳤으면 그 자리에 보인다
    const slow = window.setTimeout(() => {
      if (!index && input.value.trim()) status("색인을 불러오는 중입니다.");
    }, 400);
    loading = loadData("search")
      .then((data) => {
        index = buildIndex(data.docs);
      })
      .catch((e: unknown) => {
        console.warn(e);
        failed = e instanceof DataOpenError ? "open" : "load";
        loading = null;
      })
      .finally(() => {
        clearTimeout(slow);
        out.removeAttribute("aria-busy");
        if (dlg?.open) run(true);
      });
  }
  return loading;
}

function status(text: string) {
  out.innerHTML = `<p class="hint" id="q-status">${esc(text)}</p>`;
}

function failState() {
  if (failed === "open") {
    out.innerHTML = `<div class="search-fail" role="alert"><p id="q-status">검색 색인을 열 수 없습니다. 새로 고침해 주세요.</p><button class="tbtn" type="button" data-reload>새로 고침</button></div>`;
    out.querySelector("[data-reload]")!.addEventListener("click", () => location.reload());
  } else {
    out.innerHTML = `<div class="search-fail" role="alert"><p id="q-status">검색 색인을 불러오지 못했습니다.</p><button class="tbtn" type="button" data-retry>다시 불러오기</button></div>`;
    out.querySelector("[data-retry]")!.addEventListener("click", () => {
      status("색인을 불러오는 중입니다.");
      input.focus();
      ensureIndex();
    });
  }
}

/** 글자가 바뀔 때마다. force는 색인을 다 받은 뒤 같은 글자로 다시 그릴 때 */
function run(force = false) {
  const q = input.value;
  if (!force && q === lastQ) return;
  if (q.trim() !== lastQ.trim()) expanded = new Set();
  lastQ = q;
  clearTimeout(speakTimer);
  const words = queryWords(q);
  if (!words.length) {
    if (failed) return failState();
    status(HINT_EMPTY);
    return;
  }
  if (failed) return failState();
  if (!index) {
    if (out.getAttribute("aria-busy") !== "true") ensureIndex();
    status("색인을 불러오는 중입니다.");
    return;
  }
  const groups = groupHits(search(index, q));
  render(groups, q, words);
  // 입력이 500ms 멈추면 건수를 알린다(02 10절)
  speakTimer = window.setTimeout(() => speak(announce(groups)), 500);
}

function render(groups: Group[], q: string, words: string[]) {
  if (!groups.length) {
    const one = words.every((w) => w.length < 2);
    out.innerHTML = `<div class="search-none"><p id="q-status">"${esc(q.trim())}"에 맞는 결과가 없습니다.</p>${
      one ? `<p class="hint">한 글자는 제목과 이름에서만 찾습니다. 한 글자 더 입력해 보세요.</p>` : ""
    }</div>`;
    return;
  }
  const html: string[] = [`<p class="sr" id="q-status">${esc(announce(groups))}</p>`];
  for (const g of groups) {
    const all = expanded.has(g.key);
    const list = all ? g.hits : g.hits.slice(0, g.shown);
    const rest = g.hits.length - list.length;
    html.push(
      `<section class="sg" aria-labelledby="sg-${g.key}"><h3 id="sg-${g.key}"><span>${g.label}</span><span class="n">${g.hits.length.toLocaleString("ko-KR")}건</span></h3><ul>`,
    );
    for (const h of list) {
      const t = markHtml(h.doc.t, ranges(index!.folded[h.i].t, words));
      const sn = hitSnippet(index!, h, words);
      // 제목에 안 보이는 두 번째 제목(게시물 원래 제목)이 맞았으면 그것을 발췌 자리에 보인다.
      // 인플루언서 핸들은 아래 작은 줄(m)에 이미 있어 그 줄에서 강조한다
      const sMatch = !sn && h.doc.k !== "influencer" && h.doc.s && h.where.some((ks) => ks.includes("s") && !ks.includes("t"));
      const second = sMatch ? markHtml(h.doc.s, ranges(index!.folded[h.i].s, words)) : "";
      html.push(
        `<li><a href="${base()}p/${h.doc.h}/"><span class="r-t">${t}</span>` +
          (h.doc.m ? `<span class="r-m">${markHtml(h.doc.m, ranges(fold(h.doc.m), words))}</span>` : "") +
          (sn ? `<span class="r-x">${markHtml(sn.text, sn.ranges)}</span>` : second ? `<span class="r-x">${second}</span>` : "") +
          `</a></li>`,
      );
    }
    html.push(`</ul>`);
    if (rest > 0) html.push(`<button class="sg-more" type="button" data-more="${g.key}">${g.label} 나머지 ${rest.toLocaleString("ko-KR")}건 보기</button>`);
    html.push(`</section>`);
  }
  out.innerHTML = html.join("");
  out.scrollTop = 0;
}

function showMore(key: string) {
  const before = out.querySelectorAll(`[aria-labelledby="sg-${key}"] a`).length;
  expanded.add(key);
  run(true);
  // 새로 보인 첫 결과로 초점(보드 "다음 N장"과 같은 규칙, 02 3.2)
  out.querySelectorAll<HTMLElement>(`[aria-labelledby="sg-${key}"] a`)[before]?.focus();
}

const items = () => [...out.querySelectorAll<HTMLElement>("a[href], button.sg-more")];

function onKey(e: KeyboardEvent) {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    // type="search"는 첫 Esc에 글자만 지운다. 한 번에 닫는다(02 3.3)
    e.preventDefault();
    dlg!.close();
    return;
  }
  const a = document.activeElement as HTMLElement | null;
  // Tab은 대화상자 안에서 돈다(02 4절). showModal만으로는 마지막 요소 다음에 브라우저 주소 칸으로 빠진다
  if (e.key === "Tab") {
    const ring = [...dlg!.querySelectorAll<HTMLElement>("input, button, a[href]")].filter((el) => el.offsetParent !== null);
    const k = a ? ring.indexOf(a) : -1;
    if (e.shiftKey && k <= 0) {
      e.preventDefault();
      ring.at(-1)?.focus();
    } else if (!e.shiftKey && k === ring.length - 1) {
      e.preventDefault();
      ring[0]?.focus();
    }
    return;
  }
  const list = items();
  const i = a ? list.indexOf(a) : -1;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    if (!list.length) return;
    e.preventDefault();
    if (e.key === "ArrowDown") (i < 0 ? list[0] : list[Math.min(i + 1, list.length - 1)]).focus();
    else if (i <= 0) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    } else list[i - 1].focus();
    return;
  }
  if (e.key === "Enter" && a === input) {
    const first = out.querySelector<HTMLAnchorElement>("a[href]");
    if (first) {
      e.preventDefault();
      first.click();
    }
    return;
  }
  // 결과에 초점이 있을 때 글자·지우기를 치면 입력 칸으로 돌아가 이어 친다
  if (i >= 0 && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key.length === 1 || e.key === "Backspace" || e.key === "Process")) {
    input.focus();
  }
}
