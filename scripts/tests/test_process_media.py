import json
import random
import shutil
import subprocess

import pytest

import process_media as pm
from process_media import normalize_scenes


def lens(scenes):
    return [round(b - a, 2) for a, b in scenes]


def check(scenes, duration, min_len=1.5, max_len=8.0):
    total = scenes[-1][1]
    assert scenes[0][0] == 0 and abs(total - duration) <= 0.0051
    assert all(scenes[i][1] == scenes[i + 1][0] for i in range(len(scenes) - 1))
    for n in lens(scenes):
        assert n <= max_len
        assert n >= min_len or len(scenes) == 1 and total < min_len


def test_exactly_min_kept():
    assert normalize_scenes([1.5, 4.0], 6.0) == [(0, 1.5), (1.5, 4.0), (4.0, 6.0)]


def test_below_min_merged():
    # 첫 장면 1.49초 → 다음 장면과 병합
    assert normalize_scenes([1.49, 4.0], 6.0) == [(0, 4.0), (4.0, 6.0)]


def test_middle_short_merges_into_shorter_neighbor():
    assert normalize_scenes([3.0, 4.0], 6.0) == [(0, 3.0), (3.0, 6.0)]  # 이전 3.0 > 다음 2.0
    assert normalize_scenes([2.0, 3.0], 7.0) == [(0, 3.0), (3.0, 7.0)]  # 이전 2.0 < 다음 4.0
    assert normalize_scenes([2.0, 3.0], 5.0) == [(0, 3.0), (3.0, 5.0)]  # 같으면 이전


def test_short_last_merges_back():
    assert normalize_scenes([3.0, 5.0], 6.0) == [(0, 3.0), (3.0, 6.0)]


def test_consecutive_short_scenes():
    out = normalize_scenes([2.0, 2.5, 3.0, 3.5, 4.0], 7.0)
    check(out, 7.0)
    assert out == [(0, 2.0), (2.0, 4.0), (4.0, 7.0)]


def test_exactly_max_kept_and_just_over_split():
    assert normalize_scenes([], 8.0) == [(0, 8.0)]
    assert normalize_scenes([], 8.01) == [(0, 4.0), (4.0, 8.01)]


def test_long_split_equal_parts():
    out = normalize_scenes([], 16.5)
    assert out == [(0, 5.5), (5.5, 11.0), (11.0, 16.5)]
    out = normalize_scenes([2.0], 18.0)  # 2.0 + 16.0 → 16초 장면은 8초 2개
    assert out == [(0, 2.0), (2.0, 10.0), (10.0, 18.0)]


def test_no_cuts_and_cuts_outside_range():
    assert normalize_scenes([], 5.0) == [(0, 5.0)]
    assert normalize_scenes([0, 5.0, 7.0, -1], 5.0) == [(0, 5.0)]


def test_shorter_than_min_is_one_scene():
    assert normalize_scenes([0.5], 1.2) == [(0, 1.2)]
    assert normalize_scenes([], 0) == []


def test_random_coverage_property():
    rng = random.Random(20261209)
    for _ in range(500):
        duration = round(rng.uniform(0.3, 90), 3)
        cuts = [rng.uniform(-1, duration + 1) for _ in range(rng.randint(0, 40))]
        out = normalize_scenes(cuts, duration)
        check(out, duration)
        assert out == normalize_scenes(list(reversed(cuts)), duration)


def test_credible_segments_filters_hallucination():
    seg = {"no_speech_prob": 0.1, "avg_logprob": -0.3, "compression_ratio": 1.2, "start": 0, "end": 1}
    assert pm.credible_segments([{**seg, "text": " 시청해 주셔서 감사합니다."}]) == []
    assert pm.credible_segments([{**seg, "text": "MBC 뉴스 김철수입니다."}]) == []
    assert pm.credible_segments([{**seg, "text": "올리브유를 둘러요", "no_speech_prob": 0.9}]) == []
    assert pm.credible_segments([{**seg, "text": "같은 말"}] * 3) == []
    kept = pm.credible_segments([{**seg, "text": " 올리브유를 둘러요"}])
    assert [s["text"] for s in kept] == ["올리브유를 둘러요"]


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg 없음")
def test_process_synthetic_video(tmp_path):
    # 빨강 3초, 파랑 5초, 흰색 4초 + 사인파 오디오 (12초, 320x568)
    unit = tmp_path / "slide-02"
    unit.mkdir()
    src = "color=c={}:s=320x568:r=25:d={}"
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error",
         "-f", "lavfi", "-i", src.format("red", 3), "-f", "lavfi", "-i", src.format("blue", 5),
         "-f", "lavfi", "-i", src.format("white", 4), "-f", "lavfi", "-i", "sine=frequency=440:duration=12",
         "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]", "-map", "[v]", "-map", "3:a",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(unit / "video.mp4")],
        check=True)
    (tmp_path / "images").mkdir()  # 영상 단위가 아닌 폴더는 무시

    out = pm.process(tmp_path, {}, whisper=False)

    assert out["speech"] is None and out["duration"] == pytest.approx(12, abs=0.1)
    [m] = out["media"]
    assert m["dir"] == "slide-02" and (m["width"], m["height"]) == (320, 568) and m["has_audio"]
    scenes = json.loads((unit / "scenes.json").read_text())
    assert m["scene_count"] == len(scenes) == 3
    assert [round(s["start"]) for s in scenes] == [0, 3, 8]
    for s in scenes:
        assert (unit / s["keyframe"]).is_file() and (unit / s["clip"]).is_file()
    assert len(list((unit / "clips").iterdir())) == len(scenes)
    assert (unit / "audio.m4a").is_file() and (unit / "contact-sheet.jpg").is_file()
    # 단색 키프레임 3장 → OCR 키는 남고 텍스트는 비어 있다
    items = json.loads((tmp_path / "ocr.json").read_text())["items"]
    assert list(items) == [f"slide-02/keyframes/scene-0{i}.jpg" for i in (1, 2, 3)]
    assert out["ocr"]["count"] == 3 and out["ocr"]["with_text"] == 0


def test_process_without_video_returns_empty(tmp_path):
    (tmp_path / "images").mkdir()
    assert pm.process(tmp_path, {}) == {}


def test_process_ocr_disabled(tmp_path, monkeypatch):
    (tmp_path / "images").mkdir()
    pm.Image.new("RGB", (40, 40), "white").save(tmp_path / "images" / "01.jpg")
    monkeypatch.setenv("PROCESS_MEDIA_NO_OCR", "1")
    assert pm.process(tmp_path, {}) == {}
    assert not (tmp_path / "ocr.json").exists()


def test_ocr_lines_order_and_filter():
    # Vision bbox: [x, y, w, h], 좌하단 원점. 화면 위쪽 = y 큼
    fake = [
        ("아래 줄", 0.9, [0.1, 0.1, 0.5, 0.1]),
        ("오른쪽", 0.8, [0.6, 0.78, 0.3, 0.1]),   # 왼쪽보다 살짝 낮지만 같은 행
        ("왼쪽", 0.9, [0.1, 0.8, 0.3, 0.1]),
        ("잡음", 0.29, [0.1, 0.5, 0.2, 0.1]),
        ("  ", 1.0, [0.1, 0.4, 0.2, 0.1]),
        ("가운데", 0.3, [0.2, 0.5, 0.3, 0.1]),
    ]
    lines = pm.ocr_lines(fake)
    assert [ln["text"] for ln in lines] == ["왼쪽", "오른쪽", "가운데", "아래 줄"]
    assert lines[0]["bbox"] == [0.1, 0.1, 0.3, 0.1]  # 좌상단 원점으로 뒤집힘
    assert lines[-1]["bbox"] == [0.1, 0.8, 0.5, 0.1]


def _ocr_ready():
    try:
        import ocrmac  # noqa: F401
    except Exception:
        return False
    return pm.Path(pm.FONT).is_file()


@pytest.mark.skipif(not _ocr_ready(), reason="ocrmac 또는 macOS 한글 폰트 없음")
def test_process_images_only_real_ocr(tmp_path):
    font = pm.ImageFont.truetype(pm.FONT, 48)
    (tmp_path / "images").mkdir()
    im = pm.Image.new("RGB", (640, 260), "white")
    d = pm.ImageDraw.Draw(im)
    d.text((30, 40), "올리브오일 협찬", fill="black", font=font)
    d.text((30, 150), "extra virgin", fill="black", font=font)
    im.save(tmp_path / "images" / "001.jpg")
    frames = [pm.Image.new("RGB", (400, 160), "white") for _ in range(2)]
    pm.ImageDraw.Draw(frames[0]).text((20, 50), "발사믹", fill="black", font=font)
    frames[0].save(tmp_path / "images" / "002.gif", save_all=True, append_images=frames[1:])
    pm.Image.new("RGB", (100, 100), "gray").save(tmp_path / "cover.jpg")
    (tmp_path / "page-full.png").write_bytes(b"")  # 대상 아님

    out = pm.process(tmp_path, {})

    assert out == {"ocr": {"count": 3, "with_text": 2}}
    data = json.loads((tmp_path / "ocr.json").read_text())
    assert data["engine"] == pm.OCR_ENGINE
    assert list(data["items"]) == ["images/001.jpg", "images/002.gif", "cover.jpg"]
    assert data["items"]["images/001.jpg"]["text"].replace(" ", "") == "올리브오일협찬\nextravirgin"
    assert "발사믹" in data["items"]["images/002.gif"]["text"]
    assert data["items"]["cover.jpg"] == {"text": "", "lines": []}


def test_silent_audio_skips_whisper(tmp_path):
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg 없음")
    audio = tmp_path / "a.m4a"
    pm.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "2", str(audio)])
    srt = tmp_path / "t.srt"
    assert pm.transcribe(audio, srt) is False  # whisper import 전에 끝나야 함
    assert srt.read_text() == ""
