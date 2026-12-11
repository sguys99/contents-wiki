# 바나플레이스 인플루언서 컨텐츠 위키 구축 계획서 (초안)

> 작성일: 2026-12-09 · 상태: Phase 0 완료 (2026-12-09), Phase 1 작업 1-1~1-6 완료 (2026-12-09, 사용자 검토 대기), Phase 2 완료 (2026-12-09), Phase 3 완료 (2026-12-10), Phase 4 완료 (2026-12-10), Phase 5 완료 (2026-12-11), Phase 6 작업 6-0~6-6 완료 (2026-12-11, 사용자 검토 대기)
> 진행 기록: 각 작업 항목의 체크박스를 완료 시 `[x]`로 바꾸고, 필요하면 항목 끝에 `(완료 YYYY-MM-DD, 메모)`를 붙인다.

---

## 1. 목적

바나플레이스가 협찬한 인플루언서 게시물(네이버 블로그, 인스타 릴스, 인스타 캐러셀)의 원본을 **수집·보존**하고, 이를 구조화한 **위키**로 정리한다. 위키는 향후 바나플레이스 자체 컨텐츠(자사 블로그 글, 인스타 캐러셀/캡션, 릴스 대본, 상세페이지/광고 소재)를 재생성하는 재료로 쓴다.

운영 방식은 [sguys99/ai-wiki](https://github.com/sguys99/ai-wiki)의 패턴(원본 불변 아카이브 → LLM 정리 페이지, 스킬 기반 파이프라인, index 카탈로그)을 따르되, 이 도메인에 필요한 기능만 남긴다.

### 사용 시나리오

```
사용자: "이 링크 ingest 해줘 https://blog.naver.com/xxx/123"
  → ingest-post 스킬: raw/blog/{stem}/ 에 본문·이미지·스크린샷 저장
  → write-wiki 스킬: wiki/posts/{stem}.md 작성, 인플루언서·제품 허브 갱신, index.md 재생성, Notion 상태 기록

사용자: "Notion에서 미수집 건 10개 처리해줘"
  → Notion DB를 큐로 읽어 위 과정을 일괄 수행
```

---

## 2. 확정된 결정 사항

| 항목 | 결정 | 근거 |
|---|---|---|
| 계층 구조 | **2단계 `raw/` → `wiki/`** (ai-wiki의 `sources/` 단계 생략) | SNS 게시물은 짧아 요약 단계를 따로 두면 같은 내용을 두 번 쓰게 된다 |
| 위키 단위 | **게시물 1개 = 페이지 1개** + 인플루언서 허브 + 제품 허브 | 블로그/인스타 포맷 차이를 비교하기 좋고, 허브가 짝을 묶어준다 |
| 인스타 접근 | **본인 Chrome 쿠키** (`--cookies-from-browser chrome`) | 비로그인은 릴스/캐러셀 원본이 자주 막힌다. 쿠키는 로컬에서만 사용 |
| Notion 연동 | **읽기(수집 큐) + 상태 역기록** | Notion DB `인플루언서 협찬 게시물`이 수집 대상 목록이자 진행 현황판 |
| 2차 활용권 | **전부 허용** | 원본 이미지·영상·클립을 재생성 컨텐츠에 직접 사용 가능. 별도 권한 필드 두지 않음 |
| 열람 도구 | **Obsidian (레포 루트 = Vault)** | `raw/` 이미지를 복사 없이 위키에 바로 임베드. 정적 사이트는 범위 밖 |
| 영상 클립 | **장면별 클립을 미리 생성** (`clips/scene-NN.mp4`) | 재생성 시 릴스 소스로 즉시 사용. 용량 때문에 git에는 올리지 않음(`raw/**/clips/` ignore, 2026-12-10 결정) |
| 미디어 저장 | **Git LFS** (jpg/png/webp/mp4/m4a) | 원본 게시물이 삭제되면 `raw/`가 유일한 사본. 레포 비대화 방지 |
| 제품 정보 | 사용자 제공 제품표 + 한글 별칭 사전 | 4절 참고 |
| 재생성 산출물 | 자사 블로그, 인스타 캐러셀/캡션, 릴스 대본, 상세페이지/광고 소재 | 위키 본문의 "재활용 포인트" 섹션 설계 기준 |

---

## 3. 수집 대상 현황 (Notion, 2026-12-09 기준)

- 출처: Notion `Vanaplace / 마케팅/ 디자인 / 마케팅 / 인플루언서 협찬 현황` 안의 inline DB `인플루언서 협찬 게시물`
  - data source: `collection://4316150b-f13c-8182-8ffe-000ba60b8a38`
- 규모: 협찬 건(`번호`) 35개, 게시물 링크 약 57개
  - 같은 `번호`에 같은 인플루언서의 블로그 + 인스타가 짝지어 있는 경우가 많다
  - 같은 인플루언서가 여러 번호에 등장한다 (예: 안소영 6·7, 라라의 맛있는 집밥 15·22, 스푼비 13·24)
- 기존 속성: `이름/채널`(title), `번호`, `링크`, `게시물 유형`(블로그/인스타), `경로`(네이버 카페/김형록 지인/쇼핑커넥트), `협찬 수량`, `협찬 제품 태그`(트로피코/EG200/MG200)
- 링크 형태: `blog.naver.com`, `m.blog.naver.com`, `instagram.com/p/`, `instagram.com/reel/`, `instagram.com/reels/` (쿼리 `igsh`, `utm_source`, `img_index` 섞여 있음 → 정규화 필요)

---

## 4. 제품 사전 (초기값)

| slug | 브랜드 | 제품명 | 규격 | 정가 | 별칭 (정규화 대상) |
|---|---|---|---|---|---|
| `trofico-4drops` | Trofico (4Drops) | 4DROPS 100ml / 500ml | 100ml, 500ml | 24,500원 / 87,500원 | 트로피코, 포드롭스, 4Drops, Trofico |
| `vassilakis-eg200` | Vassilakis | EG200 | 200ml | 40,000원 | 바실라키스 EG200, EG200, EG-200 |
| `vassilakis-mg200` | Vassilakis | MG200 | 200ml | 32,500원 | 바실라키스 MG200, MG200, MG-200 |
| `castelli-iotti-dark` | Castelli IOTTI | Dark(C) | 250ml | 82,000원 | 카스텔리 이오티 다크 |
| `castelli-iotti-white` | Castelli IOTTI | White(C) | 250ml | 58,000원 | 카스텔리 이오티 화이트 |
| `valeri-dark` | Valeri | Dark(V) | 250ml | 62,000원 | 발레리 다크 |
| `valeri-dark-tube` | Valeri | Dark(V)-Tube | 250ml | 65,000원 | 발레리 다크 튜브 |

- Notion 태그 `트로피코`는 용량 정보가 없으므로 `trofico-4drops`로 매핑하고, 게시물 본문에서 용량이 확인되면 위키에 기록한다.
- 한글 별칭은 사용자 확인으로 확정했다(2026-12-09, EG-200·MG-200 추가). 인플루언서가 실제로 쓴 새 표기는 수집하면서 제품 페이지 `aliases`에 추가한다. 확정값의 기준은 `wiki/products/{slug}.md`다.
- 품목: Trofico·Vassilakis는 엑스트라버진 올리브오일, Castelli IOTTI·Valeri는 발사믹 식초. `Dark(C)`·`Dark(V)`의 (C)는 Castelli, (V)는 Valeri를 뜻한다. 제품 페이지 `name`에서는 이 표기를 빼고 `aliases`에 원래 표기를 남겼다.
- 제품 특징·셀링포인트는 사용자가 채우거나, 게시물 누적 후 "인플루언서가 실제로 강조한 포인트"를 제품 허브에 집계한다.

---

## 5. 아키텍처

### 5.1 데이터 흐름

```
Notion DB (큐) ──┐
사용자 URL ──────┤
                 ▼
        [ingest-post 스킬] ── scripts/ingest.py
                 │   ├─ fetch_blog.py   (네이버 블로그)
                 │   ├─ fetch_insta.py  (캐러셀/릴스)
                 │   └─ process_media.py (전사, 장면 분할, 키프레임, 클립, 컨택트시트, OCR)
                 ▼
        raw/{blog|insta}/{stem}/     ← 불변 아카이브
                 │
                 ▼
        [write-wiki 스킬] (Claude가 raw 텍스트 + 이미지/컨택트시트를 직접 읽고 작성)
                 │
                 ├─ wiki/posts/{stem}.md
                 ├─ wiki/influencers/{slug}.md  (허브 갱신)
                 ├─ wiki/products/{slug}.md     (허브 갱신)
                 ├─ index.md                    (scripts/build_index.py 로 재생성)
                 ├─ scripts/lint_wiki.py        (완료 게이트)
                 └─ Notion 행 상태 역기록 (Notion MCP)
```

### 5.2 폴더 구조

```
contents-wiki/                    # 레포 루트 = Obsidian Vault
├── CLAUDE.md                     # 운영 규칙 (규칙·구조·명명·스키마 요약)
├── index.md                      # 자동 생성 카탈로그 (수작업 편집 금지)
├── raw/
│   ├── blog/{stem}/
│   │   ├── meta.json             # url, 정규화 url, 수집일시, 추출 tier, Notion 메타, 게시일, 지표
│   │   ├── content.md            # 본문 원문 (텍스트 + 이미지 위치 마커, 순서 보존)
│   │   ├── page-full.png         # 전체 페이지 스크린샷
│   │   ├── images/001.jpg ...    # 본문 이미지 원본 해상도
│   │   ├── ocr.json              # 이미지별 OCR 텍스트
│   │   └── video-NN/ ...         # 본문 삽입 동영상이 있을 때 (아래 insta 영상 구조와 동일)
│   ├── insta/{stem}/
│   │   ├── meta.json             # 캡션, 게시일, 좋아요/댓글/조회수, 슬라이드 수
│   │   ├── caption.txt           # 캡션 원문 (해시태그 포함)
│   │   ├── images/01.jpg ...     # 캐러셀 슬라이드 (캐러셀일 때)
│   │   ├── video.mp4             # 릴스 원본 (또는 캐러셀 영상 슬라이드 slide-NN.mp4)
│   │   ├── audio.m4a
│   │   ├── transcript.srt        # 음성 전사 (음성 없으면 빈 파일 + meta에 표시)
│   │   ├── scenes.json           # 장면 경계 [{id, start, end, keyframe, clip}]
│   │   ├── keyframes/scene-01.jpg ...
│   │   ├── clips/scene-01.mp4 ...
│   │   ├── contact-sheet.jpg     # 키프레임 그리드 1장 (Claude 열람용)
│   │   └── ocr.json              # 키프레임/슬라이드 OCR (화면 자막 텍스트)
│   └── _failed.md                # 수집 실패 기록 (URL, 사유, 다음 시도)
├── references/                   # 회사 제공 자료 (소개서 PDF, 제품·상세페이지 이미지). 로컬 전용, gitignore
├── wiki/
│   ├── posts/{stem}.md
│   ├── influencers/{slug}.md
│   ├── products/{slug}.md
│   ├── overviews/                # 다수 게시물 종합 (레시피 모음, 훅/카피 모음 등)
│   └── company/vanaplace.md      # 회사 개요·브랜드 메시지·톤앤매너
├── scripts/
│   ├── ingest.py                 # 진입점: URL 정규화 → 플랫폼 판별 → fetch → media 처리 → meta.json
│   ├── fetch_blog.py
│   ├── fetch_insta.py
│   ├── process_media.py
│   ├── build_index.py
│   ├── lint_wiki.py
│   └── tests/                    # 파서·정규화·lint 단위 테스트 + HTML fixture
├── .claude/skills/
│   ├── ingest-post/SKILL.md
│   └── write-wiki/SKILL.md (+ references/schema.md, templates.md)
├── docs/plan.md                  # 이 문서
├── pyproject.toml / uv.lock
├── .gitattributes                # Git LFS 대상
└── .obsidian/                    # 최소 설정 (제외 폴더 등)
```

### 5.3 명명 규칙

- **게시물 stem**: `{YYYYMMDD}-{blog|insta}-{handle}-{postid}` (ASCII)
  - 블로그: handle = blogId, postid = logNo → `20251020-blog-spspxm123-224054896987`
  - 인스타: handle = 계정명, postid = shortcode → `20260105-insta-{계정명}-DTaI-5kkrAh` (shortcode는 대소문자를 구분하므로 원형 유지. 소문자화하면 서로 다른 게시물이 충돌할 수 있다)
  - 날짜 = 게시일. 게시일을 못 얻으면 수집일 + meta에 `date_source: collected` 표시
- **인플루언서 slug**: 블로그 blogId가 있으면 그것, 없으면 인스타 계정명. 허브 frontmatter에 `handles`, `display_name`(Notion `이름/채널`) 기록. 처음 정한 slug는 바꾸지 않고, 나중에 확인된 다른 플랫폼 핸들은 `handles`에만 추가
- **제품 slug**: 4절 표
- **URL 정규화**: 쿼리(`igsh`, `utm_*`, `img_index`) 제거, `/reels/` → `/reel/`, `blog.naver.com/{id}/{no}` → `m.blog.naver.com/PostView.naver?blogId={id}&logNo={no}`

### 5.4 분류 체계 (`content_type`, 게시물당 1개)

| 값 | 의미 |
|---|---|
| `recipe` | 제품을 재료로 쓴 요리 레시피가 중심 |
| `review` | 사용 후기, 맛/품질 평가가 중심 |
| `promo` | 제품 소개·홍보 문구 중심 (사용 장면 적음) |
| `lifestyle` | 일상/살림 컨텐츠 속 자연스러운 노출 |
| `gift` | 선물·패키지·언박싱 중심 |
| `info` | 건강·식품 정보 전달 중심 |

보조 분류는 `tags`(자유 태그: 요리명, 재료, 상황 등)로 표현한다. 허용값의 기준은 CLAUDE.md의 표다. 값이 부족하면 그 표에 먼저 추가한 뒤 사용한다.

### 5.5 게시물 페이지 스키마 (`wiki/posts/{stem}.md`)

```yaml
---
title: "원문 제목 (인스타는 캡션 첫 줄)"
stem: 20251020-blog-spspxm123-224054896987
platform: blog            # blog | insta
format: blog-post         # blog-post | carousel | reel | single-image
url: https://...          # 원본 URL (정규화)
published_at: 2025-10-20
collected_at: 2026-12-10
influencer: "[[wiki/influencers/spspxm123]]"   # Vault 루트 기준 전체 경로
products: [trofico-4drops]
content_type: recipe
tags: [샐러드, 드레싱]
dish: "올리브오일 토마토 샐러드"   # recipe일 때
campaign_no: 1
route: 네이버 카페
sponsored_qty: 2
notion_url: https://app.notion.com/p/...
disclosure: true          # 협찬/광고 표기 여부
metrics: {likes: 120, comments: 15, views: null}   # 수집 시점 스냅샷
raw: raw/blog/20251020-blog-spspxm123-224054896987/
---
```

본문 섹션 (한글 헤딩, 해당 없는 섹션은 생략):

1. `## 요약`: 2~4문장
2. `## 제품 언급과 셀링포인트`: 인플루언서가 강조한 포인트를 원문 인용과 함께 (`> "..."`)
3. `## 레시피`: 재료 표 + 순서 (recipe일 때)
4. `## 구성 분석`: 훅(첫 문장/첫 장면), 흐름(슬라이드·장면별 표: 번호/시각, 화면, 텍스트), CTA, 길이·분량
5. `## 재활용 포인트`: 재생성에 바로 쓸 소재 표

   | 유형 | 소재 | 경로/위치 | 활용 아이디어 |
   |---|---|---|---|
   | 이미지 | 완성 요리 클로즈업 | `raw/.../images/007.jpg` | 상세페이지 사용 장면 |
   | 클립 | 오일 붓는 장면 (00:12~00:18) | `raw/.../clips/scene-03.mp4` | 릴스 훅 |
   | 카피 | "한 방울로 향이 확 달라져요" | 본문 3문단 | 캐러셀 커버 |

6. `## 대표 이미지`: Obsidian 임베드 3~6장 (`![[raw/.../images/007.jpg]]`)
7. `## 해시태그`

### 5.6 허브 페이지

- `wiki/influencers/{slug}.md`: display_name, handles, 경로, 참여 캠페인 번호, 게시물 목록(플랫폼·날짜·제품·유형), 스타일 메모(톤, 주력 포맷)
- `wiki/products/{slug}.md`: 제품 정보(4절), 이 제품을 쓴 게시물 목록, 인플루언서들이 강조한 셀링포인트 집계, 등장한 레시피 목록
- 허브의 게시물 목록은 `build_index.py`가 함께 재생성하는 자동 구역(`<!-- auto:start -->`~`<!-- auto:end -->`)으로 두고, 그 밖의 서술은 사람이 편집한다.

### 5.7 index.md

`build_index.py`가 `wiki/posts/*.md` frontmatter에서 생성한다. 수작업 편집 금지.

- 상단 요약: 총 게시물 수, 플랫폼/포맷별·제품별·유형별 개수
- 본표(게시일 내림차순): `게시일 | 플랫폼/포맷 | 인플루언서 | 제품 | 유형 | 요리/주제 | 위키 | 원본`
- 수집 실패·미수집 건수(`raw/_failed.md`, Notion 상태 기준)

---

## 6. 플랫폼별 추출 전략

### 6.1 네이버 블로그 (`fetch_blog.py`)

| 순서 | 수단 | 비고 |
|---|---|---|
| 1 | `requests`로 `m.blog.naver.com/PostView.naver?blogId=&logNo=` 요청 → BeautifulSoup로 `.se-main-container` 파싱 | PC 버전은 iframe(`mainFrame`) 구조라 모바일 PostView가 단순하다 |
| 2 | 실패 시 Playwright(시스템 Chrome) 렌더 후 같은 셀렉터 파싱 | JS 렌더 의존 페이지 대비 |

- 추출 항목: 제목, 게시일, 본문 컴포넌트(텍스트, 인용, 이미지, 스티커 제외, 지도/링크 카드), 해시태그, 공감/댓글 수(가능한 경우)
- 이미지: `data-lazy-src`/`src`의 썸네일 파라미터(`?type=w80_blur` 등)를 제거하거나 원본 타입으로 바꿔 원본 해상도 다운로드
- 본문 삽입 동영상: `yt-dlp`로 시도 → 성공 시 `process_media.py` 적용, 실패 시 썸네일만 저장하고 meta에 기록
- `page-full.png`: Playwright 전체 페이지 스크린샷 (레이아웃 참고용)
- 협찬 표기 감지: 본문/이미지 OCR에서 "협찬", "제공받아", "광고", "원고료" 등 키워드

### 6.2 인스타그램 (`fetch_insta.py`)

| 포맷 | 1차 | 폴백 |
|---|---|---|
| 캐러셀/단일 이미지 | `gallery-dl --cookies-from-browser chrome --write-metadata` | `yt-dlp` → Playwright 스크린샷(슬라이드 넘기며 캡처) |
| 릴스 | `yt-dlp --cookies-from-browser chrome --write-info-json` | `gallery-dl` |

- 메타: 캡션, 게시일, 계정명, 좋아요/댓글/조회수, 슬라이드 수
- 요청 간격: 건당 3~8초 랜덤 대기, 일괄 처리는 10건 단위로 끊어 계정 제한 위험을 낮춘다
- 쿠키 파일을 레포에 저장하지 않는다 (브라우저에서 직접 읽음). 최초 실행 시 macOS 키체인 접근 승인이 필요하다

### 6.3 영상·이미지 공통 처리 (`process_media.py`)

| 단계 | 도구 | 산출물 |
|---|---|---|
| 오디오 분리 | `ffmpeg` | `audio.m4a` |
| 음성 전사 | `mlx-whisper` (large-v3-turbo, ko) / 폴백 brew `whisper` | `transcript.srt` (무음·음악만이면 빈 파일 + `meta.speech: false`) |
| 장면 분할 | `ffmpeg` scene detect (`select='gt(scene,0.3)'`) | `scenes.json` |
| 장면 보정 | 1.5초 미만 장면은 이웃과 병합, 8초 초과 장면은 분할 | `scenes.json` 갱신 |
| 키프레임 | 장면 중간 시점 1장 | `keyframes/scene-NN.jpg` |
| 클립 | 장면 경계대로 재인코딩 컷 (정확한 경계, 원본 해상도) | `clips/scene-NN.mp4` |
| 컨택트 시트 | `ffmpeg tile` 또는 Pillow, 장면 번호·시각 라벨 | `contact-sheet.jpg` |
| OCR | `ocrmac` (macOS Vision, 한국어; `framework='vision'`, `language_preference=['ko-KR','en-US']` 기본) | `ocr.json` (키프레임 + 캐러셀 슬라이드 + 블로그 이미지) |

- 릴스는 음성 없이 배경음악 + 화면 자막인 경우가 많다. 따라서 **키프레임 OCR과 컨택트 시트가 핵심 텍스트 원천**이다.
- 컨택트 시트는 Claude가 영상 흐름을 이미지 1장으로 파악하게 해 토큰을 절약한다. 세부 확인이 필요한 장면만 개별 키프레임을 연다.

---

## 7. 운영 규칙 (CLAUDE.md에 들어갈 핵심)

1. **raw는 불변.** 수집된 원문·이미지·영상은 수정·요약·번역하지 않는다. 재수집은 사용자 지시가 있을 때만 (`--force`).
2. **위키는 raw에 근거한다.** 위키의 모든 서술·인용은 raw에 있어야 한다. 웹 검색으로 빈틈을 메우지 않는다. 수집 외 목적의 WebFetch 금지 (WebFetch는 요약기라 원문이 남지 않음).
3. **위키 먼저, 부족하면 raw 재독.** 질의 응답과 재생성 작업은 `index.md`(grep) → `wiki/` → `raw/` 순서로 참조한다.
4. **자료가 없으면 없다고 말한다.**
5. **index.md는 스크립트로만 갱신한다.**
6. **커밋/푸시는 사용자 지시가 있을 때만.**
7. **언어**: 본문은 한글, 식별자(파일명, YAML key, slug)는 영문 소문자.
8. **레포는 private 유지** (인플루언서 실명, 로그인 쿠키 경로를 다룸).

---

## 8. 단계별 작업 계획

### Phase 0. 레포 정리와 기반 환경

목표: 템플릿 잔재를 치우고 수집 스크립트를 돌릴 환경을 만든다.

- [x] 0-1. 템플릿 잔재 삭제 후보를 사용자에게 확인받기: `README.md`(Next.js 템플릿 설명), `vitest.config.ts`, `.env.example`, `DESIGN.md`, `docs/*-template.md`, `.claude/agents/dev/*`(Next.js용), `.mcp.json`의 `shadcn` (완료 2026-12-09, 확정: 목록 전부 삭제하되 범용인 `.claude/agents/dev/code-reviewer.md`는 유지, 추가로 `img/`와 `skills-lock.json` 삭제. 디자인·다이어그램·humanize 스킬은 유지)
- [x] 0-2. 확인된 항목 삭제, README를 이 위키 소개(목적, 사용법, 폴더 구조 요약)로 교체 (완료 2026-12-09)
- [x] 0-3. `.gitignore` 정리: Next.js 항목 제거, `.venv/`, `__pycache__/`, `*.cookies`, `cookies.txt`, `.DS_Store`, Obsidian 작업공간 파일(`.obsidian/workspace*.json`) 추가, `/data/*` 규칙 제거 (완료 2026-12-09, 추가: `*.py[cod]`, `.pytest_cache/`, `.obsidian/cache`, `.claude/settings.local.json`)
- [x] 0-4. Git LFS 설정: `git lfs install`, `.gitattributes`에 `raw/**/*.{jpg,jpeg,png,webp,gif,mp4,m4a}` 추적 등록 (완료 2026-12-09, 대소문자 변형 JPG/JPEG/PNG/MP4 패턴도 추가, 레포 LFS 훅 설치)
- [x] 0-5. GitHub 원격 레포가 private인지 확인 (원격 미설정이면 생성 시 private로) (완료 2026-12-09, `gh repo view` 결과 `sguys99/contents-wiki` = PRIVATE)
- [x] 0-6. `uv` 프로젝트 초기화 (Python 3.12): `requests`, `beautifulsoup4`, `pyyaml`, `pillow`, `playwright`, `yt-dlp`, `gallery-dl`, `mlx-whisper`, `ocrmac`, `pytest` (완료 2026-12-09, uv 관리 Python 3.12.13, `requires-python = ">=3.12,<3.13"`로 고정(mlx·pyobjc·numba 휠 호환), pytest는 dev 그룹, `testpaths = ["scripts/tests"]`)
- [x] 0-7. 도구 동작 확인: `ffmpeg -version`, `.venv/bin/yt-dlp --version`, `.venv/bin/gallery-dl --version`, mlx-whisper 모델 1회 다운로드, `ocrmac` 한글 샘플 OCR (완료 2026-12-09: ffmpeg 9.0.2 scene detect 동작, yt-dlp 2026.12.06, gallery-dl 1.32.22, mlx-whisper large-v3-turbo 한글 전사 정상(모델 1.5GB, `~/.cache/huggingface`), ocrmac `framework='vision'` 한글 OCR 정상(livetext는 `unit='line'` 필요, 6배 느림), Playwright `channel='chrome'` 헤드리스 동작. 미검증: 실제 소음·음악 릴스, brew whisper 폴백)
- [x] 0-8. Obsidian: 레포 루트를 Vault로 열고 `scripts/`, `.venv/`, `docs/`, `.claude/`를 제외 폴더로 설정한 최소 `.obsidian/app.json` 커밋 대상에 추가 (완료 2026-12-09, 추가: `newLinkFormat: absolute`, `useMarkdownLinks: false`로 5.5의 루트 기준 wikilink와 맞춤. Vault 첫 열기는 사용자가 앱에서 "Open folder as vault")

완료 기준: `uv sync` 성공, 위 도구 버전 출력, `git lfs track` 결과에 raw 미디어 패턴 표시.

### Phase 1. CLAUDE.md와 스키마·규약

목표: Claude가 매 세션 같은 규칙으로 일하도록 운영 문서를 만든다.

- [x] 1-1. `CLAUDE.md` 작성: 목적, 데이터 흐름, 운영 규칙(7절), 폴더 구조, 명명 규칙, 분류 체계, 스킬 안내, Notion DB 위치(data source URL) (완료 2026-12-09, 146줄. 7절 8개에 4개 규칙 추가: 루트 기준 wikilink(`[[wiki/...]]`, 5.5 예시도 수정), 허브 auto 구역은 스크립트만 갱신, 원문 그대로 인용하고 출처 위치 표기, 비밀정보 저장 금지. 결정: 인플루언서 slug는 처음 정한 뒤 고정, content_type 허용값 기준은 CLAUDE.md 표, URL 정규화 세부는 2-1 테스트가 기준)
- [x] 1-2. `.claude/skills/write-wiki/references/schema.md`: 게시물/인플루언서/제품 frontmatter 스키마 (5.5, 5.6) (완료 2026-12-09, 255줄. 5.5에 `type`, `date_source` 추가. 키는 항상 쓰고 모르면 null. 허브 frontmatter는 정체성 정보만 두고 캠페인·경로·게시물 목록은 auto 구역에서 계산. 조건부 규칙 C1~C8과 lint 항목 L1~L20을 정의. 날짜는 KST 기준. `/p/` 단일 영상은 `format: reel`. overview 최소 스키마도 포함)
- [x] 1-3. `.claude/skills/write-wiki/references/templates.md`: 게시물 본문 골격, 허브 골격, 재활용 포인트 표 형식 (완료 2026-12-09, 281줄. 필수 섹션은 요약·구성 분석·재활용 포인트·대표 이미지, 나머지는 조건부. 출처 위치 표기는 `본문 N문단`/`슬라이드 N`/`00:12~00:18`. 재활용 포인트는 유형 4종(이미지/클립/카피/구성)으로 최소 3행, 파일 위치는 wikilink. auto 구역은 허브마다 1개, 페이지 맨 끝. 가상 블로그 완성 예시 포함)
- [x] 1-4. 제품 사전 확정: 4절 표의 한글 별칭을 사용자에게 확인받고 `wiki/products/{slug}.md` 7개 생성 (제품 정보 + 빈 auto 구역) (완료 2026-12-09. 별칭에 EG-200·MG-200과 영문 브랜드 표기를 추가하고, category를 확정. 7개 모두 schema.md 2.3 검사 통과(키 집합, slug와 파일명 일치, prices와 sizes 짝, auto 마커 1쌍). 파일명과 CLAUDE.md 제품 slug 목록도 일치)
- [x] 1-5. 제품 특징·셀링포인트 입력 (사용자 제공 자료 기반, 없으면 빈칸 유지) (완료 2026-12-09, 사용자가 `references/`(브랜드 소개서 4개, 회사 자료 3개, 제품·상세페이지 이미지 약 90장)를 제공해 7개 페이지를 보완. 섹션은 제품 정보 / 특징·셀링포인트 / 맛·용도·페어링 / 핵심 카피 / 제품 이미지 / 인플루언서 포인트 / auto / 각주. 모든 사실에 `[[references/...pdf#page=N]]` 출처를 단다. 결정: 자료 간 불일치는 최신 상세페이지 > 소개서 > 회사 자료 순으로 우선하고 나머지는 각주. 발레리 화이트는 미취급. Dark-Tube는 Dark와 같은 제품을 원통 케이스에 담은 것. aliases는 제품끼리 겹치지 않게 함(브랜드명만으로 된 표기 제외, 예외는 Trofico). `references/`는 로컬 전용(gitignore))
- [x] 1-6. (추가) 회사 페이지 `wiki/company/vanaplace.md`: 회사 개요, 취급 브랜드, 브랜드 메시지, 톤앤매너(피할 표현 포함), 시음 포인트, 로고·시각 자료. schema.md에 `type: company` 추가 (완료 2026-12-09. IR 재무·투자 수치와 제휴처 실명은 넣지 않음. 2026-12-09 보완: 사용자 지정 디자인·사진 레퍼런스 aman.com을 비주얼 톤과 이미지 선별 기준에 기록, 외부 참고 자료 4종을 CLAUDE.md에 기록)

완료 기준: CLAUDE.md와 references 2개, 제품 페이지 7개(+ 회사 페이지) 존재. 사용자 검토 완료.

### Phase 2. 수집 스크립트

목표: URL 하나로 `raw/{platform}/{stem}/`이 완성되게 한다. 각 스크립트는 실제 Notion 링크 1개로 검증한다.

- [x] 2-1. `ingest.py` 진입점: URL 정규화, 플랫폼·포맷 판별, stem 생성(5.3), 기존 stem 존재 시 건너뜀(`--force`로만 덮어씀), `--notion-meta`(JSON)로 Notion 메타 주입, 실패 시 `raw/_failed.md`에 기록. meta.json 키 이름은 frontmatter와 맞춘다(schema.md 4절). 게시일은 KST로 변환(인스타는 UTC로 옴) (완료 2026-12-09. meta.json 키: `stem, platform, format, url, source_url, handle, postid, title, published_at, collected_at(+09:00), date_source, metrics, notion, disclosure_hint, extraction{notes}` + fetcher·media 추가 키. fetcher 계약 `fetch(info, out_dir) -> dict`, `process_media.process(out_dir, meta) -> dict`는 ingest.py docstring이 기준. 결정: blogId는 url에서 원형 유지·stem/handle은 소문자, 시간대 없는 날짜 문자열은 KST로 해석(UTC 값은 timestamp나 offset으로 넘김, yt-dlp는 `timestamp` 사용), `--force`는 새 수집 성공 후에만 기존 폴더 삭제, `_failed.md` 단계값 url/notion-meta/fetch/meta/media/save)
- [x] 2-2. 단위 테스트: URL 정규화와 stem 생성 (Notion의 실제 링크 형태 전부: `blog`/`m.blog`, `/p/`, `/reel/`, `/reels/`, 쿼리 포함) (완료 2026-12-09, `scripts/tests/test_ingest.py` 52개 통과. 실제 Notion 링크 14종 + 합성 형태(PostView, 스킴 없음, `/{계정}/p/`), KST 변환, find_existing(`-`·`_` shortcode), Notion 속성명 메타, ingest 흐름(건너뜀·--force 실패 시 보존·_failed.md·tmp 정리). pytest는 pyproject `pythonpath = ["scripts"]`)
- [x] 2-3. `fetch_blog.py`: 모바일 PostView 파싱 → `content.md`(이미지 마커 포함), 원본 해상도 이미지, 게시일, 해시태그, `page-full.png`. content.md는 원문 문단 하나를 빈 줄로 구분된 블록 하나로 쓴다(templates.md의 `본문 N문단` 표기 기준) (완료 2026-12-09. 블록 규칙: 연속된 줄은 한 블록, 빈 줄·컴포넌트 끝에서 끊음. 인용은 `> `, 이미지 캡션은 이미지 다음 텍스트 블록. 마커 `![image 001](images/001.jpg)`·`[video 01]`·`[link: 제목](url)`·`[map: …]`는 문단 수에서 제외(templates.md 반영), 스티커·구분선 제외. 원본 이미지 = `data-linkdata` src의 쿼리 제거 + 호스트 `blogfiles.pstatic.net`(실측, `w966`은 966px 상한). 게시일·댓글 수는 페이지 숨은 데이터(`addDate`, `commentCount`), 공감 수는 공감 API 1회 요청(실패 시 null), 조회수는 null. 해시태그는 태그 영역 우선. `page-full.png`는 높이 16384px 초과 시 깨져서 8000px 타일로 찍어 붙이고 본문 끝에서 멈춤. 동영상은 `videos[]`에 vid·inkey만 기록(2-11). 시험 수집: spspxm123 이미지 25장(900px 원본), whiteyam-1262 40장·동영상 8개)
- [x] 2-4. 블로그 파서 테스트: 실제 게시물 HTML 1개를 fixture로 저장해 제목/게시일/이미지 수/본문 첫 문장 검증 (완료 2026-12-09, fixture `scripts/tests/fixtures/blog_spspxm123_224054896987.html`(148KB), `test_fetch_blog.py`로 제목·게시일·이미지 수·첫 문장·해시태그·블록 규칙·원본 URL 변환 검증. 전체 88개 통과)
- [x] 2-5. 블로그 검증: Notion 1번 링크(`blog.naver.com/spspxm123/224054896987`)로 수집, 이미지 개수·화질을 원본 페이지와 대조 (완료 2026-12-09, `raw/blog/20251027-blog-spspxm123-224054896987/`(22MB). 이미지 25장(gif 4) 개수·순서·원본 크기 일치, 본문 1249자(공백 제외) 원본과 일치, 24문단 + 마커 26, 공감 18·댓글 11, disclosure_hint [협찬, 광고](본문 첫 줄 표기 확인), 미디어 LFS 추적 확인. 게시일은 2025-10-27(예시 stem의 20251020은 가상값). 본문 동영상 1개는 2-11에서 처리하며 `inkey`는 매번 바뀌므로 재요청 필요) (재수집 2026-12-09, 사용자 승인 `--force`: 2-10~2-12 반영. 본문 동영상 `video-01/` 720×1280 17.2초·4장면·무음(speech false), ocr.json 29항목 중 25개 글자, disclosure_hint 출처 형식. 28MB)
- [x] 2-6. `fetch_insta.py`: 캐러셀(gallery-dl) / 릴스(yt-dlp), 쿠키 사용, 폴백 체인, 요청 간격 (완료 2026-12-09, 코드·오프라인 테스트 21개. 실제 수집 검증은 2-7에서(로그인 세션 확인 대기). 결정: 시작 전 `check_session()`이 sessionid 쿠키를 확인하고 없으면 `InstaBlocked`로 중단(비로그인 요청은 차단 위험만 키움), 401·로그인 요구·429·checkpoint도 `InstaBlocked`, `_failed.md` 안내는 "계정 제한 의심: 중단 후 사용자 확인". 레이아웃: 캐러셀 `images/NN.jpg` + 영상 슬라이드 `slide-NN/video.mp4`(포스터는 `images/NN.jpg`로 번호 정렬), 릴스·단일 영상은 `video.mp4` + 포스터 `cover.jpg`(images/ 밖, OCR 슬라이드 혼동 방지). 도구 메타는 `source/{tool}.json`에 `http_headers`·`cookies`·`_`키·로컬 경로를 지우고 저장. Playwright 3차 폴백은 미구현(로그인 쿠키를 넘기려면 쿠키 파일이 필요해 규칙 12와 충돌). 요청 전 3~8초 랜덤 대기, `INSTA_NO_SLEEP=1`로 테스트 시 생략)
- [x] 2-7. 인스타 검증: 캐러셀 1개(예: 16번 `DTR3GVDk1C7`), 릴스 1개(예: 18번 `DVjAB4bkXI8`)로 수집, 슬라이드 수·영상 길이 대조 (완료 2026-12-09, 인스타 도구 실행 3회(재수집 1회 포함), 차단 징후 없음. 캐러셀 `raw/insta/20260109-insta-easy_meal_-DTR3GVDk1C7/`(756K): gallery-dl 1차 성공, 이미지 슬라이드 6장 `images/01~06.webp` 1440×1440 원본(gallery-dl `count` 7은 배경음악 항목 포함), 좋아요 41·댓글/조회수 null(gallery-dl 미제공), OCR 6장 중 5장. 릴스 `raw/insta/20260306-insta-seryun4fun-DVjAB4bkXI8/`(10M): yt-dlp 1차 성공, 18.7초 720×1280(최대 포맷), 9장면, 음악+화면 자막이라 speech false, OCR 10건 중 9건에서 자막 인식, 좋아요 13·댓글 0·조회수 null(yt-dlp 미제공). raw 전체에 쿠키·토큰 문자열 없음, 미디어 LFS 추적 확인. 보완: 인스타는 title ⊂ caption = text라 disclosure_hint가 3번 겹쳐서, 다른 텍스트에 포함된 텍스트 출처는 건너뜀. 참고: 쿠키는 Chrome이 디스크에 기록한 뒤에만 읽히므로 로그인 직후에는 Chrome을 종료하거나 잠시 기다려야 함)
- [x] 2-8. `process_media.py`: 오디오 분리, 전사, 장면 분할·보정, 키프레임, 클립, 컨택트 시트 (완료 2026-12-09. 영상 단위 = `video.mp4`가 있는 폴더(릴스는 게시물 폴더, 캐러셀 `slide-NN/`, 블로그 `video-NN/`), 산출물은 그 폴더 안에. meta 반환 `media[{dir, duration, width, height, has_audio, speech, scene_count}]` + `duration`(합) + `speech`. 음성 판정: 세그먼트 `no_speech_prob`<0.6, `avg_logprob`>-1.0, `compression_ratio`≤2.4, 환각 문구 목록 제외, 같은 문장 3회 이상 반복이면 제거. 음악만 있는 시험 영상에서 Whisper가 "다음 영상에서 만나요."를 지어내 문구 목록으로 걸러짐. 음성 없는 영상은 빈 srt, 전사 생략(`--no-whisper`) 시 srt 없음·speech null. 클립 libx264 CRF 18 원본 해상도. 컨택트 시트 360px 4열(12장 초과 5열). 회전 메타데이터는 미처리. 15초 한국어 영상 4.5초 처리) (보완 2026-12-09: 무음 오디오(-90dB)에서 Whisper가 "감사합니다."를 지어내는 것을 블로그 영상에서 확인. 최대 음량 -50dB 미만이면 전사하지 않고 빈 srt·speech false)
- [x] 2-9. 장면 보정 로직 테스트: 병합(1.5초 미만)·분할(8초 초과) 경계값 테스트 (완료 2026-12-09, `test_process_media.py` 13개. 병합 규칙: 앞에서부터 처리, 짧은 첫 장면은 다음과, 마지막은 이전과, 중간은 더 짧은 이웃과(동률이면 이전) 병합. 8초 초과는 ceil(길이/8) 등분. 센티초 정수 연산으로 1.5/1.49, 8.0/8.01 경계 정확. 합성 영상 통합 테스트 포함)
- [x] 2-10. OCR 단계: 키프레임, 캐러셀 슬라이드, 블로그 이미지 → `ocr.json` (완료 2026-12-09. `process_media.process`가 영상 없는 폴더에서도 실행. 대상 `images/*`(GIF·WebP는 첫 프레임), `cover.*`, 각 영상 단위 `keyframes/scene-*.jpg`, `page-full.png` 제외. 게시물 폴더 루트에 `ocr.json` 하나: `{engine, items{경로: {text, lines[{text, confidence, bbox(좌상단 원점, 정규화)}]}}}`, 글자 없는 항목도 키 유지. 신뢰도 0.3 미만 줄 제외, 행 단위 정렬 후 좌→우. 이미지 하나 실패는 해당 항목 `error`로 남기고 계속. meta에는 `ocr{count, with_text}`만. 블로그 25장 5.2초(0.21초/장), 22장에서 글자 검출, 영문 라벨 양호·4px 크기 한글은 판독 불가. 투명 PNG는 배경 처리 없이 RGB 변환(미검증))
- [x] 2-11. 블로그 본문 삽입 동영상 처리: yt-dlp 시도, 실패 시 썸네일 + meta 기록 (완료 2026-12-09. yt-dlp는 tv.naver.com만 지원해 블로그 URL에서 실패하므로 네이버 VOD 재생 API(`vid` + 매번 새로 읽는 `inkey`)만 사용, 최대 해상도 MP4를 requests로 받고 API의 `size`와 다르면 거부. `video-NN/`에 `video.mp4`·`thumbnail.jpg`(원본 크기) 저장 후 process_media가 장면·클립·전사 생성. `videos[]` = `{index, marker, dir, vid, title, thumbnail, status(downloaded|thumbnail-only|failed), source, width, height, duration, reason?}`, `inkey`는 저장하지 않음. 실패해도 게시물 수집은 계속. 검증: spspxm123 1개 720×1280 17.3초 4장면, whiteyam-1262 8개 모두 1080×1920(페이지 원본 = API 최대))
- [x] 2-12. 협찬 표기 키워드 감지를 meta.json `disclosure_hint`로 기록 (완료 2026-12-09. 형태 `[{keyword, source}]`, source = `title`·`caption`·`text`·`ocr:{이미지 경로}`·`transcript:{영상 단위}`. process_media 후 계산(`--skip-media`면 텍스트만), 같은 쌍은 한 번. 키워드 20개(`[광고]`, `협찬`, `제공을 받아`, `원고료`, `유료 광고 포함`, `paid partnership`, `#ad` 등), `내돈내산`은 불일치, `광고`는 "광고 아님"도 잡는 오탐 가능. schema.md 4절 반영. 기존 커밋된 블로그 검증 raw는 옛 형태(문자열 리스트)라 재수집 필요)

완료 기준: 블로그 1, 캐러셀 1, 릴스 1의 `raw/` 폴더가 5.2 구조대로 생성되고 `pytest` 통과.

### Phase 3. 스킬과 보조 스크립트

목표: "ingest 해줘" 한마디로 수집부터 위키까지 이어지게 한다.

- [x] 3-1. `ingest-post` 스킬: 트리거 문구, `ingest.py` 사용법, 단건/일괄 모드, 실패 시 대응 순서(tier 재시도 → 사용자 수동 저장 요청), 수집 후 점검 항목(본문 누락, 이미지 누락, 게시일), 다음 단계로 write-wiki 연결 (완료 2026-12-09, `.claude/skills/ingest-post/SKILL.md` 146줄. 추가(사용자 승인): `ingest.py --batch FILE.jsonl`(줄마다 `{url, notion_meta}`, 이미 수집된 건은 skip하고 한도에서 제외, `--limit` 기본 10, `InstaBlocked`·인스타 3건 연속 실패 시 즉시 중단, 종료 코드 0/1/3(2는 argparse 인자 오류), 다시 실행하면 이어서 진행), 테스트 18개 추가(전체 172개). 실제 동작 확인: 폴백은 한 번 실행 안에서 자동(블로그 requests→Playwright, 인스타 `/p/` gallery-dl→yt-dlp, `/reel/` yt-dlp→gallery-dl, Playwright 3차는 미구현)이고, fetch·media 실패 시 raw 폴더가 남지 않으므로 `_failed.md` 안내를 `--force` 대신 "그대로 재실행"으로 수정. 블로그 이미지 하나라도 실패하면 게시물 전체 실패. `process_media.py`를 raw 폴더에 직접 돌리면 meta.json이 갱신되지 않으므로 미디어 보충은 사용자 승인 `--force` 재수집으로만. 수동 저장 자료를 raw에 넣는 절차는 없어 레포 밖 저장 후 사용자와 처리 방법을 정함)
- [x] 3-2. `write-wiki` 스킬: 작성 순서(meta.json → content/caption → OCR·전사 → 컨택트 시트·이미지 열람 → 페이지 작성), 분류 판단 기준, 재활용 포인트 작성 기준, 허브 갱신, 완료 게이트 (완료 2026-12-09, `.claude/skills/write-wiki/SKILL.md` 200줄. 추가(사용자 승인): `scripts/new_post.py <stem>`이 meta.json에서 기계적으로 정해지는 frontmatter(템플릿 키 순서, schema 따옴표 규칙, 해시태그 섹션, 포맷별 흐름 표 머리)를 채운 골격을 만들고, 판단 키(`content_type`·`tags`·`dish`·`disclosure`)는 비워 lint가 잡게 함. `products`는 Notion 태그로 초기값. 인플루언서 허브는 `handles[platform]`로 찾고 없으면 생성, 같은 `display_name` 허브가 있으면 멈추고 `--influencer SLUG`(빈 handle 채움)를 안내. 모든 검사 후에만 파일을 씀. 테스트 33개(전체 172개). 명세 보완: 인플루언서 slug에 `-` 허용(blogId 실례 `whiteyam-1262`), `캡션 N줄` = caption.txt 줄 번호(빈 줄 포함), 릴스 시각은 시작 내림·끝 올림 `mm:ss`, 경로 확장자는 실제 파일 그대로, single-image 흐름 표는 캐러셀 열. 4-6 리뷰에서 확인할 스킬 규칙: 오일 단독 섭취(공복 한 스푼·빵 찍어 먹기)는 `recipe` 아닌 `review`, raw 전체 확인 후 표기 없으면 `disclosure: false`(확인 불가일 때만 null), tags에 제품·브랜드명 제외, 건강 효능 문구는 광고 카피로 추천하지 않음(vanaplace.md 피할 표현). 제품 허브 "인플루언서가 강조한 포인트"는 templates.md대로 Phase 6에서 작성. 참고: 줄바꿈 없는 인스타 캡션은 첫 줄 = 캡션 전체라 title이 길어짐(easy_meal_ 캐러셀))
- [x] 3-3. `build_index.py`: posts frontmatter → `index.md` 생성 + 인플루언서/제품 허브의 auto 구역 갱신 (완료 2026-12-09, 공용 모듈 `scripts/wiki_common.py`(frontmatter 파싱, 페이지 로딩, stem·raw 목록, wikilink 해석, auto 마커 탐색·치환)를 만들고 new_post.py도 이를 씀. `render_all(root)`는 디스크에 쓰지 않아 L19가 재사용, `--check`는 종료 코드 0/1, 실행 결과는 타임스탬프 없이 결정적. 추가(사용자 승인): index.md에 위키 미작성 raw stem 목록과 `raw/_failed.md` 누적 실패 행 수(재수집 성공 건도 남는 로그), Notion 미수집 건수는 Phase 5 이후 표시. 요약 개수는 0도 표시, 마커가 1쌍이 아닌 허브는 경고 후 건너뜀(L20), 게시물 없는 허브 auto 구역은 `_(게시물 없음)_`, 제목의 `#단어`는 표에서 `\#`로 이스케이프(캡션 첫 줄이 `#협찬`인 easy_meal_ 사례). 실제 레포에서 index.md 생성(게시물 0, 위키 미작성 3)과 제품 허브 7개 auto 구역 갱신. templates.md 4절을 생성 형식에 맞춤. 테스트 17개(전체 189개))
- [x] 3-4. `lint_wiki.py`: 필수 frontmatter 키, `content_type`/`products` 값 유효성, `raw` 경로 실재, 임베드 이미지 경로 실재, index 최신 여부 검사 (완료 2026-12-09, schema.md 5절 L1~L21 전부(L11 = C1~C8) + 추가 L22(오류: 필수 섹션 4개 존재·비어 있지 않음, recipe면 레시피·products 있으면 제품 언급 섹션, 게시물 안 auto 마커 금지), L23(경고: 재활용 포인트 3행 미만, 대표 이미지 3~6장(single-image 1장) 밖, 빈 선택 섹션, 골격 잔여물), L24(오류: wikilink는 `wiki/`·`raw/`·`references/` 전체 경로, `.md` 확장자·내부 Markdown 링크 금지, 표 안 alias는 경고), L25(오류: CLAUDE.md 분류표·제품 slug 목록과 `CONTENT_TYPES`·`wiki/products/` 파일 일치). 출력 `ERROR/WARN Lnn path: 메시지` + `오류 N · 경고 M`, 종료 코드 1, `--strict`. API `lint(root) -> list[Finding]`, L19는 `build_index.render_all` 재사용. references/ 없으면 L5·L21은 페이지당 경고 1줄. new_post 골격은 L3(content_type null)·L22로 실패하는 것이 정상. 보완: `PRODUCT_TAGS`를 wiki_common으로 이동, 따옴표 없는 존재하지 않는 날짜(`2026-02-30`)에서 PyYAML ValueError로 죽던 것을 L1 오류로 처리. 실제 레포 오류 0·경고 0(`--strict` 통과). 테스트 67개(전체 256개))
- [x] 3-5. `build_index.py`·`lint_wiki.py` 테스트 (fixture 게시물 2개로 생성 결과와 오류 검출 확인) (완료 2026-12-10, fixture 미니 Vault `scripts/tests/fixtures/wiki_min/`(100KB, LFS 아님, 생성 완료 상태로 커밋): 블로그 recipe(Notion 있음)·인스타 reel review(Notion 없음, C8) 게시물 2개, 인플루언서·제품 허브 각 2개, 위키 미작성 raw 1개, `_failed.md` 1행, 기대 결과 `expected/`(index.md + 허브 4개). `test_wiki_integration.py` 28개: 생성 결과 = 기대 파일, `--check` 0→1→0, 두 번째 실행 무변경, lint 무결, 단일 변형 20종(L2×2, L3, L4, L5, L7, L8, L9, L10, L11 C1·C5·C8, L12, L19, L20, L22, L24, L25, L26 경고·오류)이 기대 규칙만 내는지, CLI 종료 코드, new_post 골격 → L3·L22 실패 → 채운 뒤 무결. 기대 파일 갱신은 `UPDATE_GOLDEN=1 uv run pytest scripts/tests/test_wiki_integration.py`. 추가(놓친 검사): L26 게시물 frontmatter ↔ raw meta.json 대조. `new_post.mechanical_values()`를 골격 생성기와 lint가 함께 써서 stem·platform·format·url·published_at·date_source가 다르면 오류, title·collected_at·metrics·Notion 값이 다르면 경고(손 편집, 사용자 승인 `--force` 재수집 뒤 갱신 누락 감지). 하위 에이전트가 두 차례 멈추고(응답 생성 정체, 잠자기·네트워크 끊김) L26은 오케스트레이터가 직접 구현. 전체 테스트 288개)
- [x] 3-6. Notion 연동 절차를 스킬에 명시: Notion MCP로 큐 조회(미수집 행), 행 메타를 `--notion-meta`로 전달, 완료 후 상태 기록 (실제 쓰기는 Phase 5에서 활성화) (완료 2026-12-10, ingest-post 7절 Notion 큐: rows 조회 → `.queue/{blog,insta}.jsonl`(gitignore), 행 객체를 그대로 notion_meta로(페이지 URL 키 `url`), 빈·미지원 링크는 추측하지 않고 보고, `--check --batch`로 미수집·실패만 골라 블로그 먼저·인스타 10건 단위 `--batch`. write-wiki 8절 상태 기록: `--check --json` 결과를 `수집 상태`·`위키 stem`·`게시일`(date_source collected면 비움)로 옮기는 `notion-update-page` 호출 형태, 쓰기 전 스키마 확인, **Phase 5-2 전에는 실행하지 않고 기록 예정 값만 보고**. 추가(사용자 승인): `ingest.py --check URL... | --check --batch FILE [--json]`, 상태 = 5-1 select 값(위키완료/수집완료/실패/미수집) + `URL 오류`, 실패는 `_failed.md`의 정규화 URL 일치 최신 행, 위키 루트 = `--raw-root`의 부모, 네트워크·쓰기 없음. 실제 DB 확인(읽기 전용, 57행): `링크`는 url 타입 행당 1개·빈 행 없음, `번호`·`협찬 수량` number, `협찬 제품 태그` multi-select(JSON 배열 문자열, parse_notion_meta가 그대로 받음). 5-1에서 확인할 것: 실패 사유를 담을 속성(예: `실패 사유` text). 테스트 19개(전체 307개))

완료 기준: 두 스킬 문서와 스크립트 2개 존재, 테스트 통과.

### Phase 4. 파일럿 (3건 끝까지)

목표: 실제 게시물로 수집 → 위키 → 허브 → index 전 과정을 돌려 템플릿을 보정한다.

- [x] 4-1. 블로그 파일럿: Phase 2에서 수집한 블로그 1건으로 `wiki/posts/` 작성 (완료 2026-12-10, `20251027-blog-spspxm123-224054896987`, review. 인용 전건 원문 대조 일치, lint 오류·경고 0. 개선점은 `docs/pilot-notes.md`)
- [x] 4-2. 캐러셀 파일럿: 캐러셀 1건 위키 작성 (완료 2026-12-10, `20260109-insta-easy_meal_-DTR3GVDk1C7`, review. 캡션 인용 전건 대조 일치, lint 오류·경고 0)
- [x] 4-3. 릴스 파일럿: 릴스 1건 위키 작성 (전사 유무, OCR 품질, 클립 품질 확인) (완료 2026-12-10, `20260306-insta-seryun4fun-DVjAB4bkXI8`, promo. 전사: 음성 없음 판정 맞음 / OCR: 키프레임 자막 7/8줄, 영상 전체 자막 7/21줄(장면당 1프레임만 뽑아 누락) / 클립: 9개 정상 재생, 2개는 끝에 다음 장면 1프레임, 3개는 두 장면 섞임. 상세 `docs/pilot-notes.md`)
- [x] 4-4. 인플루언서 허브와 제품 허브 갱신, `index.md` 생성, `lint_wiki.py` 경고 0 확인 (완료 2026-12-10, 별도 agent가 감사: 인플루언서 허브 3개·제품 허브 7개·index 이상 없음, 링크 594개 중 깨진 것 0, lint `--strict` 오류·경고 0, 테스트 307개 통과)
- [x] 4-5. Obsidian에서 렌더링 확인 (이미지 임베드, wikilink, 표) (완료 2026-12-10, 11페이지 점검: 임베드·링크·표 정상. 수정 2건: 제품 허브 auto 표가 편집 모드에서 깨짐(`build_index.py` 빈 줄 추가), 밑줄 든 계정명 기울임(백틱). 800px 라이트 모드만 확인)
- [x] 4-6. 사용자 리뷰: 분류 체계, 본문 섹션, 재활용 포인트의 유용성 검토 (완료 2026-12-10, 형식 승인. 추가 결정 6건은 `docs/pilot-notes.md` "4-6 사용자 결정")
- [x] 4-7. 리뷰 반영해 스키마·템플릿·스킬 수정, 파일럿 3건 재작성 (완료 2026-12-10, 리뷰 결정 6건과 파일럿 개선점 반영, 릴스 자막 인식 7/21 → 21/21줄, 인용 대조 lint L27·L28 추가, 3건 재작성. lint `--strict` 오류·경고 0, 테스트 369개 통과. 상세 `docs/pilot-notes.md`)

완료 기준: 사용자가 파일럿 3건의 위키 형식을 승인. → **충족** (2026-12-10 4-6에서 승인).

### Phase 5. Notion 연동과 일괄 수집

목표: Notion DB 전체(약 57건)를 수집하고 진행 상태를 Notion에서 볼 수 있게 한다.

- [x] 5-1. Notion DB 속성 추가안을 사용자에게 확인받기: `수집 상태`(select: 미수집/수집완료/위키완료/실패), `위키 stem`(text), `게시일`(date) (완료 2026-12-10, 사용자 승인: 원안 3개에 `실패 사유`(text)를 더한 4개 추가, 전 행 `수집 상태 = 미수집` 초기화. 기존 속성·값은 바꾸지 않음. 5-5 인스타 배치는 사이에 20~30분 쉬면서 자동 진행, 계정 제한 징후가 보이면 즉시 중단하고 보고)
- [x] 5-2. 확인 후 속성 추가, 기존 행 `수집 상태 = 미수집` 초기화 (완료 2026-12-10, 속성 4개 추가: `수집 상태` select, `위키 stem` text, `게시일` date, `실패 사유` text. 57행(블로그 35, 인스타 22) 모두 미수집으로 초기화, 변경 전 스냅샷과 기존 속성 값 차이 0건. 추가: rows 응답의 이름이 마크다운 이스케이프돼 와서(`dalcom\_cat`) `parse_notion_meta`가 풀도록 수정, 테스트 392개)
- [x] 5-3. 파일럿 3건의 Notion 행에 상태 역기록 테스트 (완료 2026-12-10, 3건 `위키완료`·`위키 stem`·`게시일` 기록 후 재조회로 일치 확인, 나머지 54행 미수집 유지. `--check`의 `위키완료`는 파일 존재만 보므로 Notion 기록은 lint 통과 뒤, `수집완료`·`실패`는 수집 배치 직후 기록으로 나눔. CLAUDE.md Notion 절, ingest-post 7절, write-wiki 6·8절 갱신)
- [x] 5-4. 일괄 수집 1차: 블로그 전체 (인스타보다 차단 위험이 낮음) (완료 2026-12-10, 블로그 35건 전부 수집(파일럿 1건 포함), 실패 0. 본문 텍스트 누락 0(원문 HTML 대조). Notion 34행에 `수집완료`·stem·게시일 기록 후 재조회 불일치 0. 알려진 한계: 스티커 안 협찬 표기·네이버 자동 배너·유튜브 임베드·제목 배경 사진은 수집기가 남기지 않고, 쇼핑 상품 카드는 본문 문단으로 저장됨. 협찬 표기는 위키 작성 때 `page-full.png`로 확인하도록 write-wiki 4절에 추가)
- [x] 5-5. 일괄 수집 2차: 인스타 10건 단위로 나눠 수집 (배치 사이 휴식) (완료 2026-12-11, 인스타 20건 수집(파일럿 2건 제외), 10건씩 2배치·사이 25분 휴식, 실패 0·계정 제한 징후 없음. 첫 시도(12-10)는 첫 건에서 InstaBlocked로 멈춤: 원인은 계정 제한이 아니라 yt-dlp·gallery-dl이 가장 최근에 쓴 Chrome 프로필 쿠키를 고른 것이라 `fetch_insta.CHROME_PROFILE`로 Default에 고정(사용자 확인 후 재실행). 협찬 표기 감지 누락(`#제품제공`, "제공받고", 쇼핑 커넥트 "수수료를 제공받")을 키워드에 추가(기존 raw meta는 그대로). Notion 20행 `수집완료`·stem·게시일 기록 후 재조회 불일치 0. 15·22번은 같은 인스타 계정 `lalajipbop`)
- [x] 5-6. 실패 건 처리: `raw/_failed.md` 검토 → 폴백 재시도 → 남은 건 사용자에게 수동 저장 요청 (완료 2026-12-11, 처리할 실패 건 없음. `_failed.md`의 유일한 행(인스타 10번, 쿠키 프로필 문제)은 재실행에서 수집 성공. 블로그·인스타 57행 모두 raw 있음, 수동 저장 요청 없음)
- [x] 5-7. 일괄 위키 작성 (10건 단위, 배치마다 `lint_wiki.py`와 샘플 검수) (완료 2026-12-11, 파일럿 3건 외 54건(블로그 34, 인스타 20) 작성, 하위 에이전트가 5건씩 병렬 작성하고 오케스트레이터가 묶음마다 lint·샘플 검수(인용 원문 대조, 확인 필요 메모의 회사 자료 근거) 후 커밋. 최종 57건 `lint_wiki.py --strict` 오류 0·경고 0, `build_index.py --check` 최신, 위키 미작성 0, 테스트 394개. 인플루언서 허브 34개: 인스타는 같은 `번호`의 블로그 허브에 `--influencer`로 합침(15·22번은 같은 계정, 19·23·27·28·35번은 근거가 Notion 번호·이름 짝뿐이라 허브 소개에 명시). 협찬 표기: 블로그 스티커·자동 배너는 page-full.png로 확인(write-wiki 4절에 추가), raw 어디에도 표기가 없어 `disclosure: false`인 게시물 6건(블로그 momo__young 2·isu2399, 인스타 seryun4fun·i_love_living1114·cook_hee_table_. 인스타 앱의 "유료 광고" 라벨은 raw에 없어 판단에 쓰지 않음). 보완: 캐러셀 영상 슬라이드 위치 표기(`슬라이드 3 장면 2`), index의 Notion 안내 문구. Notion 57행 `위키완료` 기록 후 재조회 불일치 0. 남은 관찰: 음악을 음성으로 잘못 전사한 영상이 여러 건(speech 판정 개선 여지), 블로그 유튜브 임베드·제목 배경 사진 미수집)
- [x] 5-8. Notion 상태 최종 확인: 미수집 0, 실패 건은 사유 기록 (완료 2026-12-11, 별도 에이전트가 읽기 전용으로 독립 대조: Notion 57행(블로그 35, 인스타 22) 모두 `위키완료`(미수집·수집완료·실패 0), `위키 stem`·`게시일`이 `ingest.py --check`·meta.json과 일치, `실패 사유` 빈 값, 기존 속성 7개가 변경 전 스냅샷과 같음, 행 추가·삭제 없음. 레포: `--check` 57건 위키완료, index 본표 57행 = wiki/posts 57개, 위키 미작성 없음, posts의 `notion_url`이 Notion 행과 1:1. 표시 차이: rows 응답의 `\_` 이스케이프, 23번 인스타 stem의 `.zip`을 Notion이 자동 링크로 표시(평문 값은 같음))

완료 기준: Notion 전 행이 `위키완료` 또는 사유가 있는 `실패`, `index.md`에 전 게시물 반영, lint 경고 0. → **충족** (2026-12-11 5-8에서 확인).

### Phase 6. 종합 페이지와 재생성 준비

목표: 게시물 단위 정보를 재생성에 바로 쓰는 형태로 묶는다.

사용자 결정 (2026-12-11): 허브·종합 페이지의 게시물 인용도 lint로 raw와 대조한다(6-0 추가). 레시피 난이도는 원문의 단계 수·가열 여부·재료 수로 정한 객관 기준을 쓰고 기준을 페이지에 밝힌다. performance.md는 재수집 없이 기존 지표 스냅샷만 쓰고 한계를 밝힌다. 6-6은 설계 문서와 스킬 초안, 샘플 1건까지 하고, 인스타 형식은 사용자 전역 스킬(ig-reel·ig-carousel·ig-caption)에 넘기는 구조로 설계한다.

- [x] 6-0. 허브·종합 페이지 인용 대조 lint(L29)와 종합 페이지 골격: 인용 형식 `"원문" (위치, [[wiki/posts/{stem}]])` 통일, `본문`·`캡션` 위치를 raw와 대조, templates.md 6절(overview 골격)·schema.md 2.4 확장, 테스트 (완료 2026-12-11, L29: 인플루언서·제품 허브와 overviews의 블록·문장·표 속 인용을 링크한 게시물 raw의 `본문`·`캡션` 위치와 대조(표는 `원문`/`카피`·`위치`·`게시물` 열 방식도 인식), `references` 인용은 제외. L18 보강: overview 본문이 링크한 게시물은 `sources`에 있어야 함(오류), 링크 안 한 `sources`는 경고. templates.md 6절에 recipes·hooks-and-copy·performance 골격과 공통 규칙, write-wiki SKILL.md에 새 게시물을 종합 페이지에 반영하는 단계 추가. 기존 허브 인용 47건 대조 중 1건 수정(hyetnee, 두 줄을 ` / `로 이은 인용). lint `--strict` 오류·경고 0, 테스트 431개)
- [x] 6-1. 인플루언서 허브 서술 보강: 톤, 주력 포맷, 강점 (게시물 근거 링크 포함) (완료 2026-12-11, 허브 32개의 소개·스타일 메모를 하위 에이전트 4개가 나눠 다시 씀. 톤은 플랫폼별 원문 인용(L29 대조), 주력 포맷은 포맷별 건수와 분량·구성 습관, 강점은 회사 비주얼 톤에 맞는 컷·훅·레시피 설명 방식, 블로그·인스타 차이. templates.md 2절에 선택 항목 `주의`(협찬 표기 없음, 건강 효능·확인 필요, 다른 회사 라벨·로트번호) 추가, 허브 다수에 적용. 작성 중 찾은 게시물 페이지 문제 7건을 raw로 확인해 6건 수정: dldudfks0818 이미지 005 설명, flysteady_0127 작성자/블로그 이름, wh35blue 릴스 수확 시기 확인 필요, lalajipbop 캐러셀 대회 이름 확인 필요(블로그와 통일), damat.zip 브랜드 혼동 확인 필요, 0628 블로그 5건 MG200 라벨 "my oil olive"로 통일(byobyoblog 레몬즙 라벨은 쓰지 않는 컷이라 그대로). 회사 자료와 같다는 평문 비교 2문장 삭제(확인 필요 메모만 허용). lint `--strict` 오류·경고 0)
- [x] 6-2. 제품 허브 서술 보강: 인플루언서가 반복 강조한 셀링포인트 집계, 레시피 목록 (완료 2026-12-11, 게시물 있는 3개 허브(4DROPS 23건, EG200·MG200 각 34건)의 "인플루언서가 강조한 포인트"를 하위 에이전트 3개가 집계: 2건 이상 포인트 36~37개(건수순, 링크 전부, 대표 인용 L29 대조)와 1건 포인트 묶음, `### 회사 자료와 비교`(겹치는 포인트, 인플루언서가 거의 말하지 않은 회사 셀링포인트 = 자사 컨텐츠 빈칸, 확인 필요 주장 건수, 건강 표현은 광고·상세페이지에 쓰지 않음). EG200·MG200은 세트 게시물이라 이 제품 또는 세트 전체에 대해 말한 것만 세고 `세트 공통` 표시, 두 제품을 구분한 방식 소절 추가(34건 중 24건 구분). 4DROPS는 용량별 노출(전 게시물 100ml, 500ml 3건). 발사믹 4개 허브는 협찬 게시물 없음 표기. 레시피 목록은 허브 auto 구역 `### 레시피`가 이미 만들고, 전체 레시피는 6-3 recipes.md. templates.md 3절에 집계 규칙 추가. 주요 빈칸: 4DROPS 질소 저장·인증·바이오페놀, EG200·MG200 코로네이키 품종·인증·MG200 단독 수상. lint `--strict` 오류·경고 0)
- [x] 6-3. `wiki/overviews/recipes.md`: 전체 레시피 모음 (요리명, 제품, 난이도, 원 게시물) (완료 2026-12-11, `## 레시피`가 있는 19건의 요리 27행: 분류·제품·난이도·단계·가열·핵심 재료·제품 쓰는 방식·원문 쉬움 표현(L29 대조). 난이도는 사용자 결정대로 객관 기준(어려움 = 단계 8개 이상 또는 오븐·반죽 치대기·발효 / 보통 = 가열 또는 단계 5~7 / 쉬움)을 `## 기준`에 밝힘: 쉬움 14 · 보통 13 · 어려움 0. 전 반죽물은 별도 공정에서 뺌(봄동전 보통). 분류별 메모 7개(드레싱·소스 10건, 가열용 8건, 마무리로 두름 7건, 토마토 9건, EG200·MG200 요리별 분리 4건 등), 먹는 법 모음 13방법(33건, 공복 한 스푼 21 · 올레샷 11 · 샐러드 9 · 빵 찍어 먹기 6; 후속 정리에서 spoonb의 지나가는 말 1건 제외). "천연 위고비"는 원문 요리 이름 그대로 두고 자사 컨텐츠에 쓰지 않는다고 표시. index.md에 종합 페이지 목록이 나옴. lint `--strict` 오류·경고 0)
- [x] 6-4. `wiki/overviews/hooks-and-copy.md`: 훅·카피 모음 (포맷별, 원문 인용 + 출처) (완료 2026-12-11, 57건 전부의 훅(블로그 35 · 캐러셀 14 · 릴스 8, 훅 유형과 분포), 테마별 카피 53행(향·맛, 산지·브랜드 스토리, 용도·페어링, 패키지·선물, 가격·구매, 루틴·라이프스타일), CTA 48행, 쓰지 않을 표현 12행(건강 효능·확인 필요). 인용 전부 L29 대조, 릴스 0~3초 자막과 슬라이드 1 글자는 키프레임·영상을 직접 확인. 훅 유형이 처음 7개로는 절반이 분류되지 않아 일상·경험·유행·화제·제품명 제시·할인·혜택·건강 효능을, CTA에 추천·권유를 추가(templates.md 6.2). 관찰: 산지 스토리로 여는 훅 0건(산지·가문 이야기는 항상 본문 뒤쪽), 릴스 절반은 제품명 제목으로 시작, 할인·혜택 CTA 7건은 모두 6월 1주년 할인 게시물. lint `--strict` 오류·경고 0)
- [x] 6-5. `wiki/overviews/performance.md`: 지표 스냅샷 기준 상위 게시물과 공통점 (완료 2026-12-11, 사용자 결정대로 재수집 없이 frontmatter `metrics` 스냅샷만 사용. 포맷별 상위 게시물(블로그 11건(10위 동률), 캐러셀 10건, 릴스 8건 전부)에 경과일을 함께 표시, `## 기준과 한계`에 조회수 전부 null·캐러셀 댓글 null·경과일 165~411일·좋아요 30 미만 49건·블로그 공감과 인스타 좋아요 비교 불가를 밝힘. 공통점은 "상위 N건 중 M건(나머지 K건 중 L건)" 관찰만: 블로그 상위는 첫 이미지가 배송 상자인 경우가 적고(1/11 대 9/24) 레시피 구간(7/11 대 8/24)·이미지 27장 이상(4/11 대 0/24)이 많음, 단 게시 시기(경과일)와 겹침. 캐러셀 상위 10건은 슬라이드 1 사진에 글자 없음(나머지 4건 중 2건 있음). 릴스는 뚜렷한 차이 없음. 시사점은 시도 후보로만 적음. lint `--strict` 오류·경고 0)
- [x] 6-6. (선택) 재생성 스킬 초안 `create-content`: 위키를 근거로 블로그 글, 캐러셀, 릴스 대본, 상세페이지 소재 초안 생성. 별도 설계 후 진행 (완료 2026-12-11, 사용자 결정 범위(설계 + 초안 + 샘플 1건)까지. `docs/create-content-design.md`(조회 순서, 근거 규칙: 제품 사실은 제품 허브만, 인플루언서 말은 원문 인용 + 협찬 후기 표기, 확인 필요·건강 효능·피할 표현 금지, 허브의 "회사 자료와 비교" 빈칸 채우기, 이미지 선택, 출력 위치, ig-* 넘김 규약과 대체 경로, 열린 질문 8개), `.claude/skills/create-content/`(SKILL.md, references/formats.md·banned-terms.md), `scripts/check_draft.py`(L29 인용 대조·링크를 lint_wiki에서 가져다 쓰고 D0 형식, D1·D2 금지·주의 표현, D3 쓰지 않을 표현, D4 sources.md 누락) + 테스트 12개. 샘플: `outputs/20261211-carousel-vassilakis-eg200-mg200/` "샐러드엔 EG200, 요리엔 MG200" 9장 캐러셀 + 캡션, 게시물 0건이던 코로네이키 품종·MG200 쓴맛이 덜함을 회사 자료로 채움, check_draft `--strict` 오류·경고 0. 출력은 `outputs/`에 텍스트를 추적하고 렌더 이미지 `outputs/*/render/`만 gitignore(사용자 확인 전 기본값). ig-* 스킬의 caption.py 등은 영어 정규식이라 한글 해시태그·요청 문구를 세지 못함(스킬에 수작업 확인 명시). CLAUDE.md 폴더·데이터 흐름·스킬·명령 표 갱신. 테스트 444개)

완료 기준: overviews 3개 작성, 사용자 검토 완료. 6-6은 별도 계획으로 분리 가능. → overviews 3개 작성 완료(2026-12-11), **사용자 검토 대기**.

---

## 9. 리스크와 대응

| 리스크 | 대응 |
|---|---|
| 인스타 쿠키 사용으로 계정 제한 | 요청 간격, 10건 단위 배치, 블로그 먼저 처리. 제한 징후 시 중단하고 사용자에게 보고 |
| 네이버 블로그 마크업 변경 | Playwright 폴백, fixture 테스트로 파서 회귀 감지 |
| 게시물 삭제/비공개 | 수집 우선 진행, raw를 LFS로 커밋해 보존. 이미 삭제된 건은 실패 사유로 기록 |
| 릴스 무음(음악만) | OCR·컨택트 시트로 텍스트 확보, `speech: false` 기록 |
| OCR 오인식 | ocr.json은 검색 보조용. 위키 인용은 Claude가 이미지를 직접 보고 확인 |
| 레포 용량 증가 (클립 포함) | Git LFS. 필요하면 원본 mp4 대비 클립 해상도 조정 옵션 검토 |
| 개인정보 (실명, 쿠키) | 레포 private, 쿠키 파일 미저장, `.gitignore` 등록 |

## 10. 범위 밖 (필요해지면 별도 계획)

- 정적 웹사이트/뷰어 빌드
- 댓글 수집·감성 분석
- 저장 직후 자동 lint 훅 (lint는 스킬 완료 게이트에서 실행)
- 협찬 외 일반 게시물이나 경쟁사 컨텐츠 수집
- 재생성 스킬의 본격 구현 (Phase 6-6에서 초안까지만)
