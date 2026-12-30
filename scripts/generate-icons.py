"""Gera os ícones do Scanify: uma folha dentro dos cantos de enquadramento."""

from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1] / "public"
root.mkdir(exist_ok=True)
SS = 4  # superamostragem para bordas suaves


def icon(size: int, scale: float) -> Image.Image:
    n = size * SS
    top, bottom = (24, 160, 150), (4, 96, 98)
    column = Image.new("RGB", (1, n))
    for y in range(n):
        t = y / (n - 1)
        column.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    image = column.resize((n, n))
    draw = ImageDraw.Draw(image)

    def at(x: float, y: float) -> tuple[float, float]:
        return ((0.5 + (x - 50) / 100 * scale) * n, (0.5 + (y - 50) / 100 * scale) * n)

    unit = n * scale / 100
    width, r = 5.2 * unit, 2.6 * unit
    for sx in (-1, 1):
        for sy in (-1, 1):
            corner = (50 + sx * 30, 50 + sy * 32)
            for end in ((corner[0] - sx * 13, corner[1]), (corner[0], corner[1] - sy * 13)):
                draw.line((*at(*corner), *at(*end)), fill="white", width=round(width))
                for px, py in (at(*corner), at(*end)):
                    draw.ellipse((px - r, py - r, px + r, py + r), fill="white")
    draw.rounded_rectangle((*at(33, 27), *at(67, 73)), radius=4 * unit, fill="white")
    for x2, y in ((53, 37), (60, 47), (60, 55), (55, 63)):
        color = "#0b6f6c" if y == 37 else "#9fcfca"
        draw.rounded_rectangle((*at(40, y - 1.7), *at(x2, y + 1.7)), radius=1.7 * unit, fill=color)
    return image.resize((size, size), Image.LANCZOS)


icon(192, 1).save(root / "icon-192.png")
icon(512, 1).save(root / "icon-512.png")
icon(180, 0.95).save(root / "apple-touch-icon.png")
icon(512, 0.78).save(root / "icon-maskable-512.png")
