// 사진 크게 보기 대화상자 (02 3.2·4절, 시안 openViewer). 게시물 갤러리·미디어 칸·본문 참조, 제품 사진 격자가 쓴다.
// - 처음 초점은 닫기, 닫으면 연 요소로(preventScroll). → / ← 로 다음·이전, 끝에서 가던 쪽 단추가 비활성이면 반대쪽, 둘 다 없으면 닫기로 초점
// - 터치: 가로로 50px 이상 밀면 이전·다음(02 5절)
// - "경로 복사"는 레포 기준 경로(02 7.2)
// - 움직이는 GIF는 "움직임 켜기/멈추기" 단추(8-5)
import { copyText } from "./copy.ts";
import { $, esc, trapTab } from "./live.ts";

export interface ViewerItem {
  label: string;
  /** 크게 보일 사진 요소(<picture>·<img>·<video>). 복제해서 쓴다 */
  source: () => Element | null;
  path?: string | null;
  rows?: Array<[string, string]>;
}

const ic = (n: string) => `<span class="ic i-${n}" aria-hidden="true"></span>`;
let dlg: (HTMLDialogElement & { _back?: HTMLElement | null; _go?: (d: number) => void }) | null = null;

function cloneLarge(el: Element | null, alt: string): Node {
  if (!el) return document.createTextNode("");
  const c = el.cloneNode(true) as HTMLElement;
  c.removeAttribute("class");
  c.removeAttribute("hidden");
  for (const s of c.querySelectorAll<HTMLSourceElement | HTMLImageElement>("source, img")) if (s.hasAttribute("sizes")) s.setAttribute("sizes", "(min-width: 60rem) 52rem, 100vw");
  const img = c.tagName === "IMG" ? (c as HTMLImageElement) : c.querySelector("img");
  if (img) {
    img.loading = "eager";
    img.alt = alt;
  }
  if (c.tagName === "VIDEO") {
    (c as HTMLVideoElement).controls = false;
    c.removeAttribute("aria-hidden"); // 대체 텍스트 없는 본문 GIF는 숨김이지만 사진 보기에서는 위치 이름으로 읽는다
    c.setAttribute("aria-label", alt);
  }
  return c;
}

/**
 * 움직이는 GIF(MP4 루프)는 사진 보기에서 끝까지 볼 수 있게 재생·정지 단추를 단다(8-5, WCAG 2.2.2 멈춤 수단).
 * 움직임 줄이기 설정이면 정지로 시작한다. 단추 이름은 보이는 글자(그래프 "움직임 멈추기"와 같은 말)
 */
function gifControl(d: HTMLDialogElement) {
  const v = d.querySelector<HTMLVideoElement>("[data-v-photo] video[data-gif]");
  if (!v) return;
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = "auto";
  const side = $(".viewer-side", d)!;
  let row = side.querySelector<HTMLElement>(".row:not(.v-nav)");
  if (!row) {
    row = document.createElement("div");
    row.className = "row";
    side.insertBefore(row, side.querySelector(".v-nav"));
  }
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tbtn";
  btn.dataset.vPlay = "";
  const set = () => (btn.textContent = v.paused ? "움직임 켜기" : "움직임 멈추기");
  v.addEventListener("play", set);
  v.addEventListener("pause", set);
  btn.addEventListener("click", () => (v.paused ? void v.play().catch(() => {}) : v.pause()));
  row.prepend(btn);
  set();
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) void v.play().catch(() => {});
}

export interface ViewerOpts {
  onMove?: (i: number) => void;
  title?: string;
  /** 옆 칸 정의 목록 아래에 넣을 HTML(보드의 담기 단추 등) */
  extra?: (i: number) => string;
  /** 그린 뒤 부른다(extra 단추에 처리기를 단다) */
  onDraw?: (dlg: HTMLDialogElement, i: number) => void;
}

export function openViewer(items: ViewerItem[], index: number, opts: ViewerOpts = {}) {
  const back = document.activeElement as HTMLElement | null;
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.className = "viewer";
    document.body.append(dlg);
    trapTab(dlg);
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg!.close();
    });
    dlg.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        dlg!._go?.(1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        dlg!._go?.(-1);
      }
    });
    let x0: number | null = null;
    dlg.addEventListener("touchstart", (e) => (x0 = e.touches[0]?.clientX ?? null), { passive: true });
    dlg.addEventListener("touchend", (e) => {
      const x1 = e.changedTouches[0]?.clientX;
      if (x0 != null && x1 != null && Math.abs(x1 - x0) >= 50) dlg!._go?.(x1 < x0 ? 1 : -1);
      x0 = null;
    });
    dlg.addEventListener("close", () => {
      const b = dlg!._back;
      dlg!.innerHTML = "";
      if (b && b.isConnected) b.focus({ preventScroll: true });
    });
  }
  dlg._back = back;
  let i = index;
  const draw = () => {
    const it = items[i];
    dlg!.setAttribute("aria-label", it.label);
    // 머리 줄(제목 + 닫기)을 사진과 따로 둔다: 넓은 화면은 오른쪽 칸 위, 640px 이하 전체 화면에서는 사진 위(8-3 B3)
    dlg!.innerHTML = `<div class="viewer-in">
      <div class="viewer-head"><h2>${esc(it.label)}</h2><button class="tool viewer-close" type="button" data-v-close aria-label="닫기">${ic("x")}</button></div>
      <div class="viewer-photo" data-v-photo></div>
      <div class="viewer-side">
        ${opts.title ? `<p class="status">${esc(opts.title)}</p>` : ""}
        ${it.rows?.length ? `<dl>${it.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
        ${/* 파일 경로는 화면에 늘어놓지 않고 복사 단추 안에(복사 결과는 그대로, 가리키면 title로 보인다. 8-3 AI 티 2) */ ""}
        ${it.path || opts.extra ? `<div class="row">${opts.extra ? opts.extra(i) : ""}${it.path ? `<button class="tbtn" type="button" data-v-copy title="${esc(it.path)}">${ic("copy")}경로 복사</button>` : ""}</div>` : ""}
        ${items.length > 1 ? `<div class="row v-nav">
          <button class="tool" type="button" data-v-prev aria-label="이전 사진"${i === 0 ? " disabled" : ""}>${ic("left")}</button>
          <span class="status num">${i + 1} / ${items.length}</span>
          <button class="tool" type="button" data-v-next aria-label="다음 사진"${i === items.length - 1 ? " disabled" : ""}>${ic("right")}</button></div>` : ""}
      </div></div>`;
    $("[data-v-photo]", dlg!)!.append(cloneLarge(it.source(), `${it.label}${opts.title ? `, ${opts.title}` : ""}`));
    gifControl(dlg!);
    $("[data-v-copy]", dlg!)?.addEventListener("click", (e) => void copyText(it.path ?? "", e.currentTarget as HTMLElement));
    $("[data-v-close]", dlg!)!.addEventListener("click", () => dlg!.close());
    $("[data-v-prev]", dlg!)?.addEventListener("click", () => dlg!._go!(-1));
    $("[data-v-next]", dlg!)?.addEventListener("click", () => dlg!._go!(1));
    opts.onDraw?.(dlg!, i);
  };
  dlg._go = (d: number) => {
    const n = i + d;
    if (n < 0 || n >= items.length) return;
    i = n;
    draw();
    opts.onMove?.(i);
    const want = $<HTMLButtonElement>(d > 0 ? "[data-v-next]" : "[data-v-prev]", dlg!);
    const other = $<HTMLButtonElement>(d > 0 ? "[data-v-prev]" : "[data-v-next]", dlg!);
    (want && !want.disabled ? want : other && !other.disabled ? other : $<HTMLButtonElement>("[data-v-close]", dlg!))!.focus();
  };
  draw();
  if (!dlg.open) dlg.showModal();
  $<HTMLButtonElement>("[data-v-close]", dlg)!.focus();
}

/** 원문 전체 캡처: 세로 2,048px 타일을 이어 보는 대화상자(02 4절) */
let capDlg: (HTMLDialogElement & { _back?: HTMLElement | null }) | null = null;
export function openPageFull(base: string, id: string, tiles: number, title: string) {
  const back = document.activeElement as HTMLElement | null;
  if (!capDlg) {
    capDlg = document.createElement("dialog");
    capDlg.className = "capture";
    document.body.append(capDlg);
    trapTab(capDlg);
    capDlg.addEventListener("click", (e) => {
      if (e.target === capDlg) capDlg!.close();
    });
    capDlg.addEventListener("close", () => {
      capDlg!.innerHTML = "";
      capDlg!._back?.focus({ preventScroll: true });
    });
  }
  capDlg._back = back;
  const b = base.endsWith("/") ? base : `${base}/`;
  const imgs = Array.from({ length: tiles }, (_, k) => `<img src="${b}m/${id}-t${String(k + 1).padStart(2, "0")}.webp" alt="${k === 0 ? esc(`원문 전체 캡처, ${title}`) : ""}" loading="${k < 2 ? "eager" : "lazy"}" decoding="async">`).join("");
  capDlg.setAttribute("aria-labelledby", "cap-h");
  capDlg.innerHTML = `<div class="capture-head"><h2 id="cap-h">원문 전체 캡처</h2><span class="status">${esc(title)}</span>
    <button class="tool" type="button" data-close aria-label="닫기">${ic("x")}</button></div><div class="capture-body" tabindex="0" role="region" aria-label="캡처 이미지">${imgs}</div>`;
  $("[data-close]", capDlg)!.addEventListener("click", () => capDlg!.close());
  capDlg.showModal();
  $<HTMLButtonElement>("[data-close]", capDlg)!.focus();
}
