// 이름 규칙 (01 7절). 페이지 제목, 링크 글자, 현재 메뉴가 모두 여기서 나온다.
import type { Collection } from "./routes.ts";

type Data = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/** 제품 전체 이름: brand에서 괄호 부분을 뺀 것 + name ("Trofico (4Drops) 4DROPS" 중복 방지) */
export function productFullName(d: Data): string {
  const brand = (str(d.brand) ?? "").replace(/\s*\(.*?\)/g, "").trim();
  return [brand, str(d.name) ?? str(d.slug) ?? ""].filter(Boolean).join(" ");
}

/** 제품 짧은 이름: 발사믹 식초는 전체 이름, 그 밖은 name (4DROPS, EG200, MG200) */
export function productShortName(d: Data): string {
  return d.category === "발사믹 식초" ? productFullName(d) : (str(d.name) ?? str(d.slug) ?? "");
}

/** 인플루언서 표시 이름: display_name, 없으면 slug (S9) */
export const influencerName = (d: Data, id: string) => str(d.display_name) ?? str(d.slug) ?? id;

/** 별칭 없는 위키링크의 글자 (03 4절) */
export function linkLabel(collection: Collection, d: Data, id: string): string {
  switch (collection) {
    case "posts":
      return str(d.short_title) ?? id;
    case "influencers":
      return influencerName(d, id);
    case "products":
      return productShortName(d) || id;
    case "overviews":
      return str(d.title) ?? id;
    case "company":
      return str(d.name) ?? id;
    case "drafts":
      return str(d.topic) ?? id;
  }
}

/** 페이지 h1 (01 3.1) */
export function pageTitle(collection: Collection, d: Data, id: string): string {
  switch (collection) {
    case "posts":
      return str(d.short_title) ?? id;
    case "influencers":
      return influencerName(d, id);
    case "products":
      return productFullName(d) || id;
    case "overviews":
      return str(d.title) ?? id;
    case "company":
      return "회사 기준";
    case "drafts":
      return str(d.topic) ?? id;
  }
}

export type NavKey = "posts" | "influencers" | "products" | "overviews" | "board" | "graph" | "drafts" | "about";

/** 상세 페이지가 속한 메뉴. 회사는 종합 아래(01 2.1) */
export function navOf(collection: Collection): NavKey {
  return collection === "company" ? "overviews" : collection;
}

export const SITE_NAME = "VANAPLACE 위키";

/**
 * 제품 비교 용어(8-9 사용자 결정, 옛 "빈칸"). 사이트가 만든 글자는 모두 이 셋을 쓴다. 위키 원문 절 이름("회사 자료와 비교")은 그대로.
 * GAP_TERM: 절 제목·링크, GAP_SHORT: 표 열처럼 좁은 곳, GAP_DESC: 제목 바로 옆 설명(조사·마침표 없음)
 */
export const GAP_TERM = "인플루언서가 놓친 포인트";
export const GAP_SHORT = "놓친 포인트";
export const GAP_DESC = "회사가 내세우는 셀링포인트 중 게시물에 거의 안 나온 것";
