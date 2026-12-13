# 8-6 반응형·브라우저 점검

2026-12-13. Phase 8 작업 8-6. 기준은 spec 01 반응형 절, 04 11절(터치·375), 각 spec "검증 체크리스트"의 8-6 행, DESIGN.md Layout.

## 1. 결과 요약

| 항목 | Chrome | Firefox | WebKit |
|---|---|---|---|
| 배치 점검 (120쪽 × 폭 5 × 테마 2 = 1,200화면) | 7/8 | 7/8 | 7/8 |
| 기능 시나리오 (selftest·css·func) | 56/56 | 56/56 | 56/56 |
| 기기 흉내 (device) | Pixel 7 25/25 | (isMobile 미지원, 해당 없음) | iPhone 15·iPad 35/37 + 확인 불가 1 |
| 엔진 화면 비교 (31화면 × 2쌍 = 62) | 기준 | 차이 0.5~5.5% | 차이 0.5~4.7% |

- 배치 점검 8항목 중 가로 스크롤·화면 밖·부모 밖·잘림·0 크기·깨진 사진·콘솔 오류 7항목은 세 엔진 1,200화면 모두 0. 남은 1항목(같은 층 글자 겹침)은 그래프 5상태 × 테마 2 = 10화면이고 모두 5절의 지도 이름표다(테마당 쌍 수 Chrome·WebKit 20, Firefox 49). iPad 2건 실패도 같은 지도 이름표(820 지도·지도 주제 모드 각 2쌍).
- 고친 결함 16건(2절). 화면 비교에서 큰 칸이 나온 곳은 릴스 1440의 영상 조작 막대뿐(엔진마다 기본 컨트롤 모양이 다름, 정상).
- iPhone Safari 실기기는 사용자가 `docs/web/review/8-6-iphone-checklist.md` 14항목으로 확인한다. 결과 칸은 비워 둠.
- Android Chrome은 Playwright Chromium 기기 흉내(Pixel 7, 412×839, DPR 2.625, 터치)로 대신했다(사용자 결정 2026-12-13). 실기기 확인은 아님.

## 2. 고친 결함

| # | 증상 | 엔진·폭 | 고친 곳 |
|---|---|---|---|
| 1 | 인용에 긴 주소(스마트스토어 URL)가 있으면 인용 칸이 화면보다 넓어짐. `p/543a5c4cc859/` | 셋 다 375·320 | `site.css:452~453` `.quote` 열 `minmax(0, 1fr)`, 인용문 `overflow-wrap: anywhere` |
| 2 | 1을 고친 뒤 본문·인용 속 바깥 링크(`a.ext`, inline-flex nowrap)가 393·412에서 넘침 | 셋 다 393·412 | `site.css:51` `.prose .ext, .quote .ext` 줄바꿈 허용 |
| 3 | 제품 사진 설명(`li.pimg`)이 칸 밖으로 20px 넘침. `p/3d9bb373a87e/` Valeri Dark | Firefox·WebKit 전 폭, Chrome 320 | `site.css:928·937` `.pimg` 열 `minmax(0, 1fr)`, 설명 줄바꿈 |
| 4 | 뷰어·원문 캡처·장면 대화상자에서 Tab이 마지막 단추 다음 주소창으로 나감(8-5 넘김) | 셋 다 | `live.ts:25` `trapTab` 추가, `viewer.ts:85·163`, `post.ts:349`. 원생 `<dialog>` 유지 |
| 5 | Safari에서 테마 메뉴 항목을 누르면 메뉴가 먼저 닫혀 선택이 안 됨(누른 단추가 초점을 받지 않아 focusout의 relatedTarget이 null) | WebKit | `chrome.ts:38`, `login-ui.ts:194` 다음 초점이 있을 때만 닫기 |
| 6 | 필터 시트가 열린 채 초점이 body에 있으면 Esc로 닫히지 않음(Safari는 누른 단추에 초점이 가지 않아 흔함) | WebKit | `sheet.ts:56` 문서 Esc. 열린 대화상자가 있으면 넘김 |
| 7 | 1440 지도에서 패널을 열면 고른 노드 오른쪽 이름표가 패널 밑으로 들어감(8-5 넘김) | 셋 다 | `map.ts:732` `ensureVisible`, `resize`. 이름표 오른쪽 끝 1024 ≤ 패널 왼쪽 1056 |
| 8 | 움직임 줄이기에서 지도 확대·축소·맞춤 단추를 눌러도 화면이 그대로 | 셋 다 | `map.ts:767·889·896` 카메라를 바로 옮긴 뒤 `applyScale()` |
| 9 | 375 지도(덩굴)에서 확대·맞춤 단추가 쓸모없이 마지막 줄을 덮음 | 셋 다 375 | `graph-map.css:7` 단추 숨김, `map.ts:281` 아래 여유 56px |
| 10 | 그래프 찾기 입력 14px라 iOS가 초점에서 화면을 확대함 | 터치 기기 | `graph.css:26` `pointer: coarse`에서 16px 이상 |
| 11 | 끌기 시작 `setPointerCapture`가 끝난 포인터에 오류를 던짐(콘솔 오류) | 셋 다(빠른 손가락) | `kit.ts:169` try/catch |
| 12 | 도구 보기 768·820 세로 태블릿에서 고리 지름 84~136px, 제품 배지 겹침 | 셋 다 | `tool.ts:753` 여백 판정을 판 폭 640 미만으로. 고친 뒤 380·432px |
| 13 | 도구 보기 좁은 판 나무에서 사람 이름표가 게시물 제목과 겹침(4DROPS 펼침 9명, 8-4 넘김 "좁은 화면 판 안 글 줄바꿈"과 같은 자리) | 셋 다 375·768 | `tool-geom.ts:112` 좁은 판은 사람 점을 첫 게시물 줄에. 단위 테스트 1건 |
| 14 | 도구 보기 주제 모드에서 태그 51개가 서로, 그리고 제품 배지 위에 포개짐(1024에서 같은 층 겹침 89쌍). 글자는 화면 크기인데 자리는 맞춤 배율(약 0.8)로 줄어서 | 셋 다 전 폭 | `tool.ts:743` `ringFit`(맞춤 배율을 배치에도 씀), `tool.ts:257~` 배지·안내를 고정 장애물로, `tool.ts:267` 원판 넓이 60% 예산으로 건수 순 싣기(피할 표현은 늘), `tool-geom.ts:24` `relaxTags` 고정 상자·좁은 틈 합치기·마무리 60회. 단위 테스트 1건. 실린 수 1440 20, 1024 11, 768 14, 375 12, 320 4. 주제 설명 첫 문장에 실린 수를 적음 |
| 15 | 도구 보기 320에서 4DROPS 배지와 EG200·MG200 배지가 가운데서 겹침 | 셋 다 320 | `tool.ts:229` 가운데 선에서 6px 떨어질 때까지 바깥으로 |
| 16 | 그래프 패널 게시물 단추(`.gp-post`)의 누름 배경이 왼쪽으로만 8px 나가고 오른쪽은 8px 모자람 | 셋 다 | `graph.css:101` 폭 `calc(100% + 2 × space-xs)`. 배치 점검은 음수 여백만큼의 내밂을 넘침으로 치지 않게 함(`xbrowser.mjs:200`) |

스크린샷: `shots/8-6/graph-tool-820-before.webp`, `graph-tool-tree-before.webp`(고치기 전), `graph-tool-820-375-768-fixed.webp`(뒤, 12·13), `graph-tool-topic-1024-before-after.webp`(위 전, 아래 뒤), `graph-tool-topic-320-375-after.webp`(14·15), `graph-map-panel-1440-fixed.webp`(7).

12·13은 기기 흉내 스크린샷을 눈으로 보다 찾았다. 쪽 목록에 `/graph/` 하나(첫 보기 별자리, 캔버스)뿐이라 지도·도구 SVG 글자가 배치 점검에 들어가지 않았다. 그래프 상태 8개(지도·도구, 4DROPS·EG200 펼침, 별자리 펼침, 주제 모드 둘)를 쪽 목록에 더했고, 그 첫 실행에서 14~16과 5절의 남은 겹침이 나왔다.

## 3. 방법

### 3.1 도구

`docs/web/mockups/tools/xbrowser.mjs`(약 980줄, playwright-core 1.66.0). 엔진: Chrome 158(설치본), Firefox 162.0(firefox-1586), WebKit 27.2(webkit-2405).

```
cd site && npx astro preview --port 4329
cd docs/web/mockups/tools
node xbrowser.mjs http://127.0.0.1:4329/contents-wiki/ --engine chromium --part layout --out x.json
  --part layout|shots|func|device|css|selftest (쉼표로 여럿)
  --widths 1440,1024,768,375,320  --themes light,dark  --only p/543a5c4cc859/
node xbrowser.mjs --part diff --shots 폴더   # 엔진 스크린샷 비교
```

비밀번호는 `site/.env`의 `VP_SITE_PASSWORD`를 도구가 읽는다. 로그·파일 이름에 쓰지 않는다.

### 3.2 배치 점검(layout)

로그인 화면, 404, 110쪽, 그래프 상태 8개를 폭(1440·1024·768·375·320) × 테마(밝게·어둡게)마다 새로 열고 끝까지 스크롤해 늦게 오는 사진까지 불러온 뒤 잰다.

| 검사 | 기준 |
|---|---|
| 가로 스크롤 | `html.scrollWidth > 폭`. body·html이 `overflow-x: clip`이라 이것만으로는 늘 통과하므로 다음 줄도 본다 |
| 넓은 요소 | 화면 밖으로 나간 요소 중 화면 안에 있는 잘림 조상(overflow hidden/clip/auto) 안에 있지 않은 것 |
| 글자 겹침 | 글자 줄 사각형(Range)끼리 높이 40% 이상 겹침. 잘림 조상 안으로 자른 뒤 비교. 고정·sticky 층은 따로 표시 |
| 부모 밖 | 부모 칸 밖으로 2px(인라인 4px) 넘게 나간 글자 |
| 잘린 글자 | overflow hidden인데 줄임표·line-clamp가 아닌 채 잘린 글자 |
| 0 크기·깨진 미디어 | 크기 0인 img·video·canvas, 불러오기 실패 사진 |
| 콘솔 오류 | 0건. 404 쪽 자체의 404 응답, WebKit 영상 조작 막대 아이콘 경고("Button failed to load, iconName")는 뺌 |

`--part selftest`는 결함을 일부러 넣은 쪽으로 검사기 자체를 시험한다(세 엔진 모두 겹침·넓음·부모 밖·잘림·0 크기 각 1건 검출).

### 3.3 기능 시나리오(func)

| 시나리오 | 확인한 것 |
|---|---|
| 로그인 | 키 만들기 260~366ms, 7일 기억(새 탭에서 바로 열림), 기억 안 함은 탭 세션만, 로그아웃 |
| 검색 대화상자 | 모달, Tab 가둠, Esc 닫기, 초점 복귀 |
| 뷰어·원문 캡처·장면 대화상자 | 키보드로 열기, Tab 앞뒤 순환(밖으로 0회), Esc |
| 표 정렬 | 게시물 표 보기, 종합 페이지 표 |
| 보드 | 3건 담기, 목록 복사(writeText 가로채 내용 확인, "복사했습니다"). 게시물 인용 복사 |
| 영상 | 릴스 mp4(h264) 재생 720×1280, 포스터, GIF 반복 영상 |
| `<details>`·테마 | 열고 닫기, 테마 메뉴 → 어둡게, 다른 탭 저장 반영, 시스템 따름, 첫 그리기 전 `data-theme` |
| 그래프 3보기 | 그림 그려짐(캔버스·SVG), ctrl+휠 확대, 끌기, 노드 → 패널 |
| 지도 1440 | 확대·축소·맞춤(움직임 줄이기 켬·끔), 패널 열 때 이름표 3명 |
| 375 그래프 | 덩굴 단추, 마지막 줄 위치, 6px 끌기 = 누름(변화 0), 20px 끌기 = 이동, 두 손가락 핀치 = 확대 |
| 필터 시트 375 | 열기, 고르기, Esc·닫기 |

터치: Chrome은 CDP `Input.dispatchTouchEvent`로 진짜 다중 터치, Firefox·WebKit은 `pointerType: touch` 합성 포인터 이벤트.

### 3.4 기기 흉내(device)

| 프로필 | 엔진 | 화면 |
|---|---|---|
| Pixel 7 | Chrome | 412×839, DPR 2.625, 터치, 모바일 |
| iPhone 15 | WebKit | 393×852, DPR 3, 터치 |
| iPad (gen 7) 세로 | WebKit | 820×1180, DPR 2, 터치 |

전 쪽 배치 점검, 입력칸 글자 16px 이상(iOS 확대 방지), 메뉴 탭, 필터 시트 탭, 캐러셀 뷰어 밀기, 보드 탭 담기, 그래프 3보기 노드 탭 → 시트 약 40%·조작 단추 숨김 → 손잡이 90%, 핀치·끌기, 가로 회전(홈·게시물 목록·릴스·별자리).

### 3.5 화면 비교(shots, diff)

16화면(홈, 게시물 목록·시트, 릴스, 블로그, 캐러셀, 제품, 인플루언서, 종합, 보드, 그래프 3보기, 검색, 메뉴, 안내) × 폭 × 테마를 움직임 줄이기로 찍고 Chrome을 기준으로 32px 칸 단위로 비교했다. 큰 칸(칸 안 화소 차이가 큰 곳)이 있는 화면만 눈으로 봤다.

| 결과 | 화면 수 |
|---|---|
| 큰 칸 0 | 58 / 62 |
| 큰 칸 17(352~608px 줄) | 릴스 1440 밝게·어둡게 × Firefox·WebKit 4 |

릴스 큰 칸은 영상 기본 조작 막대 모양 차이다. 나머지 차이 0.5~5.5%는 글꼴 안티에일리어싱·줄 높이 반올림이다. 가장 큰 검색 375(5.5%)도 줄 위치는 같다.

### 3.6 CSS·API 지원

세 엔진 모두 참: `:has()`, `:focus-visible`, `dvh`, `content-visibility`, `overscroll-behavior`, `scrollbar-width`, `text-wrap: balance`, line-clamp, `word-break: keep-all`, `aspect-ratio`, `touch-action`, `inset`, flex `gap`, `env(safe-area-inset-bottom)`, `showModal`, `inert`, `DecompressionStream`, `crypto.subtle`, PointerEvent, ResizeObserver, IntersectionObserver, `clipboard.writeText`, `checkVisibility`, `structuredClone`. mp4 h264 `probably`. webp는 WebKit에서 읽기만(사이트는 읽기만 쓴다).

## 4. 스크린샷 (`docs/web/mockups/shots/8-6/`, 약 1.9MB)

- `xb-{화면}-{폭}-{테마}.webp` 13장: 왼쪽부터 Chrome, Firefox, WebKit.
- `device-{Pixel7|iPhone15|iPadgen7}-*.webp` 17장: 메뉴, 보드, 뷰어, 그래프 시트, 가로 릴스(그래프 도구 시트는 고친 뒤 다시 찍음).
- `graph-map-topic-1024-remaining.webp`: 5절 남은 지도 주제 겹침.
- 고치기 전후: 2절 끝 목록.

## 5. 남는 한계

| 한계 | 이유·대안 |
|---|---|
| Android 실기기 미확인 | 사용자 결정으로 Chromium 기기 흉내로 대신. 주소창 접힘·하단 내비게이션 막대·한글 IME는 흉내로 볼 수 없다 |
| WebKit 캐러셀 밀기 자동화 불가 | Playwright WebKit에서 `Touch` 생성자·`TouchEvent` 초기값을 쓸 수 없다. 실기기 목록 6번으로 넘김. Chrome Pixel 7에서는 통과 |
| iPhone Safari 실기기 결과 대기 | 체크리스트 14항목, 결과 칸 비움 |
| safe-area 미대응 | `viewport-fit=cover`가 없어 iOS가 기본 여백을 둔다. 가로 회전 노치 쪽 빈 띠, 하단 시트·보드 트레이가 홈 막대 위에 앉는지는 실기기 11·12번으로 본다. 문제가 보이면 `viewport-fit=cover` + `env(safe-area-inset-*)` 적용 여부를 사용자가 정한다 |
| Safari는 누른 단추에 초점을 주지 않음 | 메뉴·시트를 닫은 뒤 초점 복귀가 단추가 아니라 body로 갈 수 있다. 5·6번 결함은 이 관례를 전제로 고쳤다. 키보드 사용은 영향 없음 |
| WebKit 영상 조작 막대 아이콘 경고 | 엔진 내부 메시지라 콘솔 집계에서 뺐다 |
| Firefox `isMobile` 미지원 | Firefox는 터치 폭 375 데스크톱 흉내까지만 |
| 그래프 이름표 겹침 일부 남음 | 지도 주제 모드 1440·1024·768에서 낱말 2~8쌍(Firefox 1024는 글자 폭이 조금 넓어 37쌍)이 붙거나 겹침(`graph-map-topic-1024-remaining.webp`). 낱말 배치를 빌드 때 배율 0.74로 푸는데 실제 맞춤 배율이 높이 900에서 0.55, 768에서 0.45. 도구처럼 넓이 예산으로 실을 낱말 수를 정하면 풀리지만 지도 주제 모드는 "모든 주제"를 보여 주는 화면이라 사용자 결정으로 넘긴다. 그 밖에 지도 768 제품 이름 "4DROPS"와 사람 이름 2개, EG200 펼침 1024의 사람 이름과 "34건 모두 함께 나옴" 1쌍(14×8px) |
| 배치 점검은 같은 층 겹침만 결함으로 센다 | 고정·sticky·절대 위치 층(패널이 칸을 덮는 것)은 따로 센다. 덮개 아래 글자는 보이지 않으므로 결함이 아니다 |

## 6. 사용자 확인 필요

1. iPhone 체크리스트 14항목 결과(`8-6-iphone-checklist.md`).
2. 실기기 11·12번에서 문제가 보이면 safe-area 대응(`viewport-fit=cover`) 도입 여부.
3. 지도 주제 모드의 낱말 겹침: (가) 도구처럼 판 크기에 맞춰 건수 많은 낱말만 싣기(나머지는 목록 판), (나) 배율이 작을 때 글자도 함께 줄이기(최소 12px), (다) 그대로 두기 중 고르기.
4. 도구 보기 주제 원판이 이제 판 크기에 맞춰 일부 태그만 싣는다(1024에서 51개 중 11개). 이 방식을 받아들일지.

## 7. 다음 작업에 넘김

- 8-7(성능): 도구 보기 배치가 태그 겹침 풀기에 고정 장애물과 마무리 60회를 더했다(태그 20개 이하라 비용은 작을 것으로 봄, 재지 않음).
- 8-9(사용자 검수): 6절 3·4번. 나무(제품 펼침) 768에서 첫 화면 위쪽 제품 배지가 판 위로 잘려 보인다(긴 나무는 위쪽부터 보여 주는 기존 동작). 고치지 않음.
- 회귀: 사이트를 고친 뒤 `xbrowser.mjs --part layout,func`를 세 엔진에 돌린다(엔진당 약 40분, 셋 동시 가능).
