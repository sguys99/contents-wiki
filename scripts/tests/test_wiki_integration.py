"""build_index.py·lint_wiki.py 통합 테스트 (plan 3-5).

fixtures/wiki_min은 게시물 2개짜리 최소 Vault다(README 참고). 단위 테스트(test_build_index.py,
test_lint_wiki.py)가 규칙 하나씩을 보는 것과 달리, 여기서는 실제 형식의 Vault 전체에 대해
생성 결과(골든), 깨끗한 lint, 변형 1건당 기대 오류, CLI 종료 코드, new_post → 완성 흐름을 본다.

골든 갱신: UPDATE_GOLDEN=1 uv run pytest scripts/tests/test_wiki_integration.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

import build_index
import ingest
import new_post
from lint_wiki import ERROR, WARN, lint

SCRIPTS = Path(__file__).resolve().parent.parent
FIXTURE = Path(__file__).resolve().parent / "fixtures" / "wiki_min"
EXPECTED = FIXTURE / "expected"

BLOG = "20251020-blog-samplecook-224000000001"
REEL = "20260105-insta-dailyoil.kim-C0aBcDeFgHi"
TODO = "20251101-blog-samplecook-224000000002"  # raw만 있고 위키 미작성
BLOG_MD = f"wiki/posts/{BLOG}.md"
REEL_MD = f"wiki/posts/{REEL}.md"


def read(p: Path) -> str:
    return p.read_bytes().decode("utf-8")


def write(p: Path, text: str) -> None:
    p.write_bytes(text.encode("utf-8"))


def replace_once(path: Path, old: str, new: str) -> None:
    text = read(path)
    assert text.count(old) == 1, f"{path.name}: 변형 대상 문자열이 정확히 1번 나와야 한다: {old!r}"
    write(path, text.replace(old, new))


def rebuild(root: Path) -> None:
    assert build_index.main(["--root", str(root)]) == 0


def codes(findings, level=None):
    return {(f.rule, f.level) for f in findings if level is None or f.level == level}


@pytest.fixture
def vault(tmp_path):
    """커밋된 fixture의 사본 (expected/ 제외). 테스트는 이 사본만 고친다."""
    dst = tmp_path / "vault"
    shutil.copytree(FIXTURE, dst, ignore=shutil.ignore_patterns("expected", "__pycache__"))
    return dst


# ---------------------------------------------------------------- 1. 생성 결과 (골든)

def test_golden_render_all():
    files, warnings = build_index.render_all(FIXTURE)
    assert warnings == []
    if os.environ.get("UPDATE_GOLDEN") == "1":
        for rel, content in files.items():
            for base in (EXPECTED, FIXTURE):
                (base / rel).parent.mkdir(parents=True, exist_ok=True)
                write(base / rel, content)
        pytest.skip("UPDATE_GOLDEN=1: expected/와 fixture 빌드 결과를 갱신함")

    golden = {p.relative_to(EXPECTED).as_posix(): read(p) for p in EXPECTED.rglob("*.md")}
    assert set(files) == set(golden) == {
        "index.md",
        "wiki/influencers/dailyoil.kim.md", "wiki/influencers/samplecook.md",
        "wiki/products/trofico-4drops.md", "wiki/products/vassilakis-eg200.md",
    }
    for rel, content in files.items():
        assert content == golden[rel], f"골든과 다름: {rel} (의도한 변경이면 UPDATE_GOLDEN=1)"
        assert content == read(FIXTURE / rel), f"커밋된 fixture가 빌드 상태가 아님: {rel}"


def test_golden_content_spot_checks():
    index = read(EXPECTED / "index.md")
    assert "- 총 게시물: 2건" in index
    assert "recipe 1 · review 1 · promo 0" in index
    assert f"`{TODO}`" in index  # 위키 미작성
    assert "기록: 1건" in index  # raw/_failed.md 1행
    assert f"| [[wiki/posts/{REEL}\\|260105 dailyoil.kim]] |" in index
    no_label = index.split("## 협찬 표기 없는 게시물", 1)[1].split("\n## ", 1)[0]
    false_part, null_part = no_label.split("### 확인 불가")
    assert "없음" in false_part and REEL not in false_part and REEL in null_part  # 릴스는 disclosure: null
    trofico = read(EXPECTED / "wiki/products/trofico-4drops.md")
    assert f"- 토마토 카프레제 — [[wiki/posts/{BLOG}]]" in trofico
    assert trofico.rstrip().endswith("[^1]: fixture용 요약. 실제 허브는 references 출처 링크를 단다.")
    assert "게시물 1건 · 캠페인 번호: 1 · 경로: 네이버 카페" in read(EXPECTED / "wiki/influencers/samplecook.md")


def test_build_check_detects_stale_and_rebuild_is_idempotent(vault, capsys):
    assert build_index.main(["--check", "--root", str(vault)]) == 0
    replace_once(vault / REEL_MD, "content_type: review", "content_type: info")
    assert build_index.main(["--check", "--root", str(vault)]) == 1
    out = capsys.readouterr().out
    assert "최신 아님: index.md" in out and "최신 아님: wiki/products/vassilakis-eg200.md" in out

    rebuild(vault)
    assert build_index.main(["--check", "--root", str(vault)]) == 0
    snapshot = {p: read(p) for p in vault.rglob("*.md")}
    capsys.readouterr()
    rebuild(vault)
    assert "변경 없음" in capsys.readouterr().out
    assert {p: read(p) for p in vault.rglob("*.md")} == snapshot


# ---------------------------------------------------------------- 2. lint 기준선

def test_lint_clean(vault):
    assert (vault / "README.md").is_file()  # wiki/ 밖 파일은 lint 대상이 아님
    assert lint(vault) == []


# ---------------------------------------------------------------- 3. 변형 1건당 기대 오류

B_IMG = f"raw/blog/{BLOG}/images"

# (id, 파일, 바꿀 문자열 또는 None(파일 삭제), 새 문자열, 재빌드 여부, 기대 (rule, level), 허용 ERROR 규칙)
MUTATIONS = [
    ("L2-missing-key", BLOG_MD, "tags: [카프레제, 토마토, 브런치]\n", "", True, ("L2", ERROR), {"L2"}),
    ("L2-unknown-key", BLOG_MD, "type: post\n", "type: post\nmood: happy\n", True, ("L2", ERROR), {"L2"}),
    ("L3-bad-date", BLOG_MD, "published_at: 2025-10-20", 'published_at: "2025-13-01"', True,
     ("L3", ERROR), {"L3", "L11", "L26"}),
    ("L7-content-type", REEL_MD, "content_type: review", "content_type: vlog", True, ("L7", ERROR), {"L7"}),
    ("L8-unknown-product", REEL_MD, "products: [vassilakis-eg200]", "products: [vassilakis-mg200]", True,
     ("L8", ERROR), {"L8", "L4"}),  # 재빌드한 허브 auto 구역에 없는 제품 링크가 들어가 L4도 남
    ("L9-meta-removed", f"raw/insta/{REEL}/meta.json", None, None, True, ("L9", ERROR), {"L9"}),
    ("L10-unquoted-influencer", REEL_MD, 'influencer: "[[wiki/influencers/dailyoil.kim]]"',
     "influencer: [[wiki/influencers/dailyoil.kim]]", True, ("L10", ERROR), {"L10", "L3"}),
    ("L11-C1-recipe-section-dish", REEL_MD, "## 구성 분석\n", "## 레시피\n1. 참외를 썬다.\n\n## 구성 분석\n", True,
     ("L11", ERROR), {"L11"}),
    ("L11-C1-recipe-dish-null", BLOG_MD, 'dish: "토마토 카프레제"', "dish: null", True, ("L11", ERROR), {"L11"}),
    ("L11-C5-stem-date", BLOG_MD, "published_at: 2025-10-20", "published_at: 2025-10-21", True,
     ("L11", ERROR), {"L11", "L26"}),
    ("L11-C8-notion-null", BLOG_MD, "notion_url: https://app.notion.com/p/0123456789abcdef0123456789abcdef",
     "notion_url: null", True, ("L11", ERROR), {"L11"}),
    ("L5-missing-image", BLOG_MD, f"![[{B_IMG}/003.jpg]]", f"![[{B_IMG}/009.jpg]]", True, ("L5", ERROR), {"L5"}),
    ("L4-broken-post-link", BLOG_MD, "## 요약\n", "## 요약\n관련 글 [[wiki/posts/20990101-blog-nobody-1]]\n", True,
     ("L4", ERROR), {"L4"}),
    ("L19-not-rebuilt", REEL_MD, "content_type: review", "content_type: info", False, ("L19", ERROR), {"L19"}),
    ("L20-duplicate-markers", "wiki/products/trofico-4drops.md", "## 게시물과 레시피\n<!-- auto:start -->\n",
     "## 게시물과 레시피\n<!-- auto:start -->\n<!-- auto:end -->\n<!-- auto:start -->\n", True,
     ("L20", ERROR), {"L20"}),
    ("L22-missing-summary", BLOG_MD, "## 요약\n", "## 개요\n", True, ("L22", ERROR), {"L22"}),
    ("L24-table-pipe", BLOG_MD, "images/001.jpg\\|이미지 001]]", "images/001.jpg|이미지 001]]", True, ("L24", ERROR), {"L24"}),
    ("L24-table-no-alias", BLOG_MD, "images/001.jpg\\|이미지 001]]", "images/001.jpg]]", True, ("L24", WARN), set()),
    ("L27-quote-typo", BLOG_MD, '> "뚜껑 열자마자', '> "뚜껑을 열자마자', True, ("L27", ERROR), {"L27"}),
    ("L27-multiline-quote", BLOG_MD, "> 제일 맛있더라구요", "> 제일 맛있더라고요", True, ("L27", ERROR), {"L27"}),
    ("L27-copy-location", REEL_MD, "알싸해요\" | 캡션 3줄 |", "알싸해요\" | 캡션 1줄 |", True, ("L27", ERROR), {"L27"}),
    ("L28-hashtag-order", BLOG_MD, "#카프레제 #올리브오일", "#올리브오일 #카프레제", True, ("L28", WARN), set()),
    ("L24-short-link", BLOG_MD, "[[wiki/products/trofico-4drops]] (본문 2문단에서 확인)",
     "[[trofico-4drops]] (본문 2문단에서 확인)", True, ("L24", ERROR), {"L24"}),
    ("L25-claude-md-drift", "CLAUDE.md", "| `info` | 건강·식품 정보 전달 중심 |\n", "", True, ("L25", ERROR), {"L25"}),
    ("L12-products-vs-notion", BLOG_MD, "products: [trofico-4drops]", "products: [trofico-4drops, vassilakis-eg200]",
     True, ("L12", WARN), set()),
    ("L26-title-warn", REEL_MD, 'title: "EG200 하나로 끝나는 아침 루틴"', 'title: "다른 제목"', True, ("L26", WARN), set()),
    ("L26-url-error", REEL_MD, "url: https://www.instagram.com/reel/C0aBcDeFgHi/",
     "url: https://www.instagram.com/reel/C0aBcDeFgHj/", True, ("L26", ERROR), {"L26"}),
]


@pytest.mark.parametrize("rel,old,new,do_build,expected,allowed",
                         [m[1:] for m in MUTATIONS], ids=[m[0] for m in MUTATIONS])
def test_mutation_detected(vault, rel, old, new, do_build, expected, allowed):
    path = vault / rel
    if old is None:
        path.unlink()
    else:
        replace_once(path, old, new)
    if do_build:
        rebuild(vault)
    findings = lint(vault)
    assert expected in codes(findings), "\n".join(map(str, findings))
    stray = {f.rule for f in findings if f.level == ERROR} - allowed
    assert not stray, "\n".join(map(str, findings))


def test_mutation_messages_name_condition(vault):
    replace_once(vault / BLOG_MD, "notion_url: https://app.notion.com/p/0123456789abcdef0123456789abcdef",
                 "notion_url: null")
    rebuild(vault)
    findings = lint(vault)
    assert any(f.rule == "L11" and f.message.startswith("C8") for f in findings)
    assert ("L26", WARN) in codes(findings)


# ---------------------------------------------------------------- 4. CLI 종단

def run(script: str, *args) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(SCRIPTS / script), *args],
                          capture_output=True, text=True, encoding="utf-8")


def test_cli_end_to_end(vault):
    r = run("build_index.py", "--root", str(vault))
    assert r.returncode == 0 and "변경 없음" in r.stdout
    r = run("lint_wiki.py", "--root", str(vault), "--strict")
    assert r.returncode == 0, r.stdout
    assert r.stdout.strip().splitlines()[-1] == "오류 0 · 경고 0"

    replace_once(vault / REEL_MD, "content_type: review", "content_type: vlog")
    r = run("build_index.py", "--root", str(vault), "--check")
    assert r.returncode == 1
    r = run("lint_wiki.py", "--root", str(vault))
    assert r.returncode == 1
    lines = r.stdout.strip().splitlines()
    assert any(line.startswith(f"ERROR L7 {REEL_MD}:") for line in lines)
    assert lines[-1].startswith("오류 ") and not lines[-1].startswith("오류 0 ")


def test_cli_strict_fails_on_warning(vault):
    replace_once(vault / REEL_MD, 'title: "EG200 하나로 끝나는 아침 루틴"', 'title: "다른 제목"')
    assert run("build_index.py", "--root", str(vault)).returncode == 0  # title은 index 요리/주제 칸에 쓰임
    assert run("lint_wiki.py", "--root", str(vault)).returncode == 0
    r = run("lint_wiki.py", "--root", str(vault), "--strict")
    assert r.returncode == 1 and r.stdout.strip().splitlines()[-1] == "오류 0 · 경고 1"


# ---------------------------------------------------------------- 5. new_post 골격 → 완성

TODO_BODY = f"""## 요약
samplecook이 공복에 4DROPS를 한 달 먹은 후기다. 첫 주, 2주차, 한 달 차 소감을 순서대로 적는다.

## 제품 언급과 셀링포인트
[[wiki/products/trofico-4drops]] (본문 1문단에서 확인)

**맛이 부드럽다**
> "생각보다 목넘김이 부드러워요" (본문 2문단)

## 구성 분석
- 훅: 제목 + 첫 문단, 첫 이미지는 아침 식탁 위 병(이미지 001)

| 문단·이미지 | 내용 |
|---|---|
| 1~2문단, 이미지 001 | 제품 소개와 첫 주 소감 |
| 3~5문단, 이미지 002~003 | 한 달 차 정리 |

- CTA: 없음
- 길이·분량: 5문단, 이미지 3장

## 재활용 포인트
| 유형 | 소재 | 위치 | 활용 아이디어 |
|---|---|---|---|
| 이미지 | 아침 식탁 위 병 | [[raw/blog/{TODO}/images/001.jpg\\|이미지 001]] | 캐러셀 커버 |
| 카피 | "생각보다 목넘김이 부드러워요" | 본문 2문단 | 광고 소재 헤드라인 |
| 구성 | 기간별 소감 흐름 | 흐름 표 1~5문단 | 후기형 블로그 구조 |

## 대표 이미지
![[raw/blog/{TODO}/images/001.jpg]]
![[raw/blog/{TODO}/images/002.jpg]]
![[raw/blog/{TODO}/images/003.jpg]]

## 해시태그
#공복올리브오일
"""


def test_new_post_scaffold_then_complete(vault):
    images = vault / "raw" / "blog" / TODO / "images"
    images.mkdir()
    for n in ("001", "002", "003"):
        (images / f"{n}.jpg").write_bytes(b"placeholder\n")

    res = new_post.new_post(TODO, root=vault)
    assert res["hub_action"] == "reuse" and res["hub"].name == "samplecook.md"
    rel = f"wiki/posts/{TODO}.md"
    mine = codes([f for f in lint(vault) if f.path == rel], ERROR)
    assert {("L3", ERROR), ("L22", ERROR)} <= mine

    text = read(vault / rel)
    fm = text.split("\n---\n", 1)[0] + "\n---\n"
    fm = "\n".join(line for line in fm.splitlines() if not line.startswith("# ")) + "\n"
    fm = fm.replace("short_title: null", 'short_title: "공복 올레샷"')
    fm = fm.replace("content_type: null", "content_type: review").replace("tags: []", "tags: [공복, 올레샷]")
    write(vault / rel, fm + "\n" + TODO_BODY)
    rebuild(vault)
    assert lint(vault) == []
    assert f"[[wiki/posts/{TODO}\\|251101 samplecook]]" in read(vault / "wiki/influencers/samplecook.md")
    assert f"`{TODO}`" not in read(vault / "index.md")  # 위키 미작성에서 빠짐


# ---------------------------------------------------------------- 6. Notion 이름 (이스케이프 해제 → 하류)

def put_blog(vault, handle, postid, notion_name):
    """TODO 아카이브를 다른 계정·이름의 게시물로 복제한다. Notion 행은 ingest와 같은 함수로 옮긴다."""
    src = vault / "raw" / "blog" / TODO
    stem = f"20251101-blog-{handle}-{postid}"
    dst = src.with_name(stem)
    shutil.copytree(src, dst)
    (dst / "images").mkdir()
    for n in ("001", "002", "003"):
        (dst / "images" / f"{n}.jpg").write_bytes(b"placeholder\n")
    meta = json.loads(read(dst / "meta.json"))
    meta |= {"stem": stem, "handle": handle, "postid": postid, "source_url": f"https://blog.naver.com/{handle}/{postid}",
             "url": f"https://m.blog.naver.com/PostView.naver?blogId={handle}&logNo={postid}",
             "notion": ingest.parse_notion_meta({"이름/채널": notion_name, "번호": 3, "게시물 유형": "블로그",
                                                 "경로": "네이버 카페", "협찬 수량": 1, "협찬 제품 태그": "[\"트로피코\"]",
                                                 "url": meta["notion"]["notion_url"]})}
    write(dst / "meta.json", json.dumps(meta, ensure_ascii=False))
    return stem


def complete_post(vault, stem):
    """new_post 골격의 판단 키와 본문을 채운다."""
    path = vault / f"wiki/posts/{stem}.md"
    fm = read(path).split("\n---\n", 1)[0] + "\n---\n"
    fm = "\n".join(line for line in fm.splitlines() if not line.startswith("# ")) + "\n"
    fm = fm.replace("short_title: null", 'short_title: "공복 올레샷"')
    fm = fm.replace("content_type: null", "content_type: review").replace("tags: []", "tags: [공복, 올레샷]")
    write(path, fm + "\n" + TODO_BODY.replace(TODO, stem))


@pytest.mark.parametrize("handle, notion_name, name", [
    ("dalcom_cat", r"dalcom\_cat", "dalcom_cat"),
    ("easy_meal_", r"easy\_meal\_", "easy_meal_"),
    ("quickmeal", r"쉬운요리 \| 5분집밥 \| 가족요리", "쉬운요리 | 5분집밥 | 가족요리"),
    ("spoonb", "스푼비 : 리빙 & 먹로그", "스푼비 : 리빙 & 먹로그"),
    ("byobyo", "맛잘알 뵤뵤의 간편레시피ෆ", "맛잘알 뵤뵤의 간편레시피ෆ"),
    ("quoted", r"\[맛집\] \"냠냠\" \#1 \\o/", r'[맛집] "냠냠" #1 \o/'),
])
def test_notion_name_through_pipeline(vault, handle, notion_name, name):
    stem = put_blog(vault, handle, "224000000003", notion_name)
    res = new_post.new_post(stem, root=vault)
    assert res["hub_action"] == "create" and res["hub"].name == f"{handle}.md"
    assert new_post.read_frontmatter(res["hub"])["display_name"] == name
    write(res["hub"], read(res["hub"]).replace("## 소개\n", f"## 소개\n블로그. ([[wiki/posts/{stem}]])\n"))
    complete_post(vault, stem)
    rebuild(vault)
    assert lint(vault) == []

    # 표에는 이름이 아니라 slug가 들어가므로 이름의 `|`·`_`가 칸을 깨지 않는다
    index = read(vault / "index.md")
    table = index.split("\n## 게시물\n", 1)[1].split("\n## ", 1)[0]
    rows = [ln for ln in table.splitlines() if f"[[wiki/influencers/{handle}\\|{handle}]]" in ln]
    assert len(rows) == 1 and len(re.split(r"(?<!\\)\|", rows[0])) == 8 + 2
    assert name == handle or name not in index


def test_same_handle_with_different_notion_names_shares_hub(vault):
    first = new_post.new_post(put_blog(vault, "spoonb", "224000000003", "스푼비 : 리빙 & 먹로그"), root=vault)
    hub = read(first["hub"])
    second = new_post.new_post(put_blog(vault, "spoonb", "224000000004", "스푼비:리빙& 먹로그"), root=vault)
    assert (first["hub_action"], second["hub_action"]) == ("create", "reuse")
    assert second["hub"] == first["hub"] and read(second["hub"]) == hub  # 처음 이름 유지
    rebuild(vault)
    assert read(first["hub"]).count("| 2025-11-01 |") == 2
