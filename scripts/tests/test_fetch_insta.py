"""fetch_insta 오프라인 테스트. 네트워크 없음: run_tool을 가짜로 바꿔 도구 출력 파일을 직접 만든다.
메타데이터 키·값 형태는 2026-12-09 실제 수집(gallery-dl 1.32.22 캐러셀 DTR3GVDk1C7, yt-dlp 2026.12.06 릴스
DVjAB4bkXI8)의 source/*.json에서 가져왔다. 계정명·캡션은 가짜."""

import json
import subprocess
from datetime import date

import pytest

import fetch_insta as fi
from ingest import to_kst_date

CAPTION = "\n  바나플레이스 올리브오일로 만든 샐러드 🥗\n둘째 줄\n\n#올리브오일 #협찬 #salad #올리브오일"

GDL_POST = {  # gallery-dl --write-metadata 파일별 JSON 공통 부분 (실측 키)
    "category": "instagram", "subcategory": "post", "post_shortcode": "DTR3GVDk1C7",
    "post_url": "https://www.instagram.com/p/DTR3GVDk1C7/", "sidecar_shortcode": "DTR3GVDk1C7",
    "username": "Sample.Cook", "fullname": "샘플 쿡", "description": CAPTION, "tags": ["#협찬"],
    "date": "2026-01-09 16:29:58", "post_date": "2026-01-09 16:30:00", "likes": 321, "liked": False,
    "type": "post", "count": 5,  # count에는 받지 않는 배경음악 항목이 1개 더 들어 있다 (실측 6장 + 1)
    "audio_title": "Original audio",
}

YTDLP_REEL = {  # yt-dlp --write-info-json (릴스, 실측 키). 인스타 릴스에는 view_count가 없었다
    "id": "DVjAB4bkXI8", "channel": "Sample.Cook", "uploader": "샘플 쿡", "uploader_id": "123",
    "description": CAPTION, "title": "Video by Sample.Cook",
    "timestamp": 1767976200, "upload_date": "20260109", "like_count": 50, "comment_count": 7,
    "duration": 21.3, "width": 720, "height": 1280, "format_id": "dash-1v+dash-2a",
    "http_headers": {"Referer": "https://www.instagram.com/", "Cookie": "sessionid=SECRET; csrftoken=x"},
    "cookies": "sessionid=SECRET; Domain=.instagram.com",
    "formats": [{"format_id": "dash-1", "url": "https://cdn/x.mp4", "http_headers": {"Cookie": "sessionid=SECRET"}}],
    "requested_downloads": [{"filepath": "/Users/someone/.work/01.mp4"}],
    "_filename": "/Users/someone/.work/01.mp4",
}


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setenv("INSTA_NO_SLEEP", "1")
    monkeypatch.setenv("INSTA_SKIP_SESSION_CHECK", "1")


def fake_tool(files: dict, calls: list, fail: Exception | None = None):
    """files: {파일명: bytes | dict(JSON)}. cmd의 -D(gallery-dl)/-P(yt-dlp) 폴더에 쓴다."""
    def run(cmd, benign=None):
        calls.append(cmd[2])
        if fail:
            raise fail
        work = cmd[cmd.index("-D" if "-D" in cmd else "-P") + 1]
        for name, body in files.items():
            data = json.dumps(body).encode() if isinstance(body, dict) else body
            (fi.Path(work) / name).write_bytes(data)
    return run


def gdl_carousel():
    files = {}
    for n, ext, w in [(1, "webp", 1440), (2, "mp4", 720), (2, "jpg", 1080), (3, "webp", 1440), (4, "webp", 1440)]:
        files[f"{n:02d}.{ext}"] = b"x"
        files[f"{n:02d}.{ext}.json"] = {**GDL_POST, "num": n, "extension": ext, "width": w, "height": w,
                                        "width_original": w, "height_original": w,
                                        "video_url": "https://cdn/v.mp4" if ext == "mp4" else None,
                                        "_http_headers": {"User-Agent": "Mozilla/5.0"}}
    return files


def test_decide_format():
    img, vid = {"image": "a", "video": None}, {"image": "a", "video": "v"}
    assert fi.decide_format({1: img, 2: vid}) == "carousel"
    assert fi.decide_format({1: vid}) == "reel"
    assert fi.decide_format({1: img}) == "single-image"


def test_caption_title_and_hashtags():
    assert fi.caption_title(CAPTION) == "바나플레이스 올리브오일로 만든 샐러드 🥗"
    assert fi.caption_title("") is None and fi.caption_title(None) is None
    assert fi.hashtags(CAPTION) == ["올리브오일", "협찬", "salad"]
    assert fi.hashtags("") == []


def test_gallery_dl_date_is_utc():
    post = fi.post_from_gallery_dl([GDL_POST])
    # 2026-01-09 16:30 UTC = 2026-01-10 01:30 KST. naive 문자열을 그대로 넘기면 ingest가 KST로 읽어 하루 어긋난다
    assert to_kst_date(post["published_at"]) == date(2026, 1, 10)
    # 실측: DTR3GVDk1C7 post_date "2026-01-09 05:59:44" (UTC) → KST 14:59, 같은 날
    assert to_kst_date(fi.post_from_gallery_dl([{"post_date": "2026-01-09 05:59:44"}])["published_at"]) == date(2026, 1, 9)
    assert post | {"published_at": 0} == {"username": "Sample.Cook", "caption": CAPTION, "published_at": 0,
                                          "likes": 321, "comments": None, "views": None, "duration": None}


def test_ytdlp_mapping():
    post = fi.post_from_ytdlp([YTDLP_REEL])
    assert to_kst_date(post["published_at"]) == date(2026, 1, 10)
    assert (post["likes"], post["comments"], post["views"], post["duration"]) == (50, 7, None, 21.3)
    assert fi.post_from_ytdlp([{**YTDLP_REEL, "view_count": 99}])["views"] == 99


def test_fetch_carousel_layout(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(fi, "run_tool", fake_tool(gdl_carousel(), calls))
    got = fi.fetch({"url": "https://www.instagram.com/p/DTR3GVDk1C7/", "url_kind": "p"}, tmp_path)

    assert calls == ["gallery_dl"]
    names = sorted(p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*") if p.is_file())
    assert names == ["caption.txt", "images/01.webp", "images/02.jpg", "images/03.webp", "images/04.webp",
                     "slide-02/video.mp4", "source/gallery-dl.json"]
    assert (tmp_path / "caption.txt").read_text(encoding="utf-8") == CAPTION
    src = json.loads((tmp_path / "source/gallery-dl.json").read_text(encoding="utf-8"))
    assert len(src) == 5 and all("_http_headers" not in m for m in src)

    assert got["handle"] == "sample.cook"
    assert got["format"] == "carousel"
    assert (got["slide_count"], got["video_slides"]) == (4, [2])
    assert got["metrics"] == {"likes": 321, "comments": None, "views": None}
    assert got["extraction"]["tool"] == "gallery-dl" and got["extraction"]["tier"] == 1
    assert got["title"] == "바나플레이스 올리브오일로 만든 샐러드 🥗"
    assert got["text"] == got["caption"] == CAPTION and "duration" not in got


def test_fetch_reel_strips_secrets(tmp_path, monkeypatch):
    calls = []
    files = {"01.mp4": b"v", "01.jpg": b"i", "post.info.json": YTDLP_REEL}
    monkeypatch.setattr(fi, "run_tool", fake_tool(files, calls))
    got = fi.fetch({"url": "https://www.instagram.com/reel/DVjAB4bkXI8/", "url_kind": "reel"}, tmp_path)

    assert calls == ["yt_dlp"]
    assert sorted(p.name for p in tmp_path.iterdir()) == ["caption.txt", "cover.jpg", "source", "video.mp4"]
    text = (tmp_path / "source/yt-dlp.json").read_text(encoding="utf-8")
    for bad in ("sessionid", "Cookie", "http_headers", "/Users/someone"):
        assert bad not in text
    assert json.loads(text)[0]["formats"][0] == {"format_id": "dash-1", "url": "https://cdn/x.mp4"}
    assert got["format"] == "reel" and got["duration"] == 21.3
    assert got["metrics"] == {"likes": 50, "comments": 7, "views": None}
    assert "slide_count" not in got


def test_fetch_single_image(tmp_path, monkeypatch):
    files = {"01.jpg": b"i", "01.jpg.json": {**GDL_POST, "num": 1, "description": ""}}
    monkeypatch.setattr(fi, "run_tool", fake_tool(files, []))
    got = fi.fetch({"url": "u", "url_kind": "p"}, tmp_path)
    assert got["format"] == "single-image" and got["slide_count"] == 1 and got["video_slides"] == []
    assert got["title"] is None and (tmp_path / "caption.txt").read_text() == ""
    assert (tmp_path / "images/01.jpg").is_file()


def test_fallback_to_next_tier(tmp_path, monkeypatch):
    calls = []
    ok = fake_tool({"01.jpg": b"i", "02.jpg": b"i", "post.info.json": {**YTDLP_REEL, "_type": "playlist"}}, calls)
    bad = fake_tool({}, calls, fail=RuntimeError("gallery_dl 실패 (4)"))
    monkeypatch.setattr(fi, "run_tool", lambda cmd, benign=None: (bad if cmd[2] == "gallery_dl" else ok)(cmd, benign))
    got = fi.fetch({"url": "u", "url_kind": "p"}, tmp_path)
    assert calls == ["gallery_dl", "yt_dlp"]
    assert got["extraction"]["tier"] == 2 and got["extraction"]["tool"] == "yt-dlp"
    assert "tier 1 gallery-dl 실패" in got["extraction"]["notes"][0]
    assert got["format"] == "carousel" and got["metrics"]["views"] is None
    assert not (tmp_path / ".work").exists()


def test_blocked_stops_without_fallback(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(fi, "run_tool", fake_tool({}, calls, fail=fi.InstaBlocked("login required")))
    with pytest.raises(fi.InstaBlocked):
        fi.fetch({"url": "u", "url_kind": "p"}, tmp_path)
    assert calls == ["gallery_dl"]


def test_all_tiers_fail(tmp_path, monkeypatch):
    monkeypatch.setattr(fi, "run_tool", fake_tool({}, []))  # 아무것도 안 받음
    with pytest.raises(RuntimeError, match="tier 3 playwright"):
        fi.fetch({"url": "u", "url_kind": "p"}, tmp_path)
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("text", [
    "[instagram][error] HttpError: '401 Unauthorized' for 'https://www.instagram.com/api/v1/media/1/info/'",
    "ERROR: [Instagram] X: HTTP Error 429: Too Many Requests",
    "ERROR: [Instagram] X: Requested content is not available, rate-limit reached or login required",
    '{"message": "checkpoint_required"}',
    "Please wait a few minutes before you try again.",
    "WARNING: cannot decrypt v10 cookies: no key found",
])
def test_blocked_reason_positive(text):
    assert fi.blocked_reason("ok line\n" + text)


@pytest.mark.parametrize("text", [
    "[cookies][info] Extracted 947 cookies from Chrome",
    "[download] Destination: /tmp/.work/01.mp4\n[info] Writing video thumbnail 01 to: 01.jpg",
    "",
])
def test_blocked_reason_negative(text):
    assert fi.blocked_reason(text) is None


def test_run_tool_benign_and_blocked(monkeypatch):
    def proc(code, err):
        return lambda *a, **k: subprocess.CompletedProcess(a[0], code, "", err)

    cmd = ["py", "-m", "yt_dlp"]
    monkeypatch.setattr(fi.subprocess, "run", proc(1, "ERROR: [Instagram] A: No video formats found!"))
    fi.run_tool(cmd, benign=r"No video formats found")
    with pytest.raises(RuntimeError):
        fi.run_tool(cmd)
    monkeypatch.setattr(fi.subprocess, "run", proc(1, "ERROR: [Instagram] A: Unable to download"))
    with pytest.raises(RuntimeError):
        fi.run_tool(cmd, benign=r"No video formats found")
    monkeypatch.setattr(fi.subprocess, "run", proc(0, "HTTP Error 429: Too Many Requests"))
    with pytest.raises(fi.InstaBlocked):
        fi.run_tool(cmd)


def test_dump_source_refuses_leftover_secret():
    with pytest.raises(RuntimeError):
        fi.dump_source([{"note": "sessionid=abc"}])


def test_cookies_pinned_to_default_profile(tmp_path, monkeypatch):
    """프로필을 빼면 도구가 가장 최근에 쓴 프로필(다른 계정일 수 있음)의 쿠키를 고른다."""
    import yt_dlp.cookies

    calls, seen = [], []
    monkeypatch.setattr(fi, "run_tool", lambda cmd, benign=None: calls.append(cmd))
    fi.run_gallery_dl("https://www.instagram.com/p/A/", tmp_path)
    fi.run_ytdlp("https://www.instagram.com/p/A/", tmp_path)
    for cmd in calls:
        assert cmd[cmd.index("--cookies-from-browser") + 1] == f"chrome:{fi.CHROME_PROFILE}"
    assert len(calls) == 2 and fi.CHROME_PROFILE.endswith("/Chrome/Default")

    monkeypatch.delenv("INSTA_SKIP_SESSION_CHECK", raising=False)
    monkeypatch.setattr(fi, "_session_ok", False)
    monkeypatch.setattr(yt_dlp.cookies, "extract_cookies_from_browser", lambda *a: seen.append(a) or [])
    with pytest.raises(fi.InstaBlocked):
        fi.check_session()
    assert seen == [("chrome", fi.CHROME_PROFILE)]
