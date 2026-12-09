// Pre-generates mobile-friendly WebP copies of the product-page images, in several widths.
// Run by hand after replacing a photo: `npm run optimize-images`. Output is committed, so the
// server needs no image library at runtime. Originals stay in public/ and are not used by the
// product page any more.
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const SOURCES = [
  "/products/immunity-shield/main.png",
  "/products/immunity-shield/lifestyle.jpg",
  "/products/immunity-shield/ingredients.jpg",
  "/products/vitality-gummies/main.jpg",
  "/products/vitality-gummies/lifestyle.png",
  "/products/vitality-gummies/ingredients.png",
];
const WIDTHS = [320, 480, 640, 800, 1000];
const QUALITY = 78;

const manifest = {};
for (const src of SOURCES) {
  const input = `public${src}`;
  const { width, height } = await sharp(input).metadata();
  const base = src.replace(/\.(png|jpe?g)$/i, "");
  const widths = [...new Set(WIDTHS.map((w) => Math.min(w, width)))];
  for (const w of widths) {
    const out = `public${base}-${w}.webp`;
    mkdirSync(out.slice(0, out.lastIndexOf("/")), { recursive: true });
    await sharp(input).resize({ width: w }).webp({ quality: QUALITY, effort: 6 }).toFile(out);
    console.log(`${(statSync(out).size / 1024).toFixed(0).padStart(5)} KB  ${out}`);
  }
  manifest[src] = { width, height, base, widths };
}
writeFileSync("lib/optimized-images.json", JSON.stringify(manifest, null, 2) + "\n");
