<!-- build_index.py가 생성한다. 손으로 고치지 않는다 (CLAUDE.md 운영 규칙 5). 갱신: uv run python scripts/build_index.py -->

# 게시물 인덱스

## 요약

- 총 게시물: 2건
- 플랫폼/포맷: blog/blog-post 1 · insta/carousel 0 · insta/reel 1 · insta/single-image 0
- 제품: [[wiki/products/trofico-4drops]] 1 · [[wiki/products/vassilakis-eg200]] 1
- 유형: recipe 1 · review 1 · promo 0 · lifestyle 0 · gift 0 · info 0
- 인플루언서: 2명

## 종합 페이지

없음

## 게시물

| 게시일 | 플랫폼/포맷 | 인플루언서 | 제품 | 유형 | 요리/주제 | 위키 | 원본 |
|---|---|---|---|---|---|---|---|
| 2026-01-05 | insta/reel | [[wiki/influencers/dailyoil.kim\|dailyoil.kim]] | [[wiki/products/vassilakis-eg200\|EG200]] | review | EG200 하나로 끝나는 아침 루틴 | [[wiki/posts/20260105-insta-dailyoil.kim-C0aBcDeFgHi\|260105 dailyoil.kim]] | [원본](https://www.instagram.com/reel/C0aBcDeFgHi/) |
| 2025-10-20 | blog/blog-post | [[wiki/influencers/samplecook\|samplecook]] | [[wiki/products/trofico-4drops\|4DROPS]] | recipe | 토마토 카프레제 | [[wiki/posts/20251020-blog-samplecook-224000000001\|251020 samplecook]] | [원본](https://m.blog.naver.com/PostView.naver?blogId=samplecook&logNo=224000000001) |

## 협찬 표기 없는 게시물

raw에서 협찬·광고 표기를 찾지 못한 게시물(`disclosure: false`). 인스타 앱의 "유료 광고" 라벨은 raw에 남지 않아 따로 확인해야 한다.

없음

### 확인 불가

raw로는 표기 여부를 알 수 없는 게시물(`disclosure: null`).

| 게시일 | 플랫폼/포맷 | 인플루언서 | 제품 | 위키 | 원본 |
|---|---|---|---|---|---|
| 2026-01-05 | insta/reel | [[wiki/influencers/dailyoil.kim\|dailyoil.kim]] | [[wiki/products/vassilakis-eg200\|EG200]] | [[wiki/posts/20260105-insta-dailyoil.kim-C0aBcDeFgHi\|260105 dailyoil.kim]] | [원본](https://www.instagram.com/reel/C0aBcDeFgHi/) |

## 위키 미작성

raw에 수집됐지만 `wiki/posts/{stem}.md`가 없는 게시물.

| 게시일 | 플랫폼/포맷 | stem |
|---|---|---|
| 2025-11-01 | blog/blog-post | `20251101-blog-samplecook-224000000002` |

## 수집 실패

- `raw/_failed.md` 기록: 1건 (누적 기록, 다시 수집해 성공한 건도 남아 있음) [[raw/_failed.md]]
- Notion 수집 상태: index는 Notion을 읽지 않는다. `uv run python scripts/ingest.py --check --batch .queue/{blog,insta}.jsonl`로 확인 (값은 Notion `수집 상태`와 같은 기준)
