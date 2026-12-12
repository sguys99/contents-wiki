// 도구 빌드 배치 (04 3.2 표 "도구", 시안 graph-v2/v2/graph.js ringLayout). 화면 크기와 관계없는 값만:
// 고리 위 칸 위치(0~1 비율), 사람 칸 범위, 갈래 허브, 태그 평균 방향. 반지름 R과 태그 겹침 풀기, 나무는 브라우저(tool-geom.ts).
// 칸: 빈 구간(게시물 없는 제품) 5 + 틈 2.2 + 왼쪽 갈래 사람들(사이 0.7) + 틈 2.2 + 오른쪽 갈래 + 틈 2.2, 빈 구간 가운데가 6시.
import type { BuildGraph } from "./build.ts";
import type { ToolLayout, XY } from "./types.ts";
import { familyJoints } from "./layout-map.ts";
import { TOOL, r4, toolAngle } from "./consts.ts";
export { TOOL, toolAngle };


export interface ToolLayoutFull extends ToolLayout {
  /** 칸 전체 길이(칸 단위) */
  total: number;
  /** 빈 구간 [시작, 끝] 비율 */
  empty: [number, number];
  /** 갈래 칸 범위 [시작, 끝] 비율 */
  famSpan: Record<string, [number, number]>;
}


export function layoutTool(g: BuildGraph): ToolLayoutFull {
  const slots: Record<string, number> = {};
  const spanU: Record<string, [number, number]> = {};
  const famU: Record<string, [number, number]> = {};
  let s = TOOL.empty + TOOL.gap;
  const fams = [...g.data.families].sort((a, b) => a.side - b.side);
  for (const fam of fams) {
    const f0 = s;
    familyJoints(g, fam.key).forEach((j, i) => {
      if (i) s += TOOL.between;
      const g0 = s;
      for (const p of j.posts) {
        slots[p] = s + 0.5;
        s += 1;
      }
      spanU[j.id] = [g0 + 0.5, s - 0.5];
      slots[j.id] = (g0 + s) / 2;
    });
    famU[fam.key] = [f0, s];
    slots[`fam:${fam.key}`] = (f0 + s) / 2;
    s += TOOL.gap;
  }
  const total = s;
  const R = (u: number) => r4(u / total);
  const slot: Record<string, number> = {};
  for (const [k, v] of Object.entries(slots)) slot[k] = R(v);
  const span: Record<string, [number, number]> = {};
  for (const [k, [a, b]] of Object.entries(spanU)) span[k] = [R(a), R(b)];
  const famSpan: Record<string, [number, number]> = {};
  for (const [k, [a, b]] of Object.entries(famU)) famSpan[k] = [R(a), R(b)];
  const L = { empty: [R(0.4), R(TOOL.empty - 0.4)] as [number, number] };

  // 태그: 붙은 게시물 각도의 평균 방향(길이 1 이하 벡터: 두루 붙으면 짧다)
  const tagDir: Record<string, XY> = {};
  const bytag = new Map<string, string[]>();
  for (const [s1, t, kind] of g.data.edges) if (kind === "tagged") (bytag.get(t) ?? bytag.set(t, []).get(t)!).push(s1);
  for (const n of g.data.nodes) {
    if (n.kind !== "tag") continue;
    const ps = (bytag.get(n.id) ?? []).filter((p) => slot[p] != null);
    let vx = 0;
    let vy = 0;
    for (const p of ps) {
      const a = toolAngle(L, slot[p]);
      vx += Math.cos(a);
      vy += Math.sin(a);
    }
    tagDir[n.id] = [r4(vx / (ps.length || 1)), r4(vy / (ps.length || 1))];
  }
  return { slot, span, tagDir, total: r4(total), empty: L.empty, famSpan };
}
