# 8-8 운영 리허설

> 2026-12-13. 오케스트레이터가 직접 실행(비밀번호 입력은 사용자). 사용자 결정: 새 게시물 수집 없이 기존 게시물 1건의 위키를 고쳐 push → 자동 배포 → 사이트 반영까지 확인, 비밀번호는 실제 새 값으로 변경.

## 1. 위키 수정 → 배포 → 사이트 반영

| 단계 | 명령·확인 | 결과 |
|---|---|---|
| 위키 수정 | `wiki/posts/20260628-blog-dalcomcat_-224329684176.md` 요약 첫 문장 "아침 루틴에 쓰며 쓴 후기다" → "아침 루틴에 써 본 후기다"(8-4 탐지 LD-01-1, '쓰다' 두 뜻 겹침. 사실 변화 없음) | 1줄 |
| index·lint | `uv run python scripts/build_index.py`, `uv run python scripts/lint_wiki.py` | index 변화 없음, 오류 0·경고 0 |
| 로컬 빌드 | `cd site && npm run build` | 빌드 전·후 점검 오류 0, 배포물 검사 통과, 9.6초 |
| 배포 전 배포본 | 로그인 후 `/p/14e8a1c9d802/` 본문 글자 검사 | 옛 문장 있음, 새 문장 없음 |
| push | 커밋 `:memo: 8-8 운영 리허설` → main | `site` 워크플로 자동 실행 49063330643 |
| CI | build·deploy 모두 success. 파생본 캐시 복원 뒤 받을 LFS 원본 0개(앞 실행 49063022681도 0개, 8-7 캐시 키 보강 확인) | push → 실행 끝 143초 |
| 반영 | 같은 쪽 본문에 새 문장 | push → 화면 반영 148초 |

목표(spec 06 6절, CI 새 게시물 1건 15분)는 위키만 고친 경우라 미디어 새로 만들기가 없다. 새 게시물 1건(미디어 포함)의 CI 시간은 재지 못했다(새 수집 없음, 사용자 결정). 로컬에서는 사진 1장 11.0초·영상 1개 10.8초(8-7).

검사 스크립트: scratchpad `check-post.mjs`(배포본에 로그인해 해시 주소 쪽 `main` 글자에서 문장을 찾음). 해시는 `sha256("vp-path-v1\0" + pathSalt + "\0posts/" + stem)` 앞 12자.

## 2. 비밀번호 변경 (spec 05 7절)

| 절차 | 실행 | 결과 |
|---|---|---|
| 1 새 값 | 사용자가 정함. 짧고 추측하기 쉬운 값이라는 설명을 두 번 듣고 그대로 진행(받아들인 한계, W5) | 값은 어디에도 쓰지 않음 |
| 2 salt·kid | `node site/scripts/new-salt.mjs --yes` | kid fb62e4af → e04b0b9b, `site/crypto/kdf.json`만 바뀜 |
| 3 로컬 값 | 사용자가 별도 터미널에서 `site/.env` 편집 | `git check-ignore site/.env` 출력 |
| 4 로컬 확인 | `npm run build`(암호화 로그 kid e04b0b9b, 배포물 검사 통과), 미리보기 + `auth-check.mjs --crawl` | 40/40 통과(옛 kid 탭이 "비밀번호가 바뀌었습니다"로 가는 rotated 항목 포함) |
| 5 레포에 새 값 없음 | 새 값이 짧은 일반 낱말이라 기존 추적 파일에 같은 글자가 있음(도구·문서의 로그인 아이디 표기). 비밀값으로 새로 넣은 곳은 0: `kdf.json` 0, `git grep -n 'VP_SITE_PASSWORD=' -- ':!docs'` → README의 자리표시 줄 1(값 없음) | 새로 쓴 곳 0 |
| 6 CI 값 | 처음 `! gh secret set …`(Claude Code 안)은 입력 창을 띄우지 못해 빈 값이 저장됨 → 사용자가 별도 터미널에서 다시 실행 | secret 갱신 2026-12-13T01:49:06Z |
| 7 커밋·배포 | `kdf.json`과 문서 3곳 커밋 936c6f8 → 실행 49063022681 success(1분44초) | 배포된 로그인 화면 kid e04b0b9b |
| 7 배포본 확인 | `auth-check.mjs https://sguys99.github.io/contents-wiki/` | 34/34(원격 모드는 dist 변조 항목 제외), 로그인 → 본문 163ms |
| 8 팀 전달 | 사용자 몫 | 대기 |
| 9 W5 | `docs/web/decisions.md` W5를 "05 7절 절차로 변경(2026-12-13)"으로, spec 05 위험 표·site-c README의 옛 값 설명 정리 | 완료 |

절차 문서 보완: 6단계는 Claude Code의 `!` 안에서 돌리면 값을 묻지 못하고 빈 값을 저장한다. spec 05 7절에 "별도 터미널에서" 한 줄을 더했다. 빈 secret이면 CI 빌드가 첫 단계에서 멈추므로 빈 비밀번호로 배포되지는 않는다.

## 3. 남은 것

- 팀원에게 새 비밀번호 전달(사용자).
- LFS 월 사용량 기록: 토큰에 billing 범위가 없어 API로 읽지 못함. GitHub Settings → Billing에서 사용자가 확인. 이번 두 실행은 LFS 원본 0개.
- 새 게시물(미디어 포함) 1건의 CI 시간은 다음 실제 수집 때 잰다.
