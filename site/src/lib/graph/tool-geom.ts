// 도구 보기의 브라우저 계산 (04 3.2 표 "도구", 17절). 화면 크기에 따르는 값만: 반지름 R, 태그 글자 상자 겹침 풀기(240회),
// 나무 행 높이·열, 감쇠 스프링. 난수 없음, 입력 순서 고정이라 같은 화면·글꼴이면 같은 결과(3.3). node 모듈 없음.
import type { XY } from "./types.ts";

export const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** 고리 반지름: 좁은 판(폭 < 640) max(110, min(W, H)/2 - 40), 아니면 clamp(min(W/2 - 150, H/2 - 130), 150, 340) */
export function ringRadius(W: number, H: number): number {
  return W < 640 ? Math.max(110, Math.min(W, H) / 2 - 40) : clampN(Math.min(W / 2 - 150, H / 2 - 130), 150, 340);
}

export interface TagBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 움직이지 않는 장애물(제품 배지·안내 글자). 태그만 비켜 간다(8-6) */
  fixed?: boolean;
}
/** 태그 상자 겹침 풀기: 240회, 0.9R 안으로. boxes를 제자리에서 고친다.
 * fixed 상자(제품 배지·안내 글자)는 움직이지 않는다. 매 회 태그끼리 풀고 → 0.9R 안으로 → 마지막에 고정 상자에서 태그를 밀어낸다.
 * 고정 상자 밀기를 맨 뒤에 두어야 다른 태그·테두리에 밀려 배지 위로 돌아오지 않는다(8-6) */
export function relaxTags(boxes: TagBox[], R: number, iters = 240): TagBox[] {
  const push = (a: TagBox, b: TagBox, ka: number) => {
    const ox = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
    const oy = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
    if (ox <= 0 || oy <= 0) return;
    const kb = 1 - ka;
    if (ox < oy) {
      const m = ox * Math.sign(a.x - b.x || 1);
      a.x += m * ka;
      b.x -= m * kb;
    } else {
      const m = oy * Math.sign(a.y - b.y || 1);
      a.y += m * ka;
      b.y -= m * kb;
    }
  };
  const free = boxes.filter((b) => !b.fixed);
  // 겹치거나 가장 낮은 태그보다 좁은 틈을 둔 고정 상자(위아래로 붙은 배지·안내 묶음)는 하나로 합친다.
  // 따로 두면 한 상자에서 밀린 태그가 옆 상자로 들어가 둘 사이를 오간다
  const gap = free.length ? Math.min(...free.map((b) => b.h)) : 0;
  const fixed: TagBox[] = boxes.filter((b) => b.fixed).map((b) => ({ ...b }));
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < fixed.length && !merged; i++)
      for (let j = i + 1; j < fixed.length && !merged; j++) {
        const a = fixed[i];
        const b = fixed[j];
        if ((a.w + b.w) / 2 - Math.abs(a.x - b.x) > -gap && (a.h + b.h) / 2 - Math.abs(a.y - b.y) > -gap) {
          const l = Math.min(a.x - a.w / 2, b.x - b.w / 2);
          const r = Math.max(a.x + a.w / 2, b.x + b.w / 2);
          const t = Math.min(a.y - a.h / 2, b.y - b.h / 2);
          const btm = Math.max(a.y + a.h / 2, b.y + b.h / 2);
          fixed.splice(j, 1);
          fixed[i] = { id: a.id, x: (l + r) / 2, y: (t + btm) / 2, w: r - l, h: btm - t, fixed: true };
          merged = true;
        }
      }
  }
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) push(free[i], free[j], 0.5);
    for (const b of free) {
      const lim = R * 0.9;
      const d = Math.hypot(b.x + (Math.sign(b.x) * b.w) / 2, b.y);
      if (d > lim) {
        const k = lim / d;
        b.x *= k;
        b.y *= k;
      }
    }
    for (const b of free) for (const f of fixed) push(b, f, 1);
  }
  // 마무리: 테두리 제한 없이 태그끼리·고정 상자를 더 푼다(고정 상자와 다른 태그 사이에 낀 태그)
  for (let it = 0; it < 60; it++) {
    for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) push(free[i], free[j], 0.5);
    for (const b of free) for (const f of fixed) push(b, f, 1);
  }
  return boxes;
}

/** 나무 행 높이: clamp((H - 104 - 사람 틈 합) / n, 18, 30), 좁은 판 26 */
export function treeRow(H: number, n: number, groups: number, wide: boolean): { row: number; gap: number } {
  const gap = wide ? 4 : 26;
  return { row: wide ? clampN((H - 104 - (groups - 1) * gap) / Math.max(1, n), 18, 30) : 26, gap };
}

/** 나무 배치(판 가운데 원점): 사람 열 0.33W, 게시물 열 0.45W, 위에서 아래로 */
export function treeLayout(
  W: number,
  H: number,
  groups: Array<{ id: string; posts: string[] }>,
): { pos: Map<string, XY>; xInf: number; xPost: number; top: number; bottom: number; row: number; wide: boolean } {
  const wide = W >= 640;
  const n = groups.reduce((s, g) => s + g.posts.length, 0);
  const { row, gap } = treeRow(H, n, groups.length, wide);
  const total = n * row + (groups.length - 1) * gap;
  let y = Math.max(-total / 2, -H / 2 + (wide ? 56 : 104)) + row / 2;
  const left = -W / 2;
  const xInf = wide ? left + W * 0.33 : left + 22;
  const xPost = wide ? left + W * 0.45 : left + 40;
  const pos = new Map<string, XY>();
  const top = y - row;
  for (const g of groups) {
    const y0 = y;
    for (const p of g.posts) {
      pos.set(p, [xPost, y]);
      y += row;
    }
    // 좁은 판: 사람 이름표는 점 위 17px에 붙으므로 점을 첫 게시물 줄에 둔다. 가운데에 두면 게시물이 둘 이상인 묶음에서 이름표가 게시물 줄과 겹쳤다(8-6)
    pos.set(g.id, [xInf, wide ? (y0 + y - row) / 2 : y0]);
    y += gap;
  }
  return { pos, xInf, xPost, top, bottom: y, row, wide };
}

/** 감쇠 스프링 k 170, c 22(넘침 1% 미만, 약 0.55초). t는 초 */
export function spring(t: number, k = 170, c = 22): number {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(k);
  const z = c / (2 * w0);
  if (z >= 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const wd = w0 * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t));
}
