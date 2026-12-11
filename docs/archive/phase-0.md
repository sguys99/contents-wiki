# Phase 0 완료 기록: 기반 환경

> 완료 기록 원문(2026-12-11 `docs/plan.md`에서 옮김). `docs/plan.md`에는 작업 항목과 완료 여부만 둔다. 통째로 읽지 말고 작업 번호로 찾아 그 줄만 읽는다: `grep -n "^- \[x\] 0-7" docs/archive/phase-0.md`
> 현재 기준은 CLAUDE.md·스킬·스크립트 docstring이다. 여기 적힌 값이 그것과 다르면 그쪽이 맞다.

## Phase 0. 레포 정리와 기반 환경

목표: 템플릿 잔재를 치우고 수집 스크립트를 돌릴 환경을 만든다.

- [x] 0-1. 템플릿 잔재 삭제 후보를 사용자에게 확인받기: `README.md`(Next.js 템플릿 설명), `vitest.config.ts`, `.env.example`, `DESIGN.md`, `docs/*-template.md`, `.claude/agents/dev/*`(Next.js용), `.mcp.json`의 `shadcn` (완료 2026-12-09, 확정: 목록 전부 삭제하되 범용인 `.claude/agents/dev/code-reviewer.md`는 유지, 추가로 `img/`와 `skills-lock.json` 삭제. 디자인·다이어그램·humanize 스킬은 유지)
- [x] 0-2. 확인된 항목 삭제, README를 이 위키 소개(목적, 사용법, 폴더 구조 요약)로 교체 (완료 2026-12-09)
- [x] 0-3. `.gitignore` 정리: Next.js 항목 제거, `.venv/`, `__pycache__/`, `*.cookies`, `cookies.txt`, `.DS_Store`, Obsidian 작업공간 파일(`.obsidian/workspace*.json`) 추가, `/data/*` 규칙 제거 (완료 2026-12-09, 추가: `*.py[cod]`, `.pytest_cache/`, `.obsidian/cache`, `.claude/settings.local.json`)
- [x] 0-4. Git LFS 설정: `git lfs install`, `.gitattributes`에 `raw/**/*.{jpg,jpeg,png,webp,gif,mp4,m4a}` 추적 등록 (완료 2026-12-09, 대소문자 변형 JPG/JPEG/PNG/MP4 패턴도 추가, 레포 LFS 훅 설치)
- [x] 0-5. GitHub 원격 레포가 private인지 확인 (원격 미설정이면 생성 시 private로) (완료 2026-12-09, `gh repo view` 결과 `sguys99/contents-wiki` = PRIVATE)
- [x] 0-6. `uv` 프로젝트 초기화 (Python 3.12): `requests`, `beautifulsoup4`, `pyyaml`, `pillow`, `playwright`, `yt-dlp`, `gallery-dl`, `mlx-whisper`, `ocrmac`, `pytest` (완료 2026-12-09, uv 관리 Python 3.12.13, `requires-python = ">=3.12,<3.13"`로 고정(mlx·pyobjc·numba 휠 호환), pytest는 dev 그룹, `testpaths = ["scripts/tests"]`)
- [x] 0-7. 도구 동작 확인: `ffmpeg -version`, `.venv/bin/yt-dlp --version`, `.venv/bin/gallery-dl --version`, mlx-whisper 모델 1회 다운로드, `ocrmac` 한글 샘플 OCR (완료 2026-12-09: ffmpeg 9.0.2 scene detect 동작, yt-dlp 2026.12.06, gallery-dl 1.32.22, mlx-whisper large-v3-turbo 한글 전사 정상(모델 1.5GB, `~/.cache/huggingface`), ocrmac `framework='vision'` 한글 OCR 정상(livetext는 `unit='line'` 필요, 6배 느림), Playwright `channel='chrome'` 헤드리스 동작. 미검증: 실제 소음·음악 릴스, brew whisper 폴백)
- [x] 0-8. Obsidian: 레포 루트를 Vault로 열고 `scripts/`, `.venv/`, `docs/`, `.claude/`를 제외 폴더로 설정한 최소 `.obsidian/app.json` 커밋 대상에 추가 (완료 2026-12-09, 추가: `newLinkFormat: absolute`, `useMarkdownLinks: false`로 5.5의 루트 기준 wikilink와 맞춤. Vault 첫 열기는 사용자가 앱에서 "Open folder as vault")

완료 기준: `uv sync` 성공, 위 도구 버전 출력, `git lfs track` 결과에 raw 미디어 패턴 표시.
