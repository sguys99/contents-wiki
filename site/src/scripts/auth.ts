// 로그아웃 (05 5절, 02 13절). 확인 없이 두 저장소의 vp-key와 소재 보드 담기 목록(vp-board-picks)을 지우고 로그인 화면으로.
// 테마(vp-theme)는 남긴다(02 9절). 열린 다른 탭은 storage 이벤트로 잠긴다(unlock.ts).
import { browserStores, loginUrl, logoutClear } from "../lib/keystore.ts";

export function logout() {
  logoutClear(browserStores());
  document.getElementById("main")?.replaceChildren();
  location.replace(loginUrl(document.body.dataset.base ?? "/", null, "logout"));
}
