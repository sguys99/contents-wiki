# CLAUDE.md

## 목적

바나플레이스(올리브오일·발사믹 수입사) 협찬 인플루언서 게시물(네이버 블로그, 인스타 릴스/캐러셀) 원본을 `raw/`에 보존하고, `wiki/`에 게시물 단위로 정리한다. 위키는 자사 컨텐츠(블로그, 캐러셀/캡션, 릴스 대본, 상세페이지/광고 소재) 재생성 재료다.
설계 근거·진행 현황은 `docs/plan.md`. 아직 만들지 않은 스크립트·스킬은 아래에 "예정"으로 표시했다.

## 데이터 흐름

```
Notion DB(큐) / 사용자 URL
  → [ingest-post] scripts/ingest.py URL | --batch FILE (fetch_blog / fetch_insta / process_media)
  → raw/{blog|insta}/{stem}/            불변 아카이브
  → [write-wiki] new_post.py 골격 → Claude가 raw 텍스트·이미지·컨택트 시트를 읽고 작성
  → wiki/posts/{stem}.md + 인플루언서·제품 허브 갱신
  → build_index.py(index.md, 허브 auto 구역) → lint_wiki.py(완료 게이트) → Notion 상태 역기록
  → (종합) wiki/overviews/ recipes·hooks-and-copy·performance, 허브 서술 갱신
  → [create-content] index.md → overviews → 제품 허브 → 게시물 → outputs/{...}/draft.md + sources.md → check_draft.py
```

## 운영 규칙

1. **raw는 불변.** 수집된 원문·이미지·영상은 수정·요약·번역하지 않는다. 재수집은 사용자 지시가 있을 때만 (`--force`).
2. **위키는 raw에 근거한다.** 게시물·인플루언서 서술과 인용은 raw에 있어야 한다(예외: 원문 주장이 회사 자료와 어긋날 때의 "확인 필요" 메모, templates.md 1.2). 제품·회사 정보(`wiki/products/`, `wiki/company/`)는 회사 제공 자료 `references/`에 근거하고 출처 링크(`[[references/{파일}.pdf#page=N]]`)를 단다. 자료끼리 어긋나면 최신 상세페이지 > 브랜드 소개서 > 회사 공통 자료 순으로 우선하고 나머지 값은 각주로 남긴다. 웹 검색으로 빈틈을 메우지 않는다. 수집 외 목적의 WebFetch 금지 (요약기라 원문이 남지 않음).
3. **위키 먼저, 부족하면 raw 재독.** 질의 응답과 재생성은 `index.md`(grep) → `wiki/` → `raw/` 순서로 참조한다.
4. **자료가 없으면 없다고 말한다.**
5. **index.md는 스크립트로만 갱신한다.**
6. **커밋/푸시는 사용자 지시가 있을 때만.**
7. **언어**: 본문은 한글, 식별자(파일명, YAML key, slug)는 영문 소문자. 예외: 인스타 shortcode는 원형 유지 (명명 규칙 참고).
8. **레포는 private 유지** (인플루언서 실명, 로그인 쿠키 경로를 다룸).
9. **링크는 Vault 루트 기준 전체 경로 wikilink.** `[[wiki/influencers/spspxm123]]`, `[[wiki/products/trofico-4drops]]`, 이미지 임베드 `![[raw/blog/{stem}/images/007.jpg]]`. 표 안에서는 짧은 별칭을 붙인다(`[[전체/경로\|짧은 이름]]`, templates.md 0절). Markdown 링크 대신 wikilink (`.obsidian/app.json`: `newLinkFormat: absolute`, `useMarkdownLinks: false`).
10. **허브의 auto 구역은 스크립트 전용.** `<!-- auto:start -->` ~ `<!-- auto:end -->` 사이는 `build_index.py`만 갱신한다. 손으로 고치지 않는다. 구역 밖 서술은 사람/Claude가 편집한다.
11. **인용은 원문 그대로** (`> "..."`). 오탈자도 고치지 않는다. 출처 위치(문단·슬라이드 번호·영상 시각)를 함께 적는다. OCR(`ocr.json`)은 검색 보조용이므로 인용 전에 이미지를 직접 보고 확인한다.
12. **비밀정보 미저장.** 쿠키 파일·토큰을 레포에 저장하지 않는다. 인스타는 `--cookies-from-browser chrome`으로만 읽는다.

## 폴더 구조

```
contents-wiki/              # 레포 루트 = Obsidian Vault
├── CLAUDE.md
├── index.md                # 자동 생성 카탈로그 (수작업 편집 금지)
├── raw/
│   ├── blog/{stem}/        # meta.json, content.md, page-full.png, images/001.jpg…, ocr.json, video-NN/
│   ├── insta/{stem}/       # meta.json, caption.txt, images/01.jpg…, video.mp4, audio.m4a, transcript.srt,
│   │                       # scenes.json, keyframes/, clips/scene-NN.mp4, contact-sheet.jpg, ocr.json
│   └── _failed.md          # 수집 실패 기록 (URL, 사유, 다음 시도)
├── references/             # 회사 제공 자료 (브랜드 소개서 PDF, 제품·상세페이지 이미지). 로컬 전용, git 미추적
├── wiki/
│   ├── posts/{stem}.md     # 게시물 1개 = 페이지 1개
│   ├── influencers/{slug}.md
│   ├── products/{slug}.md
│   ├── overviews/          # 다수 게시물 종합 (레시피, 훅/카피 모음 등)
│   └── company/vanaplace.md  # 회사 개요·브랜드 메시지·톤앤매너 (재생성 기준점)
├── outputs/{YYYYMMDD}-{산출물}-{slug}/  # create-content 초안 (draft.md, sources.md, caption.txt). 렌더 이미지 `render/`는 git 미추적
├── scripts/                # ingest, fetch_*, process_media, new_post, build_index, lint_wiki, check_draft, wiki_common(공용 frontmatter·페이지·auto 마커), tests/
├── .claude/skills/         # ingest-post, write-wiki, create-content (+ references/)
└── docs/plan.md
```

- 릴스는 음성 없이 음악 + 화면 자막인 경우가 많다. 영상 내용은 `contact-sheet.jpg` → `ocr.json` → `keyframes/` 전부(자막 프레임 `scene-NN-t*.jpg` 포함) 순으로 파악하고, 빠진 자막이 의심되면 `video.mp4`에서 프레임을 확인한다.
- `raw/`의 jpg/png/webp/gif/mp4/m4a는 Git LFS로 추적된다 (`.gitattributes`).
- 장면 클립(`raw/**/clips/`)은 `.gitignore` 대상이다(원본 `video.mp4`에서 만든 파생 파일, 사용자 결정 2026-12-10). 다른 PC에서는 위키의 클립 링크가 깨지는 것이 정상이다. 필요하면 사용자 승인을 받아 `ingest.py --reprocess-media STEM`으로 다시 만든다.
- `references/`는 `.gitignore` 대상이다(약 600MB, IR 자료 포함). 다른 PC에서는 제품 페이지의 references 임베드가 깨지는 것이 정상이다. 새 자료를 받으면 이 폴더에 넣고 제품·회사 페이지를 갱신한다.

## 외부 참고 자료 (사용자 지정, 2026-12-09)

| 자료 | 용도 | 위키 반영 |
|---|---|---|
| https://www.aman.com/ | 회사가 좋아하는 사진·디자인 톤앤매너 | `wiki/company/vanaplace.md` 톤앤매너 > 비주얼 톤, 이미지 선별 기준(templates.md), 웹 위키 디자인 기준(plan.md Phase 7, `DESIGN.md`) |
| https://vanaplace.com/ | 자사몰. 브랜드 메시지, 판매가, 상품 번호(`shop_view/?idx=N`) | 검토만 함. references 스냅샷 저장 여부 사용자 확인 대기 |
| Google Drive 공유 드라이브 `VANAPLACE` (ID `0APYfftdsejbRUk9PVA`) | 회사 문서 저장소. 상세페이지·연출컷 원본, 시음회 회차별 자료, 인스타 시안 | 검토만 함. 필요한 파일을 references/에 내려받을지 사용자 확인 대기 |
| https://sguys99.github.io/ai-wiki/ , https://github.com/sguys99/ai-wiki | 웹 위키 페이지와 관계 그래프(`/graph/`)의 예시 (2026-12-11 지정). 설계 절차 `docs/graph-design-plan.md`, `docs/graph-spec/`, `DESIGN.md` | plan.md Phase 7 (7.0 관찰, 7.4 그래프). 절차와 기능만 참고하고 화면 모양은 바나플레이스 톤앤매너로 새로 만든다 |
| https://github.com/sguys99/olive-tasting | 시음회 시음노트 웹페이지. 제품 요약(출처 포함), 향미 태그, 문구 규칙 | 검토만 함 |

- 비용·인사 파일(수입 비용표, 근무시간 등)은 위키에 옮기지 않는다.

## 명명 규칙

- **게시물 stem**: `{YYYYMMDD}-{blog|insta}-{handle}-{postid}` (ASCII)
  - 블로그: handle = blogId, postid = logNo → `20251020-blog-spspxm123-224054896987`
  - 인스타: handle = 계정명, postid = shortcode → `20260105-insta-{계정명}-DTaI-5kkrAh`
  - shortcode는 대소문자를 구분하므로 원형 유지. 소문자화하면 다른 게시물과 충돌할 수 있다.
  - 날짜 = 게시일. 게시일을 못 얻으면 수집일을 쓰고 meta.json에 `date_source: collected` 표시.
- **인플루언서 slug**: 블로그 blogId가 있으면 그것, 없으면 인스타 계정명 (소문자, `.`·`_`·`-`는 그대로). 허브 frontmatter에 `handles`, `display_name`(Notion `이름/채널`) 기록.
  - slug는 허브를 처음 만들 때 정하고 이후 바꾸지 않는다. 같은 사람의 다른 플랫폼 핸들이 나중에 확인되면 `handles`에만 추가한다. 같은 사람인지는 Notion `이름/채널`·`번호` 짝으로 판단한다.
- **제품 slug**: 아래 제품 slug 목록.
- **URL 정규화**:
  - 쿼리 `igsh`, `utm_*`, `img_index` 제거
  - `instagram.com/reels/` → `instagram.com/reel/`
  - `blog.naver.com/{id}/{no}` → `m.blog.naver.com/PostView.naver?blogId={id}&logNo={no}`
  - 세부 규칙(`www.` 유무, 끝 슬래시, `m.blog.naver.com/{id}/{no}` 경로형)은 `scripts/ingest.py`와 그 테스트가 기준이다 (Phase 2-1, 2-2).

## 분류 체계 (`content_type`, 게시물당 1개)

| 값 | 의미 |
|---|---|
| `recipe` | 제품을 재료로 쓴 요리 레시피가 중심 |
| `review` | 사용 후기, 맛/품질 평가가 중심 |
| `promo` | 제품 소개·홍보 문구 중심 (사용 장면 적음) |
| `lifestyle` | 일상/살림 컨텐츠 속 자연스러운 노출 |
| `gift` | 선물·패키지·언박싱 중심 |
| `info` | 건강·식품 정보 전달 중심 |

- 보조 분류는 `tags`(자유 태그: 요리명, 재료, 상황 등).
- 이 표가 허용값의 기준이다. 값이 부족하면 이 표에 먼저 추가하고 `lint_wiki.py` 허용값도 함께 고친 뒤 사용한다. 표에 없는 값을 바로 쓰지 않는다.

## 제품 slug 목록

상세(규격, 정가, 별칭, 셀링포인트)는 `wiki/products/{slug}.md`.

- `trofico-4drops`: Trofico (4Drops) / 4DROPS 100ml·500ml
- `vassilakis-eg200`: Vassilakis / EG200
- `vassilakis-mg200`: Vassilakis / MG200
- `castelli-iotti-dark`: Castelli IOTTI / Dark(C)
- `castelli-iotti-white`: Castelli IOTTI / White(C)
- `valeri-dark`: Valeri / Dark(V)
- `valeri-dark-tube`: Valeri / Dark(V)-Tube

## 스키마·템플릿 참조

- 프론트매터 스키마(게시물/인플루언서/제품): `.claude/skills/write-wiki/references/schema.md`
- 게시물 본문 골격, 허브 골격, 재활용 포인트 표: `.claude/skills/write-wiki/references/templates.md`

## 스킬 (`.claude/skills/`)

| 스킬 | 역할 | 트리거 예시 | 상태 |
|---|---|---|---|
| `ingest-post` | URL 또는 Notion 큐를 받아 `ingest.py`로 `raw/{platform}/{stem}/` 생성, 수집 결과 점검 후 write-wiki로 연결 | "이 링크 ingest 해줘 https://blog.naver.com/xxx/123", "Notion에서 미수집 건 10개 처리해줘" | 작성됨 (3-1) |
| `write-wiki` | raw를 읽고 `wiki/posts/{stem}.md` 작성, 허브 갱신, index 재생성, lint 통과 확인, Notion 상태 기록 | "이 stem 위키 써줘", "수집된 것 위키로 정리해줘" | 작성됨 (3-2) |
| `create-content` | 위키·회사 자료 근거로 자사 컨텐츠 초안(블로그, 캐러셀·캡션, 릴스 대본, 상세페이지, 광고 소재)을 `outputs/`에 만들고 `check_draft.py`로 점검. 인스타 형식은 전역 스킬 ig-carousel·ig-caption·ig-reel에 넘기고 없으면 직접 씀. 설계 `docs/create-content-design.md` | "EG200 캐러셀 만들어줘", "4DROPS 상세페이지 문구 써줘" | 초안 (6-6, 사용자 검토 대기) |

## Notion

- DB: `인플루언서 협찬 게시물` (inline DB)
- 위치: `Vanaplace / 마케팅/ 디자인 / 마케팅 / 인플루언서 협찬 현황`
- data source: `collection://4316150b-f13c-8182-8ffe-000ba60b8a38`
- 역할: 수집 큐(읽기) + 처리 상태 역기록(쓰기). 접근은 Notion MCP.
- 절차: 큐 조회·JSONL 변환은 ingest-post 스킬 7절, 상태 역기록은 write-wiki 스킬 8절. 큐 파일은 `.queue/`(gitignore). `수집 상태`로 미수집 행을 거를 수 있지만 최종 판정 기준은 `ingest.py --check`다.
- 기존 속성: `이름/채널`(title), `번호`, `링크`, `게시물 유형`(블로그/인스타), `경로`(네이버 카페/김형록 지인/쇼핑커넥트), `협찬 수량`, `협찬 제품 태그`(트로피코/EG200/MG200)
- 상태 속성: `수집 상태`(select: 미수집/수집완료/위키완료/실패), `위키 stem`(text), `게시일`(date), `실패 사유`(text). Notion에는 이 네 속성만 쓴다. 다른 속성·본문은 고치지 않고 DB 스키마도 바꾸지 않는다.
- 같은 `번호`에 같은 인플루언서의 블로그 + 인스타가 짝지어 있는 경우가 많고, 같은 인플루언서가 여러 번호에 등장한다.

| 협찬 제품 태그 | 제품 slug |
|---|---|
| 트로피코 | `trofico-4drops` (용량은 게시물 본문에서 확인되면 위키에 기록) |
| EG200 | `vassilakis-eg200` |
| MG200 | `vassilakis-mg200` |

## 인스타 수집 시 주의

- 건당 3~8초 랜덤 대기, 일괄 처리는 10건 단위로 끊는다.
- 계정 제한 징후(로그인 요구, 연속 실패)가 보이면 중단하고 사용자에게 보고한다.
- 쿠키는 Chrome Default 프로필(sguys99@gmail.com)에서 읽는다. 프로필이 여러 개면 도구가 최근에 쓴 프로필을 고르므로 `fetch_insta.CHROME_PROFILE`로 Default에 고정했다. `fetch_insta.check_session()`이 sessionid가 없으면 요청 전에 중단한다. 로그인 직후에는 Chrome이 쿠키를 디스크에 쓸 때까지(종료하거나 잠시 대기) 세션이 안 보일 수 있다.
- `InstaBlocked` 실패(`_failed.md` "계정 제한 의심")가 나오면 일괄 처리를 멈춘다.
- `ingest.py --batch`는 `InstaBlocked` 또는 인스타 3건 연속 실패에서 스스로 멈춘다(종료 코드 3). 재실행 전 사용자에게 보고하고 확인받는다.

## 주요 명령

| 명령 | 용도 | 상태 |
|---|---|---|
| `uv sync` | 의존성 설치 | 사용 가능 |
| `uv run pytest` | 단위 테스트 (`scripts/tests`) | 사용 가능 |
| `uv run python scripts/ingest.py <url>` | 단건 수집 (`--force`, `--notion-meta`, `--skip-media`). 종료 코드 0 수집·skip / 1 실패 | 사용 가능 |
| `uv run python scripts/ingest.py --batch <FILE> [--limit N]` | 일괄 수집 (JSONL 줄마다 `{"url", "notion_meta"}`, 새 시도 10건 단위). 종료 코드 0 성공 / 1 실패 있음 / 3 계정 제한 의심 중단 | 사용 가능 |
| `uv run python scripts/ingest.py --check URL... \| --check --batch FILE [--json]` | 수집 상태 확인 (위키완료/수집완료/실패/미수집 = Notion `수집 상태` 값, + URL 오류). 네트워크·쓰기 없음 | 사용 가능 |
| `uv run python scripts/ingest.py --reprocess-media STEM` | 수집된 게시물의 키프레임·클립·OCR을 저장된 영상으로 다시 만든다(원본·캡션 그대로, 네트워크 없음). 사용자 승인이 있을 때만 | 사용 가능 |
| `uv run python scripts/process_media.py <dir>` | 폴더 단위 미디어 재처리 확인용 (`--no-whisper`, `--no-ocr`). raw 폴더에 직접 돌리지 않는다(meta.json 미갱신) | 사용 가능 |
| `uv run python scripts/new_post.py <stem>` | 게시물 위키 골격 생성(meta.json 값 채움) + 인플루언서 허브 연결·생성 (`--influencer SLUG`, `--force`) | 사용 가능 |
| `uv run python scripts/build_index.py` | `index.md`와 허브 auto 구역 재생성 (`--check`: 쓰지 않고 최신 여부만 확인, 최신 아니면 종료 코드 1) | 사용 가능 |
| `uv run python scripts/lint_wiki.py` | 위키 완료 게이트 (schema.md 5절 L1~L29, 오류 있으면 종료 코드 1, `--strict`는 경고도 실패) | 사용 가능 |
| `uv run python scripts/check_draft.py outputs/{폴더}` | create-content 초안 점검 (게시물 인용 원문 대조 L29, 링크, 금지·주의 표현 D1·D2, 쓰지 않을 표현 D3, sources.md 누락 D4. `--strict`는 경고도 실패) | 사용 가능 |

## 작업 진행 기록

`docs/plan.md` 8절 작업 항목을 끝내면 체크박스를 `[x]`로 바꾸고 필요하면 `(완료 YYYY-MM-DD, 메모)`를 붙인다.
