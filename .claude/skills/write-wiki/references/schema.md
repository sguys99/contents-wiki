# 위키 frontmatter 스키마

`wiki/` 아래 모든 페이지의 YAML frontmatter 규칙. 위키를 쓰는 Claude와 `scripts/lint_wiki.py`·`build_index.py`(Phase 3)의 기준 문서다.
본문 섹션 골격, auto 구역 표 형식, 재활용 포인트 표는 [templates.md](templates.md)를 따른다. 이 문서는 frontmatter와 lint 검사 목록(5절, 본문 검사 L22~L24·L27~L29 포함)을 다룬다.

허용값은 여기서 다시 정의하지 않는다. `content_type`은 `CLAUDE.md` "분류 체계" 표, 제품 slug는 `wiki/products/*.md` 파일명 목록(= `CLAUDE.md` "제품 slug 목록")이 기준이다.

## 1. 공통 규칙

1. **`type` 키**: 모든 페이지에 있다. 값은 `post` | `influencer` | `product` | `overview` | `company`이고, 폴더와 짝이 맞아야 한다 (`wiki/posts/` → `post`, `wiki/influencers/` → `influencer`, `wiki/products/` → `product`, `wiki/overviews/` → `overview`, `wiki/company/` → `company`). lint는 이 값으로 페이지 종류를 판별한다.
2. **키 존재**: 아래 표의 키는 값이 없어도 항상 쓴다. 모르는 값은 키를 빼지 않고 `null`로 쓴다 (빈 값 `key:`나 `~` 대신 `null`).
3. **`필수` 열**: 키가 있어야 하는지가 아니라 null이 아닌 값이 필요한지를 뜻한다. `Y` = null 불가, `N` = null 허용, `조건` = 3절 조건부 규칙에 따름.
4. **정의되지 않은 키 금지**: 표에 없는 키는 lint 오류다. 새 키가 필요하면 이 문서를 먼저 고치고 lint도 함께 고친다.
5. **날짜**: `YYYY-MM-DD`, 따옴표 없이 쓴다 (`2025-10-20`). 한국 시간(Asia/Seoul) 기준 날짜다. PyYAML은 따옴표 없는 날짜를 `datetime.date`로 읽으므로 lint는 `str(value)`가 `^\d{4}-\d{2}-\d{2}$`에 맞는지로 검사한다.
6. **리스트**: 값이 없으면 `[]`. 리스트 키에 `null`을 쓰지 않는다.
7. **wikilink (frontmatter)**: Vault 루트 기준 전체 경로. `[[wiki/influencers/{slug}]]`, `[[wiki/products/{slug}]]`, `[[wiki/posts/{stem}]]`. 확장자(`.md`)와 별칭(`|`)은 붙이지 않는다. 본문 표 안의 별칭은 templates.md 0절.
8. **YAML 따옴표 주의**
   - wikilink 값은 반드시 큰따옴표로 감싼다: `influencer: "[[wiki/influencers/spspxm123]]"`. 따옴표가 없으면 `[[...]]`가 중첩 리스트로 파싱된다.
   - Claude가 쓰는 자유 텍스트(`title`, `short_title`, `dish`, `display_name`, `brand`, `name`)는 항상 큰따옴표로 감싼다. `:`·`#`·`[`로 시작하는 문자열이 섞여도 깨지지 않게 하기 위해서다. 값 안의 큰따옴표는 `\"`로 쓴다.
   - stem, slug, URL, 경로는 따옴표 없이 쓴다. 인스타 shortcode의 대소문자와 `-`·`_`는 원형 그대로 둔다.
   - `tags`는 `#` 없이 쓰고 공백을 넣지 않는다 (Obsidian 태그 규칙). 여러 단어는 붙여 쓴다: `토마토샐러드`.

## 2. 페이지 종류별 스키마

### 2.1 게시물 (`wiki/posts/{stem}.md`, `type: post`)

출처 열: `meta` = `raw/{platform}/{stem}/meta.json`, `Notion` = Notion 행 값(ingest `--notion-meta`로 meta.json에 저장된 것), `판단` = Claude가 raw를 읽고 정함.

| 키 | 타입 | 필수 | 허용값·형식 | 출처 | 설명 |
|---|---|---|---|---|---|
| `type` | str | Y | `post` | 고정 | 페이지 종류 |
| `title` | str | N | 큰따옴표 문자열 | meta | 블로그: 원문 제목. 인스타: 캡션 첫 줄. 캡션이 비면 null |
| `short_title` | str | Y | 큰따옴표 문자열, 24자 이하(권장 8~18자) | 판단 | 목록 카드·그래프 노드·보드 칸에 쓰는 짧은 이름. 게시물이 무엇을 다루는지(요리, 쓰는 장면, 관점)와 구분에 도움이 되면 제품명. 인플루언서 이름·계정, 날짜, 이모지, 따옴표, 느낌표·물음표는 넣지 않는다. 회사 피할 표현(건강 효능 문구, `wiki/company/vanaplace.md` 톤앤매너)은 원문에 있어도 쓰지 않고 음식·용도로 쓴다. 같은 인플루언서의 다른 게시물과 겹치지 않게 하고, 내용이 같을 때만 포맷(`릴스`, `캐러셀`)을 붙인다. `dish`가 있으면 같거나 다듬은 값 (L30) |
| `stem` | str | Y | 4절 stem 정규식 | meta | 파일명(`.md` 제외)과 같아야 함 |
| `platform` | str | Y | `blog` \| `insta` | meta | stem의 플랫폼 부분과 같음 |
| `format` | str | Y | `blog-post` \| `carousel` \| `reel` \| `single-image` | meta | ingest 판별값. 영상 슬라이드가 섞인 캐러셀도 `carousel`, `/p/` 단일 영상 게시물은 `reel` |
| `url` | str | Y | 정규화 URL | meta | meta.json의 정규화 URL을 그대로. 정규화 세부는 `scripts/ingest.py` 테스트가 기준 |
| `published_at` | date | Y | `YYYY-MM-DD` | meta | 게시일. 못 얻었으면 수집일 (3절 C4) |
| `collected_at` | date | Y | `YYYY-MM-DD` | meta | 수집 일시의 날짜 부분 |
| `date_source` | str | Y | `published` \| `collected` | meta | `published_at`이 실제 게시일인지 수집일 대체인지 |
| `influencer` | str | Y | `"[[wiki/influencers/{slug}]]"` | 판단 | 인플루언서 허브 링크. 허브가 실재해야 함 |
| `products` | list[str] | Y | 제품 slug 리스트, 없으면 `[]` | 판단 (Notion 태그 참고) | wikilink 아님. raw에서 확인된 제품만 |
| `content_type` | str | Y | `CLAUDE.md` 분류표 값 1개 | 판단 | 게시물 중심 성격 |
| `tags` | list[str] | Y | 자유 태그, 없으면 `[]` | 판단 | 요리명, 재료, 상황 등 보조 분류 |
| `dish` | str | 조건 | 큰따옴표 문자열 | 판단 | 대표 요리명. `recipe`이거나 `## 레시피` 섹션이 있으면 값, 그 외 null (C1) |
| `campaign_no` | int | N | 양의 정수 | Notion `번호` | Notion 행 없으면 null |
| `route` | str | N | Notion 값 그대로 (`네이버 카페` 등) | Notion `경로` | Notion 행 없으면 null |
| `sponsored_qty` | int | N | 양의 정수 | Notion `협찬 수량` | Notion 행 없거나 숫자가 아니면 null |
| `notion_url` | str | N | Notion 페이지 URL | Notion 행 URL | Notion 행 없이 URL로만 수집했으면 null |
| `disclosure` | bool | N | `true` \| `false` \| `null` | 판단 (meta `disclosure_hint` 참고) | 협찬/광고 표기 여부. 판단 불가면 null |
| `metrics` | map | Y | `{likes, comments, views}`, 각 int 또는 null | meta | `collected_at` 시점 스냅샷. 세 키는 항상 있음 |
| `raw` | str | Y | `raw/{platform}/{stem}/` (끝 슬래시 포함) | 계산 | 실재해야 함 |

블로그 예시 (plan 5.5 예시에 `type`, `date_source`, 정규화 URL 반영):

```yaml
---
type: post
title: "올리브오일 한 스푼으로 완성하는 토마토 샐러드"
short_title: "토마토 샐러드"
stem: 20251020-blog-spspxm123-224054896987
platform: blog
format: blog-post
url: https://m.blog.naver.com/PostView.naver?blogId=spspxm123&logNo=224054896987
published_at: 2025-10-20
collected_at: 2026-12-10
date_source: published
influencer: "[[wiki/influencers/spspxm123]]"
products: [trofico-4drops]
content_type: recipe
tags: [샐러드, 드레싱, 토마토]
dish: "올리브오일 토마토 샐러드"
campaign_no: 1
route: 네이버 카페
sponsored_qty: 2
notion_url: https://app.notion.com/p/0123456789abcdef0123456789abcdef
disclosure: true
metrics: {likes: 120, comments: 15, views: null}
raw: raw/blog/20251020-blog-spspxm123-224054896987/
---
```

인스타 릴스 예시 (같은 인플루언서의 인스타 계정 `samplecook`. 허브 slug는 먼저 만든 블로그 기준 `spspxm123`이고 인스타 계정은 허브 `handles.insta`에 있다):

```yaml
---
type: post
title: "EG200 하나로 끝나는 아침 루틴"
short_title: "EG200 아침 한 스푼"
stem: 20260105-insta-samplecook-C0aBcDeFgHi
platform: insta
format: reel
url: https://www.instagram.com/reel/C0aBcDeFgHi/
published_at: 2026-01-05
collected_at: 2026-12-11
date_source: published
influencer: "[[wiki/influencers/spspxm123]]"
products: [vassilakis-eg200]
content_type: review
tags: [아침루틴, 올리브오일샷]
dish: null
campaign_no: 1
route: 네이버 카페
sponsored_qty: 2
notion_url: https://app.notion.com/p/fedcba9876543210fedcba9876543210
disclosure: true
metrics: {likes: 842, comments: 37, views: 15230}
raw: raw/insta/20260105-insta-samplecook-C0aBcDeFgHi/
---
```

### 2.2 인플루언서 허브 (`wiki/influencers/{slug}.md`, `type: influencer`)

사람이 관리하는 정체성 정보만 둔다. 참여 캠페인 번호·경로·게시물 목록은 frontmatter에 두지 않는다. `build_index.py`가 posts에서 계산해 auto 구역에 쓴다 (형식은 templates.md).

| 키 | 타입 | 필수 | 허용값·형식 | 출처 | 설명 |
|---|---|---|---|---|---|
| `type` | str | Y | `influencer` | 고정 | 페이지 종류 |
| `slug` | str | Y | 소문자 ASCII, `.`·`_`·`-` 허용 (블로그 blogId에 `-`가 있음) | 판단 (명명 규칙) | 파일명과 같음. 처음 정한 뒤 바꾸지 않음 |
| `display_name` | str | N | 큰따옴표 문자열 | Notion `이름/채널` | Notion 행이 없으면 null |
| `handles` | map | Y | `{blog: <blogId 또는 null>, insta: <계정명 또는 null>}` | meta (stem의 handle) | 두 키는 항상 있음. 최소 하나는 null이 아님 |

```yaml
---
type: influencer
slug: spspxm123
display_name: "예시 요리 채널"
handles: {blog: spspxm123, insta: samplecook}
---
```

### 2.3 제품 허브 (`wiki/products/{slug}.md`, `type: product`)

값의 초기 출처는 정리 전 `docs/plan.md` 4절 표(커밋 `b1d5453`)다. 1-4에서 사용자 확인 후 이 페이지들이 기준이 된다.

| 키 | 타입 | 필수 | 허용값·형식 | 출처 | 설명 |
|---|---|---|---|---|---|
| `type` | str | Y | `product` | 고정 | 페이지 종류 |
| `slug` | str | Y | `CLAUDE.md` 제품 slug 목록 중 하나 | plan 4절 | 파일명과 같음 |
| `brand` | str | Y | 큰따옴표 문자열 | plan 4절 | 브랜드 표기 |
| `name` | str | Y | 큰따옴표 문자열 | plan 4절 | 제품명 (규격 제외) |
| `category` | str | Y | `엑스트라버진 올리브오일` \| `발사믹 식초` | 사용자 확인 | 제품 분류 |
| `sizes` | list[str] | Y | 규격 문자열 리스트, 1개 이상 (`"100ml"`) | plan 4절 | 판매 규격 |
| `prices` | map | Y | `{규격: 정가}`, 키 집합 = `sizes`, 값 int(원) 또는 null | plan 4절 | 규격별 정가 |
| `aliases` | list[str] | Y | 1개 이상 | plan 4절 + 사용자 확인 | 본문 표기를 slug로 정규화할 때 쓰는 별칭 (영문·한글·하이픈 변형). Obsidian 별칭 검색에도 쓰임. **제품 간 중복 금지**: 브랜드명만으로 된 표기(`Castelli IOTTI`, `Vassilakis Estate` 등)는 여러 제품에 걸치므로 넣지 않는다(브랜드 제품이 1개뿐인 Trofico는 예외). 게시물에 브랜드명만 나오면 병·라벨 이미지로 판단한다 |
| `notion_tag` | str | N | `트로피코` \| `EG200` \| `MG200` | Notion `협찬 제품 태그` | 대응 태그가 없으면 null |

```yaml
---
type: product
slug: trofico-4drops
brand: "Trofico (4Drops)"
name: "4DROPS"
category: 엑스트라버진 올리브오일
sizes: ["100ml", "500ml"]
prices: {100ml: 24500, 500ml: 87500}
aliases: [트로피코, 포드롭스, 4Drops, Trofico, 4DROPS]
notion_tag: 트로피코
---
```

### 2.4 종합 페이지 (`wiki/overviews/{name}.md`, `type: overview`)

여러 게시물을 한 주제(레시피, 훅·카피, 성과 등)로 묶은 페이지. 본문 골격과 작성 기준은 templates.md 6절.

| 키 | 타입 | 필수 | 허용값·형식 | 출처 | 설명 |
|---|---|---|---|---|---|
| `type` | str | Y | `overview` | 고정 | 페이지 종류 |
| `title` | str | Y | 큰따옴표 문자열 | 판단 | 페이지 제목 |
| `updated_at` | date | Y | `YYYY-MM-DD` | 판단 | 마지막으로 내용을 고친 날 (새 게시물 반영 포함) |
| `sources` | list[str] | Y | 게시물 stem 리스트, 1개 이상 | 판단 | 본문이 링크·인용한 게시물 stem 전부(중복 없이). wikilink 아님 |

```yaml
---
type: overview
title: "레시피 모음"
updated_at: 2026-12-20
sources: [20251020-blog-spspxm123-224054896987, 20260105-insta-samplecook-C0aBcDeFgHi]
---
```

### 2.5 회사 페이지 (`wiki/company/{slug}.md`, `type: company`)

현재 `vanaplace.md` 1개. 근거는 `references/`의 회사 공통 자료.

| 키 | 타입 | 필수 | 허용값·형식 | 출처 | 설명 |
|---|---|---|---|---|---|
| `type` | str | Y | `company` | 고정 | 페이지 종류 |
| `slug` | str | Y | 소문자 ASCII | 고정 | 파일명과 같음 |
| `name` | str | Y | 큰따옴표 문자열 | references | 회사명 표기 (예: `"VANAPLACE (바나플레이스)"`) |
| `updated_at` | date | Y | `YYYY-MM-DD` | 판단 | 마지막으로 내용을 고친 날 |
| `sources` | list[str] | Y | `references/` 기준 파일 경로 리스트, 1개 이상 | 판단 | 근거 자료. wikilink 아님 |

```yaml
---
type: company
slug: vanaplace
name: "VANAPLACE (바나플레이스)"
updated_at: 2026-12-09
sources: ["references/VANAPLACE Introduction.pdf", "references/바나플레이스 시음회 설명자료.pdf"]
---
```

## 3. 조건부 규칙 (게시물)

| ID | 조건 | 규칙 |
|---|---|---|
| C1 | 항상 | `content_type == recipe`이면 `dish` 필수. 그 외 유형은 본문에 `## 레시피` 섹션이 있을 때만 `dish` 필수, 없으면 `dish: null` (`## 먹는 법`만 있으면 null) |
| C2 | `platform == blog` | `format == blog-post` |
| C3 | `platform == insta` | `format` ∈ {`carousel`, `reel`, `single-image`} |
| C4 | `date_source == collected` | `published_at == collected_at` |
| C5 | 항상 | `stem`의 날짜 8자리 == `published_at`에서 `-`를 뺀 값 |
| C6 | 항상 | `stem`의 플랫폼 부분 == `platform`, `raw == "raw/{platform}/{stem}/"` |
| C7 | 항상 | `influencer` 허브의 `handles[platform]` == `stem`의 handle |
| C8 | `notion_url == null` | `campaign_no`, `route`, `sponsored_qty`도 모두 null |

## 4. 값 출처 매핑

meta.json의 정확한 키 이름은 Phase 2-1 `ingest.py`가 정하되, 아래 값은 frontmatter와 같은 키 이름(`url`, `platform`, `format`, `published_at`, `collected_at`, `date_source`, `title`, `metrics`)을 쓴다. 아래는 어떤 값이 어느 frontmatter 키로 가는지를 정한다.

| 원천 | 값 | frontmatter 키 |
|---|---|---|
| meta.json | 정규화 URL | `url` |
| meta.json | 플랫폼, 포맷 판별값 | `platform`, `format` |
| meta.json | 게시일 (없으면 수집일), `date_source` | `published_at`, `date_source` |
| meta.json | 수집 일시 | `collected_at` (날짜 부분) |
| meta.json | 블로그 제목 / 인스타 캡션 첫 줄 | `title` |
| meta.json | 좋아요(블로그 공감)·댓글·조회수 | `metrics.likes`, `metrics.comments`, `metrics.views` |
| meta.json | `disclosure_hint` (2-12): `[{keyword, source}]`, source는 `title`·`caption`·`text`·`ocr:{이미지 경로}`·`transcript:{영상 폴더}` | `disclosure` 판단의 참고값 (그대로 옮기지 않음, source 위치를 직접 확인) |
| meta.json | blogId / 인스타 계정명 | stem의 handle, 허브 `handles.blog` / `handles.insta` |
| Notion | `이름/채널` | 허브 `display_name`. 같은 사람 판정(`번호`와 짝)에도 씀 |
| Notion | `번호` | `campaign_no` |
| Notion | `링크` | 정규화 후 `url`, stem |
| Notion | `게시물 유형` (블로그/인스타) | `platform` 교차 확인용 (블로그 → `blog`, 인스타 → `insta`) |
| Notion | `경로` | `route` (값 그대로) |
| Notion | `협찬 수량` | `sponsored_qty` |
| Notion | `협찬 제품 태그` | `products` 초기 후보, 제품 허브 `notion_tag` |
| Notion | 행 페이지 URL | `notion_url` |

`협찬 제품 태그` → 제품 slug:

| 태그 | slug |
|---|---|
| 트로피코 | `trofico-4drops` |
| EG200 | `vassilakis-eg200` |
| MG200 | `vassilakis-mg200` |

`products`의 최종값은 raw에서 확인한 제품이다. Notion 태그 제품이 raw에서 확인되지 않거나 태그에 없는 제품이 나오면 raw를 따르고, 차이는 본문에 적는다.

## 5. lint 검사 항목

stem 정규식 (블로그 blogId에는 `-`가 들어갈 수 있으나 logNo는 숫자, 인스타 계정명에는 `-`가 없다):

- 블로그: `^(\d{8})-blog-([a-z0-9_-]+)-(\d+)$`
- 인스타: `^(\d{8})-insta-([a-z0-9._]+)-([A-Za-z0-9_-]+)$`

수준은 별도 표시가 없으면 오류(완료 게이트 실패), `경고`는 출력만 한다 (`--strict`면 경고도 실패).

실행: `uv run python scripts/lint_wiki.py [--strict] [--root DIR]`. 발견마다 한 줄 `ERROR L7 wiki/posts/x.md: 메시지` / `WARN L12 ...: 메시지`(경로 → ID 순), 끝에 `오류 N · 경고 M`. 오류가 있으면(`--strict`면 경고도) 종료 코드 1. 코드에서는 `lint_wiki.lint(root)`가 `Finding(level, rule, path, message)` 목록을 돌려준다. L11은 메시지가 `C1: ...`처럼 조건부 규칙 ID로 시작한다.

본문 링크 공통 (L4, L5, L24): 임베드 `![[...]]`와 링크 `[[...]]`를 모두 검사한다. 별칭(`|`, 표 안 `\|` 포함)과 `#` 뒤(`#page=N`, `#헤딩`)는 떼고 경로를 본다. 펜스 코드 블록과 인라인 코드 안의 링크는 검사하지 않는다. 검사 대상은 `wiki/` 페이지 본문이다(`index.md`는 L19가 본다).

| ID | 대상 | 검사 |
|---|---|---|
| L1 | 전체 페이지 | frontmatter가 YAML로 파싱되고 `type`이 5값 중 하나이며 폴더와 짝이 맞음. `wiki/` 아래 다른 위치의 `.md`(`wiki/x.md`, `wiki/posts/sub/x.md`, 모르는 폴더)와 `.md`가 아닌 파일도 오류 (숨김 파일·폴더는 제외). 따옴표 없는 없는 날짜(`2026-02-30`)는 PyYAML이 읽지 못하므로 여기서 걸림 |
| L2 | 전체 페이지 | 종류별 표의 키가 전부 있고, 표에 없는 키가 없음 |
| L3 | 전체 페이지 | `필수 = Y` 키가 null이 아님. 타입·형식(날짜, 리스트, map 하위 키)이 맞음. bool은 int로 치지 않음. 리스트 중복 항목, `tags`의 `#`·공백도 오류. null 허용 키를 `key:`(빈 값)나 `~`로 쓰면 경고 (1절 2) |
| L4 | 전체 페이지 | 본문의 `[[wiki/...]]` 링크 대상 `.md`가 실재 |
| L5 | 전체 페이지 | 본문의 임베드·링크 `[[raw/...]]`, `[[references/...]]` 대상 파일이 실재 (`#page=N` 등 `#` 뒤는 떼고 검사). 폴더를 가리키면 오류. `references/`는 로컬 전용이라 폴더가 없으면 경고로 낮춤 (페이지당 한 줄, 확인 못 한 링크 수). 장면 클립 `raw/**/clips/`도 gitignore 파생본이라 그 `clips/` 폴더가 없으면 같은 방식의 경고(폴더가 있는데 파일이 없으면 오류) |
| L6 | 게시물 | `stem`이 파일명과 같고 위 정규식에 맞음 |
| L7 | 게시물 | `content_type`이 `CLAUDE.md` 분류표 값 |
| L8 | 게시물 | `products`의 각 값에 대해 `wiki/products/{slug}.md`가 실재 |
| L9 | 게시물 | `raw` 디렉터리가 실재하고 `meta.json`이 있음 |
| L10 | 게시물 | `influencer`가 따옴표 wikilink 형식(파싱 결과가 문자열)이고 대상 허브가 실재 |
| L11 | 게시물 | 조건부 규칙 C1~C8 |
| L12 | 게시물 | (경고) `products`가 meta.json Notion 태그의 slug 매핑 결과와 다름 |
| L13 | 인플루언서 | `slug`가 파일명과 같고 `handles.blog` 또는 `handles.insta` 중 하나와 같음 |
| L14 | 인플루언서 | `handles`에 `blog`·`insta` 키가 모두 있고 최소 하나는 null이 아님 |
| L15 | 제품 | `slug`가 파일명과 같고 `CLAUDE.md` 제품 slug 목록에 있음 |
| L16 | 제품 | `category`가 2값 중 하나, `prices` 키 집합 == `sizes` |
| L16a | 제품 | `aliases` 값이 제품 사이에서 겹치지 않음 (대소문자·공백 무시) |
| L17 | 제품 | `notion_tag`가 null이 아니면 4절 태그 → slug 표에서 자기 slug와 짝 |
| L18 | 종합 | `sources`의 각 stem에 대해 `wiki/posts/{stem}.md`가 실재. 본문(코드 제외)이 링크한 `[[wiki/posts/{stem}]]`이 모두 `sources`에 있음(없으면 오류). 본문에서 링크하지 않는 `sources` stem은 경고 |
| L19 | 위키 전체 | `index.md`와 허브 auto 구역이 최신: `build_index.py`를 메모리에서 실행한 결과와 현재 파일이 같음. 최신이 아닌 파일마다 오류 1개. `build_index.py`의 렌더 경고 중 다른 항목이 이미 잡는 것(파싱 안 되는 게시물 = L1, 마커 문제 허브 = L20)을 뺀 나머지(미작성 raw의 meta.json 오류 등)는 경고 |
| L20 | 허브 | auto 구역 마커가 정확히 1쌍 (마커 형식은 templates.md). 구역 뒤에 각주 정의(`[^n]: ...`, 들여쓴 이어지는 줄) 아닌 줄이 있으면 경고 |
| L21 | 회사 | `slug`가 파일명과 같고 `sources`의 각 경로가 `references/`로 시작하며 실재 (`references/` 없으면 경고) |
| L22 | 게시물 | 본문에 필수 섹션 `## 요약`, `## 구성 분석`, `## 재활용 포인트`, `## 대표 이미지`가 있고 비어 있지 않음 (templates.md 1.1). `content_type: recipe`이면 `## 레시피`, `products`가 `[]`가 아니면 `## 제품 언급과 셀링포인트`도 필수. 게시물에 auto 마커가 없음. "비어 있음" = 빈 줄, 표 머리행·구분선, 빈 목록 항목(`1.`), `- 라벨:` 자리표시, `(포맷별 흐름 표)`, 하위 헤딩 외에 내용이 없음 |
| L23 | 게시물 | (경고) 본문 품질: 재활용 포인트 표 데이터 행 3개 미만, 대표 이미지 임베드가 3~6장 밖(`single-image`는 1장이 아님), 대표 이미지에 영상·음성 임베드(릴스는 keyframes·cover에서 고름), 필수가 아닌 `## ` 섹션이 비었거나 "없음"만 있음(templates.md 0절), 골격 자리표시 `(포맷별 흐름 표)`, 빈 목록 항목, 뒤가 빈 `- 훅:` 같은 항목(하위 목록이나 데이터 행 있는 표가 바로 뒤따르면 정상), 데이터 행 없는 표, frontmatter에 남은 `#` 주석(new_post.py 골격) |
| L24 | 전체 페이지 | 본문 wikilink 대상이 `wiki/`·`raw/`·`references/`로 시작하는 Vault 루트 기준 전체 경로 (CLAUDE.md 운영 규칙 9). `[[wiki/...md]]`처럼 확장자를 붙이거나 같은 페이지 헤딩 링크 `[[#...]]`, 내부 파일로 가는 Markdown 링크 `[..](path)`도 오류(`http(s)`·`mailto`는 허용). 표 줄 안의 이스케이프하지 않은 `|`는 오류, 별칭 없는 링크는 경고(페이지당 한 줄, 임베드 제외) (templates.md 0절) |
| L25 | 설정 | `CLAUDE.md` "분류 체계" 표 값 집합 == `wiki_common.CONTENT_TYPES`, "제품 slug 목록" 집합 == `wiki/products/*.md` 파일명 집합. 표·목록을 고칠 때 코드·허브를 함께 고치게 한다. 섹션이나 값 줄을 못 찾아도 오류 (표 행은 첫 칸이 `` `값` ``, 목록은 `` - `slug`: ``) |
| L26 | 게시물 | frontmatter의 기계적 값이 raw meta.json과 같음 (`new_post.mechanical_values()`로 대조, L9 통과 시). `stem`·`platform`·`format`·`url`·`published_at`·`date_source`가 다르면 오류, `title`·`collected_at`·`metrics`·`campaign_no`·`route`·`sponsored_qty`·`notion_url`이 다르면 경고(사용자 승인 `--force` 재수집 뒤 갱신 누락이나 손 편집을 잡는다) |
| L27 | 게시물 | 인용 대조 (L9 통과 시). 블록 인용 `> "원문" (위치)`와 재활용 포인트 카피 행 중 위치가 `본문 N문단`·`캡션 N줄`(`N~M`, `캡션 N줄 M문장` 포함)인 것이 raw의 content.md·caption.txt 그 위치에 글자 그대로 있음(조각은 부분 문자열, 여러 줄은 줄바꿈까지). 글자·위치가 다르거나, 범위가 실제보다 넓거나, 위치 형식이 틀리면 오류. 블록 인용에 큰따옴표나 위치가 없거나 카피 행에 큰따옴표가 없으면 경고. 이미지·슬라이드·장면·시각 위치는 보지 않는다 |
| L28 | 게시물 | (경고) `## 해시태그`가 원문 해시태그(content.md·caption.txt의 `#단어` 순서·중복 그대로, 이어서 원문에 없는 meta `hashtags`)와 다름 |
| L29 | 허브·종합 | 인용 대조 (인플루언서·제품 허브, 종합 페이지). `"원문" (위치, [[wiki/posts/{stem}]])` 꼴(링크 별칭 허용, 표 안은 `\|`)의 블록 인용·문장 속 인용·표 칸과, 머리행에 `원문`(또는 `카피`)·`게시물` 열이 있는 표의 행(위치는 `위치` 열, 없으면 원문 칸의 `"원문" (위치)`)을 그 게시물의 raw(게시물 frontmatter `raw`)와 L27 방식으로 대조. 글자·위치가 다르거나 범위가 넓거나 위치 형식이 틀리거나, 링크한 게시물 페이지나 raw 폴더가 없으면 오류. 위치가 `본문`·`캡션`인데 게시물 링크가 없는 블록 인용·표 행, 큰따옴표 없는 표 원문 칸은 경고. 위치가 없거나 이미지·슬라이드·장면·시각인 인용, `[[references/...]]`를 출처로 단 인용(제품 허브 핵심 카피), 게시물 링크 없는 문장 속 인용, auto 구역·코드는 보지 않는다 |
| L30 | 게시물 | `short_title`(2.1): 24자 초과(NFC 글자 수), 앞뒤 공백·줄바꿈, 따옴표(`"`·`'`·`“”`·`‘’`)·느낌표·물음표, 이모지·기호(유니코드 So, 변형 선택자)가 있으면 오류. 값이 없거나 null이면 L2·L3. stem의 계정명이나 날짜로 보이는 숫자(`YYYY-MM-DD`, 6~8자리)가 있으면 경고 |
