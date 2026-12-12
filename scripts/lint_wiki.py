"""위키 완료 게이트. schema.md 5절 검사 L1~L30(조건부 규칙 C1~C8은 L11)를 돌린다.

사용법:
    uv run python scripts/lint_wiki.py [--strict] [--root DIR]

- 출력: 발견 하나에 한 줄 `ERROR L7 wiki/posts/x.md: 메시지` / `WARN L12 ...: 메시지`
  (경로 → 규칙 ID 순), 마지막 줄 `오류 N · 경고 M`.
- 종료 코드: 오류가 있으면 1 (--strict면 경고도 1), 없으면 0.
- API: lint(root) -> list[Finding]. 테스트와 다른 스크립트는 subprocess 없이 이것을 부른다.

검사 범위는 wiki/ 아래 페이지, index.md·허브 auto 구역의 최신 여부(L19, build_index.render_all과 비교),
CLAUDE.md 분류표·제품 slug 목록과 코드·파일의 일치(L25)다. raw/는 읽기만 한다.
"""

import argparse
import json
import re
import sys
import unicodedata
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import build_index
import new_post
from wiki_common import (
    AUTO_END,
    AUTO_START,
    CONTENT_TYPES,
    FORMATS,
    PAGE_DIRS,
    PLATFORMS,
    PRODUCT_TAGS,
    Page,
    blog_paragraphs,
    find_auto_blocks,
    find_hashtags,
    link_slug,
    load_page,
    original_hashtags,
    parse_stem,
    read_text_exact,
    split_frontmatter,
)

ERROR = "ERROR"
WARN = "WARN"

CLAUDE_MD = "CLAUDE.md"
REFERENCES = "references"
LINK_ROOTS = ("wiki/", "raw/", "references/")  # CLAUDE.md 운영 규칙 9

CATEGORIES = ("엑스트라버진 올리브오일", "발사믹 식초")  # schema.md 2.3
DATE_SOURCES = ("published", "collected")
ALL_FORMATS = tuple(f for p in PLATFORMS for f in FORMATS[p])
METRIC_KEYS = ("likes", "comments", "views")

# templates.md 1.1 필수 섹션, 조건부 섹션
REQUIRED_SECTIONS = ("요약", "구성 분석", "재활용 포인트", "대표 이미지")
SEC_PRODUCTS = "제품 언급과 셀링포인트"
SEC_RECIPE = "레시피"
SEC_REUSE = "재활용 포인트"
SEC_IMAGES = "대표 이미지"
SEC_HASHTAGS = "해시태그"
FLOW_PLACEHOLDER = "(포맷별 흐름 표)"  # new_post.py가 포맷을 모를 때 남기는 자리표시
VIDEO_EXT = (".mp4", ".m4a", ".mov", ".webm", ".mp3")


@dataclass(frozen=True)
class Finding:
    level: str    # ERROR | WARN
    rule: str     # L1 ~ L30, L16a
    path: str     # Vault 루트 기준 경로
    message: str

    def __str__(self) -> str:
        return f"{self.level} {self.rule} {self.path}: {self.message}"


def rule_key(rule: str):
    m = re.match(r"^L(\d+)(.*)$", rule)
    return (int(m.group(1)), m.group(2)) if m else (10**6, rule)


def sort_findings(findings):
    return sorted(findings, key=lambda f: (f.path, rule_key(f.rule)))  # 안정 정렬: 같은 규칙은 검사 순서


class Linter:
    def __init__(self, root):
        self.root = Path(root)
        self.findings: list[Finding] = []
        self.has_refs = (self.root / REFERENCES).is_dir()

    def add(self, level, rule, path, message):
        self.findings.append(Finding(level, rule, path, message))

    def err(self, rule, path, message):
        self.add(ERROR, rule, path, message)

    def warn(self, rule, path, message):
        self.add(WARN, rule, path, message)


# ---------------------------------------------------------------- 값 검사 (L3)

def _show(v) -> str:
    return repr(v) if isinstance(v, str) else str(v).lower() if isinstance(v, bool) else str(v)


def is_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def v_str(v):
    if not isinstance(v, str):
        return f"문자열이어야 한다 (지금 {type(v).__name__} {_show(v)}). 자유 텍스트는 큰따옴표로 감싼다"
    if not v.strip():
        return "빈 문자열이다. 값이 없으면 null로 쓴다"
    return None


def v_date(v):
    s = str(v)
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return f"날짜 형식 YYYY-MM-DD가 아니다 ({_show(v)})"
    try:
        date.fromisoformat(s)
    except ValueError:
        return f"없는 날짜다 ({s})"
    return None


def v_enum(values):
    def check(v):
        if v not in values:
            return f"허용값 {', '.join(values)} 중 하나여야 한다 (지금 {_show(v)})"
        return None
    return check


def v_url(v):
    e = v_str(v)
    if e:
        return e
    if not re.match(r"^https?://\S+$", v):
        return f"http(s) URL이어야 한다 ({_show(v)})"
    return None


def v_pos_int(v):
    if not is_int(v) or v <= 0:
        return f"양의 정수여야 한다 (지금 {_show(v)})"
    return None


def v_bool(v):
    if not isinstance(v, bool):
        return f"true / false / null 중 하나여야 한다 (지금 {_show(v)})"
    return None


def v_slug(v):
    e = v_str(v)
    if e:
        return e
    if not re.fullmatch(r"[a-z0-9._-]+", v):
        return f"소문자 ASCII(영문 소문자·숫자·`.`·`_`·`-`)여야 한다 ({_show(v)})"
    return None


def v_list(min_len=0, item=v_str, unique=True):
    def check(v):
        if not isinstance(v, list):
            return f"리스트여야 한다 (지금 {type(v).__name__} {_show(v)}). 값이 없으면 []"
        if len(v) < min_len:
            return f"항목이 {min_len}개 이상이어야 한다"
        for x in v:
            e = item(x)
            if e:
                return f"항목 {_show(x)}: {e}"
        if unique:
            seen = set()
            dup = [x for x in v if isinstance(x, str) and (x in seen or seen.add(x))]
            if dup:
                return f"중복 항목: {', '.join(dict.fromkeys(dup))}"
        return None
    return check


def v_tag(x):
    e = v_str(x)
    if e:
        return e
    if x.startswith("#"):
        return "`#` 없이 쓴다"
    if re.search(r"\s", x):
        return "공백을 넣지 않는다 (여러 단어는 붙여 쓴다)"
    return None


def v_metrics(v):
    if not isinstance(v, dict):
        return f"map {{likes, comments, views}}이어야 한다 (지금 {_show(v)})"
    missing = [k for k in METRIC_KEYS if k not in v]
    extra = [str(k) for k in v if k not in METRIC_KEYS]
    if missing:
        return f"하위 키 없음: {', '.join(missing)} (모르면 null)"
    if extra:
        return f"정의되지 않은 하위 키: {', '.join(extra)}"
    bad = [k for k in METRIC_KEYS if v[k] is not None and (not is_int(v[k]) or v[k] < 0)]
    if bad:
        return f"{', '.join(bad)}: 0 이상 정수 또는 null이어야 한다"
    return None


def v_handles(v):
    if not isinstance(v, dict):
        return f"map {{blog, insta}}이어야 한다 (지금 {_show(v)})"
    extra = [str(k) for k in v if k not in PLATFORMS]
    if extra:
        return f"정의되지 않은 하위 키: {', '.join(extra)}"
    bad = [k for k in PLATFORMS if v.get(k) is not None and not isinstance(v.get(k), str)]
    if bad:
        return f"{', '.join(bad)}: 문자열 또는 null이어야 한다"
    return None


def v_prices(v):
    if not isinstance(v, dict):
        return f"map {{규격: 정가}}이어야 한다 (지금 {_show(v)})"
    bad = [str(k) for k, x in v.items() if x is not None and (not is_int(x) or x <= 0)]
    if bad:
        return f"{', '.join(bad)}: 정가는 양의 정수(원) 또는 null이어야 한다"
    return None


# 키 → (필수: Y | N | C, 검사 함수). schema.md 2절 표
SPEC = {
    "post": {
        "type": ("Y", None), "title": ("N", v_str), "short_title": ("Y", v_str), "stem": ("Y", v_str), "platform": ("Y", v_enum(PLATFORMS)),
        "format": ("Y", v_enum(ALL_FORMATS)), "url": ("Y", v_url), "published_at": ("Y", v_date),
        "collected_at": ("Y", v_date), "date_source": ("Y", v_enum(DATE_SOURCES)), "influencer": ("Y", None),
        "products": ("Y", v_list()), "content_type": ("Y", v_str), "tags": ("Y", v_list(item=v_tag)),
        "dish": ("C", v_str), "campaign_no": ("N", v_pos_int), "route": ("N", v_str),
        "sponsored_qty": ("N", v_pos_int), "notion_url": ("N", v_url), "disclosure": ("N", v_bool),
        "metrics": ("Y", v_metrics), "raw": ("Y", v_str),
    },
    "influencer": {
        "type": ("Y", None), "slug": ("Y", v_slug), "display_name": ("N", v_str), "handles": ("Y", v_handles),
    },
    "product": {
        "type": ("Y", None), "slug": ("Y", v_slug), "brand": ("Y", v_str), "name": ("Y", v_str),
        "category": ("Y", v_str), "sizes": ("Y", v_list(min_len=1)), "prices": ("Y", v_prices),
        "aliases": ("Y", v_list(min_len=1, unique=False)), "notion_tag": ("N", v_str),
    },
    "overview": {
        "type": ("Y", None), "title": ("Y", v_str), "updated_at": ("Y", v_date), "sources": ("Y", v_list(min_len=1)),
    },
    "company": {
        "type": ("Y", None), "slug": ("Y", v_slug), "name": ("Y", v_str), "updated_at": ("Y", v_date),
        "sources": ("Y", v_list(min_len=1)),
    },
}

NULL_HINT = {
    "short_title": "목록·그래프에 쓸 짧은 이름을 raw를 읽고 쓴다 (schema.md 2.1, 24자 이하)",
    "content_type": "raw를 읽고 CLAUDE.md 분류표 값 " + "·".join(CONTENT_TYPES) + " 중 하나를 쓴다",
    "influencer": '"[[wiki/influencers/{slug}]]" 형식으로 쓴다',
    "products": "제품이 없으면 []",
    "tags": "태그가 없으면 []",
}


def blank_keys(fm_text: str) -> list[str]:
    """`key:`(빈 값)이나 `key: ~`로 쓴 최상위 키. 다음 줄이 들여쓰기면 블록 형식이라 뺀다."""
    lines = fm_text.splitlines()
    out = []
    for i, line in enumerate(lines):
        m = re.match(r"^([A-Za-z_]\w*):[ \t]*(~)?[ \t]*$", line)
        if not m:
            continue
        nxt = lines[i + 1] if i + 1 < len(lines) else ""
        if m.group(2) is None and nxt[:1] in (" ", "\t", "-"):
            continue
        out.append(m.group(1))
    return out


def check_keys(lt: Linter, page: Page):
    """L2, L3. 반환: 값 검사를 통과한 키 집합 (뒤 검사는 이 키만 믿는다)."""
    spec = SPEC[page.kind]
    fm = page.fm
    missing = [k for k in spec if k not in fm]
    extra = [str(k) for k in fm if k not in spec]
    if missing:
        lt.err("L2", page.rel, f"키 없음: {', '.join(missing)}. 값이 없어도 키는 쓰고 null로 둔다 (schema.md 1절 2)")
    if extra:
        lt.err("L2", page.rel, f"정의되지 않은 키: {', '.join(extra)}. 필요하면 schema.md를 먼저 고친다")

    ok = set()
    for key, (req, check) in spec.items():
        if key not in fm or key == "type":
            continue
        v = fm[key]
        if v is None:
            if req == "Y":
                hint = NULL_HINT.get(key, "값을 채운다 (schema.md 2절)")
                lt.err("L3", page.rel, f"`{key}` 값이 null이다. {hint}")
            continue
        e = check(v) if check else None
        if e:
            lt.err("L3", page.rel, f"`{key}`: {e}")
        else:
            ok.add(key)

    fm_text, _ = split_frontmatter(page.text)
    blanks = [k for k in blank_keys(fm_text or "") if k in spec and spec[k][0] != "Y" and fm.get(k) is None]
    if blanks:
        lt.warn("L3", page.rel, f"빈 값 또는 `~`로 쓴 키: {', '.join(blanks)}. `null`로 쓴다 (schema.md 1절 2)")
    return ok


# ---------------------------------------------------------------- 본문: 코드 제거, wikilink

_FENCE_RE = re.compile(r"^\s*(`{3,}|~{3,})")
_INLINE_CODE_RE = re.compile(r"(`+)(?:(?!\1).)+?\1")
_WIKILINK_RE = re.compile(r"(!?)\[\[([^\[\]\n]+?)\]\]")
_MDLINK_RE = re.compile(r"(?<!!)(?<!\])\[[^\[\]\n]*\]\(([^()\s]+)(?:\s+\"[^\"]*\")?\)")


def fence_free_lines(body: str) -> list[str]:
    """펜스 코드 블록 줄을 빈 줄로 바꾼다. 줄 번호는 유지."""
    out, fence = [], None
    for line in body.split("\n"):
        m = _FENCE_RE.match(line)
        if fence:
            if m and m.group(1)[0] == fence[0] and len(m.group(1)) >= len(fence):
                fence = None
            out.append("")
            continue
        if m:
            fence = m.group(1)
            out.append("")
            continue
        out.append(line)
    return out


def code_free_lines(body: str) -> list[str]:
    """펜스 코드 블록 줄은 빈 줄로, 인라인 코드는 지운다. 줄 번호는 유지."""
    return [_INLINE_CODE_RE.sub("", line) for line in fence_free_lines(body)]


@dataclass(frozen=True)
class Link:
    embed: bool
    raw: str      # [[ ]] 안 원문
    target: str   # alias(|)·#부분을 뗀 경로
    alias: str    # `|` 뒤 글자. 없으면 ""
    bare_pipe: bool  # 이스케이프하지 않은 `|`가 있음
    line: str     # 링크가 있는 줄


def iter_links(lines: list[str]):
    for line in lines:
        for m in _WIKILINK_RE.finditer(line):
            inner = m.group(2)
            target, _, alias = inner.partition("|")
            target = target.removesuffix("\\")  # 표 안 `\|` 이스케이프
            target = target.split("#", 1)[0].strip()
            bare = re.search(r"(?<!\\)\|", inner) is not None
            yield Link(bool(m.group(1)), inner, target, alias.strip(), bare, line)


def check_body_links(lt: Linter, page: Page, lines: list[str]):
    """L4, L5, L24."""
    unchecked_refs = 0
    unchecked_clips = 0
    no_alias = []
    for ln in iter_links(lines):
        shown = ("!" if ln.embed else "") + f"[[{ln.raw}]]"
        t = ln.target
        if not t:
            if not ln.raw.lstrip().startswith("#"):
                lt.err("L24", page.rel, f"{shown}: 링크 대상이 비어 있다")
            else:
                lt.err("L24", page.rel, f"{shown}: 같은 페이지 헤딩 링크 대신 전체 경로를 쓴다 (CLAUDE.md 운영 규칙 9)")
            continue
        if not t.startswith(LINK_ROOTS):
            lt.err("L24", page.rel, f"{shown}: Vault 루트 기준 전체 경로(wiki/·raw/·references/로 시작)로 쓴다 "
                                    "(CLAUDE.md 운영 규칙 9)")
            continue
        if is_table_line(ln.line):
            if ln.bare_pipe:
                lt.err("L24", page.rel, f"{shown}: 표 안의 `|`는 칸을 가른다. `[[경로\\|짧은 이름]]`으로 이스케이프한다")
            elif not ln.alias and not ln.embed:
                no_alias.append(shown)
        if t.startswith("wiki/"):
            if t.endswith(".md"):
                lt.err("L24", page.rel, f"{shown}: wiki 링크에는 확장자 .md를 붙이지 않는다 (schema.md 1절 7)")
                path = lt.root / t
            else:
                path = lt.root / t
                if not path.is_file():
                    path = lt.root / (t + ".md")
            if not path.is_file():
                lt.err("L4", page.rel, f"{shown}: 대상 페이지 {t}.md가 없다. 경로 오타인지 확인한다")
            continue
        path = lt.root / t
        if path.is_file():
            continue
        if t.startswith("references/") and not lt.has_refs:
            unchecked_refs += 1
        elif t.startswith("raw/") and path.parent.name == "clips" and not path.parent.is_dir():
            unchecked_clips += 1  # 장면 클립은 gitignore 파생본이라 만들지 않은 PC·CI에는 폴더째 없다(CLAUDE.md 폴더 구조)
        elif path.is_dir():
            lt.err("L5", page.rel, f"{shown}: 폴더가 아니라 파일을 가리켜야 한다")
        else:
            lt.err("L5", page.rel, f"{shown}: 파일이 없다. raw/references의 실제 파일명·확장자를 확인한다")
    if no_alias:  # 한 표에 여러 개라 페이지당 한 줄로 줄인다
        lt.warn("L24", page.rel, f"표 안 링크 {len(no_alias)}개에 별칭이 없다 ({no_alias[0]} 등). "
                                 "`[[경로\\|짧은 이름]]`으로 쓴다 (templates.md 0절)")
    if unchecked_refs:  # 다른 PC에서는 정상인 상황이라 페이지당 한 줄로 줄인다
        lt.warn("L5", page.rel, f"references/ 폴더가 없어 references 링크 {unchecked_refs}개를 확인하지 못했다 "
                                "(로컬 전용 자료)")
    if unchecked_clips:
        lt.warn("L5", page.rel, f"clips/ 폴더가 없어 장면 클립 링크 {unchecked_clips}개를 확인하지 못했다 "
                                "(gitignore 파생본, `ingest.py --reprocess-media`로 만듦)")

    for line in lines:
        for m in _MDLINK_RE.finditer(line):
            href = m.group(1)
            if re.match(r"^(https?|mailto):", href):
                continue
            lt.err("L24", page.rel, f"Markdown 링크 {m.group(0)}: 내부 파일은 wikilink `[[...]]`로 쓴다 "
                                    "(CLAUDE.md 운영 규칙 9)")


# ---------------------------------------------------------------- 게시물 본문 (L22, L23)

_TABLE_SEP_RE = re.compile(r"^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$")
_BARE_ITEM_RE = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s*$")
_STUB_ITEM_RE = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+([^:]+?):\s*$")
_HEADING_RE = re.compile(r"^\s{0,3}#{1,6}[ \t]")  # `#태그`(공백 없음)는 헤딩이 아니다


def is_table_line(s: str) -> bool:
    return s.lstrip().startswith("|")


def split_sections(lines: list[str]):
    """[(헤딩, [줄...]), ...]. `## ` 헤딩 기준. 첫 헤딩 앞은 헤딩 None."""
    secs = [(None, [])]
    for line in lines:
        m = re.match(r"^##[ \t]+(.+?)[ \t#]*$", line)
        if m and not line.startswith("###"):
            secs.append((m.group(1).strip(), []))
        elif re.match(r"^#[ \t]", line):
            secs.append((line.lstrip("# ").strip(), []))
        else:
            secs[-1][1].append(line)
    return secs


def table_stats(lines: list[str]):
    """[(머리행 인덱스, 데이터 행 수)]."""
    out = []
    i = 0
    while i < len(lines):
        if is_table_line(lines[i]) and i + 1 < len(lines) and _TABLE_SEP_RE.match(lines[i + 1]):
            j = i + 2
            while j < len(lines) and is_table_line(lines[j]):
                j += 1
            out.append((i, j - i - 2))
            i = j
        else:
            i += 1
    return out


def substantive(lines: list[str]) -> list[str]:
    """빈 줄, 표 머리행·구분선, 빈 목록 항목, `- 라벨:` 자리표시, 흐름 표 자리표시, 하위 헤딩을 뺀 줄."""
    heads = {i for i, _ in table_stats(lines)}
    out = []
    for i, line in enumerate(lines):
        s = line.strip()
        if (not s or i in heads or _TABLE_SEP_RE.match(line) or _BARE_ITEM_RE.match(line)
                or _STUB_ITEM_RE.match(line) or s == FLOW_PLACEHOLDER or _HEADING_RE.match(line)):
            continue
        out.append(s)
    return out


def check_post_body(lt: Linter, page: Page, lines: list[str], fm: dict):
    rel = page.rel
    blocks, problems = find_auto_blocks("\n".join(lines))
    if blocks or problems or any(AUTO_START in x or AUTO_END in x for x in lines):
        lt.err("L22", rel, "게시물 페이지에 auto 구역 마커가 있다. 마커는 허브에만 둔다 (templates.md 4절)")

    secs = split_sections(lines)
    by_name = {}
    for name, body in secs:
        if name is not None and name not in by_name:
            by_name[name] = body

    required = list(REQUIRED_SECTIONS)
    if fm.get("content_type") == "recipe":
        required.append(SEC_RECIPE)
    if isinstance(fm.get("products"), list) and fm["products"]:
        required.append(SEC_PRODUCTS)
    for name in required:
        why = {SEC_RECIPE: " (content_type: recipe)", SEC_PRODUCTS: " (products가 비어 있지 않음)"}.get(name, "")
        if name not in by_name:
            lt.err("L22", rel, f"필수 섹션이 없다: `## {name}`{why} (templates.md 1.1)")
        elif not substantive(by_name[name]):
            lt.err("L22", rel, f"필수 섹션이 비어 있다: `## {name}`{why}. raw를 읽고 채운다")

    for name, body in secs:
        if name is None or name in required:
            continue
        sub = substantive(body)
        if not sub:
            lt.warn("L23", rel, f"`## {name}` 섹션이 비어 있다. 해당 없으면 헤딩째 지운다 (templates.md 0절)")
        elif len(sub) == 1 and sub[0].strip("_*() .") == "없음":
            lt.warn("L23", rel, f"`## {name}` 섹션에 '없음'만 있다. 해당 없으면 헤딩째 지운다 (templates.md 0절)")

    if SEC_REUSE in by_name and substantive(by_name[SEC_REUSE]):
        stats = table_stats(by_name[SEC_REUSE])
        rows = stats[0][1] if stats else 0
        if rows < 3:
            lt.warn("L23", rel, f"재활용 포인트 표가 {rows}행이다. 최소 3행 (templates.md 1.2)")

    if SEC_IMAGES in by_name and substantive(by_name[SEC_IMAGES]):
        embeds = [ln for ln in iter_links(by_name[SEC_IMAGES]) if ln.embed]
        n = len(embeds)
        if fm.get("format") == "single-image":
            if n != 1:
                lt.warn("L23", rel, f"대표 이미지 임베드가 {n}장이다. single-image는 1장 (templates.md 1.2)")
        elif not 3 <= n <= 6:
            lt.warn("L23", rel, f"대표 이미지 임베드가 {n}장이다. 3~6장 (templates.md 1.2)")
        vids = [ln.target for ln in embeds if ln.target.lower().endswith(VIDEO_EXT)]
        if vids:
            lt.warn("L23", rel, f"대표 이미지에 영상·음성 파일 임베드: {', '.join(vids)}. "
                                "릴스는 keyframes/나 cover.jpg에서 고른다")

    # 골격 자리표시
    if any(x.strip() == FLOW_PLACEHOLDER for x in lines):
        lt.warn("L23", rel, f"골격 자리표시 `{FLOW_PLACEHOLDER}`가 남아 있다. 포맷별 흐름 표로 바꾼다")
    for i, line in enumerate(lines):
        if _BARE_ITEM_RE.match(line):
            lt.warn("L23", rel, f"빈 목록 항목이 남아 있다: `{line.strip()}`")
            continue
        m = _STUB_ITEM_RE.match(line)
        if m:
            j = next((k for k in range(i + 1, len(lines)) if lines[k].strip()), None)
            nxt = lines[j] if j is not None else ""
            indent = len(line) - len(line.lstrip())
            nested = bool(nxt.strip()) and len(nxt) - len(nxt.lstrip()) > indent
            # `- 흐름:` 바로 뒤에 데이터 행이 있는 표가 오면 정상
            stats = table_stats(lines[j:]) if j is not None and is_table_line(nxt) else []
            table_follows = bool(stats) and stats[0][0] == 0 and stats[0][1] > 0
            if not nested and not table_follows:
                lt.warn("L23", rel, f"`{line.strip()}` 뒤가 비어 있다. 내용을 쓰거나 줄을 지운다")
    for name, body in secs:
        for h, rows in table_stats(body):
            if rows == 0 and substantive(body):
                lt.warn("L23", rel, f"`## {name}`의 표 `{body[h].strip()}`에 데이터 행이 없다")

    fm_text, _ = split_frontmatter(page.text)
    comments = [x.strip() for x in (fm_text or "").splitlines() if x.lstrip().startswith("#")]
    if comments:
        lt.warn("L23", rel, f"frontmatter에 골격 주석 {len(comments)}줄이 남아 있다 ({comments[0][:40]}…). 지운다")


# ---------------------------------------------------------------- 원문 대조 (L27, L28)

# `본문 3문단`, `본문 3~4문단`, `캡션 21줄`, `캡션 21~23줄`, `캡션 1줄 2문장`
_LOC_RE = re.compile(r"(?:본문 (?P<pa>\d+)(?:~(?P<pb>\d+))?문단"
                     r"|캡션 (?P<la>\d+)(?:~(?P<lb>\d+))?줄(?: (?P<sa>\d+)(?:~(?P<sb>\d+))?문장)?)")
_TEXT_LOC_RE = re.compile(r"(본문|캡션) ?\d")  # 글자 원문을 가리키지만 _LOC_RE에 맞지 않는 표기를 잡는다
_QUOTE_RE = re.compile(r'^"(.+)"\s*\(([^()]*)\)$', re.S)
_SENTENCE_RE = re.compile(r".+?(?:[.!?]+(?!\d)|$)", re.S)


def norm_text(s: str) -> str:
    """비교용: NFC, nbsp → 공백, 줄 끝 공백 제거. 그 밖은 그대로 둔다."""
    return "\n".join(x.rstrip() for x in unicodedata.normalize("NFC", s).replace("\u00a0", " ").split("\n"))


def unescape_md(s: str) -> str:
    return re.sub(r"\\([\\`*_{}\[\]()#+\-.!|~<>])", r"\1", s)


def _squash(s: str) -> str:
    return re.sub(r"[\s\u200b-\u200d\ufe0f]+", "", s)


def _int_range(a: str, b: str | None) -> tuple[int, int]:
    return int(a), int(b or a)


class RawText:
    """게시물 원문: 블로그 문단 또는 캡션 줄. 파일이 없으면 units가 None."""

    KINDS = {"본문": ("content.md", "문단", "\n\n"), "캡션": ("caption.txt", "줄", "\n")}

    def __init__(self, raw_dir: Path):
        self.units: dict[str, list[str] | None] = {}
        for kind, (name, _, _) in self.KINDS.items():
            p = raw_dir / name
            if not p.is_file():
                self.units[kind] = None
                continue
            text = norm_text(read_text_exact(p).replace("\r\n", "\n"))
            self.units[kind] = blog_paragraphs(text) if kind == "본문" else text.rstrip("\n").split("\n")

    def mismatch(self, quote: str, loc: re.Match) -> str | None:
        """quote가 loc에 글자 그대로 있으면 None, 아니면 이유."""
        kind = "본문" if loc["pa"] else "캡션"
        name, unit, sep = self.KINDS[kind]
        units = self.units[kind]
        if units is None:
            return f"raw에 {name}이(가) 없다"
        a, b = _int_range(loc["pa"] or loc["la"], loc["pb"] or loc["lb"])
        if not 1 <= a <= b <= len(units):
            return f"{kind}에 없는 위치다 (전체 {len(units)}{unit})"
        area = sep.join(units[a - 1:b])
        if loc["sa"]:
            sents = _SENTENCE_RE.findall(area)
            sa, sb = _int_range(loc["sa"], loc["sb"])
            if not 1 <= sa <= sb <= len(sents):
                return f"{kind} {a}{unit}에 없는 문장이다 (전체 {len(sents)}문장)"
            area = "".join(sents[sa - 1:sb])

        for q in dict.fromkeys((norm_text(quote), norm_text(unescape_md(quote)))):
            if q not in area:
                continue
            if a < b and (q in sep.join(units[a:b]) or q in sep.join(units[a - 1:b - 1])):
                return f"위치 범위가 실제보다 넓다. 원문은 {self.find(q, kind)}에 있다"
            return None
        q = norm_text(unescape_md(quote))
        if _squash(q) in _squash(area):
            return "띄어쓰기·줄바꿈이나 보이지 않는 글자가 원문과 다르다"
        found = self.find(q, "본문") or self.find(q, "캡션")
        if found:
            return f"그 위치에 없다. 원문은 {found}에 있다" + (" (문장 번호도 확인한다)" if loc["sa"] else "")
        return "그 위치에 글자 그대로 있지 않다"

    def find(self, q: str, kind: str) -> str | None:
        """q가 들어 있는 가장 좁은 위치 표기 (`본문 3문단`, `캡션 2~3줄`)."""
        units, (_, unit, sep) = self.units[kind], self.KINDS[kind]
        for width in range(1, q.count("\n") + 2):
            for i in range(len(units or []) - width + 1):
                if q in sep.join(units[i:i + width]):
                    return f"{kind} {i + 1}{unit}" if width == 1 else f"{kind} {i + 1}~{i + width}{unit}"
        return None


def block_quotes(lines: list[str]) -> list[tuple[str, str | None]]:
    """블록 인용을 [(인용, 위치)]로. `"원문" (위치)` 형식이 아니면 (글자, None). callout(`> [!x]`)은 뺀다."""
    out, buf, skip = [], [], False

    def flush():
        if buf and any(x for x in buf):
            out.append(("\n".join(buf).strip(), None))
        buf.clear()

    for line in lines + [""]:
        m = re.match(r"^\s*>\s?(.*)$", line)
        if not m:
            flush()
            skip = False
            continue
        text = m.group(1).rstrip()
        skip = skip or (not buf and text.startswith("[!"))
        if skip or (not buf and not text):
            continue
        buf.append(text)
        q = _QUOTE_RE.match("\n".join(buf))
        if q:
            out.append((q.group(1), q.group(2)))
            buf.clear()
    return out


def table_cells(line: str) -> list[str]:
    s = re.sub(r"(?<!\\)\|$", "", line.strip().removeprefix("|"))
    return [x.strip() for x in re.split(r"(?<!\\)\|", s)]


def text_locs(where: str) -> list[re.Match] | None:
    """위치 표기 속 `본문`·`캡션` 위치. 글자 원문 위치가 아니면 [], 형식이 틀리면 None."""
    locs = list(_LOC_RE.finditer(where))
    if locs:
        return locs
    if _TEXT_LOC_RE.search(where) or re.match(r"(본문|캡션)", where):
        return None
    return []


def _shown(q: str) -> str:
    s = q.replace("\n", " / ")
    return s if len(s) <= 30 else s[:30] + "…"


def verify_quotes(lt: Linter, rule: str, rel: str, raws: list[RawText], quotes: list[str], where: str,
                  what: str, shown_where: str | None = None):
    """quotes가 raws 중 하나의 where 위치에 글자 그대로 있는지 본다 (L27, L29 공용).

    위치가 여러 개거나 게시물이 여러 개면 어느 한 짝에 맞으면 통과다.
    """
    locs = text_locs(where)
    shown_where = where if shown_where is None else shown_where
    if locs is None:
        lt.err(rule, rel, f"{what} 위치 `{shown_where}`의 형식이 틀리다. "
                          "`본문 N문단`·`캡션 N줄`·`캡션 N~M줄` (templates.md 0절)")
        return
    for q in quotes if locs else []:
        reasons = [raw.mismatch(q, m) for raw in raws for m in locs]
        if all(reasons):
            lt.err(rule, rel, f'{what} "{_shown(q)}" ({shown_where}): {reasons[0]}')


def check_quotes(lt: Linter, page: Page, raw_dir: Path):
    """L27. 블록 인용과 재활용 포인트 카피 행을 content.md·caption.txt와 대조한다.

    위치가 `본문 N문단`·`캡션 N줄`인 것만 본다. 이미지·슬라이드·장면·시각은 사람이 확인한다.
    """
    rel, raw = page.rel, RawText(raw_dir)

    def verify(quotes: list[str], where: str, what: str):
        verify_quotes(lt, "L27", rel, [raw], quotes, where, what)

    lines = fence_free_lines(page.body)
    for quote, where in block_quotes(lines):
        if where is None:
            lt.warn("L27", rel, f"블록 인용 `{quote[:30]}`: `> \"원문\" (위치)` 형식이 아니다 (templates.md 0절)")
        else:
            verify([quote], where, "인용")

    for name, body in split_sections(lines):
        if name != SEC_REUSE:
            continue
        for line in body:
            cells = table_cells(line) if is_table_line(line) else []
            if len(cells) < 3 or cells[0] != "카피":
                continue
            m = re.match(r'^"(.+)"$', cells[1])
            parts = re.findall(r'"([^"]+)"', cells[1])
            if not parts:
                lt.warn("L27", rel, f"카피 행 `{cells[1][:30]}`: 원문을 큰따옴표로 감싼다")
                continue
            # 원문 안에 큰따옴표가 있을 수 있어 통째로 먼저 맞춰 보고, 아니면 조각마다 본다
            whole = m and any(raw.mismatch(m.group(1), x) is None for x in _LOC_RE.finditer(cells[2]))
            verify([m.group(1)] if whole else parts, cells[2], "카피")


def check_hashtags(lt: Linter, page: Page, raw_dir: Path, meta: dict):
    """L28. `## 해시태그`가 원문 순서·중복 그대로인지."""
    want = original_hashtags(raw_dir, meta)
    have = []
    for name, body in split_sections(fence_free_lines(page.body)):
        if name == SEC_HASHTAGS:
            have += find_hashtags("\n".join(body))
    if have != want:
        lt.warn("L28", page.rel, f"`## {SEC_HASHTAGS}`({len(have)}개)가 원문 해시태그({len(want)}개)와 다르다. "
                                 f"원문 순서·중복 그대로 쓴다: {' '.join('#' + t for t in want) or '(원문에 없음)'}")


# ---------------------------------------------------------------- 허브·종합 페이지 인용 (L29)

_POST_LINK_RE = re.compile(r"\[\[wiki/posts/([^\]|\\#]+)[^\]]*\]\]")
# 닫는 큰따옴표 + `(위치, [[wiki/posts/...]])`. 여는 따옴표는 inline_quotes가 찾는다
_CITE_RE = re.compile(r'"[ \t]*\(([^()]*\[\[wiki/posts/[^\]]+\]\][^()]*)\)')
QUOTE_COLS = ("원문", "카피")  # 표 머리행에서 원문을 담는 열
COL_POST, COL_LOC = "게시물", "위치"


def strip_auto(lines: list[str]) -> list[str]:
    """auto 구역(마커 포함) 줄을 빈 줄로 바꾼다. 줄 번호는 유지."""
    out, inside = [], False
    for line in lines:
        s = line.strip()
        if s in (AUTO_START, AUTO_END):
            inside = s == AUTO_START
            out.append("")
            continue
        out.append("" if inside else line)
    return out


def cite_parts(where: str) -> tuple[list[str], str]:
    """`본문 3문단, [[wiki/posts/x\\|별칭]]` → (["x"], "본문 3문단")."""
    stems = [m.group(1).strip() for m in _POST_LINK_RE.finditer(where)]
    loc = re.sub(r"\s*,(\s*,)+", ",", _POST_LINK_RE.sub("", where))
    return stems, loc.strip(" \t,")


def inline_quotes(seg: str) -> list[tuple[str, str]]:
    """문장·표 칸 속 `"원문" (위치, [[wiki/posts/...]])`를 [(원문, 괄호 안)]으로.

    여는 따옴표는 닫는 따옴표에서 왼쪽으로 가며 고른다: 앞 글자가 단어 글자가 아니고, 사이의 큰따옴표가
    짝수 개(원문 속 따옴표 쌍)인 가장 가까운 것. 그래서 `이름은 "달콤캣"으로 … "원문" (…)`에서는 `원문`만 잡힌다.
    """
    out, start = [], 0
    for m in _CITE_RE.finditer(seg):
        region, start = seg[start:m.start()], m.end()
        for j in range(len(region) - 1, -1, -1):
            if region[j] != '"' or (j and re.match(r"\w", region[j - 1])):
                continue
            inner = region[j + 1:]
            if inner.strip() and not inner[0].isspace() and inner.count('"') % 2 == 0:
                out.append((inner, m.group(1)))
                break
    return out


def check_hub_quotes(lt: Linter, page: Page, posts: dict[str, Page]):
    """L29. 인플루언서·제품 허브와 종합 페이지의 게시물 인용을 그 게시물 raw와 대조한다.

    대상: `"원문" (위치, [[wiki/posts/{stem}]])` 꼴의 블록 인용·문장 속 인용·표 칸, 그리고 머리행에
    `원문`(또는 `카피`)·`게시물` 열이 있는 표의 행(위치는 `위치` 열이나 원문 칸의 `"원문" (위치)`).
    위치가 `본문`·`캡션`인 것만 L27과 같은 방식으로 본다. auto 구역과 코드는 보지 않는다.
    """
    rel, cache = page.rel, {}

    def raw_for(stem: str):
        if stem not in cache:
            post = posts.get(stem)
            if post is None:
                cache[stem] = f"게시물 wiki/posts/{stem}.md가 없다"
            else:
                raw_rel = post.fm.get("raw") if isinstance(post.fm, dict) else None
                parts = parse_stem(stem)
                if not isinstance(raw_rel, str) and parts:
                    raw_rel = f"raw/{parts.platform}/{stem}/"
                ok = isinstance(raw_rel, str) and (lt.root / raw_rel).is_dir()
                cache[stem] = RawText(lt.root / raw_rel) if ok else f"게시물 {stem}의 raw 폴더({raw_rel})가 없다"
        return cache[stem]

    def check(quotes: list[str] | None, text: str, loc: str, stems: list[str], what: str):
        """quotes가 None이면 표 칸 text에서 큰따옴표 조각을 뽑는다 (L27 카피 행과 같은 방식)."""
        locs = text_locs(loc)
        if locs == []:
            return  # 이미지·슬라이드·장면·시각, 위치 없음
        shown = f"{loc}, {stems[0]}" if stems else loc
        if locs is not None and not stems:
            lt.warn("L29", rel, f'{what} "{_shown(text)}" ({loc}): 게시물 링크가 없어 원문과 대조하지 못했다. '
                                '`"원문" (위치, [[wiki/posts/{stem}]])`로 쓴다')
            return
        raws = []
        for s in dict.fromkeys(stems):
            r = raw_for(s)
            if isinstance(r, str):
                lt.err("L29", rel, f'{what} "{_shown(text)}" ({shown}): {r}')
            else:
                raws.append(r)
        if not raws and locs is not None:
            return
        if quotes is None:
            parts = re.findall(r'"([^"]+)"', text)
            if not parts:
                lt.warn("L29", rel, f"{what} `{_shown(text)}`: 원문을 큰따옴표로 감싼다")
                return
            whole = re.match(r'^"(.+)"$', text, re.S)
            ok_whole = whole and locs and any(r.mismatch(whole.group(1), m) is None for r in raws for m in locs)
            quotes = [whole.group(1)] if ok_whole else parts
        verify_quotes(lt, "L29", rel, raws, quotes, loc, what, shown_where=shown)

    fenced = strip_auto(fence_free_lines(page.body))
    for quote, where in block_quotes(fenced):
        if where is not None:
            stems, loc = cite_parts(where)
            check([quote], quote, loc, stems, "인용")

    lines = strip_auto(code_free_lines(page.body))
    for line in lines:
        if re.match(r"^\s*>", line):
            continue  # 블록 인용은 위에서 봤다
        for seg in table_cells(line) if is_table_line(line) else [line]:
            for quote, where in inline_quotes(seg):
                stems, loc = cite_parts(where)
                check([quote], quote, loc, stems, "인용")

    for h, rows in table_stats(lines):
        head = table_cells(lines[h])
        qi = next((i for i, x in enumerate(head) if x in QUOTE_COLS), None)
        pi = head.index(COL_POST) if COL_POST in head else None
        li = head.index(COL_LOC) if COL_LOC in head else None
        if qi is None or pi is None:
            continue
        for line in lines[h + 2:h + 2 + rows]:
            cells = table_cells(line)
            if len(cells) <= max(i for i in (qi, pi, li) if i is not None):
                continue
            text = cells[qi]
            if _POST_LINK_RE.search(text):
                continue  # 칸 안에 게시물 링크까지 있으면 위 문장 속 인용으로 봤다
            if li is not None:
                loc = cells[li]
            elif m := _QUOTE_RE.match(text):
                text, loc = f'"{m.group(1)}"', m.group(2)
            else:
                continue
            stems = [m.group(1).strip() for m in _POST_LINK_RE.finditer(cells[pi])]
            check(None, text, loc, stems, head[qi])


# ---------------------------------------------------------------- CLAUDE.md (L25)

def claude_section(text: str, title: str) -> list[str] | None:
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if re.match(rf"^##[ \t]+{re.escape(title)}", line):
            out = []
            for x in lines[i + 1:]:
                if re.match(r"^#{1,2}[ \t]", x):
                    break
                out.append(x)
            return out
    return None


def parse_claude_md(root: Path):
    """(분류표 값 리스트 | None, 제품 slug 리스트 | None, 문제 목록)."""
    p = root / CLAUDE_MD
    if not p.is_file():
        return None, None, [f"{CLAUDE_MD}가 없다"]
    text = read_text_exact(p)
    problems = []
    types = slugs = None
    sec = claude_section(text, "분류 체계")
    if sec is None:
        problems.append("`## 분류 체계` 섹션을 찾지 못했다")
    else:
        types = [m.group(1) for x in sec if (m := re.match(r"^\s*\|\s*`([^`]+)`\s*\|", x))]
        if not types:
            problems.append("`## 분류 체계` 표에서 `값` 행을 찾지 못했다")
            types = None
    sec = claude_section(text, "제품 slug 목록")
    if sec is None:
        problems.append("`## 제품 slug 목록` 섹션을 찾지 못했다")
    else:
        slugs = [m.group(1) for x in sec if (m := re.match(r"^\s*[-*]\s+`([^`]+)`", x))]
        if not slugs:
            problems.append("`## 제품 slug 목록`에서 `- \\`slug\\`:` 항목을 찾지 못했다")
            slugs = None
    return types, slugs, problems


def check_config(lt: Linter, product_names: list[str]):
    types, slugs, problems = parse_claude_md(lt.root)
    for pr in problems:
        lt.err("L25", CLAUDE_MD, pr)
    if types is not None and set(types) != set(CONTENT_TYPES):
        only_md = sorted(set(types) - set(CONTENT_TYPES))
        only_code = sorted(set(CONTENT_TYPES) - set(types))
        lt.err("L25", CLAUDE_MD, f"분류표와 wiki_common.CONTENT_TYPES가 다르다 (표에만: {', '.join(only_md) or '-'}, "
                                 f"코드에만: {', '.join(only_code) or '-'}). 표와 CONTENT_TYPES를 함께 고친다")
    if slugs is not None and set(slugs) != set(product_names):
        only_md = sorted(set(slugs) - set(product_names))
        only_files = sorted(set(product_names) - set(slugs))
        lt.err("L25", CLAUDE_MD, f"제품 slug 목록과 wiki/products/*.md가 다르다 (목록에만: {', '.join(only_md) or '-'}, "
                                 f"파일에만: {', '.join(only_files) or '-'}). 목록과 제품 허브를 함께 고친다")
    return slugs


# ---------------------------------------------------------------- 페이지 수집 (L1)

def collect_pages(lt: Linter) -> dict[str, list[Page]]:
    pages = {k: [] for k in PAGE_DIRS}
    dir_kind = {v: k for k, v in PAGE_DIRS.items()}
    wiki = lt.root / "wiki"
    if not wiki.is_dir():
        return pages
    for p in sorted(wiki.rglob("*")):
        rel = p.relative_to(lt.root).as_posix()
        if any(part.startswith(".") for part in p.relative_to(wiki).parts) or not p.is_file():
            continue
        parent = p.parent.relative_to(lt.root).as_posix()
        if p.suffix != ".md":
            lt.err("L1", rel, "wiki/에는 .md 페이지만 둔다. 이미지·자료는 raw/나 references/에 두고 링크한다")
            continue
        kind = dir_kind.get(parent)
        if kind is None:
            lt.err("L1", rel, "알 수 없는 위치의 페이지다. wiki/posts·influencers·products·overviews·company "
                              "바로 아래에만 둔다 (schema.md 1절 1)")
            continue
        try:
            pages[kind].append(load_page(lt.root, p, kind))
        except UnicodeDecodeError:
            lt.err("L1", rel, "UTF-8로 읽히지 않는다")
    for items in pages.values():
        items.sort(key=lambda pg: pg.name)
    return pages


def check_type(lt: Linter, page: Page) -> bool:
    """L1. frontmatter를 믿고 다음 검사를 해도 되면 True."""
    if page.fm is None:
        lt.err("L1", page.rel, f"frontmatter를 읽지 못했다: {page.error}. 파일 첫 줄 `---`부터 YAML을 확인한다")
        return False
    t = page.fm.get("type")
    if t not in PAGE_DIRS:
        lt.err("L1", page.rel, f"`type`이 {' | '.join(PAGE_DIRS)} 중 하나가 아니다 (지금 {_show(t)})")
        return False
    if t != page.kind:
        lt.err("L1", page.rel, f"`type: {t}`인데 {PAGE_DIRS[page.kind]}/에 있다. "
                               f"{PAGE_DIRS[t]}/로 옮기거나 type을 `{page.kind}`로 고친다")
        return False
    return True


# ---------------------------------------------------------------- 종류별

def load_meta(lt: Linter, raw_rel: str):
    p = lt.root / raw_rel / "meta.json"
    try:
        m = json.loads(read_text_exact(p))
        return m if isinstance(m, dict) else None
    except (OSError, ValueError, UnicodeDecodeError):
        return None


def check_post(lt: Linter, page: Page, ok: set, hubs: dict, products: set):
    fm, rel = page.fm, page.rel
    stem = fm.get("stem") if "stem" in ok else None
    parts = None

    # L6
    if stem is not None:
        if stem != page.name:
            lt.err("L6", rel, f"`stem` {stem}이(가) 파일명 {page.name}과 다르다")
        parts = parse_stem(stem)
        if parts is None:
            lt.err("L6", rel, f"`stem` {stem}이(가) stem 정규식에 맞지 않는다 (schema.md 5절)")

    # L7
    ct = fm.get("content_type")
    if "content_type" in ok and ct not in CONTENT_TYPES:
        lt.err("L7", rel, f"`content_type` {_show(ct)}은(는) CLAUDE.md 분류표 값이 아니다 "
                          f"({', '.join(CONTENT_TYPES)}). 새 값은 표와 lint를 먼저 고친다")

    # L8
    if "products" in ok:
        for s in fm["products"]:
            if s not in products:
                lt.err("L8", rel, f"`products`의 {s}: wiki/products/{s}.md가 없다. 제품 slug 목록 값을 쓴다")

    # L9
    meta = None
    if "raw" in ok:
        d = lt.root / fm["raw"]
        if not d.is_dir():
            lt.err("L9", rel, f"`raw` {fm['raw']} 폴더가 없다")
        elif not (d / "meta.json").is_file():
            lt.err("L9", rel, f"{fm['raw']}meta.json이 없다. ingest가 끝까지 됐는지 확인한다")
        else:
            meta = load_meta(lt, fm["raw"])

    # L10
    hub = None
    inf = fm.get("influencer")
    if inf is not None:
        if not isinstance(inf, str):
            lt.err("L10", rel, f"`influencer`가 문자열이 아니다 ({_show(inf)}). "
                               '"[[wiki/influencers/{slug}]]"처럼 큰따옴표로 감싼다 (schema.md 1절 8)')
        else:
            slug = link_slug(inf, PAGE_DIRS["influencer"])
            if slug is None:
                lt.err("L10", rel, f'`influencer` {_show(inf)}가 "[[wiki/influencers/{{slug}}]]" 형식이 아니다 '
                                   "(alias·확장자 없이)")
            elif slug not in hubs:
                lt.err("L10", rel, f"인플루언서 허브 wiki/influencers/{slug}.md가 없다")
            else:
                hub = hubs[slug]

    # L11 조건부 규칙
    def c(cid, msg):
        lt.err("L11", rel, f"{cid}: {msg}")

    dish = fm.get("dish")
    if "content_type" in ok and ct in CONTENT_TYPES:
        has_dish = isinstance(dish, str) and bool(dish.strip())
        has_recipe = any(name == SEC_RECIPE and substantive(body)
                         for name, body in split_sections(code_free_lines(page.body)))
        if ct == "recipe" and not has_dish:
            c("C1", "`content_type: recipe`이면 `dish`에 대표 요리명을 쓴다")
        elif ct != "recipe" and has_recipe and not has_dish:
            c("C1", f"`## {SEC_RECIPE}` 섹션이 있으면 `dish`에 그 요리명을 쓴다 (제품 허브 레시피 목록에 나온다)")
        elif ct != "recipe" and not has_recipe and dish is not None:
            c("C1", f"`content_type: {ct}`이고 `## {SEC_RECIPE}` 섹션이 없으면 `dish: null`이다")
    platform = fm.get("platform") if "platform" in ok else None
    fmt = fm.get("format") if "format" in ok else None
    if platform == "blog" and fmt is not None and fmt != "blog-post":
        c("C2", f"`platform: blog`이면 `format: blog-post`다 (지금 {fmt})")
    if platform == "insta" and fmt is not None and fmt not in FORMATS["insta"]:
        c("C3", f"`platform: insta`이면 `format`은 {', '.join(FORMATS['insta'])} 중 하나다 (지금 {fmt})")
    pub = str(fm["published_at"]) if "published_at" in ok else None
    col = str(fm["collected_at"]) if "collected_at" in ok else None
    if fm.get("date_source") == "collected" and pub and col and pub != col:
        c("C4", f"`date_source: collected`이면 `published_at`({pub}) == `collected_at`({col})이다")
    if parts and pub and parts.date != pub.replace("-", ""):
        c("C5", f"stem 날짜 {parts.date}와 `published_at` {pub}이 다르다")
    if parts and platform and parts.platform != platform:
        c("C6", f"stem 플랫폼 {parts.platform}과 `platform` {platform}이 다르다")
    if stem and platform and "raw" in ok and fm["raw"] != f"raw/{platform}/{stem}/":
        c("C6", f"`raw`는 raw/{platform}/{stem}/ 이어야 한다 (끝 슬래시 포함, 지금 {fm['raw']})")
    if parts and hub and hub.fm and isinstance(hub.fm.get("handles"), dict):
        h = hub.fm["handles"].get(parts.platform)
        if h != parts.handle:
            c("C7", f"허브 {hub.rel}의 handles.{parts.platform}({_show(h)})이 stem handle {parts.handle}과 다르다. "
                    "같은 사람이면 허브 handles를 채우고, 아니면 influencer를 고친다")
    if fm.get("notion_url") is None:
        set_keys = [k for k in ("campaign_no", "route", "sponsored_qty") if fm.get(k) is not None]
        if set_keys:
            c("C8", f"`notion_url`이 null이면 {', '.join(set_keys)}도 null이다")

    # L12
    if meta is not None and isinstance(meta.get("notion"), dict) and "products" in ok:
        tagged = meta["notion"].get("product_slugs")
        if isinstance(tagged, list) and set(tagged) != set(fm["products"]):
            lt.warn("L12", rel, f"`products` [{', '.join(fm['products'])}]가 Notion 협찬 제품 태그 매핑 "
                                f"[{', '.join(map(str, tagged))}]와 다르다. 의도한 차이면 본문에 이유를 적는다")


    # L30
    if "short_title" in ok:
        check_short_title(lt, rel, fm["short_title"], parts)

    # L26 frontmatter ↔ meta.json (new_post.py가 meta에서 옮기는 값)
    if meta is not None:
        check_meta_drift(lt, page, ok, meta)
        check_quotes(lt, page, lt.root / fm["raw"])
        check_hashtags(lt, page, lt.root / fm["raw"], meta)


SHORT_TITLE_MAX = 24  # schema.md 2.1 short_title (권장 8~18자)
_SHORT_TITLE_BANNED = "\"“”'‘’!！?？"


def _is_emoji(ch: str) -> bool:
    o = ord(ch)
    return unicodedata.category(ch) == "So" or 0xFE00 <= o <= 0xFE0F or o == 0x200D or o >= 0x1F000


def check_short_title(lt: Linter, rel: str, value: str, parts):
    """L30. 목록 카드·그래프 노드·보드 칸에 쓰는 짧은 이름. 인플루언서·날짜는 따로 보이므로 넣지 않는다."""
    s = unicodedata.normalize("NFC", value)
    n = len(s.strip())
    if n > SHORT_TITLE_MAX:
        lt.err("L30", rel, f"`short_title`이 {n}자다. {SHORT_TITLE_MAX}자 이하(권장 8~18자)로 줄인다")
    if s != s.strip() or "\n" in s:
        lt.err("L30", rel, "`short_title` 앞뒤 공백·줄바꿈을 지운다")
    bad = sorted({ch for ch in s if ch in _SHORT_TITLE_BANNED})
    if bad:
        lt.err("L30", rel, f"`short_title`에 쓰지 않는 문자: {' '.join(bad)} (따옴표·느낌표·물음표 없이)")
    emoji = [ch for ch in s if _is_emoji(ch)]
    if emoji:
        lt.err("L30", rel, f"`short_title`에 이모지·기호 {''.join(dict.fromkeys(emoji))}를 쓰지 않는다")
    if parts and parts.handle.lower() in s.lower():
        lt.warn("L30", rel, f"`short_title`에 계정명 {parts.handle}이 있다. 인플루언서는 따로 보이므로 뺀다")
    if re.search(r"\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{6,8}", s):
        lt.warn("L30", rel, "`short_title`에 날짜로 보이는 숫자가 있다. 게시일은 따로 보이므로 뺀다")


L26_ERROR_KEYS = ("stem", "platform", "format", "url", "published_at", "date_source")
L26_WARN_KEYS = ("title", "collected_at", "metrics", "campaign_no", "route", "sponsored_qty", "notion_url")


def check_meta_drift(lt: Linter, page: Page, ok: set, meta: dict):
    """게시물 frontmatter가 raw meta.json과 어긋나면 L26. 손 편집이나 --force 재수집 뒤 갱신 누락을 잡는다."""
    fm, rel = page.fm, page.rel
    try:
        want = new_post.mechanical_values(meta)
    except (TypeError, ValueError) as e:
        lt.warn("L26", rel, f"meta.json 값을 해석하지 못해 대조를 건너뛴다 ({e})")
        return
    want["stem"], want["platform"] = meta.get("stem"), meta.get("platform")

    def norm(k, v):
        if k in ("published_at", "collected_at") and v is not None:
            return str(v)
        if k == "metrics" and isinstance(v, dict):
            return {x: v.get(x) for x in ("likes", "comments", "views")}
        return v

    for k in L26_ERROR_KEYS + L26_WARN_KEYS:
        if k not in fm:
            continue  # L2가 보고
        have, exp = norm(k, fm[k]), norm(k, want[k])
        if have == exp:
            continue
        msg = (f"`{k}` {_show(have)}이(가) meta.json 값 {_show(exp)}과 다르다. "
               "손으로 고쳤으면 되돌리고, 재수집 뒤라면 meta.json 값으로 갱신한다")
        (lt.err if k in L26_ERROR_KEYS else lt.warn)("L26", rel, msg)

def check_influencer(lt: Linter, page: Page, ok: set):
    fm, rel = page.fm, page.rel
    handles = fm.get("handles")
    if isinstance(handles, dict):
        missing = [k for k in PLATFORMS if k not in handles]
        if missing:
            lt.err("L14", rel, f"`handles`에 {', '.join(missing)} 키가 없다. 모르면 null로 쓴다")
        elif all(handles.get(k) is None for k in PLATFORMS):
            lt.err("L14", rel, "`handles`의 blog·insta가 모두 null이다. 최소 하나는 채운다")
    if "slug" in ok:
        slug = fm["slug"]
        if slug != page.name:
            lt.err("L13", rel, f"`slug` {slug}이(가) 파일명 {page.name}과 다르다")
        if isinstance(handles, dict) and slug not in [handles.get(k) for k in PLATFORMS]:
            lt.err("L13", rel, f"`slug` {slug}이(가) handles.blog·handles.insta 어느 것과도 같지 않다 (CLAUDE.md 명명 규칙)")


def check_product(lt: Linter, page: Page, ok: set, slug_list):
    fm, rel = page.fm, page.rel
    if "slug" in ok:
        if fm["slug"] != page.name:
            lt.err("L15", rel, f"`slug` {fm['slug']}이(가) 파일명 {page.name}과 다르다")
        if slug_list is not None and fm["slug"] not in slug_list:
            lt.err("L15", rel, f"`slug` {fm['slug']}이(가) CLAUDE.md 제품 slug 목록에 없다")
    if "category" in ok and fm["category"] not in CATEGORIES:
        lt.err("L16", rel, f"`category`는 {' | '.join(CATEGORIES)} 중 하나다 (지금 {_show(fm['category'])})")
    if "sizes" in ok and "prices" in ok:
        sizes, keys = {str(s) for s in fm["sizes"]}, {str(k) for k in fm["prices"]}
        if sizes != keys:
            lt.err("L16", rel, f"`prices` 키 집합({', '.join(sorted(keys))})이 `sizes`({', '.join(sorted(sizes))})와 다르다")
    tag = fm.get("notion_tag")
    if "notion_tag" in ok:
        if tag not in PRODUCT_TAGS:
            lt.err("L17", rel, f"`notion_tag` {_show(tag)}은(는) Notion 태그({', '.join(PRODUCT_TAGS)})가 아니다. "
                               "대응 태그가 없으면 null")
        elif PRODUCT_TAGS[tag] != page.name:
            lt.err("L17", rel, f"`notion_tag` {tag}은(는) {PRODUCT_TAGS[tag]}의 태그다 (schema.md 4절)")


def norm_alias(s: str) -> str:
    return re.sub(r"\s+", "", s).casefold()


def check_aliases(lt: Linter, products: list[tuple[Page, set]]):
    """L16a. 제품 사이 별칭 중복 (같은 제품 안의 대소문자 변형은 허용)."""
    owners: dict[str, set] = {}
    for page, ok in products:
        if "aliases" not in ok:
            continue
        for a in page.fm["aliases"]:
            owners.setdefault(norm_alias(a), set()).add(page.name)
    for page, ok in products:
        if "aliases" not in ok:
            continue
        clash = {}
        for a in page.fm["aliases"]:
            others = owners[norm_alias(a)] - {page.name}
            if others:
                clash[a] = others
        for a, others in clash.items():
            lt.err("L16a", page.rel, f"별칭 {a!r}이(가) 다른 제품({', '.join(sorted(others))})과 겹친다 "
                                     "(대소문자·공백 무시). 브랜드명만으로 된 별칭은 빼고 이미지로 판단한다")


def check_overview(lt: Linter, page: Page, ok: set, posts: set):
    """L18. `sources` stem 실재, 본문이 링크한 게시물 == `sources` (schema.md 2.4)."""
    if "sources" not in ok:
        return
    sources = [str(s) for s in page.fm["sources"]]
    for s in sources:
        if s not in posts:
            lt.err("L18", page.rel, f"`sources`의 {s}: wiki/posts/{s}.md가 없다 (stem만 쓴다, wikilink 아님)")
    linked = list(dict.fromkeys(ln.target.removeprefix("wiki/posts/").removesuffix(".md")
                                for ln in iter_links(code_free_lines(page.body))
                                if ln.target.startswith("wiki/posts/")))
    missing = [s for s in linked if s not in sources]
    if missing:
        lt.err("L18", page.rel, f"본문이 링크한 게시물 {len(missing)}개가 `sources`에 없다: {', '.join(missing)}. "
                                "`sources`는 인용·링크한 게시물 stem 전부다")
    unused = [s for s in sources if s not in linked]
    if unused:
        lt.warn("L18", page.rel, f"`sources`의 {', '.join(unused)}: 본문에서 링크하지 않는다. "
                                 "근거 행을 쓰거나 `sources`에서 뺀다")


def check_company(lt: Linter, page: Page, ok: set):
    fm, rel = page.fm, page.rel
    if "slug" in ok and fm["slug"] != page.name:
        lt.err("L21", rel, f"`slug` {fm['slug']}이(가) 파일명 {page.name}과 다르다")
    if "sources" in ok:
        unchecked = 0
        for s in fm["sources"]:
            if not s.startswith("references/"):
                lt.err("L21", rel, f"`sources`의 {s!r}: references/ 기준 파일 경로로 쓴다")
            elif (lt.root / s).is_file():
                continue
            elif not lt.has_refs:
                unchecked += 1
            else:
                lt.err("L21", rel, f"`sources`의 {s!r}: 파일이 없다")
        if unchecked:
            lt.warn("L21", rel, f"references/ 폴더가 없어 `sources` {unchecked}개를 확인하지 못했다 (로컬 전용 자료)")


def check_hub_markers(lt: Linter, page: Page):
    """L20. auto 마커 정확히 1쌍, 구역 뒤에는 각주 정의만."""
    blocks, problems = find_auto_blocks(page.text)
    if problems or len(blocks) != 1:
        detail = "; ".join(problems) or f"마커 {len(blocks)}쌍"
        lt.err("L20", page.rel, f"auto 구역 마커가 정확히 1쌍이 아니다 ({detail}). templates.md 4절대로 바로잡고 "
                                "build_index.py를 다시 돌린다")
        return
    tail = page.text[blocks[0].inner_end:].split("\n")[1:]
    stray = [x for x in tail if x.strip() and not re.match(r"^\[\^[^\]]+\]:", x) and not x.startswith((" ", "\t"))]
    if stray:
        lt.warn("L20", page.rel, f"auto 구역 뒤에 각주 정의가 아닌 줄이 있다 ({stray[0].strip()[:40]}). "
                                 "서술은 구역 앞으로 옮긴다 (templates.md 4절)")


def check_index(lt: Linter):
    """L19. build_index.render_all 결과와 디스크 비교."""
    try:
        files, warnings = build_index.render_all(lt.root)
    except Exception as e:  # noqa: BLE001  렌더 실패도 게이트 실패로 보고
        lt.err("L19", "index.md", f"build_index 렌더링 실패: {type(e).__name__}: {e}")
        return
    for rel in build_index.stale_files(lt.root, files):
        lt.err("L19", rel, "index.md·허브 auto 구역이 최신이 아니다. uv run python scripts/build_index.py 를 돌린다")
    for w in warnings:
        # 파싱 안 되는 게시물(L1), 마커 문제 허브(L20)는 이미 보고한다
        if "인덱스에서 뺌" in w or "auto 구역이 정확히 1쌍이 아니라" in w:
            continue
        path, _, msg = w.partition(": ")
        lt.warn("L19", path, f"build_index 경고: {msg}")


# ---------------------------------------------------------------- 진입점

def lint(root) -> list[Finding]:
    lt = Linter(root)
    pages = collect_pages(lt)

    product_names = [p.name for p in pages["product"]]
    slug_list = check_config(lt, product_names)

    valid: dict[str, list[tuple[Page, set]]] = {k: [] for k in PAGE_DIRS}
    for kind, items in pages.items():
        for page in items:
            if check_type(lt, page):
                valid[kind].append((page, check_keys(lt, page)))

    hubs = {p.name: p for p in pages["influencer"]}
    product_set = set(product_names)
    post_set = {p.name for p in pages["post"]}
    posts = {p.name: p for p in pages["post"]}

    for page, ok in valid["post"]:
        check_post(lt, page, ok, hubs, product_set)
    for page, ok in valid["influencer"]:
        check_influencer(lt, page, ok)
    for page, ok in valid["product"]:
        check_product(lt, page, ok, slug_list)
    check_aliases(lt, valid["product"])
    for page, ok in valid["overview"]:
        check_overview(lt, page, ok, post_set)
    for page, ok in valid["company"]:
        check_company(lt, page, ok)

    for kind, items in pages.items():
        for page in items:
            lines = code_free_lines(page.body)
            check_body_links(lt, page, lines)
            if kind == "post":
                check_post_body(lt, page, lines, page.fm or {})
            if kind in ("influencer", "product"):
                check_hub_markers(lt, page)
            if kind in ("influencer", "product", "overview"):
                check_hub_quotes(lt, page, posts)

    check_index(lt)
    return sort_findings(lt.findings)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="위키 완료 게이트 (schema.md 5절 L1~L30)")
    ap.add_argument("--strict", action="store_true", help="경고도 실패로 친다 (종료 코드 1)")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent), help="Vault 루트 (기본: 레포 루트)")
    args = ap.parse_args(argv)

    findings = lint(Path(args.root))
    for f in findings:
        print(f)
    n_err = sum(f.level == ERROR for f in findings)
    n_warn = sum(f.level == WARN for f in findings)
    print(f"오류 {n_err} · 경고 {n_warn}")
    return 1 if n_err or (args.strict and n_warn) else 0


if __name__ == "__main__":
    sys.exit(main())
