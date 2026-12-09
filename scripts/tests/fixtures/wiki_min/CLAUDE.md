# CLAUDE.md (통합 테스트 fixture)

lint L25가 읽는 두 절만 실제 CLAUDE.md 형식대로 둔다.

## 분류 체계 (`content_type`, 게시물당 1개)

| 값 | 의미 |
|---|---|
| `recipe` | 제품을 재료로 쓴 요리 레시피가 중심 |
| `review` | 사용 후기, 맛/품질 평가가 중심 |
| `promo` | 제품 소개·홍보 문구 중심 (사용 장면 적음) |
| `lifestyle` | 일상/살림 컨텐츠 속 자연스러운 노출 |
| `gift` | 선물·패키지·언박싱 중심 |
| `info` | 건강·식품 정보 전달 중심 |

- 보조 분류는 `tags`(자유 태그: 요리명, 재료, 상황 등).

## 제품 slug 목록

상세는 `wiki/products/{slug}.md`. fixture에는 제품 2개만 둔다.

- `trofico-4drops`: Trofico (4Drops) / 4DROPS 100ml·500ml
- `vassilakis-eg200`: Vassilakis / EG200

## 스키마·템플릿 참조

- 실제 레포의 `.claude/skills/write-wiki/references/`
