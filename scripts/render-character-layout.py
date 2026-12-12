#!/usr/bin/env python3
"""Render a reusable 16:9 character dossier from a STAGECRAFT card.

Usage:
    python scripts/render-character-layout.py wang_zhongsi_general

Input:
    preview/<card-id>.png  (exported with the card's complete styled front)

Output:
    preview/<card-id>-16x9.png
"""
from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
W, H = 2560, 1440
GOLD = "#d8b878"
PALE_GOLD = "#f2e2c2"
INK = "#12110f"
PAPER = "#f4ecdd"
MUTED = "#c9beaa"
RED = "#8e342d"

FONT_SANS = Path("C:/Windows/Fonts/NotoSansSC-VF.ttf")
FONT_SERIF = Path("C:/Windows/Fonts/simsun.ttc")
FONT_SERIF_BOLD = Path("C:/Windows/Fonts/simsunb.ttf")


def font(size: int, serif: bool = False, bold: bool = False) -> ImageFont.FreeTypeFont:
    path = FONT_SERIF if serif else FONT_SANS
    if not path.exists():
        path = FONT_SANS
    result = ImageFont.truetype(str(path), size=size)
    if bold and path == FONT_SANS:
        result.set_variation_by_axes([700])
    return result


def text_width(draw: ImageDraw.ImageDraw, text: str, fnt: ImageFont.FreeTypeFont) -> float:
    return draw.textlength(text, font=fnt)


def tracked_text(
    draw: ImageDraw.ImageDraw,
    xy: tuple[float, float],
    text: str,
    fnt: ImageFont.FreeTypeFont,
    fill: str,
    tracking: float,
) -> None:
    x, y = xy
    for char in text:
        draw.text((x, y), char, font=fnt, fill=fill)
        x += text_width(draw, char, fnt) + tracking


def wrap_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    fnt: ImageFont.FreeTypeFont,
    max_width: int,
) -> list[str]:
    lines: list[str] = []
    current = ""
    for char in text:
        if char == "\n":
            lines.append(current)
            current = ""
            continue
        candidate = current + char
        if current and text_width(draw, candidate, fnt) > max_width:
            lines.append(current)
            current = char
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def draw_paragraph(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    fnt: ImageFont.FreeTypeFont,
    fill: str,
    max_width: int,
    line_height: int,
) -> int:
    x, y = xy
    for line in wrap_text(draw, text, fnt, max_width):
        draw.text((x, y), line, font=fnt, fill=fill)
        y += line_height
    return y


def draw_dynasty_seal(img: Image.Image, xy: tuple[int, int], text: str, size: int = 112) -> None:
    """Draw a slightly rotated, distressed red dynasty seal."""
    seal = Image.new("RGBA", (150, 150), (0, 0, 0, 0))
    draw = ImageDraw.Draw(seal)
    draw.rounded_rectangle((8, 8, 142, 142), radius=8, fill=RED)
    draw.rectangle((17, 17, 133, 133), outline=PAPER, width=3)
    draw.rectangle((24, 24, 126, 126), outline=(238, 230, 214, 150), width=1)
    draw.text((75, 72), text, font=font(82, serif=True), fill=PAPER, anchor="mm")
    rng = random.Random(91)
    for _ in range(46):
        x, y = rng.randint(10, 138), rng.randint(10, 138)
        r = rng.choice((1, 1, 2, 2, 3))
        draw.ellipse((x, y, x + r, y + r), fill=(0, 0, 0, 0))
    seal = seal.resize((size, size), Image.Resampling.LANCZOS).rotate(-6, resample=Image.Resampling.BICUBIC, expand=True)
    img.alpha_composite(seal, xy)


def make_background() -> Image.Image:
    img = Image.new("RGB", (W, H), INK)
    px = img.load()
    rng = random.Random(20261211)
    for y in range(H):
        for x in range(W):
            glow = max(0.0, 1.0 - math.hypot((x - 610) / 1250, (y - 670) / 1050))
            vignette = max(0.0, 1.0 - math.hypot((x - W / 2) / 1800, (y - H / 2) / 1300))
            noise = rng.choice((-2, -1, 0, 0, 0, 1, 2))
            base = 15 + int(10 * glow) + int(5 * vignette) + noise
            px[x, y] = (base + 3, base + 1, max(0, base - 3))
    return img


def add_card(img: Image.Image, card_path: Path) -> None:
    card = Image.open(card_path).convert("RGBA")
    card_h = 1160
    card_w = round(card.width * card_h / card.height)
    card = card.resize((card_w, card_h), Image.Resampling.LANCZOS)
    x, y = 166, 140

    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle((x - 18, y + 18, x + card_w + 30, y + card_h + 34), radius=34, fill=(0, 0, 0, 190))
    shadow = shadow.filter(ImageFilter.GaussianBlur(30))
    img.alpha_composite(shadow)

    matte = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    md = ImageDraw.Draw(matte)
    md.rounded_rectangle((x - 20, y - 20, x + card_w + 20, y + card_h + 20), radius=26, fill=(7, 7, 6, 255), outline=(*tuple(int(GOLD[i:i + 2], 16) for i in (1, 3, 5)), 170), width=2)
    img.alpha_composite(matte)
    img.alpha_composite(card, (x, y))


def main() -> None:
    card_id = sys.argv[1] if len(sys.argv) > 1 else "wang_zhongsi_general"
    store = json.loads((ROOT / "data/store.json").read_text(encoding="utf-8"))
    card = next(
        (c for deck in store.get("decks", []) for c in deck.get("cards", []) if c.get("id") == card_id),
        None,
    )
    if not card:
        raise SystemExit(f"卡牌不存在：{card_id}")
    card_path = ROOT / "preview" / f"{card_id}.png"
    if not card_path.exists():
        raise SystemExit(f"缺少卡面：{card_path}\n请先运行 npm run download:card -- {card_id}")

    img = make_background().convert("RGBA")
    draw = ImageDraw.Draw(img)

    # Outer editorial frame.
    draw.rectangle((54, 54, W - 54, H - 54), outline=(*tuple(int(GOLD[i:i + 2], 16) for i in (1, 3, 5)), 120), width=2)
    draw.line((1010, 128, 1010, 1312), fill=(*tuple(int(GOLD[i:i + 2], 16) for i in (1, 3, 5)), 105), width=2)

    # Export the static backdrop and transparent seal for the editable simulator save.
    asset_base = ROOT / "preview" / card_id
    backdrop = img.copy()
    bd = ImageDraw.Draw(backdrop)
    bd.line((1090, 181, 1198, 181), fill=GOLD, width=4)
    backdrop.convert("RGB").save(f"{asset_base}-backdrop.png")
    hline = Image.new("RGBA", (1330, 4), (0, 0, 0, 0))
    ImageDraw.Draw(hline).line((0, 2, 1329, 2), fill=(226, 196, 140, 190), width=2)
    hline.save(f"{asset_base}-hline.png")
    seal_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw_dynasty_seal(seal_canvas, (1407, 186), card.get("faction", "唐"), 216)
    seal_box = seal_canvas.getbbox()
    if seal_box:
        seal_canvas.crop(seal_box).save(f"{asset_base}-seal.png")

    add_card(img, card_path)
    draw = ImageDraw.Draw(img)

    left = 1090
    right = 2420
    content_w = right - left

    tracked_text(draw, (left, 94), "人物档案  /  CHARACTER DOSSIER", font(45, bold=True), GOLD, 3)
    draw.line((left, 181, left + 108, 181), fill=GOLD, width=4)

    draw.text((left - 8, 208), card["name"], font=font(150, bold=True), fill=PAPER)
    tracked_text(draw, (left + 4, 386), "WANG ZHONGSI" if card_id == "wang_zhongsi_general" else card_id.upper(), font(42, bold=True), MUTED, 5)

    draw.line((left, 584, right, 584), fill=(216, 184, 120, 130), width=2)

    # Identity and career sit above the introduction.
    info_y = 645
    columns = [
        ("身份", "唐代边将", 350),
        ("仕履", "河西 · 陇右等镇节度使", content_w - 350),
    ]
    x = left
    for label, value, width in columns:
        draw.text((x, info_y - 6), label, font=font(45, bold=True), fill=GOLD)
        draw_paragraph(draw, (x, info_y + 114), value, font(54, serif=True), PAPER, width - 50, 68)
        x += width

    draw.line((left, 850, right, 850), fill=(216, 184, 120, 130), width=2)
    draw.text((left, 904), "人物简介", font=font(48, bold=True), fill=GOLD)
    draw_paragraph(draw, (left, 1034), card.get("summary", ""), font(69, serif=True), PAPER, content_w - 210, 92)

    tracked_text(draw, (left, 1278), "STAGECRAFT  ·  人物档案", font(36, bold=True), MUTED, 3)

    output = ROOT / "preview" / f"{card_id}-16x9.png"
    img.convert("RGB").save(output, quality=95)
    print(f"✓ {output}")


if __name__ == "__main__":
    main()
