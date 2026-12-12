// 모든 틀 있는 화면의 공통 동작(7-8): 복사 단추, 사진 실패 표시·GIF 루프, 제품 사진 격자 크게 보기, 표 도구.
import "./media.ts";
import { bindCopy } from "./copy.ts";
import { openViewer } from "./viewer.ts";

bindCopy();

// 제품 사진 격자: 같은 격자 안의 사진을 차례로 본다. 경로 복사는 references/img/… (02 7.2)
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLElement>(".pimg-open");
  if (!b) return;
  const grid = b.closest(".pgrid");
  const all = grid ? [...grid.querySelectorAll<HTMLElement>(".pimg-open")] : [b];
  const title = document.querySelector("h1")?.textContent ?? "";
  openViewer(
    all.map((x) => ({
      label: x.dataset.label ?? "제품 사진",
      source: () => x.querySelector("picture, img"),
      path: x.dataset.path ?? null,
      rows: [["내용", x.closest(".pimg")?.querySelector(".pimg-what")?.textContent?.trim() ?? ""]].filter((r) => r[1]) as Array<[string, string]>,
    })),
    all.indexOf(b),
    { title },
  );
});

if (document.querySelector("table[data-tools]")) void import("./table-tools.ts");
