"""Post-order upsell popup rules. Prices and the hidden window live in store_config.json."""

from dataclasses import dataclass

from app.pricing import STORE_CONFIG

#: Hidden server-side window. Not shown to the customer (no countdown); after it, the order
#: is finalized with its original items by the worker / startup sweep.
UPSELL_WINDOW_SECONDS: int = int(STORE_CONFIG["upsell_window_seconds"])

OFFERED = "offered"
ACCEPTED = "accepted"
DECLINED = "declined"
EXPIRED = "expired"


@dataclass(frozen=True)
class UpsellOffer:
    sku: str
    price_mad: int


#: Product in the order -> what the popup offers. Config order decides priority.
UPSELL_OFFERS: dict[str, UpsellOffer] = {
    trigger: UpsellOffer(sku=entry["offer_sku"], price_mad=int(entry["price_mad"]))
    for trigger, entry in STORE_CONFIG["upsells"].items()
}


def choose_upsell(boxes: set[str]) -> UpsellOffer | None:
    """Offer for the products physically in the order, or None.

    Gummies -> Immunity, Immunity -> Gummies. An order that already holds the offered
    product (both products, a mix pack) or holds neither trigger (Endurance only) gets nothing.
    """
    for trigger, offer in UPSELL_OFFERS.items():
        if trigger in boxes and offer.sku not in boxes:
            return offer
    return None
