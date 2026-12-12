// 배치 상수와 반올림 (04 3.2 표). 빌드 배치(layout-*.ts)와 브라우저 보기가 같이 쓴다. node 모듈 없음(브라우저 묶음에 들어감).
import type { XY } from "./types.ts";

export const r1 = (v: number) => Math.round(v * 10) / 10 + 0;
export const r1xy = (x: number, y: number): XY => [r1(x), r1(y)];
/** 비율·각도 값은 소수 넷째 자리 */
export const r4 = (v: number) => Math.round(v * 1e4) / 1e4 + 0;

/** 별자리 */
export const SKY = {
  gapDeg: 18,
  postR: 17,
  /** 제품 하나인 갈래의 별 반지름, 둘이면 SKY.prodR2(중심 ±30) */
  prodR1: 36,
  prodR2: 28,
  prodOff: 30,
  personR: 3.2,
  topR: 8,
  topY: -372,
  topX: [-335, -195, -15, 165, 305],
  bridgeX: -29,
  bridgeY0: -110,
  bridgeDy: 105,
  /** 이웃 사람 최소 간격(px), 각도 밀기 횟수 */
  personGap: 30,
  pushIters: 80,
} as const;

/** 지도: 행 22px, 사람 묶음 사이 6px, 가지점 x ±392, 잎 x ±584, 묶음 beta */
export const MAP = { row: 22, gap: 6, xJoint: 392, xLeaf: 584, beta: 0.86, betaHot: 0.97 } as const;
export const jointId = (person: string, fam: string) => `${person}|${fam}`;
export const tagFont = (count: number) => 13 + 9 * Math.sqrt(Math.max(0, count - 2) / 27);

/** 도구: 빈 구간 5, 틈 2.2, 사람 사이 0.7(칸 단위) */
export const TOOL = { empty: 5, gap: 2.2, between: 0.7 } as const;
/** 비율 → 각도(라디안, 0 = 3시, 시계 방향). 빈 구간 가운데가 6시(π/2) */
export const toolAngle = (L: { empty: [number, number] }, ratio: number) => Math.PI / 2 + (ratio - (L.empty[0] + L.empty[1]) / 2) * 2 * Math.PI;
