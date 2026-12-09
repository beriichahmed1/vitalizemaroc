import { formatMad, tierTotal, type Tiers } from "./pricing.ts";
import { STORE_CONFIG } from "./store-config.generated.ts";
import { optimizedSrc } from "./optimized-images.ts";

export { formatMad };

export type Product = {
  sku: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  nameFr: string;
  description: string;
  unitPrice: number;
  tiers: Tiers;
  category: string;
  /** false = hidden from home, collection, cross-sells; the product page and data stay. */
  listed: boolean;
};

type ConfigProduct = { unit_price_mad: number; tiers_mad: number[]; listed: boolean };
type ConfigMixPack = { price_mad: number; contents: Record<string, number> };
const CONFIG_PRODUCTS = STORE_CONFIG.products as Record<string, ConfigProduct>;
const CONFIG_MIX_PACKS = STORE_CONFIG.mix_packs as Record<string, ConfigMixPack>;

type ProductCopy = Omit<Product, "unitPrice" | "tiers" | "listed">;

// Names and copy only. Prices come from backend/app/store_config.json; the API quote is always authoritative.
const PRODUCT_COPY: ProductCopy[] = [
  {
    sku: "vitality-gummies",
    slug: "vitality-gummies",
    nameAr: "فيتاليتي غوميز – علكات الطاقة والتركيز",
    nameEn: "Vitality Gummies",
    nameFr: "Vitality Gummies – Gommes énergie & concentration",
    description: "علكات الطاقة والتركيز. راجع ملصق المنتج لمعرفة المكونات وطريقة الاستعمال.",
    category: "الطاقة والتركيز",
  },
  {
    sku: "immunity-shield",
    slug: "immunity-shield",
    nameAr: "إيمونيتي شيلد – درع المناعة",
    nameEn: "Immunity Shield",
    nameFr: "Immunity Shield – Bouclier immunité",
    description: "سبيرولينا 92% وفيتامين C 8%. 60 كبسولة: شهر (2 فالنهار) ولا شهرين (1 فالنهار).",
    category: "الصحة والعافية",
  },
  {
    sku: "endurance-power",
    slug: "endurance-power",
    nameAr: "إندورانس باور – مسحوق الطاقة والبروتين",
    nameEn: "Endurance Power",
    nameFr: "Endurance Power – Poudre énergie & protéines",
    description: "مسحوق للطاقة والرياضة والتحمل حسب وصف المنتج؛ تحقق من الملصق للمكونات وطريقة الاستعمال.",
    category: "الرياضة واللياقة",
  },
];

export const products: Product[] = PRODUCT_COPY.map((copy) => {
  const config = CONFIG_PRODUCTS[copy.sku];
  const [first, second, third] = config.tiers_mad;
  return { ...copy, unitPrice: config.unit_price_mad, tiers: [first, second, third] as const, listed: config.listed };
});

/** Products shown on the home page, collection page and in cross-sells. */
export const listedProducts: Product[] = products.filter((product) => product.listed);

export const MAX_QUANTITY = 99;

export function getProduct(slug: string): Product | undefined {
  return products.find((product) => product.slug === slug);
}

export const PRODUCT_THUMBS: Record<string, string> = {
  "immunity-shield": "/products/immunity-shield/main.png",
  "vitality-gummies": "/products/vitality-gummies/main.jpg",
};

export type MixPack = {
  sku: string;
  nameAr: string;
  nameFr: string;
  /** Short label, e.g. "1 Gummies + 1 Immunity". */
  shortLabel: string;
  price: number;
  contents: { sku: string; quantity: number }[];
  /** Same boxes bought one by one at single-box prices. */
  regularPrice: number;
  boxCount: number;
};

const MIX_COPY: Record<string, { nameAr: string; nameFr: string; shortLabel: string }> = {
  "mix-1-gummies-1-immunity": {
    nameAr: "باك ميكس: 1 فيتاليتي غوميز + 1 إيمونيتي شيلد",
    nameFr: "Pack Mix: 1 Vitality Gummies + 1 Immunity Shield",
    shortLabel: "1 Gummies + 1 Immunity",
  },
  "mix-2-gummies-1-immunity": {
    nameAr: "باك ميكس: 2 فيتاليتي غوميز + 1 إيمونيتي شيلد",
    nameFr: "Pack Mix: 2 Vitality Gummies + 1 Immunity Shield",
    shortLabel: "2 Gummies + 1 Immunity",
  },
};

export const mixPacks: MixPack[] = Object.entries(CONFIG_MIX_PACKS).map(([sku, config]) => {
  const contents = Object.entries(config.contents).map(([itemSku, quantity]) => ({ sku: itemSku, quantity }));
  return {
    sku,
    ...MIX_COPY[sku],
    price: config.price_mad,
    contents,
    regularPrice: contents.reduce((sum, item) => sum + (getProduct(item.sku)?.unitPrice ?? 0) * item.quantity, 0),
    boxCount: contents.reduce((sum, item) => sum + item.quantity, 0),
  };
});

export function getMixPack(sku: string): MixPack | undefined {
  return mixPacks.find((pack) => pack.sku === sku);
}

/** Mix packs that contain this product (shown as extra options on its page). */
export function mixPacksWith(productSku: string): MixPack[] {
  return mixPacks.filter((pack) => pack.contents.some((item) => item.sku === productSku));
}

/** True for anything the cart can hold: a product or a mix pack. */
export function isOrderable(sku: string): boolean {
  return Boolean(getProduct(sku) || getMixPack(sku));
}

/** Display total for a cart line (the API quote stays authoritative). */
export function lineTotal(sku: string, quantity: number): number {
  const pack = getMixPack(sku);
  if (pack) return pack.price * quantity;
  const product = getProduct(sku);
  if (!product) throw new Error("unknown_sku");
  return tierTotal(product.tiers, quantity);
}

/** Product skus physically inside a set of cart lines (a mix pack counts as its products). */
export function boxesInCart(lines: { sku: string; quantity: number }[]): Set<string> {
  const skus = new Set<string>();
  for (const line of lines) {
    const pack = getMixPack(line.sku);
    if (pack) pack.contents.forEach((item) => skus.add(item.sku));
    else skus.add(line.sku);
  }
  return skus;
}

/** Small WebP copies for the cart / checkout / upsell thumbnails (shown at most ~110 px wide). */
const CART_THUMBS: Record<string, string> = Object.fromEntries(
  Object.entries(PRODUCT_THUMBS).map(([sku, src]) => [sku, optimizedSrc(src, 320)]),
);

/** Name and thumbnails for any cart / order line. */
export function lineLabel(sku: string): { nameFr: string; nameAr: string; thumbs: string[]; isMix: boolean } {
  const pack = getMixPack(sku);
  if (pack) {
    return { nameFr: pack.nameFr, nameAr: pack.nameAr, thumbs: pack.contents.map((item) => CART_THUMBS[item.sku]).filter(Boolean), isMix: true };
  }
  const product = getProduct(sku);
  return {
    nameFr: product?.nameFr ?? sku,
    nameAr: product?.nameAr ?? sku,
    thumbs: CART_THUMBS[sku] ? [CART_THUMBS[sku]] : [],
    isMix: false,
  };
}
