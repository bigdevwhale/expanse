"""Sheets -> design/art: places as webp, the tool sheet with the magenta removed and every object centred in its cell."""
from pathlib import Path
import numpy as np
from PIL import Image
R = Path(__file__).resolve().parent.parent; S = R / "art/sheets"; O = R / "design/art"
for p in S.glob("*_*.png"):
    if (O / f"{p.stem}.webp").exists():
        continue
    Image.open(p).convert("RGB").save(O / f"{p.stem}.webp", quality=88, method=6)
def sheet(name, n, px):
    t = S / f"{name}.png"
    if not t.exists():
        return
    a = np.asarray(Image.open(t).convert("RGB")).astype(float)
    m = np.clip((np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) / 150, 0, 1)      # how magenta a pixel is
    al = np.clip(1.15 - m * 1.3, 0, 1); al[m > .8] = 0
    rgb = np.clip((a - (1 - al[..., None]) * np.array([255, 0, 255])) / np.maximum(al[..., None], .05), 0, 255)
    im = Image.fromarray(np.dstack([rgb, al * 255]).astype("uint8"), "RGBA"); w, h = im.width / n, im.height / n
    out = Image.new("RGBA", (px * n, px * n)); fit = int(px * (.9 if n == 4 else .98))
    for i in range(n * n):
        c, r = i % n, i // n; cell = im.crop((int(c * w), int(r * h), int((c + 1) * w), int((r + 1) * h)))
        b = cell.getchannel("A").point(lambda v: 255 if v > 60 else 0).getbbox(); cell = cell.crop(b); cell.thumbnail((fit, fit), Image.LANCZOS)
        out.alpha_composite(cell, (c * px + (px - cell.width) // 2, r * px + (px - cell.height) // 2))
    out.save(O / f"{name}.webp", quality=92)
    for k, col in (("dark", "#17211d"), ("light", "#f4f5ef")):
        bg = Image.new("RGBA", out.size, col); bg.alpha_composite(out); bg.convert("RGB").save(R / f"art/{name}_{k}.jpg")


sheet("tools", 4, 160)


t = S / "sketch.png"
if t.exists():  # graphite on white -> alpha, so the page tints it for light and dark paper
    g = np.asarray(Image.open(t).convert("L")).astype(float); al = np.clip((244 - g) / 150, 0, 1) * 255
    im = Image.fromarray(np.dstack([np.zeros((*al.shape, 3)), al]).astype("uint8"), "RGBA"); w, h = im.width // 2, im.height // 2; out = Image.new("RGBA", (800, 800))
    for i in range(4):
        c, r = i % 2, i // 2; cell = im.crop((c * w, r * h, c * w + w, r * h + h)); cell = cell.crop(cell.getchannel("A").point(lambda v: 255 if v > 70 else 0).getbbox()); cell.thumbnail((380, 380), Image.LANCZOS)
        out.alpha_composite(cell, (c * 400 + (400 - cell.width) // 2, r * 400 + (400 - cell.height) // 2))
    out.save(O / "sketch.png", optimize=True)


t = S / "keepsakes.png"
if t.exists():  # things for the room, each in its own file so the page can place them
    a = np.asarray(Image.open(t).convert("RGB")).astype(float); m = np.clip((np.minimum(a[..., 0], a[..., 2]) - a[..., 1]) / 150, 0, 1)
    al = np.clip(1.15 - m * 1.3, 0, 1); al[m > .8] = 0; rgb = np.clip((a - (1 - al[..., None]) * np.array([255, 0, 255])) / np.maximum(al[..., None], .05), 0, 255)
    im = Image.fromarray(np.dstack([rgb, al * 255]).astype("uint8"), "RGBA"); w, h = im.width / 3, im.height / 2
    for i, k in enumerate(("bench", "flower", "books", "mug", "fir")):
        c, r = i % 3, i // 3; cell = im.crop((int(c * w), int(r * h), int((c + 1) * w), int((r + 1) * h)))
        cell.crop(cell.getchannel("A").point(lambda v: 255 if v > 60 else 0).getbbox()).save(O / f"keep_{k}.webp", quality=90)
