// 목록 판의 행과 정렬 (04 9절). 그래프의 텍스트 대체. 브라우저 화면(scripts/graph/listview.ts)과 vitest가 같은 코드를 쓴다.
import { FORMAT_SHORT, TYPE, familyName, likeShare, personOf, postsOf, productName, productsOfPost, type GraphModel } from "./model.ts";
import type { PostNode, TagNode } from "./types.ts";

export type SortDir = "asc" | "desc";
export interface ListSort {
  key: string;
  dir: SortDir;
}

export interface PostRowView {
  id: string;
  family: string;
  familyName: string;
  person: string;
  personId: string;
  title: string;
  format: string;
  formatName: string;
  date: string;
  period: number;
  likes: number | null;
  formatMax: number;
  share: number;
  type: string;
  products: string;
  /** 도구 필터에 맞음 */
  pass: boolean;
}

export interface TagRowView {
  id: string;
  name: string;
  count: number;
  by: Record<string, number>;
  avoid: boolean;
  common: boolean;
}

/** 도구 필터(04 8절): 형식 여럿 중 하나 + 구간 하나 */
export const passFilter = (p: PostNode, fmt: readonly string[], period: number | null) => (!fmt.length || fmt.includes(p.format)) && (period == null || p.period === period);

/** 제품 모드 표: 갈래별(공통 순서) → 갈래 안 고리 순서. family를 주면 그 갈래만, posts를 주면 그 게시물만(태그를 고른 표) */
export function postRows(m: GraphModel, opts: { family?: string | null; posts?: PostNode[]; fmt?: readonly string[]; period?: number | null } = {}): PostRowView[] {
  const list: PostNode[] = opts.posts ?? m.families.filter((f) => !opts.family || f.key === opts.family).flatMap((f) => postsOf(m, f.key));
  return list.map((p) => ({
    id: p.id,
    family: p.family,
    familyName: familyName(m, p.family),
    person: personOf(m, p)?.name ?? "",
    personId: p.influencer,
    title: p.name,
    format: p.format,
    formatName: FORMAT_SHORT[p.format] ?? p.format,
    date: p.date,
    period: p.period,
    likes: p.likes,
    formatMax: m.data.format_max[p.format] ?? 0,
    share: likeShare(m, p),
    type: TYPE[p.content_type] ?? p.content_type,
    products: productsOfPost(m, p).map(productName).join(", "),
    pass: passFilter(p, opts.fmt ?? [], opts.period ?? null),
  }));
}

export function tagRows(m: GraphModel): TagRowView[] {
  return m.tags.map((t: TagNode) => ({ id: t.id, name: t.name, count: t.count, by: t.by, avoid: !!t.avoid, common: !!t.common }));
}

const cmp = (a: unknown, b: unknown) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "ko");
};

/** 정렬. 값이 없는 행은 방향과 관계없이 끝. 같으면 원래 순서(안정 정렬) */
export function sortRows<T>(rows: readonly T[], sort: ListSort | null, get: (row: T, key: string) => unknown): T[] {
  if (!sort) return [...rows];
  const idx = new Map(rows.map((r, i) => [r, i]));
  return [...rows].sort((a, b) => {
    const va = get(a, sort.key);
    const vb = get(b, sort.key);
    if (va == null || vb == null) return cmp(va, vb) || idx.get(a)! - idx.get(b)!;
    const c = cmp(va, vb);
    return (sort.dir === "asc" ? c : -c) || idx.get(a)! - idx.get(b)!;
  });
}

/** 머리 단추를 누름: 같은 열이면 방향을 뒤집고, 새 열이면 글 열은 오름차순·숫자 열은 내림차순부터 */
export function nextSort(cur: ListSort | null, key: string, numeric: boolean): ListSort {
  if (cur?.key === key) return { key, dir: cur.dir === "asc" ? "desc" : "asc" };
  return { key, dir: numeric ? "desc" : "asc" };
}

export const ariaSort = (cur: ListSort | null, key: string): "ascending" | "descending" | "none" =>
  cur?.key === key ? (cur.dir === "asc" ? "ascending" : "descending") : "none";
