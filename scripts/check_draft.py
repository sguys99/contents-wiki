"""create-content 초안 폴더 점검 (create-content 스킬 6절 자체 점검의 기계 검사 부분).

사용법:
    uv run python scripts/check_draft.py outputs/{폴더} [outputs/{폴더} ...] [--strict] [--root DIR] [--terms FILE]

검사 (출력 형식과 종료 코드는 lint_wiki.py와 같다):
- D0  폴더 구성: draft.md·sources.md가 있다. draft.md frontmatter `type: draft`, `output` 허용값, `products`가 제품 허브.
- L29 인용 대조: `"원문" (위치, [[wiki/posts/{stem}]])`과 `원문`/`카피`·`위치`·`게시물` 열 표를 그 게시물 raw와
      글자 그대로 대조한다. lint_wiki.check_hub_quotes를 그대로 쓴다 (.md 파일).
- L4·L5·L24 링크: wikilink 대상이 있는지, 전체 경로인지. lint_wiki.check_body_links를 그대로 쓴다 (.md 파일).
- D1  금지 표현 (오류), D2 주의 표현 (경고): 목록은 --terms 파일 하나(기본: 스킬 references/banned-terms.md).
      sources.md를 뺀 .md·.txt 전체를 본다. 코드 블록과 인용도 본다(게시용 문구에 그대로 나가므로).
- D3  훅·카피 모음 `## 쓰지 않을 표현` 표의 원문 문장이 들어 있으면 오류 (같은 대상).
- D4  draft.md가 인용한 게시물이 sources.md에 없으면 오류.

raw/·wiki/·references/는 읽기만 한다.
"""

import argparse
import re
import sys
import unicodedata
from pathlib import Path

from lint_wiki import (
    ERROR,
    WARN,
    Linter,
    _POST_LINK_RE,
    check_body_links,
    check_hub_quotes,
    code_free_lines,
    sort_findings,
    table_cells,
    unescape_md,
)
from wiki_common import load_page, load_pages

DEFAULT_TERMS = ".claude/skills/create-content/references/banned-terms.md"
HOOKS_PAGE = "wiki/overviews/hooks-and-copy.md"
AVOID_SECTION = "쓰지 않을 표현"
OUTPUTS = ("blog", "carousel", "caption", "reel", "detail", "ad")  # create-content 설계 문서 2절
REQUIRED = ("draft.md", "sources.md")
SOURCES = "sources.md"
_TERM_RE = re.compile(r"^\s*-\s+`([^`]+)`")


def _norm(s: str) -> str:
    return unicodedata.normalize("NFC", s).replace(" ", " ").casefold()


def load_terms(path: Path) -> dict[str, list[tuple[str, str]]]:
    """{"금지": [(표현, 줄)], "주의": [...]}. `## 금지…`·`## 주의…` 절의 `` - `표현` `` 줄만 읽는다."""
    out: dict[str, list[tuple[str, str]]] = {"금지": [], "주의": []}
    section = None
    for line in path.read_text(encoding="utf-8").split("\n"):
        if line.startswith("## "):
            title = line[3:].strip()
            section = next((k for k in out if title.startswith(k)), None)
            continue
        if section and (m := _TERM_RE.match(line)):
            out[section].append((m.group(1), line.strip().removeprefix("- ")))
    return out


def avoid_quotes(root: Path) -> list[tuple[str, str]]:
    """훅·카피 모음 `## 쓰지 않을 표현` 표의 (원문, 게시물 칸). 페이지가 없으면 []."""
    p = root / HOOKS_PAGE
    if not p.is_file():
        return []
    out, inside = [], False
    for line in p.read_text(encoding="utf-8").split("\n"):
        if line.startswith("## "):
            inside = line[3:].strip() == AVOID_SECTION
            continue
        if not inside or not line.lstrip().startswith("|"):
            continue
        cells = table_cells(line)
        m = re.match(r'^"(.+)"$', cells[0]) if cells else None
        if m:
            out.append((unescape_md(m.group(1)), cells[2] if len(cells) > 2 else ""))
    return out


def text_files(folder: Path) -> list[Path]:
    return sorted(p for p in folder.iterdir() if p.is_file() and p.suffix in (".md", ".txt"))


def check_folder(lt: Linter, folder: Path, terms: dict, avoid: list, posts: dict):
    root = lt.root
    rel_dir = folder.relative_to(root).as_posix()
    for name in REQUIRED:
        if not (folder / name).is_file():
            lt.err("D0", f"{rel_dir}/{name}", "파일이 없다 (create-content 스킬 5절 폴더 구성)")

    product_dir = root / "wiki/products"
    draft_stems: set[str] = set()
    for path in text_files(folder):
        rel = path.relative_to(root).as_posix()
        text = path.read_text(encoding="utf-8")

        if path.suffix == ".md":
            page = load_page(root, path, "draft")
            if page.error and path.name == "draft.md":
                lt.err("D0", rel, f"frontmatter: {page.error}")
            if path.name == "draft.md" and isinstance(page.fm, dict):
                fm = page.fm
                if fm.get("type") != "draft":
                    lt.err("D0", rel, "frontmatter `type: draft`가 아니다")
                if fm.get("output") not in OUTPUTS:
                    lt.err("D0", rel, f"frontmatter `output` {fm.get('output')!r}: 허용값 {', '.join(OUTPUTS)}")
                prods = fm.get("products")
                if not isinstance(prods, list) or not prods:
                    lt.err("D0", rel, "frontmatter `products`는 제품 slug 목록이다(주제 글이면 관련 제품)")
                else:
                    for s in prods:
                        if not (product_dir / f"{s}.md").is_file():
                            lt.err("D0", rel, f"products `{s}`: 제품 허브 wiki/products/{s}.md가 없다")
            check_body_links(lt, page, code_free_lines(page.body))
            check_hub_quotes(lt, page, posts)
            if path.name == "draft.md":
                draft_stems = {m.group(1).strip() for m in _POST_LINK_RE.finditer(page.body)}

        if path.name == SOURCES:
            continue
        low = _norm(text)
        for level, rule, key in ((ERROR, "D1", "금지"), (WARN, "D2", "주의")):
            for term, why in terms[key]:
                n = low.count(_norm(term))
                if n:
                    lt.add(level, rule, rel, f"{key} 표현 `{term}` {n}곳: {why.split('—', 1)[-1].strip()}")
        squashed = re.sub(r"\s+", "", low)
        for quote, post in avoid:
            if re.sub(r"\s+", "", _norm(quote)) in squashed:
                lt.err("D3", rel, f'"{quote[:30]}": 훅·카피 모음 `## {AVOID_SECTION}`에 있는 문장이다 ({post})')

    src = folder / SOURCES
    if draft_stems and src.is_file():
        listed = {m.group(1).strip() for m in _POST_LINK_RE.finditer(src.read_text(encoding="utf-8"))}
        for stem in sorted(draft_stems - listed):
            lt.err("D4", f"{rel_dir}/{SOURCES}", f"draft.md가 인용한 게시물 [[wiki/posts/{stem}]]이 없다")


def check(root, folders, terms_path=None):
    root = Path(root).resolve()
    lt = Linter(root)
    terms_file = Path(terms_path) if terms_path else root / DEFAULT_TERMS
    if not terms_file.is_file():
        lt.err("D1", str(terms_file), "표현 목록 파일이 없다")
        terms = {"금지": [], "주의": []}
    else:
        terms = load_terms(terms_file)
    avoid = avoid_quotes(root)
    posts = {p.name: p for p in load_pages(root, "post")}
    for f in folders:
        folder = Path(f)
        folder = (folder if folder.is_absolute() else Path.cwd() / folder).resolve()
        if not folder.is_dir():
            lt.err("D0", str(f), "폴더가 없다")
            continue
        try:
            folder.relative_to(root)
        except ValueError:
            lt.err("D0", str(f), f"Vault 루트({root}) 안의 폴더가 아니다")
            continue
        check_folder(lt, folder, terms, avoid, posts)
    return sort_findings(lt.findings)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="create-content 초안 폴더 점검")
    ap.add_argument("folders", nargs="+", help="초안 폴더 (outputs/{YYYYMMDD}-{output}-{slug})")
    ap.add_argument("--strict", action="store_true", help="경고도 실패로 친다 (종료 코드 1)")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent), help="Vault 루트 (기본: 레포 루트)")
    ap.add_argument("--terms", default=None, help=f"표현 목록 파일 (기본: {DEFAULT_TERMS})")
    args = ap.parse_args(argv)

    findings = check(args.root, args.folders, args.terms)
    for f in findings:
        print(f)
    n_err = sum(f.level == ERROR for f in findings)
    n_warn = sum(f.level == WARN for f in findings)
    print(f"오류 {n_err} · 경고 {n_warn}")
    return 1 if n_err or (args.strict and n_warn) else 0


if __name__ == "__main__":
    sys.exit(main())
