// 보기별 빌드 배치 (04 3절). 화면 크기와 관계없는 값만 계산한다. 난수 없음, 반복 횟수 고정, 동점은 내부 키(3.3).
// 좌표는 소수 한 자리로 반올림한다. 각 보기의 계산은 layout-sky.ts·layout-map.ts·layout-tool.ts.
import type { BuildGraph } from "./build.ts";
import type { GraphLayout, XY } from "./types.ts";
import { layoutSky } from "./layout-sky.ts";
import { layoutMap } from "./layout-map.ts";
import { layoutTool } from "./layout-tool.ts";

export { r1, r1xy, r4 } from "./consts.ts";

export function computeLayout(g: BuildGraph): GraphLayout {
  return { input: "", sky: layoutSky(g), map: layoutMap(g), tool: layoutTool(g) };
}
