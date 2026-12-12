// 조립 문구의 조사(8-4): 앞말 받침에 따라 을/를, 이/가, 은/는, 과/와, 으로/로를 고른다.
// 영문·숫자로 끝나는 이름(EG200, 4DROPS)은 읽는 소리로 받침을 정한다: 숫자는 한자어 읽기(200 → 이백), 영문은 글자 이름(M → 엠).
// 받침은 유니코드 종성 번호(0 없음, 1 ㄱ, 4 ㄴ, 8 ㄹ, 16 ㅁ, 17 ㅂ, 21 ㅇ)로 다룬다. 자모 글자를 소스에 쓰면 글꼴 서브셋에 글리프가 늘어난다(fonts.mjs)

export type JosaPair = "을/를" | "이/가" | "은/는" | "과/와" | "으로/로";

const RIEUL = 8;
/** 0~9 한자어 읽기의 끝 받침: 영(ㅇ) 일(ㄹ) 이 삼(ㅁ) 사 오 육(ㄱ) 칠(ㄹ) 팔(ㄹ) 구 */
const DIGIT_CODA = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0];
/** 끝 0의 개수별 자리 이름 받침: 십(ㅂ) 백(ㄱ) 천(ㄴ) 만(ㄴ) */
const PLACE_CODA = [0, 17, 1, 4, 4];
/** 영문 글자 이름의 받침: L 엘, M 엠, N 엔, R 알. 나머지는 받침 없음(에이, 비, 에스, 엑스 …) */
const LETTER_CODA: Record<string, number> = { l: 8, m: 16, n: 4, r: 8 };

/** 마지막 소리의 종성 번호(0이면 받침 없음). 판단할 글자가 없으면 null */
export function coda(word: string): number | null {
  const s = word.replace(/[\s)\]}"'”’.,·…-]+$/u, "");
  if (!s) return null;
  const ch = s.at(-1)!;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28;
  if (/[0-9]/.test(ch)) {
    const digits = /[0-9]+$/.exec(s)![0];
    const zeros = /0*$/.exec(digits)![0].length;
    if (zeros === digits.length) return DIGIT_CODA[0];
    return zeros ? (PLACE_CODA[zeros] ?? 4) : DIGIT_CODA[Number(ch)];
  }
  if (/[a-z]/i.test(ch)) return LETTER_CODA[ch.toLowerCase()] ?? 0;
  return null;
}

/** 조사만 돌려준다. 받침을 알 수 없으면 "을(를)" 꼴 */
export function josa(word: string, pair: JosaPair): string {
  const [withCoda, without] = pair.split("/");
  const c = coda(word);
  if (c == null) return `${withCoda}(${without})`;
  if (pair === "으로/로") return c && c !== RIEUL ? withCoda : without;
  return c ? withCoda : without;
}

/** 말 + 조사 */
export const withJosa = (word: string, pair: JosaPair) => `${word}${josa(word, pair)}`;
