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
}
/** 태그 상자 겹침 풀기: 240회, 0.9R 안으로. boxes를 제자리에서 고친다 */
export function relaxTags(boxes: TagBox[], R: number, iters = 240): TagBox[] {
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const ox = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) {
          if (ox < oy) {
            const m = (ox / 2) * Math.sign(a.x - b.x || 1);
            a.x += m;
            b.x -= m;
          } else {
            const m = (oy / 2) * Math.sign(a.y - b.y || 1);
            a.y += m;
            b.y -= m;
          }
        }
      }
    }
    for (const b of boxes) {
      const lim = R * 0.9;
      const d = Math.hypot(b.x + (Math.sign(b.x) * b.w) / 2, b.y);
      if (d > lim) {
        const k = lim / d;
        b.x *= k;
        b.y *= k;
      }
    }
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
    pos.set(g.id, [xInf, (y0 + y - row) / 2]);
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
