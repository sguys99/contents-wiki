"""빌드 글꼴 서브셋 (06 8절, 7-7). site/scripts/fonts.mjs가 부른다.

    uv run --no-project --with fonttools==4.69.1 --with brotli==1.2.1 python site/scripts/subset_fonts.py \
        --text-file site/.cache/fonts/chars.txt --serif-text-file site/.cache/fonts/quote-chars.txt \
        --fonts-dir site/src/assets/fonts --out site/src/assets/fonts/subset

- 입력: 레포에 남겨 둔 전체 파일(`PretendardVariable.woff2`, `NotoSerifKR-wght-ksx1001.woff2`). dist에는 싣지 않는다.
- 글자 집합: fonts.mjs가 모은 위키·초안·화면 문구의 글자 + ASCII 전체(VP Sans).
  Noto Serif KR은 인용 문단의 글자 + ASCII 전체(`--serif-text-file`, 8-9: 세리프는 원문 인용에만 쓴다).
- 굵기 축(wght)과 OpenType 기능(`--layout-features='*'`)을 그대로 둔다. 힌팅은 뺀다.
- Pretendard는 예약 글꼴 이름(RFN "Pretendard")이 있는 OFL이라 서브셋한 파일의 이름 표를 `VP Sans`로 바꾼다
  (패밀리·전체 이름·PostScript 이름·고유 ID·변형 인스턴스 이름). 저작권(0)·상표 고지(7)·라이선스(13, 14)는 그대로 둔다.
- Noto Serif KR은 RFN이 없어 이름을 그대로 둔다. EB Garamond는 8-9에서 뺐다(제목이 산세리프가 됨).
- Noto Serif KR은 인용 본문 굵기(라이트 400, 다크 380)만 쓰므로 굵기 축을 380~400으로 좁힌다(8-9, 약 80KB 줄어듦).
  tokens.css @font-face의 font-weight도 380 400. 인용 안에 굵은 글자는 없다(위키 인용 줄의 ** 0건).
- 출력: 파일 크기와, 글자 집합 중 입력 글꼴에 없는 글자(시스템 글꼴로 대체됨)를 JSON 한 줄로 stdout에.
"""
import argparse
import json
import os

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

# (입력, 출력, 이름 바꾸기, 인용 글자 집합을 쓰는지, 남길 굵기 축 범위)
FONTS = [
    ("PretendardVariable.woff2", "VPSans-wght.woff2", True, False, None),
    ("NotoSerifKR-wght-ksx1001.woff2", "NotoSerifKR-wght-subset.woff2", False, True, (380, 400)),
]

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


def make(src, dst, text, do_rename, wght=None):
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
    if wght:
        font = instancer.instantiateVariableFont(font, {"wght": wght})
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
    # 인용 문단의 글자(8-9). 세리프 글꼴은 인용에만 쓰이므로 이 집합으로만 만든다. 없으면 전체 집합
    ap.add_argument("--serif-text-file", default="")
    a = ap.parse_args()
    with open(a.text_file, encoding="utf-8") as f:
        text = f.read()
    serif_text = text
    if a.serif_text_file:
        with open(a.serif_text_file, encoding="utf-8") as f:
            serif_text = f.read()
    os.makedirs(a.out, exist_ok=True)
    result = [
        make(os.path.join(a.fonts_dir, s), os.path.join(a.out, d), serif_text if quote else text, r, w)
        for s, d, r, quote, w in FONTS
    ]
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
