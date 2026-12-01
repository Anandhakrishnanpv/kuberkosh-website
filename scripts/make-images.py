"""Prepare website images from the company profile PDF pages and the existing Wix product photos.

    python scripts/make-images.py <folder with p01.jpg..p14.jpg> <folder with wix *.img>

Writes src/img/products/<slug>.webp (800 px) + <slug>-400.webp, src/img/brands/*.webp, src/img/site/*.
Product shots on the brochure's pale backgrounds are cut out onto white so the catalogue looks consistent.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PAGES, WIX = sys.argv[1], sys.argv[2]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "img")
for d in ("products", "brands", "site"):
    os.makedirs(os.path.join(ROOT, d), exist_ok=True)

page = lambda n: Image.open(os.path.join(PAGES, f"p{n:02d}.jpg")).convert("RGB")


def flood_from_edges(passable):
    """Pixels of `passable` connected to the crop's border (4-connected)."""
    h, w = passable.shape
    open_ = bytearray(passable.astype("uint8").tobytes())
    seen = bytearray(h * w)
    stack = [i for i in range(w)] + [(h - 1) * w + i for i in range(w)] + [y * w for y in range(h)] + [y * w + w - 1 for y in range(h)]
    while stack:
        i = stack.pop()
        if seen[i] or not open_[i]:
            continue
        seen[i] = 1
        x = i % w
        if i >= w:
            stack.append(i - w)
        if i < (h - 1) * w:
            stack.append(i + w)
        if x:
            stack.append(i - 1)
        if x < w - 1:
            stack.append(i + 1)
    return np.frombuffer(bytes(seen), "uint8").reshape(h, w).astype(bool)


def largest_parts(fg, min_ratio=0.03):
    """Drop specks: keep connected parts of at least min_ratio of the largest one."""
    h, w = fg.shape
    open_ = bytearray(fg.astype("uint8").tobytes())
    parts = []
    for start in range(h * w):
        if not open_[start]:
            continue
        open_[start] = 0
        stack, part = [start], []
        while stack:
            i = stack.pop()
            part.append(i)
            x = i % w
            for n, ok in ((i - w, i >= w), (i + w, i < (h - 1) * w), (i - 1, x > 0), (i + 1, x < w - 1)):
                if ok and open_[n]:
                    open_[n] = 0
                    stack.append(n)
        parts.append(part)
    if not parts:
        return fg
    keep = max(400, max(map(len, parts)) * min_ratio)
    out = np.zeros(h * w, bool)
    for part in parts:
        if len(part) >= keep:
            out[part] = True
    return out.reshape(h, w)


def shapes_mask(size, origin, shapes):
    """Boolean mask from shapes given in page coordinates: ("r", x0, y0, x1, y1), ("e", cx, cy, rx, ry), ("p", [(x, y), ...])."""
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    ox, oy = origin
    for sh in shapes:
        if sh[0] == "r":
            d.rectangle((sh[1] - ox, sh[2] - oy, sh[3] - ox, sh[4] - oy), fill=255)
        elif sh[0] == "e":
            d.ellipse((sh[1] - sh[3] - ox, sh[2] - sh[4] - oy, sh[1] + sh[3] - ox, sh[2] + sh[4] - oy), fill=255)
        else:
            d.polygon([(x - ox, y - oy) for x, y in sh[1]], fill=255)
    return np.asarray(m) > 127


def cutout(im, origin, protect=(), remove=(), sat=0.13, light=0.62):
    """Remove the pale brochure background: flood from the crop's edges through light, low-saturation pixels.
    `protect` marks pale metal / white product parts the flood would eat; `remove` marks neighbouring products."""
    a = np.asarray(im).astype(float) / 255
    mx, mn = a.max(2), a.min(2)
    s = (mx - mn) / np.maximum(mx, 1e-3)
    # pale = bright and washed out. Pale blues in the brochure backdrop have a little saturation, hence the slope.
    pale = (mx > light) & (s < sat + (mx - light) * 0.55)
    pale &= ~shapes_mask(im.size, origin, protect)
    fg = ~flood_from_edges(pale)
    m = Image.fromarray((fg * 255).astype("uint8")).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))
    fg = np.asarray(m) > 127
    fg &= ~shapes_mask(im.size, origin, remove)
    fg = largest_parts(fg)
    fg = ~flood_from_edges(~fg)  # fill enclosed holes
    mask = Image.fromarray((fg * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.1))
    white = Image.new("RGB", im.size, (255, 255, 255))
    white.paste(im, (0, 0), mask)
    box = mask.point(lambda v: 255 if v > 40 else 0).getbbox()
    return white.crop(box) if box else white


def square(im, size=800, pad=0.08, bg=(255, 255, 255)):
    w, h = im.size
    inner = int(size * (1 - pad * 2))
    k = inner / max(w, h)
    im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    out = Image.new("RGB", (size, size), bg)
    out.paste(im, ((size - im.width) // 2, (size - im.height) // 2))
    return out


def fill(im, size=800):
    """Centre-crop to a square, for photos that keep their own background (cables)."""
    w, h = im.size
    s = min(w, h)
    im = im.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2))
    return im.resize((size, size), Image.LANCZOS)


def save_product(slug, im):
    d = os.path.join(ROOT, "products")
    im.save(os.path.join(d, f"{slug}.webp"), "WEBP", quality=84, method=4)
    im.resize((400, 400), Image.LANCZOS).save(os.path.join(d, f"{slug}-400.webp"), "WEBP", quality=80, method=4)


# Brochure products: slug -> (page, crop box, protect shapes, remove shapes). Shapes are in page coordinates.
FUSE_L = [("r", 104, 800, 222, 985), ("r", 246, 868, 327, 1020), ("r", 350, 680, 510, 940), ("r", 523, 1025, 567, 1095)]
CUT = {
    "industrial-motor-gearbox": (3, (120, 575, 1100, 1140), [], []),
    "pneumatic-actuated-flanged-valve": (4, (165, 505, 580, 1095),
        [("e", 240, 955, 64, 128), ("e", 510, 955, 62, 128), ("r", 300, 840, 460, 1050), ("r", 312, 700, 458, 840)],
        [("r", 538, 650, 580, 800)]),
    "compact-actuated-valve": (4, (532, 655, 750, 1005),
        [("r", 612, 780, 698, 998), ("e", 685, 722, 58, 52)],
        [("r", 532, 800, 585, 1005), ("r", 702, 800, 750, 1005)]),
    "manual-flanged-valve": (4, (695, 600, 1085, 1110),
        [("e", 770, 950, 68, 128), ("e", 1000, 960, 70, 132), ("r", 830, 820, 960, 1050)],
        [("r", 695, 600, 752, 805)]),
    "analogue-pressure-gauge": (5, (95, 655, 485, 1205), [], []),
    "digital-pressure-gauge": (5, (492, 685, 802, 1205), [("e", 647, 845, 145, 148), ("r", 592, 995, 698, 1120), ("r", 606, 1120, 688, 1195)], [("r", 492, 1120, 600, 1205), ("r", 694, 1120, 802, 1205)]),
    "pressure-transmitter": (5, (858, 662, 1055, 1205), [("r", 872, 815, 1006, 1090), ("r", 899, 1090, 976, 1195)], []),
    "modular-switchgear-assembly": (6, (50, 530, 1095, 1115),
        [("p", [(62, 590), (150, 568), (270, 543), (708, 612), (708, 800), (566, 800), (566, 1072), (410, 1056), (270, 1028), (150, 1028), (62, 990)])], []),
    "cylindrical-industrial-fuses": (7, (88, 495, 585, 1170), FUSE_L, []),
    "rectangular-body-fuse": (7, (605, 530, 820, 1100), [("r", 618, 570, 806, 1030)], []),
    "bolt-mount-industrial-fuses": (7, (848, 640, 1095, 1115),
        [("r", 860, 825, 955, 1000), ("r", 868, 690, 945, 790), ("r", 872, 1000, 935, 1098), ("r", 993, 830, 1085, 985), ("r", 1005, 702, 1075, 775), ("r", 1005, 1015, 1075, 1098)], [("r", 950, 640, 1095, 698)]),
    "industrial-relays": (8, (55, 365, 500, 720),
        [("r", 305, 425, 445, 690), ("r", 345, 490, 490, 700), ("r", 230, 492, 340, 708)], []),
    "industrial-circuit-breaker": (8, (105, 805, 465, 1175), [], []),
    "industrial-transformer": (9, (145, 560, 1065, 1255), [], []),
}
only = sys.argv[3:]
for slug, (p, box, keep, drop) in CUT.items():
    if only and slug not in only:
        continue
    save_product(slug, square(cutout(page(p).crop(box), box[:2], keep, drop)))

# Cable range: crops of the brochure's cable photo. These keep their background.
CABLES = {
    "power-cables": (70, 650, 300, 880),
    "control-cables": (985, 730, 1140, 885),
    "instrumentation-cables": (920, 640, 1110, 830),
    "cat6-cables": (940, 590, 1130, 780),
    "gpio-cables": (1010, 770, 1120, 880),
    "ethernet-cables": (780, 650, 960, 830),
    "single-core-wires": (50, 680, 270, 890),
    "multi-core-cables": (470, 640, 760, 880),
    "shielded-cables": (240, 590, 480, 830),
}
for slug, box in CABLES.items():
    if only and slug not in only:
        continue
    save_product(slug, fill(page(10).crop(box)))

# Existing website photos
for slug in ("valves", "gauges", "gas-regulators", "hydro-testing-pump", "variable-frequency-drive-motor", "high-efficiency-gear-motor",
             "industrial-electric-motor", "automatic-transfer-switch", "low-voltage-circuit-breaker", "high-visibility-safety-vest",
             "molded-case-switchgear", "ear-protection-headphones", "industrial-safety-gloves"):
    if only and slug not in only:
        continue
    save_product(slug, Image.open(os.path.join(WIX, f"{slug}.img")).convert("RGB").resize((800, 800), Image.LANCZOS))

if only:
    sys.exit()

# Brand tiles, row by row from the brochure's logo page
BRANDS = [
    ("abb", (52, 522, 254, 617)), ("danfoss", (270, 522, 476, 617)), ("siemens", (493, 522, 699, 617)), ("parker", (715, 522, 922, 617)), ("motovario", (938, 522, 1139, 617)),
    ("crompton", (52, 637, 257, 727)), ("grundfos", (273, 637, 479, 727)), ("weg", (495, 637, 699, 727)), ("l-and-t", (715, 637, 921, 727)), ("emerson", (937, 637, 1139, 727)),
    ("wika", (52, 750, 257, 840)), ("schneider-electric", (273, 750, 481, 840)), ("honeywell", (496, 750, 699, 840)), ("festo", (716, 750, 921, 840)), ("smc", (937, 750, 1139, 840)),
    ("phoenix-contact", (52, 861, 257, 951)), ("bosch", (274, 861, 481, 951)), ("skf", (496, 861, 699, 951)), ("rexroth", (716, 861, 921, 951)), ("yaskawa", (937, 861, 1139, 951)),
]
p14 = page(14)
for name, box in BRANDS:
    x0, y0, x1, y1 = box
    # inset past the tile's rounded corners, then rebuild a clean white tile
    t = p14.crop((x0 + 6, y0 + 6, x1 - 6, y1 - 6)).point(lambda v: 255 if v > 226 else min(255, round(v * 255 / 226)))
    out = Image.new("RGB", (200, 90), (255, 255, 255))
    k = min(184 / t.width, 78 / t.height)
    t = t.resize((round(t.width * k), round(t.height * k)), Image.LANCZOS)
    out.paste(t, ((200 - t.width) // 2, (90 - t.height) // 2))
    out.save(os.path.join(ROOT, "brands", f"{name}.webp"), "WEBP", quality=88, method=4)

# Site photos
page(11).crop((0, 165, 1190, 680)).save(os.path.join(ROOT, "site", "hero.webp"), "WEBP", quality=82, method=4)
page(12).crop((0, 0, 1190, 410)).save(os.path.join(ROOT, "site", "about.webp"), "WEBP", quality=80, method=4)
page(11).crop((0, 165, 1190, 680)).resize((1200, 519), Image.LANCZOS).crop((0, 0, 1200, 519)).save(os.path.join(ROOT, "site", "og.jpg"), "JPEG", quality=82)

# Logo: from page 2 (largest clean version), page background keyed to white / transparent
lg = page(2).crop((360, 25, 830, 280))
a = np.asarray(lg).astype(float)
dark = 255 - a.min(2)
alpha = np.clip((dark - 28) / 90, 0, 1)
rgba = np.dstack([a, alpha * 255]).astype("uint8")
logo = Image.fromarray(rgba, "RGBA")
logo = logo.crop(logo.getbbox())
h = 120
logo2x = logo.resize((round(logo.width * h / logo.height), h), Image.LANCZOS)
logo2x.save(os.path.join(ROOT, "site", "logo.webp"), "WEBP", quality=90, method=4)
# Footer version: navy parts become white, gold stays
b = np.asarray(logo2x).astype(float)
navy = b[..., 2] >= b[..., 0]
b[navy, 0:3] = 255
Image.fromarray(b.astype("uint8"), "RGBA").save(os.path.join(ROOT, "site", "logo-light.webp"), "WEBP", quality=90, method=4)
# Favicon: the KS gear mark
mark = logo.crop((int(logo.width * 0.22), 0, int(logo.width * 0.78), int(logo.height * 0.49)))
canvas = Image.new("RGBA", (max(mark.size), max(mark.size)), (255, 255, 255, 255))
canvas.paste(mark, ((canvas.width - mark.width) // 2, (canvas.height - mark.height) // 2), mark)
canvas.resize((96, 96), Image.LANCZOS).convert("RGB").save(os.path.join(ROOT, "site", "favicon.png"))
print("done")
