// Bulk HD images: converts a folder of photos into the site's WebP sizes.
//
//   npm run images -- <folder>            whole product on white (product shots)
//   npm run images -- <folder> --cover    fill the square, cropping edges (scene photos)
//
// Name each photo after what it replaces:
//   <product-slug>.jpg   e.g. borewell-camera.jpg  -> src/img/products/borewell-camera(-1600|-400).webp
//   hero.jpg / about.jpg                           -> src/img/site/hero(-1920|-2560).webp, about(...)
// Product slugs are the last part of the product's web address (/products/<slug>.html).
// Restart the server afterwards. Images uploaded in the admin panel do not need this script.
import { readdir, readFile, copyFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { writeProductSet, writeBannerSet } from "../server/images.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const PRODUCTS = path.join(ROOT, "src/img/products");
const SITE = path.join(ROOT, "src/img/site");
const BACKUP = path.join(ROOT, "source/replaced-images");
const BANNERS = { hero: 1190 / 515, about: 1190 / 410 };

const dir = process.argv[2];
const fit = process.argv.includes("--cover") ? "cover" : "contain";
if (!dir || !existsSync(dir)) { console.error("Usage: npm run images -- <folder with photos> [--cover]"); process.exit(1); }

await mkdir(BACKUP, { recursive: true });
let done = 0;
for (const f of (await readdir(dir)).sort()) {
  const m = f.match(/^(.+)\.(jpe?g|png|webp)$/i);
  if (!m) continue;
  const name = m[1].toLowerCase();
  const input = await readFile(path.join(dir, f));
  try {
    if (BANNERS[name]) {
      const old = path.join(SITE, `${name}.webp`);
      if (existsSync(old) && !existsSync(path.join(BACKUP, `${name}.webp`))) await copyFile(old, path.join(BACKUP, `${name}.webp`));
      await writeBannerSet(input, SITE, name, [1190, 1920, 2560], BANNERS[name]);
      console.log(`site     ${name}`);
    } else {
      const old = path.join(PRODUCTS, `${name}.webp`);
      if (!existsSync(old)) { console.warn(`skipped  ${f}: no product image called ${name}.webp (check the slug)`); continue; }
      if (!existsSync(path.join(BACKUP, `${name}.webp`))) await copyFile(old, path.join(BACKUP, `${name}.webp`));
      // writeProductSet writes <base>.webp (1600), <base>-800 and <base>-400; the site expects <slug>.webp = 800 px
      const tmp = `${name}-1600`;
      await writeProductSet(input, PRODUCTS, tmp, { fit });
      await rename(path.join(PRODUCTS, `${tmp}-800.webp`), path.join(PRODUCTS, `${name}.webp`));
      await rename(path.join(PRODUCTS, `${tmp}-400.webp`), path.join(PRODUCTS, `${name}-400.webp`));
      console.log(`product  ${name}`);
    }
    done++;
  } catch (e) { console.warn(`failed   ${f}: ${e.message}`); }
}
console.log(`\n${done} image(s) converted. Originals kept in source/replaced-images. Restart the server to use them.`);
