import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-expect-error plain .mjs script without type declarations
import { publicConfig } from "../scripts/sync-config.mjs";

test("sync drops notes and internal_* keys before anything reaches the browser", () => {
  const config = { _readme: "x", internal_delivery_cost_mad: 71, products: { a: { unit_price_mad: 10, internal_note: 1 } } };
  assert.deepEqual(publicConfig(config), { products: { a: { unit_price_mad: 10 } } });
});

test("sync refuses cost / fee / margin keys even without the internal_ prefix", () => {
  for (const key of ["product_cost_mad", "service_fee_mad", "margin_pct", "target_cpa"]) {
    assert.throws(() => publicConfig({ products: { a: { [key]: 1 } } }), /internal number/, key);
  }
});
