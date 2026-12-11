# 에셋 출처와 라이선스 (7-1, 2026-12-12)

사진은 `photos/SOURCES.md`에 따로 적었다.

## 워드마크와 아이콘 (`brand/`, `../../public/`)

| 파일 | 만든 방법 |
|---|---|
| `brand/vanaplace-wordmark.svg` | `references/valaplace_logo.png`(1024px)에서 글자 부분만 잘라 4배 확대·약한 블러 후 임계값 60으로 이진화하고, potrace 파이썬 이식판(`potracer`, alphamax 0.6, opttolerance 1.0)으로 윤곽을 땄다. 원본을 같은 크기로 렌더해 겹쳐 본 일치도(IoU) 0.984. 색은 `currentColor`라 테마를 따른다. 원본 PNG의 글자 가장자리가 고르지 않아 크게 키우면 미세한 굴곡이 보인다 |
| `../../public/favicon.svg` | 워드마크의 첫 글자 V 윤곽을 128 정사각형 가운데에 둠. 라이트는 크림 바탕(`#f7f4ef`)에 갈색 V(`#33291f`), 시스템 다크에서는 올리브 블랙(`#191a14`)에 아이보리 V(`#ece6da`) |
| `../../public/favicon-32.png`, `apple-touch-icon.png`(180), `icon-512.png` | 같은 SVG를 라이트 색으로 렌더(resvg). PNG는 테마를 바꾸지 않는다 |

로고 원본에는 심볼이 없다. 파비콘에 V만 쓰는 안은 7-1의 제안이고 회사가 정하지 않았다(사용자 확인 필요).

## 글꼴 (`fonts/`)

| 파일 | 원본 | 버전 | 라이선스 | 크기 | 가공 |
|---|---|---|---|---|---|
| `EBGaramond-wght-latin.woff2` | github.com/google/fonts `ofl/ebgaramond/EBGaramond[wght].ttf` | 1.003 | OFL 1.1, RFN 없음 (`OFL-EBGaramond.txt`) | 111KB | 라틴 서브셋, 굵기 축 400~800 유지 |
| `NotoSerifKR-wght-ksx1001.woff2` | github.com/google/fonts `ofl/notoserifkr/NotoSerifKR[wght].ttf` | 2.003 | OFL 1.1, RFN 없음 (`OFL-NotoSerifKR.txt`) | 1,766KB | KS X 1001 한글 2,350자 + 호환 자모 + 라틴 + CJK 문장부호, 굵기 축 200~900 유지 |
| `SUITE-Variable.woff2` | github.com/sun-typeface/SUITE 릴리스 v2.0.4 `SUITE-Variable-woff2.zip` | 2.040 | OFL 1.1, RFN "SUITE" (`LICENSE-SUITE.txt`) | 523KB | 배포본 그대로 |
| `PretendardVariable.woff2` | github.com/orioncactus/pretendard v1.3.9 `packages/pretendard/dist/web/variable/woff2/` | 1.309 | OFL 1.1, RFN "Pretendard" (`LICENSE-Pretendard.txt`) | 2,009KB | 배포본 그대로 |

- 서브셋은 `site/scripts/subset_fonts.py`로 다시 만들 수 있다. 원본 TTF는 레포에 두지 않는다.
- SUITE와 Pretendard는 예약 글꼴 이름(RFN)이 있어 서브셋하면 같은 이름으로 배포할 수 없다. 그래서 배포본을 그대로 둔다. Pretendard는 공식 "dynamic subset"(unicode-range로 나눈 파일 묶음) 배포가 있어 7-7에서 용량을 줄일 때 그쪽을 쓴다.
- 한글 글자 수: Pretendard 11,172자(전부), SUITE 2,668자, 서브셋한 Noto Serif KR 2,350자. EB Garamond에는 한글이 없다. 현재 위키(`wiki/`, `outputs/`)에 쓰인 한글 976자는 모두 KS X 1001 안에 있다(2026-12-12 측정). SUITE에 없는 글자는 글꼴 목록 다음 순서인 Pretendard로 그린다.
- 7-7에서는 빌드 때 위키에 쓰인 글자만 남기는 서브셋으로 바꾼다. 같은 방식으로 Noto Serif KR을 만들면 334KB였다.

### 후보에서 뺀 것

- 마루 부리(MaruBuri): 네이버 한글 배포 페이지의 zip(`hangeul.pstatic.net/hangeul_static/webfont/zips/maruburi.zip`)에 라이선스 문서가 없고, 글꼴 이름 표에도 라이선스 항목이 없다. 라이선스 원문을 확인하기 전에는 레포에 두지 않는다. 웨이트당 OTF 약 640~740KB, 한글 11,172자.
- 본명조(Source Han Serif KR): Noto Serif KR과 같은 디자인이다. 바나플레이스 자사몰이 이 글꼴을 한글 제목에 쓴다. Google Fonts 쪽 가변 TTF 하나로 받을 수 있는 Noto Serif KR을 택했다.

## 기능 아이콘 (`icons/`)

Lucide 1.90.0 (github.com/lucide-icons/lucide `icons/*.svg`), ISC 라이선스(`icons/LICENSE-lucide.txt`). 24 그리드, `currentColor`. 원본의 선 두께 2를 1.5로 바꾸고 `aria-hidden="true"`를 붙였다(버튼 쪽에 이름을 단다).

| 용도 | 파일 |
|---|---|
| 검색 | `search.svg` |
| 닫기 | `x.svg` |
| 필터 | `list-filter.svg` |
| 재생 | `play.svg` |
| 복사, 복사됨 | `copy.svg`, `check.svg` |
| 외부 링크(원문 열기) | `external-link.svg` |
| 메뉴 | `menu.svg` |
| 테마: 라이트, 다크, 시스템 | `sun.svg`, `moon.svg`, `monitor.svg` |
| 로그아웃 | `log-out.svg` |
| 이전·다음, 펼치기 | `chevron-left.svg`, `chevron-right.svg`, `chevron-down.svg` |
