// 페이지 머리·본문을 만들 때 위키 마크다운을 조금 고치는 순수 함수들 (7-8, 시험 대상).
// 글자를 바꾸지 않고 자리만 옮긴다(요약 첫 문장 → 머리, 허브의 auto 절 머리 빼기, 제품 "회사 자료와 비교" → "인플루언서가 놓친 포인트", 8-9 용어).
import { withJosa } from "./josa.ts";
import { GAP_TERM } from "./names.ts";

/** 문단의 첫 문장. 마침표·물음표 뒤에 공백이나 끝이 오는 첫 자리까지 */
export function firstSentence(para: string): string {
  const m = /^([\s\S]+?[.?!])(?=\s|$)/.exec(para.trim());
  return (m ? m[1] : para).trim();
}

/**
 * `## {제목}` 절 첫 문단의 첫 문장을 떼어 낸다(S10 머리 요약). 남는 글이 없으면 절째 뺀다.
 * 돌려주는 lede는 마크다운 그대로(위키링크·코드 포함 가능)
 */
export function liftLede(body: string, title: string): { lede: string | null; body: string } {
  const lines = body.split("\n");
  const hi = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (hi < 0) return { lede: null, body };
  let pi = hi + 1;
  while (pi < lines.length && !lines[pi].trim()) pi++;
  if (pi >= lines.length || /^(#|[-*>|]|\d+\.|!\[\[)/.test(lines[pi])) return { lede: null, body };
  let pe = pi;
  while (pe < lines.length && lines[pe].trim() && !/^#/.test(lines[pe])) pe++;
  const para = lines.slice(pi, pe).join("\n");
  const lede = firstSentence(para);
  const rest = para.trim().slice(lede.length).trim();
  // 절 끝(다음 ## 또는 문서 끝)
  let se = pe;
  while (se < lines.length && !/^## /.test(lines[se])) se++;
  const otherContent = lines.slice(pe, se).some((l) => l.trim());
  let out: string[];
  if (rest) out = [...lines.slice(0, pi), rest, ...lines.slice(pe)];
  else if (otherContent) out = [...lines.slice(0, pi), ...lines.slice(pe)];
  else out = [...lines.slice(0, hi), ...lines.slice(se)];
  return { lede, body: out.join("\n").replace(/^\n+/, "") };
}

/**
 * 렌더한 HTML에서 인라인 <code>를 벗겨 보통 글자로 둔다. 머리 요약·목록 한 줄 설명·빈칸 목록처럼 페이지 일부만 렌더하는 곳에서 쓴다(7-8b).
 * 고정폭은 본문의 stem·경로에만 쓴다. 글자는 그대로다(태그만 뺀다)
 */
export function plainInlineCode(html: string): string {
  return html.replace(/<code(?:\s[^>]*)?>([\s\S]*?)<\/code>/g, "$1");
}

/** `## {제목}` 줄만 지운다(아래 auto 구역은 렌더러가 빼고, 각주 정의는 남긴다) */
export function dropHeading(body: string, title: string): string {
  return body
    .split("\n")
    .filter((l) => l.trim() !== `## ${title}`)
    .join("\n");
}

/** 제품: `### 회사 자료와 비교`를 `## 인플루언서가 놓친 포인트`(GAP_TERM, 옛 "제품별 빈칸") 절로 올린다(01 5.8 8번). 목차에 나오고 #gaps로 온다 */
export function liftGaps(body: string): string {
  return body.replace(/^### 회사 자료와 비교\s*$/m, `## ${GAP_TERM}`);
}

export interface SceneNote {
  time: string;
  screen: string;
  sub: string;
}

/** 릴스 `## 구성 분석`의 장면 표(| 장면 | 시각 | 화면 | 자막·음성 |)에서 장면별 정리본(S11) */
export function sceneNotes(body: string): Record<number, SceneNote> {
  const m = /^\| 장면 \| 시각 \| 화면 \| 자막·음성 \|\n\|[-| :]+\|\n((?:\|.*\|\n?)+)/m.exec(body);
  const out: Record<number, SceneNote> = {};
  if (!m) return out;
  for (const row of m[1].trim().split("\n")) {
    const c = row
      .trim()
      .replace(/^\||\|$/g, "")
      .split(/(?<!\\)\|/)
      .map((x) => x.trim().replace(/\\\|/g, "|"));
    if (/^\d+$/.test(c[0])) out[Number(c[0])] = { time: c[1] ?? "", screen: c[2] ?? "", sub: c[3] ?? "" };
  }
  return out;
}

/** 인스타 원문 제목: 캡션 첫 줄(title)에서 해시태그를 뺀 것(01 7절) */
export const instaTitle = (title: string | null) => (title ?? "").replace(/\s*#\S+/g, "").trim();

/** 01 6.3 표의 문장(상태 화면). 7-12가 같은 글자를 쓴다. 조사는 받침에 맞춘다(8-4) */
export const STATE_TEXT = {
  notFound: "찾는 페이지가 없습니다.",
  decryptFail: "이 페이지를 열 수 없습니다.",
  loading: "불러오는 중입니다.",
  noCrypto: "이 브라우저에서는 열 수 없습니다. 최신 Chrome, Safari, Firefox로 열어 주세요.",
  dataFail: (what: string) => `${withJosa(what, "을/를")} 불러오지 못했습니다.`,
} as const;

/** 초안 폴더의 곁 파일(W11). 없는 파일은 null → 그 탭을 두지 않는다. 캡션 끝 줄바꿈 하나는 뺀다(복사 글자 = 파일 글자) */
export function draftFiles(dir: string, read: (file: string) => string | null): { caption: string | null; sources: string | null } {
  const caption = read(`${dir}/caption.txt`);
  const sources = read(`${dir}/sources.md`);
  return {
    caption: caption == null || !caption.trim() ? null : caption.replace(/\r\n/g, "\n").replace(/\n$/, ""),
    sources: sources == null || !sources.trim() ? null : sources,
  };
}

/**
 * 종합 목록 한 줄 설명: `## 기준` 절 첫 문단(또는 첫 목록 항목)의 첫 문장을 평문으로(8-3 C2).
 * 위키에 설명 필드가 없어 렌더에서만 마크다운 기호·스키마 식별자를 걷는다(위키 원문은 그대로)
 */
export function overviewBlurb(sec: string): string | null {
  const line = sec.split("\n").map((l) => l.trim()).find((l) => l && !/^(\||#|>)/.test(l));
  if (!line) return null;
  const s = firstSentence(plainBlurb(line.replace(/^[-*]\s+/, "").replace(/^\*\*[^*]+\*\*[:：]\s*/, "").replace(/^[^:：`]{1,8}[:：]\s+/, "")));
  return s || null;
}

const PARTICLE = /^[가이는은을를의와과로도에]/;
/**
 * 설명 글자를 평문으로: `## 절` → 절, "frontmatter `키`," 빼기, 괄호 안 영문 식별자 코드 빼기(남는 것이 조사·"="로 시작하면 괄호째),
 * 나머지 코드 표시·굵게·위키링크(별칭 또는 마지막 이름)를 글자로
 */
export function plainBlurb(md: string): string {
  let t = md.replace(/`#{1,6}\s+([^`]+)`/g, "$1");
  t = t.replace(/\s*frontmatter\s*(`[^`]*`\s*)?,?\s*/gi, " ");
  t = t.replace(/\(([^()]*`[A-Za-z_][\w.-]*`[^()]*)\)/g, (_, inner: string) => {
    const rest = inner.replace(/`[A-Za-z_][\w.-]*`\s*,?\s*/g, "").trim();
    return !rest || rest.startsWith("=") || PARTICLE.test(rest) ? "" : `(${rest})`;
  });
  t = t.replace(/\s*`[A-Za-z_][\w.-]*`\s*,?/g, " ").replace(/`([^`]*)`/g, "$1");
  t = t.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, (_, x: string) => x.split("/").pop()!);
  t = t.replace(/\*\*([^*]+)\*\*/g, "$1");
  return t.replace(/\s+([,.)])/g, "$1").replace(/\s{2,}/g, " ").trim();
}
