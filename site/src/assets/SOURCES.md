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
| `NotoSerifKR-wght-ksx1001.woff2` | github.com/google/fonts `ofl/notoserifkr/NotoSerifKR[wght].ttf` | 2.003 | OFL 1.1, RFN 없음 (`OFL-NotoSerifKR.txt`) | 1,766KB | KS X 1001 한글 2,350자 + 호환 자모 + 라틴 + CJK 문장부호, 굵기 축 200~900 유지 |
| `PretendardVariable.woff2` | github.com/orioncactus/pretendard v1.3.9 `packages/pretendard/dist/web/variable/woff2/` | 1.309 | OFL 1.1, RFN "Pretendard" (`LICENSE-Pretendard.txt`) | 2,009KB | 배포본 그대로. 서브셋 입력으로만 쓰고 dist에 싣지 않는다 |
| `subset/VPSans-wght.woff2` (빌드 생성, git 미추적) | 위 Pretendard | 1.309 | OFL 1.1. RFN 때문에 이름 표(패밀리·전체·PostScript·고유 ID·인스턴스 이름)를 `VP Sans`로 바꿈, 저작권·라이선스 항목은 그대로 | 209KB(7-7) | `site/scripts/fonts.mjs` → `subset_fonts.py`: 위키·초안·화면 문구 글자 + ASCII, 굵기 축·OpenType 기능 유지 |
| `subset/NotoSerifKR-wght-subset.woff2` (빌드 생성, git 미추적) | 위 Noto Serif KR KS X 1001 서브셋 | 2.003 | OFL 1.1, RFN 없음 | 203KB(8-9) | 8-9부터 인용 문단 글자 + ASCII만, 굵기 축 380~400(인용 본문 굵기)으로 좁힘 |

- `NotoSerifKR-wght-ksx1001.woff2`는 7-1에서 google/fonts 원본 TTF로 만든 서브셋이다(원본 TTF는 레포에 두지 않는다). 7-1 스크립트는 7-7에서 빌드 서브셋 스크립트로 바뀌었다(`site/scripts/subset_fonts.py`, git 기록에 7-1 판이 있다).
- 7-7: 빌드 4단계 `site/scripts/fonts.mjs`가 위키(`wiki/`)·초안(`outputs/`)·화면 문구(`site/src/`, 주석 제외)에 쓰인 글자와 ASCII 전체로 VP Sans·Noto Serif KR 서브셋을 만든다(fonttools 4.69.1, `uv run --no-project`). 글자 집합이 같으면 건너뛴다. 2026-12-12: 1,163자(한글 980자), 세 파일 합계 646KB.
- 8-9(2026-12-13, 사용자 결정 "제목·목차 글꼴 통일"): 제목·목차·메뉴·카드 제목·제품 이름을 모두 VP Sans로 바꾸고 세리프는 인플루언서 원문 인용에만 남겼다. EB Garamond(`EBGaramond-wght-latin.woff2`, 111KB)와 `OFL-EBGaramond.txt`를 지웠다(git 기록에 있다). Noto Serif KR은 인용 문단(`>` 줄이 있는 문단)의 글자 936자(한글 784) + ASCII로만 서브셋하고 라틴도 이 글꼴로 그린다(unicode-range 없음). 두 파일 합계 416KB(VP Sans 213KB, Noto Serif KR 203KB). 세리프 파일은 인용이 있는 쪽에서만 받는다.
- Pretendard는 RFN이 있어 서브셋 파일을 같은 이름으로 배포할 수 없다. 그래서 이름을 `VP Sans`로 바꾼다(06 8절). 공식 dynamic subset(유니코드 범위로 나눈 원본 묶음)은 요청 수가 많아 택하지 않았다.
- SUITE(자사몰 본문 글꼴)는 쓰지 않기로 해서(S7) 7-7에서 파일과 라이선스를 지웠다.
- 입력 글꼴에 없는 글자(이모지, 한자 "無·秋", 싱할라 "ෆ", 이집트 상형 "𓇼")는 시스템 글꼴로 그린다. fonts.mjs가 이모지가 아닌 것만 경고한다.

### 후보에서 뺀 것

- 마루 부리(MaruBuri): 네이버 한글 배포 페이지의 zip(`hangeul.pstatic.net/hangeul_static/webfont/zips/maruburi.zip`)에 라이선스 문서가 없고, 글꼴 이름 표에도 라이선스 항목이 없다. 라이선스 원문을 확인하기 전에는 레포에 두지 않는다. 웨이트당 OTF 약 640~740KB, 한글 11,172자.
- 본명조(Source Han Serif KR): Noto Serif KR과 같은 디자인이다. 바나플레이스 자사몰이 이 글꼴을 한글 제목에 쓴다. Google Fonts 쪽 가변 TTF 하나로 받을 수 있는 Noto Serif KR을 택했다.

## 제품·회사 사진 축소본 (`products/`, W8, 7-7)

위키·초안이 임베드한 `![[references/...]]` 사진 21장(제품 19, 회사 로고·시음회 포스터 2)의 웹용 축소본. `references/`가 있는 PC에서 `node site/scripts/product-photos.mjs`로 만들어 일반 git으로 커밋한다(references 원본은 로컬 전용). 폭 ≤ 1600, WebP quality 90, 메타데이터 없음, 합계 3.8MB. 이름은 `{브랜드 폴더}-{원본 경로 SHA-256 앞 10자}.webp`(원래 한글 파일명을 쓰지 않음). 원본 경로 → 축소본 대응은 `site/src/data/product-photos.json`. 사이트에 실리는 것은 이 축소본에서 `media.mjs`가 만든 AVIF·WebP 변형이고 공개 이름은 내용 해시 id다(06 4.1).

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
