// 지도 빌드 배치 (04 3.2 표 "지도", 시안 graph-v2/v1/ink.js layoutMap·layoutFocus·layoutTagsPos).
// 관계 지도: 가운데 제품 줄기, 갈래 side(-1 왼쪽, +1 오른쪽)에 사람 가지점과 게시물 잎. 제품 펼침(갈래마다): 왼쪽 → 오른쪽 표.
// 주제: 51개 낱말을 가운데 띠에(쏠림 × 235, 건수 순위로 세로), 겹침 풀기 700회. 갈래는 데이터(side)로만 가른다(15절 9).
import type { BuildGraph } from "./build.ts";
import { personPostOrder } from "./build.ts";
import type { MapLayout, PostNode, ProductNode, TagNode, XY } from "./types.ts";
import { MAP, jointId, r1, r1xy, tagFont } from "./consts.ts";
export { MAP, jointId, tagFont };


/** 갈래 자리별 제품 y(위 → 아래), 줄기 조절점, 합류점(제품이 둘 이상일 때) */
const MAP_SLOTS: Record<number, { prodY: number[]; trunk: XY; conf?: XY }> = {
  [-1]: { prodY: [-160], trunk: [-206, -30] },
  [1]: { prodY: [0, 146], trunk: [196, 74], conf: [118, 74] },
};
/** 게시물 없는 제품: 줄기 아래 두 줄 두 칸(∓26, 346·404) */
const EMPTY_XY: XY[] = [
  [-26, 346],
  [26, 346],
  [-26, 404],
  [26, 404],
];

export interface MapCtl {
  trunk: XY;
  conf?: XY;
}
export interface MapLayoutFull extends MapLayout {
  /** 갈래별 줄기 조절점(관계 지도) */
  ctl: Record<string, MapCtl>;
  /** 갈래별 줄기 조절점(펼침) */
  focusCtl: Record<string, MapCtl>;
  /** 주제 낱말 글자 크기(px) */
  topicFont: Record<string, number>;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 갈래의 가지점(사람 순서)과 그 사람 게시물(사람 안 순서) */
export function familyJoints(g: BuildGraph, famKey: string): Array<{ id: string; person: string; posts: string[] }> {
  const fam = g.data.families.find((f) => f.key === famKey)!;
  return fam.people.map((person) => ({
    id: jointId(person, famKey),
    person,
    posts: personPostOrder(
      g,
      fam.posts.filter((p) => (g.node.get(p) as PostNode).influencer === person),
    ),
  }));
}

function columnRows(joints: ReturnType<typeof familyJoints>) {
  const rows = new Map<string, number>();
  const jy = new Map<string, number>();
  let y = 0;
  for (const j of joints) {
    const start = y;
    for (const p of j.posts) {
      rows.set(p, y);
      y += MAP.row;
    }
    jy.set(j.id, (start + y - MAP.row) / 2);
    y += MAP.gap;
  }
  const h = y - MAP.gap - MAP.row;
  return { rows, jy, shift: -h / 2 };
}

export function layoutMap(g: BuildGraph): MapLayoutFull {
  const key = (id: string) => g.keyOf.get(id) ?? id;
  const pos: Record<string, XY> = {};
  const focus: Record<string, Record<string, XY>> = {};
  const ctl: Record<string, MapCtl> = {};
  const focusCtl: Record<string, MapCtl> = {};
  for (const fam of g.data.families) {
    const slot = MAP_SLOTS[fam.side];
    if (!slot) throw new Error(`지도 자리 표에 갈래 자리 ${fam.side}가 없습니다(04 3.4)`);
    const dir = fam.side;
    const joints = familyJoints(g, fam.key);
    const { rows, jy, shift } = columnRows(joints);
    for (const [id, y] of rows) pos[id] = r1xy(dir * MAP.xLeaf, y + shift);
    for (const [id, y] of jy) pos[id] = r1xy(dir * MAP.xJoint, y + shift);
    fam.products.forEach((id, i) => (pos[id] = r1xy(0, slot.prodY[i] ?? slot.prodY[0] + i * 146)));
    ctl[fam.key] = { trunk: slot.trunk, ...(slot.conf ? { conf: slot.conf } : {}) };

    // 펼침: 제품 -640, 가지점 -318, 잎 -196, 줄기 (-470, py+120)
    const f: Record<string, XY> = {};
    for (const [id, y] of rows) f[id] = r1xy(-196, y + shift);
    for (const [id, y] of jy) f[id] = r1xy(-318, y + shift);
    const py = shift + 70;
    const ys = fam.products.length === 1 ? [py] : fam.products.map((_, i) => py - 30 + i * 126);
    fam.products.forEach((id, i) => (f[id] = r1xy(-640, ys[i])));
    focus[fam.key] = f;
    focusCtl[fam.key] = { trunk: r1xy(-470, py + 120), ...(fam.products.length > 1 ? { conf: r1xy(-536, py + 40) } : {}) };
  }
  const empty = (g.data.nodes.filter((n) => n.kind === "product" && !(n as ProductNode).family) as ProductNode[]).map((n) => n.id).sort((a, b) => cmp(key(a), key(b)));
  empty.forEach((id, i) => {
    const b = EMPTY_XY[i % 4];
    pos[id] = r1xy(b[0], b[1] + Math.floor(i / 4) * 116);
  });

  // 주제 낱말
  const side = new Map(g.data.families.map((f) => [f.key, f.side]));
  const tags = g.data.nodes.filter((n) => n.kind === "tag") as TagNode[];
  const lean = (t: TagNode) => Object.entries(t.by).reduce((s, [k, n]) => s + (side.get(k) ?? 0) * n, 0) / Math.max(1, t.count);
  const order = [...tags].sort((a, b) => b.count - a.count || Math.abs(lean(a)) - Math.abs(lean(b)) || cmp(key(a.id), key(b.id)));
  const rank = new Map(order.map((t, i) => [t.id, i]));
  const k = 0.74;
  const items = order.map((t) => {
    const fs = tagFont(t.count);
    const len = Array.from(t.name).length;
    const w = (len * fs * 1.04 + (t.avoid ? 20 : 0)) / k;
    const h = (fs * 1.45 + (t.avoid ? 18 : 0)) / k;
    const x0 = lean(t) * 235;
    return { t, x: x0, x0, y: -410 + (rank.get(t.id)! / Math.max(1, tags.length - 1)) * 830, w, h };
  });
  for (let it = 0; it < 700; it++) {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const ox = (a.w + b.w) / 2 + 10 - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + 2 - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) {
          if (oy < ox * 0.9) {
            const s = ((a.y < b.y ? -1 : 1) * oy) / 2;
            a.y += s;
            b.y -= s;
          } else {
            const s = ((a.x < b.x ? -1 : 1) * ox) / 2;
            a.x += s * 0.6;
            b.x -= s * 0.6;
          }
        }
      }
    }
    for (const a of items) {
      a.x += (a.x0 - a.x) * 0.04;
      a.x = Math.max(-330 + a.w / 2, Math.min(330 - a.w / 2, a.x));
      a.y = Math.max(-420, Math.min(430, a.y));
    }
  }
  const topic: Record<string, XY> = {};
  const topicFont: Record<string, number> = {};
  for (const a of items) {
    topic[a.t.id] = r1xy(a.x, a.y);
    topicFont[a.t.id] = r1(tagFont(a.t.count));
  }
  return { pos, focus, topic, ctl, focusCtl, topicFont };
}

/** 주제 낱말 상자(겹침 검사용, 배율 0.74 기준) */
export function topicBoxes(L: MapLayoutFull, tags: TagNode[]) {
  return tags.map((t) => {
    const fs = L.topicFont[t.id];
    const [x, y] = L.topic[t.id];
    const w = (Array.from(t.name).length * fs * 1.04 + (t.avoid ? 20 : 0)) / 0.74;
    const h = (fs * 1.45 + (t.avoid ? 18 : 0)) / 0.74;
    return { id: t.id, x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 };
  });
}
