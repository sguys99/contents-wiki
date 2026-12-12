import json
import shutil
from pathlib import Path

import pytest

import build_index
import lint_wiki
import new_post
from lint_wiki import ERROR, WARN, Finding, lint

STEM = "20251027-blog-spspxm123-224054896987"
REEL = "20260306-insta-seryun4fun-DVjAB4bkXI8"
SINGLE = "20260110-insta-spsp.cook-DSingleImg1"

CLAUDE_MD = """# CLAUDE.md

## 분류 체계 (`content_type`, 게시물당 1개)

| 값 | 의미 |
|---|---|
| `recipe` | 레시피 |
| `review` | 후기 |
| `promo` | 홍보 |
| `lifestyle` | 일상 |
| `gift` | 선물 |
| `info` | 정보 |

- 보조 분류는 `tags`.

## 제품 slug 목록

상세는 `wiki/products/{slug}.md`.

- `trofico-4drops`: Trofico (4Drops) / 4DROPS
- `vassilakis-eg200`: Vassilakis / EG200

## 다음 절
"""

PRODUCTS = {
    "trofico-4drops": {
        "type": "product", "slug": "trofico-4drops", "brand": '"Trofico (4Drops)"', "name": '"4DROPS"',
        "category": "엑스트라버진 올리브오일", "sizes": '["100ml", "500ml"]', "prices": "{100ml: 24500, 500ml: 87500}",
        "aliases": "[트로피코, 4Drops, 4DROPS]", "notion_tag": "트로피코",
    },
    "vassilakis-eg200": {
        "type": "product", "slug": "vassilakis-eg200", "brand": '"Vassilakis"', "name": '"EG200"',
        "category": "엑스트라버진 올리브오일", "sizes": '["500ml"]', "prices": "{500ml: null}",
        "aliases": "[EG200, 얼리하베스트]", "notion_tag": "EG200",
    },
}


CONTENT_MD = """공복 올레샷

![image 001](images/001.jpg)

첫 줄 "따옴표" 문장이에요
둘째 줄은 *별표* | 파이프

풀향이 확 올라와요

> 인용 컴포넌트

#공복올레샷 #4DROPS
"""


def post_fm(stem=STEM, **kw):
    platform = stem.split("-")[1]
    handle = stem.split("-")[2] if platform == "blog" else "spspxm123"
    fm = {
        "type": "post",
        "title": '"공복 올레샷"',
        "short_title": '"4DROPS 공복 한 스푼"',
        "stem": stem,
        "platform": platform,
        "format": "blog-post" if platform == "blog" else "reel",
        "url": f"https://example.com/{stem}",
        "published_at": f"{stem[:4]}-{stem[4:6]}-{stem[6:8]}",
        "date_source": "published",
        "collected_at": "2026-12-09",
        "influencer": f'"[[wiki/influencers/{handle}]]"',
        "products": "[trofico-4drops]",
        "content_type": "review",
        "tags": "[올레샷, 공복]",
        "dish": "null",
        "campaign_no": "1",
        "route": "네이버 카페",
        "sponsored_qty": "2",
        "notion_url": "https://app.notion.com/p/0123",
        "disclosure": "true",
        "metrics": "{likes: 18, comments: 11, views: null}",
        "raw": f"raw/{platform}/{stem}/",
    }
    for k, v in kw.items():
        if v is ...:
            fm.pop(k, None)
        else:
            fm[k] = v
    return fm


def post_body(stem=STEM, images=3):
    platform = stem.split("-")[1]
    raw = f"raw/{platform}/{stem}"
    embeds = "\n".join(f"![[{raw}/images/{i:03d}.jpg]]" for i in range(1, images + 1))
    return f"""## 요약
블로거가 4DROPS를 공복에 한 스푼 먹는 방법을 소개한 글이다.

## 제품 언급과 셀링포인트
[[wiki/products/trofico-4drops]] (100ml)

**향이 진하다**
> "풀향이 확 올라와요" (본문 3문단)

## 구성 분석
- 훅: 제목과 첫 문단
  > "공복 올레샷" (본문 1문단)
- 흐름:

| 문단·이미지 | 내용 |
|---|---|
| 1~2문단, 이미지 001 | 소개 |

- CTA: 없음
- 길이·분량: 12문단, 이미지 3장

## 재활용 포인트
| 유형 | 소재 | 위치 | 활용 아이디어 |
|---|---|---|---|
| 이미지 | 병 클로즈업, 자연광 | [[{raw}/images/001.jpg\\|이미지 001]] | 상세페이지 사용 장면 |
| 카피 | "풀향이 확 올라와요" | 본문 3문단 | 광고 소재 헤드라인 |
| 구성 | 완성 컷으로 시작 | 흐름 표 1~2문단 | 자사 블로그 글 구조 |

## 대표 이미지
{embeds}

## 해시태그
#공복올레샷 #4DROPS
"""


def render(fm: dict, body: str) -> str:
    return "---\n" + "\n".join(f"{k}: {v}" for k, v in fm.items()) + "\n---\n\n" + body


def put(root: Path, rel: str, text: str) -> Path:
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")
    return p


def hub(kind, fm: dict, before="## 소개\n손으로 쓴 서술\n\n", tail="\n[^1]: 각주\n"):
    head = "게시물" if kind == "influencer" else "게시물과 레시피"
    return render(fm, f"{before}## {head}\n<!-- auto:start -->\n_(build_index.py가 생성)_\n<!-- auto:end -->\n{tail}")


def put_post(root, stem=STEM, body=None, **kw):
    return put(root, f"wiki/posts/{stem}.md", render(post_fm(stem, **kw), post_body(stem) if body is None else body))


def put_raw(root, stem=STEM, notion=True, images=3, **meta_kw):
    platform = stem.split("-")[1]
    d = root / "raw" / platform / stem
    (d / "images").mkdir(parents=True, exist_ok=True)
    # post_fm()의 기계적 값과 일치하는 meta.json (L26)
    meta = {"stem": stem, "platform": platform, "format": "blog-post" if platform == "blog" else "reel",
            "url": f"https://example.com/{stem}", "title": "공복 올레샷",
            "published_at": f"{stem[:4]}-{stem[4:6]}-{stem[6:8]}", "date_source": "published",
            "collected_at": "2026-12-09T10:00:00+09:00",
            "metrics": {"likes": 18, "comments": 11, "views": None}}
    if notion:
        meta["notion"] = {"name": "이혜민", "notion_url": "https://app.notion.com/p/0123",
                          "campaign_no": 1, "route": "네이버 카페", "sponsored_qty": 2,
                          "product_tags": ["트로피코"], "product_slugs": ["trofico-4drops"]}
    meta.update(meta_kw)
    (d / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    if platform == "blog":
        (d / "content.md").write_text(CONTENT_MD, encoding="utf-8")
    for i in range(1, images + 1):
        (d / "images" / f"{i:03d}.jpg").write_bytes(b"jpg")
    return d


def put_influencer(root, slug="spspxm123", handles="{blog: spspxm123, insta: null}", **kw):
    fm = {"type": "influencer", "slug": slug, "display_name": '"이혜민"', "handles": handles}
    fm.update(kw)
    return put(root, f"wiki/influencers/{slug}.md", hub("influencer", fm))


def put_product(root, name, **kw):
    fm = dict(PRODUCTS[name])
    for k, v in kw.items():
        if v is ...:
            fm.pop(k)
        else:
            fm[k] = v
    before = "## 제품 정보\n- 정가 ([[references/brand.pdf#page=2]], [[references/img/a b.jpg|사진]])\n\n"
    return put(root, f"wiki/products/{name}.md", hub("product", fm, before=before))


def put_company(root, **kw):
    fm = {"type": "company", "slug": "vanaplace", "name": '"VANAPLACE (바나플레이스)"', "updated_at": "2026-12-09",
          "sources": '["references/brand.pdf"]'}
    fm.update(kw)
    return put(root, "wiki/company/vanaplace.md",
               render(fm, "## 회사 개요\n- 소개 ([[references/brand.pdf#page=1]]), [[wiki/products/trofico-4drops]]\n"))


def rebuild(root):
    files, _ = build_index.render_all(root)
    for rel in build_index.stale_files(root, files):
        (root / rel).write_bytes(files[rel].encode("utf-8"))


@pytest.fixture
def root(tmp_path):
    put(tmp_path, "CLAUDE.md", CLAUDE_MD)
    put(tmp_path, "references/brand.pdf", "pdf")
    put(tmp_path, "references/img/a b.jpg", "jpg")
    for slug in PRODUCTS:
        put_product(tmp_path, slug)
    put_company(tmp_path)
    put_influencer(tmp_path)
    put_raw(tmp_path)
    put_post(tmp_path)
    rebuild(tmp_path)
    return tmp_path


def found(findings, rule, level=ERROR, path=None, text=None):
    return [f for f in findings if f.rule == rule and f.level == level
            and (path is None or f.path == path) and (text is None or text in f.message)]


def assert_found(findings, rule, level=ERROR, path=None, text=None):
    hits = found(findings, rule, level, path, text)
    assert hits, f"{level} {rule} {text!r} 없음. 실제:\n" + "\n".join(map(str, findings))
    return hits


def lint_after(root):
    """auto 구역을 다시 만든 뒤 lint (L19 소음 없이 대상 규칙만 보기 위해)."""
    rebuild(root)
    return lint(root)


POST = f"wiki/posts/{STEM}.md"


# ---------------------------------------------------------------- 기준선

def test_clean_root_has_no_findings(root):
    assert lint(root) == []


def test_finding_str_and_sort():
    fs = lint_wiki.sort_findings([
        Finding(ERROR, "L16a", "b.md", "x"), Finding(WARN, "L2", "b.md", "y"),
        Finding(ERROR, "L10", "b.md", "z"), Finding(ERROR, "L16", "b.md", "w"), Finding(ERROR, "L30", "a.md", "v"),
    ])
    assert [f.rule for f in fs] == ["L30", "L2", "L10", "L16", "L16a"]
    assert str(fs[1]) == "WARN L2 b.md: y"


# ---------------------------------------------------------------- L1

def test_l1_unknown_locations(root):
    put(root, "wiki/stray.md", "---\ntype: post\n---\n")
    put(root, "wiki/posts/sub/x.md", "x")
    put(root, "wiki/misc/y.md", "y")
    put(root, "wiki/products/photo.jpg", "jpg")
    put(root, "wiki/.obsidian-ish/z.md", "z")  # 숨김 폴더는 무시
    fs = lint(root)
    for rel in ("wiki/stray.md", "wiki/posts/sub/x.md", "wiki/misc/y.md"):
        assert_found(fs, "L1", path=rel, text="알 수 없는 위치")
    assert_found(fs, "L1", path="wiki/products/photo.jpg", text=".md 페이지만")
    assert not [f for f in fs if "obsidian-ish" in f.path]


def test_l1_frontmatter_missing_or_broken(root):
    put(root, "wiki/overviews/a.md", "본문만\n")
    put(root, "wiki/overviews/b.md", "---\ntitle: [깨짐\n---\n")
    fs = lint(root)
    assert_found(fs, "L1", path="wiki/overviews/a.md", text="frontmatter 없음")
    assert_found(fs, "L1", path="wiki/overviews/b.md", text="YAML 파싱 실패")


def test_l1_type_value_and_folder(root):
    put(root, "wiki/overviews/a.md", "---\ntype: recipe\n---\n")
    put(root, "wiki/overviews/b.md", "---\ntype: post\n---\n")
    fs = lint(root)
    assert_found(fs, "L1", path="wiki/overviews/a.md", text="중 하나가 아니다")
    assert_found(fs, "L1", path="wiki/overviews/b.md", text="wiki/overviews/에 있다")
    assert not found(fs, "L2", path="wiki/overviews/b.md")  # type이 틀리면 키 검사는 건너뜀


# ---------------------------------------------------------------- L2, L3

def test_l2_missing_and_unknown_keys(root):
    put_post(root, dish=..., extra_key="1")
    fs = lint(root)
    assert_found(fs, "L2", path=POST, text="키 없음: dish")
    assert_found(fs, "L2", path=POST, text="정의되지 않은 키: extra_key")


def test_l3_required_null(root):
    put_post(root, metrics="null", products="null")
    fs = lint(root)
    assert_found(fs, "L3", path=POST, text="`metrics` 값이 null")
    assert_found(fs, "L3", path=POST, text="제품이 없으면 []")


def test_l3_types_and_formats(root):
    put_post(root, published_at="2025-10-7", collected_at='"2026-02-30"', campaign_no="true", sponsored_qty="0",
             disclosure="1", tags='["#올레샷", "공복 루틴"]', url="example.com", platform="naver",
             metrics="{likes: 1, comments: 2}")
    fs = lint(root)
    for text in ("`published_at`: 날짜 형식", "`collected_at`: 없는 날짜", "`campaign_no`: 양의 정수",
                 "`sponsored_qty`: 양의 정수", "`disclosure`: true / false", "`tags`: 항목 '#올레샷'",
                 "`url`: http(s)", "`platform`: 허용값", "`metrics`: 하위 키 없음: views"):
        assert_found(fs, "L3", path=POST, text=text)


def test_l1_impossible_unquoted_date_is_parse_error(root):
    put_post(root, published_at="2025-02-30")
    fs = lint(root)
    assert_found(fs, "L1", path=POST, text="day is out of range")
    assert not found(fs, "L19", level=WARN)  # build_index의 '인덱스에서 뺌' 경고는 L1과 중복이라 숨김


def test_l3_dates_quoted_or_unquoted_ok(root):
    put_post(root, published_at='"2025-10-27"')
    assert lint_after(root) == []


def test_l3_bool_is_not_int_and_metrics_bool(root):
    put_post(root, metrics="{likes: true, comments: 1, views: null}")
    assert_found(lint(root), "L3", path=POST, text="likes: 0 이상 정수")


def test_l3_blank_value_warns(root):
    put_post(root, route="", title="~")
    fs = lint_after(root)
    hits = assert_found(fs, "L3", level=WARN, path=POST, text="`null`로 쓴다")
    assert "title" in hits[0].message and "route" in hits[0].message
    assert not found(fs, "L3", path=POST)


def test_l3_tags_with_space_and_dup_products(root):
    put_post(root, tags="[올레샷, 올레샷]", products="[trofico-4drops, trofico-4drops]")
    fs = lint(root)
    assert_found(fs, "L3", path=POST, text="`tags`: 중복 항목")
    assert_found(fs, "L3", path=POST, text="`products`: 중복 항목")


# ---------------------------------------------------------------- L4, L5, L24 (본문 링크)

def add_to_body(root, extra, stem=STEM, **kw):
    put_post(root, stem, body=post_body(stem) + extra, **kw)


def test_l4_missing_wiki_target(root):
    add_to_body(root, "\n[[wiki/posts/nope]] [[wiki/products/trofico-4drops|별칭]] [[wiki/products/trofico-4drops#제품 정보]]\n")
    fs = lint_after(root)
    assert_found(fs, "L4", path=POST, text="wiki/posts/nope.md")
    assert len(found(fs, "L4")) == 1


def test_l5_missing_raw_and_dir_target(root):
    add_to_body(root, f"\n![[raw/blog/{STEM}/images/999.jpg]]\n[[raw/blog/{STEM}/images]]\n")
    fs = lint_after(root)
    assert_found(fs, "L5", path=POST, text="999.jpg]]: 파일이 없다")
    assert_found(fs, "L5", path=POST, text="폴더가 아니라 파일")


def test_l5_clips_folder_absent_downgrades_to_warning(root):
    # 장면 클립은 gitignore 파생본: clips/ 폴더가 없으면 경고, 폴더가 있는데 파일이 없으면 오류
    add_to_body(root, f"\n[[raw/blog/{STEM}/video-01/clips/scene-02.mp4|클립 2]]\n")
    fs = lint_after(root)
    assert not found(fs, "L5", level=ERROR)
    assert_found(fs, "L5", level=WARN, path=POST, text="clips/ 폴더가 없어 장면 클립 링크 1개")
    (root / f"raw/blog/{STEM}/video-01/clips").mkdir(parents=True)
    fs = lint_after(root)
    assert_found(fs, "L5", level=ERROR, path=POST, text="scene-02.mp4|클립 2]]: 파일이 없다")


def test_l5_references_page_anchor_and_alias_stripped(root):
    put(root, "wiki/products/trofico-4drops.md",
        (root / "wiki/products/trofico-4drops.md").read_text(encoding="utf-8")
        .replace("## 제품 정보\n", "## 제품 정보\n- [[references/nope.pdf#page=3]]\n"))
    fs = lint(root)
    hits = assert_found(fs, "L5", path="wiki/products/trofico-4drops.md")
    assert len(hits) == 1 and "nope.pdf" in hits[0].message  # brand.pdf#page=2, a b.jpg|사진은 통과


def test_l5_l21_references_absent_downgrades_to_warning(root):
    for p in sorted((root / "references").rglob("*"), reverse=True):
        p.unlink() if p.is_file() else p.rmdir()
    (root / "references").rmdir()
    fs = lint(root)
    assert not [f for f in fs if f.level == ERROR]
    hits = assert_found(fs, "L5", level=WARN, path="wiki/products/trofico-4drops.md", text="references/ 폴더가 없어")
    assert len(hits) == 1 and "링크 2개" in hits[0].message  # 페이지당 한 줄로 묶음
    assert_found(fs, "L21", level=WARN, path="wiki/company/vanaplace.md", text="`sources` 1개")


def test_links_in_code_are_ignored(root):
    add_to_body(root, "\n```\n[[wiki/posts/nope]]\n![[raw/none.jpg]]\n```\n\n인라인 `[[wiki/posts/nope]]` 예시\n"
                      "\n~~~md\n[[posts/short]]\n~~~\n")
    assert lint_after(root) == []


def test_l24_short_paths_and_extension(root):
    add_to_body(root, "\n[[wiki/products/trofico-4drops.md]] [[trofico-4drops]] [[posts/x]] [[#요약]] "
                      "[참고](raw/blog/x.jpg) [원본](https://example.com)\n")
    fs = lint_after(root)
    assert_found(fs, "L24", path=POST, text="확장자 .md")
    assert_found(fs, "L24", path=POST, text="[[trofico-4drops]]: Vault 루트 기준")
    assert_found(fs, "L24", path=POST, text="[[posts/x]]: Vault 루트 기준")
    assert_found(fs, "L24", path=POST, text="헤딩 링크")
    assert_found(fs, "L24", path=POST, text="Markdown 링크 [참고](raw/blog/x.jpg)")
    assert not found(fs, "L24", path=POST, text="example.com")
    assert not found(fs, "L4")  # 확장자가 붙어도 파일은 있으니 L4는 아님


@pytest.mark.parametrize("link,level,text", [
    ("[[wiki/products/trofico-4drops\\|4DROPS]]", None, None),
    ("[[wiki/products/trofico-4drops]]", WARN, "별칭이 없다"),
    ("[[wiki/products/trofico-4drops\\|]]", WARN, "별칭이 없다"),
    ("[[wiki/products/trofico-4drops|4DROPS]]", ERROR, "칸을 가른다"),
    ("`[[wiki/products/trofico-4drops]]`", None, None),
])
def test_l24_alias_in_table(root, link, level, text):
    body = post_body().replace("| 구성 | 완성 컷으로 시작 |", f"| 구성 | {link} 완성 컷으로 시작 |")
    put_post(root, body=body)
    fs = lint_after(root)
    if level is None:
        assert fs == []  # `\|` 앞 백슬래시는 떼고 경로 확인
    else:
        assert len(assert_found(fs, "L24", level=level, path=POST, text=text)) == 1
        assert not found(fs, "L4")


def test_l24_no_alias_outside_table_is_fine(root):
    add_to_body(root, "\n[[wiki/products/trofico-4drops]] 표 밖 링크\n")
    assert lint_after(root) == []


# ---------------------------------------------------------------- L6 ~ L10

def test_l6_stem_filename_and_regex(root):
    put(root, f"wiki/posts/{STEM}.md", render(post_fm(stem="20251027-blog-other-1"), post_body()))
    put(root, "wiki/posts/bad-stem.md", render(post_fm(stem="bad-stem", raw="raw/blog/bad-stem/"), post_body()))
    fs = lint(root)
    assert_found(fs, "L6", path=POST, text="파일명")
    assert_found(fs, "L6", path="wiki/posts/bad-stem.md", text="정규식")


def test_l7_content_type(root):
    put_post(root, content_type="tutorial")
    assert_found(lint(root), "L7", path=POST, text="tutorial")


def test_l8_product_hub(root):
    put_post(root, products="[trofico-4drops, castelli-iotti-dark]")
    assert_found(lint(root), "L8", path=POST, text="castelli-iotti-dark.md가 없다")


def test_l9_raw_dir_and_meta(root):
    (root / "raw/blog" / STEM / "meta.json").unlink()
    fs = lint(root)
    assert_found(fs, "L9", path=POST, text="meta.json이 없다")
    put_post(root, stem="20251028-blog-spspxm123-1")
    fs = lint(root)
    assert_found(fs, "L9", path="wiki/posts/20251028-blog-spspxm123-1.md", text="폴더가 없다")


def test_l10_influencer_link(root):
    put_post(root, influencer="[[wiki/influencers/spspxm123]]")  # 따옴표 없음 → 중첩 리스트
    assert_found(lint(root), "L10", path=POST, text="큰따옴표")
    put_post(root, influencer='"[[wiki/influencers/nobody]]"')
    assert_found(lint(root), "L10", path=POST, text="nobody.md가 없다")
    put_post(root, influencer='"[[wiki/influencers/spspxm123|별칭]]"')
    assert_found(lint(root), "L10", path=POST, text="형식이 아니다")


# ---------------------------------------------------------------- L30 short_title

def test_l30_short_title_required(root):
    put_post(root, short_title=...)
    assert_found(lint_after(root), "L2", path=POST, text="키 없음: short_title")
    put_post(root, short_title="null")
    assert_found(lint_after(root), "L3", path=POST, text="`short_title` 값이 null")
    put_post(root, short_title='""')
    assert_found(lint_after(root), "L3", path=POST, text="`short_title`: 빈 문자열")


@pytest.mark.parametrize("value,level,text", [
    ('"' + "가" * 25 + '"', ERROR, "25자"),
    ('"공복 올레샷!"', ERROR, "쓰지 않는 문자: !"),
    ("'공복 \"올레샷\"'", ERROR, "쓰지 않는 문자"),
    ('"공복 올레샷 🫒"', ERROR, "이모지"),
    ('"올레샷 ✨"', ERROR, "이모지"),
    ('" 공복 올레샷"', ERROR, "앞뒤 공백"),
    ('"spspxm123 올레샷"', WARN, "계정명"),
    ('"2025-10-27 올레샷"', WARN, "날짜"),
])
def test_l30_short_title_form(root, value, level, text):
    put_post(root, short_title=value)
    fs = lint_after(root)
    assert_found(fs, "L30", level=level, path=POST, text=text)


def test_l30_counts_characters_not_bytes(root):
    put_post(root, short_title='"' + "가" * 24 + '"')  # UTF-8로 72바이트, 24자
    assert lint_after(root) == []
    put_post(root, short_title='"EG200·MG200 비교 후기"')  # 가운뎃점·영문·숫자는 허용
    assert lint_after(root) == []


# ---------------------------------------------------------------- L11 (C1 ~ C8)

def c_hits(root, cid):
    return found(lint(root), "L11", path=POST, text=f"{cid}:")


def test_c1_recipe_needs_dish_and_others_null(root):
    put_post(root, content_type="recipe")
    assert c_hits(root, "C1")
    put_post(root, content_type="review", dish='"샐러드"')
    assert c_hits(root, "C1")
    recipe = "\n## 레시피\n| 재료 | 분량 | 비고 |\n|---|---|---|\n| 참외 | 원문에 없음 | |\n\n1. 썬다.\n"
    put_post(root, content_type="review", body=post_body() + recipe)  # 레시피 섹션이 있으면 dish 필수
    assert c_hits(root, "C1")
    put_post(root, content_type="review", dish='"참외샐러드"', body=post_body() + recipe)
    assert lint_after(root) == []
    put_post(root, content_type="review", body=post_body() + "\n## 먹는 법\n- **올레샷**: 한 스푼 (본문 1문단)\n")
    assert lint_after(root) == []  # 먹는 법만 있으면 dish: null
    put_post(root, content_type="recipe", dish='"샐러드"',
             body=post_body() + "\n## 레시피\n| 재료 | 분량 | 비고 |\n|---|---|---|\n| 토마토 | 2개 | |\n\n1. 썬다.\n")
    assert lint_after(root) == []


def test_c2_blog_format(root):
    put_post(root, format="reel")
    assert c_hits(root, "C2")


def test_c3_insta_format(root):
    put_raw(root, REEL, notion=False)
    put_post(root, REEL, format="blog-post", products="[trofico-4drops]")
    fs = lint(root)
    assert found(fs, "L11", path=f"wiki/posts/{REEL}.md", text="C3:")


def test_c4_collected_dates(root):
    put_post(root, date_source="collected")
    assert c_hits(root, "C4")


def test_c5_stem_date(root):
    put_post(root, published_at="2025-10-28")
    assert c_hits(root, "C5")


def test_c6_platform_and_raw(root):
    put_post(root, raw=f"raw/blog/{STEM}")
    assert c_hits(root, "C6")
    put_post(root, platform="insta", format="reel")
    assert c_hits(root, "C6")


def test_c7_hub_handle(root):
    put_influencer(root, handles="{blog: other, insta: spspxm123}", slug="spspxm123")
    hits = c_hits(root, "C7")
    assert hits and "handles.blog" in hits[0].message


def test_c8_notion_null(root):
    put_post(root, notion_url="null")
    hits = c_hits(root, "C8")
    assert hits and "campaign_no" in hits[0].message
    put_post(root, notion_url="null", campaign_no="null", route="null", sponsored_qty="null")
    assert not c_hits(root, "C8")


# ---------------------------------------------------------------- L12

def test_l12_products_vs_notion_tags(root):
    put_post(root, products="[vassilakis-eg200]")
    fs = lint_after(root)
    assert_found(fs, "L12", level=WARN, path=POST, text="Notion 협찬 제품 태그")
    assert not [f for f in fs if f.level == ERROR]


def test_l12_skipped_without_notion(root):
    put_raw(root, notion=False)
    put_post(root, products="[vassilakis-eg200]")
    assert not found(lint_after(root), "L12", level=WARN)


# ---------------------------------------------------------------- L13 ~ L17 허브

INF = "wiki/influencers/spspxm123.md"
PROD = "wiki/products/trofico-4drops.md"


def test_l13_influencer_slug(root):
    put_influencer(root, slug="spspxm123", handles="{blog: other, insta: null}")
    fs = lint(root)
    assert_found(fs, "L13", path=INF, text="handles.blog·handles.insta")
    put(root, INF, (root / INF).read_text(encoding="utf-8").replace("slug: spspxm123", "slug: other"))
    assert_found(lint(root), "L13", path=INF, text="파일명")


def test_l14_handles(root):
    put_influencer(root, handles="{blog: spspxm123}")
    assert_found(lint(root), "L14", path=INF, text="insta 키가 없다")
    put_influencer(root, handles="{blog: null, insta: null}")
    assert_found(lint(root), "L14", path=INF, text="모두 null")


def test_l15_product_slug(root):
    put_product(root, "trofico-4drops", slug="trofico")
    fs = lint(root)
    assert_found(fs, "L15", path=PROD, text="파일명")
    assert_found(fs, "L15", path=PROD, text="제품 slug 목록에 없다")


def test_l16_category_and_prices(root):
    put_product(root, "trofico-4drops", category="올리브오일", prices="{100ml: 24500}")
    fs = lint(root)
    assert_found(fs, "L16", path=PROD, text="`category`")
    assert_found(fs, "L16", path=PROD, text="`prices` 키 집합")


def test_l16a_alias_overlap_between_products(root):
    put_product(root, "vassilakis-eg200", aliases="[EG200, '4 DROPS']")
    fs = lint(root)
    assert_found(fs, "L16a", path=PROD, text="vassilakis-eg200")
    assert_found(fs, "L16a", path="wiki/products/vassilakis-eg200.md", text="trofico-4drops")


def test_l16a_case_variants_inside_one_product_ok(root):
    assert not found(lint(root), "L16a")  # trofico: 4Drops, 4DROPS


def test_l17_notion_tag(root):
    put_product(root, "trofico-4drops", notion_tag="EG200")
    assert_found(lint(root), "L17", path=PROD, text="vassilakis-eg200의 태그")
    put_product(root, "trofico-4drops", notion_tag="포드롭스")
    assert_found(lint(root), "L17", path=PROD, text="Notion 태그")
    put_product(root, "trofico-4drops", notion_tag="null")
    assert not found(lint(root), "L17")


# ---------------------------------------------------------------- L18 ~ L21

def test_l18_overview_sources(root):
    put(root, "wiki/overviews/salad.md", render(
        {"type": "overview", "title": '"모음"', "updated_at": "2026-12-20", "sources": f"[{STEM}, 20990101-blog-x-1]"},
        "## 모음\n- [[wiki/posts/" + STEM + "]]\n"))
    fs = lint(root)
    hits = assert_found(fs, "L18", path="wiki/overviews/salad.md")
    assert len(hits) == 1 and "20990101-blog-x-1" in hits[0].message


STEM2 = "20251028-blog-spspxm123-224054896988"


def put_salad(root, sources, body):
    put(root, "wiki/overviews/salad.md", render(
        {"type": "overview", "title": '"모음"', "updated_at": "2026-12-20", "sources": f"[{sources}]"}, body))


def test_l18_body_links_must_be_in_sources(root):
    put_raw(root, STEM2)
    put_post(root, STEM2)
    body = (f"## 모음\n| 요리 | 게시물 |\n|---|---|\n| 샐러드 | [[wiki/posts/{STEM}\\|251027 spspxm123]] |\n"
            f"- 메모 ([[wiki/posts/{STEM2}|251028 spspxm123]], [[wiki/posts/{STEM}#요약]])\n")
    put_salad(root, f"{STEM}, {STEM2}", body)
    assert not [f for f in lint_after(root) if f.rule == "L18"]
    put_salad(root, STEM, body)
    hits = assert_found(lint_after(root), "L18", path="wiki/overviews/salad.md", text="`sources`에 없다")
    assert len(hits) == 1 and STEM2 in hits[0].message and STEM not in hits[0].message.replace(STEM2, "")


def test_l18_unlinked_source_warns_and_code_links_ignored(root):
    put_raw(root, STEM2)
    put_post(root, STEM2)
    put_salad(root, f"{STEM}, {STEM2}", f"## 모음\n- [[wiki/posts/{STEM}]]\n- `[[wiki/posts/{STEM2}]]`\n"
                                        f"```\n[[wiki/posts/20990101-blog-x-1]]\n```\n")
    fs = lint_after(root)
    hits = assert_found(fs, "L18", level=WARN, path="wiki/overviews/salad.md", text="링크하지 않는다")
    assert len(hits) == 1 and STEM2 in hits[0].message
    assert not found(fs, "L18")


def test_l19_stale_index_and_hub(root):
    put_post(root, content_type="info")  # 허브·index 내용이 바뀜
    fs = lint(root)
    paths = {f.path for f in found(fs, "L19")}
    assert {"index.md", INF, PROD} <= paths
    assert all("build_index.py" in f.message for f in found(fs, "L19"))
    rebuild(root)
    assert not found(lint(root), "L19")


def test_l19_surfaces_raw_warnings_but_not_l20_duplicates(root):
    d = root / "raw/blog/20250101-blog-spspxm123-1"
    d.mkdir(parents=True)  # meta.json 없는 미작성 아카이브
    put(root, INF, (root / INF).read_text(encoding="utf-8").replace("<!-- auto:end -->\n", ""))
    fs = lint_after(root)
    assert_found(fs, "L19", level=WARN, path="raw/blog/20250101-blog-spspxm123-1", text="meta.json 없음")
    assert_found(fs, "L20", path=INF)
    assert not found(fs, "L19", level=WARN, path=INF)


def test_l20_markers(root):
    text = (root / INF).read_text(encoding="utf-8")
    put(root, INF, text + "<!-- auto:start -->\n<!-- auto:end -->\n")
    assert_found(lint(root), "L20", path=INF, text="마커 2쌍")
    put(root, INF, text.replace("<!-- auto:start -->\n", "").replace("<!-- auto:end -->\n", ""))
    assert_found(lint(root), "L20", path=INF, text="마커 0쌍")


def test_l20_text_after_auto_block_warns(root):
    put(root, PROD, (root / PROD).read_text(encoding="utf-8") + "\n추가 서술\n")
    assert_found(lint(root), "L20", level=WARN, path=PROD, text="추가 서술")


def test_l21_company(root):
    put_company(root, slug="vana", sources='["references/brand.pdf", "references/none.pdf", "docs/x.pdf"]')
    fs = lint(root)
    co = "wiki/company/vanaplace.md"
    assert_found(fs, "L21", path=co, text="파일명")
    assert_found(fs, "L21", path=co, text="none.pdf': 파일이 없다")
    assert_found(fs, "L21", path=co, text="references/ 기준")


# ---------------------------------------------------------------- L22, L23 게시물 본문

def test_l22_required_sections(root):
    put_post(root, body=post_body().replace("## 구성 분석\n", "## 구성\n"))
    fs = lint_after(root)
    assert_found(fs, "L22", path=POST, text="필수 섹션이 없다: `## 구성 분석`")
    put_post(root, body=post_body().replace("블로거가 4DROPS를 공복에 한 스푼 먹는 방법을 소개한 글이다.\n", ""))
    assert_found(lint_after(root), "L22", path=POST, text="비어 있다: `## 요약`")


def test_l22_conditional_sections(root):
    body = post_body()
    start = body.index("## 제품 언급과 셀링포인트")
    body = body[:start] + body[body.index("## 구성 분석"):]
    put_post(root, body=body, content_type="recipe", dish='"샐러드"')
    fs = lint_after(root)
    assert_found(fs, "L22", path=POST, text="`## 레시피` (content_type: recipe)")
    assert_found(fs, "L22", path=POST, text="`## 제품 언급과 셀링포인트` (products가")
    put_post(root, body=body, products="[]")
    fs = lint_after(root)
    assert not found(fs, "L22")


def test_l22_auto_markers_in_post(root):
    add_to_body(root, "\n<!-- auto:start -->\nx\n<!-- auto:end -->\n")
    assert_found(lint_after(root), "L22", path=POST, text="auto 구역 마커")


def test_l23_reuse_rows_and_image_count(root):
    body = post_body(images=2)
    body = body.replace('| 카피 | "풀향이 확 올라와요" | 본문 3문단 | 광고 소재 헤드라인 |\n', "")
    put_post(root, body=body)
    fs = lint_after(root)
    assert_found(fs, "L23", level=WARN, path=POST, text="재활용 포인트 표가 2행")
    assert_found(fs, "L23", level=WARN, path=POST, text="임베드가 2장")


def test_l23_single_image_exactly_one(root):
    put_raw(root, SINGLE, notion=False, images=3)
    put_influencer(root, handles="{blog: spspxm123, insta: spsp.cook}")
    put_post(root, SINGLE, format="single-image")
    fs = lint_after(root)
    assert_found(fs, "L23", level=WARN, path=f"wiki/posts/{SINGLE}.md", text="single-image는 1장")
    put_post(root, SINGLE, format="single-image", body=post_body(SINGLE, images=1))
    fs = lint_after(root)
    assert not found(fs, "L23", level=WARN, path=f"wiki/posts/{SINGLE}.md")


def test_l23_video_embed_in_images(root):
    put(root, f"raw/blog/{STEM}/video.mp4", "mp4")
    put_post(root, body=post_body().replace("## 해시태그", f"![[raw/blog/{STEM}/video.mp4]]\n\n## 해시태그"))
    assert_found(lint_after(root), "L23", level=WARN, path=POST, text="영상·음성")


def test_l23_empty_and_none_only_sections(root):
    add_to_body(root, "\n## 레시피\n\n| 재료 | 분량 | 비고 |\n|---|---|---|\n\n1.\n\n## 메모\n없음\n")
    fs = lint_after(root)
    assert_found(fs, "L23", level=WARN, path=POST, text="`## 레시피` 섹션이 비어")
    assert_found(fs, "L23", level=WARN, path=POST, text="`## 메모` 섹션에 '없음'만")
    assert_found(fs, "L23", level=WARN, path=POST, text="빈 목록 항목")


def test_l23_scaffold_leftovers(root):
    body = post_body().replace("- CTA: 없음", "- CTA:").replace(
        "- CTA:", "(포맷별 흐름 표)\n\n- CTA:")
    put(root, POST, render(post_fm(), body).replace("content_type:", "# 판단 키 주석\ncontent_type:"))
    fs = lint_after(root)
    assert_found(fs, "L23", level=WARN, path=POST, text="`- CTA:` 뒤가 비어")
    assert_found(fs, "L23", level=WARN, path=POST, text="(포맷별 흐름 표)")
    assert_found(fs, "L23", level=WARN, path=POST, text="골격 주석 1줄")
    assert not found(fs, "L23", level=WARN, path=POST, text="`- 흐름:`")  # 데이터 행 있는 표가 뒤따름


def test_l23_flow_stub_with_empty_table(root):
    body = post_body().replace("| 1~2문단, 이미지 001 | 소개 |\n", "")
    put_post(root, body=body)
    fs = lint_after(root)
    assert_found(fs, "L23", level=WARN, path=POST, text="`- 흐름:` 뒤가 비어")
    assert_found(fs, "L23", level=WARN, path=POST, text="데이터 행이 없다")


def test_l23_hashtag_section_is_not_empty(root):
    assert not found(lint(root), "L23", level=WARN)


# ---------------------------------------------------------------- L25

def test_l25_content_types_drift(root):
    put(root, "CLAUDE.md", CLAUDE_MD.replace("| `info` | 정보 |", "| `info` | 정보 |\n| `howto` | 방법 |"))
    hits = assert_found(lint(root), "L25", path="CLAUDE.md", text="표에만: howto")
    assert "CONTENT_TYPES" in hits[0].message


def test_l25_product_list_drift(root):
    put(root, "CLAUDE.md", CLAUDE_MD.replace("- `vassilakis-eg200`: Vassilakis / EG200\n",
                                             "- `vassilakis-mg200`: Vassilakis / MG200\n"))
    fs = lint(root)
    assert_found(fs, "L25", path="CLAUDE.md", text="목록에만: vassilakis-mg200")
    assert_found(fs, "L25", path="CLAUDE.md", text="파일에만: vassilakis-eg200")
    assert_found(fs, "L15", path="wiki/products/vassilakis-eg200.md")


def test_l25_missing_sections(root):
    put(root, "CLAUDE.md", "# CLAUDE.md\n")
    fs = lint(root)
    assert_found(fs, "L25", path="CLAUDE.md", text="분류 체계")
    assert_found(fs, "L25", path="CLAUDE.md", text="제품 slug 목록")


def test_l25_real_claude_md_parses():
    repo = Path(__file__).resolve().parents[2]
    types, slugs, problems = lint_wiki.parse_claude_md(repo)
    assert problems == []
    assert set(types) == set(lint_wiki.CONTENT_TYPES)
    assert len(slugs) == 7


# ---------------------------------------------------------------- L27 인용 대조, L28 해시태그

def quote_body(quote):
    return post_body().replace('> "풀향이 확 올라와요" (본문 3문단)', quote)


def copy_body(text, where):
    return post_body().replace('| 카피 | "풀향이 확 올라와요" | 본문 3문단 |', f"| 카피 | {text} | {where} |")


@pytest.mark.parametrize("quote", [
    '> "확 올라와요" (본문 3문단)',  # 조각
    '> "첫 줄 "따옴표" 문장이에요\n> 둘째 줄은 *별표* | 파이프" (본문 2문단)',  # 여러 줄, 원문의 큰따옴표
    '> "둘째 줄은 \\*별표\\*" (본문 2문단)',  # 마크다운 이스케이프
    '> "인용 컴포넌트" (본문 4문단)',  # content.md의 `> `는 떼고 본다
    '> "둘째 줄은 *별표* | 파이프\n>\n> 풀향이" (본문 2~3문단)',
    '> "첫 줄" (본문 2문단)\n> "풀향이" (본문 3문단)',  # 빈 줄 없이 이어진 인용 두 개
    '> "병 라벨 글자" (이미지 007)',  # 대상 아님
    '> "자막" (장면 2, 00:03~00:05)',
    '> [!note] 콜아웃\n> 인용 아님',
    '```\n> "코드 블록" (본문 3문단)\n```',
])
def test_l27_quote_ok(root, quote):
    put_post(root, body=quote_body(quote))
    assert lint_after(root) == []


@pytest.mark.parametrize("quote,text", [
    ('> "풀향이 확 올라와여" (본문 3문단)', "글자 그대로 있지 않다"),
    ('> "풀향이 확 올라와요" (본문 1문단)', "원문은 본문 3문단에 있다"),
    ('> "풀향이  확 올라와요" (본문 3문단)', "띄어쓰기"),
    ('> "첫 줄 "따옴표" 문장이에요 둘째 줄은" (본문 2문단)', "띄어쓰기·줄바꿈"),
    ('> "풀향이" (본문 30문단)', "전체 5문단"),
    ('> "풀향이" (본문 2~3문단)', "범위가 실제보다 넓다. 원문은 본문 3문단"),
    ('> "풀향이" (캡션 1줄)', "caption.txt이(가) 없다"),
    ('> "풀향이" (본문 끝)', "형식이 틀리다"),
    ('> "풀향이" (본문3문단)', "형식이 틀리다"),
])
def test_l27_quote_mismatch(root, quote, text):
    put_post(root, body=quote_body(quote))
    assert len(assert_found(lint_after(root), "L27", path=POST, text=text)) == 1


@pytest.mark.parametrize("quote", ['> "풀향이 확 올라와요"', "> 풀향이 확 올라와요 (본문 3문단)"])
def test_l27_quote_format_warns(root, quote):
    put_post(root, body=quote_body(quote))
    fs = lint_after(root)
    assert_found(fs, "L27", level=WARN, path=POST, text="형식이 아니다")
    assert not found(fs, "L27")


def test_l27_copy_rows(root):
    for text, where in [('"풀향이"', "본문 3문단"), ('"첫 줄 "따옴표" 문장이에요"', "본문 2문단"),
                        ('"별표* \\| 파이프"', "본문 2문단"), ('"풀향이" → "공복"', "본문 3문단, 본문 1문단"),
                        ('"자막 글자"', "장면 1, 00:00~00:02")]:
        put_post(root, body=copy_body(text, where))
        assert lint_after(root) == [], text
    put_post(root, body=copy_body('"풀향기"', "본문 3문단"))
    assert_found(lint_after(root), "L27", path=POST, text='카피 "풀향기"')
    put_post(root, body=copy_body('"풀향이" → "없는 말"', "본문 3문단"))
    assert_found(lint_after(root), "L27", path=POST, text='카피 "없는 말"')
    put_post(root, body=copy_body("풀향이", "본문 3문단"))
    assert_found(lint_after(root), "L27", level=WARN, path=POST, text="큰따옴표")


def test_l27_caption_lines_and_sentences(tmp_path):
    (tmp_path / "caption.txt").write_text(
        "#협찬 건강 챙기세요!TROFICO 산도 0.5% 오일은 신선해요. 부드러워요 #올리브\n\n둘째\n셋째 줄\n", encoding="utf-8")
    raw = lint_wiki.RawText(tmp_path)

    def why(quote, where):
        return raw.mismatch(quote, lint_wiki._LOC_RE.search(where))

    assert why("둘째\n셋째", "캡션 3~4줄") is None
    assert "캡션 3~4줄" in why("둘째\n셋째", "캡션 3줄")
    assert "전체 4줄" in why("둘째", "캡션 5줄")
    assert why("건강 챙기세요!", "캡션 1줄 1문장") is None
    assert why("산도 0.5% 오일은", "캡션 1줄 2문장") is None  # 숫자 사이 점은 문장 끝이 아님
    assert why("부드러워요", "캡션 1줄 3문장") is None
    assert "문장 번호" in why("부드러워요", "캡션 1줄 2문장")
    assert "전체 3문장" in why("부드러워요", "캡션 1줄 4문장")


def test_l28_hashtags(root):
    raw = root / "raw/blog" / STEM / "content.md"
    raw.write_text(CONTENT_MD.replace("#4DROPS", "#4DROPS #공복올레샷"), encoding="utf-8")
    assert_found(lint_after(root), "L28", level=WARN, path=POST, text="#공복올레샷 #4DROPS #공복올레샷")
    raw.write_text(CONTENT_MD, encoding="utf-8")
    put_post(root, body=post_body().split("## 해시태그")[0])
    assert_found(lint_after(root), "L28", level=WARN, path=POST, text="(0개)")


# ---------------------------------------------------------------- L29 허브·종합 페이지 인용

LINK = f"[[wiki/posts/{STEM}]]"
TLINK = f"[[wiki/posts/{STEM}\\|251027 spspxm123]]"  # 표 안 별칭
OVERVIEW = "wiki/overviews/hooks-and-copy.md"


def put_hub_text(root, text):
    """인플루언서 허브 소개 아래에 text를 넣는다."""
    fm = {"type": "influencer", "slug": "spspxm123", "display_name": '"이혜민"',
          "handles": "{blog: spspxm123, insta: null}"}
    put(root, INF, hub("influencer", fm, before=f"## 소개\n손으로 쓴 서술\n\n## 스타일 메모\n{text}\n\n"))


def put_overview(root, text, sources=STEM):
    put(root, OVERVIEW, render({"type": "overview", "title": '"훅·카피 모음"', "updated_at": "2026-12-20",
                                "sources": f"[{sources}]"}, f"## 카피\n{text}\n\n## 근거\n- {LINK}\n"))


@pytest.mark.parametrize("text", [
    f'- 톤: "~요"체. "풀향이 확 올라와요" (본문 3문단, {LINK})',  # 문장 속
    f'- 톤: "확 올라와요" (본문 3문단, [[wiki/posts/{STEM}|251027 spspxm123]])',  # 표 밖 별칭
    f'- 이름은 "혬니"로 보인다. "풀향이" (본문 3문단, {LINK}). 또 "공복" (본문 1문단, {LINK})',
    f'- "첫 줄 "따옴표" 문장이에요" (본문 2문단, {LINK})',  # 원문 속 큰따옴표
    f'- "둘째 줄은 \\*별표\\*" (본문 2문단, {LINK})',  # 마크다운 이스케이프
    f'> "풀향이 확 올라와요" (본문 3문단, {LINK})',
    f'- 톤\n  > "첫 줄 "따옴표" 문장이에요\n  > 둘째 줄은 *별표* | 파이프" (본문 2문단, {LINK})',  # 여러 줄
    f'| 포인트 | 근거 |\n|---|---|\n| 향 | "풀향이" (본문 3문단, {TLINK}) |',  # 표 칸
    f'| 포인트 | 근거 |\n|---|---|\n| 향 | "별표* \\| 파이프" (본문 2문단, {TLINK}) |',
    f'| 카피 | 위치 | 게시물 | 활용 |\n|---|---|---|---|\n| "풀향이" → "공복" | 본문 3문단, 본문 1문단 | {TLINK} | 광고 |',
    f'| 훅 유형 | 원문 | 게시물 |\n|---|---|---|\n| 감탄형 | "풀향이" (본문 3문단) | {TLINK} |',  # 위치 열 없음
    f'| 훅 유형 | 원문 | 위치 | 게시물 |\n|---|---|---|---|\n| 감탄형 | "자막" → "자막2" | 장면 1, 00:00~00:02 | {TLINK} |',
    f'| 요리 | 원문 | 게시물 |\n|---|---|---|\n| 샐러드 | - | {TLINK} |',
    '> "원문 카피" ([[references/brand.pdf#page=2]])',  # 회사 자료 인용은 대상 아님
    '- 톤: "풀향기" (본문 3문단)',  # 게시물 링크 없는 문장 속 인용은 보지 않음
    f'- "자막 글자" (장면 2, 00:03~00:05, {LINK})',  # 장면 위치는 보지 않음
    f'- 링크만 ({LINK})',
    f'- `"풀향기" (본문 3문단, {LINK})`',  # 인라인 코드
    f'```\n> "풀향기" (본문 3문단, {LINK})\n```',
])
def test_l29_quotes_ok(root, text):
    put_hub_text(root, text)
    put_overview(root, text)
    assert lint_after(root) == []


@pytest.mark.parametrize("text,msg", [
    (f'- "풀향이 확 올라와여" (본문 3문단, {LINK})', "글자 그대로 있지 않다"),
    (f'- "풀향이 확 올라와요" (본문 1문단, {LINK})', "원문은 본문 3문단에 있다"),
    (f'- "풀향이" (본문 2~3문단, {LINK})', "범위가 실제보다 넓다"),
    (f'- "풀향이" (본문3문단, {LINK})', "형식이 틀리다"),
    (f'- "풀향이" (캡션 1줄, {LINK})', "caption.txt이(가) 없다"),
    (f'> "풀향기" (본문 3문단, {LINK})', "글자 그대로 있지 않다"),
    (f'| 포인트 | 근거 |\n|---|---|\n| 향 | "풀향기" (본문 3문단, {TLINK}) |', "글자 그대로 있지 않다"),
    (f'| 카피 | 위치 | 게시물 | 활용 |\n|---|---|---|---|\n| "풀향이" → "없는 말" | 본문 3문단 | {TLINK} | 광고 |',
     '카피 "없는 말"'),
    (f'| 훅 유형 | 원문 | 게시물 |\n|---|---|---|\n| 감탄형 | "풀향기" (본문 3문단) | {TLINK} |', '원문 "풀향기"'),
    ('- "풀향이" (본문 3문단, [[wiki/posts/20990101-blog-x-1]])', "wiki/posts/20990101-blog-x-1.md가 없다"),
])
def test_l29_quote_mismatch(root, text, msg):
    put_hub_text(root, text)
    hits = assert_found(lint_after(root), "L29", path=INF, text=msg)
    assert len(hits) == 1


def test_l29_overview_and_product_hub(root):
    put_overview(root, f'| 카피 | 위치 | 게시물 | 활용 |\n|---|---|---|---|\n| "풀향기" | 본문 3문단 | {TLINK} | 광고 |')
    put(root, PROD, (root / PROD).read_text(encoding="utf-8").replace(
        "## 게시물과 레시피", f'## 인플루언서가 강조한 포인트\n- **향** (1건): {LINK}\n'
                         f'  > "풀향기" (본문 3문단, {LINK})\n\n## 게시물과 레시피'))
    fs = lint_after(root)
    assert_found(fs, "L29", path=OVERVIEW, text='카피 "풀향기"')
    assert_found(fs, "L29", path=PROD, text='인용 "풀향기"')


def test_l29_raw_missing(root):
    put_hub_text(root, f'- "풀향이" (본문 3문단, {LINK})')
    shutil.rmtree(root / "raw/blog" / STEM)
    assert_found(lint_after(root), "L29", path=INF, text="raw 폴더")


@pytest.mark.parametrize("text,msg", [
    ('> "풀향이 확 올라와요" (본문 3문단)', "게시물 링크가 없어"),
    ('| 카피 | 위치 | 게시물 | 활용 |\n|---|---|---|---|\n| "풀향이" | 본문 3문단 | - | 광고 |', "게시물 링크가 없어"),
    (f'| 카피 | 위치 | 게시물 | 활용 |\n|---|---|---|---|\n| 풀향이 | 본문 3문단 | {TLINK} | 광고 |', "큰따옴표"),
])
def test_l29_unverifiable_warns(root, text, msg):
    put_hub_text(root, text)
    fs = lint_after(root)
    assert_found(fs, "L29", level=WARN, path=INF, text=msg)
    assert not found(fs, "L29")


def test_l29_auto_block_ignored(root):
    def hub_findings(text):
        put(root, INF, text)
        lt = lint_wiki.Linter(root)
        pages = lint_wiki.collect_pages(lt)
        page = next(p for p in pages["influencer"] if p.rel == INF)
        lint_wiki.check_hub_quotes(lt, page, {p.name: p for p in pages["post"]})
        return lt.findings

    text, bad = (root / INF).read_text(encoding="utf-8"), f'"풀향기" (본문 3문단, {LINK})\n'
    assert not hub_findings(text.replace("<!-- auto:end -->", bad + "<!-- auto:end -->"))
    assert hub_findings(text.replace("## 게시물", bad + "\n## 게시물"))


# ---------------------------------------------------------------- new_post 골격

def test_fresh_scaffold_fails_with_judgment_messages(root):
    (root / POST).unlink()
    put_raw(root, STEM, url="https://m.blog.naver.com/x", format="blog-post", title="제목",
            collected_at="2026-12-09T17:33:46+09:00", date_source="published",
            metrics={"likes": 1, "comments": 2, "views": None}, hashtags=["올레샷"],
            notion={"name": "이혜민", "campaign_no": 1, "route": "네이버 카페", "sponsored_qty": 2,
                    "notion_url": "https://app.notion.com/p/0123", "product_tags": ["트로피코"],
                    "product_slugs": ["trofico-4drops"]})
    new_post.new_post(STEM, root)
    fs = lint_after(root)
    assert_found(fs, "L3", path=POST, text="`content_type` 값이 null이다. raw를 읽고 CLAUDE.md 분류표")
    for sec in ("요약", "구성 분석", "재활용 포인트", "대표 이미지"):
        assert_found(fs, "L22", path=POST, text=f"`## {sec}`")
    assert_found(fs, "L23", level=WARN, path=POST, text="골격 주석")
    assert lint_wiki.main(["--root", str(root)]) == 1


# ---------------------------------------------------------------- CLI

def test_cli_clean_exit_zero(root, capsys):
    assert lint_wiki.main(["--root", str(root)]) == 0
    assert capsys.readouterr().out.strip().splitlines() == ["오류 0 · 경고 0"]


def test_cli_error_exit_one_and_format(root, capsys):
    put_post(root, content_type="tutorial")
    rebuild(root)
    assert lint_wiki.main(["--root", str(root)]) == 1
    out = capsys.readouterr().out.strip().splitlines()
    assert out[0].startswith(f"ERROR L7 {POST}: ")
    assert out[-1] == "오류 1 · 경고 0"


def test_cli_strict_fails_on_warnings(root, capsys):
    put_post(root, products="[vassilakis-eg200]")
    rebuild(root)
    assert lint_wiki.main(["--root", str(root)]) == 0
    out = capsys.readouterr().out
    assert f"WARN L12 {POST}: " in out and "오류 0 · 경고 1" in out
    assert lint_wiki.main(["--root", str(root), "--strict"]) == 1


def test_cli_output_sorted_by_path_then_rule(root, capsys):
    put_post(root, content_type="tutorial", products="[nope]")
    put_product(root, "trofico-4drops", category="x")
    lint_wiki.main(["--root", str(root)])
    lines = capsys.readouterr().out.strip().splitlines()[:-1]
    keys = [(ln.split()[2].rstrip(":"), lint_wiki.rule_key(ln.split()[1])) for ln in lines]
    assert keys == sorted(keys)


# ---------------------------------------------------------------- L26 frontmatter ↔ meta.json

def test_l26_clean_when_post_matches_meta(root):
    assert not [f for f in lint_after(root) if f.rule == "L26"]


def test_l26_error_keys_differ(root):
    put_raw(root, STEM, url="https://m.blog.naver.com/other", date_source="collected")
    fs = lint_after(root)
    assert_found(fs, "L26", path=POST, text="`url`")
    assert_found(fs, "L26", path=POST, text="`date_source`")


def test_l26_warning_after_recollection(root):
    # --force 재수집으로 meta.json의 수집일·지표·제목이 바뀐 상황
    put_raw(root, STEM, collected_at="2027-01-05T09:00:00+09:00", title="새 제목",
            metrics={"likes": 30, "comments": 11, "views": None})
    fs = lint_after(root)
    for key in ("`collected_at`", "`metrics`", "`title`"):
        assert_found(fs, "L26", level=WARN, path=POST, text=key)
    assert not found(fs, "L26", level=ERROR)


def test_l26_notion_values(root):
    # meta.json에 Notion 행이 없으면 campaign_no·route·sponsored_qty·notion_url은 null이어야 한다
    put_raw(root, STEM, notion=False)
    fs = lint_after(root)
    for key in ("`campaign_no`", "`route`", "`sponsored_qty`", "`notion_url`"):
        assert_found(fs, "L26", level=WARN, path=POST, text=key)
