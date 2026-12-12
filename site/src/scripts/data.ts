// 데이터 파일 불러오기 (03 6절, 7-9). versions.json(no-cache) → {이름}.vpe?v={해시} → 열기 → JSON.
// 배포 파일은 VPE1 봉투(05 4절, 7-12 encrypt.mjs)이고 저장된 K_enc로 푼다. 개발 서버·암호화 전 빌드는 gzip(JSON) 그대로라 바로 푼다.
// 풀지 못하면(키 없음, kid 다름, 태그 불일치, gzip 오류) DataOpenError: 그 영역만 "열 수 없습니다"(05 6절 표). 복호화 실패로는 키를 지우지 않는다.
import { browserStores, readKey } from "../lib/keystore.ts";
import { b64decode, gunzip, importDecryptKey, isEnvelope, openEnvelope, parseHead, utf8 } from "../lib/vpe.ts";
import type { BoardData, PostsData } from "../lib/list-logic.ts";
import type { SearchData } from "../lib/search-core.ts";
import type { GraphData } from "../lib/graph/types.ts";
import { STATE_TEXT } from "../lib/page-text.ts";

type Name = "posts" | "board" | "search" | "graph";
type Shape = { posts: PostsData; board: BoardData; search: SearchData; graph: GraphData };

/** 받은 파일을 열지 못함(암호문을 풀 수 없음). 받기 실패(네트워크·404)와 화면 문장이 다르다(01 6.1 "검색 색인을 열 수 없습니다") */
export class DataOpenError extends Error {
  override name = "DataOpenError";
}

const base = () => {
  const b = document.body.dataset.base ?? "/";
  return b.endsWith("/") ? b : `${b}/`;
};

let versions: Promise<Record<string, string>> | null = null;
const loaded = new Map<Name, Promise<unknown>>();

let key: { k: string; p: Promise<CryptoKey> } | null = null;

/** 싣는 바이트 → JSON 글자. logicalPath는 05 4절 AAD의 논리 경로(/_data/{이름}.vpe) */
async function open(bytes: Uint8Array, logicalPath: string): Promise<string> {
  try {
    if (!isEnvelope(bytes)) return utf8(await gunzip(bytes));
    const kid = parseHead(bytes).kid;
    const st = readKey(browserStores(), kid, Date.now());
    if (st.status !== "ok") throw new Error(`저장된 키 없음(${st.status})`);
    if (key?.k !== st.rec.k) key = { k: st.rec.k, p: importDecryptKey(b64decode(st.rec.k)) };
    return utf8(await openEnvelope(await key.p, bytes, logicalPath, kid));
  } catch (e) {
    throw new DataOpenError(`${logicalPath}: ${(e as Error).message}`);
  }
}

export function loadData<N extends Name>(name: N): Promise<Shape[N]> {
  let p = loaded.get(name) as Promise<Shape[N]> | undefined;
  if (!p) {
    p = (async () => {
      versions ??= fetch(`${base()}_data/versions.json`, { cache: "no-cache" }).then((r) => {
        if (!r.ok) throw new Error(`versions.json ${r.status}`);
        return r.json() as Promise<Record<string, string>>;
      });
      const v = (await versions)[name];
      const r = await fetch(`${base()}_data/${name}.vpe${v ? `?v=${v}` : ""}`);
      if (!r.ok) throw new Error(`${name}.vpe ${r.status}`);
      return JSON.parse(await open(new Uint8Array(await r.arrayBuffer()), `/_data/${name}.vpe`)) as Shape[N];
    })();
    // 실패하면 다음 시도(다시 불러오기)에서 새로 받는다
    p.catch(() => {
      loaded.delete(name);
      versions = null;
    });
    loaded.set(name, p);
  }
  return p;
}

/**
 * 데이터 영역 불러오기 상태(02 10절, 01 6.3): 영역에 aria-busy, 400ms가 넘으면 "불러오는 중입니다.", 실패하면 failBox.
 * 성공하면 render를 부른다
 */
export async function withData<T>(region: HTMLElement, what: string, load: () => Promise<T>, render: (data: T) => void) {
  region.setAttribute("aria-busy", "true");
  const slow = window.setTimeout(() => {
    if (region.getAttribute("aria-busy") === "true" && !region.querySelector(".loading")) {
      const p = document.createElement("p");
      p.className = "loading";
      p.textContent = "불러오는 중입니다.";
      region.replaceChildren(p);
    }
  }, 400);
  let data: T;
  try {
    data = await load();
  } catch (e) {
    clearTimeout(slow);
    region.removeAttribute("aria-busy");
    console.warn(e);
    const fail = (window as unknown as { vpStates?: { failBox: (el: Element, what: string) => void } }).vpStates?.failBox;
    if (fail) fail(region, what);
    else region.textContent = STATE_TEXT.dataFail(what);
    return;
  }
  clearTimeout(slow);
  region.replaceChildren();
  render(data);
  region.removeAttribute("aria-busy");
}
