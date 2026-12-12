// 갈래 자리 표 (04 3.4). 갈래 = 게시물에 함께 붙는 제품끼리의 연결 요소. 빌드가 계산하고 이 표로 키·자리를 붙인다.
// 표에 없는 갈래(발사믹에 게시물이 생기는 경우)나 두 자리에 걸친 갈래가 생기면 빌드가 실패한다(18절 1·2).
// 사람이 자리(지도 좌우, 별자리 중심, 도구 호 순서)를 정해 이 표에 넣는다. node 모듈 없음.

export interface FamilySlot {
  key: string;
  /** 제품 slug(자리 표 순서 = 그리는 순서) */
  products: string[];
  /** 지도 좌우: -1 왼쪽, +1 오른쪽 */
  side: number;
}

export const FAMILY_SLOTS: FamilySlot[] = [
  { key: "T", products: ["trofico-4drops"], side: -1 },
  { key: "V", products: ["vassilakis-eg200", "vassilakis-mg200"], side: 1 },
];

/**
 * 제품 slug → 데이터 색 토큰 이름(--data-{tone}, 별자리 방은 --g-room-{tone}). 게시물이 없는 제품은 색 없음(점선).
 * 색은 데이터가 아니라 디자인 토큰이라 이 표에 둔다(04 4.1)
 */
export const PRODUCT_TONE: Record<string, string> = {
  "trofico-4drops": "trofico",
  "vassilakis-eg200": "eg200",
  "vassilakis-mg200": "mg200",
};

export class FamilyError extends Error {
  override name = "FamilyError";
}

/**
 * 게시물 → 제품 목록에서 연결 요소를 구하고 자리 표와 맞춘다.
 * 돌려주는 값: 제품 slug → 갈래 키. 요소의 제품이 모두 한 자리 안에 있어야 한다.
 */
export function familiesOf(postProducts: string[][], slots = FAMILY_SLOTS): { of: Map<string, string>; warnings: string[] } {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  for (const ps of postProducts) {
    for (const p of ps) if (!parent.has(p)) parent.set(p, p);
    for (let i = 1; i < ps.length; i++) {
      const a = find(ps[0]);
      const b = find(ps[i]);
      if (a !== b) parent.set(a < b ? b : a, a < b ? a : b);
    }
  }
  const comps = new Map<string, string[]>();
  for (const p of [...parent.keys()].sort()) {
    const r = find(p);
    comps.set(r, [...(comps.get(r) ?? []), p]);
  }
  const of = new Map<string, string>();
  const warnings: string[] = [];
  for (const members of comps.values()) {
    const hit = slots.filter((s) => members.some((m) => s.products.includes(m)));
    if (hit.length === 0) throw new FamilyError(`갈래 자리 표에 없는 제품 묶음: ${members.join(", ")} (site/src/lib/graph/families.ts에 자리를 정해 넣는다, 04 3.4)`);
    if (hit.length > 1) {
      warnings.push(`두 갈래에 걸친 게시물이 생겼습니다: ${members.join(", ")} (04 3.4, 18절 2)`);
      throw new FamilyError(`한 게시물이 여러 갈래(${hit.map((h) => h.key).join(", ")})에 걸칩니다: ${members.join(", ")}`);
    }
    const extra = members.filter((m) => !hit[0].products.includes(m));
    if (extra.length) throw new FamilyError(`갈래 ${hit[0].key} 자리 표에 없는 제품: ${extra.join(", ")}`);
    for (const m of members) of.set(m, hit[0].key);
  }
  return { of, warnings };
}
