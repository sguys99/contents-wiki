# 바나플레이스 인플루언서 컨텐츠 위키

바나플레이스가 협찬한 인플루언서 게시물(네이버 블로그, 인스타 릴스, 인스타 캐러셀)의 원본을 수집·보존하고, 구조화한 위키로 정리하는 레포입니다. 위키는 자사 컨텐츠(블로그 글, 인스타 캐러셀/캡션, 릴스 대본, 상세페이지/광고 소재)를 다시 만들 때 재료로 씁니다.

> 수집·위키 파이프라인, 웹 위키 배포, 마무리 검수(Phase 8)까지 끝났습니다. 진행 현황은 [docs/plan.md](docs/plan.md)에 있습니다.

## 사용법

Codex 또는 Claude Code에서 이 저장소를 열고 한국어로 요청합니다.

```
이 링크 ingest 해줘 https://blog.naver.com/xxx/123
Notion에서 미수집 건 10개 처리해줘
```

- 단건: 원본을 `raw/`에 저장한 뒤 `wiki/posts/`에 게시물 페이지를 쓰고, 인플루언서·제품 허브와 `index.md`를 갱신합니다.
- 일괄: Notion DB `인플루언서 협찬 게시물`을 수집 큐로 읽어 같은 과정을 반복하고, 처리 상태를 Notion에 기록합니다.

열람은 Obsidian(레포 루트를 Vault로 열기) 또는 웹 위키(아래)에서 합니다. 편집은 Obsidian과 프로젝트 스킬로 하고, 웹은 읽기 전용입니다.

### Codex로 시작하기

저장소 루트에서 새 세션을 엽니다. [AGENTS.md](AGENTS.md)에 작업별 시작점과 검사 명령이 있습니다. 아래 예시 중 첫 번째 요청으로 기존 게시물의 상태를 확인하면 새로 수집하거나 파일을 바꾸지 않고 스킬을 시험할 수 있습니다.

```text
$ingest-post https://blog.naver.com/spspxm123/224054896987 수집 상태만 확인해줘
$write-wiki 위키가 아직 없는 게시물 목록만 보여줘
$create-content EG200과 MG200을 비교하는 인스타 캐러셀 초안을 써줘
```

- 세 요청은 각각 독립적입니다. 마지막 요청은 `outputs/`에 초안을 만듭니다.
- `.agents/skills/`에서 기존 `.claude/skills/`의 세 폴더를 상대 심볼릭 링크로 연결합니다. 스킬은 원본 한 곳만 수정합니다. 목록에 안 보이면 `ls -l .agents/skills/`로 링크를 확인하고 세션을 다시 엽니다.
- Notion 큐 조회와 상태 기록에는 Codex의 Notion 연결이 필요합니다. URL 단건 처리와 로컬 위키 작업은 연결 없이 할 수 있습니다.

### 사전 준비

- `uv sync --locked`로 Python 3.12 환경을 준비합니다. Linux에서도 위키 편집·검사와 테스트를 할 수 있도록 OCR(ocrmac)은 macOS에서, 전사(mlx-whisper)는 Apple Silicon Mac에서만 설치합니다.
- 루트에서 `uv run pytest -q`, `uv run python scripts/build_index.py --check`, `uv run python scripts/lint_wiki.py`로 테스트와 위키 상태를 확인합니다.
- Git LFS: `raw/`의 이미지·영상·오디오는 LFS로 관리합니다
- ffmpeg: 영상 오디오 분리, 장면 분할, 클립 생성에 사용합니다
- 인스타 수집은 로컬 Chrome 로그인 쿠키를 직접 읽습니다. 쿠키 파일은 레포에 저장하지 않습니다.
- Node 24: 웹 위키 로컬 빌드(`site/.nvmrc`)

## 웹 위키

팀원이 브라우저에서 위키를 읽고, 소재를 고르고, 제품·게시물·인플루언서 관계를 그래프로 따라가는 읽기 전용 사이트입니다.

- 주소: https://sguys99.github.io/contents-wiki/ (로그인 필요, 아이디 `admin`). 비밀번호는 2026-12-13에 아래 절차로 바꿨고 팀에 직접 전달합니다(레포·문서에 쓰지 않음)
- 본문·데이터는 빌드 때 비밀번호로 암호화되고(AES-GCM, PBKDF2) 브라우저에서 풀립니다. 페이지 주소는 의미 없는 해시(`/p/{hash}/`)이고 검색엔진 색인을 막습니다. 다만 소스 레포가 public이라 원문은 레포에서 볼 수 있습니다.
- 설계와 명세: [docs/web/decisions.md](docs/web/decisions.md), [docs/web/spec/](docs/web/spec/) (01 화면 ~ 06 빌드·배포)

### 배포

- `main`에 푸시하면 `.github/workflows/site.yml`이 빌드해 GitHub Pages로 배포합니다. 트리거 경로는 `wiki/`, `raw/`, `outputs/`, `site/`, lint가 읽는 스크립트, 워크플로 파일입니다. 평소 빌드는 약 2분입니다.
- 수동 실행: `gh workflow run site.yml`
- 토큰이 따로 없습니다. 같은 레포가 빌드하고 배포하므로 PAT·배포 키가 필요 없고, 워크플로 권한은 빌드 `contents: read`, 배포 `pages: write`·`id-token: write`뿐입니다. 비밀값은 Actions secret `VP_SITE_PASSWORD` 하나입니다.
- Codex와 Claude Code는 사용자가 명시적으로 지시할 때만 커밋·푸시·배포합니다.

### 로컬 빌드

```sh
cd site
npm ci                 # 처음 한 번 (Node 24)
npm run build          # site/.env에 VP_SITE_PASSWORD=… 한 줄 필요 (gitignore 대상)
npm test               # 단위 테스트
npm run check:pre      # 비밀번호 없이 빌드 전 점검만
```

빌드가 `빌드 전 점검: 오류 0`, `빌드 후 점검: 오류 0`, `배포물 검사: 통과`로 끝나면 CI에서도 통과합니다. 위키를 고친 뒤(write-wiki, create-content 스킬) 이 확인을 거칩니다.

### 비밀번호 변경

[docs/web/spec/05-login-encryption.md](docs/web/spec/05-login-encryption.md) 7절 순서대로 합니다: 새 salt(`node site/scripts/new-salt.mjs --yes`) → `site/.env` → 로컬 빌드와 로그인 점검 → `gh secret set VP_SITE_PASSWORD`(Claude Code의 `!`가 아닌 별도 터미널에서, `!` 안에서는 빈 값이 저장됨) → `site/crypto/kdf.json`만 커밋 → 팀원에게 직접 전달. 새 값은 어떤 파일·커밋 메시지에도 쓰지 않습니다.

### 캐시와 LFS 대역폭

- GitHub Free의 Git LFS 다운로드 한도는 월 10GB입니다. CI는 LFS 포인터만 받고, 미디어 파생본 캐시에 없는 원본만 골라 받습니다. 위키·화면만 바뀐 평소 빌드는 LFS를 받지 않고(0), 새 게시물이면 그 게시물의 원본만 받습니다. 두 캐시를 모두 잃으면 약 1.85GB를 다시 받습니다.
- Actions 캐시는 7일 동안 안 쓰면 지워지므로 `site-cache-keepalive.yml`이 5일마다 복원만 해서 살려 둡니다(LFS 대역폭을 쓰지 않음).
- 레포가 public이라 **다른 사람이 클론하거나 `git lfs pull`해도 소유자 LFS 한도가 쓰입니다**(1회 최대 약 1.9GB). 한도가 모자라면 로컬 파생본 캐시를 씨앗으로 올려 배포합니다([06 명세](docs/web/spec/06-build-media-deploy.md) 5.5절).

## 폴더 구조

```
contents-wiki/          # 레포 루트 = Obsidian Vault
├── AGENTS.md           # Codex 작업 지침과 검증 명령
├── CLAUDE.md           # 공통 운영 규칙, lint가 읽는 분류표·제품 목록
├── index.md            # 자동 생성 카탈로그 (수작업 편집 금지)
├── raw/                # 수집 원본, 불변 아카이브
│   ├── blog/{stem}/    # 본문, 이미지, 스크린샷, OCR
│   └── insta/{stem}/   # 캡션, 이미지/영상, 전사, 장면 클립, OCR
├── references/         # 회사 제공 자료 (소개서, 제품 이미지). 로컬 전용, git 미추적
├── wiki/
│   ├── posts/          # 게시물 1개 = 페이지 1개
│   ├── influencers/    # 인플루언서 허브
│   ├── products/       # 제품 허브
│   ├── overviews/      # 여러 게시물 종합 (레시피, 훅/카피 모음 등)
│   └── company/        # 회사 개요, 브랜드 메시지, 톤앤매너
├── outputs/            # create-content 초안 (draft.md, sources.md)
├── site/               # 웹 위키 Astro 프로젝트 (wiki/·outputs/·raw/를 읽기만 함)
├── scripts/            # 수집·미디어 처리·index 생성·lint 스크립트
├── .agents/skills/     # Codex용 스킬 링크
├── .claude/skills/     # ingest-post, write-wiki, create-content 공통 원본
├── .github/workflows/  # 웹 위키 빌드·배포, 캐시 유지
└── docs/               # 진행 현황(plan.md), 결정, 구조 지도, 웹 위키 명세(web/spec/), 완료 기록
```

## 참고

- 이 레포는 public입니다(2026-12-12 결정, [docs/web/decisions.md](docs/web/decisions.md) "Phase 7 후반 결정"). 쿠키·토큰·`.env`·`references/`는 커밋하지 않습니다.
- `raw/`는 수정하지 않습니다. 위키의 모든 서술과 인용은 `raw/`에 근거합니다.
