"""위키 스크립트(build_index.py, lint_wiki.py, new_post.py) 공용 도구.

- frontmatter 분리·파싱: split_frontmatter, parse_frontmatter, read_frontmatter
- 페이지 읽기: load_page, load_pages (wiki/posts, influencers, products, overviews, company)
- raw 아카이브 목록: parse_stem, iter_raw_archives
- auto 구역 마커: AUTO_START, AUTO_END, find_auto_blocks, replace_auto_block
- wikilink 값 해석: link_target, link_slug
- 표 안 링크: table_link, post_alias, product_alias (별칭 규칙은 templates.md 0절)
- 원문 텍스트: blog_paragraphs, original_hashtags
- 허용값 상수: PLATFORMS, FORMATS, CONTENT_TYPES, PRODUCT_TAGS (기준 문서는 CLAUDE.md 분류표·Notion 태그표, schema.md)

파일 내용은 read_text_exact로 읽는다. Path.read_text는 줄바꿈(\r\n)을 바꿔 읽으므로
허브 auto 구역 밖을 바이트 그대로 보존하거나 디스크와 비교할 때 쓰면 안 된다.
"""

import json
import re
from dataclasses import dataclass
from pathlib import Path

import yaml

# ---------------------------------------------------------------- 상수

PLATFORMS = ("blog", "insta")

# schema.md 5절 stem 정규식. 그룹: 날짜(YYYYMMDD), handle, postid
STEM_RE = {
    "blog": re.compile(r"^(\d{8})-blog-([a-z0-9_-]+)-(\d+)$"),
    "insta": re.compile(r"^(\d{8})-insta-([a-z0-9._]+)-([A-Za-z0-9_-]+)$"),
}

# schema.md 3절 C2·C3: 플랫폼별 format 허용값 (표시 순서도 이 순서)
FORMATS = {
    "blog": ("blog-post",),
    "insta": ("carousel", "reel", "single-image"),
}

# CLAUDE.md "분류 체계" 표. 값을 늘리면 CLAUDE.md 표를 먼저 고친다
CONTENT_TYPES = ("recipe", "review", "promo", "lifestyle", "gift", "info")

# Notion `협찬 제품 태그` → 제품 slug (CLAUDE.md Notion 절, schema.md 4절). ingest.py·lint_wiki.py L17이 쓴다
PRODUCT_TAGS = {"트로피코": "trofico-4drops", "EG200": "vassilakis-eg200", "MG200": "vassilakis-mg200"}

# 페이지 종류(frontmatter type) → 폴더 (schema.md 1절 1)
PAGE_DIRS = {
    "post": "wiki/posts",
    "influencer": "wiki/influencers",
    "product": "wiki/products",
    "overview": "wiki/overviews",
    "company": "wiki/company",
}
HUB_KINDS = ("influencer", "product")

# templates.md 4절. 각 마커는 한 줄을 차지한다 (앞뒤 공백만 허용)
AUTO_START = "<!-- auto:start -->"
AUTO_END = "<!-- auto:end -->"


class FrontmatterError(ValueError):
    """frontmatter YAML이 파싱되지 않거나 최상위가 mapping이 아님."""


# ---------------------------------------------------------------- 파일 읽기·쓰기

def read_text_exact(path: Path) -> str:
    """줄바꿈 변환 없이 UTF-8로 읽는다."""
    return Path(path).read_bytes().decode("utf-8")


def write_text_exact(path: Path, text: str) -> None:
    """줄바꿈 변환 없이 UTF-8로 쓴다."""
    Path(path).write_bytes(text.encode("utf-8"))


# ---------------------------------------------------------------- frontmatter

def split_frontmatter(text: str):
    """(frontmatter 문자열, 본문). frontmatter가 없으면 (None, text).

    파일은 `---\\n`으로 시작해야 하고, 닫는 줄 `---`까지가 frontmatter다.
    frontmatter 문자열은 마지막 줄바꿈을 포함한다. 본문은 닫는 `---\\n` 바로 뒤부터다.
    """
    if not text.startswith("---\n"):
        return None, text
    end = text.find("\n---\n", 3)
    if end == -1:
        if text.endswith("\n---"):
            end = len(text) - 4
        else:
            return None, text
    return text[4:end + 1], text[end + 5:]


def parse_frontmatter(text: str) -> dict | None:
    """파일 전체 텍스트에서 frontmatter dict를 얻는다.

    - frontmatter 블록이 없으면 None
    - 블록이 비어 있으면 {}
    - YAML 오류이거나 최상위가 mapping이 아니면 FrontmatterError
    """
    fm, _ = split_frontmatter(text)
    if fm is None:
        return None
    try:
        data = yaml.safe_load(fm)
    except yaml.YAMLError as e:
        raise FrontmatterError(f"YAML 파싱 실패: {' '.join(str(e).split())}") from e
    except ValueError as e:  # PyYAML은 없는 날짜(2026-02-30)를 ValueError로 던진다
        raise FrontmatterError(f"YAML 값 변환 실패: {e}") from e
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise FrontmatterError(f"최상위가 mapping이 아니다 ({type(data).__name__})")
    return data


def read_frontmatter(path: Path) -> dict | None:
    """parse_frontmatter(파일 내용). 규칙은 같다."""
    return parse_frontmatter(read_text_exact(path))


# ---------------------------------------------------------------- 페이지

@dataclass
class Page:
    kind: str             # 폴더 기준 종류: PAGE_DIRS의 키
    path: Path            # 절대 경로
    rel: str              # Vault 루트 기준 POSIX 경로 (wiki/posts/{stem}.md)
    name: str             # 파일명에서 .md를 뺀 것 (= stem·slug)
    text: str             # 파일 전체 (read_text_exact)
    fm: dict | None       # frontmatter. 없거나 파싱 실패면 None
    body: str             # frontmatter 뒤 본문 (frontmatter가 없으면 전체)
    error: str | None = None  # 'frontmatter 없음' 또는 파싱 오류 메시지


def load_page(root: Path, path: Path, kind: str) -> Page:
    root, path = Path(root), Path(path)
    text = read_text_exact(path)
    _, body = split_frontmatter(text)
    error = None
    try:
        fm = parse_frontmatter(text)
        if fm is None:
            error = "frontmatter 없음"
    except FrontmatterError as e:
        fm, error = None, str(e)
    return Page(kind=kind, path=path, rel=path.relative_to(root).as_posix(), name=path.stem,
                text=text, fm=fm, body=body, error=error)


def load_pages(root: Path, kind: str) -> list[Page]:
    """PAGE_DIRS[kind] 폴더의 *.md (하위 폴더 제외)를 이름(.md 뺀 것) 순으로 읽는다. 폴더가 없으면 []."""
    root = Path(root)
    d = root / PAGE_DIRS[kind]
    if not d.is_dir():
        return []
    return [load_page(root, p, kind) for p in sorted(d.glob("*.md"), key=lambda p: p.stem) if p.is_file()]


# ---------------------------------------------------------------- stem·raw

@dataclass(frozen=True)
class StemParts:
    platform: str
    date: str      # YYYYMMDD
    handle: str
    postid: str


def parse_stem(stem: str) -> StemParts | None:
    """schema.md 5절 정규식에 맞으면 StemParts, 아니면 None."""
    parts = stem.split("-")
    platform = parts[1] if len(parts) > 1 else ""
    m = STEM_RE[platform].match(stem) if platform in STEM_RE else None
    if not m:
        return None
    return StemParts(platform, m.group(1), m.group(2), m.group(3))


@dataclass
class RawArchive:
    platform: str
    stem: str
    path: Path                 # raw/{platform}/{stem}
    meta: dict | None = None   # meta.json. 없거나 읽기 실패면 None
    error: str | None = None


def iter_raw_archives(root: Path) -> list[RawArchive]:
    """raw/{blog,insta}/ 아래 stem 정규식에 맞는 폴더 (.tmp-*, .old-* 등은 맞지 않아 빠짐). stem 순."""
    root = Path(root)
    out = []
    for platform in PLATFORMS:
        d = root / "raw" / platform
        if not d.is_dir():
            continue
        for p in sorted(d.iterdir()):
            if not p.is_dir() or not STEM_RE[platform].match(p.name):
                continue
            a = RawArchive(platform, p.name, p)
            mp = p / "meta.json"
            if not mp.is_file():
                a.error = "meta.json 없음"
            else:
                try:
                    meta = json.loads(read_text_exact(mp))
                    if isinstance(meta, dict):
                        a.meta = meta
                    else:
                        a.error = "meta.json 최상위가 객체가 아님"
                except (ValueError, UnicodeDecodeError) as e:
                    a.error = f"meta.json 파싱 실패: {e}"
            out.append(a)
    return out


# ---------------------------------------------------------------- wikilink

_LINK_RE = re.compile(r"^\[\[([^\[\]|#]+)\]\]$")


def link_target(value) -> str | None:
    """frontmatter 값이 alias 없는 wikilink 문자열 `[[path]]`이면 path, 아니면 None."""
    if not isinstance(value, str):
        return None
    m = _LINK_RE.match(value.strip())
    return m.group(1).strip() if m else None


def link_slug(value, folder: str) -> str | None:
    """`[[{folder}/{slug}]]`이면 slug. folder 예: 'wiki/influencers'."""
    t = link_target(value)
    prefix = folder.rstrip("/") + "/"
    if t is None or not t.startswith(prefix):
        return None
    slug = t[len(prefix):]
    return slug if slug and "/" not in slug else None


def table_link(target: str, alias: str) -> str:
    """표 칸에 넣는 wikilink `[[전체/경로\\|짧은 이름]]`. 표에서는 별칭의 `|`를 이스케이프해야 칸이 갈라지지 않는다."""
    return f"[[{target}\\|{alias.replace('|', ' ')}]]"


def post_alias(stem: str) -> str:
    """게시물 별칭 `YYMMDD handle`. stem 형식이 아니면 stem 그대로."""
    p = parse_stem(stem)
    return f"{p.date[2:]} {p.handle}" if p else stem


def product_alias(slug: str, fm: dict | None) -> str:
    """제품 별칭: 허브 frontmatter name. 발사믹은 name(Dark·White)이 브랜드끼리 겹쳐 brand를 앞에 붙인다."""
    fm = fm or {}
    name, brand = fm.get("name"), fm.get("brand")
    if not isinstance(name, str) or not name.strip():
        return slug
    if fm.get("category") == "발사믹 식초" and isinstance(brand, str) and brand.strip():
        return f"{brand.strip()} {name.strip()}"
    return name.strip()


# ---------------------------------------------------------------- 원문 텍스트

# URL의 #조각(/#x, &#x)은 빼고, 붙여 쓴 태그(#a#b)는 나눈다
_HASHTAG_RE = re.compile(r"(?<![/&])#(\w+)")


def find_hashtags(text: str) -> list[str]:
    """`#단어`를 나온 순서·중복 그대로 (# 없이)."""
    return _HASHTAG_RE.findall(text)


def blog_paragraphs(content_md: str) -> list[str]:
    """content.md의 텍스트 블록 목록 (`본문 N문단` = [N-1], 마커 블록 제외). 인용 블록의 줄 앞 `> `는 뗀다."""
    from fetch_blog import MARKER_RE  # 형식의 기준은 수집기. requests·bs4를 부르므로 쓸 때만 import

    blocks = (b.strip() for b in content_md.split("\n\n"))
    return [re.sub(r"(?m)^> ?", "", b) for b in blocks if b and not MARKER_RE.match(b)]


def original_hashtags(raw_dir: Path, meta: dict | None) -> list[str]:
    """원문 해시태그를 순서·중복 그대로. 원문 텍스트에 없는 meta hashtags(블로그 태그 영역)는 뒤에 붙인다."""
    tags = []
    for name in ("content.md", "caption.txt"):
        p = Path(raw_dir) / name
        if p.is_file():
            text = read_text_exact(p)
            tags += find_hashtags("\n\n".join(blog_paragraphs(text)) if name == "content.md" else text)
    known = set(tags)
    extra = (str(t).strip("#").strip() for t in (meta or {}).get("hashtags") or [])
    return tags + [t for t in extra if t and t not in known]


# ---------------------------------------------------------------- auto 구역

@dataclass(frozen=True)
class AutoBlock:
    """마커 한 쌍. 오프셋은 문자 단위, 줄 번호는 1부터."""
    start_line: int   # auto:start 줄 번호
    end_line: int     # auto:end 줄 번호
    inner_start: int  # auto:start 줄(줄바꿈 포함) 바로 뒤
    inner_end: int    # auto:end 줄의 첫 글자


def find_auto_blocks(text: str) -> tuple[list[AutoBlock], list[str]]:
    """auto 마커 쌍과 문제 목록을 돌려준다.

    마커는 줄 전체(앞뒤 공백 제외)가 AUTO_START / AUTO_END인 줄이다.
    문제(problems): 짝 없는 start/end, 닫히기 전에 다시 나온 start,
    마커 문자열이 다른 글자와 한 줄에 섞인 경우. 정상 허브는 blocks 1개, problems 0개다 (lint L20).
    """
    blocks, problems = [], []
    open_line = open_inner = None
    offset = 0
    for no, line in enumerate(text.splitlines(keepends=True), 1):
        s = line.strip()
        if s == AUTO_START:
            if open_line is not None:
                problems.append(f"{no}행 auto:start: {open_line}행 auto:start가 닫히기 전에 다시 나옴")
            open_line, open_inner = no, offset + len(line)
        elif s == AUTO_END:
            if open_line is None:
                problems.append(f"{no}행 auto:end: 짝이 되는 auto:start 없음")
            else:
                blocks.append(AutoBlock(open_line, no, open_inner, offset))
                open_line = open_inner = None
        elif AUTO_START in line or AUTO_END in line:
            problems.append(f"{no}행: auto 마커가 한 줄을 차지하지 않음")
        offset += len(line)
    if open_line is not None:
        problems.append(f"{open_line}행 auto:start: 짝이 되는 auto:end 없음")
    return blocks, problems


def replace_auto_block(text: str, block: AutoBlock, inner: str) -> str:
    """마커 사이를 inner로 바꾼다. 마커 줄과 바깥은 그대로.

    inner는 \n 줄바꿈으로 쓴다. 끝 줄바꿈이 없으면 붙이고, auto:start 줄이 \r\n이면 \r\n으로 맞춘다.
    """
    if inner and not inner.endswith("\n"):
        inner += "\n"
    if text[:block.inner_start].endswith("\r\n"):
        inner = inner.replace("\r\n", "\n").replace("\n", "\r\n")
    return text[:block.inner_start] + inner + text[block.inner_end:]
