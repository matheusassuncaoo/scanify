"""Generate the simple Scanify PWA icons from vector-like shapes."""

from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1] / "public"
root.mkdir(exist_ok=True)

for size in (192, 512):
    image = Image.new("RGB", (size, size), "#087d78")
    draw = ImageDraw.Draw(image)
    s = size / 100
    stroke = round(5 * s)
    white = "#ffffff"
    for x1, y1, x2, y2 in ((22, 23, 42, 23), (22, 23, 22, 43),
                           (58, 23, 78, 23), (78, 23, 78, 43),
                           (22, 57, 22, 77), (22, 77, 42, 77),
                           (78, 57, 78, 77), (58, 77, 78, 77)):
        draw.line((x1*s, y1*s, x2*s, y2*s), fill=white, width=stroke, joint="curve")
    draw.rounded_rectangle((32*s, 47*s, 68*s, 53*s), radius=3*s, fill=white)
    image.save(root / f"icon-{size}.png")
