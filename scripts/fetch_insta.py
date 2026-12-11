"""인스타그램 게시물 수집기. ingest.py의 fetcher 계약 `fetch(info, out_dir) -> dict`를 구현한다.

Tier (docs/architecture.md 1절). InstaBlocked는 폴백하지 않고 바로 올린다:
    /p/ (캐러셀·단일 이미지·단일 영상)  1 gallery-dl → 2 yt-dlp → 3 Playwright(미구현, 아래 참고)
    /reel/                              1 yt-dlp → 2 gallery-dl
쿠키는 `--cookies-from-browser chrome`(Chrome Default 프로필)으로만 읽는다. 쿠키 파일을 만들지 않는다.
첫 실행 때 macOS 키체인 'Chrome Safe Storage' 승인 창이 뜬다(도구마다 한 번씩).

도구는 out_dir/.work에 `NN.{ext}`(NN = 슬라이드 번호, 단일 게시물은 01)로 받고, arrange()가 아래로 옮긴다:
    caption.txt              캡션 원문(해시태그 포함). 캡션이 없으면 빈 파일
    images/NN.{ext}          슬라이드 이미지(캐러셀·단일 이미지). 영상 슬라이드는 포스터 이미지
    slide-NN/video.mp4       캐러셀 영상 슬라이드 (process_media 영상 단위)
    video.mp4, cover.{ext}   릴스 또는 /p/ 단일 영상 게시물 (영상 단위 = out_dir), cover는 포스터
    source/{tool}.json       도구 메타데이터 목록. http_headers·cookies·"_" 키는 지운다(strip_secrets)

게시일: gallery-dl "date"는 시간대 없는 UTC 문자열이라 UTC로 읽어 타임스탬프로 넘긴다. yt-dlp는 timestamp.
지표: gallery-dl은 likes만 준다(댓글 수·조회수 없음 → None). yt-dlp는 like/comment/view_count.

2026-12-09 실측 (2-7): 캐러셀 DTR3GVDk1C7은 gallery-dl tier 1로 webp 6장(1440x1440 = width_original, 원본 해상도).
gallery-dl "count"(7)는 받지 않는 배경음악 항목까지 세므로 슬라이드 수는 받은 파일로 센다.
릴스 DVjAB4bkXI8은 yt-dlp tier 1로 720x1280(포맷 중 최대), cover는 썸네일 최대 640x1136.
yt-dlp 릴스 info에 view_count가 없어 views는 None (조회수를 얻으려면 API 원본의 play_count가 필요).

시작 전 check_session()이 Chrome Default 프로필의 sessionid 쿠키를 확인한다(없으면 InstaBlocked).
2026-12-09 실측: 비로그인이면 gallery-dl은 media info API에서 401, yt-dlp는 메타데이터까지는 받는다.

요청 간격: 도구를 부를 때마다 throttle()로 3~8초 쉰다(INSTA_NO_SLEEP=1이면 생략). 일괄 처리는 호출하는 쪽이
10건 단위로 끊고, InstaBlocked가 나오면 멈춘다.
"""

import json
import os
import random
import re
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

VIDEO_EXT = {"mp4", "mov", "m4v", "webm", "mkv"}
IMAGE_EXT = {"jpg", "jpeg", "png", "webp", "heic", "gif"}
TOOL_TIMEOUT = 300  # 키체인 승인 대기 포함
MEDIA_RE = re.compile(r"^(\d{2})\.([A-Za-z0-9]+)$")

BLOCK_PATTERNS = [
    r"login required", r"login_required", r"redirect\w* to (the )?login", r"/accounts/login",
    r"401 unauthorized", r"429 too many requests", r"http error 429", r"too many requests",
    r"checkpoint", r"challenge_required", r"please wait a few minutes", r"rate-?limit",
    # 쿠키 복호화 실패: 키체인 거부. 계속하면 비로그인 요청이 되어 차단 위험만 커진다
    r"no key found", r"failed to read from keyring",
]
SECRET_KEYS = {"http_headers", "cookies", "requested_downloads", "filepath", "filename"}
SECRET_MARKERS = ("sessionid", "csrftoken", "ds_user_id")


class InstaBlocked(RuntimeError):
    """계정 제한·로그인 요구·쿠키 추출 실패. 일괄 처리는 여기서 멈추고 사용자에게 보고한다."""


def throttle(lo: float = 3, hi: float = 8) -> None:
    if os.environ.get("INSTA_NO_SLEEP") != "1":
        time.sleep(random.uniform(lo, hi))


def blocked_reason(text: str) -> str | None:
    t = (text or "").lower()
    for p in BLOCK_PATTERNS:
        if m := re.search(p, t):
            line = next(ln for ln in t.splitlines() if m.group(0) in ln)
            return line.strip()[:200]
    return None


# 프로필을 빼면 yt-dlp·gallery-dl이 "가장 최근에 쓴 프로필"의 쿠키를 골라 다른 계정으로 수집할 수 있다.
# gallery-dl은 이름을 표시 이름과 먼저 대조하므로 경로로 준다.
CHROME_PROFILE = str(Path.home() / "Library/Application Support/Google/Chrome/Default")

_session_ok = False


def check_session() -> None:
    """Chrome Default 프로필에 인스타 sessionid가 있는지 메모리에서만 확인한다(네트워크·파일 없음).
    없으면 도구가 비로그인으로 요청해 401·차단만 부르므로 시작 전에 멈춘다."""
    global _session_ok
    if _session_ok or os.environ.get("INSTA_SKIP_SESSION_CHECK") == "1":
        return
    from yt_dlp.cookies import extract_cookies_from_browser

    # shortcut: 키체인 승인 창이 안 닫히면 여기서 멈춘다(타임아웃 없음). 문제 되면 서브프로세스로 옮긴다
    jar = extract_cookies_from_browser("chrome", CHROME_PROFILE)
    if not any(c.name == "sessionid" and c.domain.endswith("instagram.com") for c in jar):
        raise InstaBlocked("Chrome Default 프로필에 인스타그램 로그인(sessionid 쿠키)이 없음: 로그인 후 다시 시도")
    _session_ok = True


def run_tool(cmd: list[str], benign: str | None = None) -> None:
    """benign: 종료 코드가 0이 아니어도 모든 ERROR 줄이 이 정규식에 맞으면 성공으로 본다."""
    throttle()
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=TOOL_TIMEOUT)
    except subprocess.TimeoutExpired as e:
        raise InstaBlocked(f"{cmd[2]} 시간 초과({TOOL_TIMEOUT}s): 키체인 승인 대기 또는 응답 없음") from e
    out = f"{p.stdout}\n{p.stderr}"
    if reason := blocked_reason(out):
        raise InstaBlocked(f"{cmd[2]}: {reason}")
    errors = [ln for ln in p.stderr.splitlines() if ln.startswith("ERROR:")]
    if p.returncode != 0 and not (benign and errors and all(re.search(benign, ln) for ln in errors)):
        tail = " ".join(p.stderr.strip().splitlines()[-3:])
        raise RuntimeError(f"{cmd[2]} 실패 ({p.returncode}): {tail}")


def run_gallery_dl(url: str, work: Path) -> list[dict]:
    run_tool([sys.executable, "-m", "gallery_dl", "--config-ignore", "--cookies-from-browser", f"chrome:{CHROME_PROFILE}",
              "-D", str(work), "-f", "{num:>02}.{extension}", "--write-metadata",
              "-o", "previews=video", url])  # previews=video: 영상 슬라이드의 포스터 이미지도 받는다
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(work.glob("*.json"))]


def run_ytdlp(url: str, work: Path) -> list[dict]:
    run_tool([sys.executable, "-m", "yt_dlp", "--ignore-config", "--cookies-from-browser", f"chrome:{CHROME_PROFILE}",
              "--no-progress", "--ignore-errors", "-P", str(work),
              "-o", "%(playlist_index&{:02d}|01)s.%(ext)s", "-o", "infojson:%(playlist_index&{:02d}|post)s",
              "--write-info-json", "--write-thumbnail", "--ignore-no-formats-error",
              "-f", "bv*+ba/b", "--merge-output-format", "mp4", url],
             # 캐러셀 이미지 슬라이드는 영상이 없어 다운로드 단계에서 이 ERROR가 난다. 썸네일·info json은 이미 써진 뒤다
             benign=r"No video formats found")
    # post.info.json(게시물 또는 캐러셀 플레이리스트)이 맨 앞
    files = sorted(work.glob("*.info.json"), key=lambda p: (not p.name.startswith("post"), p.name))
    return [json.loads(p.read_text(encoding="utf-8")) for p in files]


def run_playwright(url: str, work: Path) -> list[dict]:
    # shortcut: 미구현. 로그인 쿠키를 넣을 방법이 Chrome 프로필 직접 실행(Chrome이 켜져 있으면 잠김)이나
    # 쿠키 파일(규칙 12 위반)뿐이다. gallery-dl·yt-dlp가 둘 다 실패하는 사례가 나오면 그때 만든다.
    raise NotImplementedError("Playwright 폴백 미구현: 브라우저에서 슬라이드를 수동 저장해 주세요")


def strip_secrets(obj):
    """쿠키·헤더·로컬 경로·비공개("_") 키를 재귀로 지운다."""
    if isinstance(obj, dict):
        return {k: strip_secrets(v) for k, v in obj.items()
                if k not in SECRET_KEYS and not k.startswith("_") and "cookie" not in k.lower()}
    if isinstance(obj, list):
        return [strip_secrets(v) for v in obj]
    return obj


def dump_source(metas: list[dict]) -> str:
    text = json.dumps(strip_secrets(metas), ensure_ascii=False, indent=2) + "\n"
    if found := [s for s in SECRET_MARKERS if s in text]:
        raise RuntimeError(f"메타데이터에 비밀값 흔적 {found}: 저장하지 않음")
    return text


def collect_items(work: Path) -> dict[int, dict]:
    """{슬라이드 번호: {"image": Path|None, "video": Path|None}}"""
    items: dict[int, dict] = {}
    for p in sorted(work.iterdir()):
        m = MEDIA_RE.match(p.name)
        if not m:
            continue
        ext = m.group(2).lower()
        kind = "video" if ext in VIDEO_EXT else "image" if ext in IMAGE_EXT else None
        if kind:
            items.setdefault(int(m.group(1)), {"image": None, "video": None})[kind] = p
    return items


def decide_format(items: dict[int, dict]) -> str:
    if len(items) > 1:
        return "carousel"
    (only,) = items.values()
    return "reel" if only["video"] else "single-image"


def arrange(items: dict[int, dict], fmt: str, out_dir: Path) -> list[str]:
    notes = []
    if fmt == "reel":
        (only,) = items.values()
        only["video"].rename(out_dir / "video.mp4")
        if img := only["image"]:
            img.rename(out_dir / f"cover{img.suffix.lower()}")
        return notes
    (out_dir / "images").mkdir()
    for n, it in sorted(items.items()):
        if img := it["image"]:
            img.rename(out_dir / "images" / f"{n:02d}{img.suffix.lower()}")
        else:
            notes.append(f"슬라이드 {n:02d} 이미지(포스터) 없음")
        if vid := it["video"]:
            (out_dir / f"slide-{n:02d}").mkdir()
            vid.rename(out_dir / f"slide-{n:02d}" / "video.mp4")
    if missing := sorted(set(range(1, max(items) + 1)) - set(items)):
        notes.append(f"슬라이드 번호 누락: {missing}")
    return notes


def utc_timestamp(s) -> int | None:
    if not s:
        return None
    dt = datetime.fromisoformat(str(s))
    return int((dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).timestamp())


def post_from_gallery_dl(metas: list[dict]) -> dict:
    m = metas[0]
    return {"username": m.get("username"), "caption": m.get("description") or "",
            "published_at": utc_timestamp(m.get("post_date") or m.get("date")),
            "likes": m.get("likes"), "comments": None, "views": None, "duration": None}


def post_from_ytdlp(metas: list[dict]) -> dict:
    m = metas[0]
    return {"username": m.get("channel"), "caption": m.get("description") or "",
            "published_at": m.get("timestamp"), "likes": m.get("like_count"),
            "comments": m.get("comment_count"), "views": m.get("view_count"), "duration": m.get("duration")}


def caption_title(caption: str) -> str | None:
    return next((ln.strip() for ln in (caption or "").splitlines() if ln.strip()), None)


def hashtags(caption: str) -> list[str]:
    return list(dict.fromkeys(re.findall(r"#(\w+)", caption or "")))


def build_result(post: dict, items: dict[int, dict], fmt: str, tool: str, tier: int, notes: list[str]) -> dict:
    if not post.get("username"):
        raise RuntimeError("계정명을 메타데이터에서 찾지 못함")
    caption = post["caption"]
    out = {
        "handle": post["username"].lower(),
        "format": fmt,
        "published_at": post["published_at"],
        "title": caption_title(caption),
        "metrics": {"likes": post["likes"], "comments": post["comments"],
                    "views": post["views"] if fmt == "reel" else None},
        "extraction": {"tool": tool, "tier": tier, "notes": notes},
        "text": caption,
        "caption": caption,
        "hashtags": hashtags(caption),
    }
    if fmt == "reel":
        out["duration"] = post["duration"]
    else:
        out["slide_count"] = len(items)
        out["video_slides"] = [n for n, it in sorted(items.items()) if it["video"]]
    return out


TIERS = {
    "p": [("gallery-dl", run_gallery_dl, post_from_gallery_dl), ("yt-dlp", run_ytdlp, post_from_ytdlp),
          ("playwright", run_playwright, None)],
    "reel": [("yt-dlp", run_ytdlp, post_from_ytdlp), ("gallery-dl", run_gallery_dl, post_from_gallery_dl)],
}


def fetch(info: dict, out_dir) -> dict:
    check_session()
    out_dir = Path(out_dir)
    work = out_dir / ".work"
    notes: list[str] = []
    for tier, (tool, runner, to_post) in enumerate(TIERS[info["url_kind"]], 1):
        for p in out_dir.iterdir():  # 앞 tier가 남긴 파일 정리
            shutil.rmtree(p) if p.is_dir() else p.unlink()
        work.mkdir()
        try:
            metas = runner(info["url"], work)
            items = collect_items(work)
            if not metas or not items:
                raise RuntimeError("받은 미디어·메타데이터 없음")
            post = to_post(metas)
            fmt = decide_format(items)
            source = dump_source(metas)
            step_notes = arrange(items, fmt, out_dir)
            (out_dir / "source").mkdir()
            (out_dir / "source" / f"{tool}.json").write_text(source, encoding="utf-8")
            (out_dir / "caption.txt").write_text(post["caption"], encoding="utf-8")
            if tool == "gallery-dl":
                step_notes.append("gallery-dl은 댓글 수·조회수를 주지 않음")
            return build_result(post, items, fmt, tool, tier, notes + step_notes)
        except InstaBlocked:
            raise
        except Exception as e:
            notes.append(f"tier {tier} {tool} 실패: {type(e).__name__}: {e}"[:300])
        finally:
            shutil.rmtree(work, ignore_errors=True)
    raise RuntimeError(" / ".join(notes))
