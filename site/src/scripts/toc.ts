// 목차 현재 위치 (시안 markToc). 화면 위 30% 선을 지난 마지막 절이 현재 위치. 위로 되돌아가도 다시 계산하고, 첫 절 위에서는 표시하지 않는다
import { ready } from "./unlock.ts";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

const links = [...document.querySelectorAll<HTMLAnchorElement>(".toc a")];
const heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))).filter((x): x is HTMLElement => !!x);
let tick = false;
function mark() {
  tick = false;
  const line = innerHeight * 0.3;
  let cur: string | null = null;
  for (const h of heads) {
    if (h.getBoundingClientRect().top <= line) cur = h.id;
    else break;
  }
  for (const a of links) {
    if (cur && decodeURIComponent(a.hash.slice(1)) === cur) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  }
}
if (links.length) {
  addEventListener("scroll", () => {
    if (!tick) {
      tick = true;
      requestAnimationFrame(mark);
    }
  }, { passive: true });
  mark();
}
