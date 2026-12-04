import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { boxesLabel, DEFAULT_PACK_SIZE, formatMad, formatPerUnit, perUnitPrice, savingsVsSingles, tierTotal } from "../lib/pricing.ts";
import { products } from "../lib/catalog.ts";

const EXPECTED: Record<string, number[]> = {
  "vitality-gummies": [280, 499, 690, 970, 1189, 1380],
  "immunity-shield": [240, 440, 620, 860, 1060, 1240],
  "endurance-power": [350, 640, 690, 1040, 1330, 1380],
};

test("tier totals match the approved price table for quantities 1-6", () => {
  for (const product of products) {
    const actual = [1, 2, 3, 4, 5, 6].map((quantity) => tierTotal(product.tiers, quantity));
    assert.deepEqual(actual, EXPECTED[product.sku], product.sku);
  }
});

test("single-unit tier equals the catalog unit price", () => {
  for (const product of products) assert.equal(product.tiers[0], product.unitPrice);
});

test("savings are measured against buying single units", () => {
  const endurance = products.find((product) => product.sku === "endurance-power")!;
  assert.equal(savingsVsSingles(endurance.unitPrice, endurance.tiers, 3), 360);
  assert.equal(savingsVsSingles(endurance.unitPrice, endurance.tiers, 1), 0);
});

test("invalid quantities are rejected", () => {
  assert.throws(() => tierTotal(products[0].tiers, 0));
  assert.throws(() => tierTotal(products[0].tiers, 1.5));
});

test("formatMad groups thousands", () => {
  assert.equal(formatMad(1380), "1 380 درهم");
  assert.equal(formatMad(280), "280 درهم");
});

test("the 2-box pack is pre-selected", () => {
  assert.equal(DEFAULT_PACK_SIZE, 2);
});

test("packs are labelled in boxes, never pieces", () => {
  assert.equal(boxesLabel(1), "علبة وحدة");
  assert.equal(boxesLabel(2), "2 علب");
  assert.equal(boxesLabel(3), "3 علب");
  for (const file of ["components/purchase.tsx", "app/products/[slug]/page.tsx", "app/page.tsx", "app/collections/all/page.tsx"]) {
    assert.ok(!/قطع|قطعة|قطعتين/.test(readFileSync(file, "utf8")), `${file} still says pieces`);
  }
});

test("product page bottom bar: 1/2/3 selector, bold box count + total, button with total, badges", () => {
  const ui = readFileSync("components/purchase.tsx", "utf8");
  assert.match(ui, /className="sticky-packs" role="radiogroup"/);
  assert.match(ui, /boxesLabel\(quantity\)\} · \{formatMad\(total\)\}/);
  assert.match(ui, /اطلب الآن · \{formatMad\(total\)\}/);
  assert.match(ui, /2: "اختيار متوازن", 3: "وفر أكثر"/);
});

test("the bar total for each pack is the exact config price (same number the API charges)", () => {
  const expected: Record<string, number[]> = { "vitality-gummies": [280, 499, 690], "immunity-shield": [240, 440, 620] };
  for (const [sku, prices] of Object.entries(expected)) {
    const product = products.find((item) => item.sku === sku)!;
    assert.deepEqual([1, 2, 3].map((count) => tierTotal(product.tiers, count)), prices, sku);
  }
});

test("per-box price for each pack (totals unchanged)", () => {
  assert.deepEqual(perUnitPrice(690, 3), { value: 230, exact: true });
  assert.deepEqual(perUnitPrice(620, 3), { value: 207, exact: false });
  assert.deepEqual(perUnitPrice(499, 2), { value: 250, exact: false });
  assert.equal(formatPerUnit(690, 3), "230 درهم للعلبة");
  assert.equal(formatPerUnit(620, 3), "~207 درهم للعلبة");
  assert.equal(formatPerUnit(280, 1), "280 درهم للعلبة");
});
