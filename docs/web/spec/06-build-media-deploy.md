# 06 빌드·미디어·배포·성능 예산

> Phase 7-5 상세 명세. 구현 작업: 7-6(Astro 프로젝트·버전 고정·빌드 순서), 7-7(미디어 파이프라인·캐시·글꼴 서브셋·용량 실측), 7-13(Actions 워크플로·LFS·미디어 캐시·Pages, 5절은 W16 변경으로 다시 씀), 7-14(Obsidian 제외·운영 문서). 검증: 8-7(성능), 8-8(운영 리허설).
> 기준: `docs/web/decisions.md` W1·W2·W3·W7·W8·W16·W17·S7·D3, `docs/web/design.md` 7.6, `DESIGN.md` Typography·Assets, CLAUDE.md 운영 규칙 1·8·12.
> 버전·한도 근거: npm 레지스트리(`npm view`, 2026-12-12), Context7 `/withastro/docs`·`/withastro/astro`(CHANGELOG), `/lovell/sharp`·`/websites/sharp_pixelplumbing`, `/github/docs`·`/websites/github_en_pages`(Pages 한도·사용자 워크플로), `/websites/github_en_actions`(캐시·러너·아티팩트 한도), `gh api`로 읽은 각 액션의 `action.yml`(5.1 표, 2026-12-12).

## 1. 목적과 범위

Astro 정적 빌드, 원본 미디어를 웹용 파생본으로 바꾸는 파이프라인, CI 캐시, 페이지 주소 생성(W17), 소스 레포 Actions에서 바로 하는 Pages 배포(W16 변경), 페이지별 성능 예산을 정한다. 데이터 형식은 03, 암호화는 05가 정한다. 사이트 빌드는 `wiki/`·`raw/`·`outputs/`를 읽기만 한다(운영 규칙 1).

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
  base: process.env.VP_BASE ?? DEFAULT_BASE,                // "/contents-wiki" = 레포 이름(W16 변경, src/lib/site-base.ts)
  output: "static", trailingSlash: "always",
  build: { format: "directory", assets: "_astro" },
  markdown: { processor: unified({ smartypants: false, remarkPlugins: [vpWiki] }) }, // 03 4절
});
```

- 사이트 안 모든 주소는 `import.meta.env.BASE_URL`로 만든다(페이지, `/_data/`, `/m/`). 주소: `https://sguys99.github.io/contents-wiki/`. 기본값은 `site/src/lib/site-base.ts` 한 곳(`astro.config.mjs`·`check.mjs`·`encrypt.mjs`·`graph-layout.mjs`가 같이 씀), `VP_BASE`로 바꿀 수 있다.
- `.gitignore`에 더할 것: `site/node_modules/`, `site/dist/`, `site/.astro/`, `site/.cache/`, `site/src/data/media-manifest.json`(생성 파일).
- `site/`는 LFS 대상이 아니다(`.gitattributes`는 `raw/**`만, `git check-attr filter`로 확인). W8 제품 사진 축소본도 일반 git으로 커밋한다. CI는 LFS 없이 체크아웃하므로 LFS로 두면 포인터만 받는다.

빌드 순서(`npm run build`, CI·로컬 같음):

| 단계 | 명령 | 하는 일 | 실패 조건 |
|---|---|---|---|
| 1 | `uv run --no-project --with pyyaml==6.0.4 --with beautifulsoup4==4.15.0 --with requests==2.34.2 python scripts/lint_wiki.py` | 위키 완료 게이트(프로젝트 환경의 macOS 전용 수집 의존성을 맞추지 않음, 7-13) | 오류 1개 이상 |
| 2 | `node scripts/check.mjs --pre` | 03 9절 E1~E5, 경로 표 만들기와 E8(해시 충돌·`pathSalt`) | 오류 |
| 3 | `node scripts/media.mjs` | 4절 파생본, `media-manifest.json` | 원본 없음, 예산 초과(4.4) |
| 4 | `node scripts/fonts.mjs` | 8절 글꼴 서브셋 | |
| 5 | `node scripts/graph-layout.mjs --check` | 04 3절 배치, 두 번 계산 비교(E9) | 다름 |
| 6 | `astro build` | `dist/`, 개별 페이지는 `dist/p/{h}/` | zod·변환기 오류 |
| 7 | `node scripts/check.mjs --post` | E6·E7, 페이지 수, E8 출력 경로 | 오류 |
| 8 | `node scripts/encrypt.mjs` | 05: `<main>`·데이터 암호화, `dist/m/`에 쓰인 파생본만 복사 | 비밀번호 없음 |
| 9 | `node scripts/audit-dist.mjs` | 05 9절 금지 목록 | 1건 이상 |

페이지 주소(W17, 03 2.1): 개별 페이지는 `site/src/pages/p/[h].astro` 하나가 만들고, `h`는 `site/src/lib/routes.ts`가 `site/crypto/paths.json`의 `pathSalt`로 계산한다. 고정 페이지 12개(`/`, `/login/`, `/posts/`, `/influencers/`, `/products/`, `/overviews/`, `/drafts/`, `/board/`, `/graph/`, `/guide/`, `/about/`, `/404.html`)만 `src/pages/`에 이름 있는 파일로 둔다. `paths.json`은 레포에 커밋하고(비밀번호와 달리 CI secret이 아님), `dist/`에는 들어가지 않는다(05 9절 A4). 레포가 public이 된 뒤(W16 변경)에는 누구나 `pathSalt`로 stem의 주소를 계산할 수 있다(W6처럼 보호 효과가 사라짐, 레포를 다시 private으로 돌릴 때를 대비해 검사는 유지).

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
- `media.mjs --plan`: 필요한 id 목록과, 그중 캐시에 없는 id의 원본 raw 경로를 출력한다(LFS 내려받기 없이). 출력 `site/.cache/media-plan.txt`(id 정렬 목록 + 원형 썸네일 줄 `{id}-d160.webp disc@1`, 8-7)는 CI 캐시 키에 쓴다.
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
- 사이트 전체: 미디어 + HTML·JS·CSS·데이터(약 10MB 추정) + 글꼴(0.65MB) ≈ 380MB. 상한 600MB(Pages 1GB 한도, GitHub 문서 "Published GitHub Pages sites may be no larger than 1 GB"). 이전 설계의 "번들 450MB" 제한(private 아티팩트 저장 500MB)은 W16 변경으로 없어졌다(public 레포 아티팩트는 과금 대상이 아님, 5.4).

## 5. CI와 배포 (GitHub Actions, W7·W16) (7-13)

> 2026-12-12 W16 변경으로 다시 썼다. 소스 레포 `sguys99/contents-wiki`를 public으로 바꾸고, 그 레포의 Actions가 빌드해서 같은 레포의 Pages로 바로 배포한다. 별도 배포 레포와 PAT는 없다. (이력: 7-5 판은 private 소스 레포 CI가 암호화 번들을 아티팩트로 올리고, 별도 public 레포 `contents-wiki-site`의 워크플로를 PAT 두 개로 디스패치해 배포하는 설계였다. decisions.md "Phase 7 후반 결정"에서 버렸다.)
> 근거(2026-12-12): 액션 버전·SHA는 `gh api repos/{액션}/releases/latest`와 `gh api repos/{액션}/git/ref/tags/{태그}`, 입력은 그 태그의 `action.yml`. 러너·캐시·과금 한도는 Context7 `/websites/github_en_actions`. 워크플로 문법은 actionlint 1.7.12로 검사(오류 0).

### 5.1 트리거와 실행 환경

- 워크플로 `.github/workflows/site.yml`.
- 트리거: `push`(브랜치 `main`, 경로 `wiki/**`, `raw/**`, `outputs/**`, `site/**`, lint가 읽는 `scripts/lint_wiki.py`·`wiki_common.py`·`build_index.py`·`new_post.py`, 워크플로 파일 자신) + `workflow_dispatch`(입력 `media_release`, 5.5). 제품 사진 축소본(`site/src/assets/products/`)은 `site/**` 안이라 따로 적지 않는다. `references/`는 git 밖이라 트리거가 될 수 없다(W8: 축소본을 커밋하면 그 커밋이 트리거). `pull_request` 트리거는 두지 않는다(포크 PR이 secret·캐시에 닿지 않게).
- `concurrency: { group: pages, cancel-in-progress: false }`: 배포는 한 번에 하나. 돌고 있는 실행은 끊지 않고, 기다리는 실행은 가장 최근 것 하나만 남는다(첫 빌드가 오래 걸려도 그사이 push는 마지막 것만 이어서 돈다).
- 러너 `ubuntu-24.04`: public 레포 표준 러너는 4 CPU, 16GB RAM, SSD 14GB이고 사용 시간·아티팩트 저장이 과금되지 않는다(Actions 문서). 작업 한도 6시간. `build` 잡 `timeout-minutes: 300`(첫 빌드), `deploy` 잡 30.
- 권한: 최상위 `permissions: {}`. `build` 잡 `contents: read`만. `deploy` 잡 `pages: write`, `id-token: write`(deploy-pages가 OIDC 토큰으로 배포), 환경 `github-pages`. 그 밖의 권한은 주지 않는다.
- 환경 변수: `VP_SITE=https://sguys99.github.io`, `VP_BASE=/contents-wiki`(코드 기본값과 같음, `site/src/lib/site-base.ts`).
- 비밀값: `VP_SITE_PASSWORD` 하나(레포 Actions secret, 05 3절). 빌드 단계와 "비밀번호 secret 확인" 단계에만 환경 변수로 넘기고 출력하지 않는다(확인 단계는 비었는지만 본다). 05 7절대로 바꾸면 secret만 고치고 다시 실행한다.
- 외부 액션은 커밋 SHA로 고정하고 주석에 태그를 단다:

| 액션 | 태그 | 커밋 SHA | 쓰는 곳 |
|---|---|---|---|
| `actions/checkout` | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` | `lfs: false`, `fetch-depth: 1` |
| `actions/setup-node` | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` | `node-version-file: site/.nvmrc`(24.18.0), npm 캐시(`site/package-lock.json`) |
| `astral-sh/setup-uv` | v10.4.2 | `36300bab3f61b84e19f32b6bd26b7897f3c7e951` | uv 0.11.32(로컬과 같음), 캐시 끔 |
| `actions/cache/restore`, `actions/cache/save` | v6.1.0 | `55cc8345863c7cc4c66a329aec7e433d2d1c52a9` | 5.3 |
| `actions/upload-pages-artifact` | v5.0.0 | `fc324d3547104276b827a68afc52ff2a11cc49c9` | `path: site/dist/`, `retention-days: 1` |
| `actions/deploy-pages` | v5.0.1 | `368f82528645a54fb793d4d04e342629a3f51346` | `timeout: 1200000`(20분, 기본 10분) |

- 올리는 절차: 버전은 사용자 승인으로만 올린다(3절). 새 태그의 SHA를 위 명령으로 확인하고 `action.yml` 입력이 그대로인지 본 뒤 이 표와 워크플로를 함께 고친다.

### 5.2 단계

`build` 잡(작업 폴더 `site/`, 셸 `bash -eo pipefail`):

1. 체크아웃: `lfs: false`면 checkout이 `GIT_LFS_SKIP_SMUDGE=1`로 받아 raw 미디어는 포인터만 있다(checkout v7.0.1 `git-command-manager.ts`).
2. 비밀번호 secret 확인: 비었으면 바로 실패.
3. Node 24.18.0 + npm 캐시, uv, `apt-get install ffmpeg`(Ubuntu 24.04 패키지, libx264 포함. 실제 버전은 `index.json`의 `tools.ffmpeg`에 남고 파일명에는 영향 없음, 3절), `npm ci`. sharp·rolldown·Astro 컴파일러의 linux-x64 바이너리는 `package-lock.json`에 있다.
4. 빠른 점검: `uv run --no-project --with pyyaml==6.0.4 --with beautifulsoup4==4.15.0 --with requests==2.34.2 python scripts/lint_wiki.py`, `node scripts/check.mjs --pre`. 오래 걸리는 미디어 단계 전에 위키 오류로 멈추게 한다(빌드 안에서 한 번 더 돈다, 몇 초).
5. `node scripts/media.mjs --plan` → `media-plan.txt`. 파생본 캐시 키 = `media-v1-` + 그 파일의 SHA-256.
6. 파생본 캐시 복원(5.3). 수동 실행에 `media_release`가 있으면 그 릴리스의 `media-cache.tar`를 캐시 위에 푼다(5.5).
7. 다시 `--plan`: 복원된 캐시 기준으로 `lfs-need.txt`(파생본이나 원형 썸네일이 없는 raw 원본), `lfs-oids.txt`(사이트가 쓰는 raw 원본 oid 전체, LFS 캐시 키). 7-7 구현 메모가 말한 "복원 뒤 다시 `--plan`" 순서다.
8. `lfs-need.txt`가 비어 있지 않을 때만: LFS 객체 캐시 복원 → `git lfs pull --include=<경로>`를 200개씩(명령줄 인자 한도) → `lfs-oids.txt`의 객체가 모두 `.git/lfs/objects`에 있으면 LFS 캐시 저장(일부만 있는 캐시를 정확한 키로 남기지 않는다). 이미 있는 객체는 git lfs가 다시 받지 않는다.
9. `node scripts/media.mjs`: 없는 파생본만 만든다. 이어서 파생본 캐시 저장(5.3).
10. `npm run build`(3절 1~9단계, `VP_SITE_PASSWORD` secret). 미디어 단계는 캐시 적중으로 1초 안팎.
11. 결과 크기 한 줄(`dist`, 파일 수, `dist/m`).
12. `actions/upload-pages-artifact`: `site/dist/`를 tar로 묶어 `github-pages` 아티팩트(보관 1일)로 올린다. 이 액션은 `tar -cv`로 파일 이름을 로그에 쓰지만, 이름은 해시라(`/p/{h}/`, `/m/{id}`) 소스가 공개된 지금 새로 드러나는 것이 없다.

`deploy` 잡(`needs: build`): `actions/deploy-pages`가 그 아티팩트를 Pages에 배포하고 `page_url`을 환경 URL로 남긴다.

### 5.3 캐시

| 캐시 | 경로 | 저장 키 | 복원 키 | 크기(2026-12-12) |
|---|---|---|---|---|
| 미디어 파생본 | `site/.cache/media` | 성공: `media-v1-{sha256(media-plan.txt)}`. 미디어 단계가 실패·취소: `media-v1-partial-{run_id}-{attempt}` | `media-v1-` | 336MB, 파일 5,702개(+ `index.json`) |
| LFS 객체 | `.git/lfs/objects` | `lfs-v1-{sha256(lfs-oids.txt)}`, 사이트가 쓰는 원본이 모두 있을 때만 | `lfs-v1-` | 1,432객체 1,852.7MB |
| npm | setup-node 기본(`~/.npm`) | `package-lock.json` 해시(액션이 정함) | | 수십 MB |

- 파생본 id는 원본 oid + 레시피 버전으로 정해지므로(4.1) 원본·레시피가 같으면 `media-plan.txt`도 같아 키가 정확히 맞고, 저장 단계를 건너뛴다. 원형 썸네일은 같은 원본에서 카드 사진 고르기만 바뀌어도 달라지므로 그 줄도 키에 넣는다(8-7. 빠져 있을 때 8-3 표지 규칙 변경 뒤 실행마다 원본 22개 15MB를 LFS로 받았다). 원본이 바뀌면 이전 캐시를 복원 키로 받아 빠진 것만 만들고 새 키로 저장한다. `media.mjs`는 성공한 실행 끝에서만 목록 밖 파일을 지우므로, 실패한 실행의 partial 캐시는 이전 캐시 + 그때까지 만든 것이다. 복원 키는 가장 최근에 만든 항목을 고르므로 다음 실행이 이어서 만든다.
- LFS 객체 캐시는 파생본 캐시가 사라졌거나 레시피 버전을 올려 다시 만들어야 할 때 원본 1.85GB를 다시 받지 않게 하는 보험이다. 받을 원본이 없는 실행(평소)에는 복원도 저장도 하지 않는다.
- 한도: 레포당 10GB, 7일 동안 접근이 없으면 지워지고, 넘으면 오래 쓰지 않은 것부터 지운다(Actions 문서). 첫 빌드 뒤 약 2.2GB. 새 게시물 빌드마다 새 키로 약 2.2GB가 더해지고 옛 항목은 LRU로 밀려난다.
- 7일 규칙 대응: `.github/workflows/site-cache-keepalive.yml`이 5일마다(`cron: "23 18 */5 * *"`, 매월 1·6·…·31일 03:23 KST)와 수동 실행으로 두 캐시를 복원 키로 복원만 한다. 경로 글자가 `site.yml`과 같아야 같은 캐시다. 복원은 Actions 캐시 전송이라 LFS 대역폭을 쓰지 않고, public 레포라 실행 시간도 과금되지 않는다. public 레포의 schedule 실행은 레포 활동이 60일 없으면 GitHub가 끈다.

**LFS 대역폭(W7, GitHub Free 월 10GB)**: 객체 크기는 `git lfs ls-files -l -s`, 2026-12-12.

| 경우 | 이 워크플로가 받는 LFS |
|---|---|
| 첫 빌드(캐시 없음) | 사이트가 쓰는 raw 원본 전부 1,432객체 **1,852.7MB(1.73GiB)**. 레포 LFS 전체 1,542객체 1,904.5MB 중 `audio.m4a`·`contact-sheet.jpg`·`source/`·위키 없는 stem은 받지 않는다 |
| 위키·화면만 바뀐 빌드(파생본 캐시 적중) | 0 |
| 새 게시물 1건 | 그 게시물에서 새로 쓰는 원본만. 사진 40장 + 영상 1개면 수십~100MB |
| 파생본 캐시만 잃음(LFS 캐시 있음), 레시피 버전 올림 | 0 |
| 두 캐시를 모두 잃음 | 다시 1.85GB |

- 레포가 public이므로 **다른 사람이 클론하거나 `git lfs pull`해도 소유자 대역폭이 쓰인다**(1회 최대 1.9GB). 이 워크플로가 아무리 아껴도 남이 월 5번 받으면 한도가 찬다. GitHub 결제 화면(Settings → Billing → Git LFS)의 월 사용량을 8-8에서 기록하고, 8GB를 넘으면 그달은 5.5 방식으로 배포한다. 한도를 넘으면 그달 남은 기간 LFS 다운로드가 막힌다(예산 $0).

### 5.4 Pages 배포와 레포 설정 (7-13)

- Pages: Build and deployment → Source **GitHub Actions**(API `build_type: workflow`). 브랜치에서 게시하지 않으므로 Jekyll을 돌리지 않고 `.nojekyll`이 필요 없다(GitHub Pages 문서). 주소 `https://sguys99.github.io/contents-wiki/`.
- 환경 `github-pages`: Pages를 켜면 GitHub가 만든다. 배포 브랜치는 `main`만(사용자 정의 브랜치 정책).
- Actions → General: 허용 액션은 GitHub가 만든 것 + `astral-sh/setup-uv@*`. 기본 워크플로 권한 읽기 전용, 워크플로가 PR을 승인하지 못함. 아티팩트·로그 보관은 기본 90일 대신 7일을 권한다(디버깅용, public 레포 범위 1~90일. Pages 아티팩트는 워크플로가 1일로 정함).
- 한도: 게시 사이트 1GB 이하(지금 `dist` 339.2MB, 4.4 상한 600MB), Pages 아티팩트 10GB 미만·링크 없음(액션이 `--dereference --hard-dereference`로 묶음), 배포 20분(`timeout`), 월 대역폭 100GB 권장 한도. 시간당 10회 빌드 한도는 사용자 워크플로로 배포하면 적용되지 않는다(GitHub Pages 문서). 아티팩트 저장 한도(Free 500MB)는 public 레포 사용분이 과금 대상이 아니고, 아티팩트 하나(약 340MB)가 보관 1일 뒤 사라진다.
- 결정적 출력(05 결정적 IV): 같은 소스면 봉투·데이터 바이트가 같아 바뀌지 않은 파일은 브라우저·CDN 캐시가 그대로 맞는다. CI·로컬 결과 비교는 5.5.

### 5.5 CI가 원본을 받을 수 없을 때 (LFS 한도·장애)

- 조건: LFS 월 사용량 8GB 초과, LFS 장애, 파생본 캐시를 잃었는데 원본을 다시 받기 어려울 때.
- 왜 로컬 배포가 아닌가: Source가 GitHub Actions인 Pages는 워크플로 실행 안에서 올린 아티팩트만 배포한다. 로컬 PC에는 배포 자격이 없고, 브랜치 게시로 바꾸면 빌드 결과물을 커밋해야 한다(W16에서 버린 방식).
- 방법: 로컬의 파생본 캐시를 CI 캐시의 씨앗으로 넘긴다. 원본은 로컬 raw에 이미 있어 LFS를 받지 않는다.

```sh
cd site && npm run build                          # 로컬 확인(site/.env의 VP_SITE_PASSWORD). site/.cache/media가 채워진다
tag=media-seed-$(git rev-parse --short HEAD)
tar -cf "$TMPDIR/media-cache.tar" -C .cache media  # 약 340MB
gh release create "$tag" --prerelease --title "$tag" --notes "06 5.5 파생본 캐시 씨앗, 배포 뒤 지움" "$TMPDIR/media-cache.tar"
gh workflow run site.yml -f media_release="$tag"
gh run watch "$(gh run list --workflow site.yml --limit 1 --json databaseId -q '.[0].databaseId')" --exit-status
gh release delete "$tag" --yes --cleanup-tag
```

- CI는 캐시를 복원한 뒤 씨앗을 그 위에 풀고, 다시 `--plan`해서 그래도 빠진 원본만 LFS로 받는다(보통 0). 빌드가 끝나면 파생본 캐시를 저장하므로 다음 실행부터는 평소대로 돈다.
- 릴리스 자산 전송은 LFS 대역폭이 아니다(자산 하나 2GB 한도). prerelease는 public 레포에서 누구나 받을 수 있지만, 내용은 사이트에 이미 공개된 파생본(+ 사이트가 쓰지 않는 id 2개, 2026-12-12 `dist/m` 1,456/1,458)이고 원본 raw도 레포에 공개돼 있어 새로 드러나는 것이 없다. 초안(draft) 릴리스는 `GITHUB_TOKEN` `contents: read`로 받을 수 없어 쓰지 않는다.
- 같은 결과 확인: 같은 소스 커밋을 CI와 로컬에서 빌드하면 HTML·`.vpe`가 바이트 단위로 같아야 한다(05 결정적 IV, 7-12 메모의 gzip OS 바이트 고정). 미디어는 인코더 버전(Ubuntu ffmpeg 6.1 계열과 Homebrew 9.0) 차이로 바이트가 다를 수 있으나 이름은 같다. `audit-dist`의 dist 지문은 바닥글 빌드 시각 때문에 빌드마다 다르므로 비교에 쓰지 않는다.

## 6. 빌드 시간 목표

| 경우 | 목표 | 근거 |
|---|---|---|
| CI 첫 빌드(캐시 없음) | 150분 이하 | 추정. 7-7 실측 미디어 CPU 사용자 시간 5,630초(M5). public 레포 러너는 4 CPU라, 코어당 M5의 절반 속도로 보면 약 47분 + LFS 1.85GB 받기·캐시 저장(약 2.2GB) 수 분 → 1시간 안팎, 넉넉히 2시간. `timeout-minutes: 300` |
| CI 캐시 적중, 미디어 변화 없음 | 10분 이하 | 체크아웃·ffmpeg 설치·`npm ci`(약 2분)·파생본 캐시 복원(336MB)·빌드(로컬 10초)·Pages 아티팩트(약 340MB) 올리기·배포(추정, 7-13 실측) |
| CI 새 게시물 1건(사진 40장 + 영상 1개) | 15분 이하 | 위 + 그 원본 LFS 받기·LFS 캐시 저장(약 1.85GB 올림)·파생본 41개·파생본 캐시 저장 |
| 로컬 첫 빌드(M5) | 30분 이하 | 위 실측의 합 + 여유 |

8-7 실측은 끝의 "구현 메모 (8-7)" 빌드 시간 표.

## 7. 성능 예산 (8-7 Lighthouse 데스크톱, D5: 노트북·데스크톱 위주)

전송 크기(압축 후) 기준. HTML의 암호문은 압축이 거의 안 되므로 본문이 압축 전 크기로 실린다고 보고 정했다.

| 페이지 | HTML(봉투 포함) | CSS | JS | 데이터 `.vpe` | 첫 화면 이미지 | LCP | CLS |
|---|---|---|---|---|---|---|---|
| 로그인 | 15KB | 20KB | 15KB | 없음 | 연출컷 1장 200KB | 2.0초 | 0.05 |
| 홈 | 60KB | 20KB | 40KB | `posts` 40KB | 첫 사진(AVIF 1600) 250KB | 2.5초 | 0.05 |
| 게시물 | 150KB(블로그 이미지 45장 글 기준) | 20KB | 50KB(미디어 칸·복사) | 없음(JSON 섬) | 대표 이미지 1장 150KB | 2.5초 | 0.05 |
| 소재 보드 | 30KB | 20KB | 45KB | `board` 40KB + `posts` 40KB | 480 썸네일, 첫 화면 24장 지연 로드 | 3.0초 | 0.05 |
| 그래프 | 30KB | 25KB | 80KB(공통 코어 + 보기 하나 조각, 04 §13) | `graph` 60KB | 첫 그림 뒤 원형 썸네일 지연 로드(별자리) | 3.0초 | 0.05 |
| 검색(전역) | | | +10KB | `search` 300KB(2026-12-13 200→300), 처음 열 때만 | | | |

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

8-9(2026-12-13, 사용자 결정 "제목·목차 글꼴 통일"): 제목도 Pretendard(`VP Sans`)로 바꾸고 세리프는 인플루언서 원문 인용에만 남겼다. EB Garamond는 지웠고, Noto Serif KR은 인용 문단(`>` 줄이 있는 문단) 글자 + ASCII로만 서브셋해 라틴까지 그린다(`unicode-range` 없음, `subset_fonts.py --serif-text-file`), 굵기 축 380~400. 실측 VP Sans 213KB + Noto Serif KR 203KB = 416KB. 위 표는 7-7 기록이다.

- 글자 집합: `wiki/**/*.md`, `outputs/**`, `site/src/**`의 화면 문구, ASCII 전체. 2026-12-12 위키·초안 기준 1,158자(한글 976자). 측정: `pyftsubset --text-file=… --flavor=woff2 --layout-features='*'`(fonttools, 굵기 축 유지).
- 빌드 점검: 렌더된 글자 중 서브셋에 없는 글자는 경고로 목록을 낸다(시스템 글꼴로 대체됨). 새 게시물이 새 글자를 쓰면 다음 빌드의 서브셋에 자동으로 들어간다.
- Pretendard는 예약 글꼴 이름(RFN "Pretendard")이 있는 OFL이라(`site/src/assets/fonts/LICENSE-Pretendard.txt`) 서브셋하면 같은 이름으로 배포할 수 없다. 서브셋 파일의 이름 표와 CSS `font-family`를 `VP Sans`로 바꾸고 OFL 원문을 함께 싣는다. 그래서 7-7에서 `tokens.css`의 `--font-body` 첫 값과 `DESIGN.md` Typography 글꼴 이름을 함께 고친다. 대안(이름을 안 바꿈)은 공식 dynamic subset(유니코드 범위로 나눈 원본 파일 묶음)이지만 요청 수가 많아 택하지 않는다. Noto Serif KR·EB Garamond는 RFN이 없다.
- SUITE(`SUITE-Variable.woff2`, `LICENSE-SUITE.txt`)는 쓰지 않으므로 7-7에서 지운다(DESIGN.md Assets). Pretendard·Noto 전체 파일은 서브셋 입력으로 레포에 남기되 `dist/`에 싣지 않는다.

## 9. Obsidian 제외 (7-14)

`.obsidian/app.json`의 `userIgnoreFilters`에 이미 `site/`가 있다(2026-12-12 확인: `scripts/`, `.venv/`, `docs/`, `.claude/`, `site/`). `site/node_modules`, `site/dist`, `site/.cache`, `site/.astro`가 모두 이 안이라 더할 것은 없다. 7-14에서 이 상태를 확인한다. 7-13에서 만든 `.github/`는 점으로 시작하는 폴더라 Obsidian이 원래 색인하지 않으므로 더하지 않는다. 루트에 다른 새 폴더를 만들면 그때 더한다.

## 10. 확정된 결정

| ID | 이 문서에서 쓰는 방식 |
|---|---|
| W1 | GitHub Pages, 1GB 사이트 한도 → 미디어 500MB·사이트 600MB 예산 |
| W2 | 원본은 그대로, 파생본만 사이트에(4절) |
| W3 | Astro 정적 출력, `glob()` 로더(03) |
| W7 | Actions, 원본 해시 키 캐시(파생본·LFS), 파생본이 없는 원본만 LFS로 받기, 5일마다 캐시 유지, 한도 부족 시 로컬 파생본 캐시를 씨앗으로(5.5) |
| W8 | 제품 사진은 로컬에서 축소본을 만들어 `site/`에 커밋 |
| W16 | (2026-12-12 변경) 소스 레포 `contents-wiki`를 public으로 바꾸고 그 레포의 Actions가 빌드해 같은 레포 Pages(Source = GitHub Actions)로 배포. 빌드 결과물은 커밋하지 않고 `github-pages` 아티팩트(보관 1일)로만 넘김. 별도 배포 레포·PAT 없음, secret은 `VP_SITE_PASSWORD` 하나. `base` = `/contents-wiki` |
| W17 | 개별 페이지 `/p/{h}/`(03 2.1), `pathSalt`는 `site/crypto/paths.json`(레포 공개 뒤로는 누구나 읽음, 3절), 빌드 2·7단계에서 E8 |
| S7 | 본문 글꼴 Pretendard(서브셋 이름 `VP Sans`) |
| D3 | 한글 제목 Noto Serif KR |
| design.md 7.6 | 3단 폭 480·960·1600, 720p H.264 faststart + 포스터, `page-full` 타일, 내용 해시 이름, 바뀐 원본만 재생성, Obsidian 제외 |

## 11. 검증 체크리스트

| 항목 | 확인 방법 | 작업 |
|---|---|---|
| 버전 고정 | `site/package.json`에 `^`·`~` 없음, `npm ls astro` = 7.5.1, `node -v` = v24.18.0(CI 로그) | 7-6 |
| `site`·`base` | `dist` HTML의 모든 내부 주소가 `/contents-wiki/`로 시작(`grep -rhoE '(href\|src)="/[^"]*' dist \| grep -vc '="/contents-wiki/'` = 0). 본문은 암호문이라 평문 단계의 전체 주소는 `check.mjs --post`가 본다 | 7-6, 7-13, 8-1 |
| 파생본 규칙 | 표본 원본마다 변형 수·폭이 4.2절과 같음, 원본보다 큰 폭 없음, 영상 짧은 변 ≤ 720·`moov`가 앞(`ffprobe`) | 7-7 |
| 바뀐 원본만 재생성 | 캐시가 찬 상태에서 사진 1장만 바꾼 커밋 → `media.mjs` 로그 "새로 1" | 7-7, 8-7 |
| 미디어 예산 | `du -sh dist/m` ≤ 500MB, `find dist -size +50M` 0건, 4.4 표 옆에 실측 기록 | 7-7, 8-7 |
| 사이트 총용량 | `du -sh dist` ≤ 600MB(Pages 1GB) | 8-7 |
| LFS 대역폭 | 첫 빌드 로그 "LFS 객체 1432/1432"(약 1.85GB). 캐시 적중 빌드는 "받을 원본 계산" 뒤 LFS 단계가 건너뜀, 새 게시물 빌드는 그 게시물 원본만 받음. GitHub 결제 화면의 월 LFS 사용량 기록 | 7-13, 8-8 |
| 캐시 유지 | `gh cache list`에 `media-v1-…`·`lfs-v1-…`. 7일 넘게 push가 없어도 keepalive 뒤 빌드가 캐시 적중. 미디어 단계를 일부러 실패시킨 실행 뒤 `media-v1-partial-…`가 생기고 다음 실행이 그것을 복원 | 7-13, 8-8 |
| Pages 설정 | `gh api repos/sguys99/contents-wiki/pages`의 `build_type` = `workflow`, `_astro/`·`_data/` 파일이 사이트에서 열림(`.nojekyll` 없이), 환경 `github-pages` 배포 브랜치 `main`만 | 7-13 |
| 배포 | `main` push → `site` 실행 1회, `build`·`deploy` 성공, 환경 URL = `https://sguys99.github.io/contents-wiki/`. 로그인·전 페이지 순회(`auth-check.mjs https://sguys99.github.io/contents-wiki/ --crawl`) | 7-13 |
| 권한·액션 고정 | 워크플로 최상위 `permissions: {}`, `build` 잡 `contents: read`만, `deploy` 잡 `pages: write`·`id-token: write`만. 모든 `uses:`가 40자 SHA + 태그 주석(`grep -E 'uses: [^ ]+@[0-9a-f]{40} # v' .github/workflows/*.yml`). actionlint 오류 0 | 7-13 |
| 비밀값 | 실행 로그 전체(`gh run view --log`)에 비밀번호 문자열 0건(가려진 `***`만), secret이 빠지면 "비밀번호 secret 확인" 단계에서 실패 | 7-13, 8-2 |
| 주소 생성 | `dist/p/` 폴더 101개, 고정 페이지 12개, E8 0(03 11절) | 7-6 |
| 로컬 빌드 같은 결과 | 같은 커밋의 CI·로컬 `dist` HTML·`.vpe` `diff` 0 | 7-13 |
| 성능 예산 | Lighthouse(홈·게시물·보드·그래프) 7절 표 이하, LCP·CLS 기록 | 8-7 |
| 빌드 시간 | 6절 네 경우 실측 | 8-7 |
| 글꼴 | `dist`의 woff2 3개 합 ≤ 650KB, SUITE 파일 없음, 서브셋 누락 글자 중 한글·라틴 0(그 밖의 드문 문자 ෆ 無 秋 𓇼 등은 시스템 글꼴로 대체, 오케스트레이터 결정 2026-12-12). 650KB까지 5KB 남음: 새 글자로 넘으면 예산을 다시 정한다 | 7-7 |
| Obsidian | Obsidian 검색에 `site/` 파일이 나오지 않음 | 7-14 |
| 운영 리허설 | 새 게시물 수집 → 위키 → push → `site` 실행 → 사이트 반영, 그 게시물 원본만 LFS로 받음, 씨앗 경로(5.5)도 한 번 | 8-8 |

## 12. 열린 질문

1. 아티팩트·로그 보관 기간. 5.4는 디버깅용으로 7일을 권한다(Pages 아티팩트는 워크플로가 1일로 정함). 이전 설계의 "1일"은 public 레포 로그 노출을 줄이려던 값이라 지금은 이유가 약하다.
2. 다른 사람의 클론이 소유자 LFS 대역폭을 쓰는 문제(5.3). 사용량이 늘면 raw를 LFS에서 빼거나 레포를 다시 private으로 돌리는 방안(그러면 GitHub Free에서 Pages가 안 됨)을 정해야 한다. 8-8에서 월 사용량을 보고 판단한다.

- 닫은 질문(2026-12-12): PAT 만료 기간은 PAT가 없어져 닫았다(W16 변경). 첫 CI 빌드는 7-13에서 바로 CI로 돌리기로 했다(decisions.md "Phase 7 후반 결정"). 로컬 파생본을 씨앗으로 쓰면(5.5) 첫 빌드의 LFS 1.85GB와 약 1시간을 아낄 수 있지만 결정대로 CI에서 만든다.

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

## 구현 메모 (7-13)

2026-12-12 기준. 5절은 W16 변경에 맞춰 다시 썼다.

- **워크플로**: `.github/workflows/site.yml`(빌드·배포), `.github/workflows/site-cache-keepalive.yml`(5일마다 캐시 복원). actionlint 1.7.12(shellcheck 포함, `rhysd/actionlint` 도커 이미지) 오류 0.
- **10단계 `bundle.mjs` 없앰**: 묶기는 `actions/upload-pages-artifact`가 한다. `build.mjs`는 9단계(`[n/9]`).
- **lint 명령**: `uv run python …`은 프로젝트 환경 전체(mlx-whisper·ocrmac 등 macOS 전용)를 맞추려 해서 ubuntu에서 실패한다. lint는 pyyaml만 쓰므로 `uv run --no-project --with pyyaml==6.0.4`로 바꿨다(로컬도 같음, uv.lock과 같은 버전).
- **기준 경로 한 곳**: `site/src/lib/site-base.ts`(`DEFAULT_BASE = "/contents-wiki"`). 시험의 주소 글자도 `/contents-wiki/`로 바꿨다(vitest 302개 통과).
- **`media.mjs --plan`**: 원형 썸네일(`d160.webp`)도 원본에서 만들므로, 그 변형이 캐시에 없는 카드 사진 원본을 `lfs-need.txt`에 더했다. LFS 캐시 키용 `lfs-oids.txt`(사이트가 쓰는 raw 원본 oid 1,432개)를 새로 쓴다.
- **CI 흐름 모의 실험**(로컬, 포인터만 있는 클론 `GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1`): 캐시 없이 `--plan` → 받을 원본 1,432개(로컬 계획과 `media-plan.txt` 같음). 파생본 캐시를 넣고 영상·사진·GIF id 3개의 파생본을 지운 뒤 `--plan` → 3개(원형 썸네일 2 포함), 워크플로의 받기 단계 그대로 → 3객체 5.6MB만 받음, `git status`에 raw 변경 없음, `media.mjs` "새로 3", "LFS 객체 3/1432"라 LFS 캐시는 저장하지 않는 쪽으로 판단.
- **로컬 빌드(기본 base `/contents-wiki/`)**: 112쪽, 내부 주소 18,537개 확인, 배포물 검사 통과(A2·A3·A4·B1·B2·C1·C2 0), 사이트 342.5MB(`dist/m` 335.9MB), 10.1초. `dist` HTML의 `/`로 시작하는 주소 중 `/contents-wiki/` 밖 0건.
- **Pages 흉내 서버**(`/contents-wiki/` 아래에만 `dist`, 폴더 → `index.html`, 끝 `/` 없는 폴더 → 301, 없는 주소 → `404.html` 상태 404): 봉투 밖 HTML·CSS의 내부 주소 42개 모두 200. `auth-check.mjs --crawl` 40항목 중 39 통과, 전 페이지 110쪽 콘솔 오류 0. 실패 1건 "만료 뒤 다시 로그인 → 보던 페이지(해시 포함)"는 시험의 경쟁 조건이다: 로그인은 `#node=x`까지 붙여 돌려보내지만, 응답이 빠른 서버에서는 그래프 화면이 먼저 그려져 없는 노드 `x`를 해시에서 지운다(`scripts/graph/main.ts` `writeHash`). `astro preview`(같은 dist)에서는 34항목 모두 통과.

## 구현 메모 (7-13 첫 배포, 2026-12-13)

- CI에서 처음 드러난 두 가지: (1) lint의 인용 대조가 `fetch_blog.MARKER_RE`를 import해 `requests`·`beautifulsoup4`가 필요하다. `--with beautifulsoup4==4.15.0 --with requests==2.34.2`(uv.lock 버전)를 build.mjs와 site.yml에 더했다. (2) 장면 클립 `raw/**/clips/`는 gitignore라 CI에 없다. lint L5는 그 `clips/` 폴더가 없으면 경고로 낮춘다(폴더가 있는데 파일이 없으면 오류).
- 첫 배포는 5.5 씨앗(로컬 `site/.cache/media` 352MB tar, prerelease `media-seed-fe076ad`)으로 했고 캐시 저장 뒤 릴리스·태그를 지웠다. 씨앗 빌드 1분25초, 이후 평소 빌드 1분38초(LFS 받기 0개).
- 레포를 처음 public으로 바꾸는 커밋들은 `[skip ci]`로 올려 씨앗 없는 자동 빌드(LFS 1.85GB)를 막았다.

## 구현 메모 (8-5)

- **GIF 루프 5초 멈춤**: 84행 표의 `<video autoplay muted loop>` 동작을 바꿨다. 화면에 들어오면 재생하고 5초 뒤 멈춘다(WCAG 2.2.2 움직이는 내용 5초). 화면에서 벗어나면 멈추고 시간도 지우며, 다시 들어오면 5초 더 재생한다. 사진 보기에서는 "움직임 켜기/멈추기" 단추(`tbtn`)로 끝까지 반복 재생하거나 멈춘다. 열면 재생으로 시작하고, 움직임 줄이기 설정이면 정지로 시작한다(`scripts/viewer.ts` `gifControl`). 사진 칸 미리보기 복제본도 같다. 움직임 줄이기 설정이면 처음부터 재생하지 않는다(그대로). `scripts/media.ts` `AUTO_MS`, `scripts/post.ts`.
- **GIF 루프 이름**: 대체 텍스트가 있으면 `aria-label`, 없으면 `aria-hidden="true"`(빈 이름 영상이 남지 않게). `remark-vp-wiki.ts`.

## 구현 메모 (8-7)

성능 검수(`docs/web/review/8-7-performance.md`). 도구 `docs/web/mockups/tools/perf.mjs`(Lighthouse 13.8.0, 로그인 뒤 쪽, 첫 방문·재방문 전송량), `graph-perf.mjs`(04 13절).

- **글꼴**: Noto Serif KR 서브셋을 `tokens.css` @font-face `unicode-range` 안의 글자로만 만든다(`fonts.mjs`가 범위를 읽어 `subset_fonts.py --noto-range`로 넘기고 캐시 지문에 넣음). 범위 밖 글자(라틴·숫자·기호·한자)는 EB Garamond·VP Sans·시스템 글꼴이 그리므로 받기만 하고 쓰이지 않았다. Noto 329KB(글리프 1,526) → 262KB(1,052), 합계 653KB → 586KB(예산 650KB, 64KB 남음). 보이는 글자는 같다.
- **본문 글꼴 preload**: 7절 "본문 글꼴만 preload"가 빠져 있었다. `Base.astro`가 `VPSans-wght.woff2?url`로 같은 해시 주소를 `<link rel="preload" as="font" crossorigin>`로 건다.
- **바닥글 CLS**: 복호화·데이터 불러오기 동안 `<main>`이 비어 바닥글이 첫 화면에 보였다가 밀려 내려가 Lighthouse 데스크톱 CLS 0.055~0.092(모바일 0.11~0.20)였다. `<main>`이나 그 안 영역에 `aria-busy="true"`가 있는 동안 `.foot`를 `visibility: hidden`으로 둔다(`site.css`). 고친 뒤 9쪽 모두 0(GIF 게시물만 3번 중 1번 0.028 → 아래).
- **미디어 칸 첫 사진 자리**: `.pp-frame img`가 `width: auto`라 받기 전 폭 0이었다가 받은 뒤 자리를 잡아 아래 띠를 밀었다(GIF 게시물 0.028). `<picture>`를 칸 폭으로 펴고(그래야 사진의 % 폭이 순환하지 않는다) 사진에 받은 뒤 폭과 같은 값(sizes `paneSizes`와 칸 폭 중 작은 값)을 처음부터 준다. 사진이 그 폭보다 좁게 그려질 때(높이 상한)는 `object-fit: contain`이라 보이는 그림이 같다. GIF 루프 `<video>`는 `style="--vw:{폭}px"`(`gifLoop`)로 `min(100%, var(--vw))`. 1440·1280·1024·375에서 배포본과 칸 크기·화면 픽셀 같음(띠 썸네일 받는 시점 차이만).
- **미디어 캐시 키**(5.3): `media-plan.txt`에 원형 썸네일 줄을 넣었다. 8-3 C5로 카드 사진 고르기가 바뀐 뒤 id 목록이 같아 키가 맞고 저장을 건너뛰어, 실행마다 원본 22개(15MB)를 LFS로 받아 썸네일을 다시 만들었다(dfead35 뒤 5회). 다음 push에서 키가 바뀌어 한 번 더 받고 새 키로 저장한 뒤로는 0이어야 한다(8-8에서 확인).
- **데이터 크기 경고**: `check.mjs` E7이 `.vpe`가 03 6절 목표(posts 40, board 40, search 200, graph 60KB)를 넘으면 WARN을 낸다. 지금 search 196.1KB(98%).
- **Range**: Pages가 영상에 `206 Partial Content`·`accept-ranges: bytes`로 답한다(7절 확인 항목).
- **빌드 시간**(6절):

| 경우 | 목표 | 실측 |
|---|---|---|
| CI 첫 빌드(캐시 없음) | 150분 | 재지 않음. 첫 배포를 씨앗(5.5)으로 해서 캐시 없는 실행이 없다(7-13) |
| CI 캐시 적중 | 10분 | 2분 6초(461301a: build 잡 100초 중 빌드 단계 38초·ffmpeg 설치 16초·아티팩트 13초, deploy 19초). 이전 세 실행 1분 50초~2분 |
| CI 새 게시물 1건 | 15분 | 8-8 운영 리허설에서 잰다 |
| 로컬 첫 빌드(M5) | 30분 | 7-7 실측 미디어 702초(약 12분) |
| 로컬 캐시 적중 | | 8.5초(3회 9.4·8.5·8.5초. astro 3.1, 6b 복사 1.9, 배포물 검사 1.3, 빌드 전 점검 0.8, lint 0.4초) |
| 로컬 원본 하나 바뀜 | | 사진 1장 11.0초(미디어 2.4초, "새로 1"), 영상 1개 10.8초(미디어 2.6초) |

- **크기**(4.4·7절): 미디어 336.1MB / 500MB(파일 5,691개, 영상 97개 157MB·AVIF 3,061개 90MB·WebP 2,533개 89MB, 가장 큰 파일 10.5MB), 사이트 339.2MB / 600MB(Pages 1GB의 33%), 파일 5,851개, HTML 112쪽 2.0MB, `_astro` 1.1MB, `_data` 276KB.
