// 묶음 곡선 (Holten 계층 묶음 = d3.curveBundle, 04 4.2). 지도·도구·미니 그래프가 같은 계산을 쓴다. node 모듈 없음.
// bundleControl: 끝점을 잇는 직선 쪽으로 beta만큼 당긴 조절점. basisPath: 균일 3차 B-스플라인(d3.curveBasis와 같은 경로).
import type { XY } from "./types.ts";

/** d3.curveBundle.beta(beta)가 basis에 넘기는 점들 */
export function bundleControl(pts: readonly XY[], beta: number): XY[] {
  const j = pts.length - 1;
  if (j < 1) return pts.map((p) => [p[0], p[1]]);
  const [x0, y0] = pts[0];
  const dx = pts[j][0] - x0;
  const dy = pts[j][1] - y0;
  return pts.map(([x, y], i) => {
    const t = i / j;
    return [beta * x + (1 - beta) * (x0 + t * dx), beta * y + (1 - beta) * (y0 + t * dy)];
  });
}

const f = (v: number) => Math.round(v * 10) / 10;

/** d3.curveBasis 경로(SVG d). 점 2개면 직선 */
export function basisPath(pts: readonly XY[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${f(pts[0][0])},${f(pts[0][1])}`;
  if (n === 2) return `M${f(pts[0][0])},${f(pts[0][1])}L${f(pts[1][0])},${f(pts[1][1])}`;
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  let [x0, y0] = pts[0];
  let [x1, y1] = pts[1];
  d += `L${f((5 * x0 + x1) / 6)},${f((5 * y0 + y1) / 6)}`;
  const seg = (x: number, y: number) => {
    d += `C${f((2 * x0 + x1) / 3)},${f((2 * y0 + y1) / 3)},${f((x0 + 2 * x1) / 3)},${f((y0 + 2 * y1) / 3)},${f((x0 + 4 * x1 + x) / 6)},${f((y0 + 4 * y1 + y) / 6)}`;
    x0 = x1;
    y0 = y1;
    x1 = x;
    y1 = y;
  };
  for (let i = 2; i < n; i++) seg(pts[i][0], pts[i][1]);
  seg(x1, y1);
  d += `L${f(x1)},${f(y1)}`;
  return d;
}

/** 묶음 곡선 경로 한 번에 */
export const bundlePath = (pts: readonly XY[], beta: number) => basisPath(bundleControl(pts, beta));

/** B-스플라인을 꺾은선으로 표본(구간마다 steps개). 두 색 띠(평행 이동), 흐르는 빛 위치에 쓴다 */
export function basisSample(pts: readonly XY[], steps = 8): XY[] {
  const n = pts.length;
  if (n < 3) return pts.map((p) => [p[0], p[1]]);
  // 끝점을 세 번 겹쳐 곡선이 끝점을 지나게 한다(basisPath와 같은 모양)
  const P = [pts[0], pts[0], ...pts, pts[n - 1], pts[n - 1]];
  const out: XY[] = [];
  for (let i = 0; i + 3 < P.length; i++) {
    const [a, b, c, d] = [P[i], P[i + 1], P[i + 2], P[i + 3]];
    for (let s = i === 0 ? 0 : 1; s <= steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const b0 = (1 - 3 * t + 3 * t2 - t3) / 6;
      const b1 = (4 - 6 * t2 + 3 * t3) / 6;
      const b2 = (1 + 3 * t + 3 * t2 - 3 * t3) / 6;
      const b3 = t3 / 6;
      out.push([b0 * a[0] + b1 * b[0] + b2 * c[0] + b3 * d[0], b0 * a[1] + b1 * b[1] + b2 * c[1] + b3 * d[1]]);
    }
  }
  return out;
}

/** 꺾은선을 법선 방향으로 off만큼 옮긴 경로(두 색 나란한 띠) */
export function offsetPolyline(pts: readonly XY[], off: number): XY[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [p[0] - (dy / len) * off, p[1] + (dx / len) * off];
  });
}

export const polylinePath = (pts: readonly XY[]) => pts.map((p, i) => `${i ? "L" : "M"}${f(p[0])},${f(p[1])}`).join("");
