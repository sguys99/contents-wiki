// 복사 (02 7절). 글자는 빌드가 위키 원문에서 만들어 단추의 data-copy에 넣는다. 화면 글자에서 만들지 않는다.
// clipboard API → 숨긴 textarea + execCommand → 그것도 안 되면 "복사 대체 상자"(글자 전체 선택된 읽기 전용 칸).
// 성공하면 단추 자리에서 체크 아이콘 + "복사됨" 2초, 토스트 없이 #vp-live에 "복사했습니다".
import { announce } from "./live.ts";

function fallbackCopy(text: string): boolean {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.append(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

let manual: HTMLDialogElement | null = null;
function manualBox(text: string, back: HTMLElement | null) {
  if (!manual) {
    manual = document.createElement("dialog");
    manual.className = "copybox";
    manual.setAttribute("aria-labelledby", "copybox-h");
    manual.innerHTML = `<div class="copybox-in"><h2 id="copybox-h">아래 글자를 직접 복사해 주세요.</h2>
      <textarea class="input" readonly rows="6" aria-labelledby="copybox-h"></textarea>
      <button class="btn-line" type="button" data-close>닫기</button></div>`;
    document.body.append(manual);
    manual.querySelector("[data-close]")!.addEventListener("click", () => manual!.close());
    manual.addEventListener("click", (e) => {
      if (e.target === manual) manual!.close();
    });
    manual.addEventListener("close", () => (manual as HTMLDialogElement & { _back?: HTMLElement | null })._back?.focus({ preventScroll: true }));
  }
  (manual as HTMLDialogElement & { _back?: HTMLElement | null })._back = back;
  const ta = manual.querySelector("textarea")!;
  ta.value = text;
  manual.showModal();
  ta.focus();
  ta.select();
}

const timers = new WeakMap<HTMLElement, number>();
const originals = new WeakMap<HTMLElement, string>();

function markDone(btn: HTMLElement) {
  if (!originals.has(btn)) originals.set(btn, btn.innerHTML);
  btn.classList.add("is-done");
  const lbl = btn.querySelector(".lbl");
  btn.innerHTML = `<span class="ic i-check" aria-hidden="true"></span>${lbl ? '<span class="lbl">복사됨</span>' : "복사됨"}`;
  clearTimeout(timers.get(btn));
  timers.set(
    btn,
    window.setTimeout(() => {
      btn.innerHTML = originals.get(btn)!;
      originals.delete(btn);
      btn.classList.remove("is-done");
    }, 2000),
  );
}

/** 글자를 복사하고 단추에 "복사됨"을 2초 보인다 */
export async function copyText(text: string, btn: HTMLElement | null) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    ok = fallbackCopy(text);
  }
  (window as unknown as { __lastCopy?: string }).__lastCopy = text;
  if (!ok) {
    announce("복사하지 못했습니다");
    manualBox(text, btn);
    return;
  }
  announce("복사했습니다");
  if (btn) markDone(btn);
}

/** [data-copy] 단추 전체에 위임 */
export function bindCopy(root: ParentNode = document) {
  root.addEventListener("click", (e) => {
    const btn = (e.target as Element).closest<HTMLElement>("[data-copy]");
    if (btn) void copyText(btn.dataset.copy ?? "", btn);
  });
}
