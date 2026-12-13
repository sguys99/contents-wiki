---
name: ingest-post
description: 바나플레이스 협찬 게시물(네이버 블로그, 인스타 캐러셀·릴스) URL을 scripts/ingest.py로 raw/{blog|insta}/{stem}/에 수집하고, 수집 결과(본문·이미지·게시일·영상·OCR)를 점검한 뒤 write-wiki로 넘긴다. URL 1개, URL 여러 개, Notion 큐(미수집 행) 모두 이 스킬로 처리한다. "이 링크 ingest 해줘", "이거 수집해줘", "이 URL들 raw로 받아줘", "Notion에서 미수집 건 N개 처리해줘", "실패한 수집 건 다시 해줘" 같은 요청에 쓴다.
---

# ingest-post

게시물 URL을 `raw/{platform}/{stem}/` 불변 아카이브로 만든다. 수집은 `scripts/ingest.py`만 한다. raw 폴더를 손으로 만들거나 고치지 않는다 (CLAUDE.md 규칙 1).

실제 수집 전에 미디어 처리 환경을 확인한다. OCR은 macOS, MLX 전사는 Apple Silicon Mac이 필요하다. 환경이 부족하면 먼저 `--check`로 기존 자료를 확인하고 빠진 조건을 보고한다. 임의로 미디어 처리를 생략하지 않는다.

Codex 샌드박스에서는 macOS Vision이 오류 없이 빈 텍스트를 반환할 수 있다. 새 환경에서 처음 수집할 때는 같은 실행 환경에서 `.venv/bin/python -m pytest -q scripts/tests/test_process_media.py::test_process_images_only_real_ocr`로 한글 인식을 확인한다. 실패하거나 건너뛰면 OCR이 가능한 환경을 확보한 후 수집한다. 상태 조회에는 필요 없다.

## 1. 입력 형태

| 입력 | 처리 |
|---|---|
| URL 1개 | 단건 모드 (2절) |
| URL 2개 이상 | JSONL을 만들어 일괄 모드 (3절) |
| Notion 큐 | 행을 JSONL로 옮겨 일괄 모드 (7절) |
| 수집 여부만 확인 | `ingest.py --check URL …` 또는 `--check --batch FILE` (`--json`). 위키완료/수집완료/실패/미수집/URL 오류, 네트워크·쓰기 없음 (7절 3단계) |

지원 URL: `blog.naver.com/{id}/{no}`, `m.blog.naver.com/{id}/{no}`, `PostView.naver?blogId=&logNo=`, `instagram.com/p/{code}/`, `/reel/{code}/`, `/reels/{code}/`, `/{계정}/p/{code}/`. 쿼리(`igsh`, `utm_*`, `img_index`)는 스크립트가 지운다. 그 외(네이버 카페, 단축 URL, 유튜브 등)는 `url` 단계에서 실패하므로 사용자에게 원 게시물 주소를 받는다.

## 2. 단건 모드

```bash
uv run python scripts/ingest.py <url> [--notion-meta JSON] [--force] [--skip-media]
```

- 성공하면 마지막 줄에 `raw/{platform}/{stem}` 경로를 찍는다. 종료 코드 0.
- `skip: {stem}`: 같은 postid가 이미 수집돼 있어 아무것도 하지 않았다는 뜻이다(종료 코드 0). 기존 폴더를 그대로 점검(5절)한다.
- `--force`는 사용자가 재수집을 지시했을 때만 쓴다. 새 수집이 성공한 뒤에만 기존 폴더를 지우고, 실패하면 기존 폴더가 남는다. 게시일이 달라지면 stem도 바뀐다.
- `--notion-meta`: Notion 행 JSON. 영문 키(`name, campaign_no, post_type, route, sponsored_qty, product_tags, notion_url`) 또는 Notion 속성명(`이름/채널, 번호, 게시물 유형, 경로, 협찬 수량, 협찬 제품 태그, url`). 예: `--notion-meta '{"번호": 16, "이름/채널": "…", "협찬 제품 태그": ["트로피코"], "url": "https://app.notion.com/p/…"}'`
- `--skip-media`: 미디어 처리(전사·장면·클립·컨택트 시트·OCR)를 건너뛴다. 미디어 단계가 반복 실패할 때만 쓴다(4절).
- 실패하면 `실패: {예외}`를 stderr에 찍고 종료 코드 1. `raw/_failed.md`에 한 줄이 추가되고 작업 폴더는 남지 않는다.
- 인스타는 도구 호출마다 3~8초 쉬고, 영상은 전사·장면 분할·OCR이 이어진다. 오래 걸리면 실행 중인 프로세스에서 종료 코드와 마지막 출력을 확인한다. 대기 중에 같은 명령을 중복 실행하지 않는다.

## 3. 일괄 모드

```bash
uv run python scripts/ingest.py --batch <FILE> [--limit N] [--force] [--skip-media]
```

FILE은 JSONL이다. 한 줄에 객체 하나, `notion_meta`는 `--notion-meta`와 같은 형태(없으면 `null`). 빈 줄과 `#`로 시작하는 줄은 무시한다. 파일은 레포 밖(세션 scratchpad 등)이나 `.gitignore` 대상인 `.queue/`에 만든다(Notion 큐는 `.queue/`, 7절).

```jsonl
# 16번 냠냠간단요리
{"url": "https://www.instagram.com/p/DTR3GVDk1C7/", "notion_meta": {"번호": 16, "이름/채널": "…", "게시물 유형": "인스타", "협찬 제품 태그": ["트로피코"]}}
{"url": "https://blog.naver.com/spspxm123/224054896987", "notion_meta": null}
```

동작 (`scripts/ingest.py` docstring이 기준):

- 형식이 틀린 줄이 있으면 아무것도 수집하지 않고 `batch 파일 오류: … N행 …`으로 끝난다(종료 코드 1). 고쳐서 다시 실행한다.
- 위에서부터 처리하고, 이미 수집된 건은 `skip: {stem}`만 찍는다(한도에 안 셈).
- 새로 시도한 건이 `--limit`(기본 10)에 닿으면 멈추고 남은 건수를 알린다. 같은 명령을 다시 실행하면 수집된 건은 skip되어 이어서 처리된다.
- 즉시 중단: `InstaBlocked`(계정 제한 의심), 인스타 실패 3건 연속. 블로그 실패는 기록만 하고 계속한다.
- 끝에 `== 일괄 수집 요약 ==`(수집 / 건너뜀 / 실패 URL·사유 / 중단 / 남은 건)을 찍는다.

| 종료 코드 | 뜻 | 다음 행동 |
|---|---|---|
| 0 | 실패 없음 (한도로 멈춘 경우 포함) | 5절 점검 → 남은 건 있으면 다음 배치 |
| 1 | 실패 1건 이상, 또는 FILE 형식 오류 | 5절 점검 + 4절 실패 대응 |
| 2 | 인자 오류 (`url`과 `--batch` 동시 지정, `--limit`만 지정 등) | 명령 수정 |
| 3 | 계정 제한 의심으로 중단 | 즉시 멈추고 사용자에게 보고. 사용자 확인 전 재실행 금지 |

배치 운영:

- 블로그를 먼저, 인스타는 나중에 따로 돌린다(인스타가 차단 위험이 크다).
- 10건 단위로 끊는다. 배치가 끝나면 요약과 점검 결과를 사용자에게 보고한다. 인스타가 들어간 배치는 사용자 지시를 받은 뒤 다음 배치를 돌린다. 연속으로 자동 반복하지 않는다.
- 인스타 수집 전 조건: Chrome Default 프로필이 인스타에 로그인돼 있어야 한다. `fetch_insta.check_session()`이 sessionid 쿠키가 없으면 요청 전에 `InstaBlocked`로 멈춘다. 로그인 직후에는 Chrome을 종료하거나 잠시 기다려야 쿠키가 보인다. 첫 실행 때 macOS 키체인 'Chrome Safe Storage' 승인 창이 뜨므로 사용자에게 미리 알린다.

## 4. 실패 시 대응

먼저 `raw/_failed.md`의 해당 행(단계·사유·다음 시도)을 읽는다. 실패한 건은 raw 폴더가 없으므로 다시 시도할 때 `--force`는 필요 없다.

자동 폴백은 한 번 실행 안에서 이미 끝난 상태다. 실제로 있는 단계는 이것뿐이다.

| 플랫폼 | 1차 | 2차 | 3차 |
|---|---|---|---|
| 블로그 | requests (모바일 PostView) | Playwright 렌더(시스템 Chrome). 1차 요청·파싱이 실패하면 자동 | 없음 |
| 인스타 `/p/` | gallery-dl | yt-dlp | Playwright: 미구현(항상 `NotImplementedError`) |
| 인스타 `/reel/` | yt-dlp | gallery-dl | 없음 |

인스타 실패 사유는 `tier 1 … 실패: … / tier 2 … 실패: …`처럼 단계별로 이어 붙어 있다. `InstaBlocked`는 폴백 없이 바로 올라온다.

단계별 대응:

| 단계 / 사유 | 대응 |
|---|---|
| `url` | 지원 URL인지 확인. 아니면 사용자에게 원 게시물 주소 요청 |
| `notion-meta` | JSON 따옴표·키 확인 후 재실행 |
| `fetch`, `InstaBlocked` (다음 시도 "계정 제한 의심") | 재시도하지 않는다. 일괄 처리를 멈추고 사유를 그대로 사용자에게 보고. sessionid 없음이면 Chrome 로그인, 키체인 거부·시간 초과면 승인 요청, 401·429·checkpoint면 사용자가 계정 상태를 확인할 때까지 인스타 수집 중지 |
| `fetch`, 블로그 | 같은 명령으로 1회 재실행. 삭제·비공개 글이면 재시도하지 않고 보고. 이미지 다운로드 실패(`이미지 NNN 다운로드 실패`)도 게시물 전체 실패로 처리되므로 1회 재실행 후 보고 |
| `fetch`, 인스타 (전 tier 실패) | 시간을 두고 1회 재실행. 같은 사유로 또 실패하면 사람 손으로 넘긴다(아래) |
| `meta`, `save` | 스크립트·파일시스템 문제. 재시도 전에 사유를 사용자에게 보고 |
| `media` | 1회 재실행. 또 실패하면 사용자에게 알리고 `--skip-media`로 수집. 이 경우 meta에 `media`·`ocr`가 없고 `disclosure_hint`는 텍스트만 본 값이다. 미디어를 채우려면 원인을 고친 뒤 사용자 승인으로 `--force` 재수집한다. `process_media.py`를 raw 폴더에 직접 돌리지 않는다(raw에 파일을 쓰고 meta.json은 갱신하지 않음). 이미 미디어 처리가 된 영상을 다시 처리할 때는 사용자 승인을 받아 `ingest.py --reprocess-media STEM`을 쓴다(네트워크 없음) |

사람 손으로 넘기기: 재시도까지 실패하면 사용자에게 수동 저장을 요청한다.

- 블로그: 브라우저에서 글을 PDF로 저장하거나 "웹페이지, 전체"로 저장, 본문 이미지 원본.
- 인스타 캐러셀: 슬라이드별 이미지와 캡션 텍스트. 릴스: 화면 녹화(소리 포함)와 캡션 텍스트.
- 저장 위치는 레포 밖(예: `~/Downloads/vanaplace-manual/{postid}/`)으로 안내한다. `ingest.py`는 URL에서만 raw를 만들고 수동 자료를 raw에 넣는 절차는 아직 없으므로, 받은 자료를 raw나 위키에 넣지 말고 위치와 함께 사용자에게 보고해 처리 방법을 정한다.

## 5. 수집 후 점검

수집(또는 skip)된 stem마다 `meta.json`과 폴더를 확인한다.

```bash
ls -R raw/{platform}/{stem} | head -80
uv run python -c "import json,sys; m=json.load(open(sys.argv[1])); [print(k, '=', json.dumps(m.get(k), ensure_ascii=False)[:200]) for k in ('format','published_at','date_source','metrics','notion','disclosure_hint','extraction','image_count','paragraph_count','slide_count','video_slides','videos','duration','media','speech','ocr')]" raw/{platform}/{stem}/meta.json
```

공통

- 게시일: `date_source: collected`면 게시일을 못 얻어 `published_at`과 stem 날짜가 수집일이다. 반드시 보고한다.
- `extraction.tier`가 2 이상이거나 `extraction.notes`가 비어 있지 않으면 내용을 읽고 보고한다. 예: `tier1 실패`, `이미지 NNN: 원본 대신 …`(원본 해상도 아님), `page-full.png 실패`, `공감 수 조회 실패`, `동영상 NN thumbnail-only: …`, `슬라이드 NN 이미지(포스터) 없음`, `슬라이드 번호 누락`, `미디어 처리 생략`.
- `ocr`: `{count, with_text}`. 없으면 미디어 처리가 생략된 것이다. `with_text`가 0이면 화면 글자를 못 찾은 것이다(작은 한글은 원래 약하다).
- `disclosure_hint`: 비어 있으면 "협찬 표기 감지 안 됨"으로 보고한다. `광고`는 오탐이 있으니 판단은 write-wiki에서 source 위치를 보고 한다.
- `notion`: Notion 메타를 넘겼는데 `null`이면 누락이다. `notion.product_slugs`와 본문·캡션·OCR에 보이는 제품명(트로피코/4DROPS, 바실라키스 EG200/MG200 등)이 다르면 보고만 한다(고치지 않는다).
- `metrics`의 null은 정상인 경우가 많다: 블로그 views, gallery-dl 수집의 comments·views, yt-dlp 릴스 views.

블로그 (`format: blog-post`)

- 본문 누락: `content.md`가 비었거나 `paragraph_count`가 0이면 본문 누락 의심. 짧아 보이면 `page-full.png`와 대조한다.
- 이미지 누락: `image_count` = `images[]` 길이 = `images/` 파일 수 = `content.md`의 `![image NNN]` 마커 수 (`grep -c '^!\[image' content.md`). 하나라도 다르면 보고.
- `page-full.png` 존재.
- 동영상: `videos[]` 길이 = `[video NN]` 마커 수. 각 `status`가 `downloaded`가 아니면(`thumbnail-only`, `failed`) `reason`과 함께 보고. `downloaded`면 `media[]`에 같은 `dir`(video-NN) 항목이 있고 `video-NN/contact-sheet.jpg`가 있어야 한다.

인스타 캐러셀·단일 이미지 (`carousel`, `single-image`)

- 캡션: `caption.txt`가 비었으면(`caption`이 빈 문자열) 보고. 캡션 없는 게시물일 수 있으니 누락으로 단정하지 않는다.
- 이미지 누락: `slide_count` = `images/` 파일 수(`images/NN.*`). 다르면 notes의 `포스터 없음`·`번호 누락`을 확인한다. `video_slides`의 번호마다 `slide-NN/video.mp4`와 `media[]` 항목이 있어야 한다. 사용자가 알려준 슬라이드 수가 있으면 대조한다.
- `source/{gallery-dl|yt-dlp}.json` 존재.

인스타 릴스 (`reel`, `/p/` 단일 영상 포함)

- `video.mp4`, `cover.*`, `contact-sheet.jpg`, `scenes.json` 존재. `duration`이 있어야 한다. `keyframes/`에는 장면 대표(`scene-NN.jpg`, 장면마다 1장)와 새 자막이 나온 프레임(`scene-NN-tSS.SS.jpg`, 없을 수 있음)이 있어 파일 수가 `scene_count`보다 많아도 정상이다.
- `media[0]`: `speech`(false면 음악·무음이라 화면 자막(OCR)이 핵심 텍스트, null이면 전사 생략), `scene_count`, `width`×`height`.
- `transcript.srt`는 `speech: false`면 빈 파일이 정상이다.

보고 형식: stem마다 한 줄. `stem | format | 게시일(published/collected) | 본문 N문단 또는 캡션 유무 | 이미지·슬라이드 N | 영상(상태, speech, 장면 수) | OCR with_text/count | 협찬 표기 | 이상 항목`. 이상 없으면 "이상 없음"이라고 쓴다.

## 6. 다음 단계

점검을 통과한 stem은 `write-wiki` 스킬로 넘긴다("이 stem 위키 써줘"). 점검에서 나온 이상 항목(게시일 수집일 대체, 이미지 원본 아님, 동영상 썸네일만 등)을 함께 전달한다. 사용자가 수집만 요청했으면 stem 목록과 점검 결과만 보고하고 위키 작성 여부를 묻는다.

## 7. Notion 큐

Notion DB `인플루언서 협찬 게시물`(data source `collection://4316150b-f13c-8182-8ffe-000ba60b8a38`)에서 큐를 읽는다. Notion에 쓰는 것은 상태 속성 4개(`수집 상태`·`위키 stem`·`게시일`·`실패 사유`)뿐이고 절차는 write-wiki 8절이다. 다른 속성·본문·DB 스키마는 바꾸지 않는다.

실제 값 형태 (2026-12-10 조회, 57행):

| 속성 | 타입 | rows 응답 값 |
|---|---|---|
| `이름/채널` | title | 문자열. 마크다운 이스케이프돼 온다(`dalcom\_cat`). `parse_notion_meta`가 푼다(`scripts/ingest.py` `unescape_md`) |
| `번호` | number | 정수. 같은 번호에 블로그·인스타 행이 따로 있다 |
| `링크` | url | URL 1개. 셀 하나에 여러 개 들어간 행은 없었다 |
| `게시물 유형` | select | `블로그` / `인스타` |
| `경로` | select | `네이버 카페` / `김형록 지인` / `쇼핑커넥트`. 비면 키가 없다 |
| `협찬 수량` | number | 정수. 비면 키가 없다 |
| `협찬 제품 태그` | multi_select | JSON 배열 문자열(`"[\"EG200\",\"MG200\"]"`). parse_notion_meta가 그대로 받는다 |
| `수집 상태` | select | `미수집` / `수집완료` / `위키완료` / `실패` |
| `위키 stem`, `실패 사유` | text | 문자열. 비면 `""`. 이름처럼 이스케이프돼 온다(`easy\_meal\_`) |
| `게시일` | date | `date:게시일:start`(`YYYY-MM-DD`). 비면 이 키가 없다 |
| `url` | (행 페이지) | `https://app.notion.com/p/{32자리 hex}` |

1. 연결된 Notion 도구에서 `fetch`로 위 데이터 소스의 스키마를 확인한 뒤 `query_data_sources`(`notion-query-data-sources`)의 rows 모드로 읽는다. 한 번에 최대 100행이므로 한도에 닿으면 `게시물 유형`과 `번호` 범위로 나눠 빠짐없이 조회한다.
   ```json
   {"data": {"mode": "rows", "data_source_url": "collection://4316150b-f13c-8182-8ffe-000ba60b8a38",
             "sort": [{"property": "번호", "direction": "ascending"}], "limit": 100}}
   ```
   미수집 행만 볼 때는 `data`에 아래 `filter`를 더한다. `실패` 행은 빠지므로 재시도할 때는 쓰지 않는다. Notion 값은 실제보다 늦을 수 있으니 최종 판정은 3단계 `--check`로 한다.
   ```json
   {"type": "group", "operator": "and", "filters": [{"type": "property", "property": "수집 상태",
    "propertyType": "select", "operator": "enum_is", "value": {"type": "exact", "value": "미수집"}}]}
   ```
2. `mkdir -p .queue`로 로컬 큐 폴더를 준비한다. 조회한 행들을 `{"results": [...]}` 형태로 `.queue/notion-rows.json`에 저장하고 플랫폼별 JSONL로 바꾼다. 행 객체를 그대로 `notion_meta`로 넣는다(`링크`는 무시되고 `url` = 행 페이지 URL이 `notion_url`이 된다). `.queue/`는 git에서 제외된다.
   ```bash
   uv run python - <<'EOF'
   import json, sys; from pathlib import Path; sys.path.insert(0, "scripts"); from ingest import parse_url
   rows = json.loads(Path(".queue/notion-rows.json").read_text())["results"]
   out = {"blog": [], "insta": []}
   for r in rows:
       link = (r.get("링크") or "").strip()
       try:
           p = parse_url(link)["platform"]
       except ValueError:
           print("확인 필요(링크 없음·여러 개·미지원):", r["url"], repr(link)); continue
       if {"블로그": "blog", "인스타": "insta"}.get(r.get("게시물 유형")) != p:
           print("확인 필요(게시물 유형 ≠ 링크):", r["url"], link)
       out[p].append(json.dumps({"url": link, "notion_meta": r}, ensure_ascii=False))
   for p, lines in out.items():
       Path(f".queue/{p}.jsonl").write_text("\n".join(lines) + "\n"); print(p, len(lines))
   EOF
   ```
   "확인 필요" 행은 큐에 넣지 않고(유형 불일치는 넣되) 행 URL과 함께 사용자에게 보고한다. 링크를 추측해 고치지 않는다. 같은 게시물이 두 행에 있으면 `--check` 결과의 같은 stem으로 드러나니 함께 보고한다.
3. 상태 확인: `uv run python scripts/ingest.py --check --batch .queue/blog.jsonl` (인스타도 같게). 상태별 개수와 `실패` 행의 마지막 사유를 사용자에게 보여 준다. 네트워크·쓰기 없음.
   - `위키완료`·`수집완료`는 `--batch`에서 skip된다. `실패`는 `--batch`가 다시 시도하므로, 4절 기준(같은 사유 반복 등)으로 이번에 빼기로 했으면 `--check --json` 결과에서 빼고 큐를 다시 쓴다.
   - `URL 오류`는 2단계에서 걸러졌어야 한다. 나오면 해당 행을 보고한다.
4. 수집: 3절 일괄 모드로 블로그 큐 먼저, 인스타 큐는 나중에 10건 단위로. 사용자가 "N개 처리"라고 했으면 `--limit N`(10 초과면 10씩 나눔). 인스타 배치 사이에는 사용자 지시를 받는다.
5. 마무리: 배치 뒤 `--check`를 다시 돌려 보고하고, 5절 점검 → write-wiki 8절대로 `수집완료`·`실패`를 Notion에 기록 → 6절 write-wiki로 넘긴다.
