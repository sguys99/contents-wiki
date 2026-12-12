// 그래프 찾기 (04 8절). 그래프 데이터 안에서만 찾는다(전역 검색 W15와 다름). 결과 8개.
// 이름·짧은 제목·display_name·브랜드 + (posts.vpe가 오면) 블로그·인스타 핸들. NFC, 소문자, 부분 일치.
import { KIND_ORDER, KIND_NAME, type GraphModel } from "./model.ts";
import type { GraphNode } from "./types.ts";

export const FIND_LIMIT = 8;
export const fold = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

export interface FindHit {
  node: GraphNode;
  /** 종류 이름(결과 오른쪽) */
  kind: string;
  /** 맞은 글자가 이름이 아니면(핸들·브랜드) 그 글자 */
  via: string | null;
}

/** 노드마다 찾을 글자들. 첫 값이 이름 */
export function findFields(m: GraphModel, extra?: Map<string, string[]>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const n of m.data.nodes) {
    const f = [n.name];
    if (n.kind === "product") f.push(n.brand, `${n.brand} ${n.name}`, n.slug);
    for (const x of extra?.get(n.id) ?? []) if (x) f.push(x);
    out.set(n.id, f);
  }
  return out;
}

/** 점수: 이름과 같음 0, 이름 맨 앞 1, 이름 낱말 맨 앞 2, 이름 안 3, 다른 칸 4. 같으면 종류 순 → 건수·게시일 → 이름 */
export function findNodes(m: GraphModel, q: string, fields: Map<string, string[]>, limit = FIND_LIMIT): FindHit[] {
  const fq = fold(q);
  if (!fq) return [];
  const hits: Array<{ hit: FindHit; score: number }> = [];
  for (const n of m.data.nodes) {
    const fs = fields.get(n.id) ?? [n.name];
    const name = fold(fs[0]);
    let score = -1;
    let via: string | null = null;
    if (name === fq) score = 0;
    else if (name.startsWith(fq)) score = 1;
    else if (name.split(/[\s,·]+/).some((w) => w.startsWith(fq))) score = 2;
    else if (name.includes(fq)) score = 3;
    else {
      const other = fs.slice(1).find((x) => fold(x).includes(fq));
      if (other) {
        score = 4;
        via = other;
      }
    }
    if (score >= 0) hits.push({ hit: { node: n, kind: KIND_NAME[n.kind], via }, score });
  }
  const weight = (n: GraphNode) => (n.kind === "post" ? n.date : n.kind === "tag" || n.kind === "product" || n.kind === "influencer" || n.kind === "overview" ? String(n.count).padStart(6, "0") : "");
  hits.sort(
    (a, b) =>
      a.score - b.score ||
      KIND_ORDER.indexOf(a.hit.node.kind) - KIND_ORDER.indexOf(b.hit.node.kind) ||
      weight(b.hit.node).localeCompare(weight(a.hit.node)) ||
      a.hit.node.name.localeCompare(b.hit.node.name, "ko"),
  );
  return hits.slice(0, limit).map((h) => h.hit);
}
