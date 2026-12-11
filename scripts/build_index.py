"""wiki/posts frontmatter에서 index.md와 허브(인플루언서·제품) auto 구역을 다시 만든다.

사용법:
    uv run python scripts/build_index.py [--check] [--root DIR]

- 기본: 내용이 바뀐 파일만 쓰고 경로를 출력한다.
- --check: 아무것도 쓰지 않는다. 최신이 아닌 파일을 출력하고 하나라도 있으면 종료 코드 1, 없으면 0.
- 경고(파싱 안 되는 게시물, 마커가 1쌍이 아닌 허브, meta.json 오류)는 stderr로 출력한다.

render_all(root)는 디스크에 쓰지 않는 순수 함수다. lint_wiki.py L19가 이 결과를 디스크와 비교한다.
출력은 결정적이다 (시각 없음, 정렬: 게시일 내림차순 → stem 오름차순).

생성 형식과 index.md 구성은 templates.md 4절, 구조 지도는 docs/architecture.md 3절.
"""

import argparse
import re
import sys
from pathlib import Path

from wiki_common import (
    CONTENT_TYPES,
    FORMATS,
    HUB_KINDS,
    PAGE_DIRS,
    PLATFORMS,
    Page,
    find_auto_blocks,
    iter_raw_archives,
    link_slug,
    load_pages,
    post_alias,
    product_alias,
    read_text_exact,
    replace_auto_block,
    table_link,
    write_text_exact,
)

INDEX = "index.md"
FAILED = "raw/_failed.md"
EMPTY = "-"
TOPIC_MAX = 40
NO_POSTS = "_(게시물 없음)_"

INDEX_HEADER = ("<!-- build_index.py가 생성한다. 손으로 고치지 않는다 (CLAUDE.md 운영 규칙 5). "
                "갱신: uv run python scripts/build_index.py -->")


# ---------------------------------------------------------------- 값 → 셀

def _text(v) -> str | None:
    """None·빈 문자열·비스칼라는 None. 나머지는 줄바꿈을 공백으로 접은 문자열."""
    if v is None or isinstance(v, (dict, list)):
        return None
    s = " ".join(str(v).split())
    return s or None


def cell(v) -> str:
    """표 칸: 값이 없으면 '-', `|`는 `\\|`."""
    s = _text(v)
    return EMPTY if s is None else s.replace("|", "\\|")


def no_tag(s: str | None) -> str | None:
    """자유 텍스트의 `#단어`가 Obsidian 태그로 바뀌지 않게 `\\#`로 이스케이프 (표시용, 원문 인용 아님)."""
    return None if s is None else re.sub(r"#(?=[^\s#])", r"\\#", s)


def truncate(s: str, n: int = TOPIC_MAX) -> str:
    return s if len(s) <= n else s[:n].rstrip() + "…"


_TAG = r"#[^\s#]+"


def short_title(title: str) -> str:
    """주제 칸용 제목: 앞뒤 해시태그를 떼고, 길면 첫 문장까지만, 그래도 길면 자른다. frontmatter title은 원문 그대로다."""
    s = re.sub(rf"^(?:{_TAG}\s*)+", "", title)
    s = re.sub(rf"(?:\s*{_TAG})+$", "", s).strip() or title
    if len(s) > TOPIC_MAX and (m := re.match(rf"(.{{8,{TOPIC_MAX - 1}}}?[.!?])(?!\d)", s)):
        return m.group(1)
    return truncate(s)


def row(cells) -> str:
    return "| " + " | ".join(cells) + " |"


def table(header: list[str], rows: list[list[str]]) -> list[str]:
    return [row(header), "|" + "---|" * len(header)] + [row(r) for r in rows]


# ---------------------------------------------------------------- 게시물 값

class Post:
    """렌더링용으로 정리한 게시물 값. 형식이 틀린 값은 '없음'으로 다룬다 (검사는 lint 몫)."""

    def __init__(self, page: Page, product_names: dict[str, str] | None = None):
        fm = page.fm or {}
        self.product_names = product_names or {}
        self.stem = page.name
        self.published = _text(fm.get("published_at"))
        self.platform = _text(fm.get("platform"))
        self.format = _text(fm.get("format"))
        inf = fm.get("influencer")
        self.influencer_link = inf.strip() if isinstance(inf, str) and inf.strip() else None
        self.influencer = link_slug(inf, PAGE_DIRS["influencer"])
        prods = fm.get("products")
        if isinstance(prods, str):
            prods = [prods]
        self.products = [s for s in (_text(p) for p in prods) if s] if isinstance(prods, list) else []
        self.content_type = _text(fm.get("content_type"))
        self.dish = _text(fm.get("dish"))
        self.title = _text(fm.get("title"))
        self.short = _text(fm.get("short_title"))
        self.campaign_no = _text(fm.get("campaign_no"))
        self.route = _text(fm.get("route"))
        self.url = _text(fm.get("url"))
        self.disclosure = fm.get("disclosure")

    @property
    def platform_format(self) -> str | None:
        if not self.platform and not self.format:
            return None
        return f"{self.platform or EMPTY}/{self.format or EMPTY}"

    @property
    def topic(self) -> str | None:
        """short_title이 있으면 그것. 없으면 recipe는 요리명, 그 외는 원문 제목을 줄인 것.
        recipe가 아닌 글의 dish(곁들인 요리)는 허브 레시피 목록에만 나온다."""
        if self.short:
            return truncate(self.short)
        if self.dish and (self.content_type == "recipe" or not self.title):
            return truncate(self.dish)
        return short_title(self.title) if self.title else None

    @property
    def wiki_link(self) -> str:
        return f"[[wiki/posts/{self.stem}]]"

    # 아래 세 개는 표 칸용 (짧은 별칭)

    def wiki_cell(self) -> str:
        return table_link(f"wiki/posts/{self.stem}", post_alias(self.stem))

    def influencer_cell(self) -> str:
        if self.influencer is None:
            return cell(self.influencer_link)
        return table_link(f"wiki/influencers/{self.influencer}", self.influencer)

    def product_cell(self) -> str:
        return ", ".join(table_link(f"wiki/products/{s}", self.product_names.get(s, s))
                         for s in self.products) or EMPTY

    def source_link(self) -> str:
        return f"[원본]({self.url.replace('|', '%7C').replace(' ', '%20')})" if self.url else EMPTY


def sort_posts(items, date_of=lambda x: x.published, stem_of=lambda x: x.stem):
    """게시일 내림차순(없으면 맨 뒤), 같은 날은 stem 오름차순."""
    items = sorted(items, key=stem_of)
    return sorted(items, key=lambda x: date_of(x) or "", reverse=True)  # 안정 정렬이라 stem 순 유지


def load_posts(root: Path, warnings: list[str]) -> list[Post]:
    posts = []
    names = {pg.name: product_alias(pg.name, pg.fm) for pg in load_pages(root, "product")}
    for page in load_pages(root, "post"):
        if page.fm is None:
            warnings.append(f"{page.rel}: {page.error}, 인덱스에서 뺌")
            continue
        posts.append(Post(page, names))
    return sort_posts(posts)


# ---------------------------------------------------------------- index.md

def _count_line(label: str, pairs) -> str:
    body = " · ".join(f"{k} {n}" for k, n in pairs)
    return f"- {label}: {body or EMPTY}"


def _counts(keys_known, values) -> list[tuple[str, int]]:
    """알려진 키는 0도 표시(그 순서), 그 밖의 값은 뒤에 정렬해서, 값 없음은 '미기입'으로 맨 끝."""
    counts = {k: 0 for k in keys_known}
    missing = 0
    for v in values:
        if v is None:
            missing += 1
        else:
            counts[v] = counts.get(v, 0) + 1
    extra = sorted(k for k in counts if k not in keys_known)
    out = [(k, counts[k]) for k in list(keys_known) + extra]
    if missing:
        out.append(("미기입", missing))
    return out


def _is_table_sep(line: str) -> bool:
    s = line.strip()
    return s.startswith("|") and "-" in s and set(s) <= set("|-: ")


def count_failed(root: Path) -> int | None:
    """raw/_failed.md 표의 데이터 행 수 (머리행·구분선 제외). 파일이 없으면 None."""
    p = root / FAILED
    if not p.is_file():
        return None
    lines = read_text_exact(p).splitlines()
    n = 0
    for i, line in enumerate(lines):
        if not line.strip().startswith("|") or _is_table_sep(line):
            continue
        if i + 1 < len(lines) and _is_table_sep(lines[i + 1]):  # 머리행
            continue
        n += 1
    return n


def disclosure_table(posts: list[Post]) -> list[str]:
    if not posts:
        return ["없음"]
    return table(["게시일", "플랫폼/포맷", "인플루언서", "제품", "위키", "원본"],
                 [[cell(p.published), cell(p.platform_format), p.influencer_cell(), p.product_cell(),
                   p.wiki_cell(), p.source_link()] for p in posts])


def overview_lines(root: Path) -> list[str]:
    """wiki/overviews·wiki/company 목록. 질의·재생성은 index → wiki 순으로 찾으므로 여기서 찾게 한다."""
    lines = []
    for kind in ("overview", "company"):
        for pg in load_pages(root, kind):
            fm = pg.fm if isinstance(pg.fm, dict) else {}
            title = _text(fm.get("title") if kind == "overview" else fm.get("name")) or pg.name
            sources = fm.get("sources") if isinstance(fm.get("sources"), list) else []
            unit = "근거 게시물" if kind == "overview" else "근거 자료"
            updated = _text(fm.get("updated_at")) or EMPTY
            lines.append(f"- [[{pg.rel[:-3]}]] {title} ({unit} {len(sources)}건, 갱신 {updated})")
    return lines or ["없음"]


def render_index(root: Path, posts: list[Post], product_slugs: list[str], warnings: list[str]) -> str:
    out = [INDEX_HEADER, "", "# 게시물 인덱스", "", "## 요약", ""]
    out.append(f"- 총 게시물: {len(posts)}건")

    known_pf = [f"{p}/{f}" for p in PLATFORMS for f in FORMATS[p]]
    out.append(_count_line("플랫폼/포맷", _counts(known_pf, [p.platform_format for p in posts])))

    prod_counts = {s: 0 for s in product_slugs}
    no_product = 0
    for p in posts:
        if not p.products:
            no_product += 1
        for s in dict.fromkeys(p.products):
            prod_counts[s] = prod_counts.get(s, 0) + 1
    pairs = [(f"[[wiki/products/{s}]]", prod_counts[s]) for s in product_slugs]
    pairs += [(f"`{s}`(허브 없음)", prod_counts[s]) for s in sorted(prod_counts) if s not in product_slugs]
    if no_product:
        pairs.append(("제품 없음", no_product))
    out.append(_count_line("제품", pairs))

    out.append(_count_line("유형", _counts(CONTENT_TYPES, [p.content_type for p in posts])))
    influencers = {p.influencer or p.influencer_link for p in posts} - {None}
    out.append(f"- 인플루언서: {len(influencers)}명")
    out.append("")

    out += ["## 종합 페이지", ""]
    out += overview_lines(root)
    out.append("")

    out += ["## 게시물", ""]
    if posts:
        out += table(
            ["게시일", "플랫폼/포맷", "인플루언서", "제품", "유형", "요리/주제", "위키", "원본"],
            [[cell(p.published), cell(p.platform_format), p.influencer_cell(), p.product_cell(),
              cell(p.content_type), cell(no_tag(p.topic)), p.wiki_cell(), p.source_link()] for p in posts],
        )
    else:
        out.append(NO_POSTS)
    out.append("")

    out += ["## 협찬 표기 없는 게시물", "", "raw에서 협찬·광고 표기를 찾지 못한 게시물(`disclosure: false`). "
            "인스타 앱의 \"유료 광고\" 라벨은 raw에 남지 않아 따로 확인해야 한다.", ""]
    out += disclosure_table([p for p in posts if p.disclosure is False])
    out += ["", "### 확인 불가", "", "raw로는 표기 여부를 알 수 없는 게시물(`disclosure: null`).", ""]
    out += disclosure_table([p for p in posts if p.disclosure is None])
    out.append("")

    out += ["## 위키 미작성", "", "raw에 수집됐지만 `wiki/posts/{stem}.md`가 없는 게시물.", ""]
    written = {p.stem for p in posts} | {pg.name for pg in load_pages(root, "post")}
    pending = []
    for a in iter_raw_archives(root):
        if a.stem in written:
            continue
        if a.error:
            warnings.append(f"raw/{a.platform}/{a.stem}: {a.error}")
        m = a.meta or {}
        pf = _text(m.get("format"))
        pending.append((_text(m.get("published_at")), f"{a.platform}/{pf or EMPTY}", a.stem))
    pending = sort_posts(pending, date_of=lambda x: x[0], stem_of=lambda x: x[2])
    if pending:
        out += table(["게시일", "플랫폼/포맷", "stem"], [[cell(d), cell(pf), f"`{s}`"] for d, pf, s in pending])
    else:
        out.append("없음")
    out.append("")

    out += ["## 수집 실패", ""]
    failed = count_failed(root)
    if failed is None:
        out.append(f"- `{FAILED}` 기록: 0건 (파일 없음)")
    else:
        out.append(f"- `{FAILED}` 기록: {failed}건 (누적 기록, 다시 수집해 성공한 건도 남아 있음) [[{FAILED}]]")
    out.append("- Notion 수집 상태: index는 Notion을 읽지 않는다. `uv run python scripts/ingest.py --check --batch .queue/{blog,insta}.jsonl`로 확인 (값은 Notion `수집 상태`와 같은 기준)")
    return "\n".join(out) + "\n"


# ---------------------------------------------------------------- 허브 auto 구역

def _join_unique(values) -> str:
    vals = list(dict.fromkeys(v for v in values if v))
    try:
        vals.sort(key=int)
    except ValueError:
        vals.sort()
    return ", ".join(vals) or EMPTY


def render_influencer_block(slug: str, posts: list[Post]) -> str:
    mine = [p for p in posts if p.influencer == slug]
    if not mine:
        return NO_POSTS + "\n"
    out = [f"게시물 {len(mine)}건 · 캠페인 번호: {_join_unique(p.campaign_no for p in mine)}"
           f" · 경로: {_join_unique(p.route for p in mine)}", ""]
    out += table(
        ["게시일", "플랫폼/포맷", "제품", "유형", "캠페인", "경로", "위키"],
        [[cell(p.published), cell(p.platform_format), p.product_cell(), cell(p.content_type),
          cell(p.campaign_no), cell(p.route), p.wiki_cell()] for p in mine],
    )
    return "\n".join(out) + "\n"


def render_product_block(slug: str, posts: list[Post]) -> str:
    mine = [p for p in posts if slug in p.products]
    if not mine:
        return NO_POSTS + "\n"
    # 앞의 빈 줄: auto 마커(HTML 주석) 바로 다음 줄의 표는 Obsidian 편집 모드에서 렌더링되지 않는다.
    out = [""] + table(
        ["게시일", "플랫폼/포맷", "인플루언서", "유형", "요리/주제", "위키"],
        [[cell(p.published), cell(p.platform_format), p.influencer_cell(), cell(p.content_type),
          cell(no_tag(p.topic)), p.wiki_cell()] for p in mine],
    )
    recipes = [p for p in mine if p.dish]
    if recipes:
        out += ["", "### 레시피", ""]
        out += [f"- {no_tag(p.dish)} — {p.wiki_link}" for p in recipes]
    return "\n".join(out) + "\n"


RENDER_BLOCK = {"influencer": render_influencer_block, "product": render_product_block}


# ---------------------------------------------------------------- 전체

def render_all(root) -> tuple[dict[str, str], list[str]]:
    """디스크에 쓰지 않고 기대 내용을 만든다.

    반환: ({Vault 루트 기준 경로: 파일 전체 내용}, 경고 목록).
    경로는 index.md와, auto 마커가 정확히 1쌍이고 마커 문제가 없는 허브(wiki/influencers/*.md,
    wiki/products/*.md)다. 허브는 마커 사이만 바뀌고 나머지는 바이트 그대로다.
    """
    root = Path(root)
    warnings: list[str] = []
    posts = load_posts(root, warnings)
    files: dict[str, str] = {}

    for kind in HUB_KINDS:
        for page in load_pages(root, kind):
            blocks, problems = find_auto_blocks(page.text)
            if len(blocks) != 1 or problems:
                detail = "; ".join(problems) or f"마커 {len(blocks)}쌍"
                warnings.append(f"{page.rel}: auto 구역이 정확히 1쌍이 아니라 건너뜀 ({detail})")
                continue
            inner = RENDER_BLOCK[kind](page.name, posts)
            files[page.rel] = replace_auto_block(page.text, blocks[0], inner)

    product_slugs = [pg.name for pg in load_pages(root, "product")]
    files[INDEX] = render_index(root, posts, product_slugs, warnings)
    return dict(sorted(files.items())), warnings


def stale_files(root, files: dict[str, str]) -> list[str]:
    root = Path(root)
    out = []
    for rel, content in files.items():
        p = root / rel
        if not p.is_file() or read_text_exact(p) != content:
            out.append(rel)
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="index.md와 허브 auto 구역 재생성")
    ap.add_argument("--check", action="store_true", help="쓰지 않고 최신인지만 확인 (최신 아니면 종료 코드 1)")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent), help="Vault 루트 (기본: 레포 루트)")
    args = ap.parse_args(argv)
    root = Path(args.root)

    files, warnings = render_all(root)
    for w in warnings:
        print(f"warn: {w}", file=sys.stderr)
    stale = stale_files(root, files)

    if args.check:
        for rel in stale:
            print(f"최신 아님: {rel}")
        if stale:
            print("uv run python scripts/build_index.py 로 갱신할 것")
            return 1
        print("최신")
        return 0

    for rel in stale:
        write_text_exact(root / rel, files[rel])
        print(f"갱신: {rel}")
    if not stale:
        print("변경 없음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
