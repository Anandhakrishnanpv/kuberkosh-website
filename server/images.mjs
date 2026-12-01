// Image processing (sharp): turns any uploaded photo into sharp, light WebP files in three sizes.
// Product images are square: 1600 px for HD / zoom, 800 px for normal screens, 400 px for cards and phones.
import sharp from "sharp";
import { writeFile } from "node:fs/promises";
import path from "node:path";

export const PRODUCT_SIZES = [[1600, ""], [800, "-800"], [400, "-400"]];

// fit "contain": the whole product on a white square (best for product shots).
// fit "cover": fill the square, cropping the least interesting edges (best for photos of scenes).
export async function writeProductSet(input, dir, base, { fit = "contain" } = {}) {
  const src = sharp(input, { failOn: "error" }).rotate(); // apply camera orientation
  const meta = await src.metadata();
  if (!meta.width || !meta.height) throw new Error("Not a readable image.");
  for (const [px, suffix] of PRODUCT_SIZES) {
    const buf = await src.clone()
      .flatten({ background: "#ffffff" })
      .resize(px, px, fit === "cover"
        ? { fit: "cover", position: sharp.strategy.attention, withoutEnlargement: false }
        : { fit: "contain", background: "#ffffff", withoutEnlargement: false })
      .sharpen({ sigma: px >= 800 ? 0.6 : 0.4 })
      .webp({ quality: px >= 1600 ? 84 : 80, effort: 5 })
      .toBuffer();
    await writeFile(path.join(dir, `${base}${suffix}.webp`), buf);
  }
  return { width: meta.width, height: meta.height };
}

// Wide banner (hero, about): several widths, cropped to the given aspect ratio.
export async function writeBannerSet(input, dir, base, widths, ratio) {
  const src = sharp(input, { failOn: "error" }).rotate();
  for (const w of widths) {
    const buf = await src.clone().resize(w, Math.round(w / ratio), { fit: "cover", position: sharp.strategy.attention })
      .webp({ quality: 80, effort: 5 }).toBuffer();
    await writeFile(path.join(dir, `${base}${w === widths[0] ? "" : `-${w}`}.webp`), buf);
  }
}
