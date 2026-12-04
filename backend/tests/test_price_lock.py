"""Price lock: fails if any approved product price changes.

The numbers below are written out on purpose (not read from config) and come from CLAUDE.md.
If this test fails, a price was changed. Only update it after the owner approves the new price.
"""

import pytest

from app.pricing import PRODUCTS, price_for_quantity

LOCKED_PRICES = {
    "vitality-gummies": {"unit": 280, "tiers": (280, 499, 690)},
    "immunity-shield": {"unit": 240, "tiers": (240, 440, 620)},
    "endurance-power": {"unit": 350, "tiers": (350, 640, 690)},
}


@pytest.mark.parametrize("sku", sorted(LOCKED_PRICES))
def test_locked_product_prices_are_unchanged(sku):
    product = PRODUCTS[sku]
    locked = LOCKED_PRICES[sku]
    assert product.unit_price_mad == locked["unit"]
    assert tuple(product.tiers_mad) == locked["tiers"]
    assert [price_for_quantity(product, quantity) for quantity in (1, 2, 3)] == list(locked["tiers"])


def test_no_locked_product_was_removed():
    assert set(LOCKED_PRICES) <= set(PRODUCTS)
