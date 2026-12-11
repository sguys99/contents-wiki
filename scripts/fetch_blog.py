"""네이버 블로그 게시물 수집기. ingest.py의 fetcher 계약 `fetch(info, out_dir) -> dict`를 구현한다.

순서: Tier 1 requests로 모바일 PostView HTML → parse_post(). 본문(.se-main-container)이 없으면
Tier 2 Playwright(시스템 Chrome, 헤드리스) 렌더 HTML을 같은 parse_post()로 다시 파싱한다.
page-full.png는 항상 Playwright로 찍는다(실패해도 수집은 계속, extraction.notes에 기록).

out_dir 배치 (docs/architecture.md 2절):
    content.md        본문만 (제목은 meta.json title)
    images/001.jpg …  본문 이미지 원본. 확장자는 원본 그대로(jpg/png/gif/webp), GIF도 그대로 저장
    page-full.png     모바일 페이지 전체 스크린샷

content.md 형식 (templates.md `본문 N문단`의 기준):
    - 블록은 빈 줄 한 줄로 나눈다. 블록 안의 줄바꿈은 원문 줄바꿈이다.
    - 텍스트 컴포넌트: SmartEditor는 한 줄마다 <p class="se-text-paragraph">를 쓰고 빈 줄은 내용 없는
      <p>(공백·U+200B만)로 쓴다. 연속된 비어 있지 않은 <p>를 "\\n"으로 이어 한 블록(=원문 문단 1개)으로 만들고,
      빈 <p>와 컴포넌트 경계에서 블록을 끊는다. 줄 앞뒤 공백·U+200B만 지우고 글자는 고치지 않는다.
    - 인용 컴포넌트: 같은 규칙으로 블록을 만들고 각 줄 앞에 "> "를 붙인다. 출처(cite) 글자는 마지막 블록의 끝 줄.
    - 이미지 캡션: 이미지 마커 다음 블록에 일반 텍스트로 쓴다(문단으로 센다).
    - 마커 (각각 한 블록, 문단 번호에서 제외 = MARKER_RE):
        ![image 001](images/001.jpg)      이미지 (3자리, 확장자는 실제 파일). 이미지 그룹·스트립은 장마다 1개
        [video 01]                        본문 동영상 (2자리). 파일은 video-NN/ (아래 본문 동영상)
        [link: 제목](https://...)         링크 카드(oglink)
        [map: 장소명 주소]                  지도 카드
    - 스티커, 구분선은 버린다.
    - paragraph_count = 마커가 아닌 블록 수 (count_paragraphs).

이미지 원본 URL 규칙 (2026-12-09 실측, original_image_url):
    data-linkdata의 src에서 쿼리를 지우고 호스트를 blogfiles.pstatic.net으로 바꾸면 업로드 원본이 온다.
    mblogthumb-phinf/postfiles 호스트는 ?type=w800 → 800px, w966 → min(원본, 966px), 쿼리 없으면 404·100px 썸네일.
    blogfiles가 실패하면 postfiles ?type=w966, 마지막으로 페이지에 있던 URL 순으로 시도한다. Referer는
    없어도 받지만 https://m.blog.naver.com/ 을 보낸다.

게시일: #_post_property의 addDate(ms 타임스탬프)를 KST naive ISO로. 없으면 .blog_date 글자
("2025. 10. 27. 8:42" 또는 "3시간 전" 같은 상대 표기)를 수집 시각 기준으로 바꾼다.
지표: comments = #_post_property commentCount. likes = 네이버 공감 API의 반응 수 합(실패하면 None). views는 없음.
해시태그: 페이지 JSON의 tagNames(태그 영역) 우선, 없으면 본문 #태그를 순서대로 중복 없이.

본문 동영상 (2026-12-09 실측, _fetch_video):
    video-NN/thumbnail.jpg  항상(페이지 모듈 데이터의 thumbnail, 원본 크기)
    video-NN/video.mp4      재생 API(VOD_API, 쿠키 불필요)에 vid + inkey로 요청해 받은 해상도 목록 중 가장 큰 MP4.
                            최대 해상도 = 페이지 originalWidth/Height(720p·1080p 실측). inkey는 임시 토큰이라
                            매번 페이지에서 새로 얻고 meta에는 남기지 않는다.
    yt-dlp의 Naver 추출기는 tv.naver.com 주소만 받아 블로그 글 주소는 Unsupported URL(실측)이라 쓰지 않는다.
    실패하면 썸네일만 두고 videos[i].status = "thumbnail-only", reason에 사유. 게시물 수집은 계속한다.
    장면·전사·컨택트 시트는 process_media가 video-NN/ 단위로 만든다.
"""

import json
import re
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from zoneinfo import ZoneInfo

import requests
from bs4 import BeautifulSoup

KST = ZoneInfo("Asia/Seoul")
UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)
HEADERS = {"User-Agent": UA, "Referer": "https://m.blog.naver.com/"}
LIKE_API = (
    "https://apis.naver.com/blogserver/like/v1/search/contents"
    "?suppress_response_codes=true&pool=blogid&q=BLOG%5B{blog_id}_{log_no}%5D"
)
VOD_API = "https://apis.naver.com/rmcnmv/rmcnmv/vod/play/v2.0/{vid}"
NAVER_IMG_HOSTS =("mblogthumb-phinf.pstatic.net", "postfiles.pstatic.net", "blogfiles.pstatic.net")
MARKER_RE = re.compile(r"^(!\[image \d{3}\]\(images/\d{3}\.\w+\)|\[video \d{2}\]|\[link: .*\]\(.*\)|\[map: .*\])$")
ZW = " \t\r\n​ ﻿"


# ---------- 순수 함수 (오프라인 테스트 대상) ----------

def original_image_url(url: str, host: str = "blogfiles.pstatic.net", query: str = "") -> str:
    """네이버 블로그 이미지 URL을 원본 URL로. 네이버 이미지 호스트가 아니면 그대로 돌려준다."""
    p = urlsplit(url)
    if p.hostname not in NAVER_IMG_HOSTS:
        return url
    return urlunsplit(("https", host, p.path, query, ""))


def image_ext(url: str) -> str:
    ext = Path(urlsplit(url).path).suffix.lower().lstrip(".")
    return {"jpeg": "jpg"}.get(ext, ext) if ext in ("jpg", "jpeg", "png", "gif", "webp") else "jpg"


def best_vod_source(play: dict) -> dict:
    """재생 API 응답 → 가장 큰 해상도의 {url, width, height, duration, size}. 목록이 없으면 ValueError."""
    items = [x for x in (play.get("videos") or {}).get("list") or [] if x.get("source")]
    if not items:
        raise ValueError("재생 API에 영상 목록 없음")

    def dims(x):
        e = x.get("encodingOption") or {}
        return int(e.get("width") or 0), int(e.get("height") or 0)

    best = max(items, key=lambda x: (dims(x)[0] * dims(x)[1], x.get("size") or 0))
    w, h = dims(best)
    return {"url": best["source"], "width": w or None, "height": h or None,
            "duration": best.get("duration"), "size": best.get("size")}


def count_paragraphs(content_md: str) -> int:
    blocks = [b.strip() for b in content_md.split("\n\n")]
    return sum(1 for b in blocks if b and not MARKER_RE.match(b))


def _clean(s: str) -> str:
    return s.strip(ZW)


def _p_text(p) -> str:
    for br in p.find_all("br"):
        br.replace_with("\n")
    return "\n".join(_clean(x) for x in p.get_text("").split("\n"))


def _line_blocks(paragraphs) -> list[str]:
    """<p> 목록 → 블록 목록. 빈 <p>에서 끊는다."""
    blocks, cur = [], []
    for p in paragraphs:
        t = _clean(_p_text(p))
        if t:
            cur.append(t)
        elif cur:
            blocks.append("\n".join(cur))
            cur = []
    if cur:
        blocks.append("\n".join(cur))
    return blocks


def _image_src(node) -> str | None:
    a = node.select_one("a.__se_image_link")
    if a and a.get("data-linkdata"):
        try:
            src = json.loads(a["data-linkdata"]).get("src")
            if src:
                return src
        except json.JSONDecodeError:
            pass
    img = node.find("img")
    if img:
        return img.get("data-lazy-src") or img.get("src")
    v = node.find("video", attrs={"data-gif-url": True})
    return v["data-gif-url"] if v else None


def _module_data(comp) -> dict:
    s = comp.find("script", class_="__se_module_data")
    raw = s and (s.get("data-module") or s.get("data-module-v2"))
    try:
        return json.loads(raw).get("data", {}) if raw else {}
    except json.JSONDecodeError:
        return {}


def _parse_published(html: str, soup, now: datetime | None) -> str | None:
    m = re.search(r'id="_post_property"[^>]*?\baddDate="(\d+)"', html, re.I)
    if m:
        dt = datetime.fromtimestamp(int(m.group(1)) / 1000, KST)
        return dt.replace(tzinfo=None, microsecond=0).isoformat()
    node = soup.select_one(".blog_date")
    text = _clean(node.get_text(" ", strip=True)) if node else ""
    m = re.search(r"(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?(?:\s*(\d{1,2}):(\d{2}))?", text)
    if m:
        y, mo, d, h, mi = (int(x) if x else 0 for x in m.groups())
        return datetime(y, mo, d, h, mi).isoformat()
    now = (now or datetime.now(KST)).replace(tzinfo=None, microsecond=0)
    if "방금" in text:
        return now.isoformat()
    m = re.search(r"(\d+)\s*(초|분|시간|일)\s*전", text)
    if m:
        unit = {"초": "seconds", "분": "minutes", "시간": "hours", "일": "days"}[m.group(2)]
        return (now - timedelta(**{unit: int(m.group(1))})).isoformat()
    return None


def _parse_tags(html: str, soup) -> list[str]:
    m = re.search(r'\\"tagNames\\":\\"(.*?)\\"', html)
    if m:
        names = json.loads(f'"{m.group(1)}"')
        tags = [t.strip() for t in names.split(",") if t.strip()]
        if tags:
            return tags
    body = soup.select_one(".se-main-container")
    found = [t.get_text() for t in body.select(".__se-hash-tag")] if body else []
    if not found and body:
        found = re.findall(r"#([^\s#]+)", body.get_text(" "))
    return list(dict.fromkeys(_clean(t).lstrip("#") for t in found if _clean(t).lstrip("#")))


def parse_post(html: str, now: datetime | None = None) -> dict:
    """모바일 PostView HTML → {title, published_at, content_md, text, images, videos, hashtags,
    comments, paragraph_count, notes}. 본문이 없으면 ValueError."""
    soup = BeautifulSoup(html, "html.parser")
    main = soup.select_one(".se-main-container")
    if main is None:
        raise ValueError("본문(.se-main-container) 없음")

    title_node = soup.select_one(".se-title-text")
    og = soup.find("meta", property="og:title")
    title = _clean(title_node.get_text(" ", strip=True)) if title_node else (og.get("content") if og else None)

    blocks, images, videos, notes = [], [], [], []

    def add_image(node):
        src = _image_src(node)
        if not src:
            notes.append("이미지 주소를 찾지 못한 이미지 1개 건너뜀")
            return
        n = len(images) + 1
        name = f"images/{n:03d}.{image_ext(src)}"
        images.append({"index": n, "file": name, "src": src, "url": original_image_url(src)})
        blocks.append(f"![image {n:03d}]({name})")

    for comp in main.select(".se-component"):
        kind = next((c[3:] for c in comp.get("class", []) if c.startswith("se-") and c not in (
            "se-component", "se-l-default") and not c.startswith("se-l-")), "")
        if kind in ("sticker", "horizontalLine"):
            continue
        if kind in ("text", "sectionTitle"):
            blocks += _line_blocks(comp.select("p.se-text-paragraph"))
        elif kind == "quotation":
            qb = _line_blocks(comp.select(".se-quote p.se-text-paragraph"))
            cite = comp.select_one(".se-cite")
            if cite and (c := _clean(cite.get_text(" ", strip=True))):
                qb = qb[:-1] + [qb[-1] + "\n" + c] if qb else [c]
            blocks += ["\n".join("> " + line for line in b.split("\n")) for b in qb]
        elif kind in ("image", "imageGroup", "imageStrip", "imageStrip2"):
            items = comp.select(".se-module-image") or [comp]
            for it in items:
                add_image(it)
            blocks += _line_blocks(comp.select(".se-caption p.se-text-paragraph"))
        elif kind == "video":
            d = _module_data(comp)
            n = len(videos) + 1
            meta = d.get("mediaMeta") or {}
            videos.append({
                "index": n, "marker": f"[video {n:02d}]", "vid": d.get("vid"), "inkey": d.get("inkey"),
                "thumbnail": d.get("thumbnail"), "title": meta.get("title"),
                "width": d.get("originalWidth"), "height": d.get("originalHeight"),
            })
            blocks.append(f"[video {n:02d}]")
        elif kind == "oglink":
            a = comp.select_one("a[href]")
            t = comp.select_one(".se-oglink-title")
            label = _clean(t.get_text(" ", strip=True)) if t else ""
            blocks.append(f"[link: {label}]({a['href'] if a else ''})")
        elif "map" in kind.lower():
            parts = [_clean(x.get_text(" ", strip=True)) for x in comp.select(".se-map-title, .se-map-address")]
            label = " ".join(p for p in parts if p) or _clean(comp.get_text(" ", strip=True))
            blocks.append(f"[map: {label}]")
        else:
            ps = comp.select("p.se-text-paragraph")
            got = _line_blocks(ps) if ps else ([t] if (t := _clean(comp.get_text("\n", strip=True))) else [])
            if got:
                notes.append(f"알 수 없는 컴포넌트 se-{kind}: 텍스트로 저장")
                blocks += got

    content_md = "\n\n".join(blocks) + "\n" if blocks else ""
    text_blocks = [b for b in blocks if not MARKER_RE.match(b)]
    if not text_blocks and not images:
        raise ValueError("본문이 비어 있음")
    m = re.search(r'id="_post_property"[^>]*?\bcommentCount="(\d+)"', html, re.I)
    return {
        "title": title,
        "published_at": _parse_published(html, soup, now),
        "content_md": content_md,
        "text": "\n\n".join(text_blocks),
        "images": images,
        "videos": videos,
        "hashtags": _parse_tags(html, soup),
        "comments": int(m.group(1)) if m else None,
        "paragraph_count": len(text_blocks),
        "notes": notes,
    }


# ---------- 네트워크 ----------

def _get(url: str, **kw) -> requests.Response:
    r = requests.get(url, headers=HEADERS, timeout=30, **kw)
    r.raise_for_status()
    return r


def _screenshot(page, height: int, shot: Path, tile: int = 8000) -> None:
    """Chrome은 16384px 넘는 한 장 캡처가 어긋나므로(실측) 8000px씩 찍어 이어 붙인다."""
    import io

    from PIL import Image

    # 화면 고정 요소(하단 공감 바 등)가 캡처 중간에 끼지 않게 숨긴다
    page.evaluate("""() => document.querySelectorAll('body *').forEach(e => {
        const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') e.style.visibility = 'hidden'; })""")
    width = page.viewport_size["width"]
    out = Image.new("RGB", (width, height), "white")
    for y in range(0, height, tile):
        h = min(tile, height - y)
        png = page.screenshot(full_page=True, clip={"x": 0, "y": y, "width": width, "height": h})
        out.paste(Image.open(io.BytesIO(png)).convert("RGB"), (0, y))
    out.save(shot)


def _render(url: str, shot: Path | None) -> str:
    """Playwright로 렌더해 HTML을 돌려주고, shot이 있으면 본문 끝까지의 전체 스크린샷을 찍는다."""
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        try:
            # 배율 1: 2배면 16384px 넘는 페이지에서 Chrome 캡처가 어긋남(실측)
            ctx = browser.new_context(user_agent=UA, viewport={"width": 390, "height": 844},
                                      device_scale_factor=1, is_mobile=True, has_touch=True)
            page = ctx.new_page()
            page.goto(url, wait_until="load", timeout=60000)
            # 문서 끝까지 내리면 다른 글 피드가 계속 붙으므로 본문 끝까지만 내린다
            bottom = page.evaluate("""async () => {
                const end = () => { const m = document.querySelector('.se-main-container');
                    return m ? m.getBoundingClientRect().bottom + window.scrollY : document.body.scrollHeight; };
                for (let y = 0; y < end(); y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 150)); }
                for (let i = 0; i < 50; i++) {
                    const imgs = [...document.querySelectorAll('.se-main-container img')];
                    if (imgs.every(im => im.complete)) break;
                    await new Promise(r => setTimeout(r, 300));
                }
                window.scrollTo(0, 0);
                return Math.ceil(end());
            }""")
            html = page.content()
            if shot:
                _screenshot(page, bottom + 40, shot)
            return html
        finally:
            browser.close()


def _likes(blog_id: str, log_no: str) -> int | None:
    data = _get(LIKE_API.format(blog_id=blog_id, log_no=log_no)).json()
    reactions = data["contents"][0]["reactions"]
    return sum(int(r.get("count") or 0) for r in reactions)


def _download(img: dict, out_dir: Path) -> dict:
    candidates = [img["url"], original_image_url(img["src"], "postfiles.pstatic.net", "type=w966"), img["src"]]
    last = None
    for u in dict.fromkeys(candidates):
        try:
            r = _get(u)
            if not r.headers.get("content-type", "").startswith("image/") or not r.content:
                raise ValueError(f"이미지 아님: {r.headers.get('content-type')}")
            (out_dir / img["file"]).write_bytes(r.content)
            return {"used": u}
        except Exception as e:  # 다음 후보로
            last = e
    raise RuntimeError(f"이미지 {img['index']:03d} 다운로드 실패: {last}")


def _fetch_video(v: dict, out_dir: Path) -> dict:
    """썸네일 + 최대 해상도 MP4를 video-NN/에 받고 meta용 항목을 돌려준다(inkey 제외). 예외를 올리지 않는다."""
    d = out_dir / f"video-{v['index']:02d}"
    d.mkdir(exist_ok=True)
    as_int = lambda x: int(x) if str(x).isdigit() else None  # 페이지 값은 "720" 같은 문자열
    rec = {"index": v["index"], "marker": v["marker"], "dir": d.name, "vid": v["vid"], "title": v["title"],
           "thumbnail": v["thumbnail"], "status": "thumbnail-only", "source": None,
           "width": as_int(v["width"]), "height": as_int(v["height"]), "duration": None}
    errors = []
    try:
        (d / "thumbnail.jpg").write_bytes(_get(v["thumbnail"]).content)
    except Exception as e:
        errors.append(f"썸네일: {type(e).__name__}: {e}")
    try:
        if not v["vid"] or not v["inkey"]:
            raise ValueError("vid/inkey 없음")
        best = best_vod_source(_get(VOD_API.format(vid=v["vid"]), params={"key": v["inkey"]}).json())
        part = d / "video.mp4.part"
        with _get(best["url"], stream=True) as r, open(part, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
        if best["size"] and part.stat().st_size != best["size"]:
            raise ValueError(f"크기 불일치 {part.stat().st_size} != {best['size']}")
        part.rename(d / "video.mp4")
        rec.update(status="downloaded", source="naver-vod-api",
                   **{k: best[k] for k in ("width", "height", "duration")})
    except Exception as e:
        (d / "video.mp4.part").unlink(missing_ok=True)
        errors.append(f"영상: {type(e).__name__}: {e}")
    if rec["status"] != "downloaded" and not (d / "thumbnail.jpg").exists():
        rec["status"] = "failed"
    if errors:
        rec["reason"] = "; ".join(errors)
    return rec


def fetch(info: dict, out_dir: Path) -> dict:
    out_dir = Path(out_dir)
    url, blog_id, log_no = info["url"], info["handle"], info["postid"]
    notes, tool, tier = [], "requests", 1
    shot = out_dir / "page-full.png"

    try:
        post = parse_post(_get(url).text)
    except Exception as e:
        notes.append(f"tier1 실패: {type(e).__name__}: {e}")
        tool, tier = "playwright", 2
        post = parse_post(_render(url, shot))  # 실패하면 예외 그대로

    if tier == 1:
        try:
            _render(url, shot)
        except Exception as e:
            notes.append(f"page-full.png 실패: {type(e).__name__}: {e}")

    (out_dir / "images").mkdir(exist_ok=True)
    for img in post["images"]:
        used = _download(img, out_dir)["used"]
        if used != img["url"]:
            notes.append(f"이미지 {img['index']:03d}: 원본 대신 {used}")
    (out_dir / "content.md").write_text(post["content_md"], encoding="utf-8")

    videos = [_fetch_video(v, out_dir) for v in post["videos"]]
    notes += [f"동영상 {v['index']:02d} {v['status']}: {v['reason']}" for v in videos if "reason" in v]

    try:
        likes = _likes(blog_id, log_no)
    except Exception as e:
        likes = None
        notes.append(f"공감 수 조회 실패: {type(e).__name__}")

    return {
        "handle": blog_id,
        "format": "blog-post",
        "published_at": post["published_at"],
        "title": post["title"],
        "metrics": {"likes": likes, "comments": post["comments"], "views": None},
        "extraction": {"tool": tool, "tier": tier, "notes": notes + post["notes"]},
        "text": post["text"],
        "hashtags": post["hashtags"],
        "image_count": len(post["images"]),
        "paragraph_count": post["paragraph_count"],
        "images": [{"file": i["file"], "src": i["src"]} for i in post["images"]],
        "videos": videos,
    }
