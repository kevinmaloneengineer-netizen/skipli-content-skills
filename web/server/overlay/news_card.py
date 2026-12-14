#!/usr/bin/env python3
"""News post image ("Tin tức hôm nay", style A): 1080x1350 PNG, the photo cropped to fill, a dark gradient
at the bottom, the headline over it (wrapped and sized to fit) and the photo credit in a corner.

  echo '{"photo":"in.jpg","headline":"...","credit":"Photo: ... via Wikimedia Commons","label":"Illustrative"}' \
    | python3 news_card.py out.png

Without "photo" a plain navy card is drawn (demo mode only: real runs never invent a picture).
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

FONTS = Path(__file__).parent / "fonts"
W, H = 1080, 1350
PAD = 72
NAVY = (11, 27, 51)
RED = (215, 38, 30)


def font(weight, size):
    return ImageFont.truetype(str(FONTS / f"Montserrat-{weight}.ttf"), int(size))


def text_w(draw, text, f):
    box = draw.textbbox((0, 0), text, font=f)
    return box[2] - box[0]


def wrap(draw, text, f, max_w):
    lines, line = [], ""
    for word in text.split():
        test = f"{line} {word}".strip()
        if line and text_w(draw, test, f) > max_w:
            lines.append(line)
            line = word
        else:
            line = test
    if line:
        lines.append(line)
    return lines


def fit_headline(draw, text, max_w, max_lines=4):
    """Largest size (88 down to 44) at which the headline fits in max_lines lines."""
    for size in range(88, 42, -4):
        f = font("Bold", size)
        lines = wrap(draw, text, f, max_w)
        if len(lines) <= max_lines and all(text_w(draw, l, f) <= max_w for l in lines):
            return lines, f, size
    f = font("Bold", 44)
    return wrap(draw, text, f, max_w)[:max_lines], f, 44


def gradient(h0):
    """Transparent at h0, near-black at the bottom."""
    g = Image.new("L", (1, H), 0)
    for y in range(h0, H):
        t = (y - h0) / (H - h0)
        g.putpixel((0, y), int(235 * min(1, t * 1.25) ** 1.1))
    return g.resize((W, H))


def main():
    out = sys.argv[1]
    spec = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else json.load(sys.stdin)
    if spec.get("photo"):
        photo = ImageOps.exif_transpose(Image.open(spec["photo"])).convert("RGB")
        base = ImageOps.fit(photo, (W, H), Image.LANCZOS, centering=(0.5, 0.4))
    else:
        base = Image.new("RGB", (W, H), NAVY)
    draw = ImageDraw.Draw(base)
    lines, f, size = fit_headline(draw, spec.get("headline", "").strip(), W - 2 * PAD)
    line_h = int(size * 1.14)
    block = line_h * len(lines)
    bottom = H - 120  # room for the credit line under the headline
    top = bottom - block
    shade = Image.new("RGB", (W, H), (0, 0, 0))
    base = Image.composite(shade, base, gradient(max(0, top - 420)))
    draw = ImageDraw.Draw(base)
    # Small red bar and label above the headline (news style).
    label = (spec.get("label") or "WORLD").upper()
    lf = font("Bold", 26)
    lw = text_w(draw, label, lf)
    draw.rectangle([PAD, top - 70, PAD + lw + 32, top - 26], fill=RED)
    draw.text((PAD + 16, top - 66), label, font=lf, fill="white")
    y = top
    for line in lines:
        draw.text((PAD, y), line, font=f, fill="white")
        y += line_h
    credit = spec.get("credit", "").strip()
    if credit:
        cf = font("Medium", 22)
        while text_w(draw, credit, cf) > W - 2 * PAD and len(credit) > 20:
            credit = credit.rstrip("…")[:-1].rstrip() + "…"
        draw.text((PAD, H - 64), credit, font=cf, fill=(220, 220, 220))
    base.save(out, "PNG", optimize=True)


if __name__ == "__main__":
    main()
