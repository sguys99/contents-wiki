"""시안 단계 글꼴 서브셋 만들기 (7-1).

내려받은 원본 TTF(google/fonts)에서 웹용 woff2를 만든다. 원본 TTF는 레포에 두지 않는다.

    uv run --no-project --with fonttools --with brotli python site/scripts/subset_fonts.py \
        --ebg EBGaramond[wght].ttf --noto NotoSerifKR[wght].ttf --out site/src/assets/fonts

- EB Garamond: 라틴 기본·보충·일반 문장부호만, 굵기 축(400~800) 유지
- Noto Serif KR: KS X 1001 한글 2,350자 + 호환 자모 + 라틴 + CJK 문장부호, 굵기 축(200~900) 유지
- SUITE·Pretendard는 예약 글꼴 이름(RFN)이 있는 OFL이라 고치지 않고 배포본 그대로 쓴다.
- 실제 사이트 빌드(7-7)에서는 위키에 쓰인 글자만 남기는 서브셋으로 바꾼다(측정: Noto Serif KR 약 334KB).
"""
import argparse
import os

from fontTools import subset
from fontTools.ttLib import TTFont

LATIN = (
    list(range(0x20, 0x7F)) + list(range(0xA0, 0x100))
    + [0x131, 0x152, 0x153, 0x2BB, 0x2BC, 0x2C6, 0x2DA, 0x2DC]
    + list(range(0x2000, 0x2070))
    + [0x20A9, 0x20AC, 0x2103, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2215,
       0x2264, 0x2265, 0x2460, 0x2461, 0x2462, 0x2463, 0x2464, 0x2082, 0xFEFF, 0xFFFD]
)
JAMO = list(range(0x3131, 0x318F))
CJK_PUNCT = list(range(0x3000, 0x3020)) + list(range(0xFF01, 0xFF5F))


def ksx1001_hangul():
    out = []
    for c in range(0xAC00, 0xD7A4):
        try:
            chr(c).encode("euc-kr")
            out.append(c)
        except UnicodeEncodeError:
            pass
    return out


def make(src, dst, unicodes):
    font = TTFont(src)
    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.hinting = False
    opts.desubroutinize = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    font.flavor = "woff2"
    font.save(dst)
    print(f"{os.path.basename(dst)} {os.path.getsize(dst) / 1024:.0f} KB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ebg", required=True)
    ap.add_argument("--noto", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    make(a.ebg, os.path.join(a.out, "EBGaramond-wght-latin.woff2"), LATIN)
    make(a.noto, os.path.join(a.out, "NotoSerifKR-wght-ksx1001.woff2"),
         LATIN + ksx1001_hangul() + JAMO + CJK_PUNCT)


if __name__ == "__main__":
    main()
