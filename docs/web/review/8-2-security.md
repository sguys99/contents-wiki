# 8-2 보안 검수

검수일 2026-12-13. 대상은 배포본(https://sguys99.github.io/contents-wiki/, 커밋 219f201, Actions `site` 실행 48994264271 성공 뒤)과 로컬 빌드(`site/dist`, `astro preview`)다. 기준은 `docs/web/spec/05-login-encryption.md` 전체(9절 금지 목록, 9.3 검사, 12절 체크리스트의 8-2 행)와 `docs/web/decisions.md` W5·W6·W14·W16·W17이다. 기존 도구를 다시 돌리고, 도구가 놓칠 수 있는 것을 따로 찾는 공격자 관점 점검을 더했다.

## 1. 범위와 방법

| 항목 | 내용 |
|---|---|
| 배포본 사본 | 로컬 `dist`의 파일 목록 5,847개를 배포 주소에서 모두 받았다. 텍스트·봉투(html 112, js 26, css 4, vpe 4, svg 2, json 1, txt 1)는 전부 내려받고, 미디어 5,691개는 HEAD로 길이를 비교. 로컬 빌드는 바닥글 빌드 시각과 그에 따른 봉투가 달라(112개) 배포본 텍스트로 바꾼 사본을 만들고, 사본과 배포본이 5,847/5,847 같음을 다시 확인. 이후 파일 검사는 이 사본(= 배포본)으로 했다 |
| 기존 도구 | `site/scripts/audit-dist.mjs`(9.3 A1~A4·B1·B2·C1·C2·R)를 배포본 사본에, `docs/web/mockups/tools/auth-check.mjs`(40항목, `--crawl`)를 배포 주소와 로컬 미리보기에 |
| 새 도구 | `docs/web/mockups/tools/sec-probe.mjs`(이번에 추가). H: 로그인 없이 주소로 직접 받기, B: 브라우저(`--browser chromium\|firefox\|webkit`) |
| 독립 낱말 검사 | `audit-dist`와 따로 위키 frontmatter에서 낱말 목록을 만들었다(stem 57, 핸들 52, display_name 32, title 48, short_title 57, 원문·Notion 주소 114, 협찬 경로 3, raw 경로 57, 태그 76, 요리명 19, 제품 slug 7·별칭 32, 인플루언서 slug 32, 인용 266, 요약 문장 186, 초안 폴더 1). 봉투 밖 모든 파일(미디어·글꼴 바이트 포함)에서 검색. 이어서 모든 봉투를 풀어 얻은 글자 조각 11,779개 중 6자 이상이 평문에도 있는지 n-gram 대조 |
| 미디어 | 이미지 5,597개 전수 `sharp().metadata()`(exif·xmp·iptc·icc·comments) + 바이트 문자열 검색, 영상 97개 전수 `ffprobe -show_format -show_streams` 태그 |
| 레포·Actions | `gh run view --log` 최근 3회, 워크플로 2개, `git grep`·`git ls-files`·`git log --all -G`(108커밋), `gh api`로 Pages·보안 설정 읽기(바꾸지 않음) |
| 버전 | Node v24.18.0, playwright-core 1.66.0, Chrome 158.0.8127.109(설치본), Firefox 162.0(Playwright 빌드 1586), WebKit 27.2(빌드 2405), ffprobe(Homebrew) |
| 비밀번호 | `site/.env`에서 읽어 도구에 넘기기만 했다. 로그 검색은 건수만 셌다 |

Firefox·WebKit은 `docs/web/mockups/tools`에서 `npx playwright@1.66.0 install firefox webkit`로 받았다(7-12의 빌드 불일치 해소).

## 2. 결과

| 항목 | 기준 | 실측 | 판정 |
|---|---|---|---|
| 로그인 전 고정 11쪽 | 200, 봉투 1개, 제목 일반 문구, noindex·CSP·referrer 메타 | 11/11. 로그인은 "로그인, VANAPLACE 위키", 404는 평문 안내만 | 통과 |
| 로그인 전 `/p/{h}/` | `<main>`에 봉투만, 없는 해시 404 | 표본 10쪽 봉투만, 무작위 5개 404 | 통과 |
| 로그인 전 데이터 | `/_data/*.vpe`가 봉투(평문 gzip 아님) | 4/4 `VPE1`, `versions.json`은 16진 해시 4개뿐 | 통과 |
| B 등급 평문 누출(독립 목록) | 0 | stem·핸들·이름·제목·짧은 제목·주소·경로·태그·요리명·인용·요약 모두 0. 적중 2개는 로그인 연출컷 `alt`의 회사 제품명(Trofico, 4DROPS. C 등급) | 통과 |
| 복호화 조각 n-gram | 데이터에서 온 글자 없음 | 61개 적중: UI 문구(목록·화면 이름), 코드 식별자(`published_at`, `carousel` 등), 제품 색 토큰(`--data-trofico`), 연출컷 alt, 회사 쪽 해시, 바닥글 날짜 3개(빌드 시각·최신 게시일·최신 수집일) | 바닥글만 확인 필요(4절 2) |
| `audit-dist` 배포본 | 9.3 모두 0 | A1 허용 형식만, A2 0, A3 0, A4 0, B1 0(낱말 396, 봉투 밖 파일 146, 인용 표본 422 평문 0), B2 0, C1 0, C2 0, R 110쪽·데이터 4·검증값 1 왕복, 실패해야 할 89건 모두 실패 | 통과 |
| 금지 경로 | 404 | `.env`, `site/.env`, `.git/config`, `.git/HEAD`, `CLAUDE.md`, `index.md`, `raw/`, `references/`, `wiki/`, `docs/`, `crypto/paths.json`, `_data/*.json`, `.DS_Store` 등 34개 모두 404. `m/`·`_astro/`·`_data/`·`p/` 디렉터리 열람 404 | 통과 |
| 소스맵 | 0 | `.js.map` 26개 모두 404, `sourceMappingURL` 0, dist에 `.map` 파일 0 | 통과 |
| 평문 패턴 | 0 | `/Users/` 0, `raw/(blog\|insta)/` 0, `VP_SITE_PASSWORD`·`.env` 0, `localhost` 0, 이메일 0, 외부 주소는 SVG 이름공간 `www.w3.org`뿐 | 통과 |
| 복호화 내용 패턴 | 0 | `/Users/` 0, `VP_SITE_PASSWORD` 0, `<iframe` 0, 외부 `src`·`srcset`·`poster` 0, 개인 메일 0, 쿠키·`sessionid` 0 | 통과 |
| 미디어 이름 | 추측 불가 | 5,691개 모두 `m/{20자 16진}[-변형]`(80비트). 파일 이름에 핸들·원본 경로 0 | 통과 |
| 미디어 메타데이터 | exif·xmp·GPS 없음 | 이미지 5,597개 exif·xmp·iptc·icc·comments 0. "GPS" 세 바이트가 압축 데이터 우연 일치로 12개에 있으나 메타 블록 없음. 영상 97개 태그는 `encoder Lavf63/Lavc63`, `handler_name`, `language und`, 브랜드뿐(제목·주석·생성 시각·위치 0) | 통과 |
| `noindex`·robots·sitemap | 메타, Disallow, sitemap 없음 | 112쪽 메타 있음, `robots.txt` `Disallow: /`, sitemap 3종 404. 응답 헤더 `X-Robots-Tag`는 Pages가 보내지 않음(05 8절대로 메타에 기댐). 호스트 루트 `robots.txt`는 `Allow: /`이고 그 sitemap에 `contents-wiki` 0건 | 통과 |
| CSP | 실제 응답에 있음 | 112쪽 `<meta http-equiv>`가 첫 스크립트 앞, 해시 일치(`audit-dist` R). 헤더 CSP 없음(Pages) | 통과 |
| 틀린 id·pw | 같은 문구, 키 미저장 | 배포본·로컬 모두 통과("아이디 또는 비밀번호가 맞지 않습니다. 남은 시도 4번.") | 통과 |
| 실패 대기 | 5회 → 30초 | 잠금·다시 열어도 유지·풀림 통과 | 통과 |
| 7일 기억 | `exp − iat = 604800000` | 604800000, 저장값에 비밀번호 없음 | 통과 |
| 기억하지 않기 | sessionStorage만, 새 탭 로그인 | 통과 | 통과 |
| 로그아웃 | 두 저장소·담기 목록, 다른 탭, 뒤로 가기 | 모두 통과 | 통과 |
| 세션 만료 | 8일 뒤 `expired`, `next` 복귀 | 통과(해시 포함 복귀) | 통과 |
| `next` 열린 리디렉트 | 사이트 밖으로 안 감 | 기존 3종 + 새 12종(`https://`, `//`, `/\`, `\\`, `javascript:`, 대소문자 섞은 스킴, 앞 공백, `{base}/evil`, `{base}..//`, `%2F%2F`, `data:`, 로그인 자신) × (이미 로그인, 로그인 제출) 모두 사이트 안, 대화상자 0. 세 엔진 같음 | 통과 |
| `reason` 주입 | 정해진 문구만 | `<img onerror>` 값 → 요소 0, 안내 줄 빈칸 | 통과 |
| 다른 출처 요청 | 0 | 로그인 뒤 110쪽 순회, Chrome·Firefox·WebKit 모두 0, iframe·embed·object 0 | 통과 |
| KDF 지연 | 1초 이하 | 600,000회 + HKDF 5회: Chrome 37~42ms, Firefox 49~54ms, WebKit 66~77ms. 로그인 제출 → 본문(배포본) Chrome 188~208ms, WebKit 231ms, Firefox 95ms(같은 입력 캐시 영향, 아래) | 통과 |
| `auth-check` | 40항목 | 배포본 40/40(순회 110쪽 콘솔 오류 0, 로그인 → 본문 1,076ms는 네트워크 포함), 로컬 40/40(137ms) | 통과 |
| 레포 비밀값 | 0 | `git grep 'VP_SITE_PASSWORD='` 3건은 모두 문서 속 자리표시(`…`·검사 명령), 값 0. `git check-ignore`가 `site/.env`, `.env`, `site/dist`, `.queue`, `references` 모두 출력. 추적 파일에 `.env`·쿠키·`.queue/`·`references/` 0. 토큰 패턴(`ntn_`, `secret_`, `github_pat_`, `ghp_`, `sessionid` 값) 현재 0, 이력 108커밋 0(적중 3커밋은 문서 속 검사 명령) | 통과 |
| Actions 로그 | 값 0, `***`만 | 최근 3회 로그에서 비밀번호 문자열 0, 가림 13~14곳. 다만 가림 자리가 값을 알려 줌(3절 D1) | 결함(설계 쪽) |
| 워크플로 | 권한 최소, SHA 고정 | 최상위 `permissions: {}`, 빌드 `contents: read`, 배포 `pages: write`·`id-token: write`. 외부 액션 9곳 모두 40자 SHA. secret은 `env:`로만 넘김, 입력값(`media_release`)도 `env:` 경유. 트리거는 `push`(main)·수동뿐(`pull_request_target` 없음). 릴리스 0개(씨앗 릴리스 지움), Pages 아티팩트 3개 보관 1일 | 통과 |
| HTTPS | 강제 | `https_enforced: true`, `http://` → 301 | 통과 |

## 3. 발견한 결함과 조치

| ID | 내용 | 조치 |
|---|---|---|
| D1 | 비밀번호가 사실상 공개돼 있다. 현재 값이 public 레포의 `docs/web/decisions.md` W5, `docs/web/spec/05-login-encryption.md` 10절, `docs/web/mockups/site-c/README.md`에 평문으로 있다. 배포 주소와 레포 이름이 같아 사이트만 본 사람도 쉽게 찾는다. 또 Actions가 secret을 로그의 모든 자리에서 가려 `wiki/company/***.md`, `_astro/***-wordmark…svg`처럼 값이 회사 slug임을 드러낸다 | 고치지 않음. 비밀번호 변경은 8-8 몫이고 값 선택은 사용자 결정(4절 1). 05 구현 메모 (8-2)에 "새 값은 레포 경로·로그에 나오는 낱말을 피한다"를 남김 |
| D2 | `audit-dist` A2·A3가 로컬 절대경로(`/Users/`), 소스맵 주석, 비밀값 변수 이름을 보지 않았고, 비밀번호 문자열은 복호화 내용(A3)에서만 셌다. 지금 dist에는 없지만 회귀를 막을 장치가 없었다 | `site/scripts/audit-dist.mjs:39-41` 패턴 추가, `:158-160`·`:240-243` 평문 비밀번호 검사 추가(공개 낱말이면 경고, 아니면 오류). 주입 시험: JS 한 개에 세 낱말을 넣은 사본에서 A2 3건 오류 확인 |
| D3 | Firefox(NSS)는 같은 입력의 PBKDF2 결과를 캐시한다. 같은 비밀번호로 다섯 번 재면 52, 0, 0, 0, 0ms가 나와 지연을 잘못 잰다 | `sec-probe.mjs`는 회마다 입력을 바꿔 잰다. 사이트 동작에는 영향 없음 |

8-2 체크리스트(05 12절) 가운데 명세 위반으로 고칠 것은 없었다. 바닥글 기준일(4절 2)은 명세 두 곳이 어긋나 판단을 사용자에게 넘긴다.

### 8-1에서 넘어온 질문: 미디어 id → raw 경로 표

게시물 쪽 `<main>` 끝 JSON 섬(`#vp-post`)의 미디어 id → `raw/{platform}/{stem}/…` 표는 페이지 봉투 안에 있다. 05 9.2 B 등급 "raw 경로(보드 복사용)"는 암호문 안에만 두도록 정해져 있어 설계에 맞다. 평문 쪽 `raw/(blog|insta)/` 0건, 미디어 파일 이름에 경로 흔적 0건을 확인했다. 로그아웃 때 같은 경로가 든 `vp-board-picks`도 지워진다(auth-check 통과). 고칠 것 없음.

## 4. 사용자 확인 필요

1. **비밀번호(D1)**. 지금 값은 public 레포 문서와 Actions 로그 가림 자리로 누구나 알 수 있다. 다만 W16 변경 뒤 레포에 원문·위키가 모두 공개돼 있어, 비밀번호가 새도 사이트에서 더 드러나는 내용은 거의 없다(사이트의 회사 사진 파생본은 원래 암호화하지 않음).
   - (가) 8-8에서 05 7절대로 무작위 패스프레이즈로 바꾸고, 바꾼 뒤 W5·05 10절·site-c README의 값 표기를 "05 7절로 변경"으로 고친다. 옛 값은 git 이력에 남지만 더 쓸모없다. **추천.** 나중에 레포를 다시 private으로 돌릴 때 보호가 실제로 생기는 조건이기도 하다.
   - (나) 지금 값을 유지하고 "로그인 화면이 있음" 수준임을 받아들인다(05 10절 현재 서술).
2. **바닥글 기준일 평문**. 바닥글의 마지막 빌드 시각, 최신 게시일(2026-06-28), 최신 수집일(2026-12-11)이 봉투 밖에 있다. 01은 바닥글에 이 값을 두라고 했고, 05 2절은 머리글·바닥글에 "데이터에서 온 글자가 없어야 함"이라 했다. 같은 값은 public 레포에서도 보인다.
   - (가) 받아들이고 05 2절에 "바닥글 기준일 3개는 평문 허용(C 등급)"을 적는다. **추천**(드러나는 것은 날짜 셋).
   - (나) 바닥글 값을 봉투 안으로 옮겨 복호화 뒤 채운다(`encrypt.mjs`·`unlock.ts` 수정, 복호화 전 바닥글 빈칸).
3. **IR 자료에서 온 회사 서술이 public 레포에 평문으로 있다**. `wiki/company/vanaplace.md`에 `VANAPLACE_IR_Deck` 인용 7곳(소싱 방식, 유통 채널, 2027년 이후 신규 카테고리 계획, 인용 문구 2개)이 있다. 사이트에서는 봉투 안(9.2 B 자료명)이라 문제없지만 레포 원본은 누구나 읽는다. 재무 수치는 없다.
   - (가) 회사가 공개해도 된다고 하면 그대로 둔다. (나) 아니면 IR 근거 줄을 소개서 근거로 바꾸거나 지운다. 회사 확인 뒤 정하기를 추천.
4. **GitHub 보안 설정(바꾸지 않음, 보고만)**. public 레포인데 secret scanning·push protection이 꺼져 있다(`security_and_analysis` 모두 disabled). public 레포는 무료이므로 켜기를 추천(Settings → Code security). `sha_pinning_required`도 false인데 워크플로는 이미 모두 SHA 고정이다. 또 `CLAUDE.md` 인스타 수집 절에 개인 Gmail 주소가 있다(쿠키 프로필 설명). 남겨도 되는지 확인.

## 5. 남은 한계 (받아들임, 05 구현 메모 8-2에 기록)

| 한계 | 설명 |
|---|---|
| 페이지 종류 노출 | `<body data-page>`와 모듈 스크립트 이름(`PostPage…js`)으로 `/p/{h}/`가 게시물·인플루언서·제품·종합 중 무엇인지 봉투 밖에서 보인다. 주소 자체는 48비트 해시라 열거할 수 없다 |
| 평문 링크 하나 | 바닥글 "회사 기준"이 회사 쪽 `/p/{h}/`를 평문으로 가리킨다(01이 정한 링크, 내용은 봉투) |
| iframe 띄우기 | Pages는 응답 헤더를 정할 수 없어 `X-Frame-Options`·`frame-ancestors`(메타로는 안 됨)가 없다. 다른 사이트가 iframe으로 띄울 수 있으나, 현재 브라우저들은 제3자 iframe의 저장소를 분할하므로 기억된 키가 보이지 않고 로그인 화면만 뜬다 |
| `Access-Control-Allow-Origin: *` | Pages 기본값. 다른 사이트의 스크립트도 `.vpe`를 받을 수 있지만 원래 공개 암호문이다 |
| 캐시 | `Cache-Control: max-age=600`. 로그아웃 뒤 캐시에 남는 것은 봉투뿐이고 뒤로 가기 캐시는 키를 다시 본다(auth-check 통과) |
| 오프라인 대입 | 로그인 화면의 verifier로 횟수 제한 없이 추측 가능(05 10절, 그대로) |

## 6. 바꾼 파일

- `site/scripts/audit-dist.mjs`: A2·A3 패턴 보강, 평문 비밀번호 검사(D2)
- `docs/web/mockups/tools/sec-probe.mjs`: 새 점검 도구(H 7항목, B 5항목)
- `docs/web/spec/05-login-encryption.md`: 끝에 "구현 메모 (8-2)"

검증: `npm test` 303/303, `npm run typecheck` 오류 0, `npm run build` "빌드 전 점검: 오류 0", "빌드 후 점검: 오류 0", "배포물 검사: 통과"(A2·A3 비밀번호 경고 2줄은 4절 1의 현재 값 때문), "빌드 끝: 11.1초". 루트 `uv run pytest -q` 460 통과. `sec-probe.mjs` 배포본 Chrome·Firefox·WebKit 각 12/12, 로컬 12/12.

다시 돌리는 법:

```
cd docs/web/mockups/tools
node auth-check.mjs https://sguys99.github.io/contents-wiki/ --dist <배포본과 같은 dist> --crawl
node sec-probe.mjs https://sguys99.github.io/contents-wiki/ --dist <같은 dist> --browser firefox
```

배포본과 로컬 `dist`가 다르면(빌드 시각) `--dist`는 페이지·미디어 목록에만 쓰이므로 같은 커밋의 로컬 빌드를 줘도 된다.

## 7. 다음 작업으로 넘길 것

- 8-8: 비밀번호 변경 리허설 때 4절 1의 결정을 따른다. 새 값은 레포 경로·로그에 나오는 낱말이 아니어야 한다(Actions 가림이 값을 드러냄). 바꾼 뒤 `npm run build`의 A2·A3 경고가 사라지는지(이제 오류로 잡힘) 확인.
- 8-6: Playwright 1.66.0용 Firefox(빌드 1586)·WebKit(빌드 2405)를 설치해 두었다. `sec-probe.mjs --browser firefox|webkit`가 두 엔진에서 로그인과 110쪽 순회를 통과했다. `auth-check.mjs`는 아직 Chrome 고정이다.
