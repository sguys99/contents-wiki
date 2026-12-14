# 03 데이터 스키마

> Phase 7-5 상세 명세. 구현 작업: 7-6(컬렉션·스키마·변환기·빌드 점검), 7-9(보드 데이터), 7-10(검색 색인), 7-11(그래프 데이터), 7-12(암호화 봉투는 `05-login-encryption.md`). 검증: 8-1.
> 기준 문서: `docs/web/decisions.md`(W1~W17, S·G·D), `docs/web/design.md` 7.3·7.6, `.claude/skills/write-wiki/references/schema.md`·`templates.md`, 시안 데이터 스크립트 `docs/web/mockups/build-data.mjs`.
> 수치는 2026-12-12에 이 레포에서 잰 값이다(명령은 각 절).

## 1. 목적과 범위

`wiki/`·`outputs/`·`raw/`를 읽기만 해서(운영 규칙 1) 사이트가 쓰는 데이터를 만든다. 이 문서는 (1) Astro 콘텐츠 컬렉션과 zod 스키마, (2) 위키 문법 → HTML 변환 규칙, (3) raw에서 꺼내는 필드, (4) 그래프·검색·보드·게시물 상세 JSON 형식, (5) 빌드 실패 조건을 정한다. 암호화 봉투 형식은 05, 미디어 파생본 이름·크기는 06, 그래프 배치 좌표는 04가 정한다.

## 2. 컬렉션

`site/src/content.config.ts`. 모든 컬렉션은 `glob()` 로더(Astro 5.0부터, 7.x 유지)로 레포의 원본 폴더를 직접 읽는다. `base`는 `site/` 기준 상대 경로다.

| 컬렉션 | `base` / `pattern` | 건수 (실측) | id | 경로 (W17, 2.1) |
|---|---|---|---|---|
| `posts` | `../wiki/posts` / `*.md` | 57 | stem 원형 | `/p/{h}/` |
| `influencers` | `../wiki/influencers` / `*.md` | 32 | slug | `/p/{h}/` |
| `products` | `../wiki/products` / `*.md` | 7 | slug | `/p/{h}/` |
| `overviews` | `../wiki/overviews` / `*.md` | 3 | 파일명 | `/p/{h}/` |
| `company` | `../wiki/company` / `*.md` | 1 | slug | `/p/{h}/` |
| `drafts` | `../outputs` / `*/draft.md` | 1 | 폴더명 | `/p/{h}/` |

- 건수 명령: `for d in posts influencers products overviews company; do ls wiki/$d/*.md | wc -l; done`, `ls outputs`.
- id(W3): 기본 `generateId`는 github-slugger로 소문자 kebab-case를 만들어 인스타 shortcode 대소문자가 사라진다. 모든 컬렉션에 아래 함수를 쓴다.

```ts
const keepCase = ({ entry }: { entry: string }) => entry.replace(/\.md$/, "");          // posts 등
const folderId = ({ entry }: { entry: string }) => entry.replace(/\/draft\.md$/, "");     // drafts
```

- `drafts`는 `draft.md`만 컬렉션 항목이고, 같은 폴더의 `sources.md`(frontmatter `type: draft-sources`)와 `caption.txt`(평문)는 페이지 생성 때 `fs`로 읽는다. 셋을 나란히 보인다(W11).
- 정적 경로: 개별 페이지는 한 라우트 `site/src/pages/p/[h].astro`가 여섯 컬렉션을 모두 만든다. `getStaticPaths()`는 2.1 경로 표에서 `{ params: { h }, props: { collection, id } }`를 돌려준다. 설정은 `build.format: "directory"`, `trailingSlash: "always"`. 결과 파일은 `dist/p/{h}/index.html`이다. id는 해시 입력과 사이트 안(암호문) 표시에만 쓰이고 출력 경로에는 나오지 않는다.

### 2.1 페이지 주소 (W17)

| 종류 | 주소 | 비고 |
|---|---|---|
| 고정 페이지(데이터 없음) | `/`, `/login/`, `/posts/`, `/influencers/`, `/products/`, `/overviews/`, `/drafts/`, `/board/`, `/graph/`, `/guide/`, `/about/`, `/404.html` | 사람이 읽는 이름. 목록·보드·그래프·안내는 내용이 암호화된 `.vpe`에서 오므로 주소에 데이터가 없다 |
| 개별 컨텐츠 페이지 | `/p/{h}/` | 게시물·인플루언서·제품·종합·회사·초안 모두. 따로 `/company/` 주소를 두지 않는다 |

```
h = hex(SHA-256(UTF-8("vp-path-v1" + "\0" + pathSalt + "\0" + collection + "/" + id)))[0:12]
```

- `collection`은 2절 표의 컬렉션 이름(`posts`, `influencers`, `products`, `overviews`, `company`, `drafts`), `id`는 원형 그대로(인스타 shortcode 대소문자 유지, NFC). 예: `posts/20260306-insta-lalajipbop-DVi-5NAEtK2`.
- `pathSalt`: 무작위 16바이트의 16진 32자. `site/crypto/paths.json`(`{"v": 1, "pathSalt": "…"}`)에 private 레포로 커밋한다. 배포 결과물에는 나오지 않는다(05 9.2 A, 검사 9.3 A4). 소금이 있어 바깥 사람이 알려진 stem·핸들로 해시를 계산해 "이 게시물이 위키에 있는지"를 확인할 수 없다. 바꾸면 모든 페이지 주소가 바뀌어 북마크와 `?next=`가 깨지므로 유출 의심 때만 바꾼다(`node site/scripts/new-path-salt.mjs`).
- 경로 표: `site/src/lib/routes.ts`가 빌드 시작 때 한 번 모든 컬렉션 항목의 `h`를 계산해 `Map<"{collection}/{id}", h>`와 역방향 표를 만든다. 페이지 생성, 위키링크 변환(4절), 데이터 JSON의 `h`·`href`(6절), 미니 그래프(04 12절)가 모두 이 표 하나를 쓴다. 손으로 주소를 조립하지 않는다.
- 충돌: 12자(48비트)라 지금 101개, 1,000개에서도 우연한 충돌 확률은 각각 약 2×10⁻¹¹, 2×10⁻⁹다. 그래도 같은 `h`가 두 항목에 나오면 빌드 실패(9절 E8). 고치는 법은 `pathSalt` 교체.
- 목록·검색 결과의 주소 상태에는 stem·핸들·인플루언서 slug를 넣지 않고 `h`를 쓴다(02). 제품 slug·플랫폼·유형·월 같은 분류값은 그대로 둔다.

## 3. zod 스키마 (schema.md 2절 옮김)

`import { z } from "astro/zod"`(Astro 7은 Zod 4). schema.md가 기준이고 이 스키마는 그 복사본이다. 둘이 다르면 schema.md를 먼저 고치고 여기와 `lint_wiki.py`를 함께 고친다. 모든 객체는 `.strict()`(정의되지 않은 키 금지, L2). null 허용 키도 키 자체는 있어야 하므로 `.optional()`을 쓰지 않는다(1절 2).

```ts
// YAML의 따옴표 없는 날짜는 Date(UTC 자정)로 읽힌다 → "YYYY-MM-DD" 문자열로 되돌린다
const isoDate = z.preprocess(
  (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
);
const wikiRef = (kind: string) => z.string().regex(new RegExp(`^\\[\\[wiki/${kind}/[^\\]|#]+\\]\\]$`));
const STEM = /^(\d{8})-(blog-[a-z0-9_-]+-\d+|insta-[a-z0-9._]+-[A-Za-z0-9_-]+)$/;
const uniq = <T extends z.ZodTypeAny>(t: T) => z.array(t).refine((a) => new Set(a).size === a.length, "중복 항목");
const shortTitle = z.string().refine((s) => {
  const n = s.normalize("NFC");
  return [...n].length <= 24 && n === n.trim() && !/[\n"'“”‘’!?]/.test(n) && !/[\p{So}️]/u.test(n);
}, "L30 short_title");

export const post = z.object({
  type: z.literal("post"),
  title: z.string().nullable(),
  short_title: shortTitle,                                   // 필수(Y), L30
  stem: z.string().regex(STEM),
  platform: z.enum(["blog", "insta"]),
  format: z.enum(["blog-post", "carousel", "reel", "single-image"]),
  url: z.string().url(),
  published_at: isoDate, collected_at: isoDate,
  date_source: z.enum(["published", "collected"]),
  influencer: wikiRef("influencers"),
  products: uniq(z.string()),                                // slug 실재는 9절 E1
  content_type: z.enum(["recipe", "review", "promo", "lifestyle", "gift", "info"]),
  tags: uniq(z.string().regex(/^[^#\s]+$/)),
  dish: z.string().nullable(),
  campaign_no: z.number().int().positive().nullable(),
  route: z.string().nullable(),
  sponsored_qty: z.number().int().positive().nullable(),
  notion_url: z.string().url().nullable(),
  disclosure: z.boolean().nullable(),
  metrics: z.object({ likes: z.number().int().nullable(), comments: z.number().int().nullable(),
                      views: z.number().int().nullable() }).strict(),
  raw: z.string().regex(/^raw\/(blog|insta)\/[^/]+\/$/),
}).strict().superRefine(postRules);   // C1~C6, C8 (한 항목 안에서 보는 규칙). C7은 9절 E1

export const influencer = z.object({
  type: z.literal("influencer"), slug: z.string().regex(/^[a-z0-9._-]+$/),
  display_name: z.string().nullable(),
  handles: z.object({ blog: z.string().nullable(), insta: z.string().nullable() }).strict()
    .refine((h) => h.blog !== null || h.insta !== null, "L14"),
}).strict();

export const product = z.object({
  type: z.literal("product"), slug: z.string(), brand: z.string(), name: z.string(),
  category: z.enum(["엑스트라버진 올리브오일", "발사믹 식초"]),
  sizes: z.array(z.string()).min(1),
  prices: z.record(z.string(), z.number().int().nullable()),   // 키 집합 == sizes (refine, L16)
  aliases: z.array(z.string()).min(1),
  notion_tag: z.enum(["트로피코", "EG200", "MG200"]).nullable(),
}).strict();

export const overview = z.object({ type: z.literal("overview"), title: z.string(), updated_at: isoDate,
  sources: uniq(z.string().regex(STEM)).min(1) }).strict();
export const company = z.object({ type: z.literal("company"), slug: z.string(), name: z.string(),
  updated_at: isoDate, sources: z.array(z.string().startsWith("references/")).min(1) }).strict();
export const draft = z.object({ type: z.literal("draft"),
  output: z.enum(["blog", "carousel", "caption", "reel", "detail", "ad"]),
  products: z.array(z.string()), topic: z.string(), created_at: isoDate,
  status: z.literal("draft"), handoff: z.string() }).strict();   // create-content SKILL.md 5절
```

- `postRules`: C1(`recipe`면 `dish` 필수, 그 외 `## 레시피` 유무는 본문을 봐야 하므로 9절 E3에서), C2·C3(플랫폼과 포맷 짝), C4, C5(stem 날짜 == `published_at`), C6(`raw` == `raw/{platform}/{stem}/`, stem 플랫폼 == `platform`), C8.
- `stem` == 파일명(L6)은 id와 frontmatter를 비교해 9절 E3에서 본다.
- 시안과 다른 점: 시안은 `short_title`이 없으면 `dish` → "핸들 + 포맷"으로 대신했다. 7-4 이후 57건 모두 `short_title`을 가지므로(L30, 커밋 d195b9e) 사이트는 대체값을 두지 않고 없으면 스키마 위반으로 빌드를 멈춘다. 시안의 `topic`(index.md "요리/주제" 칸 파싱)도 쓰지 않는다. 그 칸이 곧 `short_title`이다(templates.md 4절).

## 4. 위키 문법 변환

Astro 7의 기본 Markdown 처리기는 Sätteri다. remark 플러그인을 쓰기 위해 `@astrojs/markdown-remark`의 `unified()` 처리기를 지정하고, 변환은 레포 안 플러그인 `site/src/lib/remark-vp-wiki.ts` 하나로 한다(7-6, 단위 테스트 `site/src/lib/remark-vp-wiki.test.ts`).

```js
markdown: { processor: unified({ smartypants: false, gfm: true, remarkPlugins: [vpWiki] }) }
```

`smartypants: false`는 필수다. 켜져 있으면 곧은따옴표 `"`가 굽은따옴표로 바뀌어 인용이 원문과 달라진다(운영 규칙 11, 8-1 "인용이 원문 글자 그대로").

| 원문 | 결과 | 비고 |
|---|---|---|
| `[[wiki/posts/{stem}]]` | `<a href="{base}/p/{h}/">{short_title}</a>`, `h`는 2.1 경로 표에서 `posts/{stem}`로 찾음 | 표시 글자: 별칭이 있으면 별칭, 없으면 게시물 `short_title`(G6) |
| `[[wiki/influencers/{slug}]]` | `/p/{h}/` (`influencers/{slug}`) | 별칭 없으면 `display_name`(S9), 그것도 null이면 slug |
| `[[wiki/products/{slug}]]` | `/p/{h}/` (`products/{slug}`) | 별칭 없으면 `name`, 발사믹은 `brand name`(templates.md 0절) |
| `[[wiki/overviews/{name}]]`, `[[wiki/company/{slug}]]` | `/p/{h}/` (`overviews/{name}`, `company/{slug}`) | 별칭 없으면 `title`·`name` |
| `[[...#헤딩]]` | 대상 경로 + `#` + github-slugger(헤딩) | 현재 0건(`grep -rhoE '\[\[wiki/[^]]*#' wiki`). 대상 헤딩이 없으면 E1 |
| 표 안 `[[경로\|별칭]]` | 위와 같음. `\|`는 별칭 구분자로 읽고 칸을 가르지 않는다 | remark-gfm 표 파싱 전에 `\|`를 보존해야 한다. 단위 테스트 필수 |
| `![[raw/.../images/007.jpg]]` 등 raw 이미지 임베드 | `<figure>` + `<picture>`(AVIF·WebP `srcset`, 06 4.2 폭) + `figcaption` "이미지 007" | 파생본이 없으면 E2. `width`·`height`는 파생본 실제 크기(CLS 방지) |
| `[[raw/...이미지]]` (임베드 아님) | 미디어 칸을 여는 버튼(`data-media="{id}"`), 글자는 별칭 또는 위치 이름 | 시안 `imgref`와 같음 |
| `[[raw/.../clips/scene-NN.mp4\|클립 N]]` | 원본 영상의 그 장면 시작 초로 이동하는 버튼(`data-media`, `data-t={start}`) | 클립은 git 미추적이라 싣지 않는다(design.md 7.3). 시각은 같은 폴더 `scenes.json`의 `id == NN`. 현재 57건 |
| `[[raw/.../page-full.png]]` | 세로 타일 보기(06 4.2)를 여는 버튼, 글자 "원문 전체 캡처" | 현재 23건 |
| `[[raw/.../source/*.json]]` 등 미디어가 아닌 raw 파일 | 링크 없는 고정폭 경로 텍스트 | 파일은 싣지 않는다(05 9절). 허용 확장자 `.json .srt .txt .md .m4a`, 그 밖은 E1. 현재 `.json` 3건 |
| `[[references/{자료}.pdf#page=N]]` | `<cite class="ref">{자료} p.N</cite>`, 링크 없음 (W9) | 별칭은 쓰지 않고 이 형식으로 통일(시안은 별칭 우선). `#page` 없으면 `{자료}`만. 현재 152건 |
| `![[references/img/...]]` | 제품 사진 축소본(W8)의 `<picture>` | `site/src/data/product-photos.json`(원본 경로 → 커밋된 축소본) 대응이 없으면 E2. 현재 22건 |
| `[[references/img/...]]` (임베드 아님) | 축소본이 있으면 사진 보기 버튼, 없으면 파일명 텍스트(폴더 없이) | |
| `[^n]`, `[^n]: ...` | remark-gfm 각주. `remarkRehype.footnoteLabel: "각주"`, 되돌아가기 라벨 한글 | 현재 정의 36건 |
| `> "원문" (위치)` | 그대로 `<blockquote>`. 위치 괄호는 `<span class="loc">`로 감싸고, 게시물 페이지에서는 위치 표기를 미디어 버튼으로 연결(아래) | 글자는 바꾸지 않는다 |
| 본문의 위치 표기 `이미지 007`, `슬라이드 3`, `장면 6`, `동영상 01 장면 4`, `장면 6 t08.50` | 게시물 페이지에서만 미디어 칸 버튼으로 감싼다(design.md 7.3 개선 제안, 시안 구현) | 코드 안, 링크 안 글자는 건드리지 않는다. 해당 미디어가 없으면 감싸지 않고 경고 |
| `<!-- auto:start -->` ~ `<!-- auto:end -->` | 마커 두 줄만 지우고 사이 내용(build_index.py가 만든 표)은 렌더 | 마커 쌍이 1개가 아니면 E3 |
| `` `easy_meal_` `` 등 인라인 코드 | `<code>` | 계정명 밑줄 보호용(templates.md 0절) |
| Markdown 내부 링크 `[..](path)` | E1 (L24와 같음). `http(s)`·`mailto`만 허용하고 `target="_blank" rel="noopener noreferrer"` | |

- 변환기는 링크 대상마다 위 표의 종류(kind)를 정하고 해석 결과를 페이지별 목록으로 남긴다(9절 E1, 8-1 깨진 링크 0). 경로 표에 없는 `wiki/` 대상은 E1이다. 링크의 `href`에는 `h`만 들어가고, stem·slug는 링크 글자(별칭·`short_title`)와 복사 형식(S8)처럼 암호문 안에만 남는다.
- 펜스 코드와 인라인 코드 안의 `[[...]]`는 변환하지 않는다(L4·L5와 같은 규칙).
- 사진 대체 텍스트(PRODUCT.md "미정" 항목을 여기서 정함): `{위치 이름}, {게시물 short_title}`(예: "이미지 007, 토마토 샐러드"). 제품 사진은 `{제품 name} 제품 사진`. OCR 글자는 오인식이 많아(예: "Bmpaks mpleo") 대체 텍스트에 넣지 않는다. 영상 자막 텍스트는 장면 OCR 접힘 영역(S11)으로 제공한다.

## 5. raw에서 꺼내는 필드

빌드는 아래 필드만 읽어 데이터에 담는다. 나머지는 읽지도 싣지도 않는다. raw 파일 자체는 배포 결과물에 없다(05 9절).

| 파일 | 꺼내는 필드 | 쓰는 곳 | 꺼내지 않는 필드 (이유) |
|---|---|---|---|
| `meta.json` (공통) | `stem`, `platform`, `format`, `handle`, `duration`, `slide_count`, `video_slides`, `notion.product_tags`(W10) | 게시물 머리, 미디어 목록, 내부 정보 띠 | `source_url`, `extraction`, `disclosure_hint`, `caption`, `hashtags`, `ocr`(집계), `notion.name`·`notion_url` 중복분(frontmatter가 기준) |
| `meta.json` `media[]` | `dir`, `duration`, `width`, `height`, `has_audio`, `speech`, `scene_count` | 영상 칸 | |
| `meta.json` `images[]` (블로그) | `file`(순서) | 갤러리 순서·번호 | `src`(네이버 원본 URL, 업로더의 원래 파일명이 들어 있음) |
| `meta.json` `videos[]` (블로그) | `index`, `dir`, `status`, `title` | 동영상 NN 이름 | `vid`, `thumbnail`(원본 URL), `source` |
| `scenes.json` | `id`, `start`, `end`, `keyframe`, `keyframe_time`, `text_frames[].path`, `text_frames[].time` | 장면 칩, 클립 링크 → 시각, 보드 키프레임 | `clip`(git 미추적) |
| `ocr.json` `items[경로]` | `text`만 | 보드 "글자 없는 컷" 필터(`has_text`), 장면 OCR 원문 접힘(S11) | `engine`, `lines[]`(`bbox`, `confidence`) |
| 이미지 파일 | 가로·세로(EXIF 방향 5~8이면 바꿈), 방향 `landscape`(>1.05)·`portrait`(<0.95)·`square` | `width`/`height`, 보드 방향 필터 | |

- 빌드는 `content.md`, `caption.txt`, `transcript.srt`, `audio.m4a`, `contact-sheet.jpg`, `source/`를 읽지 않는다. 인용은 위키 본문에 이미 원문 그대로 있고(L27·L29가 대조), 사이트는 위키를 보여 준다.
- OCR 글자는 검색 색인에 넣지 않는다(오인식 잡음). 게시물 페이지의 장면 접힘 영역에서만 보인다.

## 6. JSON 데이터 형식

모든 데이터는 빌드에서 JSON을 만든 뒤 gzip 압축 → AES-GCM 암호화(05 4절 봉투)해 `/_data/{name}.vpe`로 싣는다. 브라우저는 내려받아 복호화 → `DecompressionStream("gzip")`로 푼다. 파일 이름은 고정이고, 평문 `/_data/versions.json`(`{"posts": "<암호문 SHA-256 앞 8자>", …}`)을 `cache: "no-cache"`로 먼저 읽은 뒤 `{name}.vpe?v={해시}`로 받는다. 빌드 id를 HTML에 넣으면 빌드마다 모든 페이지가 바뀌므로(06 5.4 배포 증가량) 넣지 않는다. 미디어는 경로 대신 미디어 id(06 4.1, 소스 해시 20자)로 가리키고, 실제 URL은 `/m/{id}-{변형}.{확장자}` 규칙으로 만든다. 시안 대비 공통 차이: `src`·`thumb`(시안 HTML 기준 상대 경로)를 없애고 `m`(미디어 id)과 `v`(만들어진 변형 목록)로 바꾼다.

| 파일 | 내용 | 시안 크기 → 목표 (gzip 후) |
|---|---|---|
| `posts.vpe` | 게시물 57건 목록 행 + 인플루언서·제품·종합·회사·초안 요약 (목록·홈·필터) | 시안 `site.json` 1,355KB(gz 135KB, 미디어 포함) → 40KB 이하 |
| `board.vpe` | 소재 보드 항목 | 시안 986KB(gz 30KB) → 40KB 이하 |
| `graph.vpe` | 노드·엣지 + 배치(04) | 시안 163KB(gz 15KB) → 60KB 이하(`v: 2`, 갈래 `families`, 보기별 배치 `layout.sky·map·tool` 포함) |
| `search.vpe` | 2-gram 색인 + 문서 표 | 300KB 이하(2026-12-13 사용자 결정으로 200→300, 8-7. 실측 196.1KB) |

### 6.1 `posts.vpe`

```json
{ "v": 1, "build": "<빌드 id>", "basis": { "built_at": "2026-12-12T03:36:19+09:00", "latest_published_at": "2026-06-28",
  "latest_collected_at": "2026-12-11", "source_commit": "d195b9e" },
  "posts": [ { "h": "3f9c0a1b2c4d", "stem": "...", "short_title": "초간편 샌드위치", "title": "...", "alias": "260628 dalcomcat_",
    "platform": "blog", "format": "blog-post", "published_at": "2026-06-28", "date_source": "published",
    "influencer": "dalcomcat_", "products": ["vassilakis-eg200"], "content_type": "review", "tags": ["샌드위치"],
    "dish": "초간편 샌드위치", "disclosure": true, "metrics": { "likes": 9, "comments": 4, "views": null },
    "summary1": "요약 첫 문장", "rep": [{ "m": "<id>", "w": 900, "h": 1200 }], "pair": ["<stem>"], "period": 3,
    "internal": { "campaign_no": 22, "route": "쇼핑커넥트", "sponsored_qty": null, "notion_url": "...", "product_tags": ["EG200"] },
    "check_needed": 1, "url": "https://..." } ],
  "influencers": [ { "h": "...", "slug": "...", "display_name": "...", "handles": { "blog": "...", "insta": null }, "posts": ["<stem>"] } ],
  "products": [ { "h": "...", "slug": "...", "brand": "...", "name": "...", "category": "...", "posts": ["<stem>"], "gaps": { "label": "...", "html": "..." } } ],
  "overviews": [ { "h": "...", "slug": "recipes", "title": "...", "updated_at": "...", "sources": 41 } ],
  "drafts": [ { "h": "...", "folder": "...", "output": "carousel", "products": [], "topic": "...", "created_at": "..." } ] }
```

- `pair`: 같은 인플루언서 + 같은 `campaign_no` + 다른 플랫폼(시안 규칙 그대로, 현재 짝 엣지 22). `period`: 게시일 간격 14일 기준 구간 번호(G2, 04가 계산 규칙 소유).
- `summary1`·`gaps.html`은 위키 문법을 4절 규칙으로 바꾼 결과다. 시안의 `intro_text`(평문화)는 쓰지 않는다.
- `basis.source_commit`은 7자리만. 홈·안내 화면의 기준일(design.md 7.3)이 이 값을 쓴다.
- 모든 항목의 `h`가 링크 주소(`{base}/p/{h}/`)다. 목록 화면은 `h`로 링크를 만들고 `stem`·`slug`는 표시·복사에만 쓴다.

### 6.2 `board.vpe`

게시물 단위 값(플랫폼, 포맷, 인플루언서, 제품, 게시일, 유형)은 항목마다 반복하지 않고 `posts.vpe`의 `stem`으로 찾는다(시안은 1,351항목마다 반복).

```json
{ "v": 1, "count": 1351,
  "items": [ { "m": "<id>", "v": ["480", "960", "1600"], "w": 900, "h": 1113, "o": "p",
    "kind": "blog-image", "label": "이미지 001", "path": "raw/blog/.../images/001.jpg", "stem": "...",
    "ocr": true, "rep": false, "scene": null, "t": null, "video": null } ] }
```

- `kind`: `blog-image` 721, `slide` 106, `slide-video-poster` 12, `cover` 8, `keyframe` 384, `text-frame` 120(시안 실측 1,351장, `board.json` `by_kind`). `o`: `l`·`p`·`s`.
- `path`(레포 루트 기준 raw 경로)는 "목록 복사"(S8, 마크다운 표 + `[[raw/...]]`)에 그대로 들어가므로 남긴다. 암호화 안에만 있다.
- 키프레임·자막 프레임은 `scene`, `t`(초), `video`(영상 미디어 id)를 채운다.

### 6.3 `graph.vpe`

시안 `graph.json`의 노드·엣지 구조를 유지한다: 노드 `company` 1, `product` 7, `overview` 3, `influencer` 32, `post` 57, `tag` 51(게시물 2건 이상이 공유, `layer: "tag"`), 엣지 `carries` 7, `authored` 57, `features` 91, `pair` 22, `source` 157, `tagged` 276(합 610, 시안 실측). 바꾸는 점: 노드 `id`는 페이지 해시 `h`(태그는 `tag:{태그}`), 노드의 `wiki`(파일 경로) → `href`(`/p/{h}/`), `image` → `{ "m", "w", "h" }`, 게시물 노드 `title`은 `short_title`과 같으므로 뺌, `period` 추가, G5 피할 표현 태그 표시 `avoid: true`(기준 `wiki/company/vanaplace.md`), 엣지는 `[source, target, kind]` 배열. stem·핸들·`display_name`·요약은 `posts.vpe`에서 `h`로 찾고 `graph.vpe`에 반복하지 않는다. 2026-12-12 그래프 개정으로 형식 `v: 2`: 갈래 `families`(함께 실린 제품 묶음)와 보기별 배치 `layout.sky|map|tool`을 더한다. 전체 형식과 배치 좌표는 04 2.3·3절이 정한다.

### 6.4 `search.vpe` (W15)

- 문서: 게시물·인플루언서·제품·종합·회사·초안 페이지 각 1개(현재 101). 필드와 가중치: `title`·`short_title` 5, `display_name`·handles·제품 `name`·`aliases`·`tags` 3, 절 제목 2, 본문 평문 1.
- 정규화: NFC → 라틴 소문자 → 마크업 제거(위키링크는 표시 글자로, `![[...]]`는 제거) → 글자·숫자가 아닌 것은 공백.
- 토큰: 공백으로 나눈 낱말마다 겹치는 2-gram(`올리브` → `올리`, `리브`). 한 글자 낱말은 1-gram. 라틴·숫자도 같은 규칙(`eg200` → `eg`, `g2`, `20`, `00`).
- 질의: 같은 규칙으로 2-gram을 만들고 모든 2-gram이 있는 문서만 후보(AND) → 후보 문서의 저장 평문에서 질의 문자열을 실제로 찾아 거짓 일치를 지운다 → 필드 가중치 합으로 정렬 → 종류별로 묶어 보인다(design.md 7.3).

```json
{ "v": 1, "norm": "nfc-lower-2gram",
  "docs": [ { "k": "post", "id": "<stem>", "t": "제목", "s": "short_title", "h": "/p/<h>/", "x": "본문 평문" } ],
  "fields": ["t", "s", "n", "h2", "x"],
  "idx": { "올리": [0, 31, 4, 1], "리브": [0, 31] } }
```

- `idx` 값은 `[문서 번호, 필드 비트마스크]` 쌍을 평평하게 늘어놓은 배열이다.
- 규모 실측(2026-12-12, 위키 103파일 평문 284,784자 기준 Python 근사): 고유 2-gram 8,545개, 게시 목록 64,031개, 색인 JSON 279KB → gzip 78KB. 본문 평문을 더해 gzip 200KB 이하가 목표다.

### 6.5 게시물 상세 (페이지 안 JSON 섬)

시안은 `detail/{stem}.json`에 위키 원문(`body_md`)과 링크 목록을 실어 브라우저가 변환했다. 운영 사이트는 빌드에서 본문을 HTML로 만들고, 미디어 뷰어용 데이터만 `<main>` 안 `<script type="application/json" id="vp-post">`에 둔다. `<main>` 전체가 암호화되므로 따로 파일을 두지 않는다.

```json
{ "stem": "...", "images": [ { "n": "007", "m": "<id>", "w": 900, "h": 1200, "ocr": true } ],
  "slides": [ { "n": 3, "m": "<id>", "w": 1080, "h": 1350, "video": null } ],
  "cover": { "m": "<id>", "w": 720, "h": 1280 },
  "videos": [ { "dir": "video-01", "label": "동영상 01", "m": "<id>", "poster": "<id>", "w": 720, "h": 960, "duration": 49.72,
    "scenes": [ { "id": 1, "start": 0, "end": 5.067, "kf": "<id>", "ocr": "줄 단위 중복 제거한 OCR 원문 또는 null" } ] } ],
  "page_full": { "m": "<id>", "tiles": 12 } }
```

- 블로그 게시물은 `images` 최대 45장(실측 `20260306-blog-jh99716-224206775746`), 미디어 데이터는 게시물당 최대 64KB(시안 실측, 경로 포함)에서 미디어 id로 줄어든다.

## 7. 페이지와 컬렉션 대응 (8-1 페이지 수)

| 종류 | 페이지 수 = | 현재 |
|---|---|---|
| 게시물 | `wiki/posts/*.md` 수 | 57 |
| 인플루언서 | `wiki/influencers/*.md` 수 | 32 |
| 제품 | `wiki/products/*.md` 수 | 7 |
| 종합 | `wiki/overviews/*.md` 수 | 3 |
| 회사 | `wiki/company/*.md` 수 | 1 |
| 초안 | `outputs/*/draft.md` 수 | 1 |

그 밖의 고정 페이지(홈, 목록 5, 보드, 그래프, 안내, About, 로그인, 404, 세션 만료·복호화 실패는 01이 정함)는 이 수에 넣지 않는다.

## 8. 시안과 운영의 차이 요약

| 항목 | 시안 (`build-data.mjs`) | 운영 (7-6~7-11) |
|---|---|---|
| frontmatter 읽기 | 한 줄 YAML 부분집합 수제 파서 | Astro 컬렉션(YAML 전체) + zod |
| 짧은 제목 | `short_title` → `dish` → 핸들+포맷 | `short_title` 필수 |
| 위키 문법 | 브라우저에서 최소 변환(`app.js`) | 빌드에서 remark 플러그인, 단위 테스트 |
| references 별칭 | 별칭이 있으면 별칭 | 항상 `자료명 p.N` (W9) |
| 미디어 참조 | 레포 경로 + 시안 상대 `src`·`thumb` | 미디어 id + 변형 목록 |
| 데이터 파일 | 평문 JSON 4종 + 상세 2건 | 암호화 `.vpe` 4종, 상세는 `<main>` 안 |
| 페이지 주소 | `post-reel.html` 등 고정 시안 2건, 나머지는 `posts.html?q={stem}` | `/p/{h}/`(2.1, W17) |
| 검사 | 건수·미디어 누락·링크 해석 실패를 출력하고 종료 코드 1 | 9절 오류 목록으로 빌드 실패 |

## 9. 빌드 점검 (design.md 7.6)

빌드 스크립트 `site/scripts/check.mjs`가 `astro build` 앞(E1~E5, E8 경로 표, E9)과 뒤(E6·E7, E8 출력 경로)에서 돈다. 하나라도 걸리면 종료 코드 1로 배포하지 않는다. 메시지는 `ERROR E1 wiki/posts/x.md: [[...]] 해석 실패`처럼 한 줄.

| ID | 검사 | 근거 |
|---|---|---|
| E1 | 링크 해석 실패: `[[wiki/...]]` 대상 없음, `#헤딩` 없음, 게시물 `influencer`·`products` 대상 없음, C7(허브 `handles[platform]` == stem handle), 4절 표에 없는 링크 종류, Markdown 내부 링크 | 7.6, L4·L8·L10·L24 |
| E2 | 임베드 원본 없음: raw 파일 없음, 미디어 파생본 없음(06), `references/img` 임베드에 커밋된 축소본 대응 없음 | 7.6, W8 |
| E3 | 스키마 위반: zod 실패, id ≠ frontmatter `stem`/`slug`, C1의 본문 조건, auto 마커 쌍 수, 게시물 필수 절(L22) | 7.6, schema.md |
| E4 | stem 대소문자 충돌: 컬렉션 id를 소문자로 바꿨을 때 중복, `raw/*/` 폴더명도 같은 검사(대소문자 무시 파일 시스템에서 raw 폴더가 겹침). 해시 입력의 id가 원형(대소문자 유지)인지 | 7.6, W3. 현재 충돌 0(`ls wiki/posts \| tr A-Z a-z \| sort \| uniq -d`) |
| E5 | 페이지 수: 7절 표의 종류마다 생성 페이지 수 == 원본 파일 수 | 7.6, 8-1 |
| E6 | 인용 원문 보존: 원본의 `> "..."` 인용 글자열이 렌더 HTML의 텍스트(태그 제거)에 그대로 있음 | 운영 규칙 11 |
| E7 | 그래프 엣지 끝점이 모두 노드에 있음, 보드·상세의 미디어 id가 모두 미디어 목록에 있음 | 시안 경고를 오류로 |
| E8 | 주소: 경로 표에서 같은 `h`가 둘 이상, `pathSalt` 없음·형식 오류(16진 32자), `dist/` 안 페이지 폴더가 `p/{12자 16진}/` 또는 2.1 고정 주소가 아님, 출력 경로에 stem·slug·핸들 문자열이 있음 | W17 |
| E9 | 그래프 배치 재현성: 두 번 계산한 배치가 다름(04 3.3) | design.md 7.4 |

CI에서는 이 점검 앞에 `uv run python scripts/lint_wiki.py`를 돌려 오류 0을 확인한다(06 5.2). lint는 LFS 객체 없이도 돈다(L5는 파일 존재만 보고, L27이 읽는 `content.md`·`caption.txt`는 LFS가 아니다).

## 10. 확정된 결정

| ID | 이 문서에서 쓰는 방식 |
|---|---|
| W3 | Astro 컬렉션 `glob()` + `base: ../wiki/...`, `generateId`로 stem 원형(해시 입력에 원형 사용) |
| W6 | 데이터 JSON 4종과 `<main>`을 암호화, 미디어는 id 경로 |
| W9 | references PDF 링크는 `자료명 p.N` 텍스트 |
| W10 | `internal`(협찬 경로·수량, Notion 링크, Notion 태그)과 `check_needed`는 암호화 데이터에만 |
| W11 | `drafts` 컬렉션, draft·sources·caption 나란히 |
| W15 | 자체 2-gram 색인, 암호화 |
| S8 | 보드·인용 복사 형식에 레포 경로와 위키링크 |
| S9 | 인플루언서 표시 이름은 `display_name` |
| S11 | 장면 OCR 원문은 상세 JSON 섬의 `ocr`, 기본 접힘 |
| G2 | `period` 필드(계산은 04) |
| G5 | 피할 표현 태그 `avoid: true` |
| G6 | `short_title` 필수, 목록·그래프·보드·링크 글자에 사용 |
| W17 | 개별 페이지 주소 `/p/{h}/`(소금 넣은 SHA-256 앞 12자), 고정 페이지만 읽는 이름, 위키링크·데이터의 링크는 경로 표 하나로, 충돌은 빌드 실패(E8) |

## 11. 검증 체크리스트

| 항목 | 확인 방법 | 작업 |
|---|---|---|
| 페이지 주소 | `dist/p/*/index.html` 수 == 7절 합계(지금 101), 폴더 이름이 모두 12자 16진, 고정 주소 12개 외 다른 최상위 페이지 폴더 없음, E8 0 | 7-6, 8-1 |
| 해시 계산 | `routes.ts` 단위 테스트: 고정 `pathSalt`·id로 기대 `h`, 대소문자만 다른 id 두 개가 다른 `h`, 경로 표의 정·역방향 일치 | 7-6 |
| 주소에 식별자 없음 | `find dist -path '*/p/*'`와 모든 출력 경로에서 stem 57·slug·핸들 문자열 0건(05 9절 B2) | 7-12, 8-2 |
| 스키마가 schema.md와 같음 | 각 키에 대해 좋은 값 1개·나쁜 값 1개 단위 테스트, 현재 위키 전체 통과 | 7-6 |
| 변환기 표 각 행 | `remark-vp-wiki.test.ts`에 행마다 입력·기대 HTML, 표 안 `\|` 별칭 포함 | 7-6 |
| smartypants 꺼짐 | 렌더된 인용에 `“`·`”`가 원본에 없는데 생기지 않음(E6) | 7-6, 8-1 |
| references PDF가 링크 없이 `자료명 p.N` | `dist`를 복호화해 `href=".*references` 0건, `.pdf` 링크 0건 | 7-8, 8-2 |
| raw 필드 제한 | 복호화한 데이터 전체에서 `pstatic.net`, `bbox`, `confidence`, `source_url`, `"vid"` 0건 | 7-12, 8-2 |
| 페이지 수 | E5 출력 57·32·7·3·1·1, 사이트에서 로그인 후 각 페이지 열림 | 7-6, 8-1 |
| 깨진 링크·이미지 0 | E1·E2 0, 배포 사이트를 링크 순회해 404 0 | 7-8, 8-1 |
| 데이터 크기 | `.vpe` 4종 크기가 6절 목표 이하 | 7-9~7-11, 8-7 |
| 검색 정확성 | 질의 "토마토", "EG200", "lalajipbop"가 기대 문서를 돌려줌, 2-gram 거짓 일치가 남지 않음 | 7-10 |
| 표본 비교 | 게시물 10건을 Obsidian 화면과 나란히(표·각주·인용·이미지) | 8-1 |

## 구현 메모 (7-6)

명세와 다르게 구현한 곳과 이유. 2026-12-12 기준.

- **gfm**: `markdown.gfm: true` 대신 `gfm: false`로 두고 remark-gfm을 `{ singleTilde: false }`로 직접 넣었다. 기본값은 물결 하나(`2~3개월 … 2~30%`)를 취소선으로 읽는다. 그러면 본문 252곳이 `<del>`이 되고 인용 3개가 원문과 어긋난다(E6). 물결 두 개(`~~지움~~`)는 그대로 취소선이다.
- **references 루트 이미지**: 4절 표에는 `references/img/`만 있다. 회사 페이지가 `references/valaplace_logo.png`와 포스터 png를 임베드하고 있어서 `references/*.png|jpg|webp`도 제품 사진과 같은 줄로 처리한다.
- **제품 사진 E2**: `site/src/data/product-photos.json`(7-7)이 아직 없다. 그동안 제품 사진 임베드는 자리표시로 두고, 파일이 생긴 뒤부터 빠진 대응을 E2로 본다.
- **미디어 속성**: 7-7 전에는 파생본 id가 없다. 그래서 `data-media` 대신 임시 `data-media-src`(raw 상대 경로)를 쓴다. 이 경로는 화면에 나오지 않는다. 7-7에서 `MediaResolver`(`site/src/lib/media.ts`)가 id를 돌려주면 `data-media`와 `<picture>`로 바뀐다.
- **위치 이름 감싸기**: 본문에 그냥 글자로 적힌 "이미지 007" 같은 위치를 미디어 칸 버튼으로 감싸는 일은 7-8로 미뤘다. 지금 미디어 칸 버튼이 되는 것은 위키링크뿐이다.
- **표**: 표마다 `div.table-wrap[tabindex=0][role=region]`으로 감싼다. 4열 이상이면 `t-wide`를 더한다. 시안의 renderTable과 같고, 375 폭에서 가로 스크롤을 막는다.

## 구현 메모 (7-7)

명세와 다르게 구현했거나 명세가 비워 둔 곳. 2026-12-12 기준.

- **미디어 속성**: 파생본 목록(`site/src/data/media-manifest.json`)이 있으면 변환기 기본 해석기가 `ManifestMediaResolver`(`site/src/lib/media.ts`)가 되고, 버튼·사진·클립의 임시 `data-media-src`는 `data-media="{id}"`로 바뀐다. 목록에 없는 원본은 null이라 E2("원본 또는 파생본이 없습니다")다. 빌드 전 점검(`check.mjs --pre`)은 미디어 단계보다 앞이라 원본 확인만 하는 `SourceOnlyMediaResolver`를 그대로 쓰고, 빌드 후 점검이 결과에 `data-media-src`·`is-pending` 자리표시가 남았는지 다시 E2로 본다.
- **대체 텍스트**: 4절 규칙 그대로(`{위치 이름}, {short_title}`, 제품 사진 `{제품 name} 제품 사진`). 움직이는 GIF의 `<video>`는 같은 글자를 `aria-label`로, 게시물 영상은 `{영상 이름}, {short_title}`(예: "동영상 01, 브루스케타")를 단다.
- **`<picture>` 속성**: `srcset`의 폭 표기는 파생본 실제 폭이다(900px 원본의 "960" 변형은 `900w`). 본문 임베드는 격자 칸이라 `sizes="(min-width: 48rem) 14rem, 45vw"`를 단다. `<picture>`에도 `data-media`를 달아 7-8 사진 보기가 id를 읽게 했다. 첫 화면 사진용 `loading="eager" fetchpriority="high"`는 `picture(base, m, alt, { eager: true })`로 켠다(7-8이 대표 이미지에 씀).
- **움직이는 GIF**: `<video class="frame gif" muted loop playsinline preload="none" poster="{정지 화면 480 WebP}" data-gif>`. `autoplay` 속성 대신 `site/src/scripts/media.ts`가 움직임 줄이기 설정이 아닐 때만 화면에 들어오면 재생한다(06 4.2 "움직임 줄이기 설정이면 자동 재생 안 함"을 속성만으로는 지킬 수 없어서).
- **6.5 상세 JSON 섬**: `site/src/lib/post-media.ts`가 만들고 게시물 페이지 `<main>` 안 `<script type="application/json" id="vp-post">`로 싣는다. 명세가 비워 둔 값: 슬라이드의 `video`는 그 슬라이드 영상 폴더 이름(`"slide-18"`, `videos[].dir`과 같은 값), 영상 `label`은 "영상"(릴스)·"동영상 01"(블로그)·"슬라이드 18 영상", 장면 `ocr`은 키프레임과 자막 프레임의 OCR 글자를 줄 단위로 중복 제거해 합친 것. 파생본이 없는 원본은 넣지 않는다. 원본 경로·원본 URL·OCR 좌표는 넣지 않는다(단위 테스트로 확인).
- **영상 자리(임시)**: 7-8 미디어 칸 전까지 게시물 페이지 머리 아래에 영상을 차례로 둔다(`section.post-media > figure.pv-frame > video[controls][preload=none][poster]`, `data-video="{dir}"`). 7-8이 이 자리를 미디어 칸으로 바꾼다.

## 구현 메모 (7-8)

2026-12-12 기준.

- **`#vp-ui` 섬**: 게시물 페이지 `<main>` 안 두 번째 JSON 섬. 미디어 칸 항목(라벨, 번호, 미디어 id), 영상별 장면 정리본(위키 구성 분석 표의 화면·자막, `sceneNotes`), 경로 복사용 미디어 id → 레포 경로(`raw/...`) 표를 담는다. 레포 경로가 들어 있으므로 반드시 암호화 범위 안에 있어야 한다(05 A3에서 `raw/` 경로는 검사 패턴이 아님).
- **인라인 렌더 경로**: 홈 빈칸 항목 같은 조각은 가짜 파일 경로 `site/inline/{원본 경로}`로 렌더한다(`renderInline`, `site/src/lib/render.ts`). 원래 경로로 렌더하면 허브 auto 마커 검사(E3)와 게시물 위치 감싸기가 조각에 걸린다.
- **빈칸 파싱**: `parseGaps`는 "드물게 나온"·"거의 말하지 않은"이 들어간 굵은 항목 아래 목록을 읽는다(제품마다 항목 이름이 달라 MG200·Trofico가 "비교 없음"으로 나오던 것을 고침).
- **인용 구조**: 따옴표로 시작하는 인용 블록은 `figure.quote > blockquote + figcaption(위치 + 복사 단추)`. 복사 글자는 마크다운 원문 그대로(E6 693건 일치).

## 구현 메모 (7-9)

- **만드는 곳**: `site/src/lib/list-data.ts`(`buildPostsData`, `buildBoardItems`) → `site/src/lib/data-files.ts`(`dataBundle`, 빌드당 한 번) → 엔드포인트 `site/src/pages/[dir]/[file].ts`가 `dist/_data/posts.vpe`·`board.vpe`·`versions.json`을 쓴다. 지금 `.vpe`는 JSON → gzip(레벨 9)이고 7-12는 `encode()` 한 곳에 VPE1 봉투만 더하면 된다. 브라우저(`site/src/scripts/data.ts`)는 `versions.json`을 `no-cache`로 읽고 `{name}.vpe?v={해시}`를 받아 `DecompressionStream`으로 푼다. 첫 4바이트가 `VPE1`이면 지금은 오류(7-12 자리).
- **6.1 posts.vpe에서 달라진 점**: 맨 위에 `periods`(G2 구간 표: n·from·to·count, 14일 넘게 비면 새 구간, 지금 4개)와 `avoid_tags`(G5, `["천연위고비"]`)를 더했다. `rep` 항목은 `{m, w, h, v, ocr}`이고 `v`는 만들어진 변형 이름 전체(`"480.avif"`, `"960.webp"`), w·h는 가장 큰 변형 크기. `basis.built_at`은 바닥글과 같은 "YYYY-MM-DD HH:MM", `build`는 원본 커밋. `summary1`은 `## 요약` 첫 문장을 4절 규칙으로 바꾼 HTML.
- **6.2 board.vpe**: 항목은 `{m, w, h, v, o, kind, label, path, stem, ocr, rep, scene, t, video}`, 순서는 게시일 내림차순 → 게시물 안에서 블로그 사진, 슬라이드, 표지, 영상 장면(키프레임, 자막 프레임). 1,351장(블로그 사진 721, 키프레임 384, 자막 프레임 120, 슬라이드 106, 영상 슬라이드 포스터 12, 표지 8), 방향 세로 937·가로 216·정사각 198, OCR 글자 있음 1,049, 대표 이미지 237. 7-8 `boardCount`(manifest 기준)와 같은 수(vitest로 묶음).
- **크기**: posts.vpe 19.5KB, board.vpe 34.5KB(gzip). `check.mjs --post` E7이 두 파일의 사진 참조 1,588개가 파생본 목록·`dist/m`에 있는지, `versions.json` 해시, 보드 항목의 게시물 소속을 본다. `media.mjs --publish`는 gzip을 풀어 미디어 id를 찾는다.
- **주소의 식별자**: 인플루언서 필터 값은 h(12자). 제품은 slug(03 2절 공개 식별자 그대로).

## 구현 메모 (7-10)

- **만드는 곳**: `site/src/lib/search-data.ts`(`buildSearchData`) → `data-files.ts`의 `dataBundle`이 posts·board와 같은 `encode()`로 `dist/_data/search.vpe`를 쓰고 `versions.json`에 `search` 해시를 더한다. 7-12는 `encode()` 한 곳만 바꾸면 된다. 브라우저는 `scripts/data.ts`의 `loadData("search")`(처음 열 때 한 번).
- **6.4에서 달라진 형식**: `{ "v": 1, "norm": "nfc-fold-2gram", "fields": ["t","s","n","h2","x"], "docs": [...] }`. 2-gram 게시 목록 `idx`를 파일에 넣지 않고 브라우저가 문서 표에서 만든다(`buildIndex`). 실측: `idx`를 넣으면 gzip 277KB, 빼면 197KB(목표 200KB 이하). 만드는 시간은 Node 약 30ms, 브라우저에서 대화상자를 연 뒤 받기·풀기·색인까지 68ms. 고유 토큰 약 8,700개, 게시 목록 약 6.5만 개(6.4 실측 추정과 같은 규모).
- **문서**: `{ k, id, h, t, s, n, h2, x, m, d }`. `h`는 12자 해시(6.4 예시의 `"/p/<h>/"` 대신, posts.vpe와 같게), `m`은 결과 행 작은 줄, `d`는 정렬 보조 날짜. 칸 내용과 무게:

  | 종류 | t (5) | s (5) | n (3) | h2 (2) | x (1) |
  |---|---|---|---|---|---|
  | 게시물 | `short_title` | 원래 `title` | 요리, 태그, 인플루언서 이름·핸들, 제품 짧은 이름, stem | 절 제목(##·###) | 본문 |
  | 인플루언서 | `display_name` | 블로그·인스타 핸들 | slug | 〃 | 본문(auto 구역 뺌) |
  | 제품 | 전체 이름 | 짧은 이름(다르면) | `aliases`, brand, slug, 분류, `notion_tag` | 〃 | 본문 |
  | 종합·회사 | 페이지 제목 | 회사 `name` | slug | 〃 | 본문 |
  | 초안 | `topic` | | 산출물, 제품, 폴더 | 〃 | draft + sources + caption |

  핸들을 s(5)에 둔 것은 "lalajipbop"을 찾으면 그 사람 허브가 게시물(stem 일치, n 3)보다 앞서게 하려는 것이다.
- **평문**: 페이지와 같은 렌더러(`render.ts`, auto 구역 뺌)로 HTML을 만든 뒤 글자만 남긴다(`htmlToText`): 위키링크는 링크 글자, references는 `자료명 p.N`, 임베드·그림·숨김 글자(`.sr`)·복사 단추·각주 번호는 뺀다. 인라인 태그는 붙이고 블록 경계는 공백. 출처 위치만 든 괄호("(본문 5문단)", "(캡션 3~8줄, 장면 8~9, 00:28~00:34)")는 뺀다(`stripLocations`, 1,126곳, gzip 약 5KB). 괄호 안에 다른 글이 있으면 남긴다. 문서 101건 글자 약 35만 자.
- **정규화(`fold`)**: NFC(빌드에서 원문에, 질의는 브라우저에서) → 전각 영숫자·기호·공백을 반각으로 → 글자·숫자가 아닌 것은 공백 → 라틴 소문자. 글자 수를 바꾸지 않아 접은 글에서 찾은 위치가 그대로 원문 강조 위치다(대리 쌍은 공백 두 개, 소문자로 길어지는 글자는 그대로).
- **질의**: 6.4대로 낱말마다 2-gram AND → 저장 글에서 실제로 찾아 거짓 일치를 지움. 한 글자 낱말은 후보를 거르지 않고 t·s·n 칸에서만 찾는다(01 구현 메모 7-10). 점수는 낱말마다 들어 있는 칸 무게의 합 + 제목 덤(질의 전체가 t·s와 같으면 +6, 맨 앞이면 +3, 낱말 경계에서 시작하면 +1). 같으면 본문에 나온 횟수(20까지) → 날짜 내림차순 → 제목 가나다.
- **빌드 점검 S1**(`check.mjs --post`): 문서 수 = 페이지 수(101), 경로 표의 모든 `h`가 정확히 한 번, 종류·id가 경로 표와 같음, 제목·본문이 비지 않음, 05 9.2 A2 패턴과 `pathSalt`가 없음. 위키 본문이 파일 이름을 낱말로 말하는 곳(`meta.json` 4곳, `references/` 1곳)은 페이지 본문에도 같은 글자라 오류가 아니라 경고로 센다(8-2 A3에서 페이지와 함께 판단).
- **검색 정확성(11절)**: `search-7-10.test.ts`가 실제 데이터로 "토마토"(제목에 토마토가 있는 게시물이 1위), "EG200"(제품 묶음 먼저, Vassilakis EG200 1위), "lalajipbop"(허브 `jh99716` 먼저, 그 사람 게시물 4건), 거짓 일치 없음(5개 질의의 모든 결과에 낱말이 실제로 있음)을 확인한다.

## 구현 메모 (7-11)

- **graph.vpe**(04 2절, 6.3): `v: 2`. 태그 노드의 갈래별 수는 `by: {갈래 키: 수}`(04 2.3의 `nT`·`nV` 대신), `common: true`(10건 이상). 게시물·제품 `image`는 `{m, w, h, disc?, loc?}`(`disc` = 160 원형 썸네일 있음, `loc` = 출처 위치 글자). 최상위 `format_max`(포맷별 최대 좋아요), `periods[{n, from, to, count}]`, `families[{key, side, products, people, posts}]`, `avoid`(피할 표현 이유 표, `site/src/data/avoid-tags.json`), `layout{sky, map, tool, input}`. 평문 74.7KB, gzip 15.4KB.
- **피할 표현**: 이유 문구를 `list-data.ts`의 상수에서 `avoid-tags.json`으로 옮겨 목록·그래프가 같은 파일을 읽는다.
- **versions.json**: `graph` 키가 더해졌다(`posts`·`board`·`search`·`graph`).

## 구현 메모 (7-12)

- **데이터 파일 암호화**: `data-files.ts encode()`는 gzip까지(머리 OS 바이트 3으로 고정, `gzipStable`)만 하고, 빌드 8단계 `encrypt.mjs`가 `dist/_data/{posts,board,search,graph}.vpe`를 VPE1 봉투(논리 경로 `/_data/{이름}.vpe`, 플래그 gzip)로 감싼 뒤 `versions.json`을 새 바이트의 SHA-256 앞 8자로 다시 쓴다. `check --post`(7단계)와 개발 서버는 평문 gzip을 그대로 읽는다. 봉투 뒤 크기: 네 파일 합 266.4KB(평문 gzip 합 + 봉투 머리·태그 38바이트씩).
- **브라우저**: `data.ts open()`이 봉투면 저장된 K_enc로 풀고(가져온 `CryptoKey`는 페이지마다 한 번), gzip이면 바로 푼다. 실패는 모두 `DataOpenError`(그 영역만 실패, 검색은 "검색 색인을 열 수 없습니다.").
- **복사 글자(6.5·4절)**: 인용·행 복사 글자의 `[[references/…]]`는 `{자료} p.N` 또는 파일 이름으로 바꿔 싣는다(`plainRefs`). 제품 사진 격자의 `data-path`도 파일 이름만.
- **내부 파일 이름(4절 보충)**: 위키 서술(인용 밖)의 `meta.json`은 "수집 메타데이터", `references/`(코드 글자)는 "회사 자료 폴더"로 그린다(`maskInternalNames`, remark 0단계). 검색 색인도 같은 변환을 거쳐 S1 경고 5건이 0이 됐다. 위키 원문은 그대로다.

## 구현 메모 (8-1)

- **인용 줄바꿈**: 인용 문단은 원문 줄바꿈 글자(`\n`)를 HTML에 그대로 두고, 화면 줄바꿈은 CSS `.prose blockquote p { white-space: pre-line }`이 맡는다. 그전에는 여러 줄 인용 399개 중 396개가 화면에서 한 줄로 이어졌다(Obsidian은 엄격한 줄바꿈 꺼짐이 기본이라 줄을 바꾼다). 연속 공백은 HTML·Obsidian처럼 하나로 보인다(인용 4개). 시험: `remark-vp-wiki.test.ts` "여러 줄 인용은 화면에서도 줄을 바꾼다".
- **E6 범위**: 목록 안에 들여쓴 인용(`- 훅:` 아래 `  > "…"`, 253개)도 대조한다(693 → 946개). 원본의 Markdown 이스케이프(`\-` 등, templates.md 0절)는 풀어서, 렌더 글자의 `.sr`("새 창")는 빼고 대조한다.
- **화면 기준 점검**: `docs/web/mockups/tools/integrity.mjs`가 로그인한 헤드리스 Chrome으로 복호화된 DOM을 순회해 페이지 1:1, 내부 주소 응답·이미지 해독, 앵커, 인용·표·각주·절 제목·메타 칸을 원본과 대조한다(결과 `docs/web/review/8-1-data.md`).
