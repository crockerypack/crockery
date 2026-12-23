"""Token image 1024x1024 from D1: the mascot on lime-yellow, a smooth black outline like the flat mark, pixel eyes on
the visor, body bleeding off the sides and bottom. Run: python scripts/token_image.py -> logos/token-1024.png (+ 256, 32)."""
import numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
LIME, INK = np.array([220, 235, 30], np.float32), np.array([8, 9, 11], np.float32)
S, SS = 1024, 2                       # output size, supersampling
WIDTH, TOP, RING = 1250, 86, 20       # drawn mascot width, space above the ears, outline width (output px)
VISOR = (388, 402, 958, 535)          # visor glass in dog-head.webp
head = Image.open(ROOT / "web-src" / "img" / "dog-head.webp").convert("RGBA")
k = WIDTH * SS / head.width
im = head.resize((WIDTH * SS, round(head.height * k)), Image.LANCZOS)
ox = (S * SS - im.width) // 2
rows = np.where(np.asarray(im.getchannel("A")).max(axis=1) > 128)[0]
oy = TOP * SS - int(rows[0])
layer = Image.new("RGBA", (S * SS, S * SS + 80 * SS), (0, 0, 0, 0))
layer.paste(im, (ox, oy))
d = ImageDraw.Draw(layer)
x0, y0, x1, y1 = ox + VISOR[0] * k, oy + VISOR[1] * k, ox + VISOR[2] * k, oy + VISOR[3] * k
cell = (x1 - x0) / 27
for ex in (5, 17):
    for gy in range(3):
        for gx in range(5):
            x, y = x0 + (ex + gx) * cell, y0 + (y1 - y0) * .43 - 1.5 * cell + gy * cell
            d.rectangle([x + 2, y + 2, x + cell - 2, y + cell - 2], fill=(8, 24, 30, 255))
a = np.asarray(layer).astype(np.float32)
rgb, alpha = np.clip((a[..., :3] - 10) * 1.2 + 16, 0, 255), a[..., 3:] / 255
shape = ndimage.gaussian_filter((alpha[..., 0] > .5).astype(np.float32), 7 * SS) > .42   # drop single hairs
shape |= alpha[..., 0] > .5
dist = ndimage.gaussian_filter(ndimage.distance_transform_edt(~shape), 4 * SS)
ring = np.clip(RING * SS - dist + .5, 0, 1)[..., None]
out = LIME * (1 - ring) + INK * ring
out = out * (1 - alpha) + rgb * alpha
img = Image.fromarray(out[: S * SS].astype(np.uint8), "RGB").resize((S, S), Image.LANCZOS)
for size in (1024, 256, 32):
    img.resize((size, size), Image.LANCZOS).save(ROOT / "logos" / f"token-{size}.png")
print("token images written")
