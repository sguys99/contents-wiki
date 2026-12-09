# CLAUDE.md

## 노션 데이터 소스

Notion MCP(`mcp__claude_ai_Notion__*`)로 읽고 쓴다. 내용은 노션이 원본이며, 로컬에 복사하지 않는다.

- 페이지: [인플루언서 협찬 현황](https://app.notion.com/p/4316150bf13c80c3a037cd4976382735) (경로: 마케팅/ 디자인 / 마케팅)
- 인라인 DB "인플루언서 협찬 게시물": `collection://4316150b-f13c-8182-8ffe-000ba60b8a38`
  - 조회: `notion-query-data-sources`의 `mode: "rows"`에 위 collection URL을 넘긴다
  - 컬럼: `이름/채널`(title), `번호`(number, 같은 인플루언서의 블로그·인스타 게시물이 같은 번호를 공유), `링크`(url), `게시물 유형`(블로그/인스타), `경로`(네이버 카페/김형록 지인/쇼핑커넥트), `협찬 제품 태그`(트로피코/EG200/MG200, 다중 선택), `협찬 수량`(number, 협찬 1건의 총 병수)
