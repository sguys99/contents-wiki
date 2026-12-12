# 수집·위키·사이트 구조 지도

> 어느 파일을 어느 스크립트가 만들고, 세부 기준이 어디 있는지 찾는 지도다. 2026-12-11 `docs/plan.md` 5·6절을 현재 구현에 맞춰 줄였다.
> 세부 규칙은 각 스크립트 맨 위 docstring이 기준이다. 필요한 스크립트의 docstring만 읽는다: `awk 'NR==1,/^"""$/' scripts/fetch_blog.py`

## 1. 수집 경로

| 대상 | 1차 | 폴백 | 기준 |
|---|---|---|---|
| 네이버 블로그 | requests로 `m.blog.naver.com/PostView.naver` → `.se-main-container` 파싱 | Playwright(시스템 Chrome, 헤드리스) 렌더 후 같은 파서 | `scripts/fetch_blog.py` |
| 블로그 본문 동영상 | 네이버 VOD 재생 API(vid + 매번 새 inkey), 최대 해상도 MP4 | 실패하면 썸네일만 두고 `status: thumbnail-only` | `fetch_blog.py` "본문 동영상" |
| 인스타 `/p/` (캐러셀·단일) | gallery-dl | yt-dlp (Playwright 3차는 만들지 않음) | `scripts/fetch_insta.py` |
| 인스타 `/reel/` | yt-dlp | gallery-dl | `fetch_insta.py` |
| 진입점 | URL 정규화 → fetch → 게시일 KST → stem → process_media → disclosure_hint → meta.json | 실패 시 `raw/_failed.md` 한 줄 | `scripts/ingest.py` (fetcher 계약 포함) |

## 2. raw 파일과 만드는 곳

| 파일 | 만드는 곳 | 메모 |
|---|---|---|
| `meta.json` | ingest.py | 키는 frontmatter와 맞춤(schema.md 4절) |
| `content.md`, `images/NNN.*`, `page-full.png` | fetch_blog.py | 블록 = 원문 문단, 마커는 문단 수에서 제외 |
| `video-NN/` (`video.mp4`, `thumbnail.jpg`) | fetch_blog.py | 블로그 본문 동영상 단위 |
| `caption.txt`, `images/NN.*`, `video.mp4`, `cover.*`, `slide-NN/video.mp4`, `source/{tool}.json` | fetch_insta.py | 도구 메타에서 헤더·쿠키를 지우고 저장 |
| 영상 단위마다 `audio.m4a`, `transcript.srt`, `scenes.json`, `keyframes/`(대표 + 자막 프레임 `scene-NN-tSS.SS.jpg`), `clips/`(git 미추적), `contact-sheet.jpg` | process_media.py | 영상 단위 = `video.mp4`가 있는 폴더 |
| `ocr.json` (게시물 폴더에 하나) | process_media.py | 검색·협찬 감지 보조용. 인용 전엔 이미지를 직접 본다 |

## 3. 위키 쪽

| 대상 | 만드는 곳 | 기준 |
|---|---|---|
| 게시물 골격, 인플루언서 허브 생성·연결 | `scripts/new_post.py` | schema.md, templates.md 1절 |
| `index.md`(요약, 종합 페이지, 게시물 표, 협찬 표기 없는 게시물, 위키 미작성, 수집 실패), 허브 auto 구역 | `scripts/build_index.py` | templates.md 4절 |
| 완료 게이트 L1~L30 | `scripts/lint_wiki.py` | schema.md 5절 |
| create-content 초안 점검 | `scripts/check_draft.py` | `docs/create-content-design.md` |
| 공용 frontmatter·페이지·auto 마커 | `scripts/wiki_common.py` | |

## 4. 웹 위키 (`site/`)

`wiki/`·`outputs/*/draft.md`·`raw/` 미디어를 읽기만 해서 `site/dist`를 만든다. 순서는 `site/scripts/build.mjs` 머리 주석, 명세는 `docs/web/spec/06-build-media-deploy.md` 3절. 각 스크립트의 머리 주석이 기준이다.

| 단계 | 만드는 곳 | 결과 |
|---|---|---|
| 1 lint | `scripts/lint_wiki.py`(`uv run --no-project`) | 위키 오류면 중단 |
| 2·7 점검 | `site/scripts/check.mjs --pre` / `--post` | 링크·임베드·스키마·주소 표(E1~E8) / 생성 페이지·인용·내부 링크·미디어·데이터 파일·검색·그래프 |
| 3 미디어 | `site/scripts/media.mjs` (`--plan`, `--publish`) | `site/.cache/media/` 파생본, `src/data/media-manifest.json`, 6b에서 쓰인 것만 `dist/m/` |
| 4 글꼴 | `site/scripts/fonts.mjs` → `subset_fonts.py` | `src/assets/fonts/subset/` |
| 5 그래프 | `site/scripts/graph-layout.mjs --check` | 배치 재현성 확인(파일은 astro가 만든다) |
| 6 astro | `astro build --force` | 평문 `dist/`(페이지 `/p/{h}/`, `_data/*.vpe`) |
| 8 암호화 | `site/scripts/encrypt.mjs` | 본문·데이터를 VPE1 봉투로(`site/.env`·secret의 `VP_SITE_PASSWORD`, `site/crypto/kdf.json`) |
| 9 배포물 검사 | `site/scripts/audit-dist.mjs` | 금지 문자열·확장자·복호화 왕복 |
| 배포 | `.github/workflows/site.yml` | `site/dist` → Pages 아티팩트 → GitHub Pages. 캐시 유지 `site-cache-keepalive.yml` |

- 손으로 돌리는 것: `product-photos.mjs`(references/가 있는 PC에서 제품 사진 축소본), `new-salt.mjs`(비밀번호 변경, spec 05 7절), `new-path-salt.mjs`(모든 주소가 바뀜, 유출 의심 때만), `graph-fixture.mjs`(성능 측정용).
