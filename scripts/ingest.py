"""게시물 URL 하나를 raw/{platform}/{stem}/ 아카이브로 만드는 진입점.

사용법:
    uv run python scripts/ingest.py URL [--force] [--notion-meta JSON] [--skip-media] [--raw-root raw]
    uv run python scripts/ingest.py --batch FILE [--limit N] [--force] [--skip-media] [--raw-root raw]
    uv run python scripts/ingest.py --check URL [URL ...] [--json] [--raw-root raw]
    uv run python scripts/ingest.py --check --batch FILE [--json] [--raw-root raw]
    uv run python scripts/ingest.py --reprocess-media STEM [--raw-root raw]   # 사용자 승인이 있을 때만

단건(URL): 종료 코드 0 = 수집 또는 skip, 1 = 실패.

상태 확인(--check, run_check): 수집하지 않는다. 네트워크·파일 쓰기 없음. URL마다 상태 하나:
    위키완료 = raw 있음(find_existing) + {raw-root의 부모}/wiki/posts/{stem}.md 있음
    수집완료 = raw 있음, 위키 페이지 없음
    실패     = raw 없음, raw/_failed.md에 같은 게시물(정규화한 platform+postid)의 행이 있음 (가장 아래 행 = 최신)
    미수집   = 위 어느 것도 아님
    URL 오류 = parse_url 실패. Notion `수집 상태` 값이 아니다(앞의 4개는 plan 5-1 select 값과 같은 글자).
    --batch FILE은 수집용과 같은 JSONL이고 notion_meta는 notion_url만 읽어 결과에 싣는다.
    텍스트 출력: 줄마다 "상태<TAB>stem 또는 -<TAB>입력 URL"(실패면 일시·단계·사유) + 상태별 개수.
    --json: 입력마다 {input, url, platform, postid, status, stem, wiki, published_at, date_source,
            last_failure{time, stage, reason}|null, notion_url[, error]} 배열. published_at·date_source는 meta.json 값.
            last_failure는 상태와 관계없이 _failed.md의 최신 행(누적 로그라 수집 성공 뒤에도 남는다).
    --force·--limit·--notion-meta·--skip-media와 함께 쓸 수 없다. 종료 코드 0, FILE 오류 1, 인자 오류 2.

일괄(--batch FILE, run_batch): FILE은 JSONL. 한 줄에 {"url": "...", "notion_meta": {...} | null}.
    notion_meta는 --notion-meta와 같은 형태(영문 키 또는 Notion 속성명, 객체나 JSON 문자열). 빈 줄·#으로 시작하는 줄은 무시.
    파일 전체를 먼저 검사하고 형식이 틀린 줄이 있으면 아무것도 수집하지 않고 종료 코드 1.
    위에서부터 처리한다. 이미 수집된 게시물(parse_url + find_existing)은 "skip: {stem}"만 찍고 넘어간다(--force면 다시 수집).
    새로 시도한 건이 --limit(기본 10, CLAUDE.md "10건 단위")에 닿으면 멈추고 남은 건수를 알린다.
    같은 명령을 다시 실행하면 수집된 건은 skip되어 이어서 처리된다.
    즉시 중단: InstaBlocked(_failed.md "계정 제한 의심"), 인스타 실패가 3건 연속(블로그 건은 연속 횟수를 바꾸지 않음,
    인스타 성공이면 0으로). 블로그 실패는 기록만 하고 계속한다.
    실패 기록은 ingest()가 건마다 _failed.md에 한 줄 남긴다(일괄 처리는 따로 기록하지 않음).
    끝에 요약: 수집 / 건너뜀 / 실패(URL·사유) / 중단 사유 / 남은 건(아직 수집 안 된 줄 수).
    종료 코드: 0 = 실패 없음(한도로 멈춘 경우 포함), 1 = 실패 1건 이상 또는 FILE 형식 오류,
              2 = 인자 오류(argparse 기본값), 3 = 계정 제한 의심으로 중단(사용자 확인 전 재실행 금지).

미디어 재처리(--reprocess-media STEM, reprocess_media): 사용자가 그 게시물의 재처리를 승인했을 때만 쓴다
    (raw는 불변이 원칙). 저장된 video.mp4로 파생 파일(키프레임·클립·scenes.json·contact-sheet·ocr.json)만
    다시 만든다. 네트워크 없음, 재전사 없음. 작업 사본에서 처리하고 그 밖의 파일(영상·오디오·전사·캡션·이미지·source)의
    sha256이 같을 때만 폴더를 바꿔 넣는다. meta.json은 media·duration·speech·ocr와 disclosure_hint의
    ocr·transcript 항목만 바뀐다. 영상이 있고 미디어 처리까지 끝난 게시물만 된다. 종료 코드 0 / 1.

흐름: parse_url → find_existing(있고 --force 아니면 "skip: {stem}") → fetch(raw/{platform}/.tmp-{postid})
→ 게시일 KST 변환(없으면 수집일, date_source: collected) → make_stem → process_media(--skip-media면 생략)
→ disclosure_hint(제목·캡션·본문 + ocr.json + transcript.srt에서 키워드와 위치) → meta.json → tmp를 raw/{platform}/{stem}으로 rename. --force일 때 기존 폴더는 새 수집이 끝난 뒤에만 지운다.
실패하면 raw/_failed.md에 한 줄 추가하고 종료 코드 1. tmp 폴더는 남기지 않는다.

Fetcher 계약 (scripts/fetch_blog.py, scripts/fetch_insta.py):
    fetch(info: dict, out_dir: Path) -> dict
    - info: parse_url() 결과 + "force". out_dir: 비어 있는 작업 폴더. 파일 배치는 docs/architecture.md 2절.
    - 반환 필수 키:
        handle        str. blogId / 인스타 계정명 (ingest가 소문자화)
        format        "blog-post" | "carousel" | "reel" | "single-image"
        published_at  to_kst_date()가 받는 값 또는 None. 시간대 없는 문자열은 KST로 본다.
                      UTC naive 값(gallery-dl "date" 등)은 타임스탬프나 offset 붙은 문자열로 넘길 것.
                      yt-dlp는 upload_date(UTC 날짜)보다 timestamp를 우선한다.
        title         str | None. 블로그 제목 / 인스타 캡션 첫 줄
        metrics       {likes, comments, views}, 각 int | None
        extraction    dict. 예: {tool: "requests"|"playwright"|"gallery-dl"|"yt-dlp", tier: 1|2|3, notes: [...]}
    - 선택 키: text(협찬 키워드 감지용 본문, meta.json에는 저장 안 함), caption, hashtags, slide_count,
      image_count, videos, duration 등 플랫폼별 값. 그대로 meta.json에 들어간다.
    - 실패하면 예외를 던진다.

process_media.process(out_dir: Path, meta: dict) -> dict  (선택)
    fetch 뒤에 실행되고 meta에 합칠 키(speech, scenes, ocr 등)를 돌려준다.
    모듈이나 함수가 아직 없으면 건너뛰고 extraction.notes에 남긴다.
"""

import argparse
import hashlib
import importlib
import json
import re
import shutil
import sys
from datetime import date, datetime
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from wiki_common import PRODUCT_TAGS  # Notion 태그 → 제품 slug (lint_wiki.py와 공유)

KST = ZoneInfo("Asia/Seoul")

# schema.md 5절과 같은 정규식. 그룹: 날짜, handle, postid
STEM_RE = {
    "blog": re.compile(r"^(\d{8})-blog-([a-z0-9_-]+)-(\d+)$"),
    "insta": re.compile(r"^(\d{8})-insta-([a-z0-9._]+)-([A-Za-z0-9_-]+)$"),
}

NOTION_KEYS = {
    "name": "이름/채널",
    "campaign_no": "번호",
    "post_type": "게시물 유형",
    "route": "경로",
    "sponsored_qty": "협찬 수량",
    "product_tags": "협찬 제품 태그",
    "notion_url": "url",
}

# 소문자로 적는다(본문을 소문자화해 비교). 겹치는 키워드("[광고]"와 "광고")는 둘 다 잡힌다.
# 오탐 주의: "광고"는 "광고 아님", "광고판" 같은 말에도 걸린다. 그래서 disclosure_hint는 참고값이고
# 판단은 write-wiki가 source 위치를 직접 보고 한다. "내돈내산"은 어느 키워드에도 걸리지 않아야 한다.
DISCLOSURE_KEYWORDS = [
    "[광고]", "광고", "협찬", "제공받아", "제공 받아", "제공을 받아", "지원받아", "지원 받아", "원고료", "소정의 원고료",
    "제품제공", "제품 제공", "제공받고", "제공 받고", "수수료를 받", "수수료를 제공받",
    "유료광고", "유료 광고 포함", "체험단", "브랜드로부터", "업체로부터", "paid partnership",
    "#ad", "#sponsored", "#협찬", "#광고",
]

FAILED_HEADER = """# 수집 실패 기록

`scripts/ingest.py`가 실패할 때마다 한 줄씩 추가한다.

| 일시(KST) | URL | 단계 | 사유 | 다음 시도 |
|---|---|---|---|---|
"""

FAILED_HINTS = {
    "url": "URL 형식 확인",
    "notion-meta": "--notion-meta JSON 확인",
    "fetch": "그대로 재실행 1회(폴백은 자동), 반복되면 사용자 수동 저장 (ingest-post 스킬)",
    "media": "그대로 재실행, 반복되면 --skip-media로 먼저 보존 후 원인 해결 뒤 사용자 승인 --force 재수집",
}

_CODE = r"[A-Za-z0-9_-]+"


def parse_url(url: str) -> dict:
    s = url.strip()
    if "://" not in s:
        s = "https://" + s
    parts = urlsplit(s)
    host = (parts.hostname or "").removeprefix("www.")
    segs = [p for p in parts.path.split("/") if p]

    if host in ("blog.naver.com", "m.blog.naver.com"):
        if segs and re.fullmatch(r"postview\.(naver|nhn)", segs[0], re.I):
            q = parse_qs(parts.query)
            blog_id, log_no = q.get("blogId", [""])[0], q.get("logNo", [""])[0]
        elif len(segs) == 2:
            blog_id, log_no = segs
        else:
            blog_id = log_no = ""
        if re.fullmatch(_CODE, blog_id) and log_no.isdigit():
            return {
                "platform": "blog",
                "url": f"https://m.blog.naver.com/PostView.naver?blogId={blog_id}&logNo={log_no}",
                "source_url": url,
                "handle": blog_id,
                "postid": log_no,
                "url_kind": "blog",
            }

    if host in ("instagram.com", "m.instagram.com"):
        if len(segs) >= 3 and segs[1] in ("p", "reel", "reels"):
            segs = segs[1:]  # /{account}/p/{code}/ 형태
        if len(segs) >= 2 and segs[0] in ("p", "reel", "reels") and re.fullmatch(_CODE, segs[1]):
            kind = "p" if segs[0] == "p" else "reel"
            return {
                "platform": "insta",
                "url": f"https://www.instagram.com/{kind}/{segs[1]}/",
                "source_url": url,
                "handle": None,  # 계정명은 fetch 후에 안다
                "postid": segs[1],
                "url_kind": kind,
            }

    raise ValueError(f"지원하지 않는 URL: {url}")


def normalize_url(url: str) -> str:
    return parse_url(url)["url"]


def make_stem(published_at: date, platform: str, handle: str, postid: str) -> str:
    stem = f"{published_at:%Y%m%d}-{platform}-{handle.lower()}-{postid}"
    m = STEM_RE[platform].match(stem) if platform in STEM_RE else None
    # 정규식만 보면 "bad-handle"이 handle "bad" + postid "handle-..."로 통과하므로 다시 나눈 값과 비교한다
    if not m or m.group(2, 3) != (handle.lower(), postid):
        raise ValueError(f"stem 규칙 위반: {stem}")
    return stem


def to_kst_date(value) -> date | None:
    """KST 달력 날짜로 바꾼다. 숫자 = UTC unix 타임스탬프, 시간대 없는 ISO = KST,
    YYYYMMDD = yt-dlp upload_date(UTC 날짜라 하루 어긋날 수 있어 타임스탬프가 있으면 그쪽을 쓸 것)."""
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return datetime.fromtimestamp(value, KST).date()
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, date):
        return value
    else:
        s = str(value).strip()
        if re.fullmatch(r"\d{8}", s):
            return date(int(s[:4]), int(s[4:6]), int(s[6:]))
        dt = datetime.fromisoformat(s)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=KST)
    return dt.astimezone(KST).date()


def find_existing(platform: str, postid: str, raw_root) -> Path | None:
    root = Path(raw_root) / platform
    if not root.is_dir():
        return None
    for p in sorted(root.iterdir()):
        m = STEM_RE[platform].match(p.name)
        if m and p.is_dir() and m.group(3) == postid:
            return p
    return None


def _to_int(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return int(v)
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return None


def products_from_tags(tags) -> list[str]:
    return [PRODUCT_TAGS[t] for t in tags if t in PRODUCT_TAGS]


# Notion rows 응답의 title 값은 마크다운 이스케이프돼 온다 (`dalcom\_cat`). 백슬래시 + ASCII 구두점만 푼다
_MD_ESCAPE_RE = re.compile(r"\\([!-/:-@\[-`{-~])")


def unescape_md(v):
    """마크다운 이스케이프를 푼다. 문자열이 아니면 그대로."""
    return _MD_ESCAPE_RE.sub(r"\1", v) if isinstance(v, str) else v


def parse_notion_meta(json_str) -> dict:
    row = json.loads(json_str) if isinstance(json_str, str) else dict(json_str)

    def get(key):
        for k in (key, NOTION_KEYS[key]):
            if row.get(k) not in (None, ""):
                return row[k]
        return None

    tags = get("product_tags") or []
    if isinstance(tags, str):
        s = tags.strip()
        tags = json.loads(s) if s.startswith("[") else [t.strip() for t in s.split(",") if t.strip()]

    out = {
        "name": unescape_md(get("name")),
        "campaign_no": _to_int(get("campaign_no")),
        "post_type": get("post_type"),
        "route": get("route"),
        "sponsored_qty": _to_int(get("sponsored_qty")),
        "product_tags": list(tags),
        "notion_url": get("notion_url"),
    }
    raw_qty = get("sponsored_qty")
    if raw_qty is not None and out["sponsored_qty"] is None:
        out["sponsored_qty_raw"] = raw_qty
    out["product_slugs"] = products_from_tags(out["product_tags"])
    return out


def detect_disclosure(text: str) -> list[str]:
    t = (text or "").lower()
    found = []
    for k in DISCLOSURE_KEYWORDS:
        # "#ad"가 "#adorable"에 걸리지 않게 해시태그는 뒤가 끊겨야 한다
        pat = re.escape(k) + (r"(?![a-z0-9_])" if k.startswith("#") else "")
        if re.search(pat, t):
            found.append(k)
    return found


def srt_text(path: Path) -> str:
    """srt에서 번호·시각 줄을 뺀 대사만."""
    lines = path.read_text(encoding="utf-8").splitlines()
    return "\n".join(ln for ln in lines if ln.strip() and not ln.strip().isdigit() and "-->" not in ln)


def find_disclosure(got: dict, out_dir: Path) -> list[dict]:
    """협찬 키워드와 찾은 위치. 순서: title·caption·text → ocr.json 항목(파일 순) → transcript.srt(루트, 하위 폴더)."""
    texts = [(k, str(got[k])) for k in ("title", "caption", "text") if got.get(k)]
    # 인스타는 title ⊂ caption == text라 같은 문장이 세 번 잡힌다: 다른 텍스트에 포함된 것은 건너뛴다(같으면 앞의 것 유지)
    sources = [(k, t) for i, (k, t) in enumerate(texts)
               if not any(t in u and (t != u or j < i) for j, (_, u) in enumerate(texts) if j != i)]
    ocr = out_dir / "ocr.json"
    if ocr.is_file():
        items = json.loads(ocr.read_text(encoding="utf-8"))["items"]
        sources += [(f"ocr:{key}", v.get("text")) for key, v in items.items()]
    for srt in [out_dir / "transcript.srt", *sorted(out_dir.glob("*/transcript.srt"))]:
        if srt.is_file():
            sources.append((f"transcript:{srt.parent.relative_to(out_dir).as_posix()}", srt_text(srt)))
    pairs = [(k, src) for src, text in sources for k in detect_disclosure(text)]
    return [{"keyword": k, "source": src} for k, src in dict.fromkeys(pairs)]


def load_fetch(platform: str):
    return importlib.import_module(f"fetch_{platform}").fetch


def load_media():
    """process_media.process 또는 None(아직 없음)."""
    try:
        mod = importlib.import_module("process_media")
    except ModuleNotFoundError as e:
        if e.name != "process_media":
            raise
        return None
    return getattr(mod, "process", None)


def is_blocked(err: BaseException) -> bool:
    """fetch_insta.InstaBlocked인지. 이름으로 본다(ingest가 플랫폼 모듈을 import하지 않게)."""
    return type(err).__name__ == "InstaBlocked"


def record_failure(raw_root, url: str, stage: str, err: Exception) -> None:
    path = Path(raw_root) / "_failed.md"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(FAILED_HEADER, encoding="utf-8")
    reason = " ".join(f"{type(err).__name__}: {err}".split()).replace("|", "\\|")[:200]
    hint = "계정 제한 의심: 중단 후 사용자 확인" if is_blocked(err) else FAILED_HINTS.get(stage, "그대로 재실행")
    now = datetime.now(KST)
    with path.open("a", encoding="utf-8") as f:
        f.write(f"| {now:%Y-%m-%d %H:%M} | {url.replace('|', '%7C')} | {stage} | {reason} | {hint} |\n")


def ingest(url: str, raw_root="raw", force=False, notion_meta=None, skip_media=False) -> Path:
    raw_root = Path(raw_root)
    stage, tmp = "url", None
    try:
        info = parse_url(url)
        platform, postid = info["platform"], info["postid"]
        existing = find_existing(platform, postid, raw_root)
        if existing and not force:
            print(f"skip: {existing.name}")
            return existing

        stage = "notion-meta"
        notion = parse_notion_meta(notion_meta) if notion_meta else None

        stage = "fetch"
        tmp = raw_root / platform / f".tmp-{postid}"
        if tmp.exists():
            shutil.rmtree(tmp)
        tmp.mkdir(parents=True)
        got = load_fetch(platform)({**info, "force": force}, tmp)

        stage = "meta"
        collected = datetime.now(KST).replace(microsecond=0)
        published = to_kst_date(got.get("published_at"))
        date_source = "published" if published else "collected"
        published = published or collected.date()
        handle = (got.get("handle") or info["handle"]).lower()
        stem = make_stem(published, platform, handle, postid)
        extraction = dict(got.get("extraction") or {})
        extraction["notes"] = list(extraction.get("notes") or [])
        metrics = got.get("metrics") or {}
        meta = {
            "stem": stem,
            "platform": platform,
            "format": got["format"],
            "url": info["url"],
            "source_url": info["source_url"],
            "handle": handle,
            "postid": postid,
            "title": got.get("title"),
            "published_at": published.isoformat(),
            "collected_at": collected.isoformat(),
            "date_source": date_source,
            "metrics": {k: metrics.get(k) for k in ("likes", "comments", "views")},
            "notion": notion,
            "disclosure_hint": [],  # 미디어 처리 뒤 채운다 (OCR·전사 포함)
            "extraction": extraction,
        }
        meta |= {k: v for k, v in got.items() if k not in meta and k != "text"}

        stage = "media"
        if skip_media:
            extraction["notes"].append("미디어 처리 생략 (--skip-media)")
        elif (process := load_media()) is None:
            extraction["notes"].append("process_media 없음: 미디어 처리 생략")
        else:
            meta |= {k: v for k, v in (process(tmp, meta) or {}).items() if k not in ("stem", "url", "platform")}
        meta["disclosure_hint"] = find_disclosure(got, tmp)

        stage = "save"
        (tmp / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        dest = raw_root / platform / stem
        backup = None
        if existing:
            backup = existing.with_name(f".old-{postid}")
            if backup.exists():
                shutil.rmtree(backup)
            existing.rename(backup)
        try:
            tmp.rename(dest)
        except Exception:
            if backup:
                backup.rename(existing)
            raise
        if backup:
            shutil.rmtree(backup)
        print(dest)
        return dest
    except Exception as e:
        record_failure(raw_root, url, stage, e)
        raise
    finally:
        if tmp is not None and tmp.exists():
            shutil.rmtree(tmp)


# 재처리가 다시 만드는 파일. 나머지는 바이트가 그대로여야 한다.
_DERIVED = re.compile(r"(^|/)(keyframes/.*|clips/.*|scenes\.json|contact-sheet\.jpg)$|^(ocr|meta)\.json$")


def _original_hashes(folder: Path) -> dict:
    files = {p.relative_to(folder).as_posix(): p for p in folder.rglob("*") if p.is_file()}
    return {k: hashlib.sha256(p.read_bytes()).hexdigest() for k, p in files.items() if not _DERIVED.search(k)}


def reprocess_media(stem: str, raw_root="raw") -> Path:
    """수집된 게시물의 영상 파생 파일을 저장된 영상으로 다시 만든다. 사용자 승인이 있을 때만 쓴다(모듈 docstring)."""
    raw_root = Path(raw_root)
    dest = next((raw_root / p / stem for p, rx in STEM_RE.items()
                 if rx.match(stem) and (raw_root / p / stem / "meta.json").is_file()), None)
    if dest is None:
        raise ValueError(f"수집된 게시물이 아님: {stem}")
    meta = json.loads((dest / "meta.json").read_text(encoding="utf-8"))
    if not meta.get("media"):
        raise ValueError(f"처리된 영상이 없음(meta.json에 media 없음): {stem}")
    tmp = dest.with_name(f".tmp-{meta['postid']}")
    backup = dest.with_name(f".old-{meta['postid']}")
    if backup.exists():
        raise RuntimeError(f"이전 작업의 백업이 남아 있음, 먼저 확인할 것: {backup}")
    if tmp.exists():
        shutil.rmtree(tmp)
    try:
        shutil.copytree(dest, tmp)
        result = load_media()(tmp, meta, ocr=True, keep_audio=True)
        meta |= {k: result[k] for k in ("media", "duration", "speech", "ocr") if k in result}
        hints = [h for h in meta.get("disclosure_hint") or [] if not h["source"].startswith(("ocr:", "transcript:"))]
        meta["disclosure_hint"] = hints + find_disclosure({}, tmp)
        (tmp / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        before, after = _original_hashes(dest), _original_hashes(tmp)
        if before != after:
            diff = sorted(k for k in before.keys() | after.keys() if before.get(k) != after.get(k))
            raise RuntimeError(f"원본 파일이 바뀌어 반영하지 않음: {', '.join(diff)}")
        dest.rename(backup)
        try:
            tmp.rename(dest)
        except Exception:
            backup.rename(dest)
            raise
        shutil.rmtree(backup)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp)
    print(dest)
    return dest


BATCH_LIMIT = 10  # CLAUDE.md "일괄 처리는 10건 단위로 끊는다"
INSTA_FAIL_STREAK = 3  # 인스타 연속 실패 = 계정 제한 징후
EXIT_OK, EXIT_FAILED, EXIT_BLOCKED = 0, 1, 3  # 2는 argparse 인자 오류


def read_batch(path) -> list[dict]:
    """JSONL을 [{line, url, notion_meta}]로. 형식이 틀린 줄이 하나라도 있으면 ValueError."""
    items = []
    for n, line in enumerate(Path(path).read_text(encoding="utf-8").splitlines(), 1):
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        try:
            obj = json.loads(s)
        except json.JSONDecodeError as e:
            raise ValueError(f"{path} {n}행: JSON이 아님 ({e.msg})") from None
        if not isinstance(obj, dict) or not isinstance(obj.get("url"), str) or not obj["url"].strip():
            raise ValueError(f"{path} {n}행: url 문자열이 있는 객체가 아님")
        notion = obj.get("notion_meta")
        if notion is not None and not isinstance(notion, (dict, str)):
            raise ValueError(f"{path} {n}행: notion_meta는 객체, JSON 문자열, null 중 하나")
        items.append({"line": n, "url": obj["url"].strip(), "notion_meta": notion or None})
    return items


def _platform(url: str) -> str | None:
    try:
        return parse_url(url)["platform"]
    except ValueError:
        return None


def _existing(url: str, raw_root) -> Path | None:
    try:
        info = parse_url(url)
    except ValueError:
        return None  # ingest()가 url 단계 실패로 기록한다
    return find_existing(info["platform"], info["postid"], raw_root)


def run_batch(path, raw_root="raw", force=False, skip_media=False, limit=BATCH_LIMIT) -> int:
    """JSONL 큐를 위에서부터 수집한다. 규칙과 종료 코드는 모듈 docstring '일괄'."""
    items = read_batch(path)
    collected, skipped, failed = [], [], []
    stop, blocked, attempted, streak, pos = None, False, 0, 0, 0
    while pos < len(items):
        item = items[pos]
        existing = None if force else _existing(item["url"], raw_root)
        if existing:
            print(f"skip: {existing.name}")
            skipped.append(existing.name)
            pos += 1
            continue
        if attempted >= limit:
            stop = f"한도 {limit}건 도달"
            break
        attempted += 1
        pos += 1
        platform = _platform(item["url"])
        print(f"[{attempted}/{limit}] {item['url']}", flush=True)
        try:
            dest = ingest(item["url"], raw_root, force, item["notion_meta"], skip_media)
        except Exception as e:
            reason = " ".join(f"{type(e).__name__}: {e}".split())[:200]
            failed.append((item["url"], reason))
            print(f"실패: {reason}", file=sys.stderr, flush=True)
            if is_blocked(e):
                stop, blocked = f"계정 제한 의심 ({reason})", True
                break
            if platform == "insta":
                streak += 1
                if streak >= INSTA_FAIL_STREAK:
                    stop, blocked = f"인스타 {INSTA_FAIL_STREAK}건 연속 실패 (계정 제한 징후)", True
                    break
            continue
        collected.append(dest.name)
        if platform == "insta":
            streak = 0
    remaining = [it for it in items[pos:] if force or not _existing(it["url"], raw_root)]

    print("\n== 일괄 수집 요약 ==")
    print(f"수집: {len(collected)}건")
    for name in collected:
        print(f"  - {name}")
    print(f"건너뜀(이미 수집): {len(skipped)}건")
    print(f"실패: {len(failed)}건" + (" (raw/_failed.md에 기록됨)" if failed else ""))
    for url, reason in failed:
        print(f"  - {url} | {reason}")
    print(f"중단: {stop or '없음'}")
    print(f"남은 건: {len(remaining)}건" + (f" (다음 줄 {remaining[0]['line']}행부터)" if remaining else ""))
    if blocked:
        print("계정 제한 의심: 일괄 처리를 멈추고 사용자에게 보고한다. 확인 전에는 다시 실행하지 않는다.")
        return EXIT_BLOCKED
    return EXIT_FAILED if failed else EXIT_OK


# --- 수집 상태 확인 (--check) ---

# Notion `수집 상태` select 값(plan 5-1)과 같은 글자. "URL 오류"만 Notion 값이 아니다.
STATUS_WIKI, STATUS_RAW, STATUS_FAILED, STATUS_NONE, STATUS_BAD_URL = "위키완료", "수집완료", "실패", "미수집", "URL 오류"
CHECK_STATUSES = (STATUS_WIKI, STATUS_RAW, STATUS_FAILED, STATUS_NONE, STATUS_BAD_URL)


def read_failures(raw_root) -> dict:
    """raw/_failed.md 행을 (platform, postid) → 마지막 행 {time, stage, reason}으로. 파싱 못 하는 URL 행은 건너뛴다."""
    path = Path(raw_root) / "_failed.md"
    out = {}
    if not path.is_file():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in re.split(r"(?<!\\)\|", line.strip())[1:-1]]
        if len(cells) < 4 or not re.fullmatch(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", cells[0]):
            continue
        try:
            info = parse_url(cells[1].replace("%7C", "|"))
        except ValueError:
            continue
        # 파일은 시간순으로 덧붙여지므로 뒤의 행이 최신
        out[(info["platform"], info["postid"])] = {
            "time": cells[0], "stage": cells[2], "reason": cells[3].replace("\\|", "|")}
    return out


def check_status(url: str, raw_root="raw", failures=None, notion_meta=None) -> dict:
    """URL 하나의 수집 상태. 네트워크·쓰기 없음. 위키 루트 = raw_root의 부모(레포 루트)."""
    raw_root = Path(raw_root)
    failures = read_failures(raw_root) if failures is None else failures
    notion_url = None
    if notion_meta:
        try:
            notion_url = parse_notion_meta(notion_meta)["notion_url"]
        except (ValueError, TypeError):
            pass
    res = {"input": url, "url": None, "platform": None, "postid": None, "status": STATUS_BAD_URL, "stem": None,
           "wiki": None, "published_at": None, "date_source": None, "last_failure": None, "notion_url": notion_url}
    try:
        info = parse_url(url)
    except ValueError as e:
        res["error"] = str(e)
        return res
    res |= {"url": info["url"], "platform": info["platform"], "postid": info["postid"],
            "last_failure": failures.get((info["platform"], info["postid"]))}
    existing = find_existing(info["platform"], info["postid"], raw_root)
    if existing is None:
        res["status"] = STATUS_FAILED if res["last_failure"] else STATUS_NONE
        return res
    res["stem"] = existing.name
    try:
        meta = json.loads((existing / "meta.json").read_text(encoding="utf-8"))
        res["published_at"], res["date_source"] = meta.get("published_at"), meta.get("date_source")
    except (OSError, ValueError):
        pass
    wiki = f"wiki/posts/{existing.name}.md"
    if (raw_root.parent / wiki).is_file():
        res["status"], res["wiki"] = STATUS_WIKI, wiki
    else:
        res["status"] = STATUS_RAW
    return res


def run_check(items: list[dict], raw_root="raw", as_json=False) -> int:
    """items: [{url, notion_meta}] (read_batch 결과 또는 URL 목록). 결과를 출력하고 0을 돌려준다."""
    failures = read_failures(raw_root)
    results = [check_status(it["url"], raw_root, failures, it.get("notion_meta")) for it in items]
    if as_json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
        return EXIT_OK
    for r in results:
        line = f"{r['status']}\t{r['stem'] or '-'}\t{r['input']}"
        if r["status"] == STATUS_FAILED:
            f = r["last_failure"]
            line += f"\t({f['time']} {f['stage']}: {f['reason']})"
        elif r["status"] == STATUS_BAD_URL:
            line += f"\t({r['error']})"
        print(line)
    counts = {s: sum(r["status"] == s for r in results) for s in CHECK_STATUSES}
    print("\n== 수집 상태 ==")
    print(" · ".join(f"{s} {n}" for s, n in counts.items()) + f" (전체 {len(results)})")
    if counts[STATUS_BAD_URL]:
        print("URL 오류는 Notion `수집 상태` 값이 아니다: 링크를 사용자에게 확인한다.")
    return EXIT_OK


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="게시물 URL을 raw/{platform}/{stem}/으로 수집")
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("url", nargs="*", default=[], help="게시물 URL 1개 (--check에서는 여러 개)")
    src.add_argument("--batch", metavar="FILE", help='JSONL 큐: 한 줄에 {"url": ..., "notion_meta": {...}|null}')
    src.add_argument("--reprocess-media", metavar="STEM",
                     help="수집된 게시물의 영상 파생 파일만 로컬에서 다시 만든다 (사용자 승인이 있을 때만)")
    ap.add_argument("--check", action="store_true", help="수집하지 않고 수집 상태만 확인 (네트워크·쓰기 없음)")
    ap.add_argument("--json", action="store_true", help="--check 결과를 JSON 배열로 출력")
    ap.add_argument("--limit", type=int, help=f"--batch에서 새로 시도할 최대 건수 (기본 {BATCH_LIMIT})")
    ap.add_argument("--force", action="store_true", help="이미 수집된 게시물도 다시 수집")
    ap.add_argument("--notion-meta", help="Notion 행 JSON (영문 키 또는 Notion 속성명)")
    ap.add_argument("--skip-media", action="store_true", help="process_media 단계 생략")
    ap.add_argument("--raw-root", default="raw", help="raw 폴더 (--check는 그 부모를 위키 루트로 본다)")
    args = ap.parse_args(argv)
    if args.reprocess_media:
        if (args.check or args.json or args.force or args.skip_media or args.notion_meta or args.limit is not None):
            ap.error("--reprocess-media는 --raw-root와만 함께 쓴다")
        try:
            reprocess_media(args.reprocess_media, args.raw_root)
        except Exception as e:
            print(f"실패: {type(e).__name__}: {e}", file=sys.stderr)
            return EXIT_FAILED
        return EXIT_OK
    if args.check:
        bad = [name for name, on in (("--force", args.force), ("--limit", args.limit is not None),
                                     ("--notion-meta", args.notion_meta), ("--skip-media", args.skip_media)) if on]
        if bad:
            ap.error(f"--check는 수집하지 않으므로 {', '.join(bad)}와 함께 쓸 수 없다")
        if args.batch is None:
            return run_check([{"url": u} for u in args.url], args.raw_root, args.json)
        try:
            items = read_batch(args.batch)
        except (OSError, ValueError) as e:
            print(f"batch 파일 오류: {e}", file=sys.stderr)
            return EXIT_FAILED
        return run_check(items, args.raw_root, args.json)
    if args.json:
        ap.error("--json은 --check와 함께만 쓴다")
    if args.batch is None:
        if len(args.url) > 1:
            ap.error("URL은 1개만 (여러 개는 --batch, 상태 확인은 --check)")
        args.url = args.url[0]
        if args.limit is not None:
            ap.error("--limit은 --batch와 함께만 쓴다")
    else:
        if args.notion_meta:
            ap.error("--batch에서는 줄마다 notion_meta를 쓴다 (--notion-meta와 함께 쓸 수 없음)")
        limit = BATCH_LIMIT if args.limit is None else args.limit
        if limit < 1:
            ap.error("--limit은 1 이상")
        try:
            return run_batch(args.batch, args.raw_root, args.force, args.skip_media, limit)
        except (OSError, ValueError) as e:
            print(f"batch 파일 오류: {e}", file=sys.stderr)
            return EXIT_FAILED
    try:
        ingest(args.url, args.raw_root, args.force, args.notion_meta, args.skip_media)
    except Exception as e:
        print(f"실패: {type(e).__name__}: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
