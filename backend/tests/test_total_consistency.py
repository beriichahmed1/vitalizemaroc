"""The price on the product page = the order total (checkout, thank-you page) = what SpaceSeller receives."""

import json
from pathlib import Path

import pytest
from sqlalchemy import select

from app.db import SessionLocal
from app.integrations.spaceseller.payloads import build_lead_payload
from app.models import Order

CONFIG = json.loads((Path(__file__).resolve().parents[1] / "app/store_config.json").read_text(encoding="utf-8"))
DELIVERY_IN_TESTS = 30  # conftest sets DELIVERY_FEE_MAD=30; production uses 0 (delivery included)


@pytest.mark.parametrize("sku", ["vitality-gummies", "immunity-shield"])
@pytest.mark.parametrize("count", [1, 2, 3])
def test_page_price_equals_order_total_equals_spaceseller_total(client, sku, count):
    page_price = CONFIG["products"][sku]["tiers_mad"][count - 1]  # what the product page and bottom bar show

    quote = client.post("/v1/quotes", json={"items": [{"sku": sku, "quantity": count}]}).json()
    assert quote["merchandise_total_mad"] == page_price  # cart / checkout form

    created = client.post("/v1/orders", json={
        "idempotency_key": f"consistency-{sku}-{count}-key",
        "items": [{"sku": sku, "quantity": count}],
        "customer": {"name": "Test Customer", "phone": "0612345678", "city": "Rabat"},
    }).json()
    final = client.post(f"/v1/orders/{created['order_token']}/upsell", json={"decision": "decline"}).json()
    status = client.get(f"/v1/orders/{created['order_token']}/status").json()  # thank-you page
    assert final["total_mad"] == status["total_mad"] == page_price + DELIVERY_IN_TESTS

    with SessionLocal() as db:
        order = db.scalar(select(Order).where(Order.id == created["order_id"]))
        lead = build_lead_payload(order)
    assert lead["total_price"] == status["total_mad"]  # the cash amount SpaceSeller collects
    assert sum(line["quantity"] for line in lead["products"]) == count


@pytest.mark.parametrize(("sku", "count"), [(sku, count) for sku in ("immunity-shield", "vitality-gummies") for count in (1, 2, 3)])
def test_spaceseller_lines_add_up_to_the_pack_price(client, sku, count):
    created = client.post("/v1/orders", json={
        "idempotency_key": f"lines-{sku}-{count}-key-0001",
        "items": [{"sku": sku, "quantity": count}],
        "customer": {"name": "Test Customer", "phone": "0698765432", "city": "Rabat"},
    }).json()
    client.post(f"/v1/orders/{created['order_token']}/upsell", json={"decision": "decline"})
    with SessionLocal() as db:
        lead = build_lead_payload(db.scalar(select(Order).where(Order.id == created["order_id"])))
    # e.g. 2x Immunity: lines add up to 440 (not 2 x 240 = 480); 2x Gummies: 1 x 250 + 1 x 249 = 499
    assert sum(line["quantity"] * line["unit_price"] for line in lead["products"]) == CONFIG["products"][sku]["tiers_mad"][count - 1]
    assert sum(line["quantity"] for line in lead["products"]) == count
