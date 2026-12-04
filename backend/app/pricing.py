import json
from dataclasses import dataclass
from pathlib import Path

# Every price lives in store_config.json; this module only adds names and pricing rules.
STORE_CONFIG: dict = json.loads((Path(__file__).with_name("store_config.json")).read_text(encoding="utf-8"))


@dataclass(frozen=True)
class Product:
    sku: str
    slug: str
    name_ar: str
    name_en: str
    description_ar: str
    unit_price_mad: int
    tiers_mad: tuple[int, int, int]
    active: bool = True


@dataclass(frozen=True)
class MixPack:
    sku: str
    name_ar: str
    name_en: str
    price_mad: int
    contents: tuple[tuple[str, int], ...]

    @property
    def regular_price_mad(self) -> int:
        """What the same boxes cost bought one by one (single-unit prices)."""
        return sum(PRODUCTS[sku].unit_price_mad * quantity for sku, quantity in self.contents)


def _unit(sku: str) -> int:
    return int(STORE_CONFIG["products"][sku]["unit_price_mad"])


def _tiers(sku: str) -> tuple[int, int, int]:
    first, second, third = STORE_CONFIG["products"][sku]["tiers_mad"]
    return int(first), int(second), int(third)


PRODUCTS: dict[str, Product] = {
    "vitality-gummies": Product(
        sku="vitality-gummies",
        slug="vitality-gummies",
        name_ar="فيتاليتي غوميز – علكات الطاقة والتركيز",
        name_en="Vitality Gummies",
        description_ar="علكات الطاقة والتركيز. راجع ملصق المنتج لمعرفة المكونات وطريقة الاستعمال.",
        unit_price_mad=_unit("vitality-gummies"),
        tiers_mad=_tiers("vitality-gummies"),
    ),
    "immunity-shield": Product(
        sku="immunity-shield",
        slug="immunity-shield",
        name_ar="إيمونيتي شيلد – درع المناعة",
        name_en="Immunity Shield",
        description_ar="منتج فيه فيتامين C وسبيرولينا حسب المعلومات المتوفرة؛ تحقق من الملصق قبل الاستعمال.",
        unit_price_mad=_unit("immunity-shield"),
        tiers_mad=_tiers("immunity-shield"),
    ),
    "endurance-power": Product(
        sku="endurance-power",
        slug="endurance-power",
        name_ar="إندورانس باور – مسحوق الطاقة والبروتين",
        name_en="Endurance Power",
        description_ar="مسحوق للطاقة والرياضة والتحمل حسب وصف المنتج؛ تحقق من الملصق للمكونات وطريقة الاستعمال.",
        unit_price_mad=_unit("endurance-power"),
        tiers_mad=_tiers("endurance-power"),
    ),
}

_MIX_NAMES = {
    "mix-1-gummies-1-immunity": ("باك ميكس: 1 فيتاليتي غوميز + 1 إيمونيتي شيلد", "Mix Pack: 1 Vitality Gummies + 1 Immunity Shield"),
    "mix-2-gummies-1-immunity": ("باك ميكس: 2 فيتاليتي غوميز + 1 إيمونيتي شيلد", "Mix Pack: 2 Vitality Gummies + 1 Immunity Shield"),
}

MIX_PACKS: dict[str, MixPack] = {
    sku: MixPack(
        sku=sku,
        name_ar=_MIX_NAMES[sku][0],
        name_en=_MIX_NAMES[sku][1],
        price_mad=int(entry["price_mad"]),
        contents=tuple((item_sku, int(quantity)) for item_sku, quantity in entry["contents"].items()),
    )
    for sku, entry in STORE_CONFIG["mix_packs"].items()
}


def item_contents(sku: str, quantity: int) -> dict[str, int]:
    """Physical boxes behind a cart line: a mix pack expands to its products, a product is itself."""
    if sku in MIX_PACKS:
        return {item_sku: count * quantity for item_sku, count in MIX_PACKS[sku].contents}
    return {sku: quantity}


def product_public_data(product: Product) -> dict:
    return {
        "sku": product.sku,
        "slug": product.slug,
        "name_ar": product.name_ar,
        "name_en": product.name_en,
        "description_ar": product.description_ar,
        "unit_price_mad": product.unit_price_mad,
        "tiers_mad": list(product.tiers_mad),
        "active": product.active,
    }


def price_for_quantity(product: Product, quantity: int) -> int:
    if quantity < 1:
        raise ValueError("quantity_must_be_positive")
    groups, remainder = divmod(quantity, 3)
    remainder_price = 0 if remainder == 0 else product.tiers_mad[remainder - 1]
    return groups * product.tiers_mad[2] + remainder_price


def calculate_quote(items: list[dict], delivery_fee_mad: int | None) -> dict:
    quantities: dict[str, int] = {}
    for item in items:
        sku = item["sku"]
        quantity = item["quantity"]
        is_product = sku in PRODUCTS and PRODUCTS[sku].active
        if not is_product and sku not in MIX_PACKS:
            raise ValueError("unknown_or_unavailable_product")
        if quantity < 1 or quantity > 99:
            raise ValueError("invalid_quantity")
        quantities[sku] = quantities.get(sku, 0) + quantity
        if quantities[sku] > 99:
            raise ValueError("invalid_quantity")

    lines = []
    regular_subtotal = 0
    merchandise_total = 0
    for sku, quantity in quantities.items():
        if sku in MIX_PACKS:
            # A mix pack is one fixed-price line; it does not change the tier price of products bought on their own.
            pack = MIX_PACKS[sku]
            unit_price = pack.regular_price_mad
            offer_total = pack.price_mad * quantity
            name_ar = pack.name_ar
            kind = "mix_pack"
        else:
            product = PRODUCTS[sku]
            unit_price = product.unit_price_mad
            offer_total = price_for_quantity(product, quantity)
            name_ar = product.name_ar
            kind = "product"
        regular_line_total = unit_price * quantity
        regular_subtotal += regular_line_total
        merchandise_total += offer_total
        lines.append(
            {
                "sku": sku,
                "kind": kind,
                "name_ar": name_ar,
                "quantity": quantity,
                "unit_price_mad": unit_price,
                "regular_subtotal_mad": regular_line_total,
                "offer_total_mad": offer_total,
                "savings_mad": max(regular_line_total - offer_total, 0),
                "contents": item_contents(sku, quantity),
            }
        )

    savings = max(regular_subtotal - merchandise_total, 0)
    total = None if delivery_fee_mad is None else merchandise_total + delivery_fee_mad
    return {
        "currency": "MAD",
        "lines": lines,
        "regular_subtotal_mad": regular_subtotal,
        "quantity_offer_savings_mad": savings,
        "merchandise_total_mad": merchandise_total,
        "delivery_fee_mad": delivery_fee_mad,
        "total_mad": total,
        "checkout_ready": delivery_fee_mad is not None,
    }
