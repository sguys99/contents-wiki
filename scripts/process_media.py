"""미디어 처리: 영상 단위(video unit)별 오디오 분리, 전사, 장면 분할·보정, 키프레임, 클립, 컨택트 시트 + 이미지 OCR.

사용법 (수동 재처리):
    uv run python scripts/process_media.py DIR [--no-whisper] [--no-ocr]

영상 단위 = video.mp4가 들어 있는 폴더. 파생 파일은 같은 폴더에 둔다.
    릴스·단일 영상        out_dir/video.mp4
    캐러셀 영상 슬라이드  out_dir/slide-NN/video.mp4
    블로그 삽입 영상      out_dir/video-NN/video.mp4
단위마다: audio.m4a(오디오 있을 때), transcript.srt, scenes.json, keyframes/scene-NN.jpg,
clips/scene-NN.mp4(원본 해상도, libx264 CRF 18), contact-sheet.jpg.

ingest.py는 tmp 폴더에서 process(out_dir, meta)를 부르고 그 폴더를 stem 이름으로 옮기므로,
반환값과 파일 안의 경로는 모두 단위 폴더(또는 out_dir) 기준 상대 경로다.

음성 판별 (transcript.srt가 비면 speech=false):
    세그먼트는 no_speech_prob < 0.6, avg_logprob > -1.0, compression_ratio <= 2.4이고
    HALLUCINATIONS 문구가 아니어야 믿을 만한 음성으로 본다. 같은 문장만 3번 이상 반복되면
    음악 위 환각으로 보고 버린다. 남은 세그먼트만 srt에 쓴다.
PROCESS_MEDIA_NO_WHISPER=1 또는 process(..., whisper=False)면 전사를 건너뛴다 (speech=null).

OCR (영상이 없는 블로그·캐러셀도 실행): images/*(GIF는 첫 프레임), cover.*, 단위별 keyframes/scene-NN.jpg
→ out_dir/ocr.json 하나. {"engine", "items": {상대경로: {"text", "lines": [{text, confidence, bbox}]}}}
    bbox = [x, y, w, h] 0~1, 좌상단 원점 (Vision은 좌하단 원점이라 뒤집는다). 줄은 위→아래, 같은 줄은 왼→오른.
    confidence < OCR_MIN_CONF(0.3) 줄은 버린다. 글자 없는 항목도 키를 남긴다(빈 text). 실패 항목은 "error" 키.
    meta에는 {ocr: {count, with_text}}만 넣는다. ocr.json은 검색·협찬 감지 보조용이고 인용 전엔 이미지를 직접 본다.
PROCESS_MEDIA_NO_OCR=1 또는 process(..., ocr=False)면 OCR을 건너뛴다.
"""

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WHISPER_MODEL = "mlx-community/whisper-large-v3-turbo"
SCENE_THRESHOLD = 0.3
THUMB_W = 360
FONT = "/System/Library/Fonts/AppleSDGothicNeo.ttc"
OCR_ENGINE = "ocrmac vision ko-KR,en-US"
OCR_LANGS = ["ko-KR", "en-US"]
OCR_MIN_CONF = 0.3  # 이보다 낮은 줄은 대부분 무늬·질감을 글자로 본 잡음
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}

# 음악만 있는 구간에서 whisper가 지어내는 문구 (공백 제거 후 부분 일치)
HALLUCINATIONS = [
    r"시청해주셔서감사합니다", r"시청해주셔서고맙습니다", r"구독과좋아요", r"구독좋아요", r"좋아요와구독",
    r"구독부탁", r"다음영상에서만나요", r"(MBC|KBS|SBS|YTN|JTBC|EBS)뉴스", r"뉴스[가-힣]{2,3}입니다$",
    r"자막제공", r"자막by", r"한글자막", r"^[♪♫\s.…]*$", r"^\(?(음악|박수|웃음)\)?\.?$",
]


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        tail = " ".join(p.stderr.strip().splitlines()[-3:])
        raise RuntimeError(f"{cmd[0]} 실패 ({p.returncode}): {tail}")
    return p


def probe(video: Path) -> dict:
    info = json.loads(run(["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(video)]).stdout)
    streams = info.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if v is None:
        raise RuntimeError(f"영상 스트림 없음: {video}")
    duration = float(info.get("format", {}).get("duration") or v.get("duration") or 0)
    if duration <= 0:
        raise RuntimeError(f"영상 길이를 알 수 없음: {video}")
    # shortcut: 회전 메타데이터(세로 촬영 rotate=90)는 반영 안 함, 인스타 영상에서 보이면 추가
    return {"duration": duration, "width": v.get("width"), "height": v.get("height"),
            "has_audio": a is not None, "audio_codec": a.get("codec_name") if a else None}


def extract_audio(video: Path, out: Path, codec: str | None) -> None:
    base = ["ffmpeg", "-y", "-v", "error", "-i", str(video), "-vn", "-map", "0:a:0"]
    if codec == "aac":
        try:
            run(base + ["-c:a", "copy", str(out)])
            return
        except RuntimeError:
            pass
    run(base + ["-c:a", "aac", "-b:a", "192k", str(out)])


def credible_segments(segments: list[dict]) -> list[dict]:
    keep = []
    for s in segments:
        text = s.get("text", "").strip()
        squashed = re.sub(r"\s+", "", text)
        if (not squashed or s.get("no_speech_prob", 0) >= 0.6 or s.get("avg_logprob", 0) <= -1.0
                or s.get("compression_ratio", 0) > 2.4
                or any(re.search(p, squashed, re.I) for p in HALLUCINATIONS)):
            continue
        keep.append({**s, "text": text})
    if len(keep) >= 3 and len({s["text"] for s in keep}) == 1:
        return []
    return keep


def srt_time(t: float) -> str:
    ms = round(t * 1000)
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def write_srt(segments: list[dict], path: Path) -> None:
    blocks = [f"{i}\n{srt_time(s['start'])} --> {srt_time(s['end'])}\n{s['text']}\n"
              for i, s in enumerate(segments, 1)]
    path.write_text("\n".join(blocks), encoding="utf-8")


SILENCE_MAX_DB = -50.0  # 최대 음량이 이보다 작으면 무음으로 본다 (무음에서도 whisper가 "감사합니다." 등을 지어냄)


def max_volume(audio: Path) -> float:
    err = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(audio), "-af", "volumedetect", "-f", "null", "-"]).stderr
    m = re.search(r"max_volume:\s*(-?[\d.]+|-inf) dB", err)
    return float(m.group(1)) if m else 0.0


def transcribe(audio: Path, srt: Path) -> bool:
    if max_volume(audio) < SILENCE_MAX_DB:
        write_srt([], srt)
        return False
    import mlx_whisper  # 무거운 import라 전사할 때만

    result = mlx_whisper.transcribe(str(audio), path_or_hf_repo=WHISPER_MODEL, language="ko",
                                    condition_on_previous_text=False)  # 환각 반복 고리를 끊는다
    segs = credible_segments(result.get("segments", []))
    write_srt(segs, srt)
    return bool(segs)


def detect_cuts(video: Path) -> list[float]:
    p = run(["ffmpeg", "-v", "info", "-nostats", "-i", str(video), "-an",
             "-filter:v", f"select='gt(scene,{SCENE_THRESHOLD})',showinfo", "-f", "null", "-"])
    return [float(t) for t in re.findall(r"pts_time:\s*([\d.]+)", p.stderr)]


def normalize_scenes(cuts: list[float], duration: float, min_len=1.5, max_len=8.0) -> list[tuple[float, float]]:
    """장면 경계를 0.01초 격자에서 보정한다.
    - min_len 미만 장면은 이웃과 합친다: 첫 장면은 다음, 마지막 장면은 이전, 가운데는 더 짧은 이웃
      (같으면 이전). 앞에서부터 하나씩 합치고 다시 본다. 영상 전체가 min_len보다 짧으면 한 장면.
    - max_len 초과 장면은 ceil(길이/max_len)개로 균등 분할한다 (조각 ≥ max_len/2라 min_len을 지킨다).
    반환 장면은 [0, duration]을 빈틈없이 덮는다."""
    total = round(duration * 100)
    if total <= 0:
        return []
    lo, hi = round(min_len * 100), round(max_len * 100)
    bounds = sorted({0, total} | {round(c * 100) for c in cuts if 0 < round(c * 100) < total})
    scenes = [[a, b] for a, b in zip(bounds, bounds[1:])]

    while len(scenes) > 1:
        i = next((i for i, (a, b) in enumerate(scenes) if b - a < lo), None)
        if i is None:
            break
        if i == 0:
            j = 1
        elif i == len(scenes) - 1:
            j = i - 1
        else:
            prev, nxt = scenes[i - 1], scenes[i + 1]
            j = i + 1 if nxt[1] - nxt[0] < prev[1] - prev[0] else i - 1
        a, b = min(i, j), max(i, j)
        scenes[a:b + 1] = [[scenes[a][0], scenes[b][1]]]

    out = []
    for a, b in scenes:
        n = -(-(b - a) // hi)
        pts = [a + round(k * (b - a) / n) for k in range(n)] + [b]
        out += [(x / 100, y / 100) for x, y in zip(pts, pts[1:])]
    return out


def extract_keyframe(video: Path, t: float, out: Path) -> None:
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", str(video), "-frames:v", "1", "-q:v", "2", str(out)])


def extract_clip(video: Path, start: float, end: float, out: Path) -> None:
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{start:.3f}", "-i", str(video), "-t", f"{end - start:.3f}",
         "-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-crf", "18", "-preset", "medium",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)])


def mmss(t: float) -> str:
    s = int(t)
    return f"{s // 60:02d}:{s % 60:02d}"


def contact_sheet(unit: Path, scenes: list[dict], out: Path) -> None:
    try:
        font = ImageFont.truetype(FONT, 22)
    except OSError:
        font = ImageFont.load_default(size=22)
    thumbs = []
    for s in scenes:
        im = Image.open(unit / s["keyframe"]).convert("RGB")
        thumbs.append(im.resize((THUMB_W, max(1, round(im.height * THUMB_W / im.width))), Image.LANCZOS))
    cols = min(len(thumbs), 4 if len(thumbs) <= 12 else 5)
    rows = math.ceil(len(thumbs) / cols)
    th, label_h, gap = max(t.height for t in thumbs), 36, 8
    sheet = Image.new("RGB", (cols * (THUMB_W + gap) + gap, rows * (th + label_h + gap) + gap), "#e4e4e4")
    draw = ImageDraw.Draw(sheet)
    for k, (s, t) in enumerate(zip(scenes, thumbs)):
        x, y = gap + k % cols * (THUMB_W + gap), gap + k // cols * (th + label_h + gap)
        sheet.paste(t, (x, y))
        draw.text((x + 4, y + th + 6), f"{s['id']:02d}  {mmss(s['start'])}–{mmss(s['end'])}", fill="black", font=font)
    sheet.save(out, quality=85, optimize=True)


def process_unit(unit: Path, whisper: bool = True) -> dict:
    video = unit / "video.mp4"
    info = probe(video)
    entry = {"duration": round(info["duration"], 2), "width": info["width"], "height": info["height"],
             "has_audio": info["has_audio"], "speech": False}

    srt = unit / "transcript.srt"
    if info["has_audio"]:
        extract_audio(video, unit / "audio.m4a", info["audio_codec"])
        if not whisper:
            entry["speech"] = None
            entry["note"] = "전사 생략"
        else:
            try:
                entry["speech"] = transcribe(unit / "audio.m4a", srt)
            except Exception as e:
                entry["speech"] = None
                entry["note"] = f"전사 실패: {type(e).__name__}: {e}"[:200]
    else:
        srt.write_text("", encoding="utf-8")

    spans = normalize_scenes(detect_cuts(video), info["duration"])
    for d in ("keyframes", "clips"):  # 재처리 때 이전 장면 파일이 남지 않게
        shutil.rmtree(unit / d, ignore_errors=True)
        (unit / d).mkdir()
    scenes = []
    for i, (start, end) in enumerate(spans, 1):
        s = {"id": i, "start": round(start, 2), "end": round(end, 2),
             "keyframe": f"keyframes/scene-{i:02d}.jpg", "clip": f"clips/scene-{i:02d}.mp4"}
        extract_keyframe(video, (start + end) / 2, unit / s["keyframe"])
        extract_clip(video, start, end, unit / s["clip"])
        scenes.append(s)
    (unit / "scenes.json").write_text(json.dumps(scenes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    contact_sheet(unit, scenes, unit / "contact-sheet.jpg")
    entry["scene_count"] = len(scenes)
    return entry


def ocr_lines(results: list) -> list[dict]:
    """ocrmac 결과 [(text, conf, [x, y, w, h] 좌하단 원점)] → 읽는 순서로 정렬·필터한 줄."""
    lines = [{"text": t.strip(), "confidence": round(c, 3), "bbox": [round(x, 4), round(1 - y - h, 4), round(w, 4), round(h, 4)]}
             for t, c, (x, y, w, h) in results if c >= OCR_MIN_CONF and t.strip()]
    rows: list[list[dict]] = []
    for ln in sorted(lines, key=lambda ln: ln["bbox"][1]):
        first = rows[-1][0]["bbox"] if rows else None
        if first and ln["bbox"][1] < first[1] + first[3] / 2:  # 윗변이 행 첫 줄의 세로 중앙보다 위면 같은 행
            rows[-1].append(ln)
        else:
            rows.append([ln])
    return [ln for row in rows for ln in sorted(row, key=lambda ln: ln["bbox"][0])]


def ocr_image(path: Path) -> list[dict]:
    from ocrmac import ocrmac  # pyobjc Vision import가 무거워 OCR할 때만

    with Image.open(path) as im:  # GIF·WebP는 첫 프레임
        rgb = im.convert("RGB")
    return ocr_lines(ocrmac.OCR(rgb, framework="vision", language_preference=OCR_LANGS).recognize())


def ocr_targets(out_dir: Path, units: list[Path]) -> list[Path]:
    imgs = sorted(p for p in (out_dir / "images").glob("*") if p.suffix.lower() in IMAGE_EXTS)
    imgs += sorted(p for p in out_dir.glob("cover.*") if p.suffix.lower() in IMAGE_EXTS)
    for unit in units:
        imgs += sorted((unit / "keyframes").glob("scene-*.jpg"))
    return imgs


def run_ocr(out_dir: Path, targets: list[Path]) -> dict:
    items = {}
    for path in targets:
        try:
            lines = ocr_image(path)
            items[path.relative_to(out_dir).as_posix()] = {"text": "\n".join(ln["text"] for ln in lines), "lines": lines}
        except Exception as e:  # 이미지 한 장 때문에 수집 전체를 버리지 않는다
            items[path.relative_to(out_dir).as_posix()] = {"text": "", "lines": [], "error": f"{type(e).__name__}: {e}"[:200]}
    (out_dir / "ocr.json").write_text(json.dumps({"engine": OCR_ENGINE, "items": items}, ensure_ascii=False, indent=2) + "\n",
                                      encoding="utf-8")
    stats = {"count": len(items), "with_text": sum(bool(v["text"]) for v in items.values())}
    if errors := sum("error" in v for v in items.values()):
        stats["errors"] = errors
    return stats


def find_units(out_dir: Path) -> list[Path]:
    units = [out_dir] if (out_dir / "video.mp4").is_file() else []
    units += sorted(p.parent for p in out_dir.glob("slide-*/video.mp4"))
    units += sorted(p.parent for p in out_dir.glob("video-*/video.mp4"))
    return units


def process(out_dir: Path, meta: dict | None = None, whisper: bool | None = None, ocr: bool | None = None) -> dict:
    """ingest.py 계약. meta에 합칠 {media, duration, speech}(영상 있을 때)와 {ocr}(OCR 대상 있을 때)를 돌려준다."""
    out_dir = Path(out_dir)
    if whisper is None:
        whisper = os.environ.get("PROCESS_MEDIA_NO_WHISPER") != "1"
    if ocr is None:
        ocr = os.environ.get("PROCESS_MEDIA_NO_OCR") != "1"
    units = find_units(out_dir)
    result = {}
    media = []
    for unit in units:
        try:
            entry = process_unit(unit, whisper)
        except Exception as e:
            raise RuntimeError(f"{unit.relative_to(out_dir).as_posix()}: {e}") from e
        media.append({"dir": unit.relative_to(out_dir).as_posix(), **entry})
    if media:
        flags = [m["speech"] for m in media]
        speech = True if True in flags else (None if None in flags else False)
        result = {"media": media, "duration": round(sum(m["duration"] for m in media), 2), "speech": speech}
    if ocr and (targets := ocr_targets(out_dir, units)):  # 키프레임이 생긴 뒤라 마지막에
        result["ocr"] = run_ocr(out_dir, targets)
    return result


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="폴더 안 영상 단위·이미지를 처리하고 결과 dict를 출력")
    ap.add_argument("dir", type=Path)
    ap.add_argument("--no-whisper", action="store_true", help="전사 생략")
    ap.add_argument("--no-ocr", action="store_true", help="OCR 생략")
    args = ap.parse_args(argv)
    result = process(args.dir, {}, whisper=False if args.no_whisper else None, ocr=False if args.no_ocr else None)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
