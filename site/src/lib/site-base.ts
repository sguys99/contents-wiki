// 사이트 기준 경로(06 3절). 배포 주소 https://sguys99.github.io/contents-wiki/ = 소스 레포 contents-wiki의 Pages(W16 변경, 7-13).
// astro.config.mjs와 빌드 스크립트(check·encrypt·graph-layout)가 같은 값을 쓰도록 여기 한 곳에 둔다. VP_BASE로 바꿀 수 있다.
export const DEFAULT_BASE = "/contents-wiki";

/** 끝 "/"가 붙은 기준 경로. 빌드 스크립트용(Node에서만 부른다) */
export function siteBase(): string {
  return (process.env.VP_BASE ?? DEFAULT_BASE).replace(/\/?$/, "/");
}
