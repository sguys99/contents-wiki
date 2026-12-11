# 바나플레이스 인플루언서 컨텐츠 위키

바나플레이스가 협찬한 인플루언서 게시물(네이버 블로그, 인스타 릴스, 인스타 캐러셀)의 원본을 수집·보존하고, 구조화한 위키로 정리하는 레포입니다. 위키는 자사 컨텐츠(블로그 글, 인스타 캐러셀/캡션, 릴스 대본, 상세페이지/광고 소재)를 다시 만들 때 재료로 씁니다.

> 구축 진행 중입니다. 진행 현황과 상세 설계는 [docs/plan.md](docs/plan.md)에 있습니다.

## 사용법

Claude Code에서 자연어로 요청합니다.

```
이 링크 ingest 해줘 https://blog.naver.com/xxx/123
Notion에서 미수집 건 10개 처리해줘
```

- 단건: 원본을 `raw/`에 저장한 뒤 `wiki/posts/`에 게시물 페이지를 쓰고, 인플루언서·제품 허브와 `index.md`를 갱신합니다.
- 일괄: Notion DB `인플루언서 협찬 게시물`을 수집 큐로 읽어 같은 과정을 반복하고, 처리 상태를 Notion에 기록합니다.

열람은 Obsidian에서 레포 루트를 Vault로 열어서 합니다. 위키 페이지가 `raw/`의 이미지를 바로 임베드합니다.

### 사전 준비

- `uv sync`: Python 의존성 설치 (yt-dlp, gallery-dl, mlx-whisper, ocrmac 등)
- Git LFS: `raw/`의 이미지·영상·오디오는 LFS로 관리합니다
- ffmpeg: 영상 오디오 분리, 장면 분할, 클립 생성에 사용합니다
- 인스타 수집은 로컬 Chrome 로그인 쿠키를 직접 읽습니다. 쿠키 파일은 레포에 저장하지 않습니다.

## 폴더 구조

```
contents-wiki/          # 레포 루트 = Obsidian Vault
├── CLAUDE.md           # 운영 규칙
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
├── scripts/            # 수집·미디어 처리·index 생성·lint 스크립트
├── .claude/skills/     # ingest-post, write-wiki 등 스킬
└── docs/              # 진행 현황(plan.md), 결정, 구조 지도, 웹 위키 계획, 완료 기록
```

## 참고

- 이 레포는 private로 유지합니다. 인플루언서 실명과 로그인 쿠키 경로를 다룹니다.
- `raw/`는 수정하지 않습니다. 위키의 모든 서술과 인용은 `raw/`에 근거합니다.
