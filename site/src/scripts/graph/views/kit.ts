// 세 보기가 같이 쓰는 판 도구: 카메라(세계 ↔ 화면), 끌기·휠·핀치, rAF 고리(탭이 숨으면 멈춤), 노드 단추 목록(로빙 tabindex, 화살표).
// 보기 묶음마다 이 모듈이 따로 들어가지 않게 공통 청크로 나뉜다(vite가 공유 모듈을 한 번만 싣는다).
import { ARROW, nearestInDir, type Pt } from "../../../lib/graph/nav.ts";
import { ariaLabel, type GraphModel } from "../../../lib/graph/model.ts";

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeIO = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const K_MIN = 0.2;
export const K_MAX = 3;
export const narrowNow = () => matchMedia("(max-width: 45rem)").matches;
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** CSS 변수 값(계산된 색). 보기는 색을 JS에 적지 않고 토큰에서 읽는다 */
export function tokens(el: Element, names: readonly string[]): Record<string, string> {
  const cs = getComputedStyle(el);
  return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(`--${n}`).trim()]));
}

/** "#rrggbb" 또는 "rgb(…)" → [r, g, b] */
export function rgbOf(c: string): [number, number, number] {
  if (c.startsWith("#")) {
    const h = c.length === 4 ? c.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : c;
    return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const m = c.match(/[\d.]+/g) ?? ["0", "0", "0"];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}
export const rgba = (c: string, a: number) => {
  const [r, g, b] = rgbOf(c);
  return `rgba(${r},${g},${b},${a})`;
};

/** FNV-1a → 0~1 (움직임 위상 전용, 좌표에 쓰지 않음, 04 3.3) */
export function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export interface Cam {
  x: number;
  y: number;
  k: number;
  /** 화면 기준점(세계 x,y가 놓이는 화면 좌표) */
  ox: number;
  oy: number;
}
export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 카메라: 세계 좌표 (x,y)가 화면 (ox,oy)에 배율 k로 놓인다. 이동은 3차 ease-in-out, 배율은 로그 보간(17절) */
export class Camera {
  c: Cam = { x: 0, y: 0, k: 1, ox: 0, oy: 0 };
  private from: Cam | null = null;
  private to: Cam | null = null;
  private t0 = 0;
  private dur = 0;
  sx = (x: number) => (x - this.c.x) * this.c.k + this.c.ox;
  sy = (y: number) => (y - this.c.y) * this.c.k + this.c.oy;
  wx = (X: number) => (X - this.c.ox) / this.c.k + this.c.x;
  wy = (Y: number) => (Y - this.c.oy) / this.c.k + this.c.y;
  get moving() {
    return !!this.to;
  }
  set(to: Cam, dur = 0, now = performance.now()) {
    if (dur <= 0) {
      this.c = { ...to };
      this.to = null;
      return;
    }
    this.from = { ...this.c };
    this.to = { ...to };
    this.t0 = now;
    this.dur = dur;
  }
  /** 진행 중 이동을 한 걸음. 움직였으면 true */
  step(now: number): boolean {
    if (!this.to || !this.from) return false;
    const t = easeIO(clamp((now - this.t0) / this.dur, 0, 1));
    const f = this.from;
    const to = this.to;
    this.c = {
      x: lerp(f.x, to.x, t),
      y: lerp(f.y, to.y, t),
      ox: lerp(f.ox, to.ox, t),
      oy: lerp(f.oy, to.oy, t),
      k: Math.exp(lerp(Math.log(f.k), Math.log(to.k), t)),
    };
    if (t >= 1) this.to = null;
    return true;
  }
  finish() {
    if (this.to) this.c = { ...this.to };
    this.to = null;
  }
  /** 상자를 판(W×H) 안 남은 영역(여백 pad, 가장자리 ins)에 맞추는 카메라(6.3) */
  static fit(b: Bounds, W: number, H: number, ins: { left: number; right: number; top: number; bottom: number }, pad: number, kMax = K_MAX): Cam {
    const aw = Math.max(60, W - ins.left - ins.right - 2 * pad);
    const ah = Math.max(60, H - ins.top - ins.bottom - 2 * pad);
    const k = clamp(Math.min(aw / Math.max(1, b.x1 - b.x0), ah / Math.max(1, b.y1 - b.y0)), K_MIN, kMax);
    return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, k, ox: ins.left + (W - ins.left - ins.right) / 2, oy: ins.top + (H - ins.top - ins.bottom) / 2 };
  }
  /** 화면점 (px,py)를 고정한 채 배율 f */
  zoomAt(f: number, px: number, py: number): Cam {
    const k = clamp(this.c.k * f, K_MIN, K_MAX);
    const wx = this.wx(px);
    const wy = this.wy(py);
    return { k, ox: px, oy: py, x: wx, y: wy };
  }
}

/**
 * 끌기(마우스 4px·터치 8px 넘으면 이동), 휠(ctrl 휠 = 트랙패드 핀치), 두 손가락 핀치, 누름(끌기가 아니면 onTap), 가리킴(onHover).
 * 판 요소에 걸고 해제 함수를 돌려준다
 */
export function bindPointer(
  el: HTMLElement,
  cam: Camera,
  on: { change(): void; tap(x: number, y: number, e: PointerEvent): void; hover?(x: number, y: number): void; leave?(): void; input?(): void },
  opts: { pan?: boolean } = {},
): () => void {
  const pts = new Map<number, { x: number; y: number }>();
  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean; touch: boolean } | null = null;
  let pinch: { d: number; k: number } | null = null;
  const rel = (e: { clientX: number; clientY: number }) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    on.input?.();
    const p = rel(e);
    pts.set(e.pointerId, p);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: cam.c.k };
      drag = null;
      return;
    }
    drag = { x: p.x, y: p.y, cx: cam.c.ox, cy: cam.c.oy, moved: false, touch: e.pointerType !== "mouse" };
  };
  const move = (e: PointerEvent) => {
    const p = rel(e);
    if (pts.has(e.pointerId)) pts.set(e.pointerId, p);
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const c = cam.zoomAt((pinch.k * d) / pinch.d / cam.c.k, (a.x + b.x) / 2, (a.y + b.y) / 2);
      cam.set(c);
      on.change();
      return;
    }
    if (drag && pts.has(e.pointerId)) {
      const dx = p.x - drag.x;
      const dy = p.y - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > (drag.touch ? 8 : 4) && opts.pan !== false) {
        drag.moved = true;
        // 포인터가 이미 끝났으면(빠른 손가락 떼기, 합성 이벤트) 브라우저가 NotFoundError를 던진다. 잡지 못해도 끌기는 이어진다(8-6)
        try {
          el.setPointerCapture?.(e.pointerId);
        } catch {
          /* 포인터 없음 */
        }
        el.classList.add("is-dragging");
      }
      if (drag.moved) {
        cam.set({ ...cam.c, ox: drag.cx + dx, oy: drag.cy + dy });
        on.change();
      }
      return;
    }
    if (e.pointerType === "mouse") on.hover?.(p.x, p.y);
  };
  const up = (e: PointerEvent) => {
    const p = rel(e);
    const wasDrag = drag?.moved;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (drag && !wasDrag && pts.size === 0) on.tap(p.x, p.y, e);
    if (pts.size === 0) drag = null;
    el.classList.remove("is-dragging");
  };
  const wheel = (e: WheelEvent) => {
    if (opts.pan === false) return;
    e.preventDefault();
    on.input?.();
    const p = rel(e);
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022));
    cam.set(cam.zoomAt(f, p.x, p.y));
    on.change();
  };
  const leave = () => on.leave?.();
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("pointerleave", leave);
  el.addEventListener("wheel", wheel, { passive: false });
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.removeEventListener("pointerleave", leave);
    el.removeEventListener("wheel", wheel);
  };
}

/** rAF 고리. kick()으로 깨우고, frame이 true를 돌려주면 다음 프레임도 돈다. 탭이 숨으면 멈춘다 */
export function frameLoop(frame: (now: number) => boolean) {
  let raf = 0;
  let dead = false;
  const tick = (now: number) => {
    raf = 0;
    if (dead || document.hidden) return;
    if (frame(now)) raf = requestAnimationFrame(tick);
  };
  const kick = () => {
    if (!raf && !dead && !document.hidden) raf = requestAnimationFrame(tick);
  };
  const vis = () => {
    if (!document.hidden) kick();
  };
  document.addEventListener("visibilitychange", vis);
  return {
    kick,
    stop() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", vis);
    },
  };
}

/**
 * 노드 단추 목록(10절): 판 위 숨긴 단추, 노드마다 하나(보기 순서). 로빙 tabindex, 화살표는 화면 방향 가장 가까운 노드, Enter·Space 고르기.
 * 초점 고리는 보기가 focused()로 그린다
 */
export class NodeButtons {
  el: HTMLElement;
  private btn = new Map<string, HTMLButtonElement>();
  private cur: string | null = null;
  focusedId: string | null = null;
  private m: GraphModel;
  private on: { screen(id: string): Pt | null; select(id: string): void; focus(id: string | null): void };
  constructor(stage: HTMLElement, m: GraphModel, on: NodeButtons["on"], label = "그래프 노드") {
    this.m = m;
    this.on = on;
    this.el = document.createElement("div");
    this.el.className = "gnodes";
    this.el.setAttribute("role", "group");
    this.el.setAttribute("aria-label", label);
    stage.append(this.el);
    this.el.addEventListener("focusin", (e) => {
      const id = (e.target as HTMLElement).dataset.id ?? null;
      this.focusedId = id;
      if (id) this.rove(id);
      this.on.focus(id);
    });
    this.el.addEventListener("focusout", () => {
      queueMicrotask(() => {
        if (!this.el.contains(document.activeElement)) {
          this.focusedId = null;
          this.on.focus(null);
        }
      });
    });
    this.el.addEventListener("click", (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id;
      if (id) this.on.select(id);
    });
    this.el.addEventListener("keydown", (e) => {
      const dir = ARROW[e.key];
      if (!dir || !this.focusedId) return;
      e.preventDefault();
      const from = this.on.screen(this.focusedId);
      if (!from) return;
      const cands: Pt[] = [];
      for (const id of this.btn.keys()) {
        if (id === this.focusedId || this.btn.get(id)!.hidden) continue;
        const p = this.on.screen(id);
        if (p) cands.push(p);
      }
      const next = nearestInDir({ ...from, id: this.focusedId }, cands, dir);
      if (next) this.focus(next);
    });
  }
  /** 단추 목록을 ids(보기 순서)로 맞춘다. 숨은 노드는 hidden */
  sync(ids: string[], visible: (id: string) => boolean) {
    const want = new Set(ids);
    for (const [id, b] of this.btn) if (!want.has(id)) (b.remove(), this.btn.delete(id));
    const frag: HTMLButtonElement[] = [];
    for (const id of ids) {
      let b = this.btn.get(id);
      if (!b) {
        b = document.createElement("button");
        b.type = "button";
        b.className = "gnode";
        b.dataset.id = id;
        b.tabIndex = -1;
        const n = this.m.node.get(id);
        b.setAttribute("aria-label", n ? ariaLabel(this.m, n) : id);
        this.btn.set(id, b);
      }
      b.hidden = !visible(id);
      frag.push(b);
    }
    this.el.replaceChildren(...frag);
    if (!this.cur || !this.btn.has(this.cur) || this.btn.get(this.cur)!.hidden) this.rove(this.first(ids.filter((id) => visible(id))));
    else this.rove(this.cur);
  }
  /** Tab으로 처음 들어올 노드(04 10절): 건수 많은 태그(주제 모드) → 게시물 많은 제품 → 보기 순서 첫 노드. 보기마다 같은 규칙(8-5) */
  private first(vis: string[]): string | null {
    let best: string | null = null;
    let score = -1;
    for (const id of vis) {
      const n = this.m.node.get(id);
      if (!n || (n.kind !== "tag" && n.kind !== "product")) continue;
      const sc = (n.kind === "tag" ? 1e6 : 0) + (n.count ?? 0);
      if (sc > score) (best = id), (score = sc);
    }
    return best ?? vis[0] ?? null;
  }
  setPressed(sel: string | null) {
    for (const [id, b] of this.btn) b.setAttribute("aria-pressed", String(id === sel));
  }
  rove(id: string | null) {
    if (this.cur && this.btn.has(this.cur)) this.btn.get(this.cur)!.tabIndex = -1;
    this.cur = id;
    if (id && this.btn.has(id)) this.btn.get(id)!.tabIndex = 0;
  }
  focus(id: string) {
    const b = this.btn.get(id);
    if (!b) return;
    if (b.hidden) b.hidden = false;
    this.rove(id);
    b.focus({ preventScroll: true });
  }
  has(id: string) {
    return this.btn.has(id) && !this.btn.get(id)!.hidden;
  }
}

/** 글자 폭 재기(캔버스 measureText, 글꼴 문자열별 캐시) */
const measureCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | null = null;
/** 글꼴을 받은 뒤 다시 재도록 잰 값을 비운다 */
export const resetTextW = () => measureCache.clear();
// 글꼴을 받기 전 값(대체 글꼴 폭)이 남지 않게
if (typeof document !== "undefined") void document.fonts?.ready.then(resetTextW);
export function textW(s: string, font: string): number {
  const k = `${font}|${s}`;
  let w = measureCache.get(k);
  if (w == null) {
    measureCtx ??= document.createElement("canvas").getContext("2d")!;
    measureCtx.font = font;
    w = measureCtx.measureText(s).width;
    measureCache.set(k, w);
  }
  return w;
}
/** 폭 px 안에 들게 줄임표 */
export function fitText(s: string, px: number, font: string): string {
  if (textW(s, font) <= px) return s;
  const a = Array.from(s);
  while (a.length > 1 && textW(`${a.join("")}…`, font) > px) a.pop();
  return `${a.join("").trimEnd()}…`;
}
