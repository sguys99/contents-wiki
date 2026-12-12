// 미디어 요소 동작(7-7 최소분). 7-8 미디어 칸·사진 보기가 이 위에 붙는다.
// - video[data-gif]: 움직이는 GIF를 바꾼 MP4 루프. 움직임 줄이기 설정이 아니면 화면에 들어올 때 재생, 5초 뒤 또는 나가면 멈춘다(06 4.2, 8-5 WCAG 2.2.2)
// - img 로드 실패: 틀(.frame)에 is-failed를 달아 "사진을 불러오지 못했습니다"를 보인다(site.css)
import { ready } from "./unlock.ts";

// 본문(<main>)이 복호화되어 들어올 때까지 기다린다(unlock.ts, 05 6절)
await ready;

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
const gifs = [...document.querySelectorAll<HTMLVideoElement>("video[data-gif]")];

// 저절로 움직이는 것은 5초 안에 멈춘다(WCAG 2.2.2, 8-5). 화면에 다시 들어오면 처음부터 5초 더
const AUTO_MS = 5000;
const stopAt = new WeakMap<HTMLVideoElement, number>();
const autoplay = (v: HTMLVideoElement) => {
  clearTimeout(stopAt.get(v));
  void v.play().catch(() => {});
  stopAt.set(v, window.setTimeout(() => v.pause(), AUTO_MS));
};
if (gifs.length && "IntersectionObserver" in window) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const v = e.target as HTMLVideoElement;
        if (e.isIntersecting && !reduce.matches) autoplay(v);
        else (clearTimeout(stopAt.get(v)), v.pause());
      }
    },
    { rootMargin: "200px 0px" },
  );
  for (const v of gifs) {
    v.muted = true;
    io.observe(v);
  }
  reduce.addEventListener("change", () => {
    if (reduce.matches) for (const v of gifs) v.pause();
  });
}

for (const img of document.querySelectorAll<HTMLImageElement>(".frame img")) {
  const mark = () => img.closest(".frame")?.classList.add("is-failed");
  if (img.complete && img.naturalWidth === 0 && img.currentSrc) mark();
  else img.addEventListener("error", mark, { once: true });
}

// 목록·보드처럼 스크립트가 나중에 그린 사진도 같은 표시(오류 이벤트는 거품이 없어 잡는 단계에서 받는다, 7-9)
document.addEventListener(
  "error",
  (e) => {
    const t = e.target;
    if (t instanceof HTMLImageElement) t.closest(".frame")?.classList.add("is-failed");
  },
  true,
);
