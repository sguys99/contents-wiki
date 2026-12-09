"""게시물 URL 하나를 raw/{platform}/{stem}/ 아카이브로 만드는 진입점.

사용법:
    uv run python scripts/ingest.py URL [--force] [--notion-meta JSON] [--skip-media] [--raw-root raw]

흐름: parse_url → find_existing(있고 --force 아니면 "skip: {stem}") → fetch(raw/{platform}/.tmp-{postid})
→ 게시일 KST 변환(없으면 수집일, date_source: collected) → make_stem → process_media(--skip-media면 생략)
→ disclosure_hint(제목·캡션·본문 + ocr.json + transcript.srt에서 키워드와 위치) → meta.json → tmp를 raw/{platform}/{stem}으로 rename. --force일 때 기존 폴더는 새 수집이 끝난 뒤에만 지운다.
실패하면 raw/_failed.md에 한 줄 추가하고 종료 코드 1. tmp 폴더는 남기지 않는다.

Fetcher 계약 (scripts/fetch_blog.py, scripts/fetch_insta.py):
    fetch(info: dict, out_dir: Path) -> dict
    - info: parse_url() 결과 + "force". out_dir: 비어 있는 작업 폴더. 파일 배치는 docs/plan.md 5.2.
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
import importlib
import json
import re
import shutil
import sys
from datetime import date, datetime
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")

# schema.md 5절과 같은 정규식. 그룹: 날짜, handle, postid
STEM_RE = {
    "blog": re.compile(r"^(\d{8})-blog-([a-z0-9_-]+)-(\d+)$"),
    "insta": re.compile(r"^(\d{8})-insta-([a-z0-9._]+)-([A-Za-z0-9_-]+)$"),
}

PRODUCT_TAGS = {"트로피코": "trofico-4drops", "EG200": "vassilakis-eg200", "MG200": "vassilakis-mg200"}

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
    "fetch": "--force 재시도, 반복되면 Playwright 폴백 또는 사용자 수동 저장",
    "media": "--skip-media로 수집 후 미디어 처리 재시도",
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
        "name": get("name"),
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


def record_failure(raw_root, url: str, stage: str, err: Exception) -> None:
    path = Path(raw_root) / "_failed.md"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(FAILED_HEADER, encoding="utf-8")
    reason = " ".join(f"{type(err).__name__}: {err}".split()).replace("|", "\\|")[:200]
    # fetch_insta.InstaBlocked: 이름으로 본다(ingest가 플랫폼 모듈을 import하지 않게)
    blocked = type(err).__name__ == "InstaBlocked"
    hint = "계정 제한 의심: 중단 후 사용자 확인" if blocked else FAILED_HINTS.get(stage, "--force 재시도")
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


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="게시물 URL을 raw/{platform}/{stem}/으로 수집")
    ap.add_argument("url")
    ap.add_argument("--force", action="store_true", help="이미 수집된 게시물도 다시 수집")
    ap.add_argument("--notion-meta", help="Notion 행 JSON (영문 키 또는 Notion 속성명)")
    ap.add_argument("--skip-media", action="store_true", help="process_media 단계 생략")
    ap.add_argument("--raw-root", default="raw")
    args = ap.parse_args(argv)
    try:
        ingest(args.url, args.raw_root, args.force, args.notion_meta, args.skip_media)
    except Exception as e:
        print(f"실패: {type(e).__name__}: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
