#!/usr/bin/env python3
"""Generates a high-resolution 1024x1024 macOS squircle icon and browser favicon for CNC Slice."""
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFilter

SIZE = 1024


def draw_squircle_mask(size: int, margin: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle(
        [margin, margin, size - margin, size - margin],
        radius=radius,
        fill=255,
    )
    return mask


def generate_icon(out_png: str, favicon_png: str | None = None) -> None:
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    # Subtle outer drop shadow
    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle([92, 112, SIZE - 92, SIZE - 72], radius=210, fill=(0, 0, 0, 140))
    shadow = shadow.filter(ImageFilter.GaussianBlur(30))
    img = Image.alpha_composite(img, shadow)

    # Dark architectural metallic gradient body
    body = Image.new("RGBA", (SIZE, SIZE), (12, 15, 22, 255))
    bd = ImageDraw.Draw(body)
    for y in range(SIZE):
        t = y / (SIZE - 1)
        r = int(26 - 14 * t)
        g = int(32 - 17 * t)
        b = int(46 - 22 * t)
        bd.line([(0, y), (SIZE, y)], fill=(r, g, b, 255))

    # Ambient sky + emerald radial glows inside icon
    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([90, 60, 620, 590], fill=(14, 165, 233, 95))
    gd.ellipse([420, 420, 960, 960], fill=(16, 185, 129, 90))
    gd.ellipse([260, 620, 760, 980], fill=(245, 158, 11, 55))
    glow = glow.filter(ImageFilter.GaussianBlur(110))
    body = Image.alpha_composite(body, glow)

    # Subtle precision grid lines
    grid = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    grd = ImageDraw.Draw(grid)
    step = 64
    for pos in range(128, SIZE - 96, step):
        grd.line([(pos, 100), (pos, SIZE - 100)], fill=(148, 163, 184, 22), width=2)
        grd.line([(100, pos), (SIZE - 100, pos)], fill=(148, 163, 184, 22), width=2)
    body = Image.alpha_composite(body, grid)

    # Machined pocket + glowing concentric CNC toolpath lines
    paths_glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    pgd = ImageDraw.Draw(paths_glow)
    # Outer milled plate contour
    pgd.rounded_rectangle([206, 290, 818, 796], radius=92, outline=(56, 189, 248, 180), width=22)
    # Inner pocket toolpath rings
    pgd.rounded_rectangle([264, 348, 760, 738], radius=64, outline=(52, 211, 153, 190), width=16)
    pgd.rounded_rectangle([322, 406, 702, 680], radius=44, outline=(34, 211, 238, 160), width=12)
    paths_glow = paths_glow.filter(ImageFilter.GaussianBlur(16))
    body = Image.alpha_composite(body, paths_glow)

    # Crisp sharp toolpath vectors on top
    vec = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vec)
    vd.rounded_rectangle([206, 290, 818, 796], radius=92, outline=(125, 211, 252, 255), width=14)
    vd.rounded_rectangle([264, 348, 760, 738], radius=64, outline=(52, 211, 153, 255), width=10)
    vd.rounded_rectangle([322, 406, 702, 680], radius=44, outline=(56, 189, 248, 220), width=7)

    # Corner bolt holes (Mobula aluminum plate motif!)
    for bx, by in [(274, 358), (750, 358), (274, 728), (750, 728)]:
        vd.ellipse([bx - 22, by - 22, bx + 22, by + 22], fill=(15, 23, 42, 240), outline=(251, 191, 36, 235), width=6)

    # Central bearing bore highlight
    cx, cy = 512, 543
    vd.ellipse([cx - 82, cy - 82, cx + 82, cy + 82], fill=(15, 23, 42, 210), outline=(56, 189, 248, 240), width=10)
    vd.ellipse([cx - 42, cy - 42, cx + 42, cy + 42], outline=(251, 191, 36, 220), width=6)

    # Stylized 3D Carbide Endmill descending cleanly into center!
    # Collet nut
    vd.rounded_rectangle([442, 118, 582, 242], radius=24, fill=(51, 65, 85, 255), outline=(148, 163, 184, 255), width=8)
    vd.line([(468, 132), (468, 228)], fill=(100, 116, 139, 220), width=8)
    vd.line([(556, 132), (556, 228)], fill=(100, 116, 139, 220), width=8)
    # Carbide shank + spiral flutes
    vd.rounded_rectangle([466, 238, 558, 512], radius=16, fill=(226, 232, 240, 255), outline=(248, 250, 252, 255), width=6)
    # Helical flute grooves
    for fy in [290, 365, 440]:
        vd.line([(468, fy + 26), (556, fy - 24)], fill=(30, 41, 59, 230), width=18)
        vd.line([(472, fy + 20), (552, fy - 26)], fill=(56, 189, 248, 180), width=5)
    # Bright cutting tip + glowing spark ring
    vd.rounded_rectangle([466, 492, 558, 534], radius=10, fill=(251, 191, 36, 255), outline=(254, 243, 199, 255), width=5)

    body = Image.alpha_composite(body, vec)

    # Bright cutting spark flare right at the bit tip
    spark = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    spd = ImageDraw.Draw(spark)
    spd.ellipse([cx - 48, 505, cx + 48, 575], fill=(251, 191, 36, 170))
    spark = spark.filter(ImageFilter.GaussianBlur(18))
    body = Image.alpha_composite(body, spark)

    # Mask into clean macOS squircle
    mask = draw_squircle_mask(SIZE, margin=86, radius=208)
    squircle = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    squircle.paste(body, (0, 0), mask)

    # Crisp glass specular rim border
    rim = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    rd.rounded_rectangle([88, 88, SIZE - 88, SIZE - 88], radius=206, outline=(148, 163, 184, 105), width=6)
    squircle = Image.alpha_composite(squircle, rim)

    img = Image.alpha_composite(img, squircle)

    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    img.save(out_png, "PNG")

    if favicon_png:
        os.makedirs(os.path.dirname(os.path.abspath(favicon_png)), exist_ok=True)
        fav = img.resize((128, 128), Image.Resampling.LANCZOS)
        fav.save(favicon_png, "PNG")


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "public/icon-1024.png"
    fav = sys.argv[2] if len(sys.argv) > 2 else "public/favicon.png"
    generate_icon(out, fav)
    print(f"Generated {out} and {fav}")
