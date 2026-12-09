# wiki_min: 통합 테스트용 최소 Vault

`scripts/tests/test_wiki_integration.py`가 쓰는 fixture. 게시물 2개(블로그 recipe + Notion, 인스타 reel review, Notion 없음), 인플루언서·제품 허브 각 2개, 위키 미작성 raw 1개, `raw/_failed.md` 1행. 이미지·영상은 LFS 밖의 자리표시 바이트다.
`build_index.py`를 돌린 "빌드된 상태"로 커밋한다(`index.md`와 허브 auto 구역이 최신). `expected/`는 그 결과의 골든 사본이다. lint는 `wiki/`만 보므로 이 README와 `expected/`는 검사 대상이 아니다.
게시물·허브를 고친 뒤 골든 갱신: `UPDATE_GOLDEN=1 uv run pytest scripts/tests/test_wiki_integration.py`
