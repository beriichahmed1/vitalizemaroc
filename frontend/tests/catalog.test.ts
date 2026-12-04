import assert from "node:assert/strict";
import { test } from "node:test";
import { boxesInCart, getMixPack, isOrderable, lineTotal, listedProducts, mixPacks, mixPacksWith, products } from "../lib/catalog.ts";

// Written out on purpose (not read from config): fails if any approved price changes. Source: CLAUDE.md.
const LOCKED_PRICES: Record<string, { unit: number; tiers: number[] }> = {
  "vitality-gummies": { unit: 280, tiers: [280, 499, 690] },
  "immunity-shield": { unit: 240, tiers: [240, 440, 620] },
  "endurance-power": { unit: 350, tiers: [350, 640, 690] },
};

test("price lock: existing product prices are unchanged", () => {
  for (const [sku, locked] of Object.entries(LOCKED_PRICES)) {
    const product = products.find((item) => item.sku === sku);
    assert.ok(product, `${sku} missing`);
    assert.equal(product.unitPrice, locked.unit, sku);
    assert.deepEqual([...product.tiers], locked.tiers, sku);
  }
});

test("mix packs have the approved prices and contents", () => {
  assert.equal(getMixPack("mix-1-gummies-1-immunity")?.price, 399);
  assert.equal(getMixPack("mix-2-gummies-1-immunity")?.price, 599);
  assert.equal(getMixPack("mix-1-gummies-1-immunity")?.regularPrice, 280 + 240);
  assert.equal(getMixPack("mix-2-gummies-1-immunity")?.regularPrice, 2 * 280 + 240);
  assert.equal(mixPacks.length, 2);
});

test("mix packs are one line priced per pack; product tiers are unaffected", () => {
  assert.equal(lineTotal("mix-2-gummies-1-immunity", 1), 599);
  assert.equal(lineTotal("mix-1-gummies-1-immunity", 2), 798);
  assert.equal(lineTotal("immunity-shield", 3), 620);
  assert.ok(isOrderable("mix-1-gummies-1-immunity"));
  assert.ok(!isOrderable("missing"));
});

test("mix packs show on the Gummies and Immunity pages only", () => {
  assert.equal(mixPacksWith("vitality-gummies").length, 2);
  assert.equal(mixPacksWith("immunity-shield").length, 2);
  assert.equal(mixPacksWith("endurance-power").length, 0);
});

test("Endurance Power is hidden from listings but its data stays", () => {
  assert.ok(products.some((product) => product.sku === "endurance-power"));
  assert.ok(!listedProducts.some((product) => product.sku === "endurance-power"));
  assert.deepEqual(listedProducts.map((product) => product.sku).sort(), ["immunity-shield", "vitality-gummies"]);
});

test("a mix pack in the cart counts as both products", () => {
  assert.deepEqual([...boxesInCart([{ sku: "mix-1-gummies-1-immunity", quantity: 1 }])].sort(), ["immunity-shield", "vitality-gummies"]);
});
