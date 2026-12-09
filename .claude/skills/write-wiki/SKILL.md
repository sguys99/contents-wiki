---
name: write-wiki
description: 수집된 raw/{blog|insta}/{stem}/ 아카이브를 읽고 wiki/posts/{stem}.md 게시물 페이지를 작성한 뒤, 인플루언서·제품 허브를 갱신하고 build_index·lint 완료 게이트까지 통과시킨다. 단건·일괄 모두 이 스킬로 처리한다. "이 stem 위키 써줘", "수집된 것 위키로 정리해줘", "위키 작성", "미작성 게시물 위키로 만들어줘" 같은 요청이나 ingest-post 수집 직후에 쓴다.
---

# write-wiki

raw 아카이브 1건을 게시물 페이지 1개로 정리한다. 규칙의 기준은 아래 두 문서이고, 이 문서는 그 규칙을 지키는 작업 순서다. 둘과 어긋나면 기준 문서와 `CLAUDE.md`를 따른다.

- [references/schema.md](references/schema.md): frontmatter 키·허용값, 조건부 규칙 C1~C8, lint 항목 L1~L26
- [references/templates.md](references/templates.md): 본문 골격, 섹션별 작성 기준, 출처 위치 표기, 허브 골격

지켜야 할 원칙 (CLAUDE.md 운영 규칙 요약): raw는 고치지 않는다. 위키의 모든 서술과 인용은 raw에 근거한다. 웹 검색으로 빈틈을 메우지 않고, 없으면 "원문에 없음"이라 쓴다. 커밋은 사용자 지시가 있을 때만.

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

1. **meta.json**: `format`, `title`, `published_at`·`date_source`, `metrics`, `notion`(name, campaign_no, product_tags, product_slugs), `disclosure_hint`, `hashtags`, `extraction.notes`(수집 누락 경고). 블로그는 `image_count`·`paragraph_count`·`videos`, 인스타는 `slide_count`·`video_slides`·`duration`·`media`·`speech`.
2. **텍스트 원문**
   - 블로그 `content.md`: 문단 번호(`본문 N문단`)는 빈 줄로 나뉜 텍스트 블록을 1부터 세고 마커 블록(`![image NNN](...)`, `[video NN]`, `[link: ...](...)`, `[map: ...]`)은 뺀다(templates.md 0절). 손으로 세지 말고 아래로 번호를 붙여 본다.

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

   - 인스타 `caption.txt`: `캡션 N줄`은 파일의 줄 번호다(`grep -n "" caption.txt`).
3. **OCR·전사**
   - `ocr.json`: `items`의 키가 이미지 경로(`images/003.jpg`, `keyframes/scene-02.jpg`, `video-01/keyframes/scene-01.jpg`)다. 이미지 속 글자, 릴스 화면 자막을 찾는 데 쓴다.
   - `transcript.srt`: meta `speech`(또는 `media[].speech`)가 `true`일 때만 읽는다. `false`면 빈 파일(음악·무음), `null`이면 전사를 생략한 것이라 음성 내용을 모른다고 적는다.
   - OCR은 검색 보조용이다. 오인식이 많으니 OCR 글자를 그대로 인용하지 않는다. 인용 전에 그 이미지·키프레임을 직접 열어 글자를 확인하고, 이미지에 보이는 대로 옮긴다 (CLAUDE.md 규칙 11).
4. **이미지·영상 열람** (Read 도구로 이미지를 볼 수 있다. 여러 장은 한 번에 병렬로 연다)
   - 블로그: `images/NNN.*`를 본문 순서대로 본다. 이미지가 많으면 마커 위치와 OCR로 내용을 짐작하고, 인용·제품 확인·대표 이미지 후보·재활용 후보는 반드시 직접 본다. `page-full.png`는 레이아웃 확인이 필요할 때만. 본문 동영상은 `video-NN/contact-sheet.jpg` → 필요한 `video-NN/keyframes/`.
   - 캐러셀: `images/NN.*` 슬라이드를 모두 본다(흐름 표가 슬라이드마다 1행). 영상 슬라이드는 `slide-NN/contact-sheet.jpg`.
   - 릴스: `contact-sheet.jpg` 한 장으로 전체 흐름을 먼저 본 뒤, `scenes.json`의 시각과 맞춰 필요한 장면의 `keyframes/scene-NN.jpg`만 연다(자막 인용, 제품 라벨 확인, 대표 이미지·클립 후보). `cover.jpg`는 표지.
5. 다 읽은 뒤 쓴다.

## 3. 골격 생성

```bash
uv run python scripts/new_post.py <stem>
```

- meta.json에서 정해지는 값(type, title, stem, platform, format, url, 날짜 3개, Notion 4개 값, metrics, raw)과 인플루언서 링크를 채운 `wiki/posts/{stem}.md`를 만든다. `products`는 Notion 태그에서 옮긴 초기 후보다. `content_type: null`, `tags: []`, `dish: null`, `disclosure: null`은 4절 기준으로 채운다.
- 본문은 templates.md 1.1 골격이고, 흐름 표 헤더는 포맷에 맞춰져 있고, `## 해시태그`는 meta hashtags로 채워져 있다.
- 인플루언서 허브: `handles[platform]`이 이 계정인 허브가 있으면 그것을 쓰고, 없으면 `wiki/influencers/{handle}.md`를 새로 만든다. Notion `이름/채널`이 같은 허브가 이미 있으면 만들지 않고 멈춘다 → 6절 "같은 사람 판정" 후 `--influencer <slug>`로 다시 실행한다.
- `--force`는 이미 있는 게시물 페이지를 골격으로 덮어쓴다. 다시 쓰라는 지시가 있을 때만 쓴다.
- 골격의 YAML 주석 줄(`# products: ...`, `# content_type, ...`)은 값을 채운 뒤 지운다.
- 해당 없는 섹션은 헤딩째 지운다(빈 헤딩, "없음"만 있는 섹션을 남기지 않는다). 골격의 `- 흐름:` 같은 빈 자리표시도 채우거나 지운다.

## 4. 판단 키

### content_type (CLAUDE.md 분류표 6값 중 1개)

게시물 분량(문단·슬라이드·장면)의 중심이 무엇인지로 정한다. 제품이 몇 번 나오는지가 아니다.

| 값 | 이렇게 보이면 |
|---|---|
| `recipe` | 제품을 재료로 쓴 요리의 재료 + 만드는 순서가 분량의 중심 |
| `review` | 맛·향·산도·목넘김·패키지 평가, 먹어 본 경험담이 중심. 공복 한 스푼, 빵 찍어 먹기 같은 섭취법은 요리 레시피가 아니므로 여기 |
| `promo` | 산지·연혁·수확 방식·인증 같은 제품 소개 문구 나열이 중심이고 실제로 먹거나 쓰는 장면이 적다 |
| `lifestyle` | 일상·살림·브이로그 속에 제품이 한 장면으로 들어간다 |
| `gift` | 선물, 포장, 언박싱, 선물세트 구성이 중심 |
| `info` | 고르는 법·보관법·산도·폴리페놀 같은 일반 정보 전달이 중심이고 제품은 예시 |

헷갈릴 때:

- recipe vs review: 재료 목록과 순서가 둘 다 있고 그 부분이 가장 길면 `recipe`. 맛 평가가 길고 요리는 곁들인 사용 예면 `review`이고, 재료와 순서가 원문에 모두 있으면 레시피 섹션은 그래도 쓴다.
- gift vs review: 상자·포장·선물 대상 이야기가 중심이면 `gift`, 개봉 후 맛 평가가 중심이면 `review`. 패키지 칭찬 한두 문단은 `review`.
- promo vs review: "먹어 보니", "써 보니" 같은 본인 경험 문장이 중심이면 `review`, 회사 자료 같은 설명 문장이 중심이면 `promo`.
- info vs promo: 제품을 빼도 성립하는 일반 정보면 `info`, 이 제품의 장점 설명이면 `promo`.
- 그래도 갈리면 분량이 많은 쪽. 6값으로 설명이 안 되는 게시물은 새 값을 쓰지 말고 사용자에게 보고한다(CLAUDE.md 분류 체계).

### dish (C1)

`recipe`일 때만 대표 요리명 1개를 원문 표기대로(`"토마토 카프레제"`). 그 외는 `null`.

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
- 인스타 앱의 "유료 광고" 라벨처럼 raw에 남지 않은 정보는 판단에 쓰지 않는다.
- 표기 문구는 "제품 언급과 셀링포인트" 마지막에 위치와 함께 인용한다.

### tags

- 요리명, 주재료, 상황(아침루틴, 공복, 다이어트식단), 용도(샐러드드레싱, 피니싱오일) 위주로 3~6개. 제품명·브랜드는 `products`가 맡으므로 넣지 않는다. 원문 해시태그를 그대로 옮기는 칸이 아니다.
- Obsidian 태그 규칙: `#` 없이, 공백 없이(`토마토샐러드`), 숫자만으로 된 태그 금지, 문자는 한글·영문·숫자·`_`·`-`만.
- 같은 뜻은 기존 표기를 따른다: `grep -h "^tags:" wiki/posts/*.md | sort | uniq -c | sort -rn`.

## 5. 본문 작성

섹션별 기준은 templates.md 1.2를 따른다. 자주 틀리는 것만 적는다.

- 필수 섹션: 요약, 구성 분석, 재활용 포인트, 대표 이미지. 레시피는 `recipe`이거나 원문에 재료와 순서가 모두 있을 때, 제품 언급은 `products`가 비어 있지 않을 때.
- 인용은 `> "원문" (위치)`. 오탈자·띄어쓰기·이모지까지 원문 그대로. 위치 표기: 블로그 `본문 N문단`·`이미지 007`, 캐러셀 `슬라이드 N`·`캡션 N줄`, 릴스 `00:12~00:18`(scenes.json 시각)·`캡션 N줄`.
- 요약에는 인용과 평가·추측을 넣지 않는다.
- 셀링포인트는 인플루언서가 말한 것만. 회사 자료(`wiki/products/`, `references/`)의 문구를 끌어오지 않는다.
- 흐름 표: 블로그 5~10행으로 묶기, 캐러셀 슬라이드마다 1행, 릴스 장면마다 1행(15행 넘으면 묶기).
- 길이·분량: 블로그 `paragraph_count`·`image_count`, 캐러셀 `slide_count`(영상 슬라이드 따로), 릴스 `duration`·장면 수·`speech`를 meta.json에서 옮긴다.

### 재활용 포인트

자사 컨텐츠(블로그 글, 캐러셀/캡션, 릴스 대본, 상세페이지, 광고 소재)를 다시 만들 때 바로 집어 쓸 소재 목록이다.

- 표 `유형 | 소재 | 위치 | 활용 아이디어`, 유형은 `이미지`·`클립`·`카피`·`구성`.
- 최소 3행, 유형 2가지 이상. 릴스는 클립 1행 이상(`clips/scene-NN.mp4`), 블로그·캐러셀은 이미지 1행 이상.
- 소재: 보지 않고도 고를 수 있게 피사체·구도(탑뷰, 손 클로즈업, 병 정면)·빛·배경색·글자 유무를 적는다.
- 위치: 파일은 Vault 루트 기준 전체 경로 wikilink(`[[raw/insta/{stem}/clips/scene-03.mp4]]`), 카피는 원문 위치, 구성은 흐름 표 범위. 표 안에서는 alias(`|`)를 쓰지 않는다.
- 카피: 원문 그대로 따옴표 안에. 건강 효능 표현(항산화, 질병 위험 감소 등)은 회사 톤앤매너의 "피할 표현"이라 광고·상세페이지 카피로 추천하지 않는다. 행으로 남길 때는 활용 아이디어에 그 점을 적는다.
- 활용 아이디어: 위 자사 산출물 중 하나 이상을 지목한다("여러 곳에 활용" 금지).
- 이미지·클립 선별 기준은 [[wiki/company/vanaplace]] 톤앤매너 > 비주얼 톤(Aman 레퍼런스): 자연광, 크림·차분한 색, 여백 있는 구도, 사진 위 글자·스티커·필터가 없는 컷을 앞에 둔다. 톤이 맞지 않지만 내용상 필요한 컷(라벨 클로즈업, 사용 과정)은 활용 아이디어에 그 이유를 적는다.
- 대표 이미지도 같은 기준으로 3~6장(single-image는 1장): 완성 요리 → 제품이 보이는 컷 → 과정 컷. 릴스는 `keyframes/scene-NN.jpg`에서 고르고 영상은 임베드하지 않는다.

## 6. 허브 갱신

### 인플루언서 허브 (`wiki/influencers/{slug}.md`)

- 새 허브(new_post가 만든 것): `## 소개` 1~2줄(채널 성격, 주로 다루는 주제)과 `## 스타일 메모`(톤 + 짧은 인용, 주력 포맷, 강점)를 이 게시물에서 확인한 것만 1줄씩 쓰고, 항목마다 `[[wiki/posts/{stem}]]` 근거를 붙인다. 근거 없는 항목은 `_(근거 부족)_`. 누적 보강은 Phase 6.
- 기존 허브: 새 게시물이 스타일 메모에 새 근거를 주면 근거 링크를 더하는 정도만 고친다.
- 같은 사람 판정: Notion `이름/채널`과 `번호`가 짝으로 같으면 같은 사람이다(같은 번호에 블로그 + 인스타가 짝지어 있는 경우가 많다). 같은 사람이면 `uv run python scripts/new_post.py <stem> --influencer <기존 slug>`로 기존 허브의 `handles`에 이 플랫폼 계정을 넣는다. 확신이 없으면 합치지 말고 사용자에게 묻는다.
- slug는 처음 정한 뒤 바꾸지 않는다. frontmatter는 new_post가 고치는 `handles` 한 줄 외에는 손대지 않는다.

### 제품 허브 (`wiki/products/{slug}.md`)

- 게시물 내용이 들어가는 곳은 `## 인플루언서가 강조한 포인트`뿐이다. Phase 6 전까지는 `_(게시물 누적 후 작성)_`로 두고, 각 게시물의 "제품 언급과 셀링포인트"가 나중에 집계할 재료가 된다. 집계 형식은 templates.md 3절.
- 제품 정보·특징·카피는 `references/` 근거라 게시물 작성 중에는 고치지 않는다.

### 손대지 않는 곳

- 허브의 `<!-- auto:start -->` ~ `<!-- auto:end -->` 사이와 `index.md`는 `build_index.py`만 쓴다. 틀렸으면 posts frontmatter를 고치고 다시 생성한다.

## 7. 완료 게이트

```bash
uv run python scripts/build_index.py
uv run python scripts/lint_wiki.py
```

- lint는 오류가 있으면 0이 아닌 코드로 끝나고 `ERROR Lnn path: msg`, `WARN Lnn path: msg`를 출력한다. `--strict`를 붙이면 경고도 실패로 친다.
- 오류는 게시물 frontmatter·본문이나 허브 서술을 고쳐 없애고, 두 명령을 다시 돌린다. 오류 0이 될 때까지 완료가 아니다. 자주 나오는 것: L3 `content_type` 미기입(골격의 null), L22 비어 있는 필수 섹션, L23 골격 자리표시 잔여(경고), L11 C1(`dish`)·C8, L4·L5 링크 경로 오타, L19 build_index 재실행 누락, L26 meta.json에서 옮긴 값(url·날짜·metrics 등)을 손으로 고침(되돌린다).
- 경고(L12 products와 Notion 태그 차이 등)는 의도한 차이면 본문에 이유가 적혀 있는지 확인한다. Phase 4 파일럿과 배치 마무리에서는 `--strict`로 경고 0을 맞춘다.

자체 점검 (lint가 못 보는 것):

- [ ] 모든 인용이 원문과 한 글자도 다르지 않고 위치가 맞다. OCR에서 온 인용은 이미지를 직접 보고 확인했다.
- [ ] raw에 없는 사실, 회사 자료 문구, 웹 정보가 섞이지 않았다. 빈 곳은 "원문에 없음".
- [ ] `content_type`·`dish`·`products`·`disclosure` 판단 근거를 raw에서 댈 수 있다. Notion 태그와 다르면 본문에 적었다.
- [ ] 링크는 모두 Vault 루트 기준 전체 경로 wikilink(`[[wiki/...]]`, `![[raw/...]]`)이고 표 안에 alias가 없다.
- [ ] 재활용 포인트 3행 이상, 유형 2가지 이상, 활용처 지목. 대표 이미지 3~6장.
- [ ] 해당 없는 섹션과 골격 자리표시·YAML 주석이 남아 있지 않다. 해시태그는 원문 그대로.
- [ ] 새 허브의 소개·스타일 메모를 채웠고 auto 구역과 `index.md`는 손으로 고치지 않았다.

## 8. Notion 상태 기록

**Phase 5-2에서 속성(`수집 상태`·`위키 stem`·`게시일`)이 추가되기 전에는 실행하지 않는다.** 그 전에는 아래 3단계의 "기록 예정" 표만 사용자에게 보고하고 Notion에는 아무것도 쓰지 않는다. DB 스키마는 어느 단계에서도 바꾸지 않는다(속성 추가는 plan 5-1·5-2에서 사용자 확인 후).

7절 게이트(lint 오류 0)를 통과한 뒤에만 한다. 기록 대상은 Notion 행 URL이 있는 게시물뿐이다(meta.json `notion.notion_url`, 게시물 frontmatter `notion_url`). 없는 게시물은 "Notion 행 없음"으로 보고한다.

1. 상태 계산: `ingest.py --check --json`이 기준이다. 손으로 판정하지 않는다.
   ```bash
   uv run python scripts/ingest.py --check --json --batch .queue/blog.jsonl   # Notion 큐(ingest-post 7절)가 있으면
   uv run python scripts/ingest.py --check --json <url> [<url> ...]            # 없으면 meta.json의 url
   ```
   큐로 돌리면 결과에 `notion_url`이 실린다. URL로 돌렸으면 같은 stem의 meta.json `notion.notion_url`을 붙인다.
2. 값 매핑:

   | `--check` status | `수집 상태` | `위키 stem` | `게시일` |
   |---|---|---|---|
   | `위키완료` | 위키완료 | `stem` | `published_at` (`date_source: collected`면 비움) |
   | `수집완료` | 수집완료 | `stem` | 위와 같음 |
   | `실패` | 실패 | 비움 | 비움 |
   | `미수집` | 미수집 (이미 미수집이면 쓰지 않음) | 비움 | 비움 |
   | `URL 오류` | 쓰지 않음. 행 URL과 함께 보고 | | |

   - `date_source: collected`면 stem 날짜와 `published_at`이 수집일이라 게시일로 쓰지 않는다. 보고에 "게시일 미확인"으로 적는다.
   - `실패`는 `last_failure`(일시·단계·사유)를 함께 보고한다. 5-1 속성안에는 사유 칸이 없으므로, 5-1에서 사유 기록 방법(예: `실패 사유` text 속성)을 사용자에게 같이 묻는다. 정해지기 전에는 사유를 Notion에 쓰지 않는다.
3. 기록 예정 보고 (Phase 5-2 전에는 여기서 끝): `행 URL | 수집 상태 | 위키 stem | 게시일 | 비고(게시일 미확인, 실패 사유, Notion 행 없음)`.
4. 기록 (Phase 5-2 후): 먼저 `notion-fetch`로 `collection://4316150b-f13c-8182-8ffe-000ba60b8a38` 스키마를 읽어 세 속성의 이름·타입(select/text/date)과 select 값이 있는지 확인한다. 하나라도 없으면 쓰지 않고 보고한다. 행마다 `notion-update-page`를 한 번 호출하고 이 세 속성만 보낸다(다른 속성·본문은 건드리지 않는다).
   ```json
   {"page_id": "https://app.notion.com/p/…", "command": "update_properties",
    "properties": {"수집 상태": "위키완료", "위키 stem": "20251027-blog-spspxm123-224054896987",
                   "date:게시일:start": "2025-10-27", "date:게시일:is_datetime": 0}}
   ```
   비울 값은 `null`로 보낸다(`"위키 stem": null`, `"date:게시일:start": null`). 경고가 오면 그 행을 보고한다. 끝나면 기록한 행 수와 상태별 개수를 `--check` 요약과 맞춰 보고한다.

## 9. 일괄 작성

- 10건 단위로 끊는다(plan 5-7). 각 건마다 2~6절을 끝까지 하고 다음 건으로 넘어간다. 여러 건을 반쯤 써 두지 않는다.
- 배치가 끝날 때마다 7절 게이트(`build_index.py` → `lint_wiki.py`)를 돌려 오류 0을 맞춘다.
- 샘플 검수: 배치마다 1~2건을 골라 인용 3개를 raw와 다시 대조하고, 대표 이미지·재활용 포인트 경로를 열어 본다. 틀린 것이 나오면 같은 배치의 나머지도 같은 항목을 다시 본다.
- 배치 보고: 작성한 stem, `content_type` 분포, Notion 태그와 `products`가 다른 건, 판단을 보류해 사용자 확인이 필요한 건(같은 사람 판정, 분류표에 맞지 않는 게시물, disclosure null).
- 커밋은 사용자가 지시할 때만 한다.
