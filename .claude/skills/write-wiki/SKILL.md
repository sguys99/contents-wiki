---
name: write-wiki
description: 수집된 raw/{blog|insta}/{stem}/ 아카이브를 읽고 wiki/posts/{stem}.md 게시물 페이지를 작성한 뒤, 인플루언서·제품 허브를 갱신하고 build_index·lint 완료 게이트까지 통과시킨다. 단건·일괄 모두 이 스킬로 처리한다. "이 stem 위키 써줘", "수집된 것 위키로 정리해줘", "위키 작성", "미작성 게시물 위키로 만들어줘" 같은 요청이나 ingest-post 수집 직후에 쓴다.
---

# write-wiki

raw 아카이브 1건을 게시물 페이지 1개로 정리한다. 규칙의 기준은 아래 두 문서이고, 이 문서는 그 규칙을 지키는 작업 순서다. 둘과 어긋나면 기준 문서와 `CLAUDE.md`를 따른다.

- [references/schema.md](references/schema.md): frontmatter 키·허용값, 조건부 규칙 C1~C8, lint 항목 L1~L30 (약 300줄)
- [references/templates.md](references/templates.md): 본문 골격, 섹션별 작성 기준, 출처 위치 표기, 허브·종합 페이지 골격 (약 460줄)
- [references/example-blog-post.md](references/example-blog-post.md): 가상 블로그 게시물 완성 예시. 형식이 헷갈릴 때만

두 기준 문서는 통째로 읽지 않는다. 스킬 폴더에서 `grep -n '^##' references/templates.md`로 위치를 보고 지금 단계에 필요한 절만 읽는다. lint 메시지에 절 번호(`templates.md 1.2`, `L23`)가 나오면 그 절만 다시 연다.

| 단계 (이 문서 절) | templates.md | schema.md |
|---|---|---|
| 판단 키 (4절) | | 2.1 게시물, 3 조건부 규칙 |
| 본문 작성 (5절) | 0 공통 규칙, 1.2 섹션별 작성 기준 (1.1 골격은 new_post가 이미 채움) | |
| 허브 갱신 (6절) | 2 인플루언서 허브, 3 제품 허브 (auto 구역은 4) | 2.2·2.3 (허브 frontmatter를 고칠 때만) |
| 종합 페이지 반영 (6절) | 6과 해당 6.x 하나 | 2.4 |
| 완료 게이트 (7절) | lint가 가리킨 절 | 5 lint 검사 항목 중 걸린 L 번호 행 |

지켜야 할 원칙 (CLAUDE.md 운영 규칙 요약): raw는 고치지 않는다. 위키의 모든 서술과 인용은 raw에 근거한다(예외는 templates.md 1.2의 "확인 필요" 메모뿐). 웹 검색으로 빈틈을 메우지 않고, 없으면 "원문에 없음"이라 쓴다. 커밋은 사용자 지시가 있을 때만.

## 1. 입력

- stem 1개 이상. URL만 받았으면 `grep -l "<postid>" raw/*/*/meta.json`으로 stem을 찾는다. raw가 없으면 ingest-post 스킬로 먼저 수집한다.
- 아직 위키가 없는 stem 찾기:

  ```bash
  for d in raw/blog/2*/ raw/insta/2*/; do s=$(basename "$d"); [ -f "wiki/posts/$s.md" ] || echo "$s"; done
  ```

  `index.md`의 `## 위키 미작성` 표도 같은 목록이다(`build_index.py`를 돌린 뒤 기준).
- 이미 페이지가 있는 stem은 사용자가 다시 쓰라고 할 때만 손댄다.

## 2. raw 읽는 순서

페이지를 쓰기 전에 아래 순서로 끝까지 읽는다. 읽으면서 인용 후보와 위치를 메모해 둔다.

1. **meta.json**: `format`, `title`, `published_at`·`date_source`, `metrics`, `notion`(name, campaign_no, product_tags, product_slugs), `disclosure_hint`, `hashtags`, `extraction.notes`(수집 누락 경고). 블로그는 `image_count`·`paragraph_count`·`videos`, 인스타는 `slide_count`·`video_slides`·`duration`·`media`·`speech`. 배경음악 등 meta.json에 없는 수집 정보는 인스타 `source/*.json`에 있다.
2. **텍스트 원문**
   - 블로그 `content.md`: 문단 번호(`본문 N문단`, templates.md 0절)는 손으로 세지 말고 아래로 번호를 붙여 본다.

     ```bash
     uv run python - raw/blog/<stem>/content.md <<'EOF'
     import sys; sys.path.insert(0, "scripts")
     from fetch_blog import MARKER_RE
     n = 0
     for b in open(sys.argv[1], encoding="utf-8").read().split("\n\n"):
         b = b.strip()
         if not b:
             continue
         if MARKER_RE.match(b):
             print("    ", b)
         else:
             n += 1
             print(f"{n:>3}  ", b.replace("\n", " / ")[:70])
     EOF
     ```

   - 인스타 `caption.txt`: `grep -n "" caption.txt`로 줄 번호를 붙여 본다.
3. **OCR·전사**
   - `ocr.json`: `items`의 키가 이미지 경로(`images/003.jpg`, `keyframes/scene-02.jpg`, `video-01/keyframes/scene-01.jpg`)다. 이미지 속 글자, 릴스 화면 자막을 찾는 데 쓴다.
   - `transcript.srt`: meta `speech`(또는 `media[].speech`)가 `true`일 때만 읽는다. `false`면 빈 파일(음악·무음), `null`이면 전사를 생략한 것이라 음성 내용을 모른다고 적는다.
   - OCR은 검색 보조용이다. 오인식이 많으니 OCR 글자를 그대로 인용하지 않는다. 인용 전에 그 이미지·키프레임을 직접 열어 글자를 확인하고, 이미지에 보이는 대로 옮긴다 (CLAUDE.md 규칙 11).
4. **이미지·영상 열람** (Codex의 `view_image` 등으로 로컬 이미지를 직접 연다. LFS 포인터만 있으면 해당 파일을 미확인으로 보고한다.)
   - 블로그: `images/NNN.*`를 본문 순서대로 본다. 이미지가 많으면 마커 위치와 OCR로 내용을 짐작하고, 인용·제품 확인·대표 이미지 후보·재활용 후보는 반드시 직접 본다. `page-full.png`는 레이아웃 확인이 필요할 때만. 본문 동영상은 `video-NN/contact-sheet.jpg` → 필요한 `video-NN/keyframes/`.
   - 캐러셀: `images/NN.*` 슬라이드를 모두 본다(흐름 표가 슬라이드마다 1행). 영상 슬라이드는 `slide-NN/contact-sheet.jpg`.
   - 릴스: 아래 순서로 본다. 블로그·캐러셀 속 영상도 자막이 있으면 같다.
     1. `contact-sheet.jpg`로 전체 흐름을 잡는다.
     2. `ocr.json`에서 자막 후보를 찾는다. `scenes.json`의 `id`가 장면 번호다.
     3. `keyframes/`를 전부 연다. 장면 대표 `scene-NN.jpg`와, 장면 중간에 새 자막이 나온 프레임 `scene-NN-tSS.SS.jpg`(영상 시작부터 잰 초)가 있다.
     4. 자막이 잘려 있거나 문장이 이어지지 않는 등 빠진 것 같으면 그 구간의 프레임을 raw 밖에 뽑아 본다: `ffmpeg -ss 8.5 -i video.mp4 -frames:v 1 <임시 폴더>/f.jpg`. 추가 프레임은 한글 자막만 잡으므로 영문 자막은 이렇게 확인한다.
     - `cover.jpg`는 표지다.
5. 다 읽은 뒤 쓴다.

## 3. 골격 생성

```bash
uv run python scripts/new_post.py <stem>
```

- meta.json에서 정해지는 값(type, title, stem, platform, format, url, 날짜 3개, Notion 4개 값, metrics, raw)과 인플루언서 링크를 채운 `wiki/posts/{stem}.md`를 만든다. `products`는 Notion 태그에서 옮긴 초기 후보다. `short_title: null`, `content_type: null`, `tags: []`, `dish: null`, `disclosure: null`은 4절 기준으로 채운다.
- 본문은 templates.md 1.1 골격이고, 흐름 표 헤더는 포맷에 맞춰져 있고, `## 해시태그`는 원문 순서·중복 그대로 채워져 있다.
- 인플루언서 허브: `handles[platform]`이 이 계정인 허브가 있으면 그것을 쓰고, 없으면 `wiki/influencers/{handle}.md`를 새로 만든다. Notion `이름/채널`이 같은 허브가 이미 있으면 만들지 않고 멈춘다 → 6절 "같은 사람 판정" 후 `--influencer <slug>`로 다시 실행한다.
- `--force`는 이미 있는 게시물 페이지를 골격으로 덮어쓴다. 다시 쓰라는 지시가 있을 때만 쓴다.
- 골격의 YAML 주석 줄(`# products: ...`, `# content_type, ...`)은 값을 채운 뒤 지운다.
- 해당 없는 섹션과 빈 자리표시(`- 흐름:` 등)는 채우거나 지운다.

## 4. 판단 키

### content_type (CLAUDE.md 분류표 6값 중 1개)

게시물 분량(문단·슬라이드·장면)의 중심이 무엇인지로 정한다. 제품이 몇 번 나오는지가 아니다.

| 값 | 이렇게 보이면 |
|---|---|
| `recipe` | 제품을 재료로 쓴 요리의 재료 + 만드는 순서가 분량의 중심 |
| `review` | 맛·향·산도·목넘김·패키지 평가, 먹어 본 경험담이 중심. 공복 한 스푼, 빵 찍어 먹기 같은 섭취법이 중심인 글도 여기(`## 먹는 법`에 적는다) |
| `promo` | 산지·연혁·수확 방식·인증 같은 제품 소개 문구 나열이 중심이고 실제로 먹거나 쓰는 장면이 적다 |
| `lifestyle` | 일상·살림·브이로그 속에 제품이 한 장면으로 들어간다 |
| `gift` | 선물, 포장, 언박싱, 선물세트 구성이 중심 |
| `info` | 고르는 법·보관법·산도·폴리페놀 같은 일반 정보 전달이 중심이고 제품은 예시 |

헷갈릴 때:

- recipe vs review: 재료 목록과 순서가 둘 다 있고 그 부분이 가장 길면 `recipe`. 맛 평가가 길고 요리는 곁들인 사용 예면 `review`(레시피 섹션은 templates.md 1.2 기준에 맞으면 그래도 쓴다).
- gift vs review: 상자·포장·선물 대상 이야기가 중심이면 `gift`, 개봉 후 맛 평가가 중심이면 `review`. 패키지 칭찬 한두 문단은 `review`.
- promo vs review: "먹어 보니", "써 보니" 같은 본인 경험 문장이 중심이면 `review`, 회사 자료 같은 설명 문장이 중심이면 `promo`.
- info vs promo: 제품을 빼도 성립하는 일반 정보면 `info`, 이 제품의 장점 설명이면 `promo`.
- 그래도 갈리면 분량이 많은 쪽. 6값으로 설명이 안 되는 게시물은 새 값을 쓰지 말고 사용자에게 보고한다(CLAUDE.md 분류 체계).

### short_title (L30)

본문을 다 쓴 뒤 목록·그래프에 쓸 짧은 이름을 24자 이하(권장 8~18자)로 쓴다(`"루꼴라 샐러드"`, `"EG200·MG200 비교 후기"`). 요리·쓰는 장면·관점을 담고, 인플루언서·날짜·이모지·따옴표·느낌표와 건강 효능 표현(원문 제목의 "천연 위고비" 등)은 넣지 않는다. 같은 인플루언서의 짝 게시물과 겹치지 않게 한다(schema.md 2.1).

### dish (C1)

`## 레시피` 섹션이 있으면 유형과 상관없이 대표 요리명 1개를 원문 표기대로(`"토마토 카프레제"`) 쓴다. 없으면 `null`(`## 먹는 법`만 있어도 `null`). 제품 허브 레시피 목록이 이 값으로 만들어진다.

### products

- 골격의 값은 Notion 태그 기준 후보일 뿐이다. 최종값은 raw에서 확인한 제품이다(schema.md 4절).
- 본문·캡션·OCR·자막에서 제품명과 별칭을 찾는다. 별칭 목록: `grep -H "^aliases:" wiki/products/*.md`.
- 브랜드명만 나오면(바실라키스, Castelli IOTTI 등) 병·라벨·상자 이미지를 직접 보고 제품을 가른다(EG200/MG200, Dark/White). 이미지로도 못 가리면 넣지 않고 그 사실을 본문에 적는다.
- 용량(100ml/500ml)은 slug에 없으므로 "제품 언급과 셀링포인트"에 적는다.
- Notion 태그와 결과가 다르면(lint L12 경고) 차이와 근거를 "제품 언급과 셀링포인트"에 적는다(`products`가 `[]`이면 요약에).

### disclosure

- meta `disclosure_hint`는 키워드 감지 결과일 뿐이다. 항목마다 source 위치를 직접 연다: `title`·`caption`·`text`는 원문에서 키워드를 찾아 문맥을 보고, `ocr:{경로}`는 그 이미지를, `transcript:{폴더}`는 그 srt를 본다.
- `true`: 게시물 안에 협찬·광고·제품 제공 표기가 실제로 있다(예: 첫 줄 "[광고/협찬]", 캡션 `#협찬`, 이미지 속 "제품을 제공받아").
- 오탐 제외: "광고 아님", "광고판", "내돈내산" 맥락 등 표기가 아닌 경우.
- hint가 비어 있어도 첫·마지막 이미지, 캡션 끝, 영상 마지막 장면은 직접 확인한다(작은 글자는 OCR이 놓친다). raw 전체를 보고 표기가 없으면 `false`, 이미지 누락 등으로 확인할 수 없으면 `null`.
- 블로그는 hint가 비어 있으면 `page-full.png` 처음과 끝을 꼭 본다. 네이버 스티커 안의 표기("소정의 원고료를…", "제품을 제공받아…")와 본문 밖 자동 배너("이 글에는 쇼핑 커넥트 상품이 포함…")는 수집기가 content.md·images·OCR에 남기지 않아 page-full.png에만 보인다. 세로로 길어 그냥 열면 글자가 뭉개지니 raw 밖에 잘라서 본다: `ffmpeg -i page-full.png -vf "crop=iw:2000:0:0,scale=iw*2:-1" <임시 폴더>/top.png`. 페이지 아래쪽의 네이버 광고(다른 회사 상품)는 게시물 내용이 아니다.
- 쇼핑 커넥트 수수료 표기("구매 시 수수료를 제공받습니다")도 대가성 표기이므로 `true`다. 제품 제공 표기와 섞어 쓰지 말고 문구를 그대로 인용한다. 위치는 `(page-full.png 상단 스티커)`, `(page-full.png 하단 배너)`처럼 적는다.
- 인스타 앱의 "유료 광고" 라벨처럼 raw에 남지 않은 정보는 판단에 쓰지 않는다.
- 표기 문구는 "제품 언급과 셀링포인트" 마지막에 위치와 함께 인용한다.

### tags

- 요리명, 주재료, 상황(아침루틴, 공복, 다이어트식단), 용도(샐러드드레싱, 피니싱오일) 위주로 3~6개. 제품명·브랜드는 `products`가 맡으므로 넣지 않는다. 원문 해시태그를 그대로 옮기는 칸이 아니다.
- Obsidian 태그 규칙: `#` 없이, 공백 없이(`토마토샐러드`), 숫자만으로 된 태그 금지, 문자는 한글·영문·숫자·`_`·`-`만.
- 같은 뜻은 기존 표기를 따른다: `grep -h "^tags:" wiki/posts/*.md | sort | uniq -c | sort -rn`.

## 5. 본문 작성

섹션별 기준, 인용·위치·표 안 링크 형식은 모두 templates.md 0절과 1.2를 따른다(완성 예시 `references/example-blog-post.md`). 쓰는 순서:

1. 구성 분석의 흐름 표를 먼저 채워 원문 전체를 훑는다.
2. 제품 언급과 셀링포인트, 해당하면 레시피·먹는 법을 쓴다. 인용한 주장(수치, 인증, 제품 비교)은 제품 페이지 `wiki/products/{slug}.md`와 대조해 어긋나면 "확인 필요" 메모를 단다.
3. 재활용 포인트와 대표 이미지를 고른다.
4. 요약을 마지막에 쓴다.

## 6. 허브 갱신

### 인플루언서 허브 (`wiki/influencers/{slug}.md`)

- 새 허브(new_post가 만든 것): `## 소개` 1~2줄(채널 성격, 주로 다루는 주제)과 `## 스타일 메모`(톤 + 짧은 인용, 주력 포맷, 강점)를 이 게시물에서 확인한 것만 1줄씩 쓰고, 항목마다 `[[wiki/posts/{stem}]]` 근거를 붙인다(1건일 때 예시는 templates.md 2절).
- 기존 허브: 새 게시물이 스타일 메모에 새 근거를 주면 근거 링크를 더하는 정도만 고친다.
- 같은 사람 판정: Notion `이름/채널`과 `번호`가 짝으로 같으면 같은 사람이다(같은 번호에 블로그 + 인스타가 짝지어 있는 경우가 많다). 같은 사람이면 `uv run python scripts/new_post.py <stem> --influencer <기존 slug>`로 기존 허브의 `handles`에 이 플랫폼 계정을 넣는다. 확신이 없으면 합치지 말고 사용자에게 묻는다.
- 이름 표기 차이 주의: new_post는 `display_name`이 글자까지 같아야 같은 사람을 감지한다. 같은 `번호`의 블로그·인스타 행이라도 이름 표기가 다르면(띄어쓰기 차이 포함) 허브가 둘로 갈라진다. 두 번째 게시물은 new_post를 돌리기 전에 같은 `번호`의 기존 허브를 찾아 `--influencer <기존 slug>`를 지정한다.
- slug는 처음 정한 뒤 바꾸지 않는다. frontmatter는 new_post가 고치는 `handles` 한 줄 외에는 손대지 않는다.

### 제품 허브 (`wiki/products/{slug}.md`)

- 게시물 내용이 들어가는 곳은 `## 인플루언서가 강조한 포인트`뿐이다. Phase 6 전까지는 `_(게시물 누적 후 작성)_`로 두고, 각 게시물의 "제품 언급과 셀링포인트"가 나중에 집계할 재료가 된다. 집계 형식은 templates.md 3절.
- 제품 정보·특징·카피는 `references/` 근거라 게시물 작성 중에는 고치지 않는다.

### 종합 페이지 (`wiki/overviews/`)

- 종합 페이지(`wiki/overviews/`)가 있으면 새 게시물을 해당 표에 추가하고 `sources`·`updated_at`을 갱신한다. 허브 서술(인플루언서 스타일 메모, 제품 `## 인플루언서가 강조한 포인트`)도 새 게시물을 반영해 고친다. 기준은 templates.md 6절.

### 손대지 않는 곳

- 허브의 `<!-- auto:start -->` ~ `<!-- auto:end -->` 사이와 `index.md`는 `build_index.py`만 쓴다. 틀렸으면 posts frontmatter를 고치고 다시 생성한다.

## 7. 완료 게이트

```bash
uv run python scripts/build_index.py
uv run python scripts/lint_wiki.py
```

- lint는 오류가 있으면 0이 아닌 코드로 끝나고 `ERROR Lnn path: msg`, `WARN Lnn path: msg`를 출력한다. `--strict`를 붙이면 경고도 실패로 친다.
- 오류는 게시물 frontmatter·본문이나 허브 서술을 고쳐 없애고, 두 명령을 다시 돌린다. 오류 0이 될 때까지 완료가 아니다. 자주 나오는 것: L3 `content_type` 미기입(골격의 null), L22 비어 있는 필수 섹션, L23 골격 자리표시 잔여(경고), L11 C1(`dish`)·C8, L4·L5 링크 경로 오타, L19 build_index 재실행 누락, L26 meta.json에서 옮긴 값(url·날짜·metrics 등)을 손으로 고침(되돌린다), L27 인용이 원문·위치와 다름(원문을 다시 열어 고친다), L29 허브·종합 페이지 인용이 그 게시물 원문과 다름(같은 방식으로 고친다), L30 `short_title` 길이·문자.
- 경고(L12 products와 Notion 태그 차이 등)는 의도한 차이면 본문에 이유가 적혀 있는지 확인한다. Phase 4 파일럿과 배치 마무리에서는 `--strict`로 경고 0을 맞춘다.

자체 점검 (lint가 못 보는 것):

- [ ] 이미지·슬라이드·장면 위치의 인용과 게시물 페이지 문장 속 인용(L27·L29가 안 보는 것)이 원문과 같다. OCR에서 온 인용은 이미지를 직접 보고 확인했다.
- [ ] raw에 없는 사실, 회사 자료 문구, 웹 정보가 섞이지 않았다("확인 필요" 메모 제외). 회사 자료와 어긋나는 주장에는 메모를 달았고 카피로 추천하지 않았다.
- [ ] `short_title`·`content_type`·`dish`·`products`·`disclosure` 판단 근거를 raw에서 댈 수 있다. Notion 태그와 다르면 본문에 적었다.
- [ ] 재활용 포인트 3행 이상, 유형 2가지 이상, 활용처 지목. 대표 이미지에 다른 회사 라벨·로트번호가 보이는 컷이 없다.
- [ ] 해당 없는 섹션과 골격 자리표시·YAML 주석이 남아 있지 않다.
- [ ] 새 허브의 소개·스타일 메모를 채웠고 auto 구역과 `index.md`는 손으로 고치지 않았다.

### 사이트 빌드 확인

lint 오류 0 다음에 웹 위키(`site/`)가 바뀐 위키를 받아들이는지 로컬에서 본다. main에 푸시하면 `.github/workflows/site.yml`이 같은 빌드를 돌려 바로 배포하므로, 여기서 걸리면 배포도 실패한다.

```bash
cd site && npm run build    # Node 24, site/node_modules(npm ci), site/.env의 VP_SITE_PASSWORD 필요
```

- 통과: `빌드 전 점검: 오류 0`, `빌드 후 점검: 오류 0`, `배포물 검사: 통과`가 나오고 `빌드 끝: N초`로 끝난다. 실패하면 `ERROR E1 wiki/posts/…: …`가 가리키는 위키 파일을 고친다. `site/`는 고치지 않는다(빌드 쪽 문제로 보이면 보고).
- `site/.env`가 없으면 `cd site && npm run check:pre`만 돌린다(비밀번호 없이 링크·임베드·스키마·주소 표를 본다, 마지막 줄 `빌드 전 점검: 오류 0`). Node·`site/node_modules`도 없으면 건너뛰고 보고에 "사이트 빌드 확인 못함"으로 적는다.
- 커밋·푸시는 사용자 지시가 있을 때만(CLAUDE.md 운영 규칙 6). 푸시가 곧 배포다.

## 8. Notion 상태 기록

Notion에는 `수집 상태`·`위키 stem`·`게시일`·`실패 사유` 네 속성만 쓴다. 다른 속성·본문은 건드리지 않고 DB 스키마도 바꾸지 않는다.

기록 시점: `수집완료`·`실패`는 ingest 배치 뒤, `위키완료`는 7절 게이트(lint 오류 0)를 통과한 뒤. `--check`는 페이지 파일이 있으면 골격만 있어도 `위키완료`라고 하므로, 게이트 전의 stem은 기록하지 않는다. 대상은 Notion 행 URL이 있는 게시물뿐이다(meta.json `notion.notion_url`, 게시물 frontmatter `notion_url`). 없는 게시물은 "Notion 행 없음"으로 보고한다.

1. 상태 계산: `ingest.py --check --json`이 기준이다. 손으로 판정하지 않는다.
   ```bash
   uv run python scripts/ingest.py --check --json --batch .queue/blog.jsonl   # Notion 큐(ingest-post 7절)가 있으면
   uv run python scripts/ingest.py --check --json <url> [<url> ...]            # 없으면 meta.json의 url
   ```
   큐로 돌리면 결과에 `notion_url`이 실린다. URL로 돌렸으면 같은 stem의 meta.json `notion.notion_url`을 붙인다.
2. 값 매핑:

   | `--check` status | `수집 상태` | `위키 stem` | `게시일` | `실패 사유` |
   |---|---|---|---|---|
   | `위키완료` | 위키완료 | `stem` | `published_at` (`date_source: collected`면 비움) | 비움 |
   | `수집완료` | 수집완료 | `stem` | 위와 같음 | 비움 |
   | `실패` | 실패 | 비움 | 비움 | 단계·사유 한 줄 요약 |
   | `미수집` | 미수집 (이미 미수집이면 쓰지 않음) | 비움 | 비움 | 비움 |
   | `URL 오류` | 쓰지 않음. 행 URL과 함께 보고 | | | |

   - `date_source: collected`면 stem 날짜와 `published_at`이 수집일이라 게시일로 쓰지 않는다. 보고에 "게시일 미확인"으로 적는다.
   - `실패 사유`는 `_failed.md`의 그 게시물 마지막 행(= `last_failure`)의 단계·사유를 한 줄로 요약한다(예: `fetch: 이미지 003 다운로드 실패`). `last_failure`는 나중에 수집에 성공해도 남으므로 status가 `실패`일 때만 쓴다.
3. 연결된 Notion 도구의 `fetch`로 `collection://4316150b-f13c-8182-8ffe-000ba60b8a38` 스키마를 읽어 네 속성의 이름·타입(select/text/date/text)과 select 값이 있는지 확인한다. 하나라도 없으면 쓰지 않고 보고한다. 대상 행마다 `update_page`(`notion-update-page`)를 한 번 호출한다. 바로 4단계에서 확인하므로 `allow_async`는 `false`로 둔다.
   ```json
   {"page_id": "https://app.notion.com/p/…", "command": "update_properties", "allow_async": false,
    "properties": {"수집 상태": "위키완료", "위키 stem": "20251027-blog-spspxm123-224054896987",
                   "date:게시일:start": "2025-10-27", "date:게시일:is_datetime": 0, "실패 사유": null}}
   ```
   비울 값은 `null`로 보낸다(`"위키 stem": null`, `"date:게시일:start": null`). 경고가 오면 그 행을 보고한다.
4. 확인·보고: rows 모드(ingest-post 7절 1단계)로 다시 읽어 기록한 값과 나머지 행이 그대로인지 확인한다. rows 응답의 `위키 stem`은 `_`가 `\_`로 보이지만 저장된 값은 정상이다. `행 URL | 수집 상태 | 위키 stem | 게시일 | 비고(게시일 미확인, 실패 사유, Notion 행 없음)` 표와 상태별 개수(`--check` 요약과 대조)를 보고한다.

## 9. 일괄 작성

- 10건 단위로 끊는다(plan 5-7). 각 건마다 2~6절을 끝까지 하고 다음 건으로 넘어간다. 여러 건을 반쯤 써 두지 않는다.
- 배치가 끝날 때마다 7절 게이트(`build_index.py` → `lint_wiki.py` → 사이트 빌드 확인)를 돌려 오류 0을 맞춘다.
- 샘플 검수: 배치마다 1~2건을 골라 인용 3개를 raw와 다시 대조하고, 대표 이미지·재활용 포인트 경로를 열어 본다. 틀린 것이 나오면 같은 배치의 나머지도 같은 항목을 다시 본다.
- 배치 보고: 작성한 stem, `content_type` 분포, Notion 태그와 `products`가 다른 건, 판단을 보류해 사용자 확인이 필요한 건(같은 사람 판정, 분류표에 맞지 않는 게시물, disclosure null).
- 커밋은 사용자가 지시할 때만 한다.
