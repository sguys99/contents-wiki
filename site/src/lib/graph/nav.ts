// 키보드 공간 이동과 이름표 자리 잡기 (04 5·10절). 세 보기 공통. node 모듈 없음.

export type Dir = "left" | "right" | "up" | "down";
export interface Pt {
  id: string;
  x: number;
  y: number;
}

/** 화살표 키 → 방향 */
export const ARROW: Record<string, Dir> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

/**
 * 화면 방향으로 가장 가까운 노드(04 10절): 점수 = 주축 거리 + 2.2 × 옆 거리, 옆 거리가 주축의 1.6배를 넘으면 제외.
 * 엣지를 따라가지 않는다. 좌표는 화면 좌표. 같은 점수면 입력 순서(보기 순서)가 앞선 것
 */
export function nearestInDir(from: Pt, cands: readonly Pt[], dir: Dir): string | null {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const c of cands) {
    if (c.id === from.id) continue;
    const dx = c.x - from.x;
    const dy = c.y - from.y;
    const main = dir === "right" ? dx : dir === "left" ? -dx : dir === "down" ? dy : -dy;
    const side = Math.abs(dir === "left" || dir === "right" ? dy : dx);
    if (main <= 0.5) continue;
    if (side > main * 1.6) continue;
    const score = main + 2.2 * side;
    if (score < bestScore) {
      bestScore = score;
      best = c.id;
    }
  }
  return best;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelReq {
  id: string;
  /** 노드 중심(화면 좌표)과 반지름 */
  x: number;
  y: number;
  r: number;
  /** 이름표 상자 크기 */
  w: number;
  h: number;
  /** 우선순위(04 5절: 고른 100, 가리킨 90, 이웃 80, 검색 70, 게시물 있는 제품 60, 회사 50, 빈 제품 40, 사람 20+게시물 수, 게시물 10+좋아요 비율) */
  pri: number;
  /** 겹쳐도 단다(고른 노드) */
  force?: boolean;
  /** 시도할 자리 순서. 기본 오른쪽 → 왼쪽 → 위 → 아래 */
  sides?: Side[];
}

export type Side = "r" | "l" | "t" | "b";
export interface Placed extends Box {
  id: string;
  side: Side;
}

const hit = (a: Box, b: Box, m: number) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

/**
 * 이름표 자리 잡기(04 5절): 노드 원 상자를 먼저 막고, 우선순위 순으로 오른쪽 → 왼쪽 → 위 → 아래.
 * 다른 이름표·막힌 상자·판 가장자리(margin 4px)와 겹치면 다음 자리, 모두 막히면 뺀다. force는 첫 자리에 그대로 단다.
 * nodes: 이름표가 피할 노드 원(이름표를 다는 노드 자신은 빼고 본다)
 */
export function placeLabels(
  reqs: readonly LabelReq[],
  opts: { width: number; height: number; margin?: number; gap?: number; nodes?: readonly { id: string; x: number; y: number; r: number }[]; blocked?: readonly Box[] },
): Placed[] {
  const m = opts.margin ?? 4;
  const gap = opts.gap ?? 4;
  const taken: Box[] = [...(opts.blocked ?? [])];
  const nodeBoxes = (opts.nodes ?? []).map((n) => ({ id: n.id, x: n.x - n.r, y: n.y - n.r, w: n.r * 2, h: n.r * 2 }));
  const out: Placed[] = [];
  const order = [...reqs].sort((a, b) => b.pri - a.pri);
  for (const q of order) {
    const sides = q.sides ?? ["r", "l", "t", "b"];
    let placed: Placed | null = null;
    for (const side of sides) {
      const box: Placed =
        side === "r"
          ? { id: q.id, side, x: q.x + q.r + gap, y: q.y - q.h / 2, w: q.w, h: q.h }
          : side === "l"
            ? { id: q.id, side, x: q.x - q.r - gap - q.w, y: q.y - q.h / 2, w: q.w, h: q.h }
            : side === "t"
              ? { id: q.id, side, x: q.x - q.w / 2, y: q.y - q.r - gap - q.h, w: q.w, h: q.h }
              : { id: q.id, side, x: q.x - q.w / 2, y: q.y + q.r + gap, w: q.w, h: q.h };
      if (q.force) {
        placed = box;
        break;
      }
      if (box.x < m || box.y < m || box.x + box.w > opts.width - m || box.y + box.h > opts.height - m) continue;
      if (taken.some((t) => hit(box, t, 2))) continue;
      if (nodeBoxes.some((n) => n.id !== q.id && hit(box, n, 0))) continue;
      placed = box;
      break;
    }
    if (placed) {
      taken.push(placed);
      out.push(placed);
    }
  }
  return out;
}

/** 글자 줄임(12자, 375에서 8자 등): 넘으면 앞부분 + "…" */
export const clip = (s: string, n: number) => (Array.from(s).length > n ? `${Array.from(s).slice(0, n - 1).join("")}…` : s);
