"""빌드 글꼴 서브셋 (06 8절, 7-7). site/scripts/fonts.mjs가 부른다.

    uv run --no-project --with fonttools==4.69.1 --with brotli==1.2.1 python site/scripts/subset_fonts.py \
        --text-file site/.cache/fonts/chars.txt --fonts-dir site/src/assets/fonts --out site/src/assets/fonts/subset

- 입력: 레포에 남겨 둔 전체 파일(`PretendardVariable.woff2`, `NotoSerifKR-wght-ksx1001.woff2`). dist에는 싣지 않는다.
- 글자 집합: fonts.mjs가 모은 위키·초안·화면 문구의 글자 + ASCII 전체.
- 굵기 축(wght)과 OpenType 기능(`--layout-features='*'`)을 그대로 둔다. 힌팅은 뺀다.
- Pretendard는 예약 글꼴 이름(RFN "Pretendard")이 있는 OFL이라 서브셋한 파일의 이름 표를 `VP Sans`로 바꾼다
  (패밀리·전체 이름·PostScript 이름·고유 ID·변형 인스턴스 이름). 저작권(0)·상표 고지(7)·라이선스(13, 14)는 그대로 둔다.
- Noto Serif KR은 RFN이 없어 이름을 그대로 둔다. EB Garamond는 지금 라틴 서브셋 그대로 쓴다(이 스크립트 밖).
- Noto Serif KR은 `--noto-range`(tokens.css의 unicode-range) 안의 글자만 남긴다. 범위 밖 글자는 그 글꼴로 그려지지 않는다(8-7).
- 출력: 파일 크기와, 글자 집합 중 입력 글꼴에 없는 글자(시스템 글꼴로 대체됨)를 JSON 한 줄로 stdout에.
"""
import argparse
import json
import os

from fontTools import subset
from fontTools.ttLib import TTFont

# (입력, 출력, 이름 바꾸기, unicode-range를 따르는지)
FONTS = [
    ("PretendardVariable.woff2", "VPSans-wght.woff2", True, False),
    ("NotoSerifKR-wght-ksx1001.woff2", "NotoSerifKR-wght-subset.woff2", False, True),
]


def parse_range(css_range):
    """CSS unicode-range 값("U+0022,U+2018-201D,…")을 (시작, 끝) 목록으로"""
    out = []
    for part in filter(None, css_range.replace(" ", "").split(",")):
        a, _, b = part.upper().removeprefix("U+").partition("-")
        out.append((int(a, 16), int(b or a, 16)))
    return out


def in_range(text, ranges):
    return "".join(c for c in text if any(a <= ord(c) <= b for a, b in ranges))
RENAME_IDS = {1, 3, 4, 6, 16, 25}


def rename(font, old="Pretendard", new="VP Sans", new_ps="VPSans"):
    for rec in font["name"].names:
        nid = rec.nameID
        if not (nid in RENAME_IDS or nid >= 256):
            continue
        s = rec.toUnicode()
        if old not in s:
            continue
        if nid in (3, 6, 25) or nid >= 256:  # PostScript 계열 이름에는 공백이 없다
            s = s.replace(old + "Variable", new_ps).replace(old, new_ps)
        else:
            s = s.replace(old + " Variable", new).replace(old, new)
        rec.string = s


def make(src, dst, text, do_rename):
    # recalcTimestamp=False: head.modified를 원본 값으로 두어 같은 글자 집합이면 같은 파일(재현 가능한 빌드, 7-13 CI·로컬 비교)
    font = TTFont(src, recalcTimestamp=False)
    cmap = font.getBestCmap()
    missing = sorted({c for c in text if ord(c) >= 0x20 and ord(c) not in cmap})
    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.hinting = False
    opts.desubroutinize = True
    sub = subset.Subsetter(opts)
    sub.populate(text=text)
    sub.subset(font)
    if do_rename:
        rename(font)
    font.flavor = "woff2"
    font.save(dst)
    return {"file": os.path.basename(dst), "bytes": os.path.getsize(dst), "glyphs": len(font.getGlyphOrder()), "missing": "".join(missing)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--text-file", required=True)
    ap.add_argument("--fonts-dir", required=True)
    ap.add_argument("--out", required=True)
    # Noto Serif KR @font-face의 unicode-range(tokens.css). 범위 밖 글자는 그 글꼴로 그려지지 않으므로 서브셋에서 뺀다(8-7)
    ap.add_argument("--noto-range", default="")
    a = ap.parse_args()
    with open(a.text_file, encoding="utf-8") as f:
        text = f.read()
    os.makedirs(a.out, exist_ok=True)
    ranges = parse_range(a.noto_range)
    result = [
        make(os.path.join(a.fonts_dir, s), os.path.join(a.out, d), in_range(text, ranges) if ranged and ranges else text, r)
        for s, d, r, ranged in FONTS
    ]
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
