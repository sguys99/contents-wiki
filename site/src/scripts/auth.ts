// 로그아웃 자리 (05 5절, 7-12). 7-12에서 저장된 키(K_enc)와 세션 값을 지우는 실제 처리로 바꾼다.
// 지금은 암호화가 없으므로 로그인 화면으로만 보낸다. 테마 값은 로그아웃해도 남긴다(02 9절).
export function logout() {
  const base = document.body.dataset.base ?? "/";
  location.href = `${base.endsWith("/") ? base : `${base}/`}login/?reason=logout`;
}
