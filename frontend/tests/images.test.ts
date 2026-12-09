import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { imageSize, optimizedSrc } from "../lib/optimized-images.ts";
import { lineLabel } from "../lib/catalog.ts";

const manifest = JSON.parse(readFileSync("lib/optimized-images.json", "utf8")) as Record<string, { base: string; widths: number[] }>;

test("every pre-generated WebP file listed in the manifest exists in public/", () => {
  for (const { base, widths } of Object.values(manifest)) {
    for (const width of widths) assert.ok(existsSync(`public${base}-${width}.webp`), `${base}-${width}.webp missing: run npm run optimize-images`);
  }
});

test("every image on the product page has optimized copies and a size", () => {
  const page = readFileSync("app/products/[slug]/page.tsx", "utf8");
  const sources = [...page.matchAll(/"(\/products\/[^"]+\.(?:png|jpe?g))"/g)].map((match) => match[1]);
  assert.ok(sources.length >= 6);
  for (const src of sources) assert.ok(imageSize(src).width > 0, src);
  assert.doesNotMatch(page, /<img\b/, "product page must use next/image");
});

test("loader picks the smallest copy that is wide enough", () => {
  assert.equal(optimizedSrc("/products/immunity-shield/main.png", 700), "/products/immunity-shield/main-800.webp");
  assert.equal(optimizedSrc("/products/immunity-shield/main.png", 3000), "/products/immunity-shield/main-992.webp");
  assert.equal(optimizedSrc("/logo.svg", 40), "/logo.svg");
});

test("cart and upsell thumbnails use the small WebP copies", () => {
  assert.deepEqual(lineLabel("immunity-shield").thumbs, ["/products/immunity-shield/main-320.webp"]);
  assert.deepEqual(lineLabel("mix-1-gummies-1-immunity").thumbs.every((src) => src.endsWith("-320.webp")), true);
});
