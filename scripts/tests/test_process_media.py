import json
import random
import shutil
import subprocess

import pytest

import process_media as pm
from process_media import normalize_scenes


def lens(scenes):
    return [round(b - a, 3) for a, b in scenes]


def merge(cuts, duration):
    return normalize_scenes(cuts, duration, min_len=1.5)  # 병합 규칙은 읽기 쉬운 1.5초로 본다


def check(scenes, duration, min_len=1.5, max_len=8.0):
    total = scenes[-1][1]
    assert scenes[0][0] == 0 and abs(total - duration) <= 0.0051
    assert all(scenes[i][1] == scenes[i + 1][0] for i in range(len(scenes) - 1))
    for n in lens(scenes):
        assert n <= max_len
        assert n >= min_len or len(scenes) == 1 and total < min_len


def test_exactly_min_kept():
    assert merge([1.5, 4.0], 6.0) == [(0, 1.5), (1.5, 4.0), (4.0, 6.0)]


def test_below_min_merged():
    # 첫 장면 1.49초 → 다음 장면과 병합
    assert merge([1.49, 4.0], 6.0) == [(0, 4.0), (4.0, 6.0)]


def test_middle_short_merges_into_shorter_neighbor():
    assert merge([3.0, 4.0], 6.0) == [(0, 3.0), (3.0, 6.0)]  # 이전 3.0 > 다음 2.0
    assert merge([2.0, 3.0], 7.0) == [(0, 3.0), (3.0, 7.0)]  # 이전 2.0 < 다음 4.0
    assert merge([2.0, 3.0], 5.0) == [(0, 3.0), (3.0, 5.0)]  # 같으면 이전


def test_short_last_merges_back():
    assert merge([3.0, 5.0], 6.0) == [(0, 3.0), (3.0, 6.0)]


def test_consecutive_short_scenes():
    out = merge([2.0, 2.5, 3.0, 3.5, 4.0], 7.0)
    check(out, 7.0)
    assert out == [(0, 2.0), (2.0, 4.0), (4.0, 7.0)]


def test_exactly_max_kept_and_just_over_split():
    assert merge([], 8.0) == [(0, 8.0)]
    assert merge([], 8.01) == [(0, 4.005), (4.005, 8.01)]


def test_long_split_equal_parts():
    out = merge([], 16.5)
    assert out == [(0, 5.5), (5.5, 11.0), (11.0, 16.5)]
    out = merge([2.0], 18.0)  # 2.0 + 16.0 → 16초 장면은 8초 2개
    assert out == [(0, 2.0), (2.0, 10.0), (10.0, 18.0)]


def test_no_cuts_and_cuts_outside_range():
    assert merge([], 5.0) == [(0, 5.0)]
    assert merge([0, 5.0, 7.0, -1], 5.0) == [(0, 5.0)]


def test_shorter_than_min_is_one_scene():
    assert merge([0.5], 1.2) == [(0, 1.2)]
    assert merge([], 0) == []


def test_default_min_len_keeps_fast_cuts_and_merges_flashes():
    # 실제 릴스: 0.7초 장면은 살린다
    cuts = [7.6, 10.666667, 12.0, 12.7, 14.0]
    assert normalize_scenes(cuts, 15.233) == [(0, 7.6), (7.6, 10.667), (10.667, 12.0), (12.0, 12.7),
                                              (12.7, 14.0), (14.0, 15.233)]
    # 번쩍임(2프레임)과 0.3초 간격 연속 팝업은 나누지 않는다
    assert normalize_scenes([3.0, 3.067], 6.0) == [(0, 3.0), (3.0, 6.0)]
    out = normalize_scenes([2.0, 2.3, 2.6, 2.9], 6.0)
    assert len(out) <= 4 and all(n >= 0.5 for n in lens(out))


def test_random_coverage_property():
    rng = random.Random(20261209)
    for _ in range(500):
        duration = round(rng.uniform(0.3, 90), 3)
        cuts = [rng.uniform(-1, duration + 1) for _ in range(rng.randint(0, 40))]
        out = normalize_scenes(cuts, duration)
        check(out, duration, min_len=0.5)
        assert out == normalize_scenes(list(reversed(cuts)), duration)


def test_credible_segments_filters_hallucination():
    seg = {"no_speech_prob": 0.1, "avg_logprob": -0.3, "compression_ratio": 1.2, "start": 0, "end": 1}
    assert pm.credible_segments([{**seg, "text": " 시청해 주셔서 감사합니다."}]) == []
    assert pm.credible_segments([{**seg, "text": "MBC 뉴스 김철수입니다."}]) == []
    assert pm.credible_segments([{**seg, "text": "올리브유를 둘러요", "no_speech_prob": 0.9}]) == []
    assert pm.credible_segments([{**seg, "text": "같은 말"}] * 3) == []
    kept = pm.credible_segments([{**seg, "text": " 올리브유를 둘러요"}])
    assert [s["text"] for s in kept] == ["올리브유를 둘러요"]


def frame_count(video):
    out = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v", "-show_entries",
                          "stream=nb_read_frames", "-of", "csv=p=0", str(video)],
                         check=True, capture_output=True, text=True).stdout
    return int(out.strip().strip(","))


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg 없음")
def test_clips_have_no_next_scene_frame(tmp_path):
    # 30fps에서 1/30초 격자 컷은 ms로 나누어떨어지지 않는다(내림 1.533, 올림 3.067). 프레임 밝기 = 장면 번호
    video = tmp_path / "v.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:r=30:d=4.5",
                    "-vf", "geq=lum='if(lt(N,46),40,if(lt(N,92),120,200))':cb=128:cr=128",
                    "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", str(video)], check=True)
    counts, uniform = [], []
    for k, (a, b) in enumerate([(0, 1.533), (1.533, 3.067), (3.067, 4.5)]):
        clip = tmp_path / f"{k}.mp4"
        pm.extract_clip(video, a, b, clip, pm.probe(video)["fps"])
        gray = subprocess.run(["ffmpeg", "-v", "error", "-i", str(clip), "-vf", "scale=1:1", "-pix_fmt", "gray",
                               "-fps_mode", "passthrough", "-f", "rawvideo", "-"],
                              check=True, capture_output=True).stdout
        counts.append(len(gray))
        uniform.append(max(gray) - min(gray) < 10)
    assert counts == [46, 46, 43] and all(uniform)


def line(text, conf=1.0):
    return {"text": text, "confidence": conf, "bbox": [0, 0, 1, 1]}


def test_pick_text_frames_new_captions_only():
    base = [line("바실라키스 에스테이트", 0.5), line("EG200"), line("초기수확", 0.5)]
    samples = [
        [line("바실라키스 에스테이트", 0.5), line("EG200")],        # 대표에 다 있음
        [line("초기수확", 0.5), line("폴리페놀UP", 0.5)],           # 새 자막
        [line("TODUCT OF GREEGE"), line("이름", 0.5)],              # 라벨 오독
        [line("바실라키스 에스테이트"), line("MG200"), line("중기수")],  # 덜 나온 자막
        [line("중기수확", 0.5), line("부드러움UP", 0.5)],           # 다 나온 자막
    ]
    assert pm.pick_text_frames(samples, base) == [1, 4]
    assert pm.pick_text_frames([], base) == []


def test_covered_tolerates_misread_but_not_different_short_caption():
    assert pm.covered("평소에많이", ["평소에많이먹거든"])            # 타자 효과
    assert pm.covered("일단난아님터", ["일단난아님"])                # 6자 중 1자 오독
    assert not pm.covered("중기수확", ["초기수확"])
    assert not pm.covered("평소에많이먹거든", ["평소에"])


def test_sample_times_inside_scene():
    assert pm.sample_times(12.0, 12.7, 0.5) == [12.35]
    assert pm.sample_times(0, 0.3, 0.5) == [0.15]
    out = pm.sample_times(7.6, 10.667, 0.5)
    assert len(out) == 6 and all(7.6 < t < 10.667 for t in out)


def _fake_frames(monkeypatch, sizes):
    """호출 순서(중간, 표본…)대로 sizes 바이트짜리 파일을 만든다. None이면 프레임 없음."""
    it = iter(sizes)
    times = []

    def fake(video, t, out):
        times.append(t)
        n = next(it)
        if n is not None:
            out.write_bytes(b"x" * n)
    monkeypatch.setattr(pm, "extract_keyframe", fake)
    return times


def test_scene_frames_replaces_weak_midpoint(tmp_path, monkeypatch):
    times = _fake_frames(monkeypatch, [40, 100, 70, 90])  # 중간이 최대의 60% 미만
    t, path, extra = pm.scene_frames(tmp_path / "v.mp4", 0, 1.5, 0.5, False, tmp_path)
    assert t == times[1] == 0.25 and path.stat().st_size == 100 and extra == []
    _fake_frames(monkeypatch, [61, 100, 70, None])
    assert pm.scene_frames(tmp_path / "v.mp4", 0, 1.5, 0.5, False, tmp_path)[0] == 0.75  # 중간 유지
    _fake_frames(monkeypatch, [None, None, None, None])
    with pytest.raises(RuntimeError, match="프레임"):
        pm.scene_frames(tmp_path / "none" / "v.mp4", 9, 10.5, 0.5, False, tmp_path)


def test_scene_frames_ocr_failure_keeps_keyframe(tmp_path, monkeypatch):
    _fake_frames(monkeypatch, [100, 100, 100])
    monkeypatch.setattr(pm, "ocr_image", lambda p: 1 / 0)
    t, path, extra = pm.scene_frames(tmp_path / "v.mp4", 0, 1.0, 0.5, True, tmp_path)
    assert t == 0.5 and path.is_file() and extra == []


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg 없음")
def test_text_frames_files_json_and_ocr(tmp_path, monkeypatch):
    # 색이 안 바뀌는 4초 한 장면에서 3초 뒤에만 자막이 나오는 상황 (OCR은 프레임 밝기로 흉내)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=gray:s=90x160:r=10:d=4",
                    "-vf", "geq=lum='if(lt(N,30),110,130)':cb=128:cr=128", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    str(tmp_path / "video.mp4")], check=True)

    def fake_ocr(path):
        with pm.Image.open(path) as im:
            return [line("새로운 자막")] if im.convert("L").getpixel((5, 5)) > 121 else []
    monkeypatch.setattr(pm, "ocr_image", fake_ocr)
    pm.process(tmp_path, {}, whisper=False)
    [s] = json.loads((tmp_path / "scenes.json").read_text())
    [f] = s["text_frames"]
    assert f["path"] == f"keyframes/scene-01-t{f['time']:05.2f}.jpg" and 3 <= f["time"] < 4
    items = json.loads((tmp_path / "ocr.json").read_text())["items"]
    assert list(items) == [s["keyframe"], f["path"]] and items[f["path"]]["text"] == "새로운 자막"
    assert sorted(p.name for p in (tmp_path / "keyframes").iterdir()) == sorted(p.split("/")[1] for p in items)
    # 추가 프레임도 시트에 한 칸을 차지한다
    with pm.Image.open(tmp_path / "contact-sheet.jpg") as im:
        assert im.width == 2 * (pm.THUMB_W + 8) + 8


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg 없음")
def test_keep_audio_leaves_audio_and_transcript(tmp_path):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=gray:s=64x64:r=10:d=1",
                    "-f", "lavfi", "-i", "sine=duration=1", "-pix_fmt", "yuv420p", str(tmp_path / "video.mp4")], check=True)
    (tmp_path / "audio.m4a").write_bytes(b"orig")
    (tmp_path / "transcript.srt").write_text("orig")
    out = pm.process(tmp_path, {"media": [{"dir": ".", "speech": True}]}, ocr=False, keep_audio=True)
    assert out["media"][0]["speech"] is True and out["speech"] is True
    assert (tmp_path / "audio.m4a").read_bytes() == b"orig" and (tmp_path / "transcript.srt").read_text() == "orig"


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
        assert s["text_frames"] == [] and s["start"] < s["keyframe_time"] < s["end"]
    # 클립 프레임 수 = 장면 프레임 수 (다음 장면 프레임이 섞이지 않음)
    assert [frame_count(unit / s["clip"]) for s in scenes] == [75, 125, 100]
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
