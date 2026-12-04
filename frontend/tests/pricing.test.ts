import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PACK_SIZE, formatMad, formatPerUnit, perUnitPrice, savingsVsSingles, tierTotal } from "../lib/pricing.ts";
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

test("the 3-pack is pre-selected", () => {
  assert.equal(DEFAULT_PACK_SIZE, 3);
});

test("per-box price for each pack (totals unchanged)", () => {
  assert.deepEqual(perUnitPrice(690, 3), { value: 230, exact: true });
  assert.deepEqual(perUnitPrice(620, 3), { value: 207, exact: false });
  assert.deepEqual(perUnitPrice(499, 2), { value: 250, exact: false });
  assert.equal(formatPerUnit(690, 3), "230 درهم للعلبة");
  assert.equal(formatPerUnit(620, 3), "~207 درهم للعلبة");
  assert.equal(formatPerUnit(280, 1), "280 درهم للعلبة");
});
