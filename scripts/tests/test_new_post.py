import json
import re
from datetime import date
from pathlib import Path

import pytest
import yaml

import new_post
from new_post import NewPostError

REPO = Path(__file__).resolve().parents[2]
TEMPLATES = REPO / ".claude" / "skills" / "write-wiki" / "references" / "templates.md"

BLOG_STEM = "20251027-blog-spspxm123-224054896987"
REEL_STEM = "20260306-insta-seryun4fun-DVjAB4bkXI8"
CAROUSEL_STEM = "20260109-insta-easy_meal_-DTR3GVDk1C7"

NOTION_BLOG = {
    "name": "이혜민",
    "campaign_no": 1,
    "post_type": "블로그",
    "route": "네이버 카페",
    "sponsored_qty": 2,
    "product_tags": ["트로피코"],
    "notion_url": "https://app.notion.com/p/4316150bf13c81c38220d0afc43e506b",
    "product_slugs": ["trofico-4drops"],
}


def blog_meta(**kw):
    m = {
        "stem": BLOG_STEM,
        "platform": "blog",
        "format": "blog-post",
        "url": "https://m.blog.naver.com/PostView.naver?blogId=spspxm123&logNo=224054896987",
        "source_url": "https://blog.naver.com/spspxm123/224054896987",
        "handle": "spspxm123",
        "postid": "224054896987",
        "title": "엑스트라버진 올리브오일 공복 올리브유 올레샷 트로피코 오일 먹는법",
        "published_at": "2025-10-27",
        "collected_at": "2026-12-09T17:33:46+09:00",
        "date_source": "published",
        "metrics": {"likes": 18, "comments": 11, "views": None},
        "notion": dict(NOTION_BLOG),
        "disclosure_hint": [{"keyword": "협찬", "source": "text"}],
        "hashtags": ["공복올레샷", "그리스올리브오일", "4DROPS"],
    }
    m.update(kw)
    return m


def reel_meta(**kw):
    m = {
        "stem": REEL_STEM,
        "platform": "insta",
        "format": "reel",
        "url": "https://www.instagram.com/reel/DVjAB4bkXI8/",
        "handle": "seryun4fun",
        "postid": "DVjAB4bkXI8",
        "title": "그리스 올리브오일 🫒 맛있어서 소개드림",
        "published_at": "2026-03-06",
        "collected_at": "2026-12-09T17:33:26+09:00",
        "date_source": "published",
        "metrics": {"likes": 13, "comments": 0, "views": None},
        "notion": None,
        "disclosure_hint": [],
        "hashtags": [],
        "speech": False,
    }
    m.update(kw)
    return m


def carousel_meta(**kw):
    m = reel_meta(
        stem=CAROUSEL_STEM, format="carousel", url="https://www.instagram.com/p/DTR3GVDk1C7/",
        handle="easy_meal_", postid="DTR3GVDk1C7", published_at="2026-01-09",
        hashtags=["협찬", "올리브오일"],
        notion={**NOTION_BLOG, "name": "냠냠간단요리-Yum Yum Easy Meal", "campaign_no": 16, "post_type": "인스타",
                "route": "쇼핑커넥트"},
    )
    m.update(kw)
    return m


def put_meta(root: Path, meta: dict) -> None:
    d = root / "raw" / meta["platform"] / meta["stem"]
    d.mkdir(parents=True)
    (d / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


def put_hub(root: Path, slug: str, display_name, blog=None, insta=None) -> Path:
    d = root / "wiki" / "influencers"
    d.mkdir(parents=True, exist_ok=True)
    p = d / f"{slug}.md"
    p.write_text(new_post.render_hub(slug, display_name, "blog", blog) if blog else
                 new_post.render_hub(slug, display_name, "insta", insta), encoding="utf-8")
    if blog and insta:
        new_post.set_hub_handle(p, "insta", insta)
    # 사람이 쓴 서술이 보존되는지 보려고 본문을 채운다
    p.write_text(p.read_text(encoding="utf-8").replace("## 소개\n", "## 소개\n요리 블로그. 손으로 쓴 서술\n"),
                 encoding="utf-8")
    return p


def fm_of(path: Path) -> dict:
    fm, _ = new_post.split_frontmatter(path.read_text(encoding="utf-8"))
    return yaml.safe_load(fm)


def body_of(path: Path) -> str:
    return new_post.split_frontmatter(path.read_text(encoding="utf-8"))[1]


def template_post_keys() -> list[str]:
    text = TEMPLATES.read_text(encoding="utf-8")
    sec = text.split("### 1.1 골격", 1)[1]
    block = sec.split("```markdown", 1)[1].split("```", 1)[0]
    fm = block.split("---\n")[1]
    return [m.group(1) for m in re.finditer(r"^([a-z_]+):", fm, re.M)]


# ---------------------------------------------------------------- 게시물 frontmatter


def test_blog_with_notion(tmp_path):
    put_meta(tmp_path, blog_meta())
    r = new_post.new_post(BLOG_STEM, tmp_path)
    assert r["post_action"] == "create" and r["hub_action"] == "create"
    fm = fm_of(r["post"])
    assert list(fm) == template_post_keys() == new_post.POST_KEYS
    assert fm == {
        "type": "post",
        "title": "엑스트라버진 올리브오일 공복 올리브유 올레샷 트로피코 오일 먹는법",
        "short_title": None,
        "stem": BLOG_STEM,
        "platform": "blog",
        "format": "blog-post",
        "url": "https://m.blog.naver.com/PostView.naver?blogId=spspxm123&logNo=224054896987",
        "published_at": date(2025, 10, 27),
        "date_source": "published",
        "collected_at": date(2026, 12, 9),
        "influencer": "[[wiki/influencers/spspxm123]]",
        "products": ["trofico-4drops"],
        "content_type": None,
        "tags": [],
        "dish": None,
        "campaign_no": 1,
        "route": "네이버 카페",
        "sponsored_qty": 2,
        "notion_url": "https://app.notion.com/p/4316150bf13c81c38220d0afc43e506b",
        "disclosure": None,
        "metrics": {"likes": 18, "comments": 11, "views": None},
        "raw": f"raw/blog/{BLOG_STEM}/",
    }


def test_exact_yaml_text(tmp_path):
    """schema.md 1.8 표기: 자유 텍스트·wikilink 큰따옴표, URL·stem 맨값, 날짜 맨값, flow 리스트·map."""
    put_meta(tmp_path, blog_meta())
    text = new_post.new_post(BLOG_STEM, tmp_path)["post"].read_text(encoding="utf-8")
    assert text.startswith("---\ntype: post\n")
    for line in [
        'title: "엑스트라버진 올리브오일 공복 올리브유 올레샷 트로피코 오일 먹는법"',
        f"stem: {BLOG_STEM}",
        "url: https://m.blog.naver.com/PostView.naver?blogId=spspxm123&logNo=224054896987",
        "published_at: 2025-10-27",
        "collected_at: 2026-12-09",
        'influencer: "[[wiki/influencers/spspxm123]]"',
        "products: [trofico-4drops]",
        "tags: []",
        "route: 네이버 카페",
        "metrics: {likes: 18, comments: 11, views: null}",
        f"raw: raw/blog/{BLOG_STEM}/",
    ]:
        assert f"\n{line}\n" in text, line


def test_insta_without_notion(tmp_path):
    put_meta(tmp_path, reel_meta())
    r = new_post.new_post(REEL_STEM, tmp_path)
    fm = fm_of(r["post"])
    assert list(fm) == new_post.POST_KEYS
    assert fm["platform"] == "insta" and fm["format"] == "reel"
    assert fm["title"] == "그리스 올리브오일 🫒 맛있어서 소개드림"
    assert fm["influencer"] == "[[wiki/influencers/seryun4fun]]"
    assert fm["products"] == []
    for k in ("campaign_no", "route", "sponsored_qty", "notion_url"):
        assert fm[k] is None
    assert fm["metrics"] == {"likes": 13, "comments": 0, "views": None}
    assert fm["raw"] == f"raw/insta/{REEL_STEM}/"
    assert fm["stem"] == REEL_STEM  # shortcode 대소문자 유지


def test_notion_without_url_follows_c8(tmp_path):
    put_meta(tmp_path, blog_meta(notion={**NOTION_BLOG, "notion_url": None}))
    r = new_post.new_post(BLOG_STEM, tmp_path)
    fm = fm_of(r["post"])
    assert [fm[k] for k in ("campaign_no", "route", "sponsored_qty", "notion_url")] == [None] * 4
    assert fm["products"] == ["trofico-4drops"]
    assert r["notes"]


def test_null_title_and_collected_date(tmp_path):
    stem = "20261209-blog-spspxm123-224054896987"
    put_meta(tmp_path, blog_meta(stem=stem, title=None, date_source="collected", published_at="2026-12-09"))
    fm = fm_of(new_post.new_post(stem, tmp_path)["post"])
    assert fm["title"] is None
    assert fm["date_source"] == "collected"
    assert fm["published_at"] == fm["collected_at"] == date(2026, 12, 9)


@pytest.mark.parametrize("title", [
    '[협찬] 제목: "따옴표" #해시 🫒',
    "[[wiki/influencers/x]] 처럼 보이는 제목",
    'C:\\path\\끝\\',
    "탭\t과 줄바꿈\n과 \u2028 구분자와 \x07 제어문자",
    "- 대시로 시작, 쉼표, {중괄호}, & * ! | > % @ `",
    "null",
    "123",
    "'작은따옴표'",
])
def test_title_round_trip(tmp_path, title):
    put_meta(tmp_path, blog_meta(title=title))
    path = new_post.new_post(BLOG_STEM, tmp_path)["post"]
    fm = fm_of(path)
    assert fm["title"] == title
    assert list(fm) == new_post.POST_KEYS
    line = next(l for l in path.read_text(encoding="utf-8").splitlines() if l.startswith("title: "))
    assert line.startswith('title: "') and line.endswith('"')


def test_body_skeleton_blog(tmp_path):
    put_meta(tmp_path, blog_meta())
    body = body_of(new_post.new_post(BLOG_STEM, tmp_path)["post"])
    heads = re.findall(r"^## (.+)$", body, re.M)
    assert heads == ["요약", "제품 언급과 셀링포인트", "레시피", "먹는 법", "구성 분석", "재활용 포인트", "대표 이미지", "해시태그"]
    assert "| 재료 | 분량 | 비고 |" in body
    assert "| 유형 | 소재 | 위치 | 활용 아이디어 |" in body
    assert "| 문단·이미지 | 내용 |" in body
    assert body.rstrip().endswith("#공복올레샷 #그리스올리브오일 #4DROPS")
    assert "auto:start" not in body


def test_body_flow_header_by_format(tmp_path):
    put_meta(tmp_path, reel_meta())
    body = body_of(new_post.new_post(REEL_STEM, tmp_path)["post"])
    assert "| 장면 | 시각 | 화면 | 자막·음성 |" in body
    assert "## 해시태그" not in body  # 해시태그가 없으면 섹션 생략

    put_meta(tmp_path, carousel_meta())
    body = body_of(new_post.new_post(CAROUSEL_STEM, tmp_path)["post"])
    assert "| 슬라이드 | 화면 | 텍스트 |" in body
    assert "\n## 해시태그\n\n#협찬 #올리브오일\n" in body


def test_scaffold_sections_match_template(tmp_path):
    put_meta(tmp_path, blog_meta())
    body = body_of(new_post.new_post(BLOG_STEM, tmp_path)["post"])
    block = TEMPLATES.read_text(encoding="utf-8").split("### 1.1 골격", 1)[1].split("```markdown", 1)[1].split("```", 1)[0]
    assert re.findall(r"^## .+$", body, re.M) == re.findall(r"^## .+$", block, re.M)


def test_hashtags_keep_original_order_and_duplicates(tmp_path):
    put_meta(tmp_path, blog_meta(hashtags=["공복올레샷", "저산도", "태그영역"]))
    raw = tmp_path / "raw" / "blog" / BLOG_STEM
    (raw / "content.md").write_text("[link: 제목 #가짜](https://x.com/#frag)\n\n본문 https://x.com/#frag 끝\n\n"
                                    "#공복올레샷 #저산도 #공복올레샷\n", encoding="utf-8")
    body = body_of(new_post.new_post(BLOG_STEM, tmp_path)["post"])
    assert body.rstrip().endswith("## 해시태그\n\n#공복올레샷 #저산도 #공복올레샷 #태그영역")


def test_hashtags_from_caption(tmp_path):
    put_meta(tmp_path, carousel_meta())
    raw = tmp_path / "raw" / "insta" / CAROUSEL_STEM
    (raw / "caption.txt").write_text("#협찬 맛있어요 #올리브오일#협찬\n", encoding="utf-8")
    body = body_of(new_post.new_post(CAROUSEL_STEM, tmp_path)["post"])
    assert body.rstrip().endswith("#협찬 #올리브오일 #협찬")


# ---------------------------------------------------------------- 허브


def test_new_hub_blog(tmp_path):
    put_meta(tmp_path, blog_meta())
    r = new_post.new_post(BLOG_STEM, tmp_path)
    hub = tmp_path / "wiki" / "influencers" / "spspxm123.md"
    assert r["hub"] == hub
    text = hub.read_text(encoding="utf-8")
    assert fm_of(hub) == {"type": "influencer", "slug": "spspxm123", "display_name": "이혜민",
                          "handles": {"blog": "spspxm123", "insta": None}}
    assert 'display_name: "이혜민"\nhandles: {blog: spspxm123, insta: null}\n' in text
    assert re.findall(r"^## (.+)$", text, re.M) == ["소개", "스타일 메모", "게시물"]
    assert text.endswith("## 게시물\n<!-- auto:start -->\n_(build_index.py가 생성)_\n<!-- auto:end -->\n")


def test_new_hub_insta_without_notion(tmp_path):
    put_meta(tmp_path, reel_meta())
    new_post.new_post(REEL_STEM, tmp_path)
    hub = tmp_path / "wiki" / "influencers" / "seryun4fun.md"
    assert fm_of(hub) == {"type": "influencer", "slug": "seryun4fun", "display_name": None,
                          "handles": {"blog": None, "insta": "seryun4fun"}}


def test_hub_reuse_by_handle(tmp_path):
    hub = put_hub(tmp_path, "spspxm123", "이혜민", blog="spspxm123", insta="seryun4fun")
    before = hub.read_bytes()
    put_meta(tmp_path, reel_meta())
    r = new_post.new_post(REEL_STEM, tmp_path)
    assert r["hub_action"] == "reuse" and r["hub"] == hub
    assert hub.read_bytes() == before
    assert fm_of(r["post"])["influencer"] == "[[wiki/influencers/spspxm123]]"
    assert sorted(p.name for p in hub.parent.iterdir()) == ["spspxm123.md"]


def test_display_name_collision_blocks_new_hub(tmp_path, capsys):
    put_hub(tmp_path, "spspxm123", "냠냠간단요리-Yum Yum Easy Meal", blog="spspxm123")
    put_meta(tmp_path, carousel_meta())
    assert new_post.main([CAROUSEL_STEM, "--root", str(tmp_path)]) == 1
    err = capsys.readouterr().err
    assert "--influencer spspxm123" in err
    assert not (tmp_path / "wiki" / "influencers" / "easy_meal_.md").exists()
    assert not (tmp_path / "wiki" / "posts").exists()


def test_display_name_collision_other_account_same_platform(tmp_path):
    put_hub(tmp_path, "someone", "냠냠간단요리-Yum Yum Easy Meal", insta="other_account")
    put_meta(tmp_path, carousel_meta())
    with pytest.raises(NewPostError, match="other_account"):
        new_post.new_post(CAROUSEL_STEM, tmp_path)


def test_influencer_option_adds_handle(tmp_path):
    hub = put_hub(tmp_path, "spspxm123", "이혜민", blog="spspxm123")
    before = hub.read_text(encoding="utf-8")
    put_meta(tmp_path, carousel_meta())
    r = new_post.new_post(CAROUSEL_STEM, tmp_path, influencer="spspxm123")
    assert r["hub_action"] == "add-handle"
    after = hub.read_text(encoding="utf-8")
    assert after == before.replace("handles: {blog: spspxm123, insta: null}\n",
                                   "handles: {blog: spspxm123, insta: easy_meal_}\n")
    assert fm_of(r["post"])["influencer"] == "[[wiki/influencers/spspxm123]]"
    # 다시 돌리면 handle로 찾는다
    r2 = new_post.new_post(CAROUSEL_STEM, tmp_path, force=True)
    assert r2["hub_action"] == "reuse" and hub.read_text(encoding="utf-8") == after


def test_influencer_option_block_style_handles(tmp_path):
    d = tmp_path / "wiki" / "influencers"
    d.mkdir(parents=True)
    hub = d / "spspxm123.md"
    hub.write_text("---\ntype: influencer\nslug: spspxm123\ndisplay_name: null\nhandles:\n"
                   "  blog: spspxm123\n  insta: null\n---\n\n## 소개\n본문\n", encoding="utf-8")
    put_meta(tmp_path, carousel_meta())
    new_post.new_post(CAROUSEL_STEM, tmp_path, influencer="spspxm123")
    assert hub.read_text(encoding="utf-8") == ("---\ntype: influencer\nslug: spspxm123\ndisplay_name: null\nhandles:\n"
                                               "  blog: spspxm123\n  insta: easy_meal_\n---\n\n## 소개\n본문\n")


def test_influencer_option_conflicting_handle(tmp_path):
    hub = put_hub(tmp_path, "spspxm123", "이혜민", blog="spspxm123", insta="someone_else")
    before = hub.read_bytes()
    put_meta(tmp_path, carousel_meta())
    with pytest.raises(NewPostError, match="someone_else"):
        new_post.new_post(CAROUSEL_STEM, tmp_path, influencer="spspxm123")
    assert hub.read_bytes() == before
    assert not (tmp_path / "wiki" / "posts").exists()


def test_influencer_option_missing_hub(tmp_path):
    put_meta(tmp_path, carousel_meta())
    with pytest.raises(NewPostError, match="허브가 없다"):
        new_post.new_post(CAROUSEL_STEM, tmp_path, influencer="nobody")


def test_influencer_option_handle_owned_by_other_hub(tmp_path):
    put_hub(tmp_path, "easy_meal_", None, insta="easy_meal_")
    put_hub(tmp_path, "spspxm123", "이혜민", blog="spspxm123")
    put_meta(tmp_path, carousel_meta())
    with pytest.raises(NewPostError, match="easy_meal_"):
        new_post.new_post(CAROUSEL_STEM, tmp_path, influencer="spspxm123")


def test_numeric_handle_is_quoted_string(tmp_path):
    stem = "20251027-blog-12345-224054896987"
    put_meta(tmp_path, blog_meta(stem=stem, handle="12345", notion=None))
    r = new_post.new_post(stem, tmp_path)
    hub_fm = fm_of(r["hub"])
    assert hub_fm["slug"] == "12345" and hub_fm["handles"] == {"blog": "12345", "insta": None}
    assert fm_of(r["post"])["influencer"] == "[[wiki/influencers/12345]]"


# ---------------------------------------------------------------- 덮어쓰기·오류·CLI


def test_refuses_overwrite_without_force(tmp_path):
    put_meta(tmp_path, blog_meta())
    path = new_post.new_post(BLOG_STEM, tmp_path)["post"]
    path.write_text(path.read_text(encoding="utf-8") + "\n손으로 쓴 내용\n", encoding="utf-8")
    with pytest.raises(NewPostError, match="--force"):
        new_post.new_post(BLOG_STEM, tmp_path)
    assert "손으로 쓴 내용" in path.read_text(encoding="utf-8")
    r = new_post.new_post(BLOG_STEM, tmp_path, force=True)
    assert r["post_action"] == "overwrite" and r["hub_action"] == "reuse"
    assert "손으로 쓴 내용" not in path.read_text(encoding="utf-8")


def test_missing_meta_and_bad_stem(tmp_path):
    with pytest.raises(NewPostError, match="meta.json"):
        new_post.new_post(BLOG_STEM, tmp_path)
    with pytest.raises(NewPostError, match="stem"):
        new_post.new_post("20251027-tiktok-x-1", tmp_path)
    with pytest.raises(NewPostError, match="stem"):
        new_post.new_post("blog", tmp_path)


def test_meta_stem_mismatch(tmp_path):
    meta = blog_meta(stem="20251020-blog-spspxm123-224054896987")
    d = tmp_path / "raw" / "blog" / BLOG_STEM
    d.mkdir(parents=True)
    (d / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    with pytest.raises(NewPostError, match="stem"):
        new_post.new_post(BLOG_STEM, tmp_path)


def test_main_output(tmp_path, capsys):
    put_meta(tmp_path, blog_meta())
    assert new_post.main([BLOG_STEM, "--root", str(tmp_path)]) == 0
    out = capsys.readouterr().out
    assert f"생성: wiki/posts/{BLOG_STEM}.md" in out
    assert "허브 생성: wiki/influencers/spspxm123.md" in out
    assert "content_type" in out
    assert new_post.main([BLOG_STEM, "--root", str(tmp_path)]) == 1
    assert "--force" in capsys.readouterr().err


@pytest.mark.parametrize("stem", [BLOG_STEM, REEL_STEM, CAROUSEL_STEM])
def test_real_raw_meta_renders(stem):
    """레포의 실제 meta.json으로 렌더링만 해 본다 (파일은 쓰지 않는다)."""
    platform = stem.split("-")[1]
    meta_path = REPO / "raw" / platform / stem / "meta.json"
    if not meta_path.is_file():
        pytest.skip("raw 아카이브 없음")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    text = new_post.render_post(meta, stem, platform, meta["handle"])
    fm = yaml.safe_load(new_post.split_frontmatter(text)[0])
    assert list(fm) == new_post.POST_KEYS
    assert fm["title"] == meta["title"] and fm["url"] == meta["url"]
    assert fm["published_at"].isoformat() == meta["published_at"]
