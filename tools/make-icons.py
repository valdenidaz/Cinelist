"""Generate the CineList PNG/ICO icons (film reel) from the same drawing
as icons/icon.svg. Run by .github/workflows/icons.yml because the icons
are binary files; locally: python3 tools/make-icons.py"""
import math
import os

from PIL import Image, ImageDraw

CREAM = (242, 238, 230)
DARK = (20, 18, 31)
GOLD = (232, 185, 74)
S = 1024

img = Image.new("RGB", (S, S), CREAM)
d = ImageDraw.Draw(img)
d.ellipse([512 - 330, 512 - 330, 512 + 330, 512 + 330], fill=DARK)
for i in range(5):
    a = -math.pi / 2 + i * 2 * math.pi / 5
    cx, cy = 512 + 196 * math.cos(a), 512 + 196 * math.sin(a)
    d.ellipse([cx - 92, cy - 92, cx + 92, cy + 92], fill=CREAM)
d.ellipse([512 - 74, 512 - 74, 512 + 74, 512 + 74], fill=GOLD)

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
os.makedirs(out, exist_ok=True)
for size, name in [(512, "icon-512.png"), (192, "icon-192.png"),
                   (180, "apple-touch-icon.png"), (32, "favicon-32.png")]:
    img.resize((size, size), Image.LANCZOS).save(os.path.join(out, name))
img.save(os.path.join(out, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
print("icons generated")
