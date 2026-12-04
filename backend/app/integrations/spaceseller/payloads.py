"""Translate our order records into SpaceSeller order payloads.

Field names follow SpaceSeller's official API guide (POST /api/v1/orders):
fullname, phone, address, id_city, note, total_price and
products[].sku / .quantity / .unit_price.
"""

from __future__ import annotations

from typing import Any

from app.pricing import MIX_PACKS, PRODUCTS

PAYMENT_METHOD = "cash_on_delivery"
CURRENCY = "MAD"

#: Bumped whenever the payload shape below changes, so stored outbox rows can be
#: recognised after a deploy.
LEAD_PAYLOAD_VERSION = 2

#: Our storefront SKU -> the SKU registered in SpaceSeller's catalogue.
SPACESELLER_SKUS = {
    "immunity-shield": "energie",
    "vitality-gummies": "energyfocus-gummies",
}


def _money(value: Any) -> int:
    """SpaceSeller takes whole dirhams, like the rest of our money columns."""
    return int(round(float(value or 0)))


def _spaceseller_sku(sku: str) -> str:
    return SPACESELLER_SKUS.get(sku, sku)


def mix_unit_prices(pack_sku: str) -> list[tuple[str, int, int]]:
    """(product sku, boxes per pack, unit price) for one mix pack.

    The pack price is split across its boxes in proportion to their single prices,
    in whole dirhams, so the lines always add up to exactly the pack price.
    """
    pack = MIX_PACKS[pack_sku]
    regular = pack.regular_price_mad
    result: list[tuple[str, int, int]] = []
    allocated = 0
    for index, (sku, count) in enumerate(pack.contents):
        if index == len(pack.contents) - 1:
            unit = (pack.price_mad - allocated) // count
        else:
            unit = round(PRODUCTS[sku].unit_price_mad * pack.price_mad / regular)
        allocated += unit * count
        result.append((sku, count, unit))
    return result


def _order_lines(order: Any) -> list[dict[str, Any]]:
    lines: list[dict[str, Any]] = []
    for item in order.items:
        if item.sku in MIX_PACKS:
            # SpaceSeller only knows the real products, so a mix pack is sent as its boxes.
            for sku, count, unit in mix_unit_prices(item.sku):
                lines.append({
                    "sku": _spaceseller_sku(sku),
                    "quantity": count * int(item.quantity),
                    "unit_price": unit,
                })
            continue
        lines.extend(_pack_lines(_spaceseller_sku(item.sku), int(item.quantity), _money(item.line_total_mad)))
    return lines


def _pack_lines(sku: str, quantity: int, line_total: int) -> list[dict[str, Any]]:
    """Lines whose quantity x unit_price adds up to exactly the pack price we charged.

    A pack price that does not divide evenly in whole dirhams (499 for 2, 620 for 3) is sent
    as two lines of the same sku one dirham apart: 499 -> 1 x 250 + 1 x 249.
    """
    if quantity <= 0:
        return []
    base, extra = divmod(line_total, quantity)
    lines = []
    if extra:
        lines.append({"sku": sku, "quantity": extra, "unit_price": base + 1})
    if quantity - extra:
        lines.append({"sku": sku, "quantity": quantity - extra, "unit_price": base})
    return lines


def build_lead_payload(order: Any, *, source: str = "vitalizemaroc.shop") -> dict[str, Any]:
    """Build the JSON body that pushes one order to SpaceSeller."""
    return {
        "fullname": order.customer_name,
        "phone": order.customer_phone,
        "address": order.customer_city,
        "note": order_note(order),
        "total_price": _money(order.total_mad),
        "products": _order_lines(order),
    }


def order_note(order: Any) -> str:
    """Free-text hint for the confirmation agent, without echoing PII."""
    parts: list[str] = [f"ref {order.id}"]
    if getattr(order, "post_form_offer_mad", 0):
        parts.append("upsell accepted")
    if getattr(order, "quantity_offer_savings_mad", 0):
        parts.append("quantity offer applied")
    return "; ".join(parts)


def summarize_for_log(payload: dict[str, Any]) -> str:
    """Non-PII one-liner: item count, units, total. Safe for worker logs."""
    products = payload.get("products") or []
    quantity = sum(int(line.get("quantity", 0)) for line in products)
    return (
        f"lines={len(products)} units={quantity} "
        f"total={payload.get('total_price')}"
    )