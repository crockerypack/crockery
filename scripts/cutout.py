"""Keys the flat hot-pink backgrounds out of assets-src/D*.jpg and writes layered webp files to web-src/img/.
Key method (unmix the background colour, then remove spill), plus:
pink-spill removal on fur/metal/water, D4 cut into its five pieces, D5 cut into five dogs, belly retouch on D2/D5,
distant sign blur on D3. Run: python scripts/cutout.py   (needs numpy, scipy, Pillow)."""
import json
import numpy as np
from pathlib import Path
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT, WORK = ROOT / "assets-src", ROOT / "web-src" / "img", ROOT / "work" / "s2"


def key(name, lo=.10, hi=.80):
    """Unmix hot pink (#FA0379 class); returns float RGBA arrays (0..255) without pink spill."""
    c = np.asarray(Image.open(SRC / f"{name}.jpg").convert("RGB")).astype(np.float32)
    bg = np.median(np.concatenate([c[:40].reshape(-1, 3), c[-40:].reshape(-1, 3)]), axis=0)
    m = lambda a: np.minimum(a[..., 0], a[..., 2]) - a[..., 1]
    k = m(c) / m(bg[None])[0]
    a = 1 - np.clip((k - lo) / (hi - lo), 0, 1)
    f = np.clip((c - (1 - a[..., None]) * bg) / np.maximum(a[..., None], .05), 0, 255)
    # spill: any pixel where red and blue both sit above green is pulled back to neutral (fur, metal, water)
    # spill along the background colour: pink adds R and B in the background's own ratio, so remove exactly that
    d = bg - bg[1]; d[1] = 0
    s = np.maximum(0, np.minimum((f[..., 0] - f[..., 1]) / d[0], (f[..., 2] - f[..., 1]) / d[2]))
    f -= s[..., None] * d[None, None]
    f = np.clip(f, 0, 255)
    # a soft pink rim survives on dark fur edges: desaturate half-transparent pixels toward their luma
    edge = ((a > .02) & (a < .9))[..., None]
    luma = (f @ np.array([.3, .55, .15], np.float32))[..., None]
    rimmed = np.where(f[..., :1] > f[..., 1:2] + 8, luma, f)
    f = np.where(edge, rimmed, f)
    a = np.where(a < .04, 0, a)
    return f, a


def rgba(f, a):
    return Image.fromarray(np.dstack([f, a * 255]).clip(0, 255).astype(np.uint8), "RGBA")


def save(im, name, width, q=82):
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(OUT / f"{name}.webp", quality=q, method=6)
    print(f"{name}.webp {im.size} {(OUT / f'{name}.webp').stat().st_size // 1024} KB")
    return im


def crop_alpha(im, pad=8):
    x0, y0, x1, y1 = im.getchannel("A").point(lambda v: 255 * (v > 20)).getbbox()
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad))), (x0, y0, x1, y1)


def smooth_belly(f, a, box, strength=1.0):
    """Paint a soft region with heavily blurred surrounding fur/armour so nothing anatomical reads."""
    x0, y0, x1, y1 = box
    sub = f[y0:y1, x0:x1]
    blur = np.stack([ndimage.gaussian_filter(sub[..., i], 14) for i in range(3)], -1)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    w = np.clip(1 - (((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2), 0, 1) ** .6 * strength
    dark = blur * .78  # plain matte dark fur tone
    f[y0:y1, x0:x1] = sub * (1 - w[..., None]) + dark * w[..., None]
    return f


def components(a, n, min_area):
    """Label n separate objects. Touching objects are split by eroding until n parts exist, then every pixel of the
    original mask joins its nearest eroded part (so nothing is lost at the cut)."""
    base = ndimage.binary_closing(a > .35, iterations=3)
    m = base
    for it in range(0, 60, 2):
        m = ndimage.binary_erosion(base, iterations=it) if it else base
        lab, k = ndimage.label(m)
        areas = ndimage.sum(np.ones_like(a), lab, range(1, k + 1))
        big = [i + 1 for i in range(k) if areas[i] > min_area / (1 + it / 4) ** 2]
        if len(big) >= n:
            break
    seeds = np.isin(lab, big)
    _, (iy, ix) = ndimage.distance_transform_edt(~seeds, return_indices=True)
    nearest = lab[iy, ix]
    # a separate object of the plain mask keeps its own label; only objects that hold two seeds are split
    orig, k0 = ndimage.label(base)
    full = np.zeros_like(lab)
    for o in range(1, k0 + 1):
        part = orig == o
        ids = [i for i in np.unique(lab[part & seeds]) if i in big]
        if not ids: continue
        full[part] = ids[0] if len(ids) == 1 else nearest[part]
    # soft edges and shadows outside the solid mask join the nearest labelled pixel
    _, (jy, jx) = ndimage.distance_transform_edt(full == 0, return_indices=True)
    full = np.where(a > .02, full[jy, jx], 0)
    return full, big


def do_d1():
    f, a = key("D1-mascot")
    im, box = crop_alpha(rgba(f, a))
    s = save(im, "dog-head", 1400)
    save(im, "dog-head-m", 760, 80)
    return {"dog-head": {"crop": box, "size": s.size}}


def do_d2():
    f, a = key("D2-mascot-full")
    WORK.mkdir(parents=True, exist_ok=True)
    meta = json.loads((ROOT / "scripts" / "belly.json").read_text()) if (ROOT / "scripts" / "belly.json").exists() else {}
    if "D2" in meta: f = smooth_belly(f, a, meta["D2"])
    im, box = crop_alpha(rgba(f, a))
    s = save(im, "dog-full", 1100)
    return {"dog-full": {"size": s.size}}


def do_d3():
    c = Image.open(SRC / "D3-city.jpg").convert("RGB")
    arr = np.asarray(c).astype(np.float32)
    # distant signs live in a band around the vanishing point; blur that band only
    H, W = arr.shape[:2]
    band = (int(W * .36), int(H * .28), int(W * .66), int(H * .62))
    x0, y0, x1, y1 = band
    sub = arr[y0:y1, x0:x1]
    bl = np.stack([ndimage.gaussian_filter(sub[..., i], 5) for i in range(3)], -1)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    w = np.clip(1 - (((xx - (x0 + x1) / 2) / ((x1 - x0) / 2)) ** 2 + ((yy - (y0 + y1) / 2) / ((y1 - y0) / 2)) ** 2), 0, 1) ** .5
    arr[y0:y1, x0:x1] = sub * (1 - w[..., None]) + bl * w[..., None]
    # grade toward wet asphalt: lift nothing, cool shadows a touch, keep yellow lime
    g = arr / 255
    g = g ** 1.08
    arr = (g * 255).clip(0, 255)
    im = Image.fromarray(arr.astype(np.uint8))
    save(im, "city", 2200, 72)
    save(im, "city-1280", 1280, 70)
    save(im.crop((int(W * .22), 0, int(W * .78), H)), "city-m", 820, 70)
    return {}


def do_d4():
    f, a = key("D4-bowl")
    lab, keep = components(a, 3, 20000)
    # the two back pieces touch the side pieces along their cracks: split them with hand-drawn crack polygons
    # (points in half-size preview pixels, see work/s2/lab-D4-bowl.jpg)
    from PIL import ImageDraw
    backs = ([(392, 130), (652, 118), (702, 350), (655, 452), (548, 425), (548, 343), (440, 338), (424, 250)],
             [(688, 118), (954, 130), (930, 250), (916, 336), (800, 342), (800, 425), (690, 452), (678, 350)])
    for poly in backs:
        m = Image.new("L", (a.shape[1], a.shape[0]), 0)
        ImageDraw.Draw(m).polygon([(x * 2, y * 2) for x, y in poly], fill=255)
        m = np.asarray(m) > 0
        new_id = lab.max() + 1
        lab = np.where(m & (lab > 0), new_id, lab); keep.append(new_id)
    full_im, fbox = crop_alpha(rgba(f, a), 0)
    pieces = []
    for idx, li in enumerate(sorted(keep, key=lambda i: ndimage.center_of_mass(lab == i)[1])):
        mask = lab == li
        aa = np.where(mask, a, 0)
        im = rgba(f, aa)
        cut, box = crop_alpha(im, 2)
        pieces.append({"box": [box[0] - fbox[0], box[1] - fbox[1], box[2] - fbox[0], box[3] - fbox[1]]})
        save(cut, f"bowl-{idx + 1}", int(cut.width * 900 / full_im.width) + 1)
    s = save(full_im, "bowl", 900)
    return {"bowl": {"size": full_im.size, "scale": 900 / full_im.width, "pieces": pieces}}


def do_d5():
    f, a = key("D5-pack")
    meta = json.loads((ROOT / "scripts" / "belly.json").read_text()) if (ROOT / "scripts" / "belly.json").exists() else {}
    for b in meta.get("D5", []): f = smooth_belly(f, a, b)
    lab, keep = components(a, 5, 40000)
    full_im, fbox = crop_alpha(rgba(f, a), 0)
    dogs = []
    for idx, li in enumerate(sorted(keep, key=lambda i: ndimage.center_of_mass(lab == i)[1])):
        mask = lab == li
        cut, box = crop_alpha(rgba(f, np.where(mask, a, 0)), 2)
        dogs.append({"box": [box[0] - fbox[0], box[1] - fbox[1], box[2] - fbox[0], box[3] - fbox[1]]})
        save(cut, f"pack-{idx + 1}", int(cut.width * 1600 / full_im.width) + 1)
    return {"pack": {"size": full_im.size, "scale": 1600 / full_im.width, "dogs": dogs}}


def do_d6():
    f, a = key("D6-thief")
    im, _ = crop_alpha(rgba(f, a))
    s = save(im, "rat", 760)
    return {"rat": {"size": s.size}}


def do_d7():
    f, a = key("D7-fetch", .06, .9)  # wider ramp keeps the water drops semi-transparent
    im, _ = crop_alpha(rgba(f, a))
    s = save(im, "fetch", 1100)
    save(im, "fetch-m", 640, 80)
    return {"fetch": {"size": s.size}}


if __name__ == "__main__":
    import sys
    OUT.mkdir(parents=True, exist_ok=True)
    WORK.mkdir(parents=True, exist_ok=True)
    only = sys.argv[1:]
    jobs = {"d1": do_d1, "d2": do_d2, "d3": do_d3, "d4": do_d4, "d5": do_d5, "d6": do_d6, "d7": do_d7}
    meta_f = OUT / "layout.json"
    meta = json.loads(meta_f.read_text()) if meta_f.exists() else {}
    for k, fn in jobs.items():
        if not only or k in only:
            meta.update(fn())
    meta_f.write_text(json.dumps(meta, indent=1))


def do_tags():
    """Small head crops of the five pack dogs for the hero's dog tags (112x128)."""
    for i in range(1, 6):
        im = Image.open(OUT / f"pack-{i}.webp").convert("RGBA")
        w = im.width
        a = np.asarray(im.getchannel("A")) > 40
        rows = np.where(a.any(1))[0]
        top = rows[0]
        # the head: the top part of the dog, as wide as the head row; keep the aspect 112:128
        h = int(w * .62 * 128 / 112)
        cols = np.where(a[top:top + h].any(0))[0]
        cx = (cols[0] + cols[-1]) // 2 if i not in (1,) else int(w * .32)
        side = int(w * .62)
        box = (max(0, cx - side // 2), top, min(w, cx + side // 2), top + h)
        t = im.crop(box).resize((112, 128), Image.LANCZOS)
        t.save(OUT / f"tag-{i}.webp", quality=82, method=6)
    print("tags ok")


if __name__ == "__main__" and "tags" in __import__("sys").argv:
    do_tags()
