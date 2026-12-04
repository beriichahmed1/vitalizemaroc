import json
from pathlib import Path
from types import SimpleNamespace

from app.integrations.spaceseller.payloads import build_lead_payload, mix_unit_prices
from app.pricing import MIX_PACKS, PRODUCTS, calculate_quote


def order_body(items, key="m" * 20):
    return {
        "idempotency_key": key,
        "items": items,
        "customer": {"name": "Test Customer", "phone": "0612345678", "city": "Casablanca"},
    }


def test_mix_pack_prices_match_approved_values():
    assert MIX_PACKS["mix-1-gummies-1-immunity"].price_mad == 399
    assert MIX_PACKS["mix-2-gummies-1-immunity"].price_mad == 599
    assert dict(MIX_PACKS["mix-1-gummies-1-immunity"].contents) == {"vitality-gummies": 1, "immunity-shield": 1}
    assert dict(MIX_PACKS["mix-2-gummies-1-immunity"].contents) == {"vitality-gummies": 2, "immunity-shield": 1}


def test_mix_pack_is_one_fixed_price_line_and_does_not_touch_product_tiers():
    quote = calculate_quote(
        [{"sku": "immunity-shield", "quantity": 3}, {"sku": "mix-2-gummies-1-immunity", "quantity": 1}], 0
    )
    lines = {line["sku"]: line for line in quote["lines"]}
    assert lines["immunity-shield"]["offer_total_mad"] == 620
    assert lines["mix-2-gummies-1-immunity"]["offer_total_mad"] == 599
    assert lines["mix-2-gummies-1-immunity"]["kind"] == "mix_pack"
    assert lines["mix-2-gummies-1-immunity"]["contents"] == {"vitality-gummies": 2, "immunity-shield": 1}
    assert lines["mix-2-gummies-1-immunity"]["savings_mad"] == 800 - 599
    assert quote["merchandise_total_mad"] == 620 + 599


def test_mix_pack_order_is_saved_as_one_line_without_upsell(client):
    created = client.post("/v1/orders", json=order_body([{"sku": "mix-1-gummies-1-immunity", "quantity": 1}])).json()
    # The pack already holds both products, so no post-order offer is shown.
    assert created["status"] == "submitted"
    assert created["upsell"] is None
    assert created["total_mad"] == 399 + 30
    [item] = created["items"]
    assert item["item_kind"] == "mix_pack"
    assert item["line_total_mad"] == 399
    assert item["contents"] == {"vitality-gummies": 1, "immunity-shield": 1}


def test_spaceseller_gets_real_products_adding_up_to_the_pack_price():
    for sku, pack in MIX_PACKS.items():
        assert sum(count * unit for _, count, unit in mix_unit_prices(sku)) == pack.price_mad
    order = SimpleNamespace(
        id="x", customer_name="A", customer_phone="+212612345678", customer_city="Rabat", total_mad=599,
        post_form_offer_mad=0, quantity_offer_savings_mad=201,
        items=[SimpleNamespace(sku="mix-2-gummies-1-immunity", quantity=1, unit_price_mad=599)],
    )
    products = build_lead_payload(order)["products"]
    assert sum(line["quantity"] * line["unit_price"] for line in products) == 599
    assert not any(line["sku"].startswith("mix-") for line in products)


def test_every_product_has_a_config_entry():
    config = json.loads((Path(__file__).resolve().parents[1] / "app/store_config.json").read_text(encoding="utf-8"))
    assert set(config["products"]) == set(PRODUCTS)
