"""check_draft.py: create-content 초안 폴더 점검 (D0~D4 + lint_wiki L29·링크 재사용)."""
import shutil
from pathlib import Path

import pytest

import check_draft
from lint_wiki import ERROR, WARN

FIXTURE = Path(__file__).parent / "fixtures" / "wiki_min"
BLOG = "20251020-blog-samplecook-224000000001"
REEL = "20260105-insta-dailyoil.kim-C0aBcDeFgHi"

TERMS = """# 목록

설명 줄. - `무시` 이 줄은 절 밖이라 읽지 않는다

## 금지 (건강 효능)

- `항산화` — 건강 효능
- `확인 필요` — 메모가 따라 들어옴

## 주의 (문맥 확인)

- `공복` — 먹는 법으로만
- `FDA` — 영문 대소문자 무시 확인용

## 다른 절

- `카프레제` — 목록 절이 아니라 읽지 않는다
"""

HOOKS = """---
type: overview
title: "훅·카피 모음"
updated_at: 2026-12-11
sources: [20251020-blog-samplecook-224000000001]
---

## 쓰지 않을 표현
| 원문 | 위치 | 게시물 | 이유 |
|---|---|---|---|
| "가열 없이 마지막에 둘러주는 게" | 본문 4문단 | [[wiki/posts/20251020-blog-samplecook-224000000001\\|251020 samplecook]] | 테스트용 |
"""

DRAFT = f"""---
type: draft
output: carousel
products: [vassilakis-eg200]
created_at: 2026-12-11
status: draft
handoff: fallback
---

## 슬라이드

1. 커버: 첫 수확의 향
2. 후기: "뚜껑 열자마자 풀향이 확 올라와서 놀랐어요" (본문 3문단, [[wiki/posts/{BLOG}]])

> "목 끝이 알싸해요" (캡션 3줄, [[wiki/posts/{REEL}]])

이미지: ![[raw/blog/{BLOG}/images/001.jpg]]
"""

SOURCES = f"""---
type: draft-sources
---

## 인용
| 원문 | 위치 | 게시물 | 쓴 곳 |
|---|---|---|---|
| "뚜껑 열자마자 풀향이 확 올라와서 놀랐어요" | 본문 3문단 | [[wiki/posts/{BLOG}\\|251020 samplecook]] | 슬라이드 2 |
| "목 끝이 알싸해요" | 캡션 3줄 | [[wiki/posts/{REEL}\\|260105 dailyoil.kim]] | 슬라이드 2 |

## 제품 사실
- 제품 허브: [[wiki/products/vassilakis-eg200]]
- 건강 효능 표현(항산화)은 빼고 썼다
"""


@pytest.fixture
def vault(tmp_path):
    root = tmp_path / "vault"
    shutil.copytree(FIXTURE, root, ignore=shutil.ignore_patterns("expected"))
    terms = root / check_draft.DEFAULT_TERMS
    terms.parent.mkdir(parents=True)
    terms.write_text(TERMS, encoding="utf-8")
    (root / "wiki/overviews").mkdir(exist_ok=True)
    (root / check_draft.HOOKS_PAGE).write_text(HOOKS, encoding="utf-8")
    folder = root / "outputs/20261211-carousel-vassilakis-eg200"
    folder.mkdir(parents=True)
    (folder / "draft.md").write_text(DRAFT, encoding="utf-8")
    (folder / "sources.md").write_text(SOURCES, encoding="utf-8")
    return root, folder


def run(root, folder, **kw):
    return check_draft.check(root, [folder], **kw)


def rules(findings, level=None):
    return [f.rule for f in findings if level is None or f.level == level]


def test_clean_folder_passes(vault):
    root, folder = vault
    assert run(root, folder) == []


def test_load_terms_reads_only_list_sections(vault):
    root, _ = vault
    terms = check_draft.load_terms(root / check_draft.DEFAULT_TERMS)
    assert [t for t, _ in terms["금지"]] == ["항산화", "확인 필요"]
    assert [t for t, _ in terms["주의"]] == ["공복", "FDA"]


def test_missing_sources_and_bad_frontmatter(vault):
    root, folder = vault
    (folder / "sources.md").unlink()
    d = folder / "draft.md"
    d.write_text(DRAFT.replace("output: carousel", "output: tiktok").replace("vassilakis-eg200]", "no-such]"),
                 encoding="utf-8")
    msgs = [f.message for f in run(root, folder) if f.rule == "D0"]
    assert any("파일이 없다" in m for m in msgs)
    assert any("tiktok" in m for m in msgs)
    assert any("no-such" in m for m in msgs)


def test_quote_mismatch_is_l29_error(vault):
    root, folder = vault
    d = folder / "draft.md"
    d.write_text(d.read_text(encoding="utf-8").replace("2. 후기: \"뚜껑 열자마자 풀향이", "2. 후기: \"뚜껑 열자마자 풀 향이"),
                 encoding="utf-8")
    f = run(root, folder)
    assert rules(f, ERROR) == ["L29"]
    assert "draft.md" in f[0].path


def test_quote_without_post_link_warns(vault):
    root, folder = vault
    d = folder / "draft.md"
    d.write_text(d.read_text(encoding="utf-8").replace(f"(캡션 3줄, [[wiki/posts/{REEL}]])", "(캡션 3줄)"), encoding="utf-8")
    assert "L29" in rules(run(root, folder), WARN)


def test_broken_links(vault):
    root, folder = vault
    d = folder / "draft.md"
    text = d.read_text(encoding="utf-8").replace("images/001.jpg", "images/099.jpg")
    d.write_text(text + "\n[[wiki/products/nope]] [[raw-only]]\n", encoding="utf-8")
    assert sorted(rules(run(root, folder), ERROR)) == ["L24", "L4", "L5"]


def test_banned_and_caution_terms(vault):
    root, folder = vault
    (folder / "caption.txt").write_text("공복에 한 스푼, 항산화까지\nfda 표기\n확인 필요", encoding="utf-8")
    f = run(root, folder)
    errs = [x for x in f if x.rule == "D1"]
    warns = [x for x in f if x.rule == "D2"]
    assert len(errs) == 2 and all(x.path.endswith("caption.txt") for x in errs)
    assert sorted(x.message.split("`")[1] for x in warns) == ["FDA", "공복"]


def test_sources_md_is_exempt_from_terms(vault):
    root, folder = vault
    assert "항산화" in (folder / "sources.md").read_text(encoding="utf-8")
    assert not [x for x in run(root, folder) if x.rule in ("D1", "D2")]


def test_avoid_list_sentence(vault):
    root, folder = vault
    (folder / "caption.txt").write_text("가열 없이 마지막에\n둘러주는 게 좋아요", encoding="utf-8")
    f = run(root, folder)
    assert rules(f) == ["D3"] and "쓰지 않을 표현" in f[0].message


def test_draft_post_missing_from_sources(vault):
    root, folder = vault
    s = folder / "sources.md"
    s.write_text(s.read_text(encoding="utf-8").replace(f"[[wiki/posts/{REEL}\\|260105 dailyoil.kim]]", "-"),
                 encoding="utf-8")
    f = run(root, folder)
    assert rules(f, ERROR) == ["D4"] and REEL in [x for x in f if x.rule == "D4"][0].message
    assert rules(f, WARN) == ["L29"]  # 그 행은 게시물 링크가 없어 대조하지 못했다는 경고도 난다


def test_cli_exit_codes(vault, capsys):
    root, folder = vault
    assert check_draft.main([str(folder), "--root", str(root)]) == 0
    (folder / "caption.txt").write_text("공복 루틴", encoding="utf-8")
    assert check_draft.main([str(folder), "--root", str(root)]) == 0
    assert check_draft.main([str(folder), "--root", str(root), "--strict"]) == 1
    (folder / "caption.txt").write_text("항산화", encoding="utf-8")
    assert check_draft.main([str(folder), "--root", str(root)]) == 1
    assert "오류 1 · 경고 0" in capsys.readouterr().out


def test_folder_outside_root(vault, tmp_path):
    root, _ = vault
    other = tmp_path / "elsewhere"
    other.mkdir()
    assert rules(check_draft.check(root, [other])) == ["D0"]
