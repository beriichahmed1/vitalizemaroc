"""Post-order upsell popup: order saved first, same order updated, sent to Sheets/SpaceSeller once."""

import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.db import SessionLocal
from app.integrations.spaceseller.payloads import build_lead_payload
from app.main import app
from app.models import Order, OrderItem, SpaceSellerOutbox, WebhookOutbox
from app.orders import sheet_payload
from app.settings import get_settings
from app.upsell import UPSELL_WINDOW_SECONDS, choose_upsell
from app.worker import finalize_expired_orders


def body(items, key="u" * 20, phone="0612345678"):
    return {
        "idempotency_key": key,
        "items": items,
        "customer": {"name": "Test Customer", "phone": phone, "city": "Casablanca"},
    }


IMMUNITY = [{"sku": "immunity-shield", "quantity": 1}]
GUMMIES = [{"sku": "vitality-gummies", "quantity": 1}]


@pytest.fixture()
def spaceseller_on(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "spaceseller_base_url", "https://spaceseller.example")
    monkeypatch.setattr(settings, "spaceseller_api_token", "token")


def count(model) -> int:
    with SessionLocal() as db:
        return db.scalar(select(func.count()).select_from(model))


def load(order_id: str) -> Order:
    with SessionLocal() as db:
        order = db.get(Order, order_id)
        _ = list(order.items)
        db.expunge_all()
        return order


def age(order_id: str, seconds: int, keep_expiry: bool = False) -> None:
    """Pretend the order was placed `seconds` ago (customer closed the page)."""
    with SessionLocal() as db:
        order = db.get(Order, order_id)
        past = datetime.now(timezone.utc) - timedelta(seconds=seconds)
        order.created_at = past
        if not keep_expiry:
            order.upsell_expires_at = past + timedelta(seconds=UPSELL_WINDOW_SECONDS)
        db.commit()


# --- offer rules -------------------------------------------------------------------------------

@pytest.mark.parametrize(
    ("boxes", "expected"),
    [
        ({"vitality-gummies"}, ("immunity-shield", 119)),
        ({"immunity-shield"}, ("vitality-gummies", 140)),
        ({"vitality-gummies", "immunity-shield"}, None),
        ({"endurance-power"}, None),
        ({"vitality-gummies", "endurance-power"}, ("immunity-shield", 119)),
    ],
)
def test_offer_rules(boxes, expected):
    offer = choose_upsell(boxes)
    assert (offer.sku, offer.price_mad) == expected if expected else offer is None


def test_hidden_window_is_180_seconds():
    assert UPSELL_WINDOW_SECONDS == 180


@pytest.mark.parametrize(
    "items",
    [
        [{"sku": "endurance-power", "quantity": 1}],
        [{"sku": "mix-1-gummies-1-immunity", "quantity": 1}],
        GUMMIES + IMMUNITY,
    ],
)
def test_no_popup_for_endurance_only_mix_or_both(client, items):
    created = client.post("/v1/orders", json=body(items)).json()
    assert created["upsell"] is None
    assert created["status"] == "submitted"


# --- 1. order saved before the popup ------------------------------------------------------------

def test_order_is_saved_before_popup_and_nothing_is_sent_yet(client, spaceseller_on):
    created = client.post("/v1/orders", json=body(IMMUNITY)).json()
    assert created["upsell"] == {
        "sku": "vitality-gummies",
        "name_ar": created["upsell"]["name_ar"],
        "price_mad": 140,
        "regular_price_mad": 280,
        "expires_at": created["upsell"]["expires_at"],
    }
    order = load(created["order_id"])
    assert order.status == "upsell_pending"
    assert order.total_mad == 240 + 30
    assert [(i.sku, i.line_total_mad, i.item_kind) for i in order.items] == [("immunity-shield", 240, "regular")]
    assert (order.upsell_sku, order.upsell_price_mad, order.upsell_outcome) == ("vitality-gummies", 140, "offered")
    assert (aware(order.upsell_expires_at) - aware(order.created_at)).total_seconds() == pytest.approx(180, abs=2)
    # Not sent anywhere until the customer answers or the window ends.
    assert count(WebhookOutbox) == 0
    assert count(SpaceSellerOutbox) == 0


def test_gummies_order_is_offered_immunity_at_119_with_240_crossed_out(client):
    upsell = client.post("/v1/orders", json=body(GUMMIES)).json()["upsell"]
    assert (upsell["sku"], upsell["price_mad"], upsell["regular_price_mad"]) == ("immunity-shield", 119, 240)


# --- 2. accept updates the same order; decline keeps it ------------------------------------------

def test_accept_updates_the_same_order_and_records_the_upsell(client, spaceseller_on):
    created = client.post("/v1/orders", json=body(GUMMIES)).json()
    token = created["order_token"]
    accepted = client.post(f"/v1/orders/{token}/upsell", json={"decision": "accept"}).json()

    assert accepted["order_id"] == created["order_id"]
    assert accepted["status"] == "submitted"
    assert accepted["upsell_outcome"] == "accepted"
    assert accepted["total_mad"] == 280 + 30 + 119
    extra = [i for i in accepted["items"] if i["item_kind"] == "post_form_offer"]
    assert [(i["sku"], i["line_total_mad"]) for i in extra] == [("immunity-shield", 119)]
    assert count(Order) == 1

    # Double tap: nothing changes, still one order, one line, one send.
    again = client.post(f"/v1/orders/{token}/upsell", json={"decision": "accept"}).json()
    assert again["total_mad"] == accepted["total_mad"]
    assert count(OrderItem) == 2
    assert count(WebhookOutbox) == 1
    assert count(SpaceSellerOutbox) == 1

    order = load(created["order_id"])
    assert sheet_payload(order)["upsell"] == {"sku": "immunity-shield", "price_mad": 119, "outcome": "accepted"}
    lead = build_lead_payload(order)
    assert lead["total_price"] == 280 + 30 + 119
    assert sum(line["quantity"] * line["unit_price"] for line in lead["products"]) == 280 + 119


def test_decline_keeps_original_order_and_records_it(client):
    created = client.post("/v1/orders", json=body(IMMUNITY)).json()
    declined = client.post(f"/v1/orders/{created['order_token']}/upsell", json={"decision": "decline"}).json()
    assert declined["status"] == "submitted"
    assert declined["total_mad"] == 240 + 30
    assert declined["upsell_outcome"] == "declined"
    late = client.post(f"/v1/orders/{created['order_token']}/upsell", json={"decision": "accept"})
    assert late.status_code == 409
    assert count(WebhookOutbox) == 1


def test_accept_after_hidden_window_is_refused_and_order_kept(client):
    created = client.post("/v1/orders", json=body(IMMUNITY)).json()
    age(created["order_id"], UPSELL_WINDOW_SECONDS + 5)
    late = client.post(f"/v1/orders/{created['order_token']}/upsell", json={"decision": "accept"})
    assert late.status_code == 409
    assert late.json()["detail"] == "upsell_window_closed"
    order = load(created["order_id"])
    assert (order.status, order.total_mad, order.upsell_outcome) == ("submitted", 240 + 30, "expired")
    assert len(order.items) == 1
    assert count(WebhookOutbox) == 1


# --- 3. safeguard finalizer -----------------------------------------------------------------------

def test_sweep_finalizes_closed_page_orders_once_with_original_items(client, spaceseller_on):
    stale = client.post("/v1/orders", json=body(IMMUNITY, key="stale-key-000000001")).json()
    fresh = client.post("/v1/orders", json=body(GUMMIES, key="fresh-key-000000001", phone="0698765432")).json()
    age(stale["order_id"], UPSELL_WINDOW_SECONDS + 1)

    assert finalize_expired_orders() == 1
    assert finalize_expired_orders() == 0  # second run: nothing to do, nothing re-sent

    order = load(stale["order_id"])
    assert (order.status, order.total_mad, order.upsell_outcome) == ("submitted", 240 + 30, "expired")
    assert [i.item_kind for i in order.items] == ["regular"]
    assert load(fresh["order_id"]).status == "upsell_pending"  # still inside its window
    assert count(WebhookOutbox) == 1
    assert count(SpaceSellerOutbox) == 1

    # The customer comes back later and taps accept: refused, no second order, no second send.
    late = client.post(f"/v1/orders/{stale['order_token']}/upsell", json={"decision": "accept"})
    assert late.status_code == 409
    assert count(WebhookOutbox) == 1
    assert count(Order) == 2


def test_sweep_also_catches_old_orders_by_age_even_if_expiry_looks_later(client):
    # e.g. a row written before this deploy, or a clock/expiry mismatch: age alone is enough.
    created = client.post("/v1/orders", json=body(IMMUNITY)).json()
    with SessionLocal() as db:
        order = db.get(Order, created["order_id"])
        order.created_at = datetime.now(timezone.utc) - timedelta(hours=2)
        order.upsell_expires_at = datetime.now(timezone.utc) + timedelta(days=1)
        db.commit()
    assert finalize_expired_orders() == 1
    assert load(created["order_id"]).status == "submitted"
    assert count(WebhookOutbox) == 1


def test_sweep_ignores_orders_already_decided(client):
    created = client.post("/v1/orders", json=body(IMMUNITY)).json()
    client.post(f"/v1/orders/{created['order_token']}/upsell", json={"decision": "accept"})
    age(created["order_id"], UPSELL_WINDOW_SECONDS + 60)
    assert finalize_expired_orders() == 0
    assert load(created["order_id"]).upsell_outcome == "accepted"
    assert count(WebhookOutbox) == 1


def test_sweep_runs_on_api_startup(client):
    created = client.post("/v1/orders", json=body(IMMUNITY)).json()
    age(created["order_id"], UPSELL_WINDOW_SECONDS + 30)
    # A fresh API start (e.g. after a deploy or crash) finalizes it without any customer action.
    with TestClient(app):
        deadline = time.monotonic() + 5
        while load(created["order_id"]).status != "submitted" and time.monotonic() < deadline:
            time.sleep(0.05)
    assert load(created["order_id"]).status == "submitted"
    assert count(WebhookOutbox) == 1


def aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)
