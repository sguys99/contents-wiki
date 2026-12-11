"""raw/{platform}/{stem}/meta.json에서 게시물 위키 페이지 골격(wiki/posts/{stem}.md)을 만든다.

사용법:
    uv run python scripts/new_post.py STEM [--influencer SLUG] [--force] [--root .]

- frontmatter: templates.md 1.1 키 순서. meta.json에서 기계적으로 정해지는 값은 채우고,
  판단 키(short_title, content_type, tags, dish, disclosure)는 null/[]로 둔다. products는 Notion 태그 slug를 초기 후보로 넣는다.
  YAML 표기는 schema.md 1.8(자유 텍스트·wikilink는 큰따옴표, stem·slug·URL·경로는 따옴표 없이, 리스트·map은 flow).
- 본문: templates.md 1.1 섹션 골격. 흐름 표 헤더는 포맷에 맞춰 넣고, 해시태그는 원문(content.md·caption.txt) 순서·중복 그대로 채운다.
- 인플루언서 허브: handles[platform]이 이 handle인 허브를 쓴다. 없으면 wiki/influencers/{handle}.md를 새로 만든다.
  단, display_name(Notion 이름/채널)이 같은 허브가 있으면 같은 사람일 수 있으므로 만들지 않고 --influencer를 안내한다.
  --influencer SLUG: 그 허브를 쓰고, handles[platform]이 null이면 이 handle로 채운다(그 줄만 고침).
- 기존 게시물 페이지는 --force 없이는 덮어쓰지 않는다. 허브는 새로 만들거나 handles 한 줄만 고친다.
"""

import argparse
import json
import re
import sys
from datetime import date, datetime
from pathlib import Path

import yaml

from wiki_common import (
    AUTO_END,
    AUTO_START,
    PLATFORMS,
    STEM_RE,
    FrontmatterError,
    original_hashtags,
    split_frontmatter,
)
from wiki_common import read_frontmatter as _read_frontmatter

# templates.md 1.1 골격의 키 순서 (schema.md 2.1)
POST_KEYS = [
    "type", "title", "short_title", "stem", "platform", "format", "url", "published_at", "date_source",
    "collected_at", "influencer", "products", "content_type", "tags", "dish", "campaign_no", "route",
    "sponsored_qty", "notion_url", "disclosure", "metrics", "raw",
]

# templates.md 1.2 구성 분석 > 흐름 표 (포맷별 열)
FLOW_HEADERS = {
    "blog-post": "| 문단·이미지 | 내용 |\n|---|---|",
    "carousel": "| 슬라이드 | 화면 | 텍스트 |\n|---|---|---|",
    "single-image": "| 슬라이드 | 화면 | 텍스트 |\n|---|---|---|",
    "reel": "| 장면 | 시각 | 화면 | 자막·음성 |\n|---|---|---|---|",
}

AUTO_EMPTY = f"{AUTO_START}\n_(build_index.py가 생성)_\n{AUTO_END}"

SKILL = ".claude/skills/write-wiki/SKILL.md"
JUDGMENT_KEYS = ["short_title", "products(확인)", "content_type", "tags", "dish", "disclosure"]


class NewPostError(Exception):
    pass


# ---------------------------------------------------------------- YAML 표기

# PyYAML이 받지 않는 문자와 YAML 줄바꿈 문자(큰따옴표 안에서도 접혀 버림)는 \u 이스케이프한다
_ESCAPE_RE = re.compile("[^\x09\x20-\x7e\xa0-\u2027\u202a-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]")


def yq(s) -> str:
    """자유 텍스트·wikilink: 큰따옴표 문자열 (schema.md 1.8). null은 null."""
    if s is None:
        return "null"
    s = str(s).replace("\\", "\\\\").replace('"', '\\"').replace("\t", "\\t")

    def esc(m):
        c = ord(m.group())
        return f"\\u{c:04x}" if c <= 0xFFFF else f"\\U{c:08x}"

    return '"' + _ESCAPE_RE.sub(esc, s) + '"'


def yplain(s, flow=False) -> str:
    """stem·slug·URL·경로: 따옴표 없이. 그대로 두면 다른 값으로 읽히는 드문 경우(숫자뿐인 handle 등)만 따옴표."""
    if s is None:
        return "null"
    s = str(s)
    try:
        doc = f"k: [{s}]" if flow else f"k: {s}"
        back = yaml.safe_load(doc)["k"]
        if (back == [s]) if flow else (back == s):
            return s
    except yaml.YAMLError:
        pass
    return yq(s)


def yflow_list(items) -> str:
    return "[" + ", ".join(yplain(i, flow=True) for i in items) + "]"


def yint(v) -> str:
    return "null" if v is None else str(v)


def to_int(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, int):
        return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    try:
        return int(str(v).strip())
    except (TypeError, ValueError):
        return None


def pos_int(v):
    n = to_int(v)
    return n if n is not None and n > 0 else None


def date_part(v) -> str | None:
    if v in (None, ""):
        return None
    s = str(v).strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        return s
    return datetime.fromisoformat(s).date().isoformat()


# ---------------------------------------------------------------- frontmatter 읽기·쓰기

def read_frontmatter(path: Path) -> dict:
    """frontmatter dict. 없으면 {}. 파싱 실패는 wiki_common.FrontmatterError."""
    return _read_frontmatter(path) or {}


def mechanical_values(meta: dict) -> dict:
    """meta.json에서 기계적으로 정해지는 게시물 frontmatter 값 (lint L26이 같은 함수로 대조한다).

    날짜는 'YYYY-MM-DD' 문자열, metrics는 {likes, comments, views} dict. Notion 행 URL이 없으면
    campaign_no·route·sponsored_qty도 null (C8).
    """
    notion = meta.get("notion") or {}
    notion_url = notion.get("notion_url") or None
    if notion_url:
        campaign_no = pos_int(notion.get("campaign_no"))
        route = notion.get("route") or None
        sponsored_qty = pos_int(notion.get("sponsored_qty"))
    else:  # C8: Notion 행 URL이 없으면 Notion 값은 모두 null
        campaign_no = route = sponsored_qty = None
    m = meta.get("metrics") or {}
    return {
        "title": meta.get("title"),
        "format": meta.get("format"),
        "url": meta.get("url"),
        "published_at": date_part(meta.get("published_at")),
        "date_source": meta.get("date_source"),
        "collected_at": date_part(meta.get("collected_at")),
        "campaign_no": campaign_no,
        "route": route,
        "sponsored_qty": sponsored_qty,
        "notion_url": notion_url,
        "metrics": {k: to_int(m.get(k)) for k in ("likes", "comments", "views")},
    }


def render_post(meta: dict, stem: str, platform: str, influencer_slug: str, hashtags=None) -> str:
    """게시물 골격. hashtags: 원문 해시태그 목록(original_hashtags). 생략하면 meta hashtags."""
    v = mechanical_values(meta)
    notion = meta.get("notion") or {}
    notion_url, campaign_no, route, sponsored_qty = v["notion_url"], v["campaign_no"], v["route"], v["sponsored_qty"]
    products = list(dict.fromkeys(notion.get("product_slugs") or []))
    metrics = ", ".join(f"{k}: {yint(n)}" for k, n in v["metrics"].items())
    collected = v["collected_at"]

    fm = [
        "type: post",
        f"title: {yq(meta.get('title'))}",
        "# short_title: 목록·그래프에 쓸 짧은 이름(24자 이하). Claude가 raw를 읽고 채운다 (write-wiki 스킬 4절)",
        "short_title: null",
        f"stem: {yplain(stem)}",
        f"platform: {platform}",
        f"format: {yplain(meta.get('format'))}",
        f"url: {yplain(meta.get('url'))}",
        f"published_at: {v['published_at'] or 'null'}",
        f"date_source: {yplain(meta.get('date_source'))}",
        f"collected_at: {collected or 'null'}",
        f"influencer: {yq(f'[[wiki/influencers/{influencer_slug}]]')}",
        "# products: Notion 협찬 제품 태그에서 옮긴 초기 후보. raw에서 확인한 제품으로 고친다 (write-wiki 스킬)",
        f"products: {yflow_list(products)}",
        "# content_type, tags, dish, disclosure: Claude가 raw를 읽고 채운다 (write-wiki 스킬 4절 '판단 키')",
        "content_type: null",
        "tags: []",
        "dish: null",
        f"campaign_no: {yint(campaign_no)}",
        f"route: {yplain(route)}",
        f"sponsored_qty: {yint(sponsored_qty)}",
        f"notion_url: {yplain(notion_url)}",
        "disclosure: null",
        f"metrics: {{{metrics}}}",
        f"raw: raw/{platform}/{stem}/",
    ]

    flow = FLOW_HEADERS.get(meta.get("format"), "(포맷별 흐름 표)")
    body = [
        "## 요약",
        "",
        "## 제품 언급과 셀링포인트",
        "",
        "## 레시피",
        "",
        "| 재료 | 분량 | 비고 |",
        "|---|---|---|",
        "",
        "1.",
        "",
        "## 먹는 법",
        "",
        "## 구성 분석",
        "",
        "- 훅:",
        "- 흐름:",
        "",
        flow,
        "",
        "- CTA:",
        "- 길이·분량:",
        "",
        "## 재활용 포인트",
        "",
        "| 유형 | 소재 | 위치 | 활용 아이디어 |",
        "|---|---|---|---|",
        "",
        "## 대표 이미지",
        "",
    ]
    tags = [str(t).lstrip("#") for t in (meta.get("hashtags") or []) if str(t).strip("#").strip()] \
        if hashtags is None else list(hashtags)
    if tags:
        body += ["## 해시태그", "", " ".join("#" + t for t in tags), ""]
    return "---\n" + "\n".join(fm) + "\n---\n\n" + "\n".join(body).rstrip("\n") + "\n"


def render_hub(slug: str, display_name, platform: str, handle: str) -> str:
    handles = {p: (handle if p == platform else None) for p in PLATFORMS}
    hs = ", ".join(f"{p}: {yplain(handles[p], flow=True)}" for p in PLATFORMS)
    return (
        "---\n"
        "type: influencer\n"
        f"slug: {yplain(slug)}\n"
        f"display_name: {yq(display_name)}\n"
        f"handles: {{{hs}}}\n"
        "---\n\n"
        "## 소개\n\n"
        "## 스타일 메모\n"
        "- 톤:\n"
        "- 주력 포맷:\n"
        "- 강점:\n\n"
        "## 게시물\n"
        f"{AUTO_EMPTY}\n"
    )


def set_hub_handle(path: Path, platform: str, handle: str) -> None:
    """허브 frontmatter의 handles[platform]만 고친다. 나머지 바이트는 그대로 둔다."""
    text = path.read_text(encoding="utf-8")
    fm, _ = split_frontmatter(text)
    if fm is None:
        raise NewPostError(f"{path}: frontmatter가 없다")
    lines = fm.splitlines(keepends=True)
    for i, line in enumerate(lines):
        m = re.match(r"^handles:\s*(\{.*\})\s*$", line.rstrip("\n"))
        if m:
            data = yaml.safe_load(m.group(1)) or {}
            data[platform] = handle
            hs = ", ".join(f"{p}: {yplain(data.get(p), flow=True)}" for p in PLATFORMS)
            hs += "".join(f", {k}: {yplain(v, flow=True)}" for k, v in data.items() if k not in PLATFORMS)
            lines[i] = f"handles: {{{hs}}}\n"
            break
        if re.match(r"^handles:\s*$", line):  # 블록 형식
            for j in range(i + 1, len(lines)):
                if not lines[j].startswith((" ", "\t")):
                    break
                mm = re.match(rf"^(\s+{platform}:)\s*(null|~)?\s*$", lines[j].rstrip("\n"))
                if mm:
                    lines[j] = f"{mm.group(1)} {yplain(handle)}\n"
                    break
            else:
                raise NewPostError(f"{path}: handles.{platform} 줄을 찾지 못했다. 직접 고칠 것")
            break
    else:
        raise NewPostError(f"{path}: handles 줄을 찾지 못했다. 직접 고칠 것")
    new_fm = "".join(lines)
    path.write_text(text[:4] + new_fm + text[4 + len(fm):], encoding="utf-8")


# ---------------------------------------------------------------- 허브 결정

def load_hubs(root: Path) -> dict[str, dict]:
    hubs = {}
    d = root / "wiki" / "influencers"
    if d.is_dir():
        for p in sorted(d.glob("*.md")):
            try:
                hubs[p.stem] = read_frontmatter(p)
            except FrontmatterError as e:
                raise NewPostError(f"{p}: frontmatter 파싱 실패 ({e})") from e
    return hubs


def _handle_of(fm: dict, platform: str):
    h = (fm.get("handles") or {}).get(platform)
    return None if h is None else str(h).lower()


def resolve_influencer(root: Path, platform: str, handle: str, display_name, slug_opt):
    """(slug, action) 반환. action: 'reuse' | 'create' | 'add-handle'. 파일은 건드리지 않는다."""
    hubs = load_hubs(root)
    owner = next((s for s, fm in hubs.items() if _handle_of(fm, platform) == handle), None)

    if slug_opt:
        if slug_opt not in hubs:
            raise NewPostError(f"허브가 없다: wiki/influencers/{slug_opt}.md")
        if owner and owner != slug_opt:
            raise NewPostError(f"{platform} handle '{handle}'은 이미 허브 {owner}에 있다. --influencer {owner}를 쓰거나 생략할 것")
        cur = _handle_of(hubs[slug_opt], platform)
        if cur is None:
            return slug_opt, "add-handle"
        if cur != handle:
            raise NewPostError(
                f"허브 {slug_opt}의 handles.{platform}은 '{cur}'라서 '{handle}'과 다르다. "
                "같은 플랫폼 두 계정은 허브 하나에 담을 수 없다. 사용자에게 확인할 것")
        return slug_opt, "reuse"

    if owner:
        return owner, "reuse"

    if display_name:
        same = [s for s, fm in hubs.items() if fm.get("display_name") == display_name]
        if same:
            lines = [f"display_name \"{display_name}\"이 같은 허브가 이미 있다: " + ", ".join(same)]
            for s in same:
                cur = _handle_of(hubs[s], platform)
                if cur is None:
                    lines.append(f"  - {s}: handles.{platform} 비어 있음. 같은 사람이면 --influencer {s}")
                else:
                    lines.append(f"  - {s}: handles.{platform} = {cur} (다른 계정)")
            lines.append("같은 사람인지 Notion 이름/채널·번호 짝으로 확인한 뒤 --influencer로 지정할 것. "
                         "다른 사람이면 사용자에게 확인할 것")
            raise NewPostError("\n".join(lines))

    if handle in hubs:
        raise NewPostError(f"wiki/influencers/{handle}.md가 이미 있지만 handles.{platform}이 '{handle}'이 아니다. "
                           "사용자에게 확인할 것")
    return handle, "create"


# ---------------------------------------------------------------- 진입점

def new_post(stem: str, root=".", influencer=None, force=False) -> dict:
    root = Path(root)
    parts = stem.split("-")
    platform = parts[1] if len(parts) > 1 else ""
    if platform not in STEM_RE or not STEM_RE[platform].match(stem):
        raise NewPostError(f"stem 형식이 아니다: {stem}")
    meta_path = root / "raw" / platform / stem / "meta.json"
    if not meta_path.is_file():
        raise NewPostError(f"meta.json이 없다: {meta_path}")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if meta.get("stem") not in (None, stem):
        raise NewPostError(f"meta.json stem({meta.get('stem')})이 폴더 이름과 다르다")
    if meta.get("platform") not in (None, platform):
        raise NewPostError(f"meta.json platform({meta.get('platform')})이 stem과 다르다")
    handle = (meta.get("handle") or STEM_RE[platform].match(stem).group(2)).lower()

    post_path = root / "wiki" / "posts" / f"{stem}.md"
    if post_path.exists() and not force:
        raise NewPostError(f"이미 있다: {post_path} (덮어쓰려면 --force)")

    notion = meta.get("notion") or {}
    display_name = notion.get("name") or None
    slug, action = resolve_influencer(root, platform, handle, display_name, influencer)

    notes = []
    if notion and not notion.get("notion_url"):
        notes.append("meta.json notion에 notion_url이 없어 campaign_no·route·sponsored_qty를 null로 둠 (C8)")

    hub_path = root / "wiki" / "influencers" / f"{slug}.md"
    if action == "create":
        hub_path.parent.mkdir(parents=True, exist_ok=True)
        hub_path.write_text(render_hub(slug, display_name, platform, handle), encoding="utf-8")
    elif action == "add-handle":
        set_hub_handle(hub_path, platform, handle)

    existed = post_path.exists()
    post_path.parent.mkdir(parents=True, exist_ok=True)
    hashtags = original_hashtags(meta_path.parent, meta)
    post_path.write_text(render_post(meta, stem, platform, slug, hashtags), encoding="utf-8")
    return {"post": post_path, "post_action": "overwrite" if existed else "create",
            "hub": hub_path, "hub_action": action, "notes": notes}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="raw meta.json으로 wiki/posts/{stem}.md 골격 생성")
    ap.add_argument("stem")
    ap.add_argument("--influencer", metavar="SLUG", help="이 인플루언서 허브를 쓴다 (같은 사람의 다른 플랫폼 계정)")
    ap.add_argument("--force", action="store_true", help="기존 게시물 페이지를 덮어쓴다")
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent), help="Vault 루트 (기본: 레포 루트)")
    args = ap.parse_args(argv)
    try:
        r = new_post(args.stem, args.root, args.influencer, args.force)
    except NewPostError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    root = Path(args.root)
    rel = lambda p: p.relative_to(root).as_posix()  # noqa: E731
    print(f"{'덮어씀' if r['post_action'] == 'overwrite' else '생성'}: {rel(r['post'])}")
    hub_msg = {"reuse": "기존 허브 사용", "create": "허브 생성", "add-handle": "허브 handles 추가"}[r["hub_action"]]
    print(f"{hub_msg}: {rel(r['hub'])}")
    for n in r["notes"]:
        print(f"note: {n}")
    print(f"다음: 판단 키 {', '.join(JUDGMENT_KEYS)}와 본문을 채운다 ({SKILL}).")
    if r["hub_action"] == "create":
        print("새 허브의 소개·스타일 메모도 채운다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
