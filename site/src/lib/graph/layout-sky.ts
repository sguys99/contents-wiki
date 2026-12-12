// 별자리 빌드 배치 (04 3.2 표 "별자리", 시안 graph-v2/v3/v3.js layout()).
// 갈래마다 별자리 하나: 게시물은 12시에서 시계 방향 게시일 순(구간 사이 틈 18°, 반지름 r1·r2 번갈아),
// 사람은 자기 게시물 각도의 원형 평균에서 바깥 고리 rInf, 두 갈래 사람은 두 별자리 사이, 위쪽 한 줄에 회사와 게시물 없는 제품.
// 자리는 갈래의 side(데이터)로 정한다. slug 글자로 가르지 않는다(15절 9). 가로판 land, 세로판(375) port 두 벌.
import type { BuildGraph } from "./build.ts";
import type { InfluencerNode, PostNode, ProductNode, SkyLayout, SkySector, XY } from "./types.ts";
import { SKY, r1xy, r4 } from "./consts.ts";
export { SKY };

/** 갈래 자리(side)별 별자리 값. 셋째 갈래가 생기면 여기에 자리를 더한다(18절 1) */
const SKY_SLOTS: Record<number, { land: XY; port: XY; r1: number; r2: number; rInf: number }> = {
  [-1]: { land: [-360, 10], port: [0, -330], r1: 148, r2: 190, rInf: 262 },
  [1]: { land: [330, 0], port: [0, 340], r1: 166, r2: 212, rInf: 292 },
};

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function layoutSky(g: BuildGraph): SkyLayout {
  const key = (id: string) => g.keyOf.get(id) ?? id;
  const land: Record<string, XY> = {};
  const port: Record<string, XY> = {};
  const sectors: SkyLayout["sectors"] = {};
  const centers: SkyLayout["centers"] = {};
  const ang = new Map<string, number>();
  const radius = new Map<string, number>();
  const place = (id: string, a: number, r: number, c: { land: XY; port: XY }) => {
    land[id] = r1xy(c.land[0] + Math.cos(a) * r, c.land[1] + Math.sin(a) * r);
    port[id] = r1xy(c.port[0] + Math.cos(a) * r, c.port[1] + Math.sin(a) * r);
  };

  for (const fam of g.data.families) {
    const slot = SKY_SLOTS[fam.side];
    if (!slot) throw new Error(`별자리 자리 표에 갈래 자리 ${fam.side}가 없습니다(04 3.4)`);
    const posts = fam.posts.map((id) => g.node.get(id) as PostNode);
    const periods = [...new Set(posts.map((p) => p.period))].sort((a, b) => a - b);
    // 성장 규칙(3.4): 게시물 원 지름 34 + 틈 4, 두 겹 고리
    const free = 1 - (SKY.gapDeg * periods.length) / 360;
    const r1 = Math.max(slot.r1, Math.ceil(((posts.length / 2) * 38) / (2 * Math.PI * free)));
    const r2 = r1 + (slot.r2 - slot.r1);
    const rInf = r2 + (slot.rInf - slot.r2);
    const c = { land: slot.land, port: slot.port };
    centers[fam.key] = { land: slot.land, port: slot.port, r1, r2, rInf };

    const step = (360 - SKY.gapDeg * periods.length) / posts.length;
    let deg = -90 + SKY.gapDeg / 2;
    let k = 0;
    const secs: SkySector[] = [];
    for (const per of periods) {
      const group = posts.filter((p) => p.period === per);
      const a0 = deg;
      group.forEach((p, j) => {
        const a = ((deg + (j + 0.5) * step) * Math.PI) / 180;
        const r = k % 2 ? r2 : r1;
        ang.set(p.id, a);
        radius.set(p.id, r);
        place(p.id, a, r, c);
        k++;
      });
      deg += group.length * step;
      secs.push({ period: per, a0: r4((a0 * Math.PI) / 180), a1: r4((deg * Math.PI) / 180), n: group.length });
      deg += SKY.gapDeg;
    }
    sectors[fam.key] = secs;

    // 제품 별: 하나면 가운데, 여럿이면 가로로 ±prodOff
    const prods = fam.products;
    prods.forEach((id, i) => {
      const dx = prods.length === 1 ? 0 : (i - (prods.length - 1) / 2) * SKY.prodOff * 2;
      land[id] = r1xy(slot.land[0] + dx, slot.land[1]);
      port[id] = r1xy(slot.port[0] + dx, slot.port[1]);
    });

    // 사람(이 갈래만): 원형 평균 각도, 정렬은 각도 → 내부 키, 최소 간격이 되게 80회 밀기
    const people = fam.people.map((id) => g.node.get(id) as InfluencerNode).filter((p) => !p.bridge);
    const pa = people.map((p) => {
      let sx = 0;
      let sy = 0;
      for (const pid of fam.posts) {
        if ((g.node.get(pid) as PostNode).influencer !== p.id) continue;
        sx += Math.cos(ang.get(pid)!);
        sy += Math.sin(ang.get(pid)!);
      }
      return { id: p.id, a: Math.atan2(sy, sx) };
    });
    pa.sort((a, b) => a.a - b.a || cmp(key(a.id), key(b.id)));
    const minGap = SKY.personGap / rInf;
    for (let it = 0; it < SKY.pushIters; it++) {
      for (let j = 0; j < pa.length; j++) {
        const a = pa[j];
        const b = pa[(j + 1) % pa.length];
        let d = b.a - a.a;
        if (j === pa.length - 1) d += Math.PI * 2;
        if (d < minGap) {
          const m = (minGap - d) / 2;
          a.a -= m;
          b.a += m;
        }
      }
    }
    pa.forEach((p, j) => place(p.id, p.a, rInf + (j % 2 ? 14 : 0), c));
  }

  // 두 갈래 사람: 두 별자리 사이 세로 줄(세로판은 가로 줄). 순서 = 게시물 평균 y → 내부 키
  const bridges = (g.data.nodes.filter((n) => n.kind === "influencer" && n.bridge) as InfluencerNode[]).map((p) => {
    const ys = g.data.nodes.filter((n) => n.kind === "post" && n.influencer === p.id).map((n) => land[n.id][1]);
    return { id: p.id, y: ys.reduce((s, v) => s + v, 0) / ys.length };
  });
  bridges.sort((a, b) => a.y - b.y || cmp(key(a.id), key(b.id)));
  bridges.forEach((b, i) => {
    land[b.id] = r1xy(SKY.bridgeX, SKY.bridgeY0 + i * SKY.bridgeDy);
    port[b.id] = r1xy(-110 + i * 110, -10);
  });

  // 위쪽 한 줄: 게시물 없는 제품(내부 키 순) 가운데에 회사
  const empty = (g.data.nodes.filter((n) => n.kind === "product" && !(n as ProductNode).family) as ProductNode[]).map((n) => n.id).sort((a, b) => cmp(key(a), key(b)));
  const company = g.data.nodes.filter((n) => n.kind === "company").map((n) => n.id);
  const row = [...empty.slice(0, Math.ceil(empty.length / 2)), ...company, ...empty.slice(Math.ceil(empty.length / 2))];
  const xs = row.length === SKY.topX.length ? [...SKY.topX] : row.map((_, i) => SKY.topX[0] + ((SKY.topX[4] - SKY.topX[0]) * i) / Math.max(1, row.length - 1));
  const first = g.data.families.find((f) => f.side === -1) ?? g.data.families[0];
  const portTop = first ? centers[first.key].port[1] - centers[first.key].rInf - 80 : SKY.topY;
  row.forEach((id, i) => {
    land[id] = r1xy(xs[i], SKY.topY);
    port[id] = r1xy(xs[i] * 0.52, portTop);
  });

  return { land, port, sectors, centers };
}

