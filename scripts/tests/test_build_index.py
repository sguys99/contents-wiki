import json
from pathlib import Path

import pytest

import build_index
import wiki_common
from wiki_common import AUTO_END, AUTO_START

BLOG = "20251027-blog-spspxm123-224054896987"
REEL = "20260306-insta-seryun4fun-DVjAB4bkXI8"
CAROUSEL = "20260109-insta-easy_meal_-DTR3GVDk1C7"
SAMEDAY = "20260109-insta-aaa-AAAAAAAAAAA"

FOOTNOTE = "[^1]: 각주 원문 그대로 ([[references/x.pdf#page=1]])\n"


def post_text(stem, **kw):
    platform = stem.split("-")[1]
    fm = {
        "type": "post",
        "title": f'"{stem} 제목"',
        "stem": stem,
        "platform": platform,
        "format": "blog-post" if platform == "blog" else "reel",
        "url": f"https://example.com/{stem}",
        "published_at": f"{stem[:4]}-{stem[4:6]}-{stem[6:8]}",
        "influencer": f'"[[wiki/influencers/{stem.split("-")[2]}]]"',
        "products": "[trofico-4drops]",
        "content_type": "review",
        "dish": "null",
        "campaign_no": "null",
        "route": "null",
    }
    fm.update(kw)
    lines = "\n".join(f"{k}: {v}" for k, v in fm.items())
    return f"---\n{lines}\n---\n\n## 요약\n"


def put(root: Path, rel: str, text: str) -> Path:
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")
    return p


def put_post(root, stem, **kw):
    return put(root, f"wiki/posts/{stem}.md", post_text(stem, **kw))


def put_raw(root, stem, meta=True, **kw):
    platform = stem.split("-")[1]
    d = root / "raw" / platform / stem
    d.mkdir(parents=True)
    if meta:
        m = {"stem": stem, "platform": platform, "format": "blog-post" if platform == "blog" else "reel",
             "published_at": f"{stem[:4]}-{stem[4:6]}-{stem[6:8]}"}
        m.update(kw)
        (d / "meta.json").write_text(json.dumps(m, ensure_ascii=False), encoding="utf-8")
    return d


def hub_text(kind, slug, inner="_(build_index.py가 생성)_\n", tail=""):
    head = "게시물" if kind == "influencer" else "게시물과 레시피"
    return (f"---\ntype: {kind}\nslug: {slug}\n---\n\n## 소개\n손으로 쓴 서술 | 파이프\n\n"
            f"## {head}\n{AUTO_START}\n{inner}{AUTO_END}\n{tail}")


def put_hub(root, kind, slug, **kw):
    folder = "influencers" if kind == "influencer" else "products"
    return put(root, f"wiki/{folder}/{slug}.md", hub_text(kind, slug, **kw))


def inner_of(text):
    blocks, problems = wiki_common.find_auto_blocks(text)
    assert len(blocks) == 1 and not problems
    return text[blocks[0].inner_start:blocks[0].inner_end]


def section(index, heading):
    return index.split(f"## {heading}\n", 1)[1].split("\n## ", 1)[0]


@pytest.fixture
def repo(tmp_path):
    for slug in ("trofico-4drops", "vassilakis-eg200", "vassilakis-mg200"):
        put_hub(tmp_path, "product", slug, tail="\n" + FOOTNOTE)
    put_hub(tmp_path, "influencer", "spspxm123")
    put_hub(tmp_path, "influencer", "seryun4fun")
    return tmp_path


# ---------------------------------------------------------------- wiki_common


def test_split_and_parse_frontmatter():
    assert wiki_common.split_frontmatter("---\na: 1\n---\n본문\n") == ("a: 1\n", "본문\n")
    assert wiki_common.split_frontmatter("본문만") == (None, "본문만")
    assert wiki_common.parse_frontmatter("본문만") is None
    assert wiki_common.parse_frontmatter("---\n---\n") == {}
    assert wiki_common.parse_frontmatter('---\nx: "[[wiki/a]]"\n---') == {"x": "[[wiki/a]]"}
    with pytest.raises(wiki_common.FrontmatterError):
        wiki_common.parse_frontmatter("---\na: [1\n---\n")
    with pytest.raises(wiki_common.FrontmatterError):
        wiki_common.parse_frontmatter("---\n- 1\n---\n")


def test_find_auto_blocks_problems():
    ok = f"a\n{AUTO_START}\nx\n{AUTO_END}\nb\n"
    blocks, problems = wiki_common.find_auto_blocks(ok)
    assert len(blocks) == 1 and not problems
    assert (blocks[0].start_line, blocks[0].end_line) == (2, 4)
    assert ok[blocks[0].inner_start:blocks[0].inner_end] == "x\n"
    # 빈 구역, 앞뒤 공백 허용
    assert len(wiki_common.find_auto_blocks(f"  {AUTO_START}\n{AUTO_END}  ")[0]) == 1
    for bad in (f"{AUTO_START}\n", f"{AUTO_END}\n", f"{AUTO_START}\n{AUTO_START}\n{AUTO_END}\n",
                f"글 {AUTO_START}\n{AUTO_END}\n"):
        assert wiki_common.find_auto_blocks(bad)[1], bad


def test_link_slug():
    assert wiki_common.link_slug("[[wiki/influencers/a.b_c]]", "wiki/influencers") == "a.b_c"
    assert wiki_common.link_slug("[[wiki/influencers/a|별칭]]", "wiki/influencers") is None
    assert wiki_common.link_slug([["wiki/influencers/a"]], "wiki/influencers") is None
    assert wiki_common.link_slug("[[wiki/products/a]]", "wiki/influencers") is None


def test_iter_raw_archives_ignores_tmp(tmp_path):
    put_raw(tmp_path, BLOG)
    (tmp_path / "raw" / "insta" / ".tmp-DVjAB4bkXI8").mkdir(parents=True)
    (tmp_path / "raw" / "insta" / ".old-DVjAB4bkXI8").mkdir()
    put_raw(tmp_path, REEL, meta=False)
    got = {a.stem: a for a in wiki_common.iter_raw_archives(tmp_path)}
    assert set(got) == {BLOG, REEL}
    assert got[BLOG].meta["format"] == "blog-post" and got[REEL].error == "meta.json 없음"


# ---------------------------------------------------------------- index.md


def test_index_empty_state(tmp_path):
    files, warnings = build_index.render_all(tmp_path)
    assert list(files) == ["index.md"] and warnings == []
    idx = files["index.md"]
    assert idx.startswith("<!-- build_index.py가 생성한다")
    assert "# 게시물 인덱스" in idx and "- 총 게시물: 0건" in idx
    assert build_index.NO_POSTS in section(idx, "게시물")
    assert "없음" in section(idx, "위키 미작성")
    assert "기록: 0건 (파일 없음)" in idx and "Notion 수집 상태" in idx


def test_index_table_sort_counts_escape(repo):
    put_post(repo, BLOG, products="[trofico-4drops, vassilakis-eg200]", content_type="recipe",
             dish='"토마토 | 샐러드"')
    put_post(repo, REEL, products="[]", title='"' + "가" * 50 + '"')
    put_post(repo, SAMEDAY, format="carousel", influencer='"[[wiki/influencers/aaa]]"')
    put_post(repo, CAROUSEL, format="carousel", influencer='"[[wiki/influencers/easy_meal_]]"',
             content_type="null", title="null")
    idx = build_index.render_all(repo)[0]["index.md"]

    rows = [ln for ln in section(idx, "게시물").splitlines() if ln.startswith("| 20")]
    assert [r.split(" | ")[6] for r in rows] == [
        f"[[wiki/posts/{REEL}\\|260306 seryun4fun]]", f"[[wiki/posts/{SAMEDAY}\\|260109 aaa]]",
        f"[[wiki/posts/{CAROUSEL}\\|260109 easy_meal_]]", f"[[wiki/posts/{BLOG}\\|251027 spspxm123]]"]
    blog = rows[3]
    assert "| [[wiki/influencers/spspxm123\\|spspxm123]] |" in blog
    assert "[[wiki/products/trofico-4drops\\|trofico-4drops]], [[wiki/products/vassilakis-eg200\\|vassilakis-eg200]]" in blog
    assert "토마토 \\| 샐러드" in blog and f"[원본](https://example.com/{BLOG})" in blog
    assert "가" * 40 + "…" in rows[0] and "가" * 41 not in rows[0]
    assert rows[0].split(" | ")[3] == "-"  # 제품 없음
    car = rows[2].split(" | ")
    assert car[4] == "-" and car[5] == "-"  # content_type·title null

    s = section(idx, "요약")
    assert "- 총 게시물: 4건" in s
    assert "blog/blog-post 1 · insta/carousel 2 · insta/reel 1 · insta/single-image 0" in s
    assert ("[[wiki/products/trofico-4drops]] 3 · [[wiki/products/vassilakis-eg200]] 1 · "
            "[[wiki/products/vassilakis-mg200]] 0 · 제품 없음 1") in s
    assert "recipe 1 · review 2 · promo 0 · lifestyle 0 · gift 0 · info 0 · 미기입 1" in s
    assert "- 인플루언서: 4명" in s


def test_index_without_disclosure(repo):
    put_post(repo, BLOG, disclosure="true")
    idx = build_index.render_all(repo)[0]["index.md"]
    no_label, unknown = section(idx, "협찬 표기 없는 게시물").split("### 확인 불가")
    assert no_label.strip().endswith("없음") and unknown.strip().endswith("없음")

    put_post(repo, REEL, disclosure="false")
    put_post(repo, CAROUSEL, disclosure="null")
    idx = build_index.render_all(repo)[0]["index.md"]
    no_label, unknown = section(idx, "협찬 표기 없는 게시물").split("### 확인 불가")
    assert REEL in no_label and CAROUSEL not in no_label and BLOG not in no_label
    assert CAROUSEL in unknown and REEL not in unknown and BLOG not in unknown


@pytest.mark.parametrize("title,expected", [
    ("#협찬 하루에 한스푼으로 건강 챙기세요!TROFICO 그리스 엑스트라버진 올리브오일은 신선해요. #올리브오일#그리스",
     "하루에 한스푼으로 건강 챙기세요!"),
    ("토마토 샐러드 #올리브오일 #샐러드", "토마토 샐러드"),
    ("#광고 #협찬 산도 0.5% 오일", "산도 0.5% 오일"),
    ("오늘은 #올리브오일 한 스푼", "오늘은 #올리브오일 한 스푼"),
    ("#협찬 #올리브오일", "#협찬 #올리브오일"),  # 해시태그뿐이면 그대로
    ("가" * 50, "가" * 40 + "…"),
    ("짧은 제목. 두 문장이지만 40자 이하", "짧은 제목. 두 문장이지만 40자 이하"),
])
def test_short_title(title, expected):
    assert build_index.short_title(title) == expected


def test_dish_of_non_recipe_post_only_in_recipe_list(repo):
    put_post(repo, REEL, content_type="promo", dish='"참외샐러드"', title='"오일 소개 #협찬"')
    files, _ = build_index.render_all(repo)
    inner = inner_of(files["wiki/products/trofico-4drops.md"])
    assert "| 오일 소개 |" in inner and "| 참외샐러드 |" not in inner
    assert f"- 참외샐러드 — [[wiki/posts/{REEL}]]" in inner


def test_topic_prefers_short_title(repo):
    put_post(repo, REEL, content_type="recipe", dish='"참외샐러드"', short_title='"참외샐러드 #릴스"')
    files, _ = build_index.render_all(repo)
    inner = inner_of(files["wiki/products/trofico-4drops.md"])
    assert "| 참외샐러드 \\#릴스 |" in inner and "| 참외샐러드 |" not in inner
    assert f"- 참외샐러드 — [[wiki/posts/{REEL}]]" in inner  # 레시피 목록은 dish 그대로
    assert "| 참외샐러드 \\#릴스 |" in files["index.md"]


def test_table_link_aliases():
    assert wiki_common.table_link("wiki/posts/x", "a|b") == "[[wiki/posts/x\\|a b]]"
    assert wiki_common.post_alias(CAROUSEL) == "260109 easy_meal_"
    assert wiki_common.post_alias("이상한-stem") == "이상한-stem"
    oil = {"name": "EG200", "brand": "Vassilakis", "category": "엑스트라버진 올리브오일"}
    vinegar = {"name": "Dark", "brand": "Valeri", "category": "발사믹 식초"}
    assert wiki_common.product_alias("vassilakis-eg200", oil) == "EG200"
    assert wiki_common.product_alias("valeri-dark", vinegar) == "Valeri Dark"
    assert wiki_common.product_alias("x", None) == "x"


def test_index_pending_and_failed(repo):
    put_post(repo, BLOG)
    put_raw(repo, BLOG)
    put_raw(repo, REEL)
    put_raw(repo, CAROUSEL, format="carousel")
    (repo / "raw" / "blog" / ".tmp-1").mkdir()
    put(repo, "raw/_failed.md", "# 수집 실패 기록\n\n| 일시(KST) | URL | 단계 | 사유 | 다음 시도 |\n"
        "|---|---|---|---|---|\n| 2026-12-09 10:00 | u1 | fetch | E: a\\|b | 재실행 |\n"
        "| 2026-12-09 10:01 | u2 | media | E | 재실행 |\n")
    idx = build_index.render_all(repo)[0]["index.md"]
    pend = section(idx, "위키 미작성")
    assert BLOG not in pend and ".tmp" not in pend
    assert pend.index(REEL) < pend.index(CAROUSEL)
    assert f"| 2026-01-09 | insta/carousel | `{CAROUSEL}` |" in pend
    assert "기록: 2건" in idx and "[[raw/_failed.md]]" in idx


def test_bad_post_skipped_with_warning(repo):
    put_post(repo, BLOG)
    put(repo, f"wiki/posts/{REEL}.md", "---\ntitle: [깨짐\n---\n")
    put_raw(repo, REEL)
    files, warnings = build_index.render_all(repo)
    assert any(REEL in w and "YAML" in w for w in warnings)
    assert f"[[wiki/posts/{REEL}]]" not in files["index.md"]
    assert REEL not in section(files["index.md"], "위키 미작성")  # 페이지는 있으므로 미작성 아님
    assert "- 총 게시물: 1건" in files["index.md"]


# ---------------------------------------------------------------- 허브


def test_product_hub_block_preserves_outside(repo):
    put_post(repo, BLOG, content_type="recipe", dish='"올리브오일 샐러드"')
    put_post(repo, REEL)
    files, _ = build_index.render_all(repo)
    rel = "wiki/products/trofico-4drops.md"
    before = (repo / rel).read_text(encoding="utf-8")
    after = files[rel]
    blk = wiki_common.find_auto_blocks(before)[0][0]
    blk2 = wiki_common.find_auto_blocks(after)[0][0]
    assert after[:blk2.inner_start] == before[:blk.inner_start]
    assert after[blk2.inner_end:] == before[blk.inner_end:]
    assert after.endswith(f"{AUTO_END}\n\n{FOOTNOTE}")
    inner = inner_of(after)
    # 마커 다음 빈 줄이 있어야 Obsidian 편집 모드에서 표로 보인다
    assert inner.startswith("\n| 게시일 | 플랫폼/포맷 | 인플루언서 | 유형 | 요리/주제 | 위키 |")
    assert inner.index(REEL) < inner.index(BLOG)
    assert f"### 레시피\n\n- 올리브오일 샐러드 — [[wiki/posts/{BLOG}]]\n" in inner
    assert inner_of(files["wiki/products/vassilakis-mg200.md"]) == "_(게시물 없음)_\n"


def test_influencer_hub_block(repo):
    put_post(repo, BLOG, campaign_no="16", route="네이버 카페")
    put_post(repo, "20251101-blog-spspxm123-1", campaign_no="1", route="김형록 지인")
    put_post(repo, "20251102-blog-spspxm123-2", campaign_no="16", route="네이버 카페")
    files, _ = build_index.render_all(repo)
    inner = inner_of(files["wiki/influencers/spspxm123.md"])
    assert inner.startswith("게시물 3건 · 캠페인 번호: 1, 16 · 경로: 김형록 지인, 네이버 카페\n\n")
    assert "| 게시일 | 플랫폼/포맷 | 제품 | 유형 | 캠페인 | 경로 | 위키 |" in inner
    assert "| 2025-10-27 | blog/blog-post | [[wiki/products/trofico-4drops\\|trofico-4drops]] | review | 16 | 네이버 카페 |" in inner
    assert inner_of(files["wiki/influencers/seryun4fun.md"]) == "_(게시물 없음)_\n"


def test_crlf_hub_preserved(repo):
    p = repo / "wiki" / "influencers" / "crlf.md"
    p.write_bytes(hub_text("influencer", "crlf", tail="끝\r\n").replace("\n", "\r\n").encode())
    files, _ = build_index.render_all(repo)
    assert files["wiki/influencers/crlf.md"] == p.read_bytes().decode().replace(
        "_(build_index.py가 생성)_\r\n", "_(게시물 없음)_\r\n")


@pytest.mark.parametrize("text", [
    "---\ntype: product\n---\n\n## 게시물과 레시피\n마커 없음\n",
    hub_text("product", "x") + f"{AUTO_START}\n{AUTO_END}\n",
    f"---\ntype: product\n---\n{AUTO_START}\n",
])
def test_hub_without_single_pair_excluded(repo, text):
    put(repo, "wiki/products/broken.md", text)
    files, warnings = build_index.render_all(repo)
    assert "wiki/products/broken.md" not in files
    assert any("wiki/products/broken.md" in w for w in warnings)
    assert "[[wiki/products/broken]] 0" in files["index.md"]  # 제품 목록에는 남는다


# ---------------------------------------------------------------- CLI


def test_cli_write_check_idempotent(repo, capsys):
    put_post(repo, BLOG)
    assert build_index.main(["--check", "--root", str(repo)]) == 1
    out = capsys.readouterr().out
    assert "최신 아님: index.md" in out and not (repo / "index.md").exists()

    assert build_index.main(["--root", str(repo)]) == 0
    out = capsys.readouterr().out
    assert "갱신: index.md" in out and "갱신: wiki/products/trofico-4drops.md" in out
    snapshot = {p: p.read_bytes() for p in repo.rglob("*.md")}

    assert build_index.main(["--root", str(repo)]) == 0
    assert "변경 없음" in capsys.readouterr().out
    assert {p: p.read_bytes() for p in repo.rglob("*.md")} == snapshot
    assert build_index.main(["--check", "--root", str(repo)]) == 0

    # 허브 바깥 서술을 고쳐도 최신 상태 유지, auto 구역을 손으로 고치면 stale
    hub = repo / "wiki" / "products" / "trofico-4drops.md"
    hub.write_text(hub.read_text(encoding="utf-8").replace("손으로 쓴 서술", "고친 서술"), encoding="utf-8")
    assert build_index.main(["--check", "--root", str(repo)]) == 0
    hub.write_text(hub.read_text(encoding="utf-8").replace("| review |", "| recipe |"), encoding="utf-8")
    capsys.readouterr()
    assert build_index.main(["--check", "--root", str(repo)]) == 1
    assert "최신 아님: wiki/products/trofico-4drops.md" in capsys.readouterr().out


def test_cli_warnings_to_stderr(repo, capsys):
    put(repo, f"wiki/posts/{BLOG}.md", "frontmatter 없음\n")
    assert build_index.main(["--root", str(repo)]) == 0
    err = capsys.readouterr().err
    assert f"warn: wiki/posts/{BLOG}.md: frontmatter 없음" in err


def test_no_tag_escapes_hash_words():
    import build_index
    assert build_index.no_tag("#협찬 올리브 # 공백 C#") == "\\#협찬 올리브 # 공백 C#"
    assert build_index.no_tag(None) is None


def test_index_lists_overview_and_company_pages(tmp_path):
    idx = build_index.render_all(tmp_path)[0]["index.md"]
    assert section(idx, "종합 페이지").strip() == "없음"

    put(tmp_path, "wiki/overviews/recipes.md",
        '---\ntype: overview\ntitle: "레시피 모음"\nupdated_at: 2026-12-11\nsources: [a, b]\n---\n\n## 기준\n')
    put(tmp_path, "wiki/overviews/broken.md", "---\ntype: overview\ntitle: [\n---\n")
    put(tmp_path, "wiki/company/vanaplace.md",
        '---\ntype: company\nslug: vanaplace\nname: "VANAPLACE"\nupdated_at: 2026-12-09\n'
        'sources: ["references/a.pdf"]\n---\n')
    lines = section(build_index.render_all(tmp_path)[0]["index.md"], "종합 페이지").strip().split("\n")
    assert lines == [
        "- [[wiki/overviews/broken]] broken (근거 게시물 0건, 갱신 -)",
        "- [[wiki/overviews/recipes]] 레시피 모음 (근거 게시물 2건, 갱신 2026-12-11)",
        "- [[wiki/company/vanaplace]] VANAPLACE (근거 자료 1건, 갱신 2026-12-09)",
    ]
