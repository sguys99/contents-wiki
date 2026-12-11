import json
from datetime import date

import pytest

import ingest

BLOG = "https://m.blog.naver.com/PostView.naver?blogId={}&logNo={}"

URL_CASES = [
    # Notion 실제 링크
    ("https://blog.naver.com/spspxm123/224054896987", "blog", "spspxm123", "224054896987", "blog",
     BLOG.format("spspxm123", "224054896987")),
    ("https://m.blog.naver.com/flysteady_0127/224054431966", "blog", "flysteady_0127", "224054431966", "blog",
     BLOG.format("flysteady_0127", "224054431966")),
    ("https://m.blog.naver.com/whiteyam-1262/224062986573", "blog", "whiteyam-1262", "224062986573", "blog",
     BLOG.format("whiteyam-1262", "224062986573")),
    ("https://blog.naver.com/momo__young/224066048727", "blog", "momo__young", "224066048727", "blog",
     BLOG.format("momo__young", "224066048727")),
    ("https://m.blog.naver.com/jjii-hhee0505/224140626915", "blog", "jjii-hhee0505", "224140626915", "blog",
     BLOG.format("jjii-hhee0505", "224140626915")),
    ("https://blog.naver.com/kim-hyunhak/224329703225", "blog", "kim-hyunhak", "224329703225", "blog",
     BLOG.format("kim-hyunhak", "224329703225")),
    ("https://www.instagram.com/p/DSsAjdxCX0M/", "insta", None, "DSsAjdxCX0M", "p",
     "https://www.instagram.com/p/DSsAjdxCX0M/"),
    ("https://www.instagram.com/p/DTaI-5kkrAh/?igsh=MmtpeHg1ZjN4bm93", "insta", None, "DTaI-5kkrAh", "p",
     "https://www.instagram.com/p/DTaI-5kkrAh/"),
    ("https://www.instagram.com/p/DTR3GVDk1C7/?img_index=5&igsh=MTNsdjBma2RucDVjNA%3D%3D", "insta", None,
     "DTR3GVDk1C7", "p", "https://www.instagram.com/p/DTR3GVDk1C7/"),
    ("https://www.instagram.com/p/DTaS6aSkzcW/?igsh=MWpnc3YxaTBsczRveQ%3D%3D&img_index=5", "insta", None,
     "DTaS6aSkzcW", "p", "https://www.instagram.com/p/DTaS6aSkzcW/"),
    ("https://www.instagram.com/reels/DVjAB4bkXI8/", "insta", None, "DVjAB4bkXI8", "reel",
     "https://www.instagram.com/reel/DVjAB4bkXI8/"),
    ("https://www.instagram.com/reel/DVQ3HVIEiDe/", "insta", None, "DVQ3HVIEiDe", "reel",
     "https://www.instagram.com/reel/DVQ3HVIEiDe/"),
    ("https://www.instagram.com/p/DVieXKlD3d_/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA%3D%3D", "insta",
     None, "DVieXKlD3d_", "p", "https://www.instagram.com/p/DVieXKlD3d_/"),
    ("https://www.instagram.com/p/DZzoYN_kqf-/?igsh=MnJqbmNmajJjNDVp", "insta", None, "DZzoYN_kqf-", "p",
     "https://www.instagram.com/p/DZzoYN_kqf-/"),
    # 합성 변형
    ("http://blog.naver.com/spspxm123/224054896987/", "blog", "spspxm123", "224054896987", "blog",
     BLOG.format("spspxm123", "224054896987")),
    ("https://m.blog.naver.com/PostView.naver?blogId=spspxm123&logNo=224054896987&navType=by", "blog",
     "spspxm123", "224054896987", "blog", BLOG.format("spspxm123", "224054896987")),
    ("https://blog.naver.com/PostView.naver?blogId=spspxm123&logNo=224054896987", "blog", "spspxm123",
     "224054896987", "blog", BLOG.format("spspxm123", "224054896987")),
    ("https://www.blog.naver.com/spspxm123/224054896987", "blog", "spspxm123", "224054896987", "blog",
     BLOG.format("spspxm123", "224054896987")),
    ("instagram.com/reels/DVjAB4bkXI8", "insta", None, "DVjAB4bkXI8", "reel",
     "https://www.instagram.com/reel/DVjAB4bkXI8/"),
    ("https://www.instagram.com/someacct/p/DSsAjdxCX0M/", "insta", None, "DSsAjdxCX0M", "p",
     "https://www.instagram.com/p/DSsAjdxCX0M/"),
    ("https://www.instagram.com/someacct/reel/DVQ3HVIEiDe/?igsh=x#frag", "insta", None, "DVQ3HVIEiDe", "reel",
     "https://www.instagram.com/reel/DVQ3HVIEiDe/"),
]


@pytest.mark.parametrize("url,platform,handle,postid,kind,normalized", URL_CASES)
def test_parse_url(url, platform, handle, postid, kind, normalized):
    info = ingest.parse_url(url)
    assert info == {"platform": platform, "url": normalized, "source_url": url, "handle": handle,
                    "postid": postid, "url_kind": kind}
    assert ingest.normalize_url(url) == normalized
    assert ingest.normalize_url(normalized) == normalized


@pytest.mark.parametrize("url", [
    "https://youtube.com/watch?v=abc",
    "https://blog.naver.com/spspxm123",
    "https://blog.naver.com/spspxm123/notanumber",
    "https://www.instagram.com/someacct/",
    "not a url",
])
def test_parse_url_unsupported(url):
    with pytest.raises(ValueError):
        ingest.parse_url(url)


def test_make_stem():
    assert ingest.make_stem(date(2025, 10, 20), "blog", "spspxm123", "224054896987") == \
        "20251020-blog-spspxm123-224054896987"
    assert ingest.make_stem(date(2026, 1, 5), "insta", "Some.Acct_1", "DTaI-5kkrAh") == \
        "20260105-insta-some.acct_1-DTaI-5kkrAh"
    assert ingest.make_stem(date(2026, 1, 5), "blog", "whiteyam-1262", "224062986573") == \
        "20260105-blog-whiteyam-1262-224062986573"


@pytest.mark.parametrize("platform,handle,postid", [
    ("blog", "spspxm123", "DTaI-5kkrAh"),    # 블로그 logNo는 숫자
    ("insta", "bad-handle", "DTaI-5kkrAh"),  # 인스타 계정명에 '-' 없음
    ("insta", "한글", "DTaI-5kkrAh"),
    ("tiktok", "abc", "123"),
])
def test_make_stem_invalid(platform, handle, postid):
    with pytest.raises(ValueError):
        ingest.make_stem(date(2026, 1, 5), platform, handle, postid)


@pytest.mark.parametrize("value,expected", [
    ("2026-01-05T16:30:00Z", date(2026, 1, 6)),
    ("2026-01-05T14:00:00+00:00", date(2026, 1, 5)),
    ("2026-01-05T23:30:00+09:00", date(2026, 1, 5)),
    ("2026-01-05 23:30:00", date(2026, 1, 5)),  # naive = KST
    ("2026-01-05", date(2026, 1, 5)),
    (1767630600, date(2026, 1, 6)),             # 2026-01-05T16:30Z
    (1767630600.5, date(2026, 1, 6)),
    ("20260105", date(2026, 1, 5)),
    (date(2026, 1, 5), date(2026, 1, 5)),
    (None, None),
    ("", None),
])
def test_to_kst_date(value, expected):
    assert ingest.to_kst_date(value) == expected


def test_find_existing(tmp_path):
    insta = tmp_path / "insta"
    for name in ["20260105-insta-acct.one-DTaI-5kkrAh", "20260106-insta-acct_two-X-5kkrAh",
                 "20260107-insta-acct-DVieXKlD3d_", ".tmp-ABC"]:
        (insta / name).mkdir(parents=True)
    (tmp_path / "blog" / "20251020-blog-whiteyam-1262-224062986573").mkdir(parents=True)

    assert ingest.find_existing("insta", "DTaI-5kkrAh", tmp_path).name == "20260105-insta-acct.one-DTaI-5kkrAh"
    assert ingest.find_existing("insta", "X-5kkrAh", tmp_path).name == "20260106-insta-acct_two-X-5kkrAh"
    assert ingest.find_existing("insta", "5kkrAh", tmp_path) is None  # 다른 shortcode의 접미사
    assert ingest.find_existing("insta", "DVieXKlD3d_", tmp_path).name == "20260107-insta-acct-DVieXKlD3d_"
    assert ingest.find_existing("insta", "ABC", tmp_path) is None
    assert ingest.find_existing("blog", "224062986573", tmp_path).name.endswith("whiteyam-1262-224062986573")
    assert ingest.find_existing("blog", "62986573", tmp_path) is None
    assert ingest.find_existing("blog", "1", tmp_path / "nope") is None


def test_parse_notion_meta_notion_names():
    row = {"이름/채널": "홍길동", "번호": 3, "게시물 유형": "인스타", "경로": "네이버 카페",
           "협찬 수량": "2", "협찬 제품 태그": "[\"EG200\",\"MG200\",\"기타\"]",
           "url": "https://app.notion.com/p/abc", "링크": "https://www.instagram.com/p/X/"}
    assert ingest.parse_notion_meta(json.dumps(row, ensure_ascii=False)) == {
        "name": "홍길동", "campaign_no": 3, "post_type": "인스타", "route": "네이버 카페", "sponsored_qty": 2,
        "product_tags": ["EG200", "MG200", "기타"], "notion_url": "https://app.notion.com/p/abc",
        "product_slugs": ["vassilakis-eg200", "vassilakis-mg200"],
    }


def test_parse_notion_meta_english_and_missing():
    meta = ingest.parse_notion_meta('{"name": "a", "sponsored_qty": "2병", "product_tags": ["트로피코"]}')
    assert meta == {"name": "a", "campaign_no": None, "post_type": None, "route": None, "sponsored_qty": None,
                    "sponsored_qty_raw": "2병", "product_tags": ["트로피코"], "notion_url": None,
                    "product_slugs": ["trofico-4drops"]}
    assert ingest.parse_notion_meta("{}")["product_tags"] == []


@pytest.mark.parametrize("raw, want", [
    (r"dalcom\_cat", "dalcom_cat"),
    (r"ee\_oss", "ee_oss"),
    (r"쉬운요리 \| 5분집밥 \| 가족요리", "쉬운요리 | 5분집밥 | 가족요리"),
    (r"a\\b \[x\] \~", r"a\b [x] ~"),  # 이스케이프된 백슬래시는 백슬래시 1개
    (r"a\b 가\나", r"a\b 가\나"),  # 구두점이 아닌 글자 앞의 백슬래시는 그대로
    ("스푼비 : 리빙 & 먹로그", "스푼비 : 리빙 & 먹로그"),
    ("easy_meal_", "easy_meal_"),
    ("맛잘알 뵤뵤의 간편레시피ෆ", "맛잘알 뵤뵤의 간편레시피ෆ"),
])
@pytest.mark.parametrize("key", ["name", "이름/채널"])
def test_parse_notion_meta_unescapes_name(key, raw, want):
    assert ingest.parse_notion_meta({key: raw})["name"] == want
    assert ingest.parse_notion_meta(json.dumps({key: raw}))["name"] == want


def test_detect_disclosure():
    assert ingest.detect_disclosure("바나플레이스로부터 제품을 제공받아 작성한 #광고 입니다 #AD") == \
        ["광고", "제공받아", "#ad", "#광고"]
    assert ingest.detect_disclosure("소정의 원고료를 받았습니다 #Sponsored") == ["원고료", "소정의 원고료", "#sponsored"]
    assert ingest.detect_disclosure("Paid partnership with brand") == ["paid partnership"]
    assert ingest.detect_disclosure("[광고] 유료 광고 포함") == ["[광고]", "광고", "유료 광고 포함"]
    assert ingest.detect_disclosure("내돈내산 후기 #adorable") == []
    assert ingest.detect_disclosure(None) == []


# --- ingest 흐름 (가짜 fetcher) ---

def fake_fetch(info, out_dir):
    (out_dir / "caption.txt").write_text("캡션 #협찬", encoding="utf-8")
    return {
        "handle": "Acct.One", "format": "carousel", "published_at": "2026-01-05T16:30:00Z",
        "title": "캡션 첫 줄", "metrics": {"likes": 10, "comments": 2},
        "extraction": {"tool": "gallery-dl", "tier": 1}, "caption": "캡션 #협찬", "slide_count": 5,
        "text": "본문 원고료",
    }


def failing_fetch(info, out_dir):
    (out_dir / "partial.jpg").write_bytes(b"x")
    raise RuntimeError("로그인 필요 | 차단")


URL = "https://www.instagram.com/p/DTaI-5kkrAh/?igsh=abc"
STEM = "20260106-insta-acct.one-DTaI-5kkrAh"


@pytest.fixture
def fetcher(monkeypatch):
    calls = []

    def use(fn):
        monkeypatch.setattr(ingest, "load_fetch", lambda platform: lambda info, out: (calls.append(info), fn(info, out))[1])
        return calls
    monkeypatch.setattr(ingest, "load_media", lambda: None)
    return use


def test_ingest_writes_meta(tmp_path, fetcher):
    fetcher(fake_fetch)
    notion = json.dumps({"번호": 16, "협찬 제품 태그": ["EG200"], "url": "https://app.notion.com/p/x"})
    dest = ingest.ingest(URL, tmp_path, notion_meta=notion)
    assert dest == tmp_path / "insta" / STEM
    meta = json.loads((dest / "meta.json").read_text(encoding="utf-8"))
    assert list(meta)[:15] == ["stem", "platform", "format", "url", "source_url", "handle", "postid", "title",
                               "published_at", "collected_at", "date_source", "metrics", "notion",
                               "disclosure_hint", "extraction"]
    assert meta["stem"] == STEM
    assert meta["url"] == "https://www.instagram.com/p/DTaI-5kkrAh/"
    assert meta["source_url"] == URL
    assert meta["handle"] == "acct.one"
    assert meta["published_at"] == "2026-01-06"
    assert meta["collected_at"].endswith("+09:00")
    assert meta["date_source"] == "published"
    assert meta["metrics"] == {"likes": 10, "comments": 2, "views": None}
    assert meta["notion"]["campaign_no"] == 16
    assert meta["notion"]["product_slugs"] == ["vassilakis-eg200"]
    assert meta["disclosure_hint"] == [{"keyword": "협찬", "source": "caption"}, {"keyword": "#협찬", "source": "caption"},
                                       {"keyword": "원고료", "source": "text"}]
    assert meta["extraction"]["notes"] == ["process_media 없음: 미디어 처리 생략"]
    assert meta["slide_count"] == 5 and "text" not in meta
    assert (dest / "caption.txt").exists()
    assert not list((tmp_path / "insta").glob(".*"))


def test_ingest_collected_date_and_media(tmp_path, fetcher, monkeypatch):
    fetcher(lambda info, out: {**fake_fetch(info, out), "published_at": None})
    monkeypatch.setattr(ingest, "load_media", lambda: lambda out, meta: {"speech": False})
    meta = json.loads((ingest.ingest(URL, tmp_path) / "meta.json").read_text(encoding="utf-8"))
    assert meta["date_source"] == "collected"
    assert meta["published_at"] == meta["collected_at"][:10]
    assert meta["speech"] is False


def fake_process(out, meta):
    (out / "ocr.json").write_text(json.dumps({"engine": "x", "items": {
        "images/02.jpg": {"text": "업체로부터 제품을 제공 받아", "lines": []},
        "images/01.jpg": {"text": "내돈내산", "lines": []},
        "keyframes/scene-01.jpg": {"text": "", "lines": [], "error": "boom"},
    }}, ensure_ascii=False), encoding="utf-8")
    (out / "transcript.srt").write_text("1\n00:00:00,000 --> 00:00:02,000\n체험단으로 받았어요\n", encoding="utf-8")
    (out / "video-01").mkdir()
    (out / "video-01" / "transcript.srt").write_text("1\n00:00:01,000 --> 00:00:03,000\n협찬 협찬\n", encoding="utf-8")
    return {"ocr": {"count": 3}}


def test_ingest_disclosure_sources(tmp_path, fetcher, monkeypatch):
    fetcher(lambda info, out: {**fake_fetch(info, out), "title": "협찬 캡션 첫 줄"})
    monkeypatch.setattr(ingest, "load_media", lambda: fake_process)
    meta = json.loads((ingest.ingest(URL, tmp_path) / "meta.json").read_text(encoding="utf-8"))
    assert [(h["keyword"], h["source"]) for h in meta["disclosure_hint"]] == [
        ("협찬", "title"), ("협찬", "caption"), ("#협찬", "caption"), ("원고료", "text"),
        ("제공 받아", "ocr:images/02.jpg"), ("업체로부터", "ocr:images/02.jpg"),
        ("체험단", "transcript:."), ("협찬", "transcript:video-01"),
    ]


def test_ingest_disclosure_skip_media_text_only(tmp_path, fetcher):
    fetcher(fake_fetch)
    meta = json.loads((ingest.ingest(URL, tmp_path, skip_media=True) / "meta.json").read_text(encoding="utf-8"))
    assert {h["source"] for h in meta["disclosure_hint"]} == {"caption", "text"}


def make_reel(root):
    d = root / "insta" / STEM
    (d / "keyframes").mkdir(parents=True)
    (d / "source").mkdir()
    for name in ("video.mp4", "audio.m4a", "caption.txt", "source/yt-dlp.json", "keyframes/scene-09.jpg", "ocr.json"):
        (d / name).write_text(name)
    meta = {"stem": STEM, "postid": STEM.rsplit("-", 1)[1], "title": "제목",
            "media": [{"dir": ".", "speech": False, "scene_count": 9}], "duration": 1.0, "speech": False,
            "ocr": {"count": 1, "with_text": 0}, "caption": "캡션",
            "disclosure_hint": [{"keyword": "협찬", "source": "caption"},
                                {"keyword": "광고", "source": "ocr:keyframes/scene-09.jpg"}]}
    (d / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return d, meta


def fake_reprocess(out, meta, ocr, keep_audio):
    assert ocr and keep_audio and meta["media"]
    ingest.shutil.rmtree(out / "keyframes")
    (out / "keyframes").mkdir()
    (out / "keyframes" / "scene-01-t00.50.jpg").write_text("new")
    (out / "ocr.json").write_text(json.dumps({"items": {"keyframes/scene-01-t00.50.jpg": {"text": "체험단", "lines": []}}}))
    return {"media": [{"dir": ".", "speech": False, "scene_count": 12}], "duration": 1.0, "speech": False,
            "ocr": {"count": 1, "with_text": 1}, "title": "덮어쓰면 안 됨"}


def test_reprocess_media_updates_only_derived(tmp_path, monkeypatch, capsys):
    d, meta = make_reel(tmp_path)
    monkeypatch.setattr(ingest, "load_media", lambda: fake_reprocess)
    before = ingest._original_hashes(d)
    assert set(before) == {"video.mp4", "audio.m4a", "caption.txt", "source/yt-dlp.json"}
    assert ingest.main(["--reprocess-media", STEM, "--raw-root", str(tmp_path)]) == 0
    assert ingest._original_hashes(d) == before
    assert [p.name for p in (d / "keyframes").iterdir()] == ["scene-01-t00.50.jpg"]
    new = json.loads((d / "meta.json").read_text(encoding="utf-8"))
    assert list(new) == list(meta)
    assert {k for k in meta if new[k] != meta[k]} == {"media", "ocr", "disclosure_hint"}
    assert [h["source"] for h in new["disclosure_hint"]] == ["caption", "ocr:keyframes/scene-01-t00.50.jpg"]
    assert not list((tmp_path / "insta").glob(".*")) and not (tmp_path / "_failed.md").exists()


@pytest.mark.parametrize("breaker", ["touch", "raise"])
def test_reprocess_media_failure_keeps_old(tmp_path, monkeypatch, breaker):
    d, _ = make_reel(tmp_path)
    old = {p: p.read_bytes() for p in d.rglob("*") if p.is_file()}

    def bad(out, meta, ocr, keep_audio):
        if breaker == "raise":
            raise RuntimeError("boom")
        (out / "audio.m4a").write_text("changed")
        return {}
    monkeypatch.setattr(ingest, "load_media", lambda: bad)
    assert ingest.main(["--reprocess-media", STEM, "--raw-root", str(tmp_path)]) == 1
    assert {p: p.read_bytes() for p in d.rglob("*") if p.is_file()} == old
    assert not list((tmp_path / "insta").glob(".*"))


def test_reprocess_media_rejects(tmp_path):
    with pytest.raises(ValueError, match="수집된 게시물이 아님"):
        ingest.reprocess_media(STEM, tmp_path)
    with pytest.raises(ValueError, match="수집된 게시물이 아님"):
        ingest.reprocess_media("../insta/" + STEM, tmp_path)
    d, meta = make_reel(tmp_path)
    (d / "meta.json").write_text(json.dumps({**meta, "media": []}))
    with pytest.raises(ValueError, match="처리된 영상이 없음"):
        ingest.reprocess_media(STEM, tmp_path)
    for extra in (["--force"], ["--check"], ["--limit", "1"], [URL]):
        with pytest.raises(SystemExit):
            ingest.main(["--reprocess-media", STEM, *extra])


def test_find_disclosure_dedupes(tmp_path):
    (tmp_path / "transcript.srt").write_text("1\n00:00:00,000 --> 00:00:01,000\n협찬\n\n2\n00:00:01,000 --> 00:00:02,000\n협찬\n",
                                            encoding="utf-8")
    assert ingest.find_disclosure({}, tmp_path) == [{"keyword": "협찬", "source": "transcript:."}]


def test_ingest_skips_existing(tmp_path, fetcher, capsys):
    calls = fetcher(fake_fetch)
    (tmp_path / "insta" / STEM).mkdir(parents=True)
    assert ingest.ingest(URL, tmp_path) == tmp_path / "insta" / STEM
    assert calls == []
    assert f"skip: {STEM}" in capsys.readouterr().out


def test_ingest_force_replaces(tmp_path, fetcher):
    fetcher(fake_fetch)
    old = tmp_path / "insta" / "20250101-insta-acct.one-DTaI-5kkrAh"
    old.mkdir(parents=True)
    dest = ingest.ingest(URL, tmp_path, force=True, skip_media=True)
    assert dest.name == STEM and not old.exists()
    meta = json.loads((dest / "meta.json").read_text(encoding="utf-8"))
    assert meta["extraction"]["notes"] == ["미디어 처리 생략 (--skip-media)"]
    assert sorted(p.name for p in (tmp_path / "insta").iterdir()) == [STEM]


def test_ingest_force_failure_keeps_old(tmp_path, fetcher):
    fetcher(failing_fetch)
    old = tmp_path / "insta" / STEM
    old.mkdir(parents=True)
    (old / "meta.json").write_text("{}", encoding="utf-8")
    (tmp_path / "insta" / ".tmp-DTaI-5kkrAh").mkdir()  # 지난 실행의 잔여물
    assert ingest.main([URL, "--force", "--raw-root", str(tmp_path)]) == 1
    assert (old / "meta.json").read_text(encoding="utf-8") == "{}"
    assert sorted(p.name for p in (tmp_path / "insta").iterdir()) == [STEM]
    failed = (tmp_path / "_failed.md").read_text(encoding="utf-8")
    assert "| 일시(KST) | URL | 단계 | 사유 | 다음 시도 |" in failed
    row = failed.strip().splitlines()[-1]
    assert f"| {URL} | fetch | RuntimeError: 로그인 필요 \\| 차단 |" in row


def test_ingest_failure_appends_rows(tmp_path, fetcher):
    fetcher(failing_fetch)
    assert ingest.main(["https://youtube.com/x", "--raw-root", str(tmp_path)]) == 1
    assert ingest.main([URL, "--raw-root", str(tmp_path)]) == 1
    lines = (tmp_path / "_failed.md").read_text(encoding="utf-8").strip().splitlines()
    assert "| url | ValueError" in lines[-2]
    assert "| fetch |" in lines[-1]
    assert lines[0] == "# 수집 실패 기록"
    assert not (tmp_path / "insta").exists() or not list((tmp_path / "insta").iterdir())


def test_failure_hint_for_insta_blocked(tmp_path):
    class InstaBlocked(RuntimeError):
        pass

    ingest.record_failure(tmp_path, URL, "fetch", InstaBlocked("401 unauthorized"))
    ingest.record_failure(tmp_path, URL, "fetch", RuntimeError("x"))
    rows = (tmp_path / "_failed.md").read_text(encoding="utf-8").strip().splitlines()
    assert rows[-2].endswith("| 계정 제한 의심: 중단 후 사용자 확인 |")
    assert rows[-1].endswith(f"| {ingest.FAILED_HINTS['fetch']} |")


def test_find_disclosure_skips_contained_text(tmp_path):
    cap = "올리브오일 #협찬\n두번째 줄"
    got = {"title": "올리브오일 #협찬", "caption": cap, "text": cap}
    assert ingest.find_disclosure(got, tmp_path) == [
        {"keyword": k, "source": "caption"} for k in ingest.detect_disclosure(cap)]


# --- 일괄 처리 (--batch) ---

class InstaBlocked(RuntimeError):  # fetch_insta.InstaBlocked와 이름만 같으면 된다
    pass


def insta(code):
    return f"https://www.instagram.com/p/{code}/"


def blog(no):
    return f"https://blog.naver.com/blogger/{no}"


def queue_fetch(fail=(), blocked=()):
    def fn(info, out):
        pid = info["postid"]
        if pid in blocked:
            raise InstaBlocked("401 unauthorized")
        if pid in fail:
            raise RuntimeError(f"{pid} 실패")
        return {"handle": info["handle"] or "acct", "published_at": "2026-01-05", "title": "t", "metrics": {},
                "format": "blog-post" if info["platform"] == "blog" else "carousel", "extraction": {}}
    return fn


def write_queue(tmp_path, urls, extra=""):
    path = tmp_path / "queue.jsonl"
    lines = [json.dumps({"url": u, "notion_meta": None}) for u in urls]
    path.write_text(extra + "\n".join(lines) + "\n", encoding="utf-8")
    return path


def failed_rows(raw):
    path = raw / "_failed.md"
    return [ln for ln in path.read_text(encoding="utf-8").splitlines() if ln.startswith("| 20")] if path.exists() else []


def batch(raw, queue, *args):
    return ingest.main(["--batch", str(queue), "--raw-root", str(raw), *args])


def test_batch_skips_existing_and_limits(tmp_path, fetcher, capsys):
    calls = fetcher(queue_fetch())
    raw = tmp_path / "raw"
    (raw / "insta" / "20250101-insta-acct-AAA1").mkdir(parents=True)
    queue = write_queue(tmp_path, [insta("AAA1"), insta("BBB2"), blog(1001), insta("CCC3"), insta("AAA1")],
                        extra="# 주석 줄\n\n")
    assert batch(raw, queue, "--limit", "2") == 0
    out = capsys.readouterr().out
    assert [c["postid"] for c in calls] == ["BBB2", "1001"]
    assert "skip: 20250101-insta-acct-AAA1" in out
    assert "중단: 한도 2건 도달" in out
    assert "남은 건: 1건 (다음 줄 6행부터)" in out  # 마지막 줄 AAA1은 이미 수집돼 남은 건이 아니다

    calls.clear()
    assert batch(raw, queue) == 0  # 다시 실행하면 이어서
    out = capsys.readouterr().out
    assert [c["postid"] for c in calls] == ["CCC3"]
    assert "수집: 1건" in out and "건너뜀(이미 수집): 4건" in out
    assert "중단: 없음" in out and "남은 건: 0건" in out
    assert failed_rows(raw) == []


def test_batch_default_limit_is_10(tmp_path, fetcher, capsys):
    calls = fetcher(queue_fetch())
    queue = write_queue(tmp_path, [blog(2000 + i) for i in range(12)])
    assert batch(tmp_path / "raw", queue) == 0
    assert len(calls) == 10
    assert "남은 건: 2건" in capsys.readouterr().out


def test_batch_force_retries_existing(tmp_path, fetcher):
    calls = fetcher(queue_fetch())
    raw = tmp_path / "raw"
    (raw / "insta" / "20250101-insta-acct-AAA1").mkdir(parents=True)
    assert batch(raw, write_queue(tmp_path, [insta("AAA1")]), "--force") == 0
    assert [c["postid"] for c in calls] == ["AAA1"] and calls[0]["force"] is True
    assert sorted(p.name for p in (raw / "insta").iterdir()) == ["20260105-insta-acct-AAA1"]


def test_batch_passes_notion_meta(tmp_path, fetcher):
    fetcher(queue_fetch())
    raw = tmp_path / "raw"
    queue = tmp_path / "queue.jsonl"
    queue.write_text(json.dumps({"url": blog(3001), "notion_meta": {"이름/채널": r"dalcom\_cat", "번호": 7,
                                                                "협찬 제품 태그": ["MG200"]}},
                                ensure_ascii=False) + "\n", encoding="utf-8")
    assert batch(raw, queue, "--skip-media") == 0
    meta = json.loads((raw / "blog" / "20260105-blog-blogger-3001" / "meta.json").read_text(encoding="utf-8"))
    assert meta["notion"]["campaign_no"] == 7
    assert meta["notion"]["name"] == "dalcom_cat"
    assert meta["notion"]["product_slugs"] == ["vassilakis-mg200"]
    assert meta["extraction"]["notes"] == ["미디어 처리 생략 (--skip-media)"]


def test_batch_stops_on_insta_blocked(tmp_path, fetcher, capsys):
    calls = fetcher(queue_fetch(blocked={"BBB2"}))
    raw = tmp_path / "raw"
    queue = write_queue(tmp_path, [insta("AAA1"), insta("BBB2"), insta("CCC3"), blog(1001)])
    assert batch(raw, queue) == ingest.EXIT_BLOCKED == 3
    out = capsys.readouterr().out
    assert [c["postid"] for c in calls] == ["AAA1", "BBB2"]
    assert "중단: 계정 제한 의심 (InstaBlocked: 401 unauthorized)" in out
    assert f"  - {insta('BBB2')} | InstaBlocked: 401 unauthorized" in out
    assert "남은 건: 2건 (다음 줄 3행부터)" in out
    rows = failed_rows(raw)
    assert len(rows) == 1  # ingest()가 한 번만 기록
    assert insta("BBB2") in rows[0] and rows[0].endswith("| 계정 제한 의심: 중단 후 사용자 확인 |")


def test_batch_stops_after_three_insta_failures(tmp_path, fetcher, capsys):
    # 블로그 실패·성공은 인스타 연속 실패 횟수를 바꾸지 않는다. 인스타 성공은 0으로 되돌린다
    calls = fetcher(queue_fetch(fail={"AAA1", "BBB2", "1001", "DDD4", "EEE5", "FFF6"}))
    raw = tmp_path / "raw"
    urls = [insta("AAA1"), insta("BBB2"), insta("CCC3"), insta("DDD4"), blog(1001), blog(1002), insta("EEE5"),
            insta("FFF6"), insta("GGG7")]
    assert batch(raw, write_queue(tmp_path, urls)) == 3
    out = capsys.readouterr().out
    assert [c["postid"] for c in calls] == ["AAA1", "BBB2", "CCC3", "DDD4", "1001", "1002", "EEE5", "FFF6"]
    assert "중단: 인스타 3건 연속 실패 (계정 제한 징후)" in out
    assert "수집: 2건" in out and "실패: 6건 (raw/_failed.md에 기록됨)" in out
    assert "남은 건: 1건 (다음 줄 9행부터)" in out
    assert len(failed_rows(raw)) == 6


def test_batch_blog_failures_continue(tmp_path, fetcher, capsys):
    calls = fetcher(queue_fetch(fail={"1001", "1002", "1003"}))
    raw = tmp_path / "raw"
    urls = [blog(1001), blog(1002), blog(1003), blog(1004), "https://youtube.com/x"]
    assert batch(raw, write_queue(tmp_path, urls)) == 1
    out = capsys.readouterr().out
    assert [c["postid"] for c in calls] == ["1001", "1002", "1003", "1004"]
    assert "수집: 1건" in out and "실패: 4건" in out and "중단: 없음" in out
    rows = failed_rows(raw)
    assert len(rows) == 4 and "| url | ValueError" in rows[-1]


@pytest.mark.parametrize("content", [
    '{"url": "https://blog.naver.com/a/1"}\nnot json\n',
    '{"notion_meta": null}\n',
    '["https://blog.naver.com/a/1"]\n',
    '{"url": "https://blog.naver.com/a/1", "notion_meta": 3}\n',
])
def test_batch_bad_file_collects_nothing(tmp_path, fetcher, capsys, content):
    calls = fetcher(queue_fetch())
    queue = tmp_path / "queue.jsonl"
    queue.write_text(content, encoding="utf-8")
    assert batch(tmp_path / "raw", queue) == 1
    assert calls == []
    assert "batch 파일 오류" in capsys.readouterr().err
    assert batch(tmp_path / "raw", tmp_path / "missing.jsonl") == 1


@pytest.mark.parametrize("argv", [
    [],
    [URL, "--batch", "q.jsonl"],
    [URL, "--limit", "3"],
    ["--batch", "q.jsonl", "--notion-meta", "{}"],
    ["--batch", "q.jsonl", "--limit", "0"],
])
def test_batch_argument_errors(argv, fetcher):
    calls = fetcher(queue_fetch())
    with pytest.raises(SystemExit) as e:
        ingest.main(argv)
    assert e.value.code == 2
    assert calls == []


# --- 수집 상태 확인 (--check) ---

def check_vault(tmp_path):
    """raw 3건(위키 있음 1) + _failed.md(실패만 1건, 실패 후 수집 성공 1건, 파싱 불가 URL 1행)."""
    raw = tmp_path / "raw"
    for stem in ("20260105-blog-blogger-1001", "20260106-insta-acct-AAA1", "20260107-insta-acct-REEL_1"):
        d = raw / stem.split("-")[1] / stem
        d.mkdir(parents=True)
        (d / "meta.json").write_text(json.dumps({"stem": stem, "published_at": f"{stem[:4]}-{stem[4:6]}-{stem[6:8]}",
                                                 "date_source": "published"}), encoding="utf-8")
    (tmp_path / "wiki" / "posts").mkdir(parents=True)
    (tmp_path / "wiki" / "posts" / "20260105-blog-blogger-1001.md").write_text("---\n---\n", encoding="utf-8")
    (raw / "_failed.md").write_text(ingest.FAILED_HEADER + "".join([
        "| 2026-12-01 10:00 | https://blog.naver.com/blogger/2002 | fetch | RuntimeError: 첫 실패 | 그대로 재실행 |\n",
        "| 2026-12-02 11:00 | https://youtube.com/x | url | ValueError: 지원하지 않는 URL | URL 형식 확인 |\n",
        "| 2026-12-03 12:00 | https://m.blog.naver.com/PostView.naver?blogId=blogger&logNo=2002 | media | "
        "RuntimeError: a \\| b | 그대로 재실행 |\n",
        "| 2026-12-04 09:00 | https://www.instagram.com/p/AAA1/ | fetch | RuntimeError: 일시 오류 | 그대로 재실행 |\n",
    ]), encoding="utf-8")
    return raw


def check(raw, *args):
    return ingest.main(["--check", "--raw-root", str(raw), *args])


def test_check_statuses(tmp_path, fetcher, capsys):
    calls = fetcher(queue_fetch())
    raw = check_vault(tmp_path)
    urls = [blog(1001), insta("AAA1"), blog(2002), insta("ZZZ9"), "https://youtube.com/x"]
    assert check(raw, *urls) == 0
    out = capsys.readouterr().out.splitlines()
    assert out[:5] == [
        f"위키완료\t20260105-blog-blogger-1001\t{blog(1001)}",
        f"수집완료\t20260106-insta-acct-AAA1\t{insta('AAA1')}",  # 실패 뒤 수집 성공: raw가 우선
        f"실패\t-\t{blog(2002)}\t(2026-12-03 12:00 media: RuntimeError: a | b)",  # 최신 행
        f"미수집\t-\t{insta('ZZZ9')}",
        "URL 오류\t-\thttps://youtube.com/x\t(지원하지 않는 URL: https://youtube.com/x)",
    ]
    assert "위키완료 1 · 수집완료 1 · 실패 1 · 미수집 1 · URL 오류 1 (전체 5)" in out
    assert any("Notion `수집 상태` 값이 아니다" in ln for ln in out)
    assert calls == []  # 네트워크(fetch) 없음


@pytest.mark.parametrize("url", [
    "https://www.instagram.com/reels/REEL_1/",
    "https://www.instagram.com/reel/REEL_1/?igsh=abc%3D%3D",
    "instagram.com/acct/p/REEL_1",
])
def test_check_insta_variants(tmp_path, capsys, url):
    raw = check_vault(tmp_path)
    assert check(raw, url) == 0
    assert capsys.readouterr().out.startswith("수집완료\t20260107-insta-acct-REEL_1\t")


@pytest.mark.parametrize("url", [
    "https://blog.naver.com/blogger/2002",
    "https://m.blog.naver.com/blogger/2002",
    "https://m.blog.naver.com/PostView.naver?blogId=blogger&logNo=2002",
    "blog.naver.com/PostView.nhn?blogId=blogger&logNo=2002&from=search",
])
def test_check_blog_variants_match_failure(tmp_path, capsys, url):
    raw = check_vault(tmp_path)
    assert check(raw, url) == 0
    assert capsys.readouterr().out.startswith("실패\t-\t")


def test_check_json_shape(tmp_path, capsys):
    raw = check_vault(tmp_path)
    assert check(raw, "--json", blog(1001), blog(2002), "nope") == 0
    res = json.loads(capsys.readouterr().out)
    keys = {"input", "url", "platform", "postid", "status", "stem", "wiki", "published_at", "date_source",
            "last_failure", "notion_url"}
    assert all(keys <= set(r) for r in res)
    assert res[0] == {
        "input": blog(1001), "url": BLOG.format("blogger", "1001"), "platform": "blog", "postid": "1001",
        "status": "위키완료", "stem": "20260105-blog-blogger-1001", "wiki": "wiki/posts/20260105-blog-blogger-1001.md",
        "published_at": "2026-01-05", "date_source": "published", "last_failure": None, "notion_url": None}
    assert res[1]["status"] == "실패" and res[1]["stem"] is None
    assert res[1]["last_failure"] == {"time": "2026-12-03 12:00", "stage": "media", "reason": "RuntimeError: a | b"}
    assert res[2]["status"] == "URL 오류" and res[2]["url"] is None and "error" in res[2]


def test_check_batch_file(tmp_path, fetcher, capsys):
    calls = fetcher(queue_fetch())
    raw = check_vault(tmp_path)
    queue = tmp_path / "queue.jsonl"
    rows = [{"url": insta("AAA1"), "notion_meta": {"번호": 3, "url": "https://app.notion.com/p/aaa"}},
            {"url": blog(3003), "notion_meta": None},
            {"url": blog(2002), "notion_meta": json.dumps({"url": "https://app.notion.com/p/bbb"})}]
    queue.write_text("# 큐\n" + "\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n", encoding="utf-8")
    assert check(raw, "--batch", str(queue), "--json") == 0
    res = json.loads(capsys.readouterr().out)
    assert [(r["status"], r["notion_url"]) for r in res] == [
        ("수집완료", "https://app.notion.com/p/aaa"), ("미수집", None), ("실패", "https://app.notion.com/p/bbb")]
    assert check(raw, "--batch", str(queue)) == 0
    assert "수집완료 1 · 실패 1 · 미수집 1" in capsys.readouterr().out
    assert check(raw, "--batch", str(tmp_path / "missing.jsonl")) == 1
    assert calls == [] and not (raw / ".tmp-AAA1").exists()


def test_check_no_raw_dir(tmp_path, capsys):
    assert check(tmp_path / "raw", blog(1)) == 0  # raw·_failed.md·wiki 없어도 동작, 아무것도 만들지 않음
    assert capsys.readouterr().out.startswith("미수집\t-\t")
    assert list(tmp_path.iterdir()) == []


@pytest.mark.parametrize("argv", [
    ["--check"],
    ["--check", URL, "--force"],
    ["--check", URL, "--skip-media"],
    ["--check", URL, "--notion-meta", "{}"],
    ["--check", "--batch", "q.jsonl", "--limit", "3"],
    ["--check", "--batch", "q.jsonl", URL],
    ["--json", URL],
    [URL, URL],
])
def test_check_argument_errors(argv, fetcher):
    calls = fetcher(queue_fetch())
    with pytest.raises(SystemExit) as e:
        ingest.main(argv)
    assert e.value.code == 2
    assert calls == []


def test_detect_disclosure_missed_phrases():
    """Phase 5 수집에서 놓친 표기: 인스타 #제품제공, 블로그 '제공받고', 쇼핑 커넥트 수수료."""
    detect_disclosure = ingest.detect_disclosure
    assert "제품제공" in detect_disclosure("#제품제공 #그리스올리브오일")
    assert "제공받고" in detect_disclosure("업체에서 제품을 제공받고 체험 후 작성")
    assert "수수료를 제공받" in detect_disclosure("판매 발생 시 수수료를 제공받습니다.")
    assert detect_disclosure("제품 정보와 수확 시기") == []
