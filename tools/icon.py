"""art/sheets/appicon.png -> launcher pictures. The painting is set back so that a round mask does not cut the lantern."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
R = Path(__file__).resolve().parent.parent
src = Image.open(R / "art/sheets/appicon.png").convert("RGB"); n = 1080; k = int(n * .74); a = (n - k) // 2
small = src.resize((k, k), Image.LANCZOS); wide = Image.fromarray(np.pad(np.asarray(small), ((a, n - k - a), (a, n - k - a), (0, 0)), mode="reflect")).filter(ImageFilter.GaussianBlur(14))
# the paper and the lantern must not repeat in the margin: only its own dark colour goes there
edge = Image.new("RGB", (n, n), tuple(int(v) for v in np.median(np.asarray(small)[:, :12].reshape(-1, 3), axis=0))); wide = Image.blend(wide, edge, .85)
mask = Image.new("L", (n, n), 0); mask.paste(255, (a + 22, a + 22, a + k - 22, a + k - 22)); wide.paste(Image.composite(Image.fromarray(np.pad(np.asarray(small), ((a, n - k - a), (a, n - k - a), (0, 0)), mode="edge")), wide, mask.filter(ImageFilter.GaussianBlur(12))))
for d, px in dict(mdpi=108, hdpi=162, xhdpi=216, xxhdpi=324, xxxhdpi=432).items():
    f = R / f"android/app/src/main/res/mipmap-{d}/ic_picture.webp"; f.parent.mkdir(exist_ok=True); wide.resize((px, px), Image.LANCZOS).save(f, quality=92)
