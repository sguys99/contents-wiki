// 검색 순수 로직 (03 6.4 search.vpe, W15, 7-10). 브라우저 검색 대화상자와 단위 시험이 함께 쓴다. node 모듈을 가져오지 않는다.
//
// - 정규화(fold): 전각 영숫자 → 반각, 라틴 소문자, 글자·숫자가 아닌 것은 공백. 글자 수가 바뀌지 않는다(같은 자리 = 같은 글자).
//   그래서 정규화한 글에서 찾은 위치를 그대로 원문 표시 글자의 강조 위치로 쓴다. NFC는 빌드에서 원문에 미리 해 둔다.
// - 토큰: 공백으로 나눈 낱말마다 겹치는 2-gram, 한 글자 낱말은 1-gram(03 6.4).
// - 질의: 낱말마다 2-gram 게시 목록을 겹쳐(AND) 후보를 고르고, 후보의 저장 글에서 낱말을 실제로 찾아 거짓 일치를 지운다.
//   한 글자 낱말은 제목·이름 칸(t, s, n)에서만 찾는다(본문 전체의 한 글자 일치는 뜻이 없다).
// - 점수: 낱말마다 들어 있는 칸의 가중치 합(t·s 5, n 3, h2 2, x 1) + 제목 일치 덤, 같으면 본문에 나온 횟수, 게시일.

export type SearchKind = "post" | "influencer" | "product" | "overview" | "company" | "draft";

/** search.vpe의 문서 한 건. 글자는 표시용 원문(NFC), 접기는 브라우저가 불러올 때 한 번 한다 */
export interface SearchDoc {
  k: SearchKind;
  /** stem, slug, 초안 폴더 */
  id: string;
  /** 페이지 주소 해시(/p/{h}/) */
  h: string;
  /** 결과 행 제목(짧은 제목, 표시 이름, 제품 전체 이름) */
  t: string;
  /** 두 번째 제목(게시물 원래 제목, slug, 제품 짧은 이름). 없으면 "" */
  s: string;
  /** 이름·별칭·태그·요리·핸들·제품·stem. ", "로 잇는다 */
  n: string;
  /** 절 제목(##, ###). " / "로 잇는다 */
  h2: string;
  /** 본문 평문 */
  x: string;
  /** 결과 행 아래 작은 글자(이름, 게시일, 형식) */
  m: string;
  /** 정렬 보조: 게시일·갱신일(YYYY-MM-DD) 또는 "" */
  d: string;
}

export interface SearchData {
  v: 1;
  norm: "nfc-fold-2gram";
  fields: ["t", "s", "n", "h2", "x"];
  docs: SearchDoc[];
}

export const FIELDS = ["t", "s", "n", "h2", "x"] as const;
export type Field = (typeof FIELDS)[number];
export const WEIGHT: Record<Field, number> = { t: 5, s: 5, n: 3, h2: 2, x: 1 };
/** 한 글자 낱말을 찾는 칸 */
const SHORT_FIELDS: readonly Field[] = ["t", "s", "n"];

// ---------- 정규화 ----------

const NOT_WORD = /[^\p{L}\p{N}]/gu;

/**
 * 글자 수를 지키는 접기. 입력은 NFC여야 한다(빌드가 원문에, 브라우저가 질의에 먼저 적용).
 * 전각 영숫자·기호(U+FF01~FF5E) → 반각, 전각 공백 → 공백, 글자·숫자가 아닌 것 → 공백, 라틴 소문자.
 */
export function fold(s: string): string {
  // 정규식은 이스케이프로 쓴다(글자를 그대로 쓰면 화면 글꼴 서브셋에 들어간다, fonts.mjs)
  const half = s.replace(/[\uFF01-\uFF5E\u3000]/g, (c) => (c === "\u3000" ? " " : String.fromCharCode(c.charCodeAt(0) - 0xfee0)));
  // 대리 쌍(이모지 등)은 두 칸이므로 공백 두 개로 바꿔 길이를 지킨다
  const spaced = half.replace(NOT_WORD, (m) => (m.length === 1 ? " " : "  "));
  const low = spaced.toLowerCase();
  if (low.length === spaced.length) return low;
  // 소문자로 바꿀 때 길어지는 글자(İ 등)는 그대로 둔다
  let out = "";
  for (const ch of spaced) {
    const l = ch.toLowerCase();
    out += l.length === ch.length ? l : ch;
  }
  return out;
}

/** 질의 → 접은 낱말(중복 제거, 나온 순서) */
export function queryWords(q: string): string[] {
  return [...new Set(fold(q.normalize("NFC")).split(" ").filter(Boolean))];
}

/** 낱말 → 2-gram(겹침). 한 글자 낱말은 그 글자 하나 */
export function grams(word: string): string[] {
  if (word.length < 2) return word ? [word] : [];
  const out: string[] = [];
  for (let i = 0; i < word.length - 1; i++) out.push(word.slice(i, i + 2));
  return out;
}

/** 접은 글 → 고유 토큰 */
export function tokens(folded: string): Set<string> {
  const out = new Set<string>();
  for (const w of folded.split(" ")) for (const g of grams(w)) out.add(g);
  return out;
}

// ---------- 색인 ----------

export interface SearchIndex {
  docs: SearchDoc[];
  /** 문서별 접은 칸 */
  folded: Array<Record<Field, string>>;
  /** 토큰 → 문서 번호(오름차순) */
  post: Map<string, number[]>;
}

/** 문서 표 → 접은 글과 2-gram 게시 목록. 브라우저에서 색인을 처음 열 때 한 번(101건 약 30만 자) */
export function buildIndex(docs: SearchDoc[]): SearchIndex {
  const folded = docs.map((d) => ({ t: fold(d.t), s: fold(d.s), n: fold(d.n), h2: fold(d.h2), x: fold(d.x) }));
  const post = new Map<string, number[]>();
  folded.forEach((f, i) => {
    const seen = new Set<string>();
    for (const k of FIELDS) for (const g of tokens(f[k])) seen.add(g);
    for (const g of seen) {
      const list = post.get(g);
      if (list) list.push(i);
      else post.set(g, [i]);
    }
  });
  return { docs, folded, post };
}

function intersect(a: number[], b: number[]): number[] {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push(a[i]);
      i++;
      j++;
    } else if (a[i] < b[j]) i++;
    else j++;
  }
  return out;
}

/** 2-gram AND 후보. 두 글자 이상 낱말이 없으면 null(모든 문서) */
export function candidates(index: SearchIndex, words: string[]): number[] | null {
  const lists: number[][] = [];
  for (const w of words) {
    if (w.length < 2) continue;
    for (const g of grams(w)) lists.push(index.post.get(g) ?? []);
  }
  if (!lists.length) return null;
  lists.sort((a, b) => a.length - b.length);
  let cur = lists[0];
  for (const l of lists.slice(1)) {
    if (!cur.length) break;
    cur = intersect(cur, l);
  }
  return cur;
}

// ---------- 질의 ----------

export interface Hit {
  doc: SearchDoc;
  i: number;
  score: number;
  /** 낱말마다 일치한 칸 */
  where: Field[][];
}

const count = (hay: string, w: string, cap: number) => {
  let n = 0;
  for (let p = hay.indexOf(w); p >= 0 && n < cap; p = hay.indexOf(w, p + w.length)) n++;
  return n;
};

/** 검색. 점수 내림차순 → 본문 횟수 → 날짜 내림차순 → 제목 순 */
export function search(index: SearchIndex, q: string): Hit[] {
  const words = queryWords(q);
  if (!words.length) return [];
  const cand = candidates(index, words);
  const phrase = words.join(" ");
  const out: Array<Hit & { freq: number }> = [];
  const pool = cand ?? index.docs.map((_, i) => i);
  for (const i of pool) {
    const f = index.folded[i];
    let score = 0;
    const where: Field[][] = [];
    let ok = true;
    for (const w of words) {
      const fields = (w.length < 2 ? SHORT_FIELDS : FIELDS).filter((k) => f[k].includes(w));
      if (!fields.length) {
        ok = false;
        break;
      }
      where.push(fields);
      for (const k of fields) score += WEIGHT[k];
    }
    if (!ok) continue;
    // 제목 덤: 질의 전체가 제목과 같으면 +6, 제목 맨 앞이면 +3, 낱말 경계에서 시작하면 +1
    for (const k of ["t", "s"] as const) {
      const v = f[k].trim();
      if (!v) continue;
      if (v === phrase) score += 6;
      else if (v.startsWith(phrase)) score += 3;
      else if (` ${v}`.includes(` ${phrase}`)) score += 1;
    }
    out.push({ doc: index.docs[i], i, score, where, freq: count(f.x, words[0], 20) });
  }
  out.sort(
    (a, b) =>
      b.score - a.score ||
      b.freq - a.freq ||
      b.doc.d.localeCompare(a.doc.d) ||
      a.doc.t.localeCompare(b.doc.t, "ko"),
  );
  return out.map(({ freq: _f, ...h }) => h);
}

// ---------- 묶음 ----------

export interface Group {
  key: "post" | "influencer" | "product" | "read" | "draft";
  label: string;
  hits: Hit[];
  /** 처음에 보이는 수(나머지는 "나머지 N건 보기") */
  shown: number;
}

const GROUPS: Array<{ key: Group["key"]; label: string; kinds: SearchKind[]; shown: number }> = [
  { key: "post", label: "게시물", kinds: ["post"], shown: 8 },
  { key: "influencer", label: "인플루언서", kinds: ["influencer"], shown: 6 },
  { key: "product", label: "제품", kinds: ["product"], shown: 7 },
  { key: "read", label: "종합·회사", kinds: ["overview", "company"], shown: 4 },
  { key: "draft", label: "초안", kinds: ["draft"], shown: 4 },
];

/**
 * 종류별 묶음(01 6.1). 묶음 순서는 맨 위 결과 점수가 높은 묶음부터, 같으면 01 6.1 순서
 * (예: "EG200"은 제품 페이지 묶음이 게시물 40건보다 먼저 온다)
 */
export function groupHits(hits: Hit[]): Group[] {
  const out: Group[] = [];
  for (const g of GROUPS) {
    const list = hits.filter((h) => g.kinds.includes(h.doc.k));
    if (list.length) out.push({ key: g.key, label: g.label, hits: list, shown: Math.min(g.shown, list.length) });
  }
  const order = (g: Group) => GROUPS.findIndex((x) => x.key === g.key);
  return out.sort((a, b) => b.hits[0].score - a.hits[0].score || order(a) - order(b));
}

/** 02 10절 알림 문장 */
export function announce(groups: Group[]): string {
  if (!groups.length) return "검색 결과 없음";
  return groups.map((g) => `${g.label} ${g.hits.length}건`).join(", ");
}

// ---------- 강조와 발췌 ----------

export type Range = [number, number];

/** 접은 글에서 낱말들이 나오는 자리(겹치면 합침) */
export function ranges(folded: string, words: string[]): Range[] {
  const rs: Range[] = [];
  for (const w of words) {
    if (!w) continue;
    for (let p = folded.indexOf(w); p >= 0; p = folded.indexOf(w, p + w.length)) rs.push([p, p + w.length]);
  }
  rs.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out: Range[] = [];
  for (const r of rs) {
    const last = out.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

export interface Snippet {
  /** 원문 조각(앞뒤를 자르면 …) */
  text: string;
  ranges: Range[];
}

/**
 * 원문 text(접은 글 folded와 길이가 같음)에서 첫 일치 앞뒤를 잘라 보인다. 앞쪽은 before자, 전체 width자 안쪽.
 * 낱말 중간에서 자르지 않도록 공백까지 물린다
 */
export function snippet(text: string, folded: string, words: string[], before = 24, width = 110): Snippet | null {
  const all = ranges(folded, words);
  if (!all.length) return null;
  const first = all[0][0];
  let start = Math.max(0, first - before);
  if (start > 0) {
    const sp = text.indexOf(" ", start);
    if (sp >= 0 && sp < first) start = sp + 1;
  }
  let end = Math.min(text.length, start + width);
  if (end < text.length) {
    const sp = text.lastIndexOf(" ", end);
    if (sp > all[0][1]) end = sp;
  }
  const pre = start > 0 ? "…" : "";
  const post = end < text.length ? "…" : "";
  while (start < first && /\s/.test(text[start])) start++;
  while (end > all[0][1] && /\s/.test(text[end - 1])) end--;
  const rs: Range[] = [];
  for (const [a, b] of all) {
    if (b <= start || a >= end) continue;
    rs.push([Math.max(a, start) - start + pre.length, Math.min(b, end) - start + pre.length]);
  }
  return { text: pre + text.slice(start, end) + post, ranges: rs };
}

/** 원문 + 강조 자리 → HTML(이스케이프, <mark>) */
export function markHtml(text: string, rs: Range[]): string {
  let out = "";
  let at = 0;
  for (const [a, b] of rs) {
    out += esc(text.slice(at, a)) + "<mark>" + esc(text.slice(a, b)) + "</mark>";
    at = b;
  }
  return out + esc(text.slice(at));
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * 결과 행의 발췌: 낱말이 모두 제목(t, s)에 있으면 없음. 아니면 본문 → 절 제목 → 이름 칸 순으로 첫 일치가 있는 칸.
 * 본문에 낱말이 있으면 본문을 먼저 보인다(문장 안의 쓰임이 가장 많은 것을 알려 준다)
 */
export function hitSnippet(index: SearchIndex, hit: Hit, words: string[]): (Snippet & { field: Field }) | null {
  if (hit.where.every((ks) => ks.includes("t") || ks.includes("s"))) return null;
  const f = index.folded[hit.i];
  const restWords = words.filter((_, j) => !hit.where[j]?.some((k) => k === "t" || k === "s"));
  for (const k of ["x", "h2", "n"] as const) {
    if (!restWords.some((w) => w.length >= (k === "n" ? 1 : 2) && f[k].includes(w))) continue;
    const s = snippet(hit.doc[k], f[k], words);
    if (s) return { ...s, field: k };
  }
  return null;
}
