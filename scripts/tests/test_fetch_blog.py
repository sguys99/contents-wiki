"""fetch_blog.parse_post 오프라인 테스트.

fixture: 2026-12-09에 받은 실제 모바일 PostView HTML (spspxm123/224054896987).
기대값은 실제 페이지(본문, 게시일 "2025. 10. 27. 8:42", 댓글 11, 페이지 attachmentSetCount image 25)에서 확인했다.
"""

import re
from datetime import date, datetime
from pathlib import Path

import pytest

from fetch_blog import MARKER_RE, count_paragraphs, image_ext, original_image_url, parse_post
from ingest import to_kst_date

HTML = (Path(__file__).parent / "fixtures" / "blog_spspxm123_224054896987.html").read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def post():
    return parse_post(HTML)


def blocks(md):
    return md.strip("\n").split("\n\n")


def test_title_and_date(post):
    assert post["title"] == "엑스트라버진 올리브오일 공복 올리브유 올레샷 트로피코 오일 먹는법"
    assert post["published_at"] == "2025-10-27T08:42:50"
    assert to_kst_date(post["published_at"]) == date(2025, 10, 27)


def test_images(post):
    assert len(post["images"]) == 25
    assert [i["file"] for i in post["images"][:3]] == ["images/001.jpg", "images/002.gif", "images/003.jpg"]
    assert all(i["url"].startswith("https://blogfiles.pstatic.net/") and "?" not in i["url"] for i in post["images"])


def test_first_sentence_and_text(post):
    first = blocks(post["content_md"])[0]
    assert first == "[광고/협찬] 본 글은 제품 제공을 받아 솔직히 작성했습니다."
    assert post["text"].startswith(first)
    assert "협찬" in post["text"]


def test_hashtags_comments_videos(post):
    assert post["hashtags"] == [
        "공복올레샷", "그리스올리브오일", "엑스트라버진", "공복올리브유", "저산도",
        "4DROPS", "Trofico", "아침루틴", "엑스트라버진올리브오일", "저산도올리브오일",
    ]
    assert post["comments"] == 11
    assert len(post["videos"]) == 1
    assert post["videos"][0]["vid"] == "BAD47BF96B12CE30F6C9D7F1347A39E93E12"


def test_content_md_blocks(post):
    md = post["content_md"]
    bs = blocks(md)
    assert "\n\n\n" not in md and md.endswith("\n")
    assert post["title"] not in md  # 제목은 meta에만
    assert "storep-phinf" not in md  # 스티커 제외
    # 원문 문단: 연속된 줄은 한 블록, 줄바꿈 유지
    assert bs[2] == (
        "안녕하세요 혬니에요~\n요즘 들어 아침에 뭘 먹어야\n몸이 덜 피곤할까 고민이 많았는데,\n"
        "그때 알게된 게 바로 공복 올리브유 섭취였어요!"
    )
    # 한 컴포넌트 안 빈 줄은 블록을 나눈다
    i = bs.index("트로피코 올리브오일은 4가지 테루아로\n각기다른 네지역에서 자란 최상급 올리브를 엄선해\n블렌딩하여 만들어졌는데요.")
    assert bs[i + 1].startswith("뿐만아니라 엑스트라버진 기준 0.8%보다도")
    assert "> TROFICO 엑스트라버진 올리브유\n> 500ml, 100ml" in bs  # 인용 + 출처 줄
    assert bs[-1].startswith("#공복올레샷 #그리스올리브오일")


def test_markers_not_paragraphs(post):
    bs = blocks(post["content_md"])
    markers = [b for b in bs if MARKER_RE.match(b)]
    assert markers[:2] == ["![image 001](images/001.jpg)", "![image 002](images/002.gif)"]
    assert sum(b.startswith("![image ") for b in markers) == 25
    assert "[video 01]" in markers
    assert not any(re.search(r"!\[image|\[video \d", b) for b in bs if b not in markers)  # 마커는 단독 블록
    assert post["paragraph_count"] == count_paragraphs(post["content_md"]) == len(bs) - len(markers) == 24


def test_count_paragraphs_card_markers():
    md = "가\n\n![image 001](images/001.png)\n\n[video 01]\n\n[link: 상품](https://x.y)\n\n[map: 장소]\n\n나\n"
    assert count_paragraphs(md) == 2


@pytest.mark.parametrize("src, expected", [
    ("https://mblogthumb-phinf.pstatic.net/MjAy/abc.JPEG/SE-1.jpg?type=w800",
     "https://blogfiles.pstatic.net/MjAy/abc.JPEG/SE-1.jpg"),
    ("https://postfiles.pstatic.net/MjAy/abc.GIF/2102603351.gif?type=w80_blur",
     "https://blogfiles.pstatic.net/MjAy/abc.GIF/2102603351.gif"),
    ("https://mblogthumb-phinf.pstatic.net/MjAy/x.JPEG/900%EF%BC%BF1.jpg",
     "https://blogfiles.pstatic.net/MjAy/x.JPEG/900%EF%BC%BF1.jpg"),
    ("https://storep-phinf.pstatic.net/ogq/original_1.png?type=p100_100",
     "https://storep-phinf.pstatic.net/ogq/original_1.png?type=p100_100"),
])
def test_original_image_url(src, expected):
    assert original_image_url(src) == expected


def test_original_image_url_fallback_form():
    u = "https://mblogthumb-phinf.pstatic.net/a/b.jpg?type=w800"
    assert original_image_url(u, "postfiles.pstatic.net", "type=w966") == "https://postfiles.pstatic.net/a/b.jpg?type=w966"


@pytest.mark.parametrize("url, ext", [
    ("https://x/a.JPEG/b.jpg?type=w800", "jpg"), ("https://x/a.jpeg", "jpg"),
    ("https://x/a.GIF/b.gif", "gif"), ("https://x/b.PNG", "png"), ("https://x/b.webp", "webp"), ("https://x/b", "jpg"),
])
def test_image_ext(url, ext):
    assert image_ext(url) == ext


def _without_add_date(date_text=None):
    html = re.sub(r'\baddDate="\d+"', "", HTML)
    if date_text:
        html = html.replace("2025. 10. 27. 8:42", date_text)
    return html


def test_date_fallback_absolute():
    assert parse_post(_without_add_date())["published_at"] == "2025-10-27T08:42:00"


@pytest.mark.parametrize("text, expected", [
    ("3시간 전", "2026-12-09T11:30:00"), ("25분 전", "2026-12-09T14:05:00"), ("방금 전", "2026-12-09T14:30:00"),
])
def test_date_fallback_relative(text, expected):
    now = datetime(2026, 12, 9, 14, 30)
    assert parse_post(_without_add_date(text), now=now)["published_at"] == expected


def test_no_body_raises():
    with pytest.raises(ValueError):
        parse_post("<html><body><p>삭제된 게시물</p></body></html>")
