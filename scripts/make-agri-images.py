"""Cut product photos for the Agriculture and Borewell ranges out of the two brochures in source/brochures.

    python scripts/make-agri-images.py

Writes src/img/products/<slug>.webp (800 px) and <slug>-400.webp. Crop boxes are (left, top, right, bottom)
in brochure pixels. "pad" places the crop on a white square (product shots); "fill" crops a square (photos).
The brochures are about 1000 px wide, so these images are softer than the industrial ones; replace them with
real product photos when available (same file names).
"""
import os

from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "source", "brochures")
OUT = os.path.join(ROOT, "src", "img", "products")

AGRI = {
    # Sprayers & watering
    "knapsack-sprayers": ((12, 372, 195, 512), "pad"),
    "power-sprayers": ((192, 382, 278, 515), "pad"),
    "hand-pressure-sprayers": ((270, 390, 338, 515), "pad"),
    "sprayer-spare-parts": ((224, 635, 330, 730), "fill"),
    "watering-cans": ((10, 1132, 212, 1222), "pad"),
    # Drip irrigation
    "drip-lateral-pipes": ((352, 655, 435, 731), "pad"),
    "drippers-emitters": ((440, 662, 512, 731), "pad"),
    "drip-filters": ((518, 652, 574, 731), "pad"),
    "drip-valves-fittings": ((576, 658, 672, 731), "pad"),
    "drip-irrigation-kits": ((350, 366, 560, 534), "fill"),
    # Sprinklers
    "impact-sprinklers": ((688, 648, 764, 729), "pad"),
    "rotary-sprinklers": ((766, 644, 844, 729), "pad"),
    "mini-sprinklers": ((860, 648, 918, 729), "pad"),
    "sprinkler-stands": ((922, 643, 1008, 729), "pad"),
    "sprinkler-systems": ((686, 362, 1020, 505), "fill"),
    # Mulch films
    "black-mulch-film": ((196, 828, 340, 956), "pad"),
    "silver-black-mulch-film": ((14, 832, 194, 958), "fill"),
    # Pipes & fittings
    "hdpe-pipes": ((352, 833, 462, 928), "pad"),
    "compression-fittings": ((560, 843, 674, 936), "pad"),
    "elbow-tee-couplers": ((456, 860, 562, 932), "pad"),
    # Sensors & monitoring
    "soil-moisture-sensors": ((694, 833, 736, 936), "pad"),
    "temperature-humidity-sensors": ((738, 835, 794, 936), "pad"),
    "weather-monitoring-systems": ((796, 846, 854, 932), "pad"),
    "iot-monitoring-solutions": ((852, 833, 924, 932), "pad"),
    "ph-ec-meters": ((922, 846, 1010, 936), "pad"),
    # Pumps & motors
    "centrifugal-pumps": ((350, 1106, 432, 1182), "pad"),
    "agriculture-motors": ((433, 1116, 518, 1182), "pad"),
    "agriculture-submersible-pumps": ((522, 1104, 571, 1184), "pad"),
    "monoblock-pumps": ((580, 1112, 672, 1184), "pad"),
    # Pest control
    "electric-insect-killers": ((690, 1114, 802, 1192), "pad"),
    "uv-light-traps": ((810, 1114, 917, 1192), "pad"),
    "pest-control-sprayers": ((926, 1104, 1010, 1194), "pad"),
}

BOREWELL = {
    "borewell-submersible-pumps": ((552, 355, 798, 950), "pad"),
    "submersible-pump-motors": ((700, 445, 792, 950), "pad"),
    "submersible-cables": ((428, 850, 716, 1050), "pad"),
    "borewell-pipes": ((572, 912, 1024, 1172), "pad"),
    "borewell-camera": ((436, 1072, 758, 1302), "pad"),
    "borewell-water-level-sensors": ((762, 1150, 892, 1258), "pad"),
    "borewell-drilling-equipment": ((788, 398, 1024, 945), "pad"),
}
# PVC pipes for agriculture: the blue pipes from the borewell sheet
BOREWELL["pvc-pipes"] = ((576, 642 + 270, 790, 830 + 270), "pad")


def square(im, mode, size=800):
    w, h = im.size
    if mode == "fill":
        s = min(w, h)
        im = im.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2))
        return im.resize((size, size), Image.LANCZOS)
    inner = int(size * 0.86)
    k = inner / max(w, h)
    im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    out = Image.new("RGB", (size, size), (255, 255, 255))
    out.paste(im, ((size - im.width) // 2, (size - im.height) // 2))
    return out


def save(slug, im):
    im = im.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
    im.save(os.path.join(OUT, f"{slug}.webp"), "WEBP", quality=86, method=4)
    im.resize((400, 400), Image.LANCZOS).save(os.path.join(OUT, f"{slug}-400.webp"), "WEBP", quality=82, method=4)


for sheet, items in (("agriculture.jpg", AGRI), ("borewell.jpg", BOREWELL)):
    page = Image.open(os.path.join(SRC, sheet)).convert("RGB")
    for slug, (box, mode) in items.items():
        save(slug, square(page.crop(box), mode))
print(len(AGRI) + len(BOREWELL), "images written")
