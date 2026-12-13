# 05 로그인과 암호화

> Phase 7-5 상세 명세. 구현 작업: 7-12(로그인 화면·암호화 후처리·상태 화면), 7-13(비밀값을 CI secret으로), 7-6(경로·`noindex` 레이아웃). 검증: 8-2(보안), 8-8(비밀번호 변경 리허설).
> 기준: `docs/web/decisions.md` W1·W5·W6·W10·W14·W16·W17, `docs/web/design.md` 7.3(로그인·상태 화면)·7.5, CLAUDE.md 운영 규칙 8(레포 private, W16 변경으로 7-13 공개 전환 때 고침)·12(비밀정보 미저장).
> API 근거: MDN(`/mdn/content`) SubtleCrypto `deriveKey`·`deriveBits`·`Pbkdf2Params`·`HkdfParams`·`AesGcmParams`·`exportKey`, `DecompressionStream`. 반복 횟수 근거: OWASP Password Storage Cheat Sheet(`/owasp/cheatsheetseries`). 모두 2026-12-12 Context7로 확인.

## 1. 목적과 범위

GitHub Pages(공개 호스팅)와 배포 워크플로(W16)를 거치는 동안, 비밀번호를 모르는 사람이 위키 본문과 데이터를 읽지 못하고 주소만으로 무엇이 있는지 알지 못하게 한다(W17). 서버가 없으므로 "로그인"은 비밀번호로 복호화 키를 만드는 일이다. 이 문서는 키 유도, 암호문 봉투 형식, 키 보관, 화면 흐름, 비밀번호 변경, 노출 줄이기, 공개되는 것의 목록, 배포 결과물 금지 목록과 그 검사, 한계를 정한다. 무엇을 암호화할지(데이터 형식)는 03, 배포 파이프라인 위치는 06.

## 2. 보호 범위 (W6 S2)

| 대상 | 처리 | 근거 |
|---|---|---|
| 모든 페이지의 `<main>` 내용과 페이지 제목 | 암호화. `<title>`은 일반 문구 "VANAPLACE 위키" | W6, design.md 7.5 |
| 데이터 `posts`·`board`·`graph`·`search` (03 6절) | 암호화 `.vpe` | W6, W15 |
| 내부 정보(협찬 경로·수량, Notion 링크, 확인 필요 메모) | 위 암호문 안에만 | W10 |
| 미디어 파생본(이미지·영상·글꼴) | 암호화하지 않음. 파일명은 소스 해시 20자(06 4.1) | W6 (S3 제외) |
| 페이지 주소 | 개별 페이지는 `/p/{h}/`(소금 넣은 해시 12자, 03 2.1). stem·핸들·게시일·slug가 주소에 없음 | W17 |
| 로그인 화면 | 평문. 워드마크, 회사 연출컷 1장, 입력 두 칸만 | PRODUCT.md 원칙 5 |
| 머리글·바닥글·CSS·JS | 평문. 데이터에서 온 글자가 없어야 함(9.3 검사 B1). 예외: 바닥글 기준일 3개(마지막 빌드 시각, 최신 게시일, 최신 수집일)는 평문 허용(C 등급, 2026-12-13 사용자 결정, 8-2) | |

## 3. 키 유도

| 항목 | 값 |
|---|---|
| 입력 | UTF-8(`NFC(id) + "\n" + NFC(pw)`). id는 W5의 `admin`. id를 입력에 섞어 id만 틀려도 비밀번호가 틀린 것과 구별되지 않게 한다 |
| KDF | PBKDF2-HMAC-SHA256 (`deriveBits`, 256비트) → 마스터 `K` |
| 반복 횟수 | **600,000** (OWASP: PBKDF2-HMAC-SHA256 600,000) |
| salt | 16바이트 무작위(MDN `Pbkdf2Params`: 16바이트 이상, 비밀 아님). 비밀번호를 정할 때 한 번 만들어 `site/crypto/kdf.json`에 커밋하고 빌드마다 같은 값을 쓴다. 바꾸면 모든 기억 키가 무효 |
| `kid` | SHA-256(`salt` ‖ `"vp-kid"`)의 앞 4바이트(16진 8자). 공개값. 비밀번호 변경 감지용 |
| 하위 키 | HKDF-SHA256(`K`, salt = 위 salt): `info="vp-wiki/enc/v1"` → `K_enc` 256비트(AES-GCM), `info="vp-wiki/iv/v1"` → `K_iv` 256비트(HMAC, 빌드에서만) |

- 지연 실측(2026-12-12, Node 24.18.0 WebCrypto, Apple M5 10코어, `deriveBits` 3회 평균): 100,000회 8ms, 310,000회 22ms, **600,000회 44ms**, 1,000,000회 79ms. 브라우저 WebCrypto도 네이티브 구현이라 같은 자리수로 보고, 오래된 노트북에서 5배 느려도 약 0.25초다. 로그인은 7일에 한 번(W14)이라 1초 안이면 된다. 7-12에서 Chrome·Safari·Firefox로 다시 재고 팀의 가장 느린 노트북에서 1초를 넘으면 낮추지 말고 그대로 둔 채 "확인 중" 표시로 처리한다.
- 더 올리지 않는 이유: 지금 비밀번호(W5)는 사전 단어라 반복 횟수를 몇 배 올려도 첫 추측 목록에서 풀린다(10절). 강도는 비밀번호가 정한다. Argon2id는 WebCrypto에 없어 WASM 라이브러리가 필요해 쓰지 않는다.
- 비밀값 출처: 빌드는 환경 변수 `VP_SITE_PASSWORD`(CI는 Actions secret, 로컬은 gitignore된 `.env`)만 읽는다. 비밀번호를 레포 파일·빌드 로그·배포 결과물에 쓰지 않는다(운영 규칙 12).

## 4. 암호문 봉투 `VPE1`

AES-256-GCM, 태그 128비트(MDN `AesGcmParams` 기본값).

| 위치(바이트) | 길이 | 내용 |
|---|---|---|
| 0 | 4 | 매직 `VPE1`(ASCII) |
| 4 | 1 | 형식 버전 `1` |
| 5 | 1 | 플래그: bit0 gzip, bit1 페이지(0이면 데이터) |
| 6 | 4 | `kid` |
| 10 | 12 | IV |
| 22 | 나머지 | 암호문 ‖ 태그 16바이트 |

- AAD: 머리 22바이트 ‖ UTF-8(논리 경로). 논리 경로는 `base`를 뺀 사이트 경로(`/p/{h}/`, `/_data/board.vpe`, `/_verifier`). 다른 페이지의 암호문을 옮겨 붙이거나 머리를 바꾸면 복호화가 실패한다.
- IV: `HMAC-SHA256(K_iv, AAD ‖ 0x00 ‖ 평문)`의 앞 12바이트(결정적 합성 IV). 같은 경로·같은 평문이면 빌드마다 같은 바이트가 나와, 바뀌지 않은 페이지는 브라우저·CDN 캐시가 그대로 맞고 CI·로컬 결과를 바이트로 비교할 수 있다(06 5.4·5.5). 평문이 다르면 IV도 다르므로 GCM의 IV 재사용 문제가 생기지 않는다. 드러나는 것은 "지난 빌드 뒤 이 페이지가 바뀌었는지"뿐이다.
- 평문: 페이지는 gzip(UTF-8 JSON `{"title": "...", "main": "<main 안 HTML>"}`), 데이터는 gzip(JSON). 암호문은 압축되지 않으므로 반드시 암호화 전에 압축한다. 압축은 Node 내장 zlib `gzipSync(level 9)`(머리 mtime 0)로 고정한다. 같은 입력에서 같은 바이트가 나오는 전제는 Node 버전 고정(06 3절)이다. 브라우저는 복호화 뒤 `DecompressionStream("gzip")`로 푼다.
- 인코딩: 데이터 파일은 이진 `.vpe` 그대로. 페이지는 base64(표준, 줄바꿈 없음)를 `<main>` 자리의 `<script type="application/vnd.vp-envelope" id="vp-payload">` 안에 둔다. 실행되지 않는 `type`이라 CSP의 `script-src`와 무관하다.
- 검증용 암호문(verifier): 같은 봉투에 경로 `/_verifier`, 평문 `{"site":"contents-wiki","kid":"...","v":1}`. 로그인 페이지에 아래처럼 싣는다.

```html
<script type="application/json" id="vp-kdf">
{"v":1,"kdf":"PBKDF2-SHA256","iter":600000,"salt":"<base64 16B>","kid":"a1b2c3d4","verifier":"<base64 VPE1>"}
</script>
```

## 5. 키 보관 (W14)

| 선택 | 저장소 | 만료 |
|---|---|---|
| 기본: 이 브라우저에서 7일 기억 | `localStorage["vp-key"]` | 로그인 시각 + 7일(고정, 쓸 때마다 늘리지 않음) |
| "기억하지 않기" 체크 | `sessionStorage["vp-key"]` | 탭을 닫을 때(브라우저 동작). 새 탭에서는 다시 로그인 |

```json
{"v":1,"kid":"a1b2c3d4","k":"<base64url, K_enc 원시 32바이트>","iat":1765500000000,"exp":1766104800000}
```

- 저장하는 것은 `K_enc` 원시 바이트뿐이다. 비밀번호와 마스터 `K`(여기서 `K_iv`를 만들 수 있음)는 저장하지 않는다. 페이지마다 `importKey("raw", …, "AES-GCM", false, ["decrypt"])`로 추출 불가 키를 만들어 쓴다. 로그인 때는 HKDF 결과를 `deriveBits`로 받아 바로 저장하므로 `extractable` 키를 만들 필요가 없다.
- IndexedDB에 추출 불가 `CryptoKey`를 두는 방식은 쓰지 않는다. W14가 저장소 종류를 정했고, 페이지 안 스크립트가 오염되면 어느 쪽이든 복호화할 수 있어 차이가 작다. 대신 제3자 스크립트·외부 글꼴·분석 도구를 싣지 않는다(8절).
- 로그아웃: `localStorage`·`sessionStorage`의 `vp-key`와 소재 보드 담기 목록(`vp-board-picks`, raw 경로가 들어 있음)을 지우고 `/login/?reason=logout`으로. 테마 설정(`vp-theme`)은 남긴다. 다른 탭은 `storage` 이벤트로 받아 화면을 잠그고 로그인으로 보낸다.

## 6. 화면 흐름

1. 모든 보호 페이지의 `<head>`에 작은 인라인 부트 스크립트가 있다(CSP 해시 허용). 첫 그리기 전에 `vp-key`를 읽는다.
2. 키가 없거나 `exp`가 지났으면 키를 지우고 `location.replace({base}/login/?next={경로+검색+해시}&reason=expired|none)`.
3. 키의 `kid` ≠ 페이지 봉투의 `kid`이면 비밀번호가 바뀐 것: 키를 지우고 `?reason=rotated`로.
4. 맞으면 복호화 → 압축 해제 → `<main>`에 넣고 `document.title` 설정 → `vp:ready` 이벤트. 복호화 전 `<main>`은 비어 있고(내용 깜박임 없음) `aria-busy="true"`. JS가 꺼져 있으면 `<noscript>` 안내만 보인다.
5. 로그인 화면: 제출 → 입력 잠금, 버튼 "확인 중" → PBKDF2 → HKDF → verifier 복호화. 성공하면 키 기록을 저장하고 `next`로 `location.replace`. 실패하면 "아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 N번."
6. `next` 검사: `{base}/`로 시작하는 같은 출처 경로만 허용(`//`·`\`·스킴 포함 거부). 아니면 홈.
7. 실패 대기(design.md 7.3): 5번 틀리면 30초 동안 입력을 막는다. 횟수는 `localStorage["vp-login-fails"]={n, until}`. 화면에서만 걸리는 장치이고, 파일을 내려받은 공격자에게는 효과가 없다(10절).

| 상태 화면 (01이 모양을 정함) | 조건 | 문구 요지 | 키 처리 |
|---|---|---|---|
| 세션 만료 | `exp` 지남 | 로그인 기간(7일)이 지났다, 다시 로그인 | 삭제, 로그인 후 `next`로 복귀 |
| 비밀번호 변경됨 | `kid` 불일치 | 비밀번호가 바뀌었다 | 삭제 |
| 복호화 실패 | `kid`는 같은데 `decrypt`가 `OperationError` | 이 페이지를 열 수 없다, 새로 고침·다시 로그인 | 지우지 않음(배포 도중 일부 파일만 바뀐 경우가 있음). 콘솔에 경로·kid |
| 데이터 복호화 실패 | `.vpe`에서 같은 오류 | 해당 영역(목록·보드·그래프·검색)만 오류 표시 | 지우지 않음 |
| WebCrypto 없음 | `crypto.subtle` 없음(비보안 출처) | 이 브라우저에서는 열 수 없다 | |

## 7. 비밀번호 변경 절차 (8-8에서 문서대로 실행)

7-12에서 도구를 맞춰 구체화했다. 새 값은 어느 명령의 인자·파일·커밋 메시지에도 쓰지 않는다(셸 기록에 남지 않게 `read -s`로 받는다). 배포 레포는 W16 변경대로 `contents-wiki` 하나다.

1. 새 비밀번호를 정한다. 권장: 무작위 단어 5개 이상 패스프레이즈 또는 무작위 16자 이상. 회사명·제품명·연도는 쓰지 않는다.
2. 새 salt·kid: `node site/scripts/new-salt.mjs --yes`. `site/crypto/kdf.json`의 `salt`·`kid`만 바뀐다(`git diff site/crypto/kdf.json`). **반드시 한다**: kid는 salt에서만 나오므로(3절) salt를 그대로 두고 비밀번호만 바꾸면 옛 키를 가진 브라우저가 "비밀번호가 바뀌었습니다" 대신 "이 페이지를 열 수 없습니다"를 본다.
3. 로컬 값: `site/.env`의 비밀번호 줄 값을 바꾼다(편집기로 열어 고친다. `git check-ignore site/.env`가 경로를 출력해야 한다).
4. 로컬 확인: `cd site && npm run build`. 8단계 로그의 `kid`가 2단계 값이고 9단계 `배포물 검사: 통과`. 이어서 `node node_modules/astro/bin/astro.mjs preview --port 4329 --host 127.0.0.1`, `node docs/web/mockups/tools/auth-check.mjs http://127.0.0.1:4329/contents-wiki/ --crawl`(비밀번호는 `site/.env`에서 읽는다)이 모두 통과. 옛 키 확인: 2단계 전에 로그인해 둔 브라우저 탭을 새 빌드에서 새로 고치면 로그인 화면에 "비밀번호가 바뀌었습니다. 새 비밀번호로 로그인해 주세요."
5. 새 값이 레포에 없는지: `read -s P; git grep -nF -e "$P" | wc -l; unset P` → 0. `git grep -n 'VP_SITE_PASSWORD=' -- ':!docs'` → 0(12절. 문서는 검사 명령 자체를 글로 담고 있어 뺀다).
6. CI 값: `gh secret set VP_SITE_PASSWORD -R sguys99/contents-wiki`(인자 없이 실행하면 값을 화면에서 묻는다). **Claude Code 입력창의 `!` 안에서 돌리지 말고 별도 터미널에서** 실행한다(`!`는 입력 창을 띄우지 못해 빈 값을 저장한다, 8-8에서 겪음). 끝나면 `gh secret list`의 갱신 시각을 본다.
7. `site/crypto/kdf.json`만 커밋·푸시한다. `site/**` 경로라 배포 워크플로 `site.yml`이 돈다(06 5.1. secret만 바꿨을 때는 수동 실행 `gh workflow run site.yml -R sguys99/contents-wiki`). 끝나면(`gh run watch`) 배포된 로그인 화면의 kid가 2단계 값인지: `curl -s https://sguys99.github.io/contents-wiki/login/ | grep -o '"kid":"[0-9a-f]*"'`.
8. 팀원 5명에게 새 비밀번호를 직접 전한다. 레포·Notion·이 문서에 적지 않는다. 기억된 옛 키는 `kid` 불일치로 다음 접속 때 로그인 화면으로 간다.
9. `docs/web/decisions.md` W5에 값 대신 "05 7절 절차로 변경(YYYY-MM-DD)"만 남긴다.
10. 옛 빌드는 서버에 없다(Pages는 마지막 배포만, Pages 아티팩트 보관 1일). 다만 누군가 전에 받아 둔 페이지·데이터 사본은 옛 비밀번호로 계속 풀린다. 이것은 막을 수 없다(10절).

- W5의 현재 비밀번호는 `docs/web/decisions.md`에 적혀 있다. W16 변경으로 레포가 public이 되면 그 값은 git 기록에 남으므로, 바꾼 뒤의 새 값은 어디에도 쓰지 않는다.

## 8. 노출 줄이기

- 모든 페이지(로그인 포함) `<meta name="robots" content="noindex, nofollow, noarchive">`.
- `robots.txt`(`User-agent: *` / `Disallow: /`)를 결과물에 두지만 효과는 없다고 본다. 프로젝트 사이트는 `https://sguys99.github.io/contents-wiki/` 아래에 있고, 크롤러는 호스트 루트의 `robots.txt`(사용자 사이트 레포 `sguys99.github.io`, 2026-12-12 public으로 존재 확인)만 읽는다. 그 레포는 건드리지 않고 `noindex`에 기댄다.
- sitemap을 만들지 않는다(`@astrojs/sitemap` 미설치, `dist/sitemap*.xml` 0).
- `<meta name="referrer" content="no-referrer">`: 게시물 원문(네이버·인스타)으로 나가는 링크가 사이트 주소를 넘기지 않게. 주소에는 stem이 없지만(W17) "이 해시 주소의 사이트에서 이 게시물로 왔다"는 연결도 남기지 않는다. 외부 링크는 `rel="noopener noreferrer"`.
- 외부 요청 0: 글꼴·아이콘·스크립트 모두 자체 호스팅, 분석 도구 없음.
- CSP(`<meta http-equiv>`): `default-src 'self'; script-src 'self' 'sha256-<부트 스크립트>'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. Astro `security.csp`로 만들 수 있으면 그것을 쓴다(7-12에서 확인).
- 미디어 파생본은 메타데이터를 지운다: 이미지 EXIF·XMP(sharp 기본 동작, `withMetadata` 쓰지 않음), 영상 `-map_metadata -1`(06 4.2).

## 9. 공개되는 것과 배포 결과물 금지 목록, 8-2 검사

### 9.1 누가 무엇을 볼 수 있나 (W16·W17 이후)

| 어디 | 누구나 보는 것 | 보이지 않는 것 |
|---|---|---|
| Pages 사이트 | 고정 주소 11개(03 2.1)의 껍데기, 로그인 화면, 요청한 주소의 암호문·미디어. 파일 목록(디렉터리 열람)은 없다 | 본문·데이터(암호문), 어떤 `/p/{h}/`·`/m/{id}`가 있는지(해시를 추측해야 함: 페이지 48비트, 미디어 80비트) |
| 소스 레포 `sguys99/contents-wiki`(2026-12-12 W16 변경으로 public) | 모든 소스와 git 이력: `raw/` 원문·사진·영상(LFS), 위키·초안, `site/crypto/kdf.json`(salt·kid)·`paths.json`(`pathSalt`), 워크플로 | 비밀번호(`VP_SITE_PASSWORD`는 Actions secret, 로컬은 gitignore된 `site/.env`) |
| 소스 레포 Actions 탭 | 실행 기록·로그(Pages 아티팩트 묶기 로그의 해시 파일 이름 포함), 보관 기간 동안의 `github-pages` 아티팩트(보관 1일), 캐시 키 이름 | 비밀값(`***`로 가려짐) |

- 정리(W16 변경 뒤): 소스가 공개라 위키 본문·raw·인플루언서 실명은 레포에서 그대로 읽히고, `pathSalt`로 어느 `/p/{h}/`가 어느 게시물인지도 계산할 수 있다. 그래서 지금 W6 암호화·W17 해시 주소는 "사이트만 보는 사람"에게서만 내용을 숨긴다. 레포를 다시 private으로 돌리면(그리고 Pages를 쓸 수 있는 요금제면) 이 절의 이전 판 보호 수준으로 돌아간다(decisions.md "Phase 7 후반 결정" W6 유지).
- 토큰: PAT가 없다(W16 변경). 워크플로는 `GITHUB_TOKEN`만 쓰고, 빌드 잡은 `contents: read`, 배포 잡은 `pages: write`·`id-token: write`뿐이다(06 5.1). 그래도 CI 로그와 커밋 메시지에 비밀번호·쿠키 경로를 쓰지 않는다(운영 규칙 12).

### 9.2 금지 목록

| 등급 | 무엇 | 배포 결과물 |
|---|---|---|
| A 어디에도 없음 | `references/` PDF·원본 사진(W8 축소본 제외), IR 자료 내용, 쿠키 경로(`--cookies-from-browser`, Chrome 프로필 경로, `sessionid`), Notion·GitHub 토큰, 비밀번호, `pathSalt`(`site/crypto/paths.json` 값, 03 2.1), raw 원본 파일(`meta.json`, `ocr.json`, `scenes.json`, `transcript.srt`, `content.md`, `caption.txt`, `audio.m4a`, `source/`, 원본 `video.mp4`·이미지), 업로더 원래 파일명·원본 URL(`pstatic.net`, `cdninstagram`, `fbcdn`), `.git`·`.env`·`CLAUDE.md`·`docs/`·`scripts/`·`.claude/` | 평문·암호문 모두 금지 |
| B 암호문 안에만 | stem, 핸들, `display_name`, 협찬 경로·수량, `notion_url`, 확인 필요 메모, 자료명(`바실라키스 소개서 p.7`, `VANAPLACE_IR_Deck p.22`처럼 W9 텍스트), raw 경로(보드 복사용) | `.vpe`와 페이지 봉투 안. **파일 경로·폴더 이름에도 없음**(W17) |
| C 평문 허용 | 워드마크, 로그인 연출컷, 글꼴, CSS·JS(데이터 없음), 미디어 파생본(해시 이름), `robots.txt`, 고정 주소 11개, `/p/{h}/`(의미 없는 해시), `kdf.json`의 salt·kid(공개값, 3절) | |

### 9.3 검사

검사 스크립트 `site/scripts/audit-dist.mjs`(7-12 작성, 8-2 실행, CI에서 번들을 만들기 직전 매번 실행, 06 3절 9단계).

| 검사 | 방법 | 기대 |
|---|---|---|
| A1 확장자 | `find dist -type f \| sed 's/.*\.//' \| sort \| uniq -c` | `html css js woff2 avif webp mp4 svg png vpe txt`와 `_data/versions.json` 1개만. 그 밖의 `json`, `pdf md srt m4a jpg gif` 0. 점으로 시작하는 파일 0 |
| A2 평문 문자열 | `grep -rIlE 'references/\|\.pdf\|IR_Deck\|meta\.json\|ocr\.json\|scenes\.json\|pstatic\|cdninstagram\|fbcdn\|cookies\|Chrome/\|sessionid\|notion\.(so\|com)\|ntn_\|secret_\|ghp_\|github_pat_\|@gmail' dist` | 0건 |
| A3 복호화 후 | 키로 모든 봉투를 풀어 A2 목록 중 자료명 예외(`p.N` 텍스트)를 뺀 패턴, 비밀번호 문자열, PDF 시그니처 `%PDF` 검색 | 0건 |
| A4 경로 소금 | `pathSalt` 16진 문자열을 `grep -rF`로 `dist` 전체(평문)와 복호화한 내용에서 찾기 | 0건 |
| B1 평문 누출 | 위키에서 만든 민감 낱말 목록(stem 57, 핸들, `display_name` 32, `short_title`, `title`, 협찬 경로 값)을 `grep -F -f`로 `.vpe`·봉투 밖 모든 바이트(HTML의 `<main>` 밖, JS, CSS)에서 찾기 | 0건 |
| B2 경로 누출 | 같은 낱말 목록과 slug·인플루언서 slug를 `find dist` 출력(모든 파일·폴더 경로)에서 찾기. 페이지 폴더는 고정 11개와 `p/[0-9a-f]{12}/`뿐(03 E8) | 0건 |
| C1 미디어 메타데이터 | 표본 이미지 `sharp().metadata()`에 `exif`·`xmp` 없음, 표본 영상 `ffprobe -show_format`에 `title`·`comment` 없음 | 없음 |
| C2 색인·지도 | `dist`에 `sitemap*.xml` 없음, 모든 HTML에 `noindex` | 통과 |
| C3 레포·Actions | 실행 로그(`gh run view --log`)에 비밀번호 문자열 0(가려진 `***`만), 워크플로가 secret을 출력하지 않음, 모든 외부 액션이 SHA 고정(06 5.1·11절) | 통과 |

## 10. 한계 (정적 사이트의 보호 수준)

| 한계 | 설명 | 대응 |
|---|---|---|
| 오프라인 무차별 대입 | Pages가 공개라 누구나 로그인 페이지의 verifier와 주소를 아는 암호문을 내려받아 횟수 제한 없이 추측할 수 있다. 화면의 5회·30초 제한은 이 경우 효과가 없다 | 강도는 비밀번호가 정한다. 600,000회 PBKDF2는 추측 1회 비용만 올린다 |
| 현재 비밀번호(W5) | `vanaplace`는 회사명 소문자라 표적 공격자의 첫 추측 목록에 들어간다. 지금 상태의 실제 보호 수준은 "로그인 화면이 있음"에 가깝다 | 첫 배포(7-13) 전에 7절로 바꾸기를 권함(13절 열린 질문 1). → 2026-12-13 8-8에서 7절대로 바꿈. 새 값도 짧고 추측하기 쉬운 값이라 보호 수준은 같음(사용자가 설명을 듣고 수용) |
| 미디어 공개 | 미디어는 암호화하지 않았다(W6). 원본 raw가 레포에 공개돼 있으므로(W16 변경) 파생본 공개는 새로 드러내는 것이 없다. 해시 이름은 사이트만 보는 사람에게 "어느 게시물의 사진인지"를 숨긴다 | 받아들임. 레포를 다시 private으로 돌릴 때 S3(미디어 암호화)를 다시 본다 |
| 공개 Actions 기록 | public 레포 실행 기록으로 배포 시각·횟수·로그가 보인다 | 로그에 비밀값 없음(9.3 C3) |
| 옛 빌드 | 비밀번호를 바꾸면 서버에서는 옛 암호문이 사라진다(Pages는 마지막 배포만, Pages 아티팩트 보관 1일). 미리 받아 둔 사본은 옛 비밀번호로 계속 풀린다 | 7절 6, 받아들임 |
| 공용 PC | 7일 기억 키는 브라우저 프로필을 쓰는 누구나 쓸 수 있다 | 공용 PC에서는 "기억하지 않기", 로그아웃 |
| 부수 정보 | 암호문 길이로 페이지 크기, 결정적 IV로 빌드 사이 변경 여부, 글꼴 서브셋(06 8절)으로 위키에 쓰인 글자 집합(1,158자, 한글 976자)이 드러난다 | 받아들임 |
| 내부자 | 로그인한 팀원이 내용을 복사·공유하는 것은 막지 못한다 | 범위 밖 |
| GitHub 정책 | GitHub Pages 문서는 Pages를 민감한 거래(비밀번호 전송 등)에 쓰지 말라고 한다. 이 사이트는 비밀번호를 네트워크로 보내지 않는다(브라우저 안에서만 키 유도) | 기록만 |

## 11. 확정된 결정

| ID | 이 문서에서 쓰는 방식 |
|---|---|
| W1 | GitHub Pages 정적 호스팅이라 서버 인증이 없다 → 암호화로 보호 |
| W5 | id `admin`을 KDF 입력에 섞고, 비밀번호는 환경 변수로만. 변경은 재빌드(7절) |
| W6 | S2: `<main>`·제목·데이터 4종 AES-GCM, PBKDF2 키, 미디어 평문 + 해시 경로 |
| W10 | 내부 정보는 암호문 안에만(9.2 B) |
| W14 | `localStorage` 7일 / `sessionStorage` "기억하지 않기", 로그아웃 |
| W15 | 검색 색인도 `.vpe`로 암호화 |
| W16 | (2026-12-12 변경) 소스 레포 `contents-wiki`를 public으로 바꿔 그 레포 Actions가 빌드하고 같은 레포 Pages로 배포. 빌드 결과물은 커밋하지 않고 `github-pages` 아티팩트(보관 1일)로만 넘김. 남는 노출은 9.1 |
| W17 | 개별 페이지 주소 `/p/{h}/`, `pathSalt`는 A 등급(어디에도 없음), 경로 누출 검사 B2 |
| design.md 7.3 | 로그인 실패 5회 → 30초 대기, `?next=` 복귀, 세션 만료·복호화 실패 화면 |

## 12. 검증 체크리스트

| 항목 | 확인 방법 | 작업 |
|---|---|---|
| 로그인 전 직접 주소 | 저장소를 비운 브라우저에서 아무 `/p/{h}/`, `/_data/search.vpe`를 직접 열고 응답 본문에 B 등급 낱말이 없음(9.3 B1) | 7-12, 8-2 |
| 주소에 식별자 없음 | 9.3 B2 0건, 사이트를 돌며 모은 모든 주소(쿼리·해시 포함)에 stem·핸들·인플루언서 slug 0 | 7-12, 8-2 |
| 틀린 id·pw | `admin`/틀린 pw, 틀린 id/맞는 pw 모두 같은 문구, 키 저장 안 됨 | 8-2 |
| 실패 대기 | 5회 실패 → 30초 입력 잠김, 지나면 풀림 | 8-2 |
| 7일 기억 | 로그인 후 `vp-key.exp - iat == 604800000`, 시계를 8일 뒤로 돌린 프로필에서 세션 만료 화면과 `next` 복귀 | 8-2 |
| 기억하지 않기 | `sessionStorage`에만 키, 탭을 닫고 새로 열면 로그인 화면 | 8-2 |
| 로그아웃 | 두 저장소와 `vp-board-picks`가 비고, 열린 다른 탭도 잠김 | 8-2 |
| 비밀번호 변경 | 7절 대로 실행 → 옛 키 탭이 "비밀번호가 바뀌었다"로 감, 새 비밀번호로 열림, 배포 뒤 두 레포 아티팩트 0 | 8-8 |
| 복호화 실패 화면 | 봉투 1바이트를 바꾼 페이지를 로컬 미리보기로 열어 화면 확인, 키 유지 | 7-12 |
| 결정적 IV | 같은 입력으로 두 번 빌드해 `.vpe`·HTML 바이트가 같음, 한 글자 바꾼 페이지만 달라짐 | 7-12 |
| KDF 지연 | Chrome·Safari·Firefox에서 600,000회 유도 시간 기록, 1초 이하 | 7-12 |
| noindex·robots·sitemap | 9.3 C2 | 8-2 |
| 금지 목록 | 9.3 A1~A4, B1·B2, C1 모두 0 | 7-12(CI), 8-2 |
| 레포·Actions | 9.3 C3: 로그에 비밀값 0, 워크플로 권한 최소, 액션 SHA 고정 | 7-13, 8-2 |
| 비밀값 미저장 | 소스 레포 추적 파일에 `VP_SITE_PASSWORD=` 대입 0건(`git grep -n 'VP_SITE_PASSWORD='`), `.env`가 gitignore 대상(`git check-ignore .env`), Actions 로그에서 비밀값이 `***`로 가려짐. 토큰 값이 어느 레포 파일·이력에도 없음(`git grep -n 'github_pat_'` 0, 7-13 공개 전 이력 검사). 현재 값 `vanaplace`는 브랜드명이라 문자열 검색으로는 가릴 수 없으므로 7절 변경 뒤 새 값으로 `git grep -F` 0건 확인 | 7-13, 8-2 |

## 13. 열린 질문

없음. 비밀번호는 사용자가 10절의 한계를 듣고 W5 값 유지로 답했다(2026-12-12, decisions.md W5). 나중에 바꾸면 7절 절차를 따른다.

- 지난 판의 열린 질문 "페이지 경로에 stem·slug를 쓸까"는 W17(해시 주소)로, "공개 배포 레포에서 미디어 파일 목록이 보이는 것"은 빌드 결과물을 커밋하지 않는 방식으로 닫았다(2026-12-12). 같은 날 W16을 다시 바꿔 소스 레포 자체를 공개했다(9.1). 남는 노출은 9.1·10절.

## 구현 메모 (7-8)

7-12가 이어받을 화면 쪽 자리. 2026-12-12 기준.

- **로그인 화면**: `site/src/pages/login.astro` + `site/src/scripts/login-ui.ts`. 화면 상태만 있고 키 유도·복호화는 없다. `window.loginUi`가 `next`(돌아갈 주소), `setBusy(bool)`, `wrong()`, `lock(초)`, `noCrypto()`, `onSubmit(fn)`(지금은 빈 처리기)를 내놓는다. 이유 문구(`#login-reason`)는 `?reason=expired|rotated|logout` 값으로 고른다.
- **상태 화면**: `Base.astro`의 `<main>` 밖 템플릿 `#vp-state-decrypt`(복호화 실패), `#vp-state-loading`, `#vp-state-fail`. `window.vpStates.showDecryptFail()`, `showLoading()`, `failBox()`로 띄운다. 세션 만료는 로그인 화면 이유 문구로 처리한다.
- **A3와 경로 복사의 충돌 → 결정(2026-12-12, decisions.md "7-8 뒤 정리")**: A3 예외를 두지 않고 표기를 바꾼다. 본문 출처는 03 4절대로 `{자료} p.N`(링크 없음). 인용 복사는 위치 괄호의 `[[references/{자료}.pdf#page=N]]`을 `{자료} p.N`으로 바꿔 복사한다. 제품 사진 경로 복사는 폴더 없이 파일 이름만(`{파일}.jpg`). 7-12는 이 표기를 구현한 뒤 A3를 예외 없이 0건으로 통과시킨다.

## 구현 메모 (7-12)

2026-12-12 기준. 명세와 다르게 정했거나 명세가 비워 둔 곳.

- **파일**: 키 유도·봉투 `site/src/lib/vpe.ts`(브라우저·Node 공용, 표준 WebCrypto만), 빌드 전용 `site/src/lib/vpe-build.ts`(봉투 만들기·K_iv·gzip·비밀번호 읽기), 키 보관·실패 대기·`next` 검사 `site/src/lib/keystore.ts`, 부트 스크립트 `site/src/lib/boot.ts`, 페이지 복호화 `site/src/scripts/unlock.ts`, 데이터 복호화 `site/src/scripts/data.ts`, 로그인 `site/src/scripts/login-ui.ts`, 로그아웃 `site/src/scripts/auth.ts`. 빌드 8단계 `site/scripts/encrypt.mjs`, 9단계 `site/scripts/audit-dist.mjs`, salt `site/scripts/new-salt.mjs` → `site/crypto/kdf.json`(salt·kid·반복 600,000, 커밋 대상). 시험 `site/src/lib/crypto-7-12.test.ts`(46개), 헤드리스 점검 `docs/web/mockups/tools/auth-check.mjs`(40항목).
- **IV 계산(4절 보충)**: 머리 22바이트에 IV 자신이 들어 있어 4절 문장 그대로는 순환한다. IV = `HMAC-SHA256(K_iv, 머리 앞 10바이트(매직·버전·플래그·kid) ‖ UTF-8(논리 경로) ‖ 0x00 ‖ 암호화할 바이트)`의 앞 12바이트. 암호화할 바이트는 gzip 결과(페이지·데이터) 또는 평문(검증값, 플래그 0). AAD는 4절 그대로 머리 22바이트 ‖ 논리 경로.
- **gzip 머리**: Node가 쓰는 OS 바이트가 macOS 19, Linux 3으로 달라 3으로 고정했다(`gzipStable`). CI와 로컬이 같은 바이트를 만든다. 같은 입력으로 1분 간격 두 번 빌드해 페이지 봉투 110개·데이터 5개 파일이 모두 같은 바이트임을 확인했다.
- **데이터 암호화 자리**: `data-files.ts encode()`가 아니라 8단계 `encrypt.mjs`가 `dist/_data/*.vpe`(gzip)를 봉투로 감싸고 `versions.json` 해시를 다시 쓴다(06 3절 표대로). 그래서 astro build, `check --post`(7단계), 개발 서버는 비밀번호 없이 평문 gzip을 다루고, `data.ts`는 봉투면 풀고 gzip이면 바로 푼다.
- **페이지 변환**: `<main>` 안의 실행 스크립트(Astro가 컴포넌트 자리에 둔 `<script type="module">`)는 봉투에 넣지 않고 `</main>` 바로 뒤로 옮긴다. innerHTML로 넣은 스크립트는 실행되지 않기 때문이다. JSON 섬(`#vp-ui`, `#vp-post`)은 봉투 안. `<meta name="description">`은 지운다. 404는 평문(CSP만), 로그인은 평문 + 부트 스크립트 + `#vp-kdf`.
- **부트 스크립트와 개발 서버**: 부트 스크립트(키 없음·만료·kid 불일치·WebCrypto 없음 → 로그인, 로그인 화면에서 이미 로그인이면 `next`로)는 `encrypt.mjs`가 넣는다. Astro 출력(개발 서버, `npm run build:astro`)에는 없어 평문 페이지가 그대로 보이고 로그인은 검증 없이 `next`로 보낸다. 규칙은 `keystore.readKey`와 같고 시험이 같은 입력으로 비교한다.
- **본문 스크립트 기다리기**: `unlock.ts`가 `ready`(Promise)를 내놓고 본문을 다루는 모듈(`post.ts`, `posts-list.ts`, `influencers-list.ts`, `board.ts`, `graph/main.ts`, `toc.ts`, `tabs.ts`, `media.ts`, `page.ts`)이 첫 문장에서 `await ready`. `unlock.ts` 자신에는 최상위 await가 없어 공유 묶음을 막지 않고, 머리글 `chrome.ts`는 따로 둔 `<script>`라 복호화 실패 화면에서도 테마·검색·로그아웃이 된다. 실패하면 `ready`는 끝나지 않아 본문 스크립트가 돌지 않는다(콘솔 오류 0).
- **복호화 실패 화면의 "다시 로그인"**: 키는 자동으로 지우지 않지만(6절 표) 사용자가 "다시 로그인"을 누르면 지운다. 남겨 두면 로그인 화면의 "이미 로그인" 처리가 곧바로 같은 페이지로 되돌려 보내 단추가 듣지 않는다.
- **본문 넣은 뒤**: `document.title` 복원, `aria-busy` 제거, 해시가 요소 id면 그 자리로 스크롤, `vp:ready` 이벤트. 뒤로 가기 캐시로 되살아난 페이지(`pageshow.persisted`)는 키를 다시 보고 없으면 비우고 로그인으로.
- **로그인**: 확인 중에는 입력·체크박스·단추를 막는다(02 13절). 성공하면 실패 기록을 지우고 `location.replace(next)`. 저장소가 막힌 브라우저는 틀린 비밀번호와 다른 문구("이 브라우저가 저장을 막아 두어 로그인할 수 없습니다. 사생활 보호 설정을 확인해 주세요."). `next`는 `base`로 시작하고 `//`·`\`·공백·스킴·로그인 화면 자신·경로 속 `//`가 없을 때만.
- **로그아웃**: `location.replace`(뒤로 가기로 보호 페이지가 다시 열리지 않게). 다른 탭은 localStorage `vp-key` 삭제 이벤트로 `<main>`을 비우고 `?reason=logout&next={그 탭 주소}`로. sessionStorage로 로그인한 탭은 자기 키가 있으면 그대로 둔다.
- **CSP(8절)**: Astro `security.csp`는 쓰지 않았다. 스타일에도 해시를 넣어 `'unsafe-inline'`이 무시되므로 본문의 `style` 속성이 막힌다(Context7 Astro 문서 확인). 대신 `encrypt.mjs`가 HTML마다 실행 인라인 스크립트(부트·테마)의 SHA-256을 모아 8절 정책 그대로 `<meta http-equiv>`를 `<meta charset>` 바로 뒤에 넣는다. `audit-dist`가 해시가 맞는지 다시 계산한다. 헤드리스 순회 110쪽에서 CSP 위반 0.
- **A3 결정 적용(구현 메모 7-8)**: 인용·행 복사의 `[[references/{자료}.pdf#page=N]]` → `{자료} p.N`, `[[references/img/…/{파일}]]` → `{파일}`(`plainRefs`), 제품 사진 경로 복사 `data-path`는 파일 이름만, 안내 페이지 복사 표도 같은 표기. 위키 서술(인용 밖) 다섯 곳의 `meta.json`·`references/`는 화면에서 "수집 메타데이터"·"회사 자료 폴더"로 보인다(`maskInternalNames`, 위키 원문은 그대로, 인용 안은 건드리지 않음). 9.2 B등급인 `notion_url`(`notion.so|com`)과 자료명 표기 `VANAPLACE_IR_Deck p.N`은 A3 패턴에서 뺐다(A2 평문 검사에는 그대로). 결과 A3 0건.
- **B1·B2 공개 낱말**: 평문 로그인 화면에 이미 보이는 낱말은 누출로 셀 수 없어 뺀다(제목이 "협찬" 한 낱말인 게시물 1건, 회사 slug `vanaplace` = 워드마크 파일 이름). 비밀번호 문자열도 같은 이유로 지금 값은 A3에서 경고만 낸다(12절).
- **9단계 결과(2026-12-12)**: A1 허용 형식만(avif 3061, webp 2533, html 112, mp4 97, js 26, css 4, vpe 4, woff2 3, png 3, svg 2, json 1, txt 1), A2 0, A3 0, A4 0, B1 0(민감 낱말 396개, 봉투 밖 텍스트 파일 146개; 인용 원문 표본 422개 평문 0, 복호화 내용에서 422개 확인), B2 0, C1 0(이미지 40장·영상 10개), C2 0. 왕복: 페이지 110/110, 데이터 4, 검증값 1이 맞는 비밀번호로 풀리고 틀린 비밀번호·틀린 아이디(`Admin`)·다른 경로·1비트 변조 89건이 모두 실패. 8단계 0.1초, 9단계 1.8초.
- **지연 실측(3절 요청)**: PBKDF2 600,000회 + HKDF, 5회. Chrome(헤드리스, Apple M5) 36~40ms, WebKit(Playwright 캐시의 WebKit 빌드 r2388, Safari 엔진) 64~73ms, Node 44ms(3절). Firefox는 이 PC의 Playwright Firefox 빌드가 맞지 않아 재지 못했다(8-2에서 실제 Firefox로). 로그인 제출 → `next` 페이지 본문까지 126~146ms(키 유도 포함). 페이지 복호화 + 압축 해제(110쪽, 로컬 미리보기, 1440): 중앙 0.8ms, p95 1.5~1.8ms, 최대 3.5ms(봉투 최대 29.1KB). 탐색 시작 → 본문 넣음 중앙 19~21ms, 첫 그리기(FCP) 중앙 24ms라 대부분의 페이지는 첫 그리기 전에 본문이 들어간다(본문 넣음 − FCP 중앙 −6ms, p95 +3ms). 빈 `<main>` 깜박임은 보이지 않았다.
- **JS 무게**: 새 묶음 `unlock` 1.4KB, `vpe`(키 유도·봉투·키 보관) 2.3KB gzip. 로그인 묶음 2.0KB gzip.
- **상태 화면 문구**: 복호화 실패 보조 문장을 "위키가 새로 올라오는 중이었을 수 있습니다. 새로 고침하고, 그래도 안 되면 다시 로그인해 주세요."로 바꿨다(7-8 문장 "로그인이 끝났거나…"는 만료가 이 화면에 오지 않아 맞지 않음). 좁은 화면에서 제목이 "열 / 수 없습니다"로 갈리지 않게 묶었다.
- **헤드리스 점검(auth-check.mjs 40항목 통과)**: 로그인 전 직접 주소 → `next`·`reason=none`, 틀린 비밀번호·아이디 같은 문구와 키 미저장, 5번째 실패 잠금·다시 열어도 유지·풀림, 맞는 로그인 → `next`(해시 포함), `exp − iat = 604800000`, 이미 로그인, `next` 검사 3종, 복호화 실패(키 유지, 머리글 동작, "다시 로그인"은 키를 지우고 폼), 데이터·검색 색인 복호화 실패(그 영역만), kid 다른 봉투 → `rotated`, 로그아웃(두 저장소·담기 목록, 다른 탭 잠김, 뒤로 가기), 기억하지 않기(새 탭 로그인), 시계 8일 뒤 → `expired`와 복귀, WebCrypto 없음, 110쪽 순회 콘솔 오류 0. 스크린샷 `docs/web/mockups/shots/impl-7-12/` 16장(로그인 기본·틀림·만료, 복호화 실패 × 1440·375 × 라이트·다크).

## 구현 메모 (8-2)

2026-12-13 보안 검수(`docs/web/review/8-2-security.md`). 명세와 다르게 정했거나 명세가 비워 둔 곳.

- **9.3 A2·A3 보강**: A2 패턴에 `/Users/`(로컬 절대경로), `sourceMappingURL`, `VP_SITE_PASSWORD`를, A3에 `/Users/`, `VP_SITE_PASSWORD`를 더했다. 평문(봉투 밖) 비밀번호 문자열도 센다. 지금 값은 로그인 화면에 보이는 낱말이라 A3처럼 경고만 낸다(12절). 7절로 바꾼 뒤에는 오류다.
- **공격자 관점 점검 도구**: `docs/web/mockups/tools/sec-probe.mjs`. 로그인 없이 주소로 직접 받기(고정 11쪽, `/p/` 표본·무작위, `.vpe`, robots·sitemap, 금지 경로 34개, 소스맵, 미디어 이름)와 브라우저 점검(`next` 변형 12종 × 2경로, `reason` 주입, 다른 출처 요청·iframe, 키 유도 시간)을 한다. `--browser chromium|firefox|webkit`.
- **KDF 지연(3절, 7-12에서 못 잰 Firefox)**: Playwright 1.66.0의 Firefox 162.0(빌드 1586)에서 600,000회 + HKDF 49~54ms, WebKit 27.2(빌드 2405) 66~77ms, Chrome 158 37~42ms(배포본 출처, 5회). Firefox(NSS)는 같은 입력의 PBKDF2 결과를 캐시해 두 번째부터 0ms가 나오므로 입력을 바꿔 가며 잰다.
- **Actions 로그 가림과 비밀번호**: GitHub는 secret 값을 로그의 모든 자리에서 `***`로 바꾼다. 지금 값은 파일 이름에도 있는 낱말이라 `wiki/company/***.md`, `_astro/***-wordmark…svg`처럼 가려진 자리가 값을 알려 준다. 7절 1단계에서 새 값은 레포 경로·로그에 나올 수 있는 낱말을 피한다(무작위 패스프레이즈면 충족).
- **봉투 밖에 남는 것(받아들임, 10절 부수 정보에 더함)**: `<body data-page>`와 페이지별 모듈 스크립트 이름(`PostPage…js` 등)으로 `/p/{h}/`가 게시물·인플루언서·제품·종합 중 무엇인지 드러난다. 바닥글의 "회사 기준" 링크가 회사 쪽 `/p/{h}/` 하나를 평문으로 가리킨다(01이 정한 링크). 로그인 연출컷의 `alt`에 회사 제품명(Trofico 4DROPS, Vassilakis)이 있다(C 등급).
- **바닥글 기준일**: 바닥글의 마지막 빌드 시각·최신 게시일·최신 수집일이 평문이다. 2절("머리글·바닥글 … 데이터에서 온 글자가 없어야 함")과 01 바닥글 정의가 어긋난다. 사용자 확인 대기(보고서 "사용자 확인 필요" 2).
- **미디어 id → raw 경로 표(8-1에서 넘어옴)**: 게시물 쪽 `<main>` 끝 JSON 섬의 표는 봉투 안이다. 9.2 B 등급 "raw 경로(보드 복사용)"에 해당해 설계에 맞다. 평문 `raw/(blog|insta)/` 0건.

## 구현 메모 (8-4)

- 저장소가 막힌 브라우저 문구를 "브라우저 저장소를 쓸 수 없어 로그인하지 못했습니다. 사생활 보호 설정을 확인해 주세요."로, 복호화 실패 보조 문장을 "위키를 새로 올리는 중이면 잠시 열리지 않습니다. 새로 고침해 보고 그래도 안 되면 다시 로그인해 주세요."로 바꿨다(위 7-12 메모의 문장을 대신한다). 잠금 문구는 02 구현 메모 8-4.
