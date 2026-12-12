// 그래프 보기 계약 (04 6절). 공통부(main.ts)가 데이터·주소·패널·목록·찾기·Esc·확대 단추를 맡고,
// 보기(views/sky.ts, map.ts, tool.ts)는 판 하나를 그리고 노드 고름을 ctx.select로 알린다. 보기마다 동적 import()로 따로 불러온다(13절).
//
// 보기가 지킬 것
// - ctx.stage 안에만 그린다. 공통 단추(움직임 멈추기, 확대·축소·맞춤)는 공통부가 판 위에 둔다.
// - 노드 초점: 로빙 tabindex(보이는 노드 중 하나만 tabindex=0). 화살표는 nav.ts nearestInDir(화면 좌표), Enter·Space는 ctx.select(id).
//   Esc, +·=·-·0·Home, /는 공통부가 받는다(보기는 이 키를 막지 않는다).
// - 가리킴 이웃 강조는 보기가 model.related로 직접. 고름·제품 모드·주제·필터는 update(state, prev)로 받는다.
// - 움직임: ctx.motion.reduced면 들어오기·흐름·숨·스프링 없이 같은 그림. still이면 숨·흐름만 멈춘다(17절).
//   firstEnter면 들어오기 연출을 한다(세션에 한 번, 기록은 공통부). 탭이 숨으면 requestAnimationFrame을 멈춘다.
// - 데이터 글자(이름·태그)는 JS에 상수로 두지 않는다(14절). 화면 문구는 짧게.
import type { GraphModel } from "../../lib/graph/model.ts";
import type { GraphState, ViewName } from "../../lib/graph/url.ts";

export interface Motion {
  /** prefers-reduced-motion: reduce */
  readonly reduced: boolean;
  /** "움직임 멈추기"가 눌림(움직임 줄이기 설정이면 늘 true) */
  readonly still: boolean;
  /** 이 보기의 들어오기 연출을 이번 세션에 아직 안 했다(마운트 때 값. 연출 기록은 공통부가 한다) */
  readonly firstEnter: boolean;
}

export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ViewContext {
  name: ViewName;
  /** 판. 보기는 이 안에만 그린다(빈 요소로 넘어온다, position: relative, 크기는 CSS) */
  stage: HTMLElement;
  /** 막대 안 보기 전용 칸(도구의 형식·구간 칩). 다른 보기에서는 비어 있고 숨긴다 */
  barSlot: HTMLElement;
  model: GraphModel;
  motion: Motion;
  /** 사이트 기준 경로(끝 /). 링크는 노드 href를 그대로 쓴다 */
  base: string;
  /** 파생본 주소: media("abc…", "d160.webp") → /contents-wiki-site/m/abc…-d160.webp */
  media(id: string, variant: string): string;
  getState(): Readonly<GraphState>;
  /**
   * 노드 고르기(패널 열기). 게시물 있는 제품이면 제품 모드(focus = 갈래), 태그면 주제 모드, null이면 고름 풀기.
   * 공통부가 주소·패널·목록을 맞춘 뒤 update를 부른다
   */
  select(id: string | null): void;
  /** 상태 바꾸기(제품 모드 나가기 focus: null, 주제 모드, 도구 필터). 공통부가 주소를 쓰고 update를 부른다 */
  setState(patch: Partial<Pick<GraphState, "focus" | "topic" | "fmt" | "period" | "node" | "panel">>): void;
  /** aria-live 한 줄(04 10절) */
  announce(text: string): void;
  /** 판 위를 덮는 공통 요소(상세 패널, 바닥 시트)의 판 기준 여백(px). 화면 맞춤·노드 밀기에 더한다 */
  insets(): Insets;
  /** 움직임 설정·멈추기 단추가 바뀌면 부른다 */
  onMotion(cb: (m: Motion) => void): void;
}

export interface ViewHandle {
  /** 상태가 바뀜(고름·제품 모드·주제·필터·패널). prev와 비교해 전환 연출 */
  update(state: Readonly<GraphState>, prev: Readonly<GraphState>): void;
  /** 그 노드에 키보드 초점(패널을 닫은 뒤·찾기에서 고른 뒤). 화면에 들어오게 민다 */
  focusNode(id: string): void;
  /** 확대(1.4)·축소(1/1.4) */
  zoom(factor: number): void;
  /** 화면 맞춤(04 6.3) */
  fit(): void;
  /** 판 크기나 insets가 바뀜 */
  resize(): void;
  /** 다른 보기로 갈 때. 이벤트·타이머·rAF를 모두 푼다. DOM은 공통부가 비운다 */
  destroy(): void;
  /** 시험 훅: 진행 중 움직임을 끝 상태로(스크린샷용, 04 8절 window 훅) */
  settle?(): void;
}

export type MountView = (ctx: ViewContext) => ViewHandle;
