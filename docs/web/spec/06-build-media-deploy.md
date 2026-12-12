# 06 빌드·미디어·배포·성능 예산

> Phase 7-5 상세 명세. 구현 작업: 7-6(Astro 프로젝트·버전 고정·빌드 순서), 7-7(미디어 파이프라인·캐시·글꼴 서브셋·용량 실측), 7-13(Actions·public 레포 워크플로·Pages), 7-14(Obsidian 제외·운영 문서). 검증: 8-7(성능), 8-8(운영 리허설).
> 기준: `docs/web/decisions.md` W1·W2·W3·W7·W8·W16·W17·S7·D3, `docs/web/design.md` 7.6, `DESIGN.md` Typography·Assets, CLAUDE.md 운영 규칙 1·8·12.
> 버전·한도 근거: npm 레지스트리(`npm view`, 2026-12-12), Context7 `/withastro/docs`·`/withastro/astro`(CHANGELOG), `/lovell/sharp`·`/websites/sharp_pixelplumbing`, `/github/docs`·`/websites/github_en_pages`(Pages 한도·사용자 워크플로), `/websites/github_en_actions`(캐시·러너·아티팩트 한도), `/websites/github_en_rest`(디스패치·아티팩트 API), `/actions/upload-artifact`, `/actions/download-artifact`, `gh api`로 읽은 `actions/upload-pages-artifact`·`actions/deploy-pages` `action.yml`(5.4).

## 1. 목적과 범위

Astro 정적 빌드, 원본 미디어를 웹용 파생본으로 바꾸는 파이프라인, CI 캐시, 페이지 주소 생성(W17), public 레포 워크플로를 거친 Pages 배포(W16), 페이지별 성능 예산을 정한다. 데이터 형식은 03, 암호화는 05가 정한다. 사이트 빌드는 `wiki/`·`raw/`·`outputs/`를 읽기만 한다(운영 규칙 1).

## 2. 실측 (2026-12-12, 이 레포, Apple M5 10코어)

| 항목 | 값 | 명령 |
|---|---|---|
| raw 전체 (작업 폴더) | 2.7GB, 파일 2,258개 | `du -sh raw`, `find raw -type f \| wc -l` |
| raw LFS 추적 | 1,588파일, 1.96GB (jpg 1,343, mp4 70, png 63, gif 46, m4a 44, webp 22) | `git lfs ls-files -n` 크기 합 |
| 그중 장면 클립(git 미추적) | 384파일 913MB는 LFS 밖. LFS 안 mp4 70 = `video.mp4` 54 + 파일럿 1건 클립 16 | `find raw -path '*/clips/*'` |
| 게시물 이미지 `images/` | 839장 1,205MB(=W2 "1.15GB", 이진 단위), 최대 17.0MB, GIF 46장 252MB | LFS 목록에서 `/images/` |
| 영상 `video.mp4` | 54개 455.5MB(=W2 "435MB" 이진 단위), 최대 38.8MB(W2 "37MB"), 총 길이 1,501초, 짧은 변 1080 30개·720 17개·그 밖 7개 | 위 + meta.json `media[]` |
| 키프레임·자막 프레임 | 384 + 120장, 71MB | `keyframes/` |
| `page-full.png` | 35장 150MB, 폭 390px, 높이 4,864~33,600px(합 504,317px) | PNG 머리 읽기 |
| 블로그 영상 `thumbnail.jpg` | 34장 24MB | |
| 소재 보드 항목 | 1,351(블로그 이미지 721, 슬라이드 106, 영상 슬라이드 표지 12, 릴스 표지 8, 키프레임 384, 자막 프레임 120) | `docs/web/mockups/data/board.json` |
| 제품 사진 임베드 | 고유 21장(`![[references/img/...]]`) | `grep -rhoE '!\[\[references/[^]\|\\]*' wiki \| sort -u` |
| 로컬 도구 | Node 24.18.0, npm 11.16.0, ffmpeg 9.0.2(libx264, libsvtav1), cwebp 1.6.0, git-lfs 3.7.1 | `--version` |

## 3. 버전 고정과 프로젝트 구성 (7-6)

| 항목 | 고정 값 | 근거 |
|---|---|---|
| Node | **24.18.0** (`site/.nvmrc`, `engines.node: ">=24.18.0 <25"`) | 로컬 실측값. Astro 7.5.1 `engines.node >=22.23.4`(npm), 홀수 버전 미지원(Astro 설치 문서) |
| npm | 11.16.0 (`packageManager: "npm@11.16.0"`), `package-lock.json` 커밋, CI는 `npm ci` | |
| `astro` | **7.5.1** (`^` 없이 정확히) | 2026-12-12 `npm view astro@latest version`. Context7 CHANGELOG는 7.4.13까지 보였고 레지스트리가 더 새로움. Astro 7은 Vite 8, Zod 4 |
| `@astrojs/markdown-remark` | 7.4.0 | Astro 7 기본 처리기가 Sätteri라 remark 플러그인은 `unified()` 처리기와 이 패키지가 필요(Astro v7 업그레이드 문서) |
| `sharp` | 0.35.6 (libvips 8.18.8, aom 3.15.3, libwebp 1.6.0 포함) | 레지스트리 최신, 2026-12-12 실측에 쓴 버전 |
| ffmpeg | 버전 고정하지 않음. 실행 버전을 미디어 목록(`index.json`)에 기록 | CI는 Ubuntu 패키지, 로컬은 Homebrew. 파일명은 원본 해시로 정해서 인코더 차이가 이름을 바꾸지 않음(4절) |
| 업데이트 | 버전은 사용자 승인으로만 올린다. 올리면 빌드 → 8-1 표본 비교 → 배포 | |

```js
// site/astro.config.mjs (요지)
export default defineConfig({
  site: process.env.VP_SITE ?? "https://sguys99.github.io",
  base: process.env.VP_BASE ?? "/contents-wiki-site",       // public 레포 이름(W16, 7-13 확정)
  output: "static", trailingSlash: "always",
  build: { format: "directory", assets: "_astro" },
  markdown: { processor: unified({ smartypants: false, remarkPlugins: [vpWiki] }) }, // 03 4절
});
```

- 사이트 안 모든 주소는 `import.meta.env.BASE_URL`로 만든다(페이지, `/_data/`, `/m/`). 주소: `https://sguys99.github.io/contents-wiki-site/`.
- `.gitignore`에 더할 것: `site/node_modules/`, `site/dist/`, `site/.astro/`, `site/.cache/`, `site/src/data/media-manifest.json`(생성 파일).
- `site/`는 LFS 대상이 아니다(`.gitattributes`는 `raw/**`만, `git check-attr filter`로 확인). W8 제품 사진 축소본도 일반 git으로 커밋한다. CI는 LFS 없이 체크아웃하므로 LFS로 두면 포인터만 받는다.

빌드 순서(`npm run build`, CI·로컬 같음):

| 단계 | 명령 | 하는 일 | 실패 조건 |
|---|---|---|---|
| 1 | `uv run python scripts/lint_wiki.py` | 위키 완료 게이트 | 오류 1개 이상 |
| 2 | `node scripts/check.mjs --pre` | 03 9절 E1~E5, 경로 표 만들기와 E8(해시 충돌·`pathSalt`) | 오류 |
| 3 | `node scripts/media.mjs` | 4절 파생본, `media-manifest.json` | 원본 없음, 예산 초과(4.4) |
| 4 | `node scripts/fonts.mjs` | 8절 글꼴 서브셋 | |
| 5 | `node scripts/graph-layout.mjs --check` | 04 3절 배치, 두 번 계산 비교(E9) | 다름 |
| 6 | `astro build` | `dist/`, 개별 페이지는 `dist/p/{h}/` | zod·변환기 오류 |
| 7 | `node scripts/check.mjs --post` | E6·E7, 페이지 수, E8 출력 경로 | 오류 |
| 8 | `node scripts/encrypt.mjs` | 05: `<main>`·데이터 암호화, `dist/m/`에 쓰인 파생본만 복사 | 비밀번호 없음 |
| 9 | `node scripts/audit-dist.mjs` | 05 9절 금지 목록 | 1건 이상 |
| 10 | `node scripts/bundle.mjs` | `site-bundle.tar` + SHA-256(5.4 흐름 1) | 링크 있음 |

페이지 주소(W17, 03 2.1): 개별 페이지는 `site/src/pages/p/[h].astro` 하나가 만들고, `h`는 `site/src/lib/routes.ts`가 `site/crypto/paths.json`의 `pathSalt`로 계산한다. 고정 페이지 11개(`/`, `/login/`, `/posts/`, `/influencers/`, `/products/`, `/overviews/`, `/drafts/`, `/board/`, `/graph/`, `/guide/`, `/404.html`)만 `src/pages/`에 이름 있는 파일로 둔다. `paths.json`은 private 레포에 커밋하고(비밀번호와 달리 CI secret이 아님, private 레포가 보호), `dist/`에는 들어가지 않는다(05 9절 A4).

## 4. 미디어 파이프라인 `site/scripts/media.mjs` (7-7)

### 4.1 원본과 id

- 원본: 위키가 있는 stem(57)의 raw 폴더에서 `images/*`, `cover.*`, `keyframes/*`(자막 프레임 포함), `thumbnail.jpg`, `video.mp4`(루트·`video-NN/`·`slide-NN/`), `page-full.png`. 그리고 `site/src/data/product-photos.json`에 있는 제품 사진 축소본. `contact-sheet.jpg`, `clips/`, `audio.m4a`, `source/`는 쓰지 않는다.
- 원본 해시: LFS 포인터의 `oid sha256`(`git lfs ls-files -l`). 객체를 내려받지 않아도 알 수 있어 CI가 무엇을 다시 만들지 LFS 없이 정한다. LFS가 아닌 파일은 내용 SHA-256.
- 미디어 id: `sha256(oid + "\0" + 레시피 이름 + 레시피 버전)`의 앞 20자(80비트). 공개 파일명은 `/m/{id}-{변형}.{확장자}`(예: `3f9c…e1-960.avif`). 원래 파일명·경로·stem은 이름에 들어가지 않는다(05 9절). 레시피(아래 표의 값)를 바꾸면 버전을 올리고, id가 바뀌어 브라우저 캐시도 자연히 갈린다.

### 4.2 레시피

| 종류 | 변형 | 설정 |
|---|---|---|
| 게시물 사진(블로그 이미지, 슬라이드, 릴스 표지, 영상 표지) | AVIF 480·960·1600, WebP 480·960 | sharp `autoOrient: true`, `resize({ width, withoutEnlargement: true })`, AVIF `quality 50, effort 4, chromaSubsampling "4:2:0"`, WebP `quality 75, effort 4`. 원본 폭이 앞 단계 이하이면 그 단계를 만들지 않는다(900px 원본 → 480, 900). 메타데이터는 쓰지 않음(sharp 기본) |
| 키프레임·자막 프레임 | AVIF 480·960, WebP 480 | 같은 설정. 보드 칸과 크게 보기용 |
| 움직이는 GIF(프레임 2개 이상) | MP4 루프(폭 ≤ 960, 소리 없음) + 첫 프레임 정지 화면(키프레임과 같은 변형) | `<video autoplay muted loop playsinline>`, 움직임 줄이기 설정이면 자동 재생 안 함. 프레임 1개 GIF는 사진으로 처리 |
| 영상 `video.mp4` | `{id}-720.mp4` 1개 + 포스터 | libx264 High, `-preset slow -crf 28 -maxrate 1200k -bufsize 2400k`, 짧은 변 ≤ 720(확대 안 함), `yuv420p`, 소리 있으면 AAC 96k 스테레오, `-movflags +faststart -map_metadata -1 -nostdin`. 회전 메타데이터는 ffmpeg 자동 회전으로 펴서 저장. 포스터는 새로 만들지 않고 블로그 `thumbnail.jpg` → 릴스 `cover.jpg` → 장면 1 키프레임 순으로 그 사진의 파생본을 쓴다 |
| 게시물 원형 썸네일(그래프 별자리, 04 §13) | `{id}-d160.webp` 1개 (`disc@1`) | 게시물 대표 이미지에서 160×160 가운데 자르기, WebP `quality 72`. 1장 약 6KB, 57건 400KB 이하. 그래프 첫 그림 뒤에 지연 로드 |
| `page-full.png` | 세로 2,048px 타일 WebP | 폭 390 그대로, `quality 70`. 타일 수는 상세 JSON 섬의 `page_full.tiles`(03 6.5). 보기 화면이 열릴 때 지연 로드 |
| 제품 사진(W8) | AVIF 480·960·1600, WebP 480·960 | `site/scripts/product-photos.mjs`를 `references/`가 있는 PC에서 실행해 결과를 `site/src/assets/products/`에 커밋. CI는 `references/`가 없으므로 커밋된 축소본을 원본으로 쓴다 |

- `<picture>`: `<source type="image/avif" srcset="…-480.avif 480w, …-960.avif 960w, …-1600.avif 1600w">` + `<img src="…-960.webp" srcset="…-480.webp 480w, …-960.webp 960w" width height loading="lazy" decoding="async">`. 첫 화면 사진(홈 첫 사진, 게시물 대표 이미지 1장)만 `loading="eager" fetchpriority="high"`. AVIF를 못 읽는 브라우저는 WebP 960까지만 받는다. 1600 WebP를 만들지 않아 실측 기준 약 36MB를 줄였다(4.4).
- 실패 처리: 원본 없음은 E2(03 9절)로 빌드 실패. sharp가 읽지 못하는 이미지(`failOn: "warning"` 기본)는 그 파일만 실패 목록에 올리고 빌드 실패. 파일 하나가 50MB를 넘으면 실패.

### 4.3 캐시와 바뀐 것만 다시 만들기

- 파생본 저장소: `site/.cache/media/{id}-{변형}.{확장자}` + `site/.cache/media/index.json`(`{id: {kind, oid, recipe, variants: {변형: {w, h, bytes}}, tools: {sharp, ffmpeg}}}`).
- `media.mjs --plan`: 필요한 id 목록과, 그중 캐시에 없는 id의 원본 raw 경로를 출력한다(LFS 내려받기 없이). 출력 `site/.cache/media-plan.txt`(id 정렬 목록)는 CI 캐시 키에 쓴다.
- 본 실행: 캐시에 없는 id만 만든다. 이미지는 동시 작업 = CPU 수, 영상은 2개씩. 끝나면 목록에 없는 id 파일을 지워(정리) 캐시가 계속 커지지 않게 한다.
- `encrypt.mjs`가 페이지·데이터에서 실제로 쓰인 변형만 `dist/m/`로 복사한다.

### 4.4 미디어 예산

예산(design.md 7.6): 미디어 합계 **500MB 이하**(Pages 사이트 1GB 한도의 절반), 파일 하나 **50MB 이하**. 측정은 2026-12-12 표본 인코딩.

| 종류 | 수 | 근거 | 예상 크기 |
|---|---|---|---|
| 영상 | 54 | **실측**: 4.2절 설정으로 54개 전부 인코딩 → 169.5MB(원본 455.5MB), 가장 큰 파일 11.0MB, M5에서 275초(이미지 작업과 동시) | 170MB |
| 게시물 사진(GIF 제외) | 801 | **표본 실측**: 보드 항목 6개 중 1개(138장), 평균 AVIF 480 12.7KB·960 33.7KB, WebP 480 19.7KB·960 53.1KB, 1600은 38%만 생성되고 AVIF 75.7KB | 119MB |
| 키프레임·자막 프레임 | 504 | 표본 83장: AVIF 480 15.9KB·960 34.5KB, WebP 480 23.1KB | 37MB |
| 움직이는 GIF | 46 | 추정(원본 252MB, 7-7에서 실측) | 25MB 이하 |
| `page-full` 타일 | 약 246 | 타일 1장 실측 39KB | 10MB |
| 그래프 원형 썸네일 | 57 | 1장 약 6KB 추정 | 0.4MB |
| 제품·사이트 사진 | 21 + 5 | 시안 사진 5장 612KB 기준 추정 | 5MB 이하 |
| **합계** | | | **약 366MB (예산의 73%)** |

- 예산을 넘으면 이 순서로 줄인다: (1) 키프레임 960 변형 생략(약 17MB), (2) 영상 `-crf 30`, (3) 게시물 사진 1600 생략(약 23MB). 바꾸면 레시피 버전을 올리고 이 표를 고친다.
- 사이트 전체: 미디어 + HTML·JS·CSS·데이터(약 10MB 추정) + 글꼴(0.65MB) ≈ 380MB. 상한 600MB(Pages 1GB 한도, GitHub 문서 "Published GitHub Pages sites may be no larger than 1 GB"). 다만 지금 넘겨주기 방식(5.4)은 private 아티팩트 저장 500MB(GitHub Free) 안에 번들이 들어가야 하므로 **450MB를 넘기 전에** 5.4 "한도와 크기"의 미디어 분리 방식으로 바꾼다.

## 5. CI (GitHub Actions, W7) (7-13)

### 5.1 트리거와 실행 환경

- 워크플로 `.github/workflows/site.yml`(소스 레포 `contents-wiki`): `push`(브랜치 `main`, 경로 `wiki/**`, `outputs/**`, `site/**`, `.github/workflows/site.yml`) + `workflow_dispatch`(입력 `bundle_release`, 5.5). `concurrency: { group: site-deploy, cancel-in-progress: false }`(번들 아티팩트가 동시에 둘 생기지 않게, 5.4). 최상위 `permissions: contents: read`, 디스패치 잡만 `actions: write`.
- public 레포 `contents-wiki-site`의 `deploy.yml`은 5.4. public 레포 실행은 과금되지 않는다(Actions 문서: public 레포는 청구 시간 없음).
- 러너 `ubuntu-24.04`: private 레포 표준 러너는 2 CPU, 8GB RAM, SSD 14GB, 작업당 6시간(GitHub Actions 문서). `timeout-minutes: 240`.
- 외부 액션은 7-13에서 커밋 SHA로 고정한다(태그가 아니라 SHA).
- 비밀값: private에 `VP_SITE_PASSWORD`(05 3절)·`SITE_DISPATCH_TOKEN`, public에 `SOURCE_ARTIFACT_TOKEN`(5.4 표). 로그에 출력하지 않는다.

### 5.2 단계

1. `actions/checkout`: `lfs: false`, `fetch-depth: 1`. LFS 파일은 포인터만 받는다.
2. Node(`site/.nvmrc`)와 npm 캐시, `npm ci`. `ffmpeg -version`이 없으면 `apt-get install ffmpeg`. uv로 `lint_wiki.py`(LFS 없이 돈다, 03 9절).
3. `node scripts/media.mjs --plan` → `media-plan.txt`, 다시 만들 원본 목록 `lfs-need.txt`.
4. 캐시 복원(5.3).
5. `lfs-need.txt`가 비어 있지 않으면 `git lfs pull --include="<목록>"`으로 그 원본만 받는다. 새 게시물 1건이면 수십 MB다.
6. 3절 빌드 순서 3~10단계.
7. 번들 아티팩트 올리기와 public 워크플로 디스패치, 배포 결과 기다리기(5.4).

### 5.3 캐시

| 캐시 | 경로 | 키 | 복원 키 |
|---|---|---|---|
| 미디어 파생본 | `site/.cache/media/` | `media-v1-${{ hashFiles('site/.cache/media-plan.txt') }}` | `media-v1-` |
| LFS 객체 | `.git/lfs/objects/` | `lfs-v1-${{ hashFiles('site/.cache/lfs-oids.txt') }}`(받은 객체 oid 목록) | `lfs-v1-` |

- 원본이 그대로면 미디어 캐시 키가 정확히 맞아 저장도 하지 않는다. 원본이 바뀌면 이전 캐시를 복원해 빠진 것만 만들고 새 키로 저장한다.
- LFS 객체 캐시는 미디어 캐시가 사라졌거나 레시피 버전을 올려 전부 다시 만들 때 1.96GB를 다시 받지 않게 한다.
- 한도: 레포당 캐시 10GB, 7일 동안 접근이 없는 항목은 지워진다(GitHub Actions 문서). 예상 크기 미디어 약 370MB + LFS 최대 1.96GB.
- 7일 규칙 대응: `.github/workflows/site-cache-keepalive.yml`이 `schedule`(5일마다)로 두 캐시를 복원만 한다. 복원은 Actions 캐시 전송이라 LFS 대역폭을 쓰지 않는다.
- LFS 대역폭(W7, GitHub Free 월 10GB): 평소 빌드는 새 원본만 받는다. 캐시를 모두 잃은 경우의 최악 1.96GB/회. 한 달 사용량이 8GB를 넘으면 그달 남은 배포는 5.5 로컬 빌드로 한다.

### 5.4 배포 (W16: 커밋 없이 아티팩트로 넘겨주기)

빌드 결과물을 어느 레포에도 커밋하지 않는다. private 레포 CI가 만든 암호화 번들을 public 레포 워크플로가 받아 Pages 아티팩트로 배포한다. public 레포 `sguys99/contents-wiki-site`(가칭, 7-13에서 만듦)에는 `.github/workflows/deploy.yml` 하나만 둔다. 액션 이름·버전·입력·권한은 2026-12-12 확인: Context7 `/actions/upload-artifact`(v7.0.2), `/actions/download-artifact`(v8.0.2, `github-token`·`repository`·`run-id`·`artifact-ids`), `/websites/github_en_pages`(사용자 워크플로, 권한), `/websites/github_en_rest`(workflow dispatch, 아티팩트 삭제, fine-grained PAT 권한), `/websites/github_en_actions`(한도), 그리고 `gh api`로 읽은 `actions/upload-pages-artifact` v5.0.0 `action.yml`, `actions/deploy-pages` v5.0.1 `action.yml`.

#### 고른 방식과 이유

| 안 | 내용 | 판단 |
|---|---|---|
| **(a) 아티팩트 + 디스패치** | private이 번들을 private 아티팩트로 올리고 public 워크플로를 `workflow_dispatch`로 부른다. public은 읽기 전용 토큰으로 그 아티팩트를 받아 Pages 아티팩트로 다시 올리고 배포한 뒤 지운다 | **채택.** public 쪽 토큰이 private 레포의 Actions 읽기만 갖고 소스 코드(Contents)는 못 읽는다. 번들이 public에 머무는 시간이 배포 몇 분 |
| (b) public 레포 릴리스·브랜치에 올림 | private이 public 레포에 릴리스 자산이나 브랜치로 push | 탈락. 지울 때까지 누구나 파일 목록과 번들을 받을 수 있고, private 토큰에 public Contents 쓰기가 필요 |
| (c) private 릴리스 자산을 public이 받음 | public이 private 레포 Contents 읽기 토큰으로 자산을 받음 | 탈락. 토큰이 새면 private 레포 소스(raw·실명)까지 읽힌다 |
| `upload-pages-artifact`를 public에서 그대로 사용 | | 쓰지 않는다. 이 액션은 `tar ... -cvf`로 묶어 **모든 파일 이름을 로그에 출력**한다(v5.0.0 `action.yml`). public 레포 로그는 누구나 본다 |

#### 흐름

1. private `site.yml` 빌드 잡(3절 1~10단계) 끝, `bundle.mjs`가 GNU tar(macOS 로컬은 `gtar`)로 묶는다: `tar --create --file site-bundle.tar --directory site/dist --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner .`(`-v` 없음). 링크(심볼릭·하드)가 있으면 실패(Pages 요구), 점으로 시작하는 파일은 05 9절 A1에서 이미 0. `sha256sum`을 출력값으로.
2. `actions/upload-artifact@v7`: `name: site-bundle`, `path: site-bundle.tar`, `retention-days: 1`, `compression-level: 0`(암호문·미디어라 압축 이득 없음), `if-no-files-found: error`. 출력 `artifact-id`.
3. 디스패치 잡(`needs: build`): `gh api -X POST repos/sguys99/contents-wiki-site/actions/workflows/deploy.yml/dispatches -f ref=main -f inputs[run_id]=… -f inputs[artifact_id]=… -f inputs[sha256]=…`(토큰 `SITE_DISPATCH_TOKEN`). 응답의 `workflow_run_id`로 `gh run watch --exit-status`를 걸어 public 배포가 실패하면 private 실행도 실패로 끝낸다. 응답에 run id가 없으면(구 API 동작) `event=workflow_dispatch`·시작 시각으로 찾는다(7-13 확인).
4. 성공하면 private 아티팩트를 바로 지운다(`DELETE /repos/{owner}/{repo}/actions/artifacts/{id}`, `GITHUB_TOKEN` `actions: write`). 실패하면 재시도용으로 남기고 보관 1일 뒤 사라진다.
5. public `deploy.yml`(아래 뼈대): 원본 실행 확인 → 받기 → 지문 확인 → `github-pages` 아티팩트로 올리기 → `actions/deploy-pages@v5` → 정리 잡이 `github-pages` 아티팩트를 지운다(`if: always()`).

```yaml
# contents-wiki-site/.github/workflows/deploy.yml (뼈대, 7-13에서 액션을 커밋 SHA로 고정)
name: deploy
run-name: deploy                      # 커밋 메시지 등 다른 정보를 실행 이름에 남기지 않음
on:
  workflow_dispatch:
    inputs: { run_id: { required: true }, artifact_id: { required: true }, sha256: { required: true } }
permissions: {}
concurrency: { group: pages, cancel-in-progress: false }
jobs:
  stage:
    runs-on: ubuntu-24.04
    outputs: { pages_artifact: "${{ steps.up.outputs.artifact-id }}" }
    steps:
      - run: ./verify-source-run      # gh api로 run_id가 contents-wiki의 site.yml, main, 실패 아님인지. "ok"만 출력
        env: { GH_TOKEN: "${{ secrets.SOURCE_ARTIFACT_TOKEN }}" }
      - uses: actions/download-artifact@v8
        with: { artifact-ids: "${{ inputs.artifact_id }}", path: in, run-id: "${{ inputs.run_id }}",
                repository: sguys99/contents-wiki, github-token: "${{ secrets.SOURCE_ARTIFACT_TOKEN }}" }
      - run: ./check-bundle           # sha256 일치, 링크 0, 항목 수만 출력(파일 이름 출력 금지), artifact.tar로 이름 바꿈
      - id: up
        uses: actions/upload-artifact@v7   # upload-pages-artifact v5 안의 업로드 단계와 같은 설정
        with: { name: github-pages, path: artifact.tar, retention-days: 1, if-no-files-found: error }
  deploy:
    needs: stage
    runs-on: ubuntu-24.04
    permissions: { pages: write, id-token: write }
    environment: { name: github-pages, url: "${{ steps.d.outputs.page_url }}" }
    steps: [ { id: d, uses: actions/deploy-pages@v5 } ]
  cleanup:
    needs: [stage, deploy]
    if: always()
    runs-on: ubuntu-24.04
    permissions: { actions: write }
    steps: [ { run: "gh api -X DELETE repos/${{ github.repository }}/actions/artifacts/${{ needs.stage.outputs.pages_artifact }}", env: { GH_TOKEN: "${{ github.token }}" } } ]
```

(`./verify-source-run`, `./check-bundle`은 실제 파일이 아니라 `run:` 안의 짧은 셸이다. public 레포에 스크립트 파일을 두지 않는다.)

#### 비밀값과 권한

| 이름 | 어느 레포의 secret | 무엇 | 범위·권한 | 새면 |
|---|---|---|---|---|
| `VP_SITE_PASSWORD` | private `contents-wiki` | 사이트 비밀번호(05 3절) | | 전체 복호화 |
| `SITE_DISPATCH_TOKEN` | private `contents-wiki` | fine-grained PAT, 소유자 sguys99 | 저장소: `contents-wiki-site` 하나만. 권한: Actions 읽기·쓰기(Metadata 읽기 자동). 만료 1년 이내 | public 레포 실행을 부르거나 취소·삭제할 수 있다. 배포는 흐름 5의 원본 실행 확인 때문에 private `site.yml`의 진짜 번들만 가능 |
| `SOURCE_ARTIFACT_TOKEN` | public `contents-wiki-site` | fine-grained PAT, 소유자 sguys99 | 저장소: `contents-wiki` 하나만. 권한: Actions 읽기 전용(Metadata 읽기 자동). 만료 1년 이내 | private 레포의 Actions 아티팩트(보관 1일 암호화 번들)와 실행 로그·실행 정보(커밋 메시지 포함)를 읽을 수 있다. 소스 파일은 못 읽는다 |
| `GITHUB_TOKEN` | 양쪽 자동 | | private: 빌드 잡 `contents: read`, 디스패치 잡 `actions: write`(자기 아티팩트 삭제). public: 최상위 `permissions: {}`, 잡별로 위 뼈대만 | |

- 없앤 것: 이전 설계의 `SITE_DEPLOY_KEY`(배포 레포 쓰기 deploy key)는 쓰지 않는다. public 레포에 push하는 자격이 어디에도 없다.
- `SOURCE_ARTIFACT_TOKEN` 노출 줄이기: public 워크플로 트리거는 `workflow_dispatch` 하나라 레포 쓰기 권한이 있는 사람(소유자)만 실행할 수 있고, Actions secret은 포크 PR 실행에 전달되지 않는다. private CI 로그에 비밀값을 찍지 않는다(가려지지만 쓰지도 않음).
- 만료 관리: 두 토큰 만료일을 같은 날로 맞추고 30일 전에 바꾼다. 바꾸는 절차는 7-14 README에 적는다.

#### public 레포 설정 (7-13)

- Pages: Build and deployment → Source **GitHub Actions**. 이 방식은 Jekyll을 돌리지 않으므로 `.nojekyll`이 필요 없다(GitHub Pages 문서: 브랜치에서 게시할 때만 Jekyll). 환경 `github-pages`의 배포 브랜치는 `main`만.
- Actions → General: GitHub가 만든 액션만 허용(`actions/*`), 기본 워크플로 권한 읽기 전용, **아티팩트와 로그 보관 1일**(public 레포 설정 범위 1~90일).
- 레포 내용: `.github/workflows/deploy.yml` 하나. README·`dist` 파일·스크립트를 두지 않는다.

#### 한도와 크기

- Pages 아티팩트: gzip tar, 10GB 미만, 링크 없음. 사이트 1GB 이하, 배포 10분 안(`deploy-pages` `timeout` 기본 600000ms). 사이트는 약 380MB(4.4)라 매번 전체를 올린다.
- **private 아티팩트 저장**: GitHub Free 계정 500MB(Actions limits 문서). 번들 약 380MB 하나는 들어가지만 둘이 겹치면 넘는다. 그래서 `concurrency`(5.1)로 한 번에 하나만 돌리고, 배포가 끝나면 바로 지운다(흐름 4). 번들이 **450MB**를 넘으면 이 방식으로는 위험하므로 그 전에 미디어를 public 레포 Actions 캐시(레포당 10GB)에 두고 private은 페이지·데이터와 새 미디어만 넘기는 방식으로 바꾼다(8-7에서 크기를 재고 결정). public 레포의 아티팩트·실행 시간은 과금되지 않는다.
- 05의 결정적 IV 덕분에 같은 소스면 번들 바이트가 같다. 커밋 증가량은 이제 없지만, 바뀌지 않은 파일은 브라우저·CDN 캐시가 그대로 맞고, CI·로컬 결과를 바이트로 비교할 수 있다(5.5).

### 5.5 로컬 빌드로 바꾸는 경우

- 조건: LFS 월 사용량 8GB 초과, Actions 사용 시간 부족, CI 장애.
- 방법: `site/.env`(gitignore)에 `VP_SITE_PASSWORD`, `cd site && npm ci && npm run build`(3절 1~10단계, `site-bundle.tar` 생성). 넘겨주기는 CI와 같은 길을 쓴다: `gh release create bundle-<소스 커밋 7자리> --draft --repo sguys99/contents-wiki site-bundle.tar`(private 레포의 초안 릴리스, 공개되지 않음) → `gh workflow run site.yml --repo sguys99/contents-wiki -f bundle_release=bundle-<7자리>`. 이 입력이 있으면 `site.yml`은 빌드를 건너뛰고 릴리스 자산을 받아(`GITHUB_TOKEN` `contents: read`) 흐름 1의 지문 계산부터 이어 간 뒤 초안 릴리스를 지운다(`contents: write`, 그 잡에만). 로컬 PC에는 배포 자격이 없다.
- 로컬은 raw가 이미 있어 LFS를 받지 않고, 캐시 `site/.cache/`가 PC에 남는다.
- 같은 결과 확인: 같은 소스 커밋을 CI와 로컬에서 빌드했을 때 HTML·`.vpe`가 바이트 단위로 같아야 한다(미디어는 인코더 버전 차이로 다를 수 있으나 이름은 같다).

## 6. 빌드 시간 목표

| 경우 | 목표 | 근거 |
|---|---|---|
| CI 첫 빌드(캐시 없음) | 150분 이하 | 추정. M5에서 영상 54개 275초, 사진 표본 221장 순차 297초(장당 약 1.3초) → 전체 약 25분. 2 CPU 러너는 5배 이상 느리다고 보고 2시간 안팎. 첫 빌드는 수동 실행으로 한가한 시간에 |
| CI 캐시 적중, 미디어 변화 없음 | 빌드 6분 + 넘겨주기·배포 6분 = 12분 이하 | 체크아웃·`npm ci`·lint·캐시 복원(약 370MB)·Astro 113페이지·암호화·검사. 이어서 번들(약 380MB) 올리기, public 받기·다시 올리기, Pages 배포(추정, 7-13 실측) |
| CI 새 게시물 1건(사진 40장 + 영상 1개) | 16분 이하 | 위 + 파생본 41개 |
| 로컬 첫 빌드(M5) | 30분 이하 | 위 실측의 합 + 여유 |

8-7에서 실제 시간을 재서 이 표 옆에 적는다.

## 7. 성능 예산 (8-7 Lighthouse 데스크톱, D5: 노트북·데스크톱 위주)

전송 크기(압축 후) 기준. HTML의 암호문은 압축이 거의 안 되므로 본문이 압축 전 크기로 실린다고 보고 정했다.

| 페이지 | HTML(봉투 포함) | CSS | JS | 데이터 `.vpe` | 첫 화면 이미지 | LCP | CLS |
|---|---|---|---|---|---|---|---|
| 로그인 | 15KB | 20KB | 15KB | 없음 | 연출컷 1장 200KB | 2.0초 | 0.05 |
| 홈 | 60KB | 20KB | 40KB | `posts` 40KB | 첫 사진(AVIF 1600) 250KB | 2.5초 | 0.05 |
| 게시물 | 150KB(블로그 이미지 45장 글 기준) | 20KB | 50KB(미디어 칸·복사) | 없음(JSON 섬) | 대표 이미지 1장 150KB | 2.5초 | 0.05 |
| 소재 보드 | 30KB | 20KB | 45KB | `board` 40KB + `posts` 40KB | 480 썸네일, 첫 화면 24장 지연 로드 | 3.0초 | 0.05 |
| 그래프 | 30KB | 25KB | 80KB(공통 코어 + 보기 하나 조각, 04 §13) | `graph` 60KB | 첫 그림 뒤 원형 썸네일 지연 로드(별자리) | 3.0초 | 0.05 |
| 검색(전역) | | | +10KB | `search` 200KB, 처음 열 때만 | | | |

- 글꼴(첫 방문 한 번, 이후 캐시): 8절 합계 650KB 이하. 본문 글꼴만 `preload`.
- LCP에는 복호화 시간이 들어간다. 페이지마다 PBKDF2를 다시 하지 않고(저장된 `K_enc` 사용) AES-GCM 복호화와 gzip 해제만 한다. 실측: Node WebCrypto에서 1MB 복호화 0.36ms.
- 영상은 첫 화면에서 받지 않는다(`preload="none"`, 포스터만, 시안과 같음). 재생·장면 이동 때 Range 요청으로 받는다(Pages는 Range를 지원한다고 보고 8-7에서 확인).
- 사이트 총용량 600MB 이하, 미디어 500MB 이하(4.4).

## 8. 글꼴 (S7, D3, 7-7)

| 글꼴 | 쓰는 곳 | 배포 파일 | 크기(실측) |
|---|---|---|---|
| 본문 Pretendard Variable v1.3.9 | 본문·라벨·표(S7) | 위키에 쓰인 글자만 남긴 서브셋 | 208KB |
| 한글 제목 Noto Serif KR 2.003 | 제목·인용(D3) | 같은 방식 서브셋 | 324KB |
| 영문 제목 EB Garamond 1.003 | 영문 제목 | 지금 라틴 서브셋 그대로 | 111KB |
| 합계 | | | 643KB |

- 글자 집합: `wiki/**/*.md`, `outputs/**`, `site/src/**`의 화면 문구, ASCII 전체. 2026-12-12 위키·초안 기준 1,158자(한글 976자). 측정: `pyftsubset --text-file=… --flavor=woff2 --layout-features='*'`(fonttools, 굵기 축 유지).
- 빌드 점검: 렌더된 글자 중 서브셋에 없는 글자는 경고로 목록을 낸다(시스템 글꼴로 대체됨). 새 게시물이 새 글자를 쓰면 다음 빌드의 서브셋에 자동으로 들어간다.
- Pretendard는 예약 글꼴 이름(RFN "Pretendard")이 있는 OFL이라(`site/src/assets/fonts/LICENSE-Pretendard.txt`) 서브셋하면 같은 이름으로 배포할 수 없다. 서브셋 파일의 이름 표와 CSS `font-family`를 `VP Sans`로 바꾸고 OFL 원문을 함께 싣는다. 그래서 7-7에서 `tokens.css`의 `--font-body` 첫 값과 `DESIGN.md` Typography 글꼴 이름을 함께 고친다. 대안(이름을 안 바꿈)은 공식 dynamic subset(유니코드 범위로 나눈 원본 파일 묶음)이지만 요청 수가 많아 택하지 않는다. Noto Serif KR·EB Garamond는 RFN이 없다.
- SUITE(`SUITE-Variable.woff2`, `LICENSE-SUITE.txt`)는 쓰지 않으므로 7-7에서 지운다(DESIGN.md Assets). Pretendard·Noto 전체 파일은 서브셋 입력으로 레포에 남기되 `dist/`에 싣지 않는다.

## 9. Obsidian 제외 (7-14)

`.obsidian/app.json`의 `userIgnoreFilters`에 이미 `site/`가 있다(2026-12-12 확인: `scripts/`, `.venv/`, `docs/`, `.claude/`, `site/`). `site/node_modules`, `site/dist`, `site/.cache`, `site/.astro`가 모두 이 안이라 더할 것은 없다. 7-14에서 이 상태를 확인하고, `.github/`처럼 새 폴더를 루트에 만들면 그때 더한다.

## 10. 확정된 결정

| ID | 이 문서에서 쓰는 방식 |
|---|---|
| W1 | GitHub Pages, 1GB 사이트 한도 → 미디어 500MB·사이트 600MB 예산 |
| W2 | 원본은 그대로, 파생본만 사이트에(4절) |
| W3 | Astro 정적 출력, `glob()` 로더(03) |
| W7 | Actions, 원본 해시 키 캐시(파생본·LFS), 바뀐 것만 받기, 한도 부족 시 로컬 빌드 |
| W8 | 제품 사진은 로컬에서 축소본을 만들어 `site/`에 커밋 |
| W16 | 빌드 결과물을 커밋하지 않음. private CI가 암호화 번들을 아티팩트(보관 1일)로 올리고 public 레포 `deploy.yml`을 디스패치, public은 Actions 읽기 전용 토큰으로 받아 `github-pages` 아티팩트(보관 1일)로 다시 올려 `deploy-pages`로 배포한 뒤 두 아티팩트를 지움. public 레포에는 워크플로 파일 하나. `site`·`base`는 public 레포 이름 |
| W17 | 개별 페이지 `/p/{h}/`(03 2.1), `pathSalt`는 private 레포 `site/crypto/paths.json`, 빌드 2·7단계에서 E8 |
| S7 | 본문 글꼴 Pretendard(서브셋 이름 `VP Sans`) |
| D3 | 한글 제목 Noto Serif KR |
| design.md 7.6 | 3단 폭 480·960·1600, 720p H.264 faststart + 포스터, `page-full` 타일, 내용 해시 이름, 바뀐 원본만 재생성, Obsidian 제외 |

## 11. 검증 체크리스트

| 항목 | 확인 방법 | 작업 |
|---|---|---|
| 버전 고정 | `site/package.json`에 `^`·`~` 없음, `npm ls astro` = 7.5.1, `node -v` = v24.18.0(CI 로그) | 7-6 |
| `site`·`base` | `dist` HTML의 모든 내부 주소가 `/contents-wiki-site/`로 시작(`grep -rhoE '(href\|src)="/[^"]*' dist \| grep -vc '="/contents-wiki-site/'` = 0) | 7-6, 8-1 |
| 파생본 규칙 | 표본 원본마다 변형 수·폭이 4.2절과 같음, 원본보다 큰 폭 없음, 영상 짧은 변 ≤ 720·`moov`가 앞(`ffprobe`) | 7-7 |
| 바뀐 원본만 재생성 | 캐시가 찬 상태에서 사진 1장만 바꾼 커밋 → `media.mjs` 로그 "새로 1" | 7-7, 8-7 |
| 미디어 예산 | `du -sh dist/m` ≤ 500MB, `find dist -size +50M` 0건, 4.4 표 옆에 실측 기록 | 7-7, 8-7 |
| 사이트 총용량 | `du -sh dist` ≤ 600MB, `site-bundle.tar` ≤ 450MB(5.4) | 8-7 |
| LFS 대역폭 | 캐시 적중 빌드 로그에 `git lfs pull` 없음, 새 게시물 빌드는 그 게시물 파일만 받음. GitHub 결제 화면의 월 LFS 사용량 기록 | 7-13, 8-8 |
| 캐시 유지 | 7일 넘게 push가 없어도 keepalive 뒤 빌드가 캐시 적중 | 7-13 |
| Pages 설정 | public 레포 Pages 소스 = GitHub Actions, `_astro/`·`_data/` 파일이 사이트에서 열림(`.nojekyll` 없이), 환경 `github-pages` 배포 브랜치 `main`만, 아티팩트·로그 보관 1일 | 7-13 |
| 넘겨주기 | private 실행 → public `deploy` 실행이 1회 생기고 성공하면 private도 성공. 틀린 `run_id`(다른 워크플로·다른 브랜치)로 디스패치하면 public이 원본 확인에서 실패. `sha256`을 바꾸면 실패 | 7-13 |
| 아티팩트 정리 | 배포 뒤 `gh api repos/sguys99/contents-wiki-site/actions/artifacts`의 `total_count` 0, private 쪽 `site-bundle`도 0. 결제 화면 artifact 저장 사용량 기록(500MB 한도) | 7-13, 8-8 |
| public 로그 | public 실행 로그 전체(`gh run view --log`)에 `/p/`·`/m/`·`.vpe`·`.html` 경로, stem·핸들 0건. 실행 이름이 `deploy`, 입력은 run id·artifact id·sha256뿐 | 7-13, 8-2 |
| public 레포 내용 | `git ls-tree -r HEAD` 결과가 `.github/workflows/deploy.yml` 한 줄 | 7-13, 8-2 |
| 주소 생성 | `dist/p/` 폴더 101개, 고정 페이지 11개, E8 0(03 11절) | 7-6 |
| 로컬 빌드 같은 결과 | 같은 커밋의 CI·로컬 `dist` HTML·`.vpe` `diff` 0 | 7-13 |
| 성능 예산 | Lighthouse(홈·게시물·보드·그래프) 7절 표 이하, LCP·CLS 기록 | 8-7 |
| 빌드 시간 | 6절 네 경우 실측 | 8-7 |
| 글꼴 | `dist`의 woff2 3개 합 ≤ 650KB, SUITE 파일 없음, 서브셋 누락 글자 중 한글·라틴 0(그 밖의 드문 문자 ෆ 無 秋 𓇼 등은 시스템 글꼴로 대체, 오케스트레이터 결정 2026-12-12). 650KB까지 5KB 남음: 새 글자로 넘으면 예산을 다시 정한다 | 7-7 |
| Obsidian | Obsidian 검색에 `site/` 파일이 나오지 않음 | 7-14 |
| 운영 리허설 | 새 게시물 수집 → 위키 → push → private 빌드 → public 배포 → 사이트 반영, 두 레포 아티팩트 0, 로컬 빌드 경로(5.5)도 한 번 | 8-8 |
| 토큰 범위 | `SITE_DISPATCH_TOKEN`으로 private 레포 API 호출이 403, `SOURCE_ARTIFACT_TOKEN`으로 private `contents` 읽기가 403(Actions만 됨) | 7-13, 8-2 |

## 12. 열린 질문

1. 두 fine-grained PAT(5.4 표)의 만료를 1년으로 할지 더 짧게 할지. 짧을수록 새어도 피해 기간이 짧지만 갱신을 잊으면 배포가 멈춘다. 두 토큰은 사용자가 GitHub 설정에서 직접 만들어 secret으로 넣어야 한다(7-13).
2. 첫 CI 빌드에 2시간 안팎(추정)이 걸리고 GitHub Free 계정의 Actions 사용 시간을 쓴다. 첫 빌드만 로컬(5.5)에서 하고 CI는 캐시가 찬 뒤부터 쓸 수도 있지만, CI 캐시는 CI 안에서만 채워지므로 CI 첫 빌드는 언젠가 한 번 필요하다. 첫 빌드를 언제 돌릴지 정해야 한다.

## 실측 (7-7)

2026-12-12, Apple M5 10코어, sharp 0.35.6(libvips 8.18.8), ffmpeg 9.0.2(Homebrew), 4.2절 레시피 그대로(버전 1). 예산을 넘지 않아 레시피 값을 바꾸지 않았다.

| 종류 | 원본(고유 id) | 파생본 파일 | 크기 | 4.4 예상 |
|---|---|---|---|---|
| 사진 `photo`(게시물 사진·표지·영상 표지 821 + 제품·회사 21 + 사이트 사진 5) | 847 | 3,735(1600 변형은 357개 원본만) | 129.9MB | 119MB + 5MB |
| 키프레임·자막 프레임 `frame` | 479 | 1,420 | 32.9MB | 37MB |
| GIF `gif`(46장, 고유 45, 모두 프레임 2개 이상) | 45 | 170(MP4 루프 45 + 정지 화면) | 6.8MB | 25MB 이하 |
| 영상 `video`(54개, 고유 52) | 52 | 52 | 152.5MB | 170MB |
| `page-full` 타일 | 35 | 267 | 13.9MB | 10MB |
| **합계(캐시 전체)** | **1,458**(원본 파일 1,500) | **5,644** | **335.8MB / 500MB(67%)** | 366MB |

| 항목 | 값 |
|---|---|
| 가장 큰 파일 | 10.5MB(블로그 영상 하나의 `720.mp4`) / 50MB. `find dist -size +50M` 0건 |
| `dist/m`(페이지가 가리키는 id만, 6b단계) | id 1,343개, 파일 5,292개, 327.2MB. 빠진 115개는 자막 프레임 112장(원본 파일 기준, 상세 데이터는 장면 OCR 글자만 싣고 자막 프레임 id는 싣지 않음)과 사이트 사진 5장. 보드(7-9)·홈(7-8)이 쓰기 시작하면 캐시 전체 335.8MB에 가까워진다 |
| `dist` 전체 | 330.0MB / 600MB(파일 크기 합. `du -sh`는 블록 단위라 393M로 보임) |
| 영상 검사 | 짧은 변 최대 720(가로 영상은 1280×720 등), H.264 High, yuv420p, AAC, `moov`가 `mdat` 앞(faststart), 포스터 없는 영상 0 |
| 첫 빌드(캐시 없음) | 미디어 702초(11.7분, CPU 사용자 시간 5,630초). 같은 시간에 글꼴·시험을 함께 돌려 조금 느려진 값. 글꼴 서브셋 8.2초 |
| 캐시 적중 빌드(`npm run build` 전체) | 8.0초(미디어 단계 0.4초, 6b 복사 3.0초) |
| 원본 하나 바뀜 | 사진 1장: 빌드 전체 7.6초(미디어 단계 1.3초, 로그 "새로 1"). 영상 1개: 미디어 단계 7.7초. 원본은 고칠 수 없어(raw 불변) 캐시에서 그 id의 파일을 지워 재현 |
| 글꼴 | VP Sans 209KB + Noto Serif KR 325KB + EB Garamond 111KB = 645KB / 650KB. 글자 1,163자(한글 980자). 본문 글꼴에 없는 글자는 그림 문자 48자(시스템 이모지 글꼴)와 "ෆ 無 秋 𓇼" 4자(경고) |

- 판정: 미디어 335.8MB(500MB 예산의 67%), 사이트 330MB(600MB 상한의 55%, 5.4 번들 450MB 기준도 아래). 글꼴은 650KB 예산에 5KB 남아 새 글자가 많아지면 넘을 수 있다(넘으면 fonts.mjs가 경고, 8-7에서 다시 본다).
- 첫 빌드는 6절 "로컬 첫 빌드 30분 이하" 안이다. CI 2 CPU 러너 추정은 사용자 시간 5,630초 기준 약 50분(+ 인코더 차이)이라 6절 150분 안으로 본다(7-13 실측).

## 구현 메모 (7-6)

명세와 다르게 구현한 곳과 이유. 2026-12-12 기준.

- **시험 도구**: 명세에 이름이 없어서 vitest 5.1.2를 골랐다(`npm test`). typescript는 6.0.3에 고정했다. 7.x는 @astrojs/check 0.9.12와 맞지 않는다.
- **astro build --force**: 콘텐츠 캐시가 지난 판의 id를 남기지 않도록 6단계에서 늘 `--force`로 돌린다. 101건에 1초 남짓이라 손해가 거의 없다.
- **바닥글 "마지막 빌드"**: 같은 커밋을 다시 빌드해도 같은 HTML이 나오도록 실행 시각 대신 `SOURCE_DATE_EPOCH`를 쓴다. 값이 없으면 마지막 커밋 시각을 쓴다.
- **아직 없는 단계**: `site/scripts/build.mjs`는 3·4·5·8·9·10단계를 "아직 없음 (작업 번호)"으로 알리고 넘어간다. 그 작업이 스크립트를 추가하면 표의 한 줄만 고치면 된다. `VP_SKIP_LINT=1`이면 1단계(uv lint)를 건너뛴다(uv가 없는 곳의 확인용).
- **`<title>`**: 7-12 전까지는 게시물 제목이 그대로 `<title>`에 들어간다. 암호화(7-12)에서 고정 제목으로 바꿔야 한다.
- **npm audit**: astro가 쓰는 svgo/css-select에 moderate 4건이 있다. 버전을 고정했으므로 그대로 두고, 7-13 배포 점검 때 다시 본다.

## 구현 메모 (7-7)

명세와 다르게 구현했거나 명세가 비워 둔 곳. 2026-12-12 기준.

- **모듈**: 규칙(레시피 값, id, 폭 단계, 영상 크기, 원본 고르기, LFS 목록 읽기)은 `site/src/lib/media-core.ts` 하나에 두고 `media.mjs`·해석기·시험이 같이 쓴다. id 입력 글자열은 명세 그대로 `oid + "\0" + 레시피 이름 + 레시피 버전`(예: `…\0photo1`). 레시피 이름은 `photo`·`frame`·`gif`·`video`·`page-full`, 버전은 모두 `"1"`.
- **변형 이름**: 사진 `{id}-{480|960|1600}.{avif|webp}`(이름은 단계, 실제 폭은 원본 이하. `srcset` 폭 표기는 실제 폭), 영상 `{id}-720.mp4`, GIF 루프 `{id}-960.mp4`, 원문 캡처 타일 `{id}-t01.webp`부터. GIF 첫 프레임 정지 화면은 키프레임과 같은 변형(AVIF 480·960, WebP 480).
- **원본 해시**: `git lfs ls-files -l`의 oid를 쓰되, `git status`에 바뀐 것으로 나오는 파일과 LFS가 아닌 파일(제품·사이트 사진 26개)은 내용 SHA-256. LFS 포인터만 있고 oid 목록에 없으면 실패.
- **동시 작업**: sharp는 libuv 스레드 풀 크기만큼 동시에 돈다(sharp 문서: 프로세스 시작 전에 `UV_THREADPOOL_SIZE`). 그래서 `media.mjs`는 값이 없으면 CPU 수로 정해 자기 자신을 다시 띄운다. 이미지 작업 = CPU 수, 각 작업의 libvips 스레드는 1개(`sharp.concurrency(1)`, 과다 구독 방지). ffmpeg 작업(영상, GIF 루프) = 2개.
- **캐시 색인**: `site/.cache/media/index.json`은 명세 항목에 `src`(원본 크기), `duration`·`audio`(영상), `animated`·`frames`(GIF)를 더했다. `recipe`는 `photo@1`처럼 이름@버전. 변형 파일이 하나라도 없으면 그 id를 다시 만든다. 만들 때는 `.tmp/`에 쓰고 옮긴다.
- **파생본 목록**: `site/src/data/media-manifest.json`(git 미추적) = `{version, tools, sources: {원본 경로: id}, media: {id: {recipe, w, h, v: {변형: [폭, 높이]}, poster?, animated?, duration?, tiles?}}}`. `w`·`h`는 `<img>` 대체 변형(WebP 960, 없으면 가장 큰 WebP)의 실제 크기. 원본 경로는 빌드 안에서만 쓰고 공개 결과물에 싣지 않는다.
- **`--plan`**: 명세의 `media-plan.txt`에 더해 `site/.cache/lfs-need.txt`(캐시에 없는 id의 raw 원본 경로, 5.2 3단계가 말하는 목록)를 쓴다. 5.2는 계획을 캐시 복원(4단계) 앞에서 만들므로 7-13에서 "복원 뒤 다시 `--plan`"으로 순서를 고쳐야 받을 목록이 맞다.
- **dist/m 복사(6b단계, 임시)**: 명세는 `encrypt.mjs`(8단계)가 쓰인 변형만 복사한다. 7-12 전에는 빌드 후 점검이 `srcset`·`poster` 주소까지 실제 파일로 확인하므로 `astro build` 바로 뒤 `media.mjs --publish`가 HTML·데이터에 나온 id의 변형 전체를 `dist/m/`로 복사한다(APFS에서는 복제). 7-12에서 이 줄을 `encrypt.mjs`로 옮긴다.
- **사이트 사진**: `site/src/assets/photos/`의 연출컷 5장도 `photo` 원본으로 넣었다(7-8 홈·로그인용). 그중 하나는 파일명에 인플루언서 핸들이 있지만 공개 이름은 id라 E8에 걸리지 않는다. Astro로 직접 `import`하면 원래 파일명이 `_astro/`에 나오므로 7-8은 해석기(`ManifestMediaResolver`, `sources["site/src/assets/photos/…"]`)로 id를 얻어 쓴다.
- **제품 사진(W8)**: `site/scripts/product-photos.mjs`가 위키·초안의 `![[references/...이미지]]` 21개(제품 19, 회사 로고·포스터 2)를 폭 ≤ 1600 WebP quality 90으로 줄여 `site/src/assets/products/`(3.8MB, 일반 git)에 쓰고, `product-photos.json`은 `{references 경로: 축소본 경로}` 평평한 표다. `--check`는 references 없이 대응만 본다.
- **빌드 후 점검 추가**: 내부 주소 검사가 `srcset`(쉼표로 나눠 각 주소)과 `poster`도 본다. E2: 결과에 `data-media-src`·`is-pending` 자리표시가 있으면 오류. E7: `data-media`와 상세 JSON 섬의 `m`·`poster`·`kf`가 모두 목록에 있고 그 변형이 `dist/m`에 있음. 예산(미디어 500MB, 파일 50MB, 사이트 600MB, SUITE 파일 없음)은 E 번호가 없어 `ERROR BUDGET`으로 낸다. 글꼴 합계는 메모로만.
- **글꼴**: 4단계 `site/scripts/fonts.mjs`가 글자를 모아 `site/scripts/subset_fonts.py`(fonttools 4.69.1·brotli 1.2.1, `uv run --no-project --with`)를 부른다. 결과는 `site/src/assets/fonts/subset/`(git 미추적, `tokens.css`가 가리킴)이라 새로 받은 레포에서는 `npm run fonts`(또는 빌드)를 한 번 돌린 뒤 `astro dev`가 뜬다. 화면 문구는 `site/src/`의 `.astro`·`.ts`·`.mjs`·`.css`에서 주석을 뺀 글자(시험 파일 제외). `head.modified`를 원본 값으로 둬(`recalcTimestamp=False`) 같은 글자 집합이면 같은 파일이 나온다(7-13 CI·로컬 비교). 글자 집합이 같으면 건너뛴다. CI는 uv가 이미 있으므로(1단계 lint) 따로 설치할 것이 없고, 처음 한 번 PyPI에서 fonttools를 받는다.
- **ffmpeg(CI)**: 5.2 2단계대로 Ubuntu 패키지(`apt-get install ffmpeg`, libx264 포함)를 쓴다. 버전은 목록 `tools.ffmpeg`에 남고 파일명에는 영향이 없다.
- **게시물 영상 자리(임시)**: 7-8 미디어 칸 전까지 게시물 페이지 머리 아래에 `<video controls preload="none" playsinline poster>`를 차례로 둔다(`section.post-media`, 03 구현 메모 7-7). 포스터는 포스터 사진의 WebP 960.

## 구현 메모 (7-8)

2026-12-12 기준. `npm run build` 112쪽, Astro 단계 약 2.5초, 전체 약 7.5초. `dist/m` 335.7MB, 사이트 전체 341.3MB.

- **글꼴 서브셋**: 7-8 화면 글자를 더해 647KB / 650KB 상한. 새 화면 글자가 늘면 상한을 넘을 수 있다(7-9·7-10 문구 추가 시 확인). 글리프 4개(ෆ 無 秋 𓇼)는 시스템 글꼴로 떨어진다(경고).
- **가로 넘침**: `html`, `body` 모두 `overflow-x: clip`(`Base.astro` 전역 스타일). 미디어 칸의 sticky를 깨지 않는다. 표 래퍼는 `position: relative`로 화면 낭독기 글자가 스크롤 영역 밖으로 문서를 넓히지 않게 했다.

## 구현 메모 (7-9)

- **데이터 파일 출력**: `dist/_data/posts.vpe`, `board.vpe`, `versions.json`(Astro 엔드포인트, 빌드 로그에는 `/_data/posts.vpe/`처럼 보이지만 파일은 그 이름으로 쓰인다). E8 출력 경로 검사에 걸리지 않는다(파일 이름에 식별자 없음).
- **미디어 게시**: `media.mjs --publish`가 dist의 텍스트 파일을 훑어 쓰는 미디어 id를 모을 때 gzip 파일(`1f 8b`로 시작)은 풀어서 읽는다. 7-12에서 암호화하면 평문 단계에서 id를 모아야 한다.
- **E7 데이터 점검**: `check.mjs --post`에 `dataChecks()`. 그래프 부분은 7-11.
- **글꼴**: 7-9 화면 글자를 더해도 647KB / 650KB(새 글자가 대부분 기존 집합 안).

## 구현 메모 (7-10)

- **검색 데이터**: `search.vpe` 196.9KB(gzip, 7절 예산 200KB). 2-gram 게시 목록은 브라우저가 만든다(03 구현 메모 7-10). 열기 → 색인 준비 68ms(로컬 미리보기, 받기 약 7ms 포함), 글자마다 찾기 + 그리기 중앙값 1.2ms, p95 2.1ms, 최대 2.9ms(18개 질의 × 5회, 1440 헤드리스 Chrome, Apple M5). 위키가 늘면 이 파일이 가장 먼저 예산에 닿는다(게시물 57건 기준 문서당 약 2KB).
- **JS**: 검색 화면과 색인 코드는 공통 묶음(`Base` 스크립트)에 들어가 그 묶음이 gzip 6.8KB다(머리글·테마·상태 화면 포함, 7절 "+10KB" 안). 데이터 불러오기(`data.ts`)는 따로 0.9KB.
- **글꼴**: 7-10 화면 문구의 글자는 모두 기존 집합 안이라 647KB / 650KB 그대로(1,171자). 정규식의 전각 범위는 `！` 같은 이스케이프로 써야 한다(글자를 그대로 쓰면 `fonts.mjs`가 화면 글자로 읽어 서브셋에 넣는다).
- **빌드 점검**: `check.mjs --post`에 S1(검색 색인 문서 수·주소·금지 문자열)을 더했다(03 구현 메모 7-10).

## 구현 메모 (7-11)

- **빌드 5단계 그래프 배치**: `scripts/graph-layout.mjs --check`(E9). 두 번 계산 바이트 비교 + 다른 경로 소금(`sha256("vp-graph-layout-check")` 앞 32자)으로 만든 그래프의 내부 키 배치 비교 + 입력 지문 출력. 약 80ms.
- **빌드 후 점검 E7 그래프**(`check.mjs`): 종류별 노드 수 = 원본 수, 엣지 끝, 노드 id 형식, 노드 주소 = `/p/{h}/`이고 페이지가 있음, 사진 id가 파생본 목록에 있고 `480.webp`(·`d160.webp`)가 `dist/m`에 있음, 갈래·구간 게시물 합, 1건 태그 없음, A2 금지 문자열·stem·`pathSalt` 없음, gzip 60KB 이하. 로그 한 줄 `E7 그래프: 노드 151(태그 51) 엣지 610 …`.
- **원형 썸네일**(`disc@1`, 4.2): 57장 225.4KB(장당 평균 4.0KB). 미디어 합계 335.9MB / 500MB.
- **가짜 그래프**: `scripts/graph-fixture.mjs [--x 5]`가 실제 그래프를 N배로 늘려 `site/.cache/graph-fixture-x5.vpe`에 쓴다(배포 안 함, 측정 전용, 04 13절).
- **글꼴**: 그래프 화면 글자가 더해져 합계 651KB로 650KB를 1KB 넘는다(경고). 8-7에서 줄일 글자를 고른다.
- **개발 서버**: `astro dev`에서는 `trailingSlash: "ignore"`(빌드는 `"always"`)로 `/_data/*.vpe`를 받고, `/m/{id}-{변형}` 요청은 전역 미들웨어가 `.cache/media`에서 준다.

## 구현 메모 (7-12)

- **빌드 8·9단계**: `scripts/encrypt.mjs`(페이지 110쪽·데이터 4개·검증값·CSP, 0.1초), `scripts/audit-dist.mjs`(05 9.3 A1~A4·B1·B2·C1·C2와 복호화 왕복, 1.8초). `npm run build` 전체 약 10초(미디어 캐시가 있을 때).
- **6b는 그대로 둔다**: `media.mjs --publish`는 평문 HTML·데이터에서 쓰인 미디어 id를 모으므로 암호화(8단계) 앞에 있어야 한다. 3절 표의 "8단계가 `dist/m/` 복사도 맡는다"는 하지 않았다.
- **비밀번호 확인을 맨 앞에**: `build.mjs`가 시작할 때 `VP_SITE_PASSWORD`(환경 변수, 없으면 `site/.env`)가 없으면 "빌드 중단: VP_SITE_PASSWORD가 없습니다…"로 종료 코드 1. CI에서 secret이 빠지면 미디어 단계 전에 멈춘다. `encrypt.mjs`·`audit-dist.mjs`를 따로 돌려도 같은 문구로 실패한다. 로그에는 비밀번호·파일 이름을 쓰지 않고(해시 주소만), `audit-dist`는 환경 변수 `CI`가 있으면 걸린 낱말도 «N자»로 가린다.
- **결정성(5.4·5.5)**: gzip 머리 OS 바이트를 3으로 고정해 macOS·Linux가 같은 바이트를 만든다. 같은 입력 두 번 빌드에서 봉투·데이터 파일 115개가 같았다. `audit-dist`가 마지막 줄에 dist 지문(파일 경로·내용 해시의 해시 앞 16자)을 쓴다. 바닥글의 빌드 시각은 봉투 밖이라 지문은 빌드마다 바뀐다.
- **글꼴**: 7-12 문구(복호화 실패 보조 문장, 저장소 막힘 안내, "수집 메타데이터"·"회사 자료 폴더")로 652KB / 650KB(7-11은 651KB). 8-7에서 함께 줄인다.
- **개발 서버 아이콘 주소**: 개발 서버의 `BASE_URL`에 끝 `/`가 없어 `favicon.svg`가 404였다. `Base.astro`가 끝 `/`를 붙인다(빌드 결과는 그대로).
