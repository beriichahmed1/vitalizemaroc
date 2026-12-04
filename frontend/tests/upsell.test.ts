import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { products } from "../lib/catalog.ts";
import { discountPercent } from "../lib/pricing.ts";
import { STORE_CONFIG } from "../lib/store-config.generated.ts";

const upsells = STORE_CONFIG.upsells as Record<string, { offer_sku: string; price_mad: number }>;
const unitPrice = (sku: string) => products.find((product) => product.sku === sku)!.unitPrice;

test("popup prices: Gummies buyers get Immunity at 119, Immunity buyers get Gummies at 140", () => {
  assert.deepEqual(upsells["vitality-gummies"], { offer_sku: "immunity-shield", price_mad: 119 });
  assert.deepEqual(upsells["immunity-shield"], { offer_sku: "vitality-gummies", price_mad: 140 });
  assert.equal(upsells["endurance-power"], undefined);
  assert.equal(STORE_CONFIG.upsell_window_seconds, 180);
});

test("crossed-out price is the real standing price and the badge is -50%", () => {
  assert.equal(unitPrice("immunity-shield"), 240);
  assert.equal(unitPrice("vitality-gummies"), 280);
  assert.equal(discountPercent(240, 119), 50);
  assert.equal(discountPercent(280, 140), 50);
  assert.equal(discountPercent(240, 240), 0);
});

test("popup prices never reach the product pages (product prices unchanged)", () => {
  for (const product of products) {
    assert.ok(!product.tiers.includes(119) && !product.tiers.includes(140), product.sku);
  }
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

test("no countdown or scarcity wording anywhere in the store", () => {
  const banned = [/عرض محدود/, /محدود/, /آخر فرصة/, /باقي\s*\S*\s*ثانية/, /role="timer"/, /countdown/i, /secondsLeft/];
  for (const file of ["app", "components", "lib"].flatMap(sourceFiles)) {
    const text = readFileSync(file, "utf8");
    for (const pattern of banned) assert.ok(!pattern.test(text), `${file} matches ${pattern}`);
  }
});

test("popup has the two agreed buttons", () => {
  const ui = readFileSync("components/cart-ui.tsx", "utf8");
  assert.match(ui, /زيد علبة — \{formatMad\(price\)\}/);
  assert.match(ui, />\s*لا، شكرا\s*</);
});
